import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { PricingPanel } from "@/components/marketplace/pricing-panel"
import { ApiError, apiFetch } from "@/lib/api-client"

vi.mock("@/lib/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api-client")>()),
  apiFetch: vi.fn(),
}))

const item = { name: "Braai", brand: "Weber", model: "Genesis II", purchasePrice: 15000 }

describe("PricingPanel", () => {
  beforeEach(() => {
    vi.mocked(apiFetch).mockReset()
  })

  it("does not submit an enclosing form when Enter is pressed in a helper field", async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault())
    render(
      <form onSubmit={onSubmit}>
        <PricingPanel item={item} onUsePrice={() => {}} />
        <button type="submit">Update Asset</button>
      </form>
    )

    await user.type(screen.getByLabelText("1. Look for similar items"), "{Enter}")
    expect(onSubmit).not.toHaveBeenCalled()

    const screenshotInput = screen.getByTestId("comparable-screenshot-input")
    expect(fireEvent.keyDown(screenshotInput, { key: "Enter", cancelable: true })).toBe(true)
    expect(onSubmit).not.toHaveBeenCalled()

    await user.click(screen.getByRole("button", { name: "Update Asset" }))
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it("links to searches for the brand and model", () => {
    render(<PricingPanel item={item} onUsePrice={() => {}} />)
    expect(screen.getByTestId("comparable-search-facebook")).toHaveAttribute(
      "href",
      "https://www.facebook.com/marketplace/search/?query=Weber%20Genesis%20II"
    )
    expect(screen.getByTestId("comparable-search-gumtree")).toHaveAttribute("target", "_blank")
  })

  it("reads screenshots, sends comparables with the item, and applies a chosen price", async () => {
    const user = userEvent.setup()
    const onUsePrice = vi.fn()
    vi.mocked(apiFetch)
      .mockResolvedValueOnce({
        data: {
          comparables: [
            { title: "Weber Genesis", priceCents: 500_000, status: "sold", source: "screenshot" },
          ],
        },
      })
      .mockResolvedValueOnce({
        data: {
          quickSaleCents: 400_000,
          fairCents: 450_000,
          bestCaseCents: 520_000,
          confidence: "medium",
          reasoning: "One sold ad.",
        },
      })
    render(<PricingPanel item={item} onUsePrice={onUsePrice} />)

    await user.upload(
      screen.getByTestId("comparable-screenshot-input"),
      new File(["x"], "shot.png", { type: "image/png" })
    )
    await waitFor(() => expect(screen.getByTestId("comparable-list")).toHaveTextContent("(sold)"))
    const parseBody = vi.mocked(apiFetch).mock.calls[0][1]?.body as { screenshots: string[] }
    expect(parseBody.screenshots[0]).toMatch(/^data:image\/png;base64,/)

    await user.type(screen.getByLabelText("Similar item"), "Weber Spirit")
    await user.type(screen.getByLabelText("Its price in rand"), "3800")
    await user.click(screen.getByRole("button", { name: "Add similar item" }))
    await user.click(screen.getByTestId("suggest-price-btn"))

    await screen.findByTestId("price-suggestion")
    const suggestBody = vi.mocked(apiFetch).mock.calls[1][1]?.body as {
      item: { purchasePriceCents: number }
      comparables: Array<{ title: string; priceCents: number }>
    }
    expect(suggestBody.item.purchasePriceCents).toBe(1_500_000)
    expect(suggestBody.comparables.map((c) => [c.title, c.priceCents])).toEqual([
      ["Weber Genesis", 500_000],
      ["Weber Spirit", 380_000],
    ])

    await user.click(screen.getByRole("button", { name: /use fair price/i }))
    expect(onUsePrice).toHaveBeenCalledWith(4500)
  })

  it("freezes the comparables while a suggestion is being calculated", async () => {
    const user = userEvent.setup()
    let finish: (v: unknown) => void = () => {}
    vi.mocked(apiFetch).mockImplementation(
      () => new Promise((resolve) => (finish = resolve)) as ReturnType<typeof apiFetch>
    )
    render(<PricingPanel item={item} onUsePrice={() => {}} />)
    await user.type(screen.getByLabelText("Similar item"), "Weber Spirit")
    await user.type(screen.getByLabelText("Its price in rand"), "3800")
    await user.click(screen.getByRole("button", { name: "Add similar item" }))

    await user.click(screen.getByTestId("suggest-price-btn"))

    expect(screen.getByRole("button", { name: "Remove Weber Spirit" })).toBeDisabled()
    expect(screen.getByLabelText("Price of Weber Spirit")).toBeDisabled()
    expect(screen.getByRole("button", { name: "Add similar item" })).toBeDisabled()
    expect(screen.getByTestId("comparable-screenshot-input")).toBeDisabled()

    finish({
      data: {
        quickSaleCents: 300_000,
        fairCents: 350_000,
        bestCaseCents: 380_000,
        confidence: "low",
        reasoning: "One asking price.",
      },
    })
    await screen.findByTestId("price-suggestion")
    expect(screen.getByRole("button", { name: "Remove Weber Spirit" })).toBeEnabled()
  })

  it("says price help is unavailable when the server answers 503", async () => {
    const user = userEvent.setup()
    vi.mocked(apiFetch).mockRejectedValue(new ApiError("down", 503, "Service Unavailable"))
    render(<PricingPanel item={item} onUsePrice={() => {}} />)

    await user.click(screen.getByTestId("suggest-price-btn"))

    expect(await screen.findByRole("alert")).toHaveTextContent("Price help is unavailable")
    expect(screen.queryByTestId("price-suggestion")).not.toBeInTheDocument()
  })

  it("rejects a manual price above the helper ceiling", async () => {
    const user = userEvent.setup()
    render(<PricingPanel item={item} onUsePrice={() => {}} />)
    await user.type(screen.getByLabelText("Similar item"), "Estate")
    await user.type(screen.getByLabelText("Its price in rand"), "6000000")
    await user.click(screen.getByRole("button", { name: "Add similar item" }))
    expect(screen.getByRole("alert")).toHaveTextContent(/R5[,\s]000[,\s]000/)
    expect(screen.queryByTestId("comparable-list")).not.toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalled()
  })

  it("writes a fractional rand back as whole rands before suggesting", async () => {
    const user = userEvent.setup()
    vi.mocked(apiFetch).mockResolvedValue({
      data: {
        quickSaleCents: 1_200,
        fairCents: 1_300,
        bestCaseCents: 1_400,
        confidence: "low",
        reasoning: "Rounded.",
      },
    })
    render(<PricingPanel item={item} onUsePrice={() => {}} />)
    await user.type(screen.getByLabelText("Similar item"), "Weber Spirit")
    await user.type(screen.getByLabelText("Its price in rand"), "1000")
    await user.click(screen.getByRole("button", { name: "Add similar item" }))

    const price = screen.getByLabelText("Price of Weber Spirit")
    await user.clear(price)
    await user.type(price, "12.5")
    await user.tab()

    expect(price).toHaveValue(13)
    await user.click(screen.getByTestId("suggest-price-btn"))
    const suggestBody = vi.mocked(apiFetch).mock.calls[0][1]?.body as {
      comparables: Array<{ priceCents: number }>
    }
    expect(suggestBody.comparables[0].priceCents).toBe(1_300)
  })

  it("rejects non-image screenshots without calling the server", async () => {
    const user = userEvent.setup({ applyAccept: false })
    render(<PricingPanel item={item} onUsePrice={() => {}} />)

    await user.upload(
      screen.getByTestId("comparable-screenshot-input"),
      new File(["x"], "notes.pdf", { type: "application/pdf" })
    )

    expect(apiFetch).not.toHaveBeenCalled()
    expect(screen.getByRole("alert")).toHaveTextContent("notes.pdf")
  })
})
