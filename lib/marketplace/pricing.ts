import { z } from "zod"

/**
 * Price help for secondhand listings: links to comparable ads, the shape of a
 * comparable, and strict parsers for what the model returns.
 *
 * Comparables come from the seller (typed in, or read from screenshots they
 * took themselves). The app never fetches marketplace pages: Gumtree,
 * Facebook and Bob Shop forbid automated collection, and none offers a
 * public search API.
 */

export const MAX_COMPARABLES = 20
export const MAX_SCREENSHOTS = 6
/** Base64 data URL length cap per screenshot (~4.5MB of image bytes). */
export const MAX_SCREENSHOT_DATA_URL_LENGTH = 6_000_000
/** Highest price the helper will accept or suggest: R5 million, in cents. */
export const MAX_PRICE_CENTS = 500_000_000
export const MAX_HELPER_PRICE_RANDS = MAX_PRICE_CENTS / 100

/**
 * The helper's ceiling is below the listing form's. Drop optional prices and
 * comparables above it so one large ask does not fail the whole suggestion.
 */
export function omitPricesAboveHelperCeiling<T extends { priceCents?: unknown }>(input: {
  item: { purchasePriceCents?: number; askingPriceCents?: number }
  comparables: readonly T[]
}): {
  item: { purchasePriceCents?: number; askingPriceCents?: number }
  comparables: T[]
} {
  const item = { ...input.item }
  if (item.purchasePriceCents !== undefined && item.purchasePriceCents > MAX_PRICE_CENTS) {
    delete item.purchasePriceCents
  }
  if (item.askingPriceCents !== undefined && item.askingPriceCents > MAX_PRICE_CENTS) {
    delete item.askingPriceCents
  }
  return {
    item,
    comparables: input.comparables.filter((comparable) => {
      const cents = comparable.priceCents
      return typeof cents !== "number" || !Number.isFinite(cents) || cents <= MAX_PRICE_CENTS
    }),
  }
}

export interface ComparableSearchLink {
  platform: string
  label: string
  url: string
}

/**
 * Links that open a search for similar items in the seller's own browser.
 * Facebook has a stable search URL; the other sites don't document theirs, so
 * a site-restricted web search is the reliable way in.
 */
export function comparableSearchLinks(query: string): ComparableSearchLink[] {
  const q = query.trim().replace(/\s+/g, " ").slice(0, 120)
  if (!q) return []
  const siteSearch = (site: string) =>
    `https://www.google.com/search?q=${encodeURIComponent(`site:${site} ${q}`)}`
  return [
    {
      platform: "facebook",
      label: "Facebook Marketplace",
      url: `https://www.facebook.com/marketplace/search/?query=${encodeURIComponent(q)}`,
    },
    { platform: "gumtree", label: "Gumtree", url: siteSearch("gumtree.co.za") },
    { platform: "bobshop", label: "Bob Shop", url: siteSearch("bobshop.co.za") },
    { platform: "junkmail", label: "Junk Mail", url: siteSearch("junkmail.co.za") },
  ]
}

const priceCents = z.number().int().positive().max(MAX_PRICE_CENTS)
const shortText = (max: number) => z.string().trim().max(max)

export const comparableSchema = z.object({
  title: shortText(200).min(1),
  priceCents,
  condition: shortText(60).optional(),
  platform: shortText(40).optional(),
  location: shortText(80).optional(),
  /** "sold" when the ad shows the item already sold; otherwise an asking price. */
  status: z.enum(["asking", "sold"]).optional(),
  source: z.enum(["screenshot", "manual"]),
})
export type Comparable = z.infer<typeof comparableSchema>

export const comparableListSchema = z.array(comparableSchema).max(MAX_COMPARABLES)

const SCREENSHOT_DATA_URL = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/

export const screenshotListSchema = z
  .array(
    z
      .string()
      .max(MAX_SCREENSHOT_DATA_URL_LENGTH, "Screenshot too large")
      .regex(SCREENSHOT_DATA_URL, "Screenshots must be JPEG, PNG or WebP")
  )
  .min(1)
  .max(MAX_SCREENSHOTS)

