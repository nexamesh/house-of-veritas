import { z } from "zod"
import type { Asset } from "@/lib/assets/asset-store"
import type { ListingStatus, MarketplaceListing } from "@/lib/marketplace/listing-store"

/** Listings in these states may be live on the platform and must be taken down. */
const LIVE_STATUSES: readonly ListingStatus[] = ["pending", "active"]

/** Allow a little clock skew between the browser and the server. */
const MAX_FUTURE_SKEW_MS = 24 * 60 * 60 * 1000

export const markSoldInputSchema = z.object({
  assetId: z.string().trim().min(1, "assetId is required"),
  /** Sale amount in rands, as entered by the seller. Converted to cents for storage. */
  saleAmount: z
    .number({ invalid_type_error: "saleAmount must be a number" })
    .finite()
    .positive("saleAmount must be greater than zero")
    .max(100_000_000, "saleAmount is too large")
    .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, {
      message: "saleAmount can have at most two decimal places",
    }),
  /** The listing the buyer came through. Omit for a private sale. */
  soldListingId: z.string().trim().min(1).optional(),
  /** When the sale happened (ISO date or timestamp). Defaults to now. */
  soldAt: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: "soldAt must be a valid date" })
    .optional(),
})

export type MarkSoldInput = z.infer<typeof markSoldInputSchema>

export function randsToCents(rands: number): number {
  return Math.round(rands * 100)
}

export interface RemovalTask {
  listingId: string
  platform: string
  listingUrl?: string
}

export type MarkSoldResult =
  | {
      ok: true
      asset: Asset
      /** Every listing of the asset, after the sale was applied. */
      listings: MarketplaceListing[]
      /** Listings still live on a platform that the seller must take down. */
      removalChecklist: RemovalTask[]
    }
  | { ok: false; status: 404 | 409 | 422; error: string }

/**
 * Applies a sale to an asset and its listings without touching any store.
 *
 * - The asset becomes `sold` with the sale amount, date and channel.
 * - The listing the buyer came through (if any) becomes `sold`.
 * - Other pending/active listings keep their status but get `removalStatus: "pending"`,
 *   because they are still visible on the platform until the seller takes them down.
 * - Drafts were never posted, so they are simply cancelled.
 */
export function applySale(
  asset: Asset | undefined,
  assetListings: readonly MarketplaceListing[],
  input: MarkSoldInput,
  now: Date = new Date()
): MarkSoldResult {
  if (!asset) {
    return { ok: false, status: 404, error: "Asset not found" }
  }
  if (asset.saleStatus === "sold") {
    return { ok: false, status: 409, error: "Asset is already marked as sold" }
  }

  const soldAtDate = input.soldAt ? new Date(input.soldAt) : now
  if (soldAtDate.getTime() > now.getTime() + MAX_FUTURE_SKEW_MS) {
    return { ok: false, status: 422, error: "soldAt cannot be in the future" }
  }
  const soldAt = soldAtDate.toISOString()

  const soldListing = input.soldListingId
    ? assetListings.find((l) => l.id === input.soldListingId)
    : undefined
  if (input.soldListingId && !soldListing) {
    return { ok: false, status: 422, error: "soldListingId does not belong to this asset" }
  }

  const saleAmountCents = randsToCents(input.saleAmount)

  const updatedListings = assetListings.map((listing): MarketplaceListing => {
    // Every listing records that its item sold, so a private sale (no listing
    // becomes "sold") still reads as sold wherever only listings are loaded.
    const stamped = { ...listing, itemSoldAt: soldAt }
    if (listing.id === soldListing?.id) {
      return { ...stamped, status: "sold", saleAmountCents, soldAt, removalStatus: undefined }
    }
    if (listing.status === "draft") {
      return { ...stamped, status: "cancelled" }
    }
    if (LIVE_STATUSES.includes(listing.status)) {
      return { ...stamped, removalStatus: "pending" }
    }
    return stamped
  })

  const removalChecklist = updatedListings
    .filter((l) => l.removalStatus === "pending")
    .map((l) => ({ listingId: l.id, platform: l.platform, listingUrl: l.listingUrl }))

  return {
    ok: true,
    asset: {
      ...asset,
      saleStatus: "sold",
      saleAmountCents,
      soldAt,
      soldVia: soldListing?.platform ?? "private",
      saleListings: asset.saleListings?.map((sl) => ({
        ...sl,
        status: sl.platform.toLowerCase() === soldListing?.platform ? "sold" : "expired",
      })),
      updatedAt: now.toISOString(),
    },
    listings: updatedListings,
    removalChecklist,
  }
}

export type ConfirmRemovalResult =
  | { ok: true; listing: MarketplaceListing }
  | { ok: false; status: 404 | 409; error: string }

/** Records that the seller took a listing down after the asset sold elsewhere. */
export function confirmRemoval(listing: MarketplaceListing | undefined): ConfirmRemovalResult {
  if (!listing) {
    return { ok: false, status: 404, error: "Listing not found" }
  }
  if (listing.removalStatus !== "pending") {
    return { ok: false, status: 409, error: "Listing is not waiting to be removed" }
  }
  return { ok: true, listing: { ...listing, status: "cancelled", removalStatus: "removed" } }
}
