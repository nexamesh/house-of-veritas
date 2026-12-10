import { describe, expect, it } from "vitest"
import { groupListingsByItem, platformState } from "@/lib/marketplace/listing-groups"
import type { MarketplaceListing } from "@/lib/marketplace/listing-store"

function listing(overrides: Partial<MarketplaceListing>): MarketplaceListing {
  return {
    id: "l1",
    assetId: "a1",
    assetName: "Weber braai",
    platform: "gumtree",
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
    status: "active",
    createdAt: "2026-12-01T00:00:00Z",
    ...overrides,
  }
}

describe("platformState", () => {
  it("maps statuses to seller-facing states", () => {
    expect(platformState(listing({ status: "draft" }))).toBe("draft")
    expect(platformState(listing({ status: "pending" }))).toBe("draft")
    expect(platformState(listing({ status: "active" }))).toBe("live")
    expect(platformState(listing({ status: "sold" }))).toBe("sold")
    expect(platformState(listing({ status: "expired" }))).toBe("ended")
    expect(platformState(listing({ status: "cancelled" }))).toBe("ended")
  })

  it("puts a pending take-down ahead of the listing status", () => {
    expect(platformState(listing({ removalStatus: "pending" }))).toBe("take_down")
    expect(platformState(listing({ removalStatus: "removed" }))).toBe("removed")
  })
})

describe("groupListingsByItem", () => {
  it("returns nothing for no listings", () => {
    expect(groupListingsByItem([])).toEqual([])
  })

  it("groups one item's ads across platforms", () => {
    const groups = groupListingsByItem([
      listing({ id: "g", platform: "gumtree", price: 15000, photos: ["/p1.jpg"] }),
      listing({ id: "f", platform: "facebook", price: 14500, status: "draft" }),
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0]).toMatchObject({
      assetId: "a1",
      name: "Weber braai",
      photo: "/p1.jpg",
      price: 14500,
      sold: false,
    })
    expect(groups[0].platforms.map((p) => [p.platform, p.state])).toEqual([
      ["gumtree", "live"],
      ["facebook", "draft"],
    ])
  })

  it("lists items that need attention before finished ones", () => {
    const groups = groupListingsByItem([
      listing({ id: "s", assetId: "sold", status: "sold", soldAt: "2026-12-09T00:00:00Z" }),
      listing({ id: "o", assetId: "open", createdAt: "2026-11-01T00:00:00Z" }),
    ])
    expect(groups.map((g) => g.assetId)).toEqual(["open", "sold"])
  })

  it("keeps a sold item with an ad still to take down near the top", () => {
    const groups = groupListingsByItem([
      listing({ id: "x", assetId: "done", status: "expired", createdAt: "2026-12-05T00:00:00Z" }),
      listing({ id: "s", assetId: "sold", status: "sold", createdAt: "2026-11-01T00:00:00Z" }),
      listing({
        id: "t",
        assetId: "sold",
        removalStatus: "pending",
        createdAt: "2026-11-01T00:00:00Z",
      }),
    ])
    expect(groups.map((g) => g.assetId)).toEqual(["sold", "done"])
    expect(groups[0].sold).toBe(true)
  })

  it("counts unanswered buyer messages and ads still showing old details", () => {
    const [group] = groupListingsByItem([
      listing({
        id: "g",
        needsUpdate: true,
        enquiries: [
          { id: "e1", buyerName: "A", message: "", status: "new", createdAt: "2026-12-02" },
          { id: "e2", buyerName: "B", message: "", status: "replied", createdAt: "2026-12-02" },
        ],
      }),
      listing({ id: "d", platform: "junkmail", status: "draft", needsUpdate: true }),
    ])
    expect(group.newEnquiries).toBe(1)
    expect(group.adsToUpdate).toBe(1)
  })

  it("treats an item sold privately as sold even though no ad sold", () => {
    const [group] = groupListingsByItem([
      listing({ id: "g", removalStatus: "pending", itemSoldAt: "2026-12-09T00:00:00Z" }),
      listing({
        id: "d",
        platform: "facebook",
        status: "cancelled",
        itemSoldAt: "2026-12-09T00:00:00Z",
      }),
    ])
    expect(group.sold).toBe(true)
  })
})
