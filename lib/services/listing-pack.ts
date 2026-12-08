/**
 * House of Veritas - Listing packs
 *
 * Gumtree and Facebook Marketplace have no posting API we can use, so the
 * seller pastes each listing by hand. A listing pack holds, per platform,
 * the exact title, description, price and photo list to paste, already
 * trimmed to that platform's limits.
 */

export const LISTING_PACK_PLATFORMS = ["gumtree", "facebook"] as const
export type ListingPackPlatform = (typeof LISTING_PACK_PLATFORMS)[number]

/** Most photos one listing-pack request may carry; well above any platform's own limit. */
export const LISTING_PACK_MAX_PHOTOS = 50

interface PlatformLimits {
  name: string
  postUrl: string
  titleMax: number
  descriptionMax: number
  photosMax: number
}

/**
 * Limits per platform.
 * - Gumtree SA: 100-character title and up to 12 photos (Gumtree SA support
 *   article "Top Secrets to Create Successful Gumtree Ads"). No description
 *   limit is published, so we use the same conservative cap as Facebook.
 * - Facebook Marketplace: Meta publishes no title limit for personal
 *   listings; the form has been observed to reject 100 characters, so we cap
 *   at 99. The 5,000-character description cap is Meta's stated vehicle
 *   limit. The 10-photo cap is an assumption kept on the safe side.
 */
export const LISTING_PACK_LIMITS: Record<ListingPackPlatform, PlatformLimits> = {
  gumtree: {
    name: "Gumtree South Africa",
    postUrl: "https://www.gumtree.co.za/post",
    titleMax: 100,
    descriptionMax: 5000,
    photosMax: 12,
  },
  facebook: {
    name: "Facebook Marketplace",
    postUrl: "https://www.facebook.com/marketplace/create/item",
    titleMax: 99,
    descriptionMax: 5000,
    photosMax: 10,
  },
}

export interface ListingPackInput {
  title: string
  description: string
  /** Asking price in integer cents (ZAR). */
  priceCents: number
  condition?: string
  location?: { city: string; province?: string }
  photos?: string[]
  negotiable?: boolean
}

export interface PlatformListingPack {
  platform: ListingPackPlatform
  platformName: string
  postUrl: string
  title: string
  description: string
  price: {
    cents: number
    /** Whole rands as typed into the platform's price box, e.g. "1500". */
    field: string
    /** Human-readable price, e.g. "R1 500". */
    display: string
  }
  photos: string[]
  /** Photos left out because the platform allows fewer. */
  omittedPhotos: string[]
  truncated: { title: boolean; description: boolean }
  /** Everything above as one block of text, ready to copy. */
  pasteText: string
}

export interface ListingPack {
  packs: PlatformListingPack[]
  /** Photos dropped because they are not http(s) URLs or site-relative paths. */
  rejectedPhotos: string[]
}

const ELLIPSIS = "…"

function collapseInline(text: string): string {
  return text.replace(/\s+/g, " ").trim()
}

/** Normalise line endings, trim lines, and allow at most one blank line in a row. */
function tidyMultiline(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

/**
 * Cut text to at most `max` characters, preferring the last word boundary
 * so words are not split. Counts code points so emoji are not broken.
 */
export function truncateAtWord(
  text: string,
  max: number,
  suffix = ""
): { text: string; truncated: boolean } {
  const chars = Array.from(text)
  if (chars.length <= max) return { text, truncated: false }

  const room = max - Array.from(suffix).length
  const head = chars.slice(0, room).join("")
  const lastSpace = head.search(/\s\S*$/)
  // Only back off to a word boundary if it keeps most of the text.
  const cut = lastSpace > room * 0.6 ? head.slice(0, lastSpace) : head
  return { text: cut.replace(/[\s,;:.-]+$/, "") + suffix, truncated: true }
}

/** Whole rands with a space as the thousands separator, e.g. 150000 cents -> "1 500". */
function groupRands(rands: number): string {
  return rands.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ")
}

export function formatListingPrice(priceCents: number): PlatformListingPack["price"] {
  // Both platforms take whole rands; round to the nearest rand.
  const rands = Math.round(priceCents / 100)
  return {
    cents: priceCents,
    field: rands.toString(),
    display: `R${groupRands(rands)}`,
  }
}

function isUsablePhoto(photo: string): boolean {
  if (photo.startsWith("/") && !photo.startsWith("//")) return true
  try {
    const url = new URL(photo)
    return url.protocol === "https:" || url.protocol === "http:"
  } catch {
    return false
  }
}

function splitPhotos(photos: string[]): { usable: string[]; rejected: string[] } {
  const usable: string[] = []
  const rejected: string[] = []
  for (const raw of photos) {
    const photo = raw.trim()
    if (!photo) continue
    if (!isUsablePhoto(photo)) rejected.push(photo)
    else if (!usable.includes(photo)) usable.push(photo)
  }
  return { usable, rejected }
}

function buildDescriptionFooter(input: ListingPackInput): string {
  const lines: string[] = []
  if (input.condition) lines.push(`Condition: ${collapseInline(input.condition)}`)
  if (input.location?.city) {
    const place = [input.location.city, input.location.province]
      .filter((p): p is string => Boolean(p && p.trim()))
      .map(collapseInline)
      .join(", ")
    lines.push(`Collection in ${place}`)
  }
  if (input.negotiable === true) lines.push("Price negotiable.")
  if (input.negotiable === false) lines.push("Price firm.")
  return lines.join("\n")
}

function buildPlatformPack(
  platform: ListingPackPlatform,
  input: ListingPackInput,
  photos: string[]
): PlatformListingPack {
  const limits = LISTING_PACK_LIMITS[platform]

  const title = truncateAtWord(collapseInline(input.title), limits.titleMax)

  // The footer carries the facts a buyer asks first, so the body gives way to it.
  const footer = buildDescriptionFooter(input)
  const body = tidyMultiline(input.description)
  const separator = footer ? 2 : 0
  const bodyRoom = limits.descriptionMax - Array.from(footer).length - separator
  const trimmedBody = truncateAtWord(body, Math.max(bodyRoom, 0), ELLIPSIS)
  const description = [trimmedBody.text, footer].filter(Boolean).join("\n\n")

  const price = formatListingPrice(input.priceCents)
  const kept = photos.slice(0, limits.photosMax)
  const omittedPhotos = photos.slice(limits.photosMax)

  const pasteText = [
    `${limits.name}`,
    `Post at: ${limits.postUrl}`,
    "",
    `Title: ${title.text}`,
    `Price: ${price.field}`,
    "",
    "Description:",
    description,
    "",
    kept.length
      ? `Photos (${kept.length}, upload in this order):\n${kept.map((p, i) => `${i + 1}. ${p}`).join("\n")}`
      : "Photos: none yet. Listings with photos sell faster.",
  ].join("\n")

  return {
    platform,
    platformName: limits.name,
    postUrl: limits.postUrl,
    title: title.text,
    description,
    price,
    photos: kept,
    omittedPhotos,
    truncated: { title: title.truncated, description: trimmedBody.truncated },
    pasteText,
  }
}

/**
 * Build ready-to-paste listing text for each requested platform.
 * Inputs are expected to be validated at the API boundary.
 */
export function buildListingPack(
  input: ListingPackInput,
  platforms: readonly ListingPackPlatform[] = LISTING_PACK_PLATFORMS
): ListingPack {
  const { usable, rejected } = splitPhotos(input.photos ?? [])
  const unique = Array.from(new Set(platforms))
  return {
    packs: unique.map((platform) => buildPlatformPack(platform, input, usable)),
    rejectedPhotos: rejected,
  }
}
