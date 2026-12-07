import { beforeEach, describe, expect, it, vi } from "vitest"
import type { Asset } from "@/lib/assets/asset-store"
import type { MarketplaceListing } from "@/lib/marketplace/listing-store"

type Route = typeof import("@/app/api/marketplace/route")

const adminHeaders = {
  "x-user-id": "hans",
  "x-user-role": "admin",
  "x-user-email": "hans@example.test",
  "Content-Type": "application/json",
}

const operatorHeaders = { ...adminHeaders, "x-user-id": "charl", "x-user-role": "operator" }

let route: Route
let assets: Asset[]
let listings: MarketplaceListing[]

function asset(): Asset {
  return {
    id: "asset_1",
    name: "Weber braai",
    description: "",
    category: "outdoor_furniture",
    condition: "good",
    location: "Patio",
    responsiblePerson: "lucky",
    photos: [],
    maintenanceHistory: [],
    saleStatus: "for_sale",
    salePrice: 15000,
    tags: [],
    lastInventoryCheck: "2026-12-01",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  }
}

function listing(id: string, platform: string, status: MarketplaceListing["status"]) {
  return {
    id,
    assetId: "asset_1",
    assetName: "Weber braai",
    platform,
    listingType: "fixed_price",
    price: 15000,
    title: "Weber braai",
    description: "",
    photos: [],
    category: "outdoor",
    condition: "good",
    location: "Stellenbosch",
    contactPhone: "",
    contactEmail: "",
    status,
    createdAt: "2026-12-01T00:00:00Z",
  } satisfies MarketplaceListing
}

function post(body: unknown, headers: Record<string, string> = adminHeaders) {
  return route.POST(
    new Request("http://localhost/api/marketplace", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    })
  )
}

beforeEach(async () => {
  // Fresh in-memory stores for every test.
  vi.resetModules()
  route = await import("@/app/api/marketplace/route")
  assets = (await import("@/lib/assets/asset-store")).assets
  listings = (await import("@/lib/marketplace/listing-store")).listings
  assets.push(asset())
  listings.push(
    listing("l_gumtree", "gumtree", "active"),
    listing("l_facebook", "facebook", "active")
  )
})

describe("POST /api/marketplace mark-sold", () => {
  it("marks the asset sold and returns the listings to take down", async () => {
    const response = await post({
      action: "mark-sold",
      assetId: "asset_1",
      saleAmount: 14000,
      soldListingId: "l_gumtree",
    })

    expect(response.status).toBe(200)
    const data = await response.json()
    expect(data.asset).toMatchObject({
      saleStatus: "sold",
      saleAmountCents: 1_400_000,
      soldVia: "gumtree",
    })
    expect(data.removalChecklist).toEqual([
      {
        listingId: "l_facebook",
        platform: "facebook",
        platformName: "Facebook Marketplace",
        manageUrl: "https://www.facebook.com/marketplace",
      },
    ])

    // The stores were updated, so a later GET reflects the sale.
    expect(assets[0].saleStatus).toBe("sold")
    const getResponse = await route.GET(
      new Request("http://localhost/api/marketplace", { headers: adminHeaders })
    )
    const listData = await getResponse.json()
    expect(listData.summary).toMatchObject({ active: 0, pendingRemoval: 1, potentialRevenue: 0 })
  })

  it("rejects an invalid amount", async () => {
    const response = await post({ action: "mark-sold", assetId: "asset_1", saleAmount: -1 })
    expect(response.status).toBe(400)
    expect(assets[0].saleStatus).toBe("for_sale")
  })

  it("returns 404 for an unknown asset", async () => {
    const response = await post({ action: "mark-sold", assetId: "nope", saleAmount: 10 })
    expect(response.status).toBe(404)
  })

  it("returns 409 when marking the same asset sold twice", async () => {
    await post({ action: "mark-sold", assetId: "asset_1", saleAmount: 10 })
    const response = await post({ action: "mark-sold", assetId: "asset_1", saleAmount: 10 })
    expect(response.status).toBe(409)
  })

  it("is limited to admins", async () => {
    const response = await post(
      { action: "mark-sold", assetId: "asset_1", saleAmount: 10 },
      operatorHeaders
    )
    expect(response.status).toBe(403)
    expect(assets[0].saleStatus).toBe("for_sale")
  })
})

describe("POST /api/marketplace confirm-removed", () => {
  it("cancels a listing once the seller has taken it down", async () => {
    await post({ action: "mark-sold", assetId: "asset_1", saleAmount: 10 })

    const response = await post({ action: "confirm-removed", listingId: "l_facebook" })

    expect(response.status).toBe(200)
    const data = await response.json()
    expect(data.listing).toMatchObject({ status: "cancelled", removalStatus: "removed" })
  })

  it("returns 409 for a listing that is not waiting to be removed", async () => {
    const response = await post({ action: "confirm-removed", listingId: "l_facebook" })
    expect(response.status).toBe(409)
  })

  it("returns 400 without a listingId", async () => {
    const response = await post({ action: "confirm-removed" })
    expect(response.status).toBe(400)
  })
})
