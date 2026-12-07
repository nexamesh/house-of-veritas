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
