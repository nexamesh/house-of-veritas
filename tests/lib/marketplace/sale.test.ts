import { describe, expect, it } from "vitest"
import type { Asset } from "@/lib/assets/asset-store"
import type { MarketplaceListing } from "@/lib/marketplace/listing-store"
import {
  applySale,
  confirmRemoval,
  markSoldInputSchema,
  randsToCents,
} from "@/lib/marketplace/sale"

const NOW = new Date("2026-12-07T12:00:00Z")

function makeAsset(overrides: Partial<Asset> = {}): Asset {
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
    ...overrides,
  }
}

function makeListing(
  id: string,
  platform: string,
  status: MarketplaceListing["status"],
  listingUrl?: string
): MarketplaceListing {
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
    listingUrl,
    createdAt: "2026-12-01T00:00:00Z",
  }
}

describe("markSoldInputSchema", () => {
  it("accepts a rand amount with cents", () => {
    const parsed = markSoldInputSchema.safeParse({ assetId: "asset_1", saleAmount: 1234.5 })
    expect(parsed.success).toBe(true)
  })

  it.each([
    [{ assetId: "asset_1", saleAmount: 0 }, "greater than zero"],
    [{ assetId: "asset_1", saleAmount: -5 }, "greater than zero"],
    [{ assetId: "asset_1", saleAmount: 10.005 }, "two decimal places"],
    [{ assetId: "asset_1", saleAmount: "100" }, "must be a number"],
    [{ assetId: "", saleAmount: 100 }, "assetId is required"],
    [{ assetId: "asset_1", saleAmount: 100, soldAt: "not a date" }, "valid date"],
  ])("rejects %j", (input, message) => {
    const parsed = markSoldInputSchema.safeParse(input)
    expect(parsed.success).toBe(false)
    expect(parsed.error?.issues[0]?.message).toContain(message)
  })
})

describe("randsToCents", () => {
  it("rounds away floating-point noise", () => {
    expect(randsToCents(19.99)).toBe(1999)
    expect(randsToCents(0.1 + 0.2)).toBe(30)
  })
})

describe("applySale", () => {
  const listings = [
    makeListing("l_gumtree", "gumtree", "active", "https://gumtree.example/a-1"),
    makeListing("l_facebook", "facebook", "pending"),
    makeListing("l_olx", "olx", "draft"),
    makeListing("l_old", "bidorbuy", "expired"),
  ]

  it("marks the asset and the selling listing as sold and flags the other live listings", () => {
    const result = applySale(
      makeAsset(),
      listings,
      { assetId: "asset_1", saleAmount: 14500, soldListingId: "l_gumtree" },
      NOW
    )

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.asset).toMatchObject({
      saleStatus: "sold",
      saleAmountCents: 1_450_000,
      soldAt: NOW.toISOString(),
      soldVia: "gumtree",
      salePrice: 15000,
    })

    const byId = Object.fromEntries(result.listings.map((l) => [l.id, l]))
    expect(byId.l_gumtree).toMatchObject({ status: "sold", saleAmountCents: 1_450_000 })
    expect(byId.l_gumtree.removalStatus).toBeUndefined()
    expect(byId.l_facebook).toMatchObject({ status: "pending", removalStatus: "pending" })
    expect(byId.l_olx).toMatchObject({ status: "cancelled" })
    expect(byId.l_olx.removalStatus).toBeUndefined()
    expect(byId.l_old).toEqual({ ...listings[3], itemSoldAt: NOW.toISOString() })
    expect(result.listings.every((l) => l.itemSoldAt === NOW.toISOString())).toBe(true)

    expect(result.removalChecklist).toEqual([
      { listingId: "l_facebook", platform: "facebook", listingUrl: undefined },
    ])
  })

  it("records a private sale and asks for every live listing to be removed", () => {
    const result = applySale(makeAsset(), listings, { assetId: "asset_1", saleAmount: 100 }, NOW)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.asset.soldVia).toBe("private")
    expect(result.removalChecklist.map((t) => t.listingId)).toEqual(["l_gumtree", "l_facebook"])
    expect(result.removalChecklist[0].listingUrl).toBe("https://gumtree.example/a-1")
  })

  it("uses the given sale date", () => {
    const result = applySale(
      makeAsset(),
      [],
      { assetId: "asset_1", saleAmount: 100, soldAt: "2026-12-01" },
      NOW
    )
    expect(result.ok && result.asset.soldAt).toBe("2026-12-01T00:00:00.000Z")
  })

  it("updates the asset's own listing references", () => {
    const asset = makeAsset({
      saleListings: [
        { platform: "Gumtree", listingId: "GT1", listingUrl: "u1", status: "active" },
        { platform: "OLX", listingId: "O1", listingUrl: "u2", status: "active" },
      ],
    })
    const result = applySale(
      asset,
      listings,
      { assetId: "asset_1", saleAmount: 100, soldListingId: "l_gumtree" },
      NOW
    )
    expect(result.ok && result.asset.saleListings?.map((s) => s.status)).toEqual([
      "sold",
      "expired",
    ])
  })

  it("returns 404 for an unknown asset", () => {
    expect(applySale(undefined, [], { assetId: "x", saleAmount: 1 }, NOW)).toEqual({
      ok: false,
      status: 404,
      error: "Asset not found",
    })
  })

  it("returns 409 when the asset is already sold", () => {
    const result = applySale(
      makeAsset({ saleStatus: "sold" }),
      [],
      { assetId: "asset_1", saleAmount: 1 },
      NOW
    )
    expect(result).toMatchObject({ ok: false, status: 409 })
  })

  it("returns 422 when the selling listing belongs to another asset", () => {
    const result = applySale(
      makeAsset(),
      listings,
      { assetId: "asset_1", saleAmount: 1, soldListingId: "someone_else" },
      NOW
    )
    expect(result).toMatchObject({ ok: false, status: 422 })
  })

  it("returns 422 for a sale date in the future", () => {
    const result = applySale(
      makeAsset(),
      [],
      { assetId: "asset_1", saleAmount: 1, soldAt: "2026-12-10" },
      NOW
    )
    expect(result).toMatchObject({ ok: false, status: 422 })
  })
})

describe("confirmRemoval", () => {
  it("cancels a listing that was waiting to be removed", () => {
    const listing = { ...makeListing("l1", "gumtree", "active"), removalStatus: "pending" as const }
    expect(confirmRemoval(listing)).toEqual({
      ok: true,
      listing: { ...listing, status: "cancelled", removalStatus: "removed" },
    })
  })

  it("returns 404 for a missing listing", () => {
    expect(confirmRemoval(undefined)).toMatchObject({ ok: false, status: 404 })
  })

  it("returns 409 for a listing that is not waiting to be removed", () => {
    expect(confirmRemoval(makeListing("l1", "gumtree", "active"))).toMatchObject({
      ok: false,
      status: 409,
    })
  })
})
