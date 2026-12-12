import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import AssetsPage from "@/app/dashboard/hans/assets/page"
import MarketplacePage from "@/app/dashboard/hans/marketplace/page"

const apiFetchMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/api-client", () => ({
  apiFetch: apiFetchMock,
  ApiError: class ApiError extends Error {},
}))
vi.mock("@/components/dashboard-layout", () => ({
  default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}))

function asset(id: string, saleStatus: string, name = `Asset ${id}`) {
  return {
    id,
    name,
    description: `${name} description`,
    category: "tools",
    condition: "good",
    location: "Shed",
    responsiblePerson: "hans",
    photos: [],
    maintenanceHistory: [],
    saleStatus,
    salePrice: 1000,
    tags: [],
    lastInventoryCheck: "2026-01-01",
    createdAt: "2026-01-01",
    updatedAt: "2026-01-01",
  }
}

describe("Assets page sell link", () => {
  beforeEach(() => {
    apiFetchMock.mockReset()
    apiFetchMock.mockResolvedValue({
      assets: [asset("a/1", "for_sale"), asset("b2", "not_for_sale")],
      summary: null,
    })
  })

  it("shows an encoded marketplace link only on for_sale cards", async () => {
    render(<AssetsPage />)

    const link = await screen.findByTestId("sell-asset-a/1")
    expect(link).toHaveAttribute("href", "/dashboard/hans/marketplace?asset=a%2F1")
    expect(screen.getByTestId("asset-card-b2")).toBeInTheDocument()
    expect(screen.queryByTestId("sell-asset-b2")).not.toBeInTheDocument()
  })

  it("does not save and sell until the asset has a name", async () => {
    const user = userEvent.setup()
    render(<AssetsPage />)

    await user.click(await screen.findByTestId("edit-asset-a/1"))
    await user.clear(screen.getByTestId("asset-name-input"))
    await user.click(screen.getByTestId("save-and-sell-btn"))

    expect(apiFetchMock).not.toHaveBeenCalledWith(
      "/api/assets/enhanced",
      expect.objectContaining({ method: "PUT" })
    )
    expect(screen.getByTestId("save-and-sell-btn")).toBeInTheDocument()
  })
})

describe("Marketplace page deep link", () => {
  beforeEach(() => {
    apiFetchMock.mockReset()
    apiFetchMock.mockImplementation(async (url: string) => {
      if (url.includes("action=platforms")) return { platforms: {} }
      if (url.includes("saleStatus=for_sale")) {
        return { assets: [asset("a1", "for_sale", "Lawn Mower"), asset("a2", "for_sale", "Drill")] }
      }
      return { listings: [], summary: null }
    })
  })

  afterEach(() => {
    window.history.replaceState(null, "", "/")
  })

  it("opens Generate Listing with the asset preselected and strips the param", async () => {
    window.history.replaceState(null, "", "/dashboard/hans/marketplace?asset=a2&x=1")
    render(<MarketplacePage />)

    const dialog = await screen.findByRole("dialog")
    expect(dialog).toHaveTextContent("Generate Listing")
    expect(dialog).toHaveTextContent("Drill description")
    expect(screen.getByRole("button", { name: /^Generate$/ })).toBeEnabled()
    await waitFor(() => expect(window.location.search).toBe("?x=1"))
  })

  it("ignores an unknown asset id but still strips the param", async () => {
    window.history.replaceState(null, "", "/dashboard/hans/marketplace?asset=nope")
    render(<MarketplacePage />)

    await waitFor(() => expect(window.location.search).toBe(""))
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  })

  it("keeps the asset param when the first load fails", async () => {
    apiFetchMock.mockRejectedValue(new Error("assets unavailable"))
    window.history.replaceState(null, "", "/dashboard/hans/marketplace?asset=a2&x=1")
    render(<MarketplacePage />)

    expect(await screen.findByText("No listings yet")).toBeInTheDocument()
    expect(window.location.search).toBe("?asset=a2&x=1")
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  })
})
