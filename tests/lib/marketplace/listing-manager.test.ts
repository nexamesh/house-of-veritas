import { describe, expect, it } from "vitest"
import {
  addEnquiry,
  addEnquirySchema,
  applyItemEdit,
  confirmUpdated,
  editItemSchema,
  markPosted,
  markPostedSchema,
  updateEnquiryStatus,
} from "@/lib/marketplace/listing-manager"
import type { MarketplaceListing } from "@/lib/marketplace/listing-store"

const NOW = "2026-12-10T08:00:00.000Z"

function listing(overrides: Partial<MarketplaceListing> = {}): MarketplaceListing {
  return {
    id: "l1",
    assetId: "a1",
    assetName: "Weber braai",
    platform: "gumtree",
    listingType: "fixed_price",
    price: 15000,
    title: "Weber braai",
    description: "Good condition",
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

describe("editItemSchema", () => {
  it("needs at least one change", () => {
    expect(editItemSchema.safeParse({ assetId: "a1" }).success).toBe(false)
  })

  it("rejects part-rand and zero prices", () => {
    expect(editItemSchema.safeParse({ assetId: "a1", price: 99.5 }).success).toBe(false)
    expect(editItemSchema.safeParse({ assetId: "a1", price: 0 }).success).toBe(false)
  })
})

describe("applyItemEdit", () => {
  it("flags posted ads for a manual update and changes drafts quietly", () => {
    const result = applyItemEdit(
      [listing({ id: "live" }), listing({ id: "draft", status: "draft" })],
      { assetId: "a1", price: 14000 },
      NOW
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const [live, draft] = result.value
    expect(live).toMatchObject({ price: 14000, needsUpdate: true, updatedAt: NOW })
    expect(draft.price).toBe(14000)
    expect(draft.needsUpdate).toBeUndefined()
  })

  it("leaves an ad untouched when nothing actually changed", () => {
    const original = listing()
    const result = applyItemEdit([original], { assetId: "a1", price: 15000 }, NOW)
    expect(result.ok && result.value[0]).toBe(original)
  })

  it("refuses unknown and sold items", () => {
    expect(applyItemEdit([], { assetId: "a1", price: 1 }, NOW)).toMatchObject({ status: 404 })
    expect(
      applyItemEdit([listing({ status: "sold" })], { assetId: "a1", price: 1 }, NOW)
    ).toMatchObject({ ok: false, status: 409 })
  })
})

describe("markPosted", () => {
  it("makes a draft live with its link", () => {
    const result = markPosted(listing({ status: "draft" }), "https://www.gumtree.co.za/a-1", NOW)
    expect(result).toMatchObject({
      ok: true,
      value: { status: "active", listingUrl: "https://www.gumtree.co.za/a-1", needsUpdate: false },
    })
  })

  it("refuses a draft that a sale cancelled while the form was open", () => {
    const cancelledBySale = listing({ status: "cancelled", itemSoldAt: NOW })
    expect(markPosted(cancelledBySale, undefined, NOW)).toMatchObject({ ok: false, status: 409 })
    expect(applyItemEdit([cancelledBySale], { assetId: "a1", price: 1 }, NOW)).toMatchObject({
      ok: false,
      status: 409,
    })
  })

  it("refuses a sold item and a missing listing", () => {
    expect(markPosted(listing({ status: "sold" }), undefined, NOW)).toMatchObject({ status: 409 })
    expect(markPosted(undefined, undefined, NOW)).toMatchObject({ status: 404 })
  })

  it.each(["active", "expired", "cancelled"] as const)("won't revive a %s listing", (status) => {
    expect(markPosted(listing({ status }), undefined, NOW)).toMatchObject({
      ok: false,
      status: 409,
    })
  })

  it("rejects confirm-updated on a sold listing", () => {
    expect(confirmUpdated(listing({ status: "sold" }), NOW)).toMatchObject({
      ok: false,
      status: 409,
    })
  })

  it("only accepts https links", () => {
    expect(
      markPostedSchema.safeParse({ listingId: "l1", listingUrl: "javascript:alert(1)" }).success
    ).toBe(false)
    expect(markPostedSchema.safeParse({ listingId: "l1", listingUrl: "http://x.co" }).success).toBe(
      false
    )
  })
})

describe("confirmUpdated", () => {
  it("clears the update flag", () => {
    expect(confirmUpdated(listing({ needsUpdate: true }), NOW)).toMatchObject({
      ok: true,
      value: { needsUpdate: false },
    })
    expect(confirmUpdated(undefined, NOW)).toMatchObject({ ok: false, status: 404 })
  })
})

describe("enquiries", () => {
  it("validates the buyer fields", () => {
    expect(addEnquirySchema.safeParse({ listingId: "l1", buyerName: "" }).success).toBe(false)
    expect(
      addEnquirySchema.safeParse({ listingId: "l1", buyerName: "Sipho", buyerPhone: "abc" }).success
    ).toBe(false)
    expect(
      addEnquirySchema.parse({ listingId: "l1", buyerName: "Sipho", buyerPhone: "082 555 1234" })
    ).toMatchObject({ message: "" })
  })

  it("logs an enquiry and keeps the count in step", () => {
    const result = addEnquiry(
      listing(),
      { listingId: "l1", buyerName: "Sipho", message: "Still available?", offerAmount: 12000 },
      "e1",
      NOW
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.enquiry).toEqual({
      id: "e1",
      buyerName: "Sipho",
      message: "Still available?",
      offerAmount: 12000,
      status: "new",
      createdAt: NOW,
    })
    expect(result.value.listing.enquiries).toHaveLength(1)
    expect(result.value.listing.inquiries).toBeUndefined()
  })

  it("does not replace a higher inquiry count", () => {
    const result = addEnquiry(
      listing({ inquiries: 7 }),
      { listingId: "l1", buyerName: "Sipho", message: "" },
      "e1",
      NOW
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.listing.inquiries).toBe(7)
    expect(result.value.listing.enquiries).toHaveLength(1)
  })

  it("updates an enquiry's status and refuses an unknown one", () => {
    const withEnquiry = listing({
      enquiries: [{ id: "e1", buyerName: "Sipho", message: "", status: "new", createdAt: NOW }],
    })
    const result = updateEnquiryStatus(withEnquiry, "e1", "replied", NOW)
    expect(result.ok && result.value.enquiries?.[0].status).toBe("replied")
    expect(updateEnquiryStatus(withEnquiry, "nope", "replied", NOW)).toMatchObject({ status: 404 })
    expect(updateEnquiryStatus(undefined, "e1", "replied", NOW)).toMatchObject({ status: 404 })
  })
})
