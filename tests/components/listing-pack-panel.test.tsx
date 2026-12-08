import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { ListingPackPanel } from "@/components/marketplace/listing-pack-panel"
import { apiFetch } from "@/lib/api-client"
import { buildListingPack } from "@/lib/services/listing-pack"

vi.mock("@/lib/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api-client")>()),
  apiFetch: vi.fn(),
}))

describe("ListingPackPanel", () => {
  beforeEach(() => {
    vi.mocked(apiFetch).mockReset()
  })

  it("is disabled until there is a title and a positive price", () => {
    render(<ListingPackPanel title="Chair" description="" price="" />)
    expect(screen.getByTestId("build-listing-pack-btn")).toBeDisabled()
  })

  it("requests a pack and copies a field to the clipboard", async () => {
    const user = userEvent.setup()
    const pack = buildListingPack({
      title: "Chair",
      description: "Solid oak.",
      priceCents: 50000,
      photos: ["https://example.com/chair.jpg"],
    })
    vi.mocked(apiFetch).mockResolvedValue({ data: pack })
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue()

    render(
      <ListingPackPanel
        title="Chair"
        description="Solid oak."
        price="500"
        condition="Good"
        photos={["https://example.com/chair.jpg"]}
      />
    )
    await user.click(screen.getByTestId("build-listing-pack-btn"))

    expect(apiFetch).toHaveBeenCalledWith(
      "/api/marketplace",
      expect.objectContaining({
        method: "POST",
        body: expect.objectContaining({ action: "listing-pack", price: 500, condition: "Good" }),
      })
    )
    const gumtree = await screen.findByTestId("listing-pack-gumtree")
    expect(gumtree).toHaveTextContent("R500")
    expect(screen.getByTestId("listing-pack-facebook")).toBeInTheDocument()

    await user.click(screen.getAllByRole("button", { name: "Copy Price" })[0])
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("500"))
  })

  it("shows an error when the request fails", async () => {
    const user = userEvent.setup()
    vi.mocked(apiFetch).mockRejectedValue(new Error("boom"))

    render(<ListingPackPanel title="Chair" description="" price="500" />)
    await user.click(screen.getByTestId("build-listing-pack-btn"))

    expect(await screen.findByText(/Could not build the listing pack/)).toBeInTheDocument()
  })
})

describe("ListingPackPanel staleness", () => {
  beforeEach(() => {
    vi.mocked(apiFetch).mockReset()
  })

  it("clears the pack when the price changes after building", async () => {
    const user = userEvent.setup()
    vi.mocked(apiFetch).mockResolvedValue({
      data: buildListingPack({ title: "Chair", description: "", priceCents: 50000 }),
    })

    const { rerender } = render(<ListingPackPanel title="Chair" description="" price="500" />)
    await user.click(screen.getByTestId("build-listing-pack-btn"))
    expect(await screen.findByTestId("listing-pack-gumtree")).toBeInTheDocument()

    rerender(<ListingPackPanel title="Chair" description="" price="450" />)
    expect(screen.queryByTestId("listing-pack-gumtree")).not.toBeInTheDocument()
  })

  it("ignores a response for inputs that changed while it was in flight", async () => {
    const user = userEvent.setup()
    let resolve: (value: unknown) => void = () => {}
    vi.mocked(apiFetch).mockReturnValue(new Promise((r) => (resolve = r)))

    const { rerender } = render(<ListingPackPanel title="Chair" description="" price="500" />)
    await user.click(screen.getByTestId("build-listing-pack-btn"))
    rerender(<ListingPackPanel title="Chair" description="" price="450" />)

    resolve({ data: buildListingPack({ title: "Chair", description: "", priceCents: 50000 }) })
    await waitFor(() => expect(screen.getByTestId("build-listing-pack-btn")).toBeEnabled())
    expect(screen.queryByTestId("listing-pack-gumtree")).not.toBeInTheDocument()
  })
})

describe("ListingPackPanel clipboard fallback", () => {
  beforeEach(() => {
    vi.mocked(apiFetch).mockReset()
  })

  it("says when copying fails and keeps the text selectable", async () => {
    const user = userEvent.setup()
    vi.mocked(apiFetch).mockResolvedValue({
      data: buildListingPack({ title: "Chair", description: "Oak.", priceCents: 50000 }),
    })
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("denied"))

    render(<ListingPackPanel title="Chair" description="Oak." price="500" />)
    await user.click(screen.getByTestId("build-listing-pack-btn"))
    await screen.findByTestId("listing-pack-gumtree")

    await user.click(screen.getAllByRole("button", { name: "Copy Description" })[0])
    expect(await screen.findByText("Description: copy failed, retry")).toBeInTheDocument()
    expect(screen.getByTestId("listing-pack-text-gumtree")).toHaveTextContent("Oak.")
  })
})
