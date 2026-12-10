import type { ListingStatus, MarketplaceListing } from "@/lib/marketplace/listing-store"

/** What a seller needs to know about one platform's ad, in plain words. */
export type PlatformState = "draft" | "live" | "take_down" | "removed" | "sold" | "ended"

export interface PlatformListingView {
  listingId: string
  platform: string
  state: PlatformState
  price: number
  listingUrl?: string
  needsUpdate: boolean
}

/** One item for sale and its ads across platforms. */
export interface ItemListingGroup {
  assetId: string
  name: string
  photo?: string
  /** Lowest asking price across the item's open ads (or all ads once none are open). */
  price: number
  sold: boolean
  platforms: PlatformListingView[]
  /** Buyer messages not yet answered, across all platforms. */
  newEnquiries: number
  /** Posted ads that still show old details after an edit. */
  adsToUpdate: number
  updatedAt: string
}

const ENDED_STATUSES: readonly ListingStatus[] = ["expired", "cancelled"]

export function platformState(listing: MarketplaceListing): PlatformState {
  if (listing.removalStatus === "pending") return "take_down"
  if (listing.removalStatus === "removed") return "removed"
  if (listing.status === "sold") return "sold"
  if (listing.status === "active") return "live"
  if (ENDED_STATUSES.includes(listing.status)) return "ended"
  return "draft"
}

const OPEN_STATES: readonly PlatformState[] = ["draft", "live", "take_down"]

/**
 * Group per-platform listings into one entry per item, newest first. Items that
 * still need attention (open ads) come before sold or ended ones.
 */
export function groupListingsByItem(listings: readonly MarketplaceListing[]): ItemListingGroup[] {
  const byAsset = new Map<string, MarketplaceListing[]>()
  for (const listing of listings) {
    const key = listing.assetId || listing.id
    byAsset.set(key, [...(byAsset.get(key) ?? []), listing])
  }

  const groups: ItemListingGroup[] = []
  for (const [assetId, items] of byAsset) {
    const platforms = items.map((l) => ({
      listingId: l.id,
      platform: l.platform,
      state: platformState(l),
      price: l.price,
      listingUrl: l.listingUrl,
      needsUpdate: l.needsUpdate === true,
    }))
    const open = platforms.filter((p) => OPEN_STATES.includes(p.state))
    const pricePool = open.length > 0 ? open : platforms
    groups.push({
      assetId,
      name: items[0].assetName || items[0].title,
      photo: items.flatMap((l) => l.photos ?? [])[0],
      price: Math.min(...pricePool.map((p) => p.price)),
      sold: items.some((l) => l.status === "sold" || l.itemSoldAt !== undefined),
      platforms,
      newEnquiries: items.reduce(
        (n, l) => n + (l.enquiries ?? []).filter((e) => e.status === "new").length,
        0
      ),
      adsToUpdate: platforms.filter((p) => p.needsUpdate && p.state === "live").length,
      updatedAt:
        items
          .map((l) => l.soldAt ?? l.createdAt)
          .sort()
          .at(-1) ?? "",
    })
  }

  const needsAttention = (g: ItemListingGroup) =>
    g.newEnquiries > 0 ||
    g.adsToUpdate > 0 ||
    g.platforms.some((p) => p.state === "take_down") ||
    (!g.sold && g.platforms.some((p) => OPEN_STATES.includes(p.state)))

  return groups.sort((a, b) => {
    const attention = Number(needsAttention(b)) - Number(needsAttention(a))
    if (attention !== 0) return attention
    return b.updatedAt.localeCompare(a.updatedAt)
  })
}
