import { z } from "zod"
import {
  ENQUIRY_STATUSES,
  type Enquiry,
  type ListingStatus,
  type MarketplaceListing,
} from "@/lib/marketplace/listing-store"

/** Ads in these states are (or may be) up on the platform, so edits must be copied there. */
const POSTED_STATUSES: readonly ListingStatus[] = ["pending", "active"]
const MAX_PRICE_RANDS = 10_000_000

const wholeRands = z
  .number({ invalid_type_error: "Enter the price as a number" })
  .int("Use whole rands")
  .positive("Price must be more than R0")
  .max(MAX_PRICE_RANDS, "That price looks too large")

export const httpsUrl = z
  .string()
  .trim()
  .max(2048)
  .url("Paste the full link to the ad")
  .refine((v) => v.startsWith("https://"), { message: "The link must start with https://" })

export const editItemSchema = z
  .object({
    assetId: z.string().trim().min(1, "assetId is required"),
    title: z.string().trim().min(1, "The title can't be empty").max(150).optional(),
    description: z.string().trim().max(5000).optional(),
    price: wholeRands.optional(),
  })
  .refine((v) => v.title !== undefined || v.description !== undefined || v.price !== undefined, {
    message: "Nothing to change",
  })
export type EditItemInput = z.infer<typeof editItemSchema>

export const markPostedSchema = z.object({
  listingId: z.string().trim().min(1, "listingId is required"),
  listingUrl: httpsUrl.optional(),
})

export const addEnquirySchema = z.object({
  listingId: z.string().trim().min(1, "listingId is required"),
  buyerName: z.string().trim().min(1, "Add the buyer's name").max(100),
  buyerPhone: z
    .string()
    .trim()
    .max(30)
    .refine((v) => v === "" || /^\+?[\d\s()-]{7,}$/.test(v), {
      message: "That phone number looks wrong",
    })
    .optional(),
  message: z.string().trim().max(2000).default(""),
  offerAmount: wholeRands.optional(),
})
export type AddEnquiryInput = z.infer<typeof addEnquirySchema>

export const updateEnquirySchema = z.object({
  listingId: z.string().trim().min(1, "listingId is required"),
  enquiryId: z.string().trim().min(1, "enquiryId is required"),
  status: z.enum(ENQUIRY_STATUSES),
})

export type ManagerResult<T> =
  | { ok: true; value: T }
  | { ok: false; status: 404 | 409; error: string }

function isSold(listings: readonly MarketplaceListing[]): boolean {
  return listings.some((l) => l.status === "sold" || l.itemSoldAt !== undefined)
}

/**
 * Applies an edit to every ad of an item. Ads already posted get `needsUpdate`
 * so the seller knows to copy the change onto that platform.
 */
export function applyItemEdit(
  listings: readonly MarketplaceListing[],
  input: EditItemInput,
  now: string
): ManagerResult<MarketplaceListing[]> {
  if (listings.length === 0) return { ok: false, status: 404, error: "Item not found" }
  if (isSold(listings)) return { ok: false, status: 409, error: "This item is already sold" }

  return {
    ok: true,
    value: listings.map((l) => {
      const next: MarketplaceListing = {
        ...l,
        title: input.title ?? l.title,
        description: input.description ?? l.description,
        price: input.price ?? l.price,
      }
      const changed =
        next.title !== l.title || next.description !== l.description || next.price !== l.price
      if (!changed) return l
      return {
        ...next,
        needsUpdate: POSTED_STATUSES.includes(l.status) ? true : l.needsUpdate,
        updatedAt: now,
      }
    }),
  }
}

/** The seller posted a draft ad (optionally pasting its link). */
export function markPosted(
  listing: MarketplaceListing | undefined,
  listingUrl: string | undefined,
  now: string
): ManagerResult<MarketplaceListing> {
  if (!listing) return { ok: false, status: 404, error: "Listing not found" }
  // itemSoldAt covers drafts cancelled by a sale, which carry no removal flag.
  if (listing.status === "sold" || listing.removalStatus || listing.itemSoldAt) {
    return { ok: false, status: 409, error: "This item is already sold" }
  }
  // Only an ad that was never posted can be posted. A failed, expired or cancelled
  // listing must not be silently revived to "active".
  if (listing.status !== "draft" && listing.status !== "pending") {
    return { ok: false, status: 409, error: "This listing can't be marked as posted" }
  }
  return {
    ok: true,
    value: {
      ...listing,
      status: "active",
      listingUrl: listingUrl ?? listing.listingUrl,
      needsUpdate: false,
      updatedAt: now,
    },
  }
}

/** The seller copied the latest edit onto the platform. */
export function confirmUpdated(
  listing: MarketplaceListing | undefined,
  now: string
): ManagerResult<MarketplaceListing> {
  if (!listing) return { ok: false, status: 404, error: "Listing not found" }
  if (listing.status === "sold" || listing.removalStatus || listing.itemSoldAt) {
    return { ok: false, status: 409, error: "This item is already sold" }
  }
  return { ok: true, value: { ...listing, needsUpdate: false, updatedAt: now } }
}

export function addEnquiry(
  listing: MarketplaceListing | undefined,
  input: AddEnquiryInput,
  id: string,
  now: string
): ManagerResult<{ listing: MarketplaceListing; enquiry: Enquiry }> {
  if (!listing) return { ok: false, status: 404, error: "Listing not found" }
  const enquiry: Enquiry = {
    id,
    buyerName: input.buyerName,
    ...(input.buyerPhone ? { buyerPhone: input.buyerPhone } : {}),
    message: input.message,
    ...(input.offerAmount !== undefined ? { offerAmount: input.offerAmount } : {}),
    status: "new",
    createdAt: now,
  }
  const enquiries = [...(listing.enquiries ?? []), enquiry]
  return {
    ok: true,
    value: {
      // inquiries is the dashboard counter. The buyer thread is a separate list.
      listing: { ...listing, enquiries, updatedAt: now },
      enquiry,
    },
  }
}

export function updateEnquiryStatus(
  listing: MarketplaceListing | undefined,
  enquiryId: string,
  status: Enquiry["status"],
  now: string
): ManagerResult<MarketplaceListing> {
  if (!listing) return { ok: false, status: 404, error: "Listing not found" }
  const enquiries = listing.enquiries ?? []
  if (!enquiries.some((e) => e.id === enquiryId)) {
    return { ok: false, status: 404, error: "Enquiry not found" }
  }
  return {
    ok: true,
    value: {
      ...listing,
      enquiries: enquiries.map((e) => (e.id === enquiryId ? { ...e, status, updatedAt: now } : e)),
      updatedAt: now,
    },
  }
}