export const pricingItemSchema = z.object({
  name: shortText(200).min(1),
  category: shortText(60).optional(),
  condition: shortText(60).optional(),
  brand: shortText(80).optional(),
  model: shortText(80).optional(),
  description: shortText(2000).optional(),
  purchasePriceCents: priceCents.optional(),
  askingPriceCents: priceCents.optional(),
})
export type PricingItem = z.infer<typeof pricingItemSchema>

/** A past sale of ours, given to the model as the most trustworthy evidence. */
export interface PastSale {
  name: string
  category: string
  condition: string
  saleAmountCents: number
  soldAt?: string
}

export interface PriceSuggestion {
  quickSaleCents: number
  fairCents: number
  bestCaseCents: number
  confidence: "low" | "medium" | "high"
  reasoning: string
}

/** Model output → whole-rand prices in cents. Rands from the model, never floats in cents. */
const suggestionOutputSchema = z.object({
  quickSaleRands: z.number().positive(),
  fairRands: z.number().positive(),
  bestCaseRands: z.number().positive(),
  confidence: z.enum(["low", "medium", "high"]),
  reasoning: z.string().trim().min(1).max(1500),
})

const toCents = (rands: number) => Math.round(rands) * 100

/**
 * Returns null unless the model produced three ordered, plausible prices with a
 * reason. A suggestion we can't trust is not shown at all (fail closed).
 */
export function parsePriceSuggestion(value: unknown): PriceSuggestion | null {
  const parsed = suggestionOutputSchema.safeParse(value)
  if (!parsed.success) return null
  const { quickSaleRands, fairRands, bestCaseRands, confidence, reasoning } = parsed.data
  const quickSaleCents = toCents(quickSaleRands)
  const fairCents = toCents(fairRands)
  const bestCaseCents = toCents(bestCaseRands)
  if (quickSaleCents < 100 || bestCaseCents > MAX_PRICE_CENTS) return null
  if (!(quickSaleCents <= fairCents && fairCents <= bestCaseCents)) return null
  return { quickSaleCents, fairCents, bestCaseCents, confidence, reasoning }
}

const extractedAdSchema = z.object({
  title: z.string().trim().min(1).max(200),
  priceRands: z.number().positive(),
  condition: z.string().trim().max(60).optional().nullable(),
  platform: z.string().trim().max(40).optional().nullable(),
  location: z.string().trim().max(80).optional().nullable(),
  sold: z.boolean().optional().nullable(),
})

/**
 * Keeps only ads with a readable title and a positive price. Anything else the
 * model returned is dropped rather than guessed at.
 */
export function parseExtractedComparables(value: unknown): Comparable[] | null {
  const ads =
    value && typeof value === "object" && "ads" in value ? (value as { ads: unknown }).ads : null
  if (!Array.isArray(ads)) return null
  const comparables: Comparable[] = []
  for (const ad of ads) {
    const parsed = extractedAdSchema.safeParse(ad)
    if (!parsed.success) continue
    const cents = toCents(parsed.data.priceRands)
    if (cents < 100 || cents > MAX_PRICE_CENTS) continue
    comparables.push({
      title: parsed.data.title,
      priceCents: cents,
      condition: parsed.data.condition || undefined,
      platform: parsed.data.platform || undefined,
      location: parsed.data.location || undefined,
      status: parsed.data.sold ? "sold" : "asking",
      source: "screenshot",
    })
    if (comparables.length >= MAX_COMPARABLES) break
  }
  return comparables
}

/** Model replies sometimes wrap JSON in a code fence; anything else unparseable is null. */
export function parseModelJson(content: string): unknown {
  const json = content
    .replace(/```json?\s*/g, "")
    .replace(/```\s*/g, "")
    .trim()
  try {
    return JSON.parse(json) as unknown
  } catch {
    return null
  }
}
