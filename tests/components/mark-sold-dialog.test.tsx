import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { MarkSoldDialog, type MarkSoldTarget } from "@/components/marketplace/mark-sold-dialog"

const target: MarkSoldTarget = {
  listingId: "l_gumtree",
  assetId: "asset_1",
  assetName: "Weber braai",
  platformName: "Gumtree",
  askingPrice: 15000,
}

function mockFetch(status: number, body: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    })
  )
  vi.stubGlobal("fetch", fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("MarkSoldDialog", () => {
  it("saves the sale and lists the marketplaces to remove it from", async () => {
    const fetchMock = mockFetch(200, {
      success: true,
      removalChecklist: [
        {
          listingId: "l_facebook",
          platform: "facebook",
          platformName: "Facebook Marketplace",
          manageUrl: "https://www.facebook.com/marketplace",
        },
      ],
    })
    const onSold = vi.fn()
    const user = userEvent.setup()
    render(<MarkSoldDialog target={target} onClose={vi.fn()} onSold={onSold} />)

    const amount = screen.getByTestId("sale-amount-input")
    expect(amount).toHaveValue(15000)
    await user.clear(amount)
    await user.type(amount, "14000")
    await user.click(screen.getByTestId("confirm-sold-btn"))

    expect(await screen.findByTestId("removal-checklist")).toHaveTextContent("Facebook Marketplace")
    expect(screen.getByRole("link", { name: /open/i })).toHaveAttribute(
      "href",
      "https://www.facebook.com/marketplace"
    )
    expect(onSold).toHaveBeenCalledTimes(1)

    const [, init] = fetchMock.mock.calls[0]
    expect(JSON.parse(init.body as string)).toMatchObject({
      action: "mark-sold",
      assetId: "asset_1",
      soldListingId: "l_gumtree",
      saleAmount: 14000,
    })
  })

  it("omits the listing for a private sale so it lands on the removal list", async () => {
    const fetchMock = mockFetch(200, { success: true, removalChecklist: [] })
    const user = userEvent.setup()
    render(<MarkSoldDialog target={target} onClose={vi.fn()} onSold={vi.fn()} />)

    await user.click(screen.getByTestId("sold-privately-checkbox"))
    await user.click(screen.getByTestId("confirm-sold-btn"))

    await screen.findByTestId("removal-checklist")
    const [, init] = fetchMock.mock.calls[0]
    const sent = JSON.parse(init.body as string)
    expect(sent).toMatchObject({ action: "mark-sold", assetId: "asset_1" })
    expect(sent).not.toHaveProperty("soldListingId")
  })

  it("shows the server's error and stays open", async () => {
    mockFetch(409, { error: "Asset is already marked as sold" })
    const onSold = vi.fn()
    const user = userEvent.setup()
    render(<MarkSoldDialog target={target} onClose={vi.fn()} onSold={onSold} />)

    await user.click(screen.getByTestId("confirm-sold-btn"))

    expect(await screen.findByRole("alert")).toHaveTextContent("Asset is already marked as sold")
    expect(onSold).not.toHaveBeenCalled()
  })
})
