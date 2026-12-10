import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { Asset } from "@/lib/assets/asset-store"
import type { MarketplaceListing } from "@/lib/marketplace/listing-store"
import type { RecordStore } from "@/lib/repositories/marketplace-repository"

type Route = typeof import("@/app/api/marketplace/route")

const adminHeaders = {
  "x-user-id": "hans",
  "x-user-role": "admin",
  "x-user-email": "hans@example.test",
  "Content-Type": "application/json",
}

const operatorHeaders = { ...adminHeaders, "x-user-id": "charl", "x-user-role": "operator" }

let route: Route
let assetStore: RecordStore<Asset>
let listingStore: RecordStore<MarketplaceListing>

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
  // No Baserow config, so both stores use the in-memory fallback. Reloading the
  // modules gives every test fresh, empty stores.
  vi.stubEnv("ALLOW_DEMO_DATA", "false")
  vi.stubEnv("BASEROW_API_TOKEN", "")
  vi.resetModules()
  route = await import("@/app/api/marketplace/route")
  assetStore = (await import("@/lib/assets/asset-store")).getAssetStore()
  listingStore = (await import("@/lib/marketplace/listing-store")).getListingStore()
  await assetStore.create(asset())
  await listingStore.create(listing("l_gumtree", "gumtree", "active"))
  await listingStore.create(listing("l_facebook", "facebook", "active"))
})

afterEach(() => {
  vi.unstubAllEnvs()
})

async function storedAsset() {
  return assetStore.get("asset_1")
}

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
    expect((await storedAsset())?.saleStatus).toBe("sold")
    expect((await listingStore.get("l_gumtree"))?.status).toBe("sold")
    const getResponse = await route.GET(
      new Request("http://localhost/api/marketplace", { headers: adminHeaders })
    )
    const listData = await getResponse.json()
    expect(listData.summary).toMatchObject({ active: 0, pendingRemoval: 1, potentialRevenue: 0 })
  })

  it("rejects an invalid amount", async () => {
    const response = await post({ action: "mark-sold", assetId: "asset_1", saleAmount: -1 })
    expect(response.status).toBe(400)
    expect((await storedAsset())?.saleStatus).toBe("for_sale")
  })

  it("returns 404 for an unknown asset", async () => {
    const response = await post({ action: "mark-sold", assetId: "nope", saleAmount: 10 })
    expect(response.status).toBe(404)
  })

  it("does not stamp listings when the asset update does not persist", async () => {
    vi.spyOn(assetStore, "update").mockResolvedValueOnce(null)
    const response = await post({
      action: "mark-sold",
      assetId: "asset_1",
      saleAmount: 10,
      soldListingId: "l_gumtree",
    })
    expect(response.status).toBe(404)
    expect((await listingStore.get("l_gumtree"))?.itemSoldAt).toBeUndefined()
    expect((await listingStore.get("l_gumtree"))?.status).toBe("active")
  })

  it("hides listings from a signed-in user without Marketplace", async () => {
    const response = await route.GET(
      new Request("http://localhost/api/marketplace", { headers: operatorHeaders })
    )
    expect(response.status).toBe(403)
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
    expect((await storedAsset())?.saleStatus).toBe("for_sale")
  })

  it("is allowed for a non-admin who was given the Marketplace responsibility", async () => {
    const response = await post(
      { action: "mark-sold", assetId: "asset_1", saleAmount: 10, soldListingId: "l_gumtree" },
      {
        ...adminHeaders,
        "x-user-id": "user-mom",
        "x-user-role": "resident",
        "x-user-responsibilities": JSON.stringify(["Marketplace"]),
      }
    )
    expect(response.status).toBe(200)
    expect((await storedAsset())?.saleStatus).toBe("sold")
  })
})

describe("POST /api/marketplace mark-sold with Baserow down", () => {
  it("answers 503 instead of pretending the sale was saved", async () => {
    vi.stubEnv("BASEROW_API_TOKEN", "test-token")
    vi.stubEnv("BASEROW_TABLE_SALE_ASSETS", "601")
    vi.stubEnv("BASEROW_TABLE_MARKETPLACE_LISTINGS", "602")
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("connection refused")))
    try {
      const response = await post({ action: "mark-sold", assetId: "asset_1", saleAmount: 10 })
      expect(response.status).toBe(503)
    } finally {
      vi.unstubAllGlobals()
    }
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
