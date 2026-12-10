import { NextResponse } from "next/server"
import { isHttpsPhotoUrl, photoListSchema } from "@/lib/assets/photos"
import {
  MarketplaceService,
  MarketplaceListing as ServiceListing,
} from "@/lib/services/marketplace-service"
import { withResponsibility } from "@/lib/auth/rbac"
import {
  buildListingPack,
  LISTING_PACK_MAX_PHOTOS,
  LISTING_PACK_PLATFORMS,
} from "@/lib/services/listing-pack"
import { z } from "zod"
import { logger } from "@/lib/logger"
import { MarketplaceStoreError } from "@/lib/repositories/marketplace-repository"
import { getListingStore, type MarketplaceListing } from "@/lib/marketplace/listing-store"
import { getAssetStore, type Asset } from "@/lib/assets/asset-store"
import {
  extractComparablesFromScreenshots,
  isSluicePricingConfigured,
  suggestListingPrice,
} from "@/lib/integrations/sluice-pricing"
import { rateLimitAsync } from "@/lib/auth/rate-limit"
import {
  comparableListSchema,
  MAX_SCREENSHOT_DATA_URL_LENGTH,
  MAX_SCREENSHOTS,
  omitPricesAboveHelperCeiling,
  pricingItemSchema,
  screenshotListSchema,
  type PastSale,
} from "@/lib/marketplace/pricing"
import { applySale, confirmRemoval, markSoldInputSchema } from "@/lib/marketplace/sale"
import {
  addEnquiry,
  addEnquirySchema,
  httpsUrl,
  applyItemEdit,
  confirmUpdated,
  editItemSchema,
  markPosted,
  markPostedSchema,
  updateEnquirySchema,
  updateEnquiryStatus,
} from "@/lib/marketplace/listing-manager"

// Initialize marketplace service with environment configs
const marketplaceConfigs = [
  {
    platform: "gumtree",
    enabled: true,
    credentials: process.env.GUMTREE_USERNAME
      ? {
          username: process.env.GUMTREE_USERNAME,
          password: process.env.GUMTREE_PASSWORD,
        }
      : undefined,
  },
  {
    platform: "facebook",
    enabled: !!process.env.FACEBOOK_ACCESS_TOKEN,
    credentials: process.env.FACEBOOK_ACCESS_TOKEN
      ? {
          accessToken: process.env.FACEBOOK_ACCESS_TOKEN,
        }
      : undefined,
    settings: {
      pageId: process.env.FACEBOOK_PAGE_ID,
    },
  },
  {
    platform: "bidorbuy",
    enabled: !!process.env.BIDORBUY_API_KEY,
    credentials: process.env.BIDORBUY_API_KEY
      ? {
          apiKey: process.env.BIDORBUY_API_KEY,
        }
      : undefined,
  },
  {
    platform: "autotrader",
    enabled: !!process.env.AUTOTRADER_DEALER_ID,
    credentials: process.env.AUTOTRADER_API_KEY
      ? {
          apiKey: process.env.AUTOTRADER_API_KEY,
        }
      : undefined,
    settings: {
      dealerId: process.env.AUTOTRADER_DEALER_ID,
    },
  },
]

const marketplaceService = new MarketplaceService(marketplaceConfigs)

// Marketplace platforms (for UI display)
const MARKETPLACE_PLATFORMS = {
  gumtree: {
    name: "Gumtree",
    url: "https://www.gumtree.co.za",
    postUrl: "https://www.gumtree.co.za/post",
    icon: "🟢",
    categories: ["vehicles", "electronics", "furniture", "tools"],
    hasApi: false,
  },
  facebook: {
    name: "Facebook Marketplace",
    url: "https://www.facebook.com/marketplace",
    postUrl: "https://www.facebook.com/marketplace/create",
    icon: "🔵",
    categories: ["all"],
    hasApi: true,
    configured: !!process.env.FACEBOOK_ACCESS_TOKEN,
  },
  // No seller API. The seller posts the ad by hand.
  junkmail: {
    name: "Junk Mail",
    url: "https://www.junkmail.co.za",
    postUrl: "https://www.junkmail.co.za",
    icon: "🟠",
    categories: ["all"],
    hasApi: false,
  },
  bidorbuy: {
    name: "BidOrBuy",
    url: "https://www.bidorbuy.co.za",
    postUrl: "https://www.bidorbuy.co.za/jsp/tradesimple/User2SellerSingleItem.jsp",
    icon: "🔴",
    categories: ["all"],
    supportsAuction: true,
    hasApi: true,
    configured: !!process.env.BIDORBUY_API_KEY,
  },
  autotrader: {
    name: "AutoTrader",
    url: "https://www.autotrader.co.za",
    postUrl: "https://www.autotrader.co.za/sell",
    icon: "🚗",
    categories: ["vehicles"],
    hasApi: true,
    configured: !!process.env.AUTOTRADER_DEALER_ID,
  },
}

// Upper bound keeps cent conversion exact and rejects typos like an extra 000s.
const MAX_LISTING_PRICE_RANDS = 10_000_000

const listingPackSchema = z.object({
  title: z.string().trim().min(1).max(500),
  description: z.string().max(20_000).default(""),
  price: z
    .number()
    .finite()
    .positive()
    .max(MAX_LISTING_PRICE_RANDS)
    // Platforms take whole rands; a price that rounds to R0 would list the item for free.
    .refine((rands) => Math.round(Math.round(rands * 100) / 100) >= 1, {
      message: "Price must be at least R1 after rounding to whole rands",
    }),
  condition: z.string().trim().max(60).optional(),
  location: z.string().trim().max(100).optional(),
  province: z.string().trim().max(60).optional(),
  photos: z.array(z.string().max(2048)).max(LISTING_PACK_MAX_PHOTOS).default([]),
  negotiable: z.boolean().optional(),
  platforms: z
    .array(z.enum(LISTING_PACK_PLATFORMS))
    .min(1)
    .default([...LISTING_PACK_PLATFORMS]),
})

function priceHelpUnavailable() {
  return NextResponse.json(
    { error: "Price help is unavailable right now. Set the price yourself or try again later." },
    { status: 503 }
  )
}

const MAX_PAST_SALES = 15

function usableSaleCents(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 1
}

function soldAtMillis(soldAt: string | undefined): number {
  if (!soldAt) return Number.NEGATIVE_INFINITY
  const parsed = Date.parse(soldAt)
  return Number.isFinite(parsed) ? parsed : Number.NEGATIVE_INFINITY
}

/** Our own completed sales: same category first, then the newest sale. */
async function loadPastSales(category?: string): Promise<PastSale[]> {
  let assets: Asset[]
  try {
    assets = await getAssetStore().list()
  } catch (error: unknown) {
    // Past sales only sharpen the estimate; pricing still works without them.
    logger.warn("Past sales unavailable for pricing", {
      error: error instanceof Error ? error.message : String(error),
    })
    return []
  }
  return assets
    .filter((a) => a.saleStatus === "sold" && usableSaleCents(a.saleAmountCents))
    .sort((a, b) => {
      const categoryRank = Number(b.category === category) - Number(a.category === category)
      if (categoryRank !== 0) return categoryRank
      return soldAtMillis(b.soldAt) - soldAtMillis(a.soldAt)
    })
    .slice(0, MAX_PAST_SALES)
    .map((a) => ({
      name: a.name,
      category: a.category,
      condition: a.condition,
      saleAmountCents: a.saleAmountCents as number,
      soldAt: a.soldAt,
    }))
}

function storeUnavailable() {
  return NextResponse.json({ error: "Listing storage is unavailable" }, { status: 503 })
}

function invalid(error: z.ZodError) {
  return NextResponse.json(
    { error: error.issues[0]?.message ?? "Invalid request" },
    { status: 400 }
  )
}

// GET - List marketplace listings or get platforms. Listings include prices,
// photos, ad URLs and contact details (buyer names and phone numbers), so this is
// the same Marketplace gate as the writes. Admins still bypass withResponsibility.
export const GET = withResponsibility("Marketplace")(async (request) => {
  try {
    return await listListings(request)
  } catch (error: unknown) {
    if (error instanceof MarketplaceStoreError) return storeUnavailable()
    throw error
  }
})

async function listListings(request: Request) {
  const { searchParams } = new URL(request.url)
  const action = searchParams.get("action")
  const platform = searchParams.get("platform")
  const status = searchParams.get("status")
  const assetId = searchParams.get("assetId")

  // Get available platforms
  if (action === "platforms") {
    return NextResponse.json({
      platforms: MARKETPLACE_PLATFORMS,
    })
  }

  // Filter listings
  let filteredListings = await getListingStore().list()

  if (platform) {
    filteredListings = filteredListings.filter((l) => l.platform === platform)
  }
  if (status) {
    filteredListings = filteredListings.filter((l) => l.status === status)
  }
  if (assetId) {
    filteredListings = filteredListings.filter((l) => l.assetId === assetId)
  }

  // Summary
  const summary = {
    total: filteredListings.length,
    active: filteredListings.filter((l) => l.status === "active" && !l.removalStatus).length,
    totalViews: filteredListings.reduce((sum, l) => sum + (l.views || 0), 0),
    totalInquiries: filteredListings.reduce((sum, l) => sum + (l.inquiries || 0), 0),
    pendingRemoval: filteredListings.filter((l) => l.removalStatus === "pending").length,
    potentialRevenue: filteredListings
      .filter((l) => l.status === "active" && !l.removalStatus)
      .reduce((sum, l) => sum + l.price, 0),
  }

  return NextResponse.json({
    listings: filteredListings,
    summary,
  })
}

// POST - Create listing or auto-publish
// Largest legitimate body is a full set of screenshots; anything bigger is refused
// before it is buffered and parsed.
const MAX_POST_BODY_BYTES = MAX_SCREENSHOTS * MAX_SCREENSHOT_DATA_URL_LENGTH + 100_000
// Each screenshot parse is a paid vision call, so cap it per user on top of the generic limit.
const PARSE_COMPARABLES_LIMIT = 10
const PARSE_COMPARABLES_WINDOW_MS = 60 * 60 * 1000

class BodyTooLargeError extends Error {}

/**
 * Content-Length is only a hint: a chunked request has none, so the cap is also
 * enforced while reading, stopping as soon as the limit is crossed.
 */
async function readJsonWithLimit(request: Request, maxBytes: number): Promise<unknown> {
  const reader = request.body?.getReader()
  if (!reader) return JSON.parse("")
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel()
      throw new BodyTooLargeError()
    }
    chunks.push(value)
  }
  return JSON.parse(new TextDecoder().decode(Buffer.concat(chunks)))
}

export const POST = withResponsibility("Marketplace")(async (request, context) => {
  try {
    if (Number(request.headers.get("content-length") ?? 0) > MAX_POST_BODY_BYTES) {
      return NextResponse.json({ error: "Request too large" }, { status: 413 })
    }
    let body: Record<string, any>
    try {
      body = (await readJsonWithLimit(request, MAX_POST_BODY_BYTES)) as Record<string, any>
    } catch (error: unknown) {
      if (error instanceof BodyTooLargeError) {
        return NextResponse.json({ error: "Request too large" }, { status: 413 })
      }
      throw error
    }
    const { action } = body

    // Generate listing content using AI (mock)
    if (action === "generate-listing") {
      const { assetId, assetName, category, condition, brand, model, price, description } = body

      // In production: Use Azure AI to generate optimized listing
      const generatedListing = {
        title: `${brand ? brand + " " : ""}${model || assetName} - ${condition.charAt(0).toUpperCase() + condition.slice(1)} Condition`,
        description: `${description}\n\nKey Features:\n• Brand: ${brand || "N/A"}\n• Model: ${model || "N/A"}\n• Condition: ${condition}\n• Location: Stellenbosch, Western Cape\n\nSerious buyers only. Price negotiable for quick sale.\n\nContact via Gumtree or call/WhatsApp.`,
        suggestedPrice: price,
        suggestedPlatforms: Object.entries(MARKETPLACE_PLATFORMS)
          .filter(([_, p]) => p.categories.includes("all") || p.categories.includes(category))
          .map(([key, p]) => ({ id: key, name: p.name, icon: p.icon })),
        keywords: [brand, model, category, condition].filter(Boolean),
      }

      return NextResponse.json({
        success: true,
        generated: generatedListing,
      })
    }

    // Build ready-to-paste text, price and photo list per platform
    if (action === "parse-comparables") {
      const parsed = z.object({ screenshots: screenshotListSchema }).safeParse(body)
      if (!parsed.success) {
        return NextResponse.json(
          { error: "Upload 1 to 6 JPEG, PNG or WebP screenshots" },
          { status: 400 }
        )
      }
      if (!isSluicePricingConfigured()) return priceHelpUnavailable()
      const limit = await rateLimitAsync(
        `parse-comparables:${context.userId}`,
        PARSE_COMPARABLES_LIMIT,
        PARSE_COMPARABLES_WINDOW_MS
      )
      if (!limit.allowed) {
        return NextResponse.json(
          { error: "Too many screenshot reads. Try again later." },
          { status: 429 }
        )
      }
      const comparables = await extractComparablesFromScreenshots(parsed.data.screenshots)
      if (comparables === null) return priceHelpUnavailable()
      return NextResponse.json({
        data: { comparables },
        summary: { found: comparables.length },
      })
    }

    if (action === "suggest-price") {
      const candidate = body as {
        item?: { purchasePriceCents?: number; askingPriceCents?: number }
        comparables?: Array<{ priceCents?: unknown }>
      }
      const capped = candidate.item
        ? omitPricesAboveHelperCeiling({
            item: candidate.item,
            comparables: Array.isArray(candidate.comparables) ? candidate.comparables : [],
          })
        : null
      const parsed = z
        .object({ item: pricingItemSchema, comparables: comparableListSchema.default([]) })
        .safeParse(capped ? { ...body, item: capped.item, comparables: capped.comparables } : body)
      if (!parsed.success) {
        return NextResponse.json({ error: "Invalid price request" }, { status: 400 })
      }
      if (!isSluicePricingConfigured()) return priceHelpUnavailable()
      const pastSales = await loadPastSales(parsed.data.item.category)
      const suggestion = await suggestListingPrice({
        item: parsed.data.item,
        comparables: parsed.data.comparables,
        pastSales,
      })
      if (suggestion === null) return priceHelpUnavailable()
      return NextResponse.json({
        data: suggestion,
        summary: { comparables: parsed.data.comparables.length, pastSales: pastSales.length },
      })
    }

    if (action === "listing-pack") {
      const parsed = listingPackSchema.safeParse(body)
      if (!parsed.success) {
        return NextResponse.json(
          {
            error: "Invalid listing pack request",
            issues: parsed.error.issues.map((i) => ({
              path: i.path.join("."),
              message: i.message,
            })),
          },
          { status: 400 }
        )
      }
      const input = parsed.data
      const pack = buildListingPack(
        {
          title: input.title,
          description: input.description,
          priceCents: Math.round(input.price * 100),
          condition: input.condition,
          location: {
            city: input.location || "Stellenbosch",
            province: input.province ?? "Western Cape",
          },
          photos: input.photos,
          negotiable: input.negotiable,
        },
        input.platforms
      )

      return NextResponse.json({
        data: pack,
        summary: {
          platforms: pack.packs.map((p) => p.platform),
          truncated: pack.packs.some((p) => p.truncated.title || p.truncated.description),
          rejectedPhotos: pack.rejectedPhotos.length,
        },
      })
    }

    // Auto-publish to multiple platforms using real marketplace service
    if (action === "auto-publish") {
      const {
        assetId,
        assetName,
        platforms,
        title,
        description,
        price,
        category,
        condition,
        location,
      } = body

      const parsedPhotos = photoListSchema.safeParse(body.photos ?? [])
      if (!parsedPhotos.success) {
        return NextResponse.json({ error: "Invalid photos" }, { status: 400 })
      }
      const photos = parsedPhotos.data

      // Prepare listing data for the marketplace service
      const listingData: ServiceListing = {
        title,
        description,
        price,
        currency: "ZAR",
        category,
        condition,
        location: {
          city: location || "Stellenbosch",
          province: "Western Cape",
        },
        // Platform APIs fetch images themselves, so only absolute https URLs are
        // usable; our own uploads are auth-protected same-origin paths.
        images: photos.filter(isHttpsPhotoUrl),
        contactName: "House of Veritas",
        contactPhone: "+27711488390",
        contactEmail: "sales@houseofv.com",
      }

      // Publish to all selected platforms
      const publishResults = await marketplaceService.publishToMultiplePlatforms(
        listingData,
        platforms
      )

      // Create local listings for tracking. Publishing has already happened at
      // this point, so a storage failure must not hide the external links: the
      // caller needs them to avoid publishing the same item twice on retry.
      const newListings: MarketplaceListing[] = []
      let persistenceFailed = false

      for (const result of publishResults) {
        const platformKey = result.platform
        const platform = MARKETPLACE_PLATFORMS[platformKey as keyof typeof MARKETPLACE_PLATFORMS]

        if (!platform) continue

        const listing: MarketplaceListing = {
          id: `listing_${Date.now()}_${platformKey}`,
          assetId,
          assetName,
          platform: platformKey,
          listingType: "fixed_price",
          price,
          title,
          description,
          photos: photos || [],
          category,
          condition,
          location: location || "Stellenbosch",
          contactPhone: "+27711488390",
          contactEmail: "sales@houseofv.com",
          status: result.requiresManualAction ? "pending" : result.success ? "active" : "draft",
          listingUrl: result.listingUrl,
          externalListingId: result.listingId,
          manualInstructions: result.manualInstructions,
          createdAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        }

        if (persistenceFailed) {
          newListings.push(listing)
          continue
        }
        try {
          newListings.push(await getListingStore().create(listing))
        } catch (error: unknown) {
          if (!(error instanceof MarketplaceStoreError)) throw error
          persistenceFailed = true
          newListings.push(listing)
        }
      }

      if (persistenceFailed) {
        logger.error("Published listings could not be saved", {
          platforms: publishResults.map((r) => r.platform),
          externalListingIds: publishResults.map((r) => r.listingId).filter(Boolean),
        })
        return NextResponse.json({
          success: false,
          persisted: false,
          error:
            "Published, but the listings could not be saved. Do not publish again; keep these links.",
          listings: newListings,
          publishResults,
        })
      }

      return NextResponse.json({
        success: true,
        listings: newListings,
        publishResults,
        platformsInfo: marketplaceService.getSupportedPlatforms(),
        note: publishResults.some((r) => r.requiresManualAction)
          ? "Some listings require manual completion. See instructions for each platform."
          : "All listings published successfully.",
      })
    }

    // Legacy auto-publish (backwards compatibility)
    if (action === "auto-publish-legacy") {
      const {
        assetId,
        assetName,
        platforms,
        title,
        description,
        price,
        photos,
        category,
        condition,
        location,
      } = body

      const newListings: MarketplaceListing[] = []
      const publishResults: Array<{
        platform: string
        success: boolean
        url?: string
        error?: string
      }> = []

      for (const platformKey of platforms) {
        const platform = MARKETPLACE_PLATFORMS[platformKey as keyof typeof MARKETPLACE_PLATFORMS]
        if (!platform) continue

        // In production: Actually post to marketplace APIs
        // For now, create local listings with post URLs
        const listing: MarketplaceListing = {
          id: `listing_${Date.now()}_${platformKey}`,
          assetId,
          assetName,
          platform: platformKey,
          listingType: "fixed_price",
          price,
          title,
          description,
          photos: photos || [],
          category,
          condition,
          location: location || "Stellenbosch",
          contactPhone: "+27711488390",
          contactEmail: "sales@houseofv.com",
          status: "draft", // Would be 'active' after actual posting
          createdAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        }

        newListings.push(await getListingStore().create(listing))

        publishResults.push({
          platform: platformKey,
          success: true,
          url: platform.postUrl,
        })
      }

      return NextResponse.json({
        success: true,
        listings: newListings,
        publishResults,
        note: "Listings created as drafts. Visit each platform to complete posting.",
      })
    }

    // Mark an asset as sold, record the amount, and flag other live listings for removal
    if (action === "mark-sold") {
      const parsed = markSoldInputSchema.safeParse(body)
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message ?? "Invalid request" },
          { status: 400 }
        )
      }

      const assetStore = getAssetStore()
      const listingStore = getListingStore()
      const asset = await assetStore.get(parsed.data.assetId)
      const assetListings = (await listingStore.list()).filter(
        (l) => l.assetId === parsed.data.assetId
      )
      const result = applySale(asset ?? undefined, assetListings, parsed.data)
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: result.status })
      }

      // Persist the asset sale before stamping itemSoldAt. /sell treats that stamp
      // as sold and hides the only retry, and it never loads the asset itself.
      // On Postgres both writes commit together; a failed asset update leaves
      // the listings unsold so "It sold" stays available.
      if (assetStore.backend === "postgres" && listingStore.backend === "postgres") {
        const { replaceMarketplaceRecords } =
          await import("@/lib/repositories/marketplace-repository-postgres")
        const missing = await replaceMarketplaceRecords([
          { collection: "sale_assets", record: result.asset },
          ...result.listings.map((listing) => ({
            collection: "marketplace_listings",
            record: listing,
          })),
        ])
        if (missing === result.asset.id) {
          return NextResponse.json({ error: "Asset not found" }, { status: 404 })
        }
        if (missing) return storeUnavailable()
      } else {
        const savedAsset = await assetStore.update(result.asset)
        if (!savedAsset) {
          return NextResponse.json({ error: "Asset not found" }, { status: 404 })
        }
        for (const updated of result.listings) {
          const savedListing = await listingStore.update(updated)
          if (!savedListing) return storeUnavailable()
        }
      }

      logger.info("Asset marked as sold", {
        assetId: result.asset.id,
        soldVia: result.asset.soldVia,
        pendingRemovals: result.removalChecklist.length,
      })

      return NextResponse.json({
        success: true,
        asset: result.asset,
        listings: result.listings,
        removalChecklist: result.removalChecklist.map((task) => ({
          ...task,
          platformName:
            MARKETPLACE_PLATFORMS[task.platform as keyof typeof MARKETPLACE_PLATFORMS]?.name ??
            task.platform,
          manageUrl:
            task.listingUrl ??
            MARKETPLACE_PLATFORMS[task.platform as keyof typeof MARKETPLACE_PLATFORMS]?.url,
        })),
      })
    }

    // Edit an item's title/description/price across all its ads
    if (action === "edit-item") {
      const parsed = editItemSchema.safeParse(body)
      if (!parsed.success) return invalid(parsed.error)
      const listingStore = getListingStore()
      const itemListings = (await listingStore.list()).filter(
        (l) => l.assetId === parsed.data.assetId
      )
      const result = applyItemEdit(itemListings, parsed.data, new Date().toISOString())
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: result.status })
      }
      for (const updated of result.value) {
        if (itemListings.find((l) => l.id === updated.id) !== updated) {
          await listingStore.update(updated)
        }
      }
      if (parsed.data.price !== undefined) {
        const assetStore = getAssetStore()
        const asset = await assetStore.get(parsed.data.assetId)
        if (asset && asset.salePrice !== parsed.data.price) {
          await assetStore.update({
            ...asset,
            salePrice: parsed.data.price,
            updatedAt: new Date().toISOString(),
          })
        }
      }
      return NextResponse.json({ success: true, listings: result.value })
    }

    // The seller posted a draft ad on its platform
    if (action === "mark-posted") {
      const parsed = markPostedSchema.safeParse(body)
      if (!parsed.success) return invalid(parsed.error)
      const listingStore = getListingStore()
      const result = markPosted(
        (await listingStore.get(parsed.data.listingId)) ?? undefined,
        parsed.data.listingUrl,
        new Date().toISOString()
      )
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: result.status })
      }
      await listingStore.update(result.value)
      return NextResponse.json({ success: true, listing: result.value })
    }

    // The seller copied the latest edit onto the platform
    if (action === "confirm-updated") {
      const { listingId } = body
      if (typeof listingId !== "string" || !listingId) {
        return NextResponse.json({ error: "listingId is required" }, { status: 400 })
      }
      const listingStore = getListingStore()
      const result = confirmUpdated(
        (await listingStore.get(listingId)) ?? undefined,
        new Date().toISOString()
      )
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: result.status })
      }
      await listingStore.update(result.value)
      return NextResponse.json({ success: true, listing: result.value })
    }

    // Log a buyer message or offer
    if (action === "add-enquiry") {
      const parsed = addEnquirySchema.safeParse(body)
      if (!parsed.success) return invalid(parsed.error)
      const listingStore = getListingStore()
      const result = addEnquiry(
        (await listingStore.get(parsed.data.listingId)) ?? undefined,
        parsed.data,
        `enq_${globalThis.crypto.randomUUID()}`,
        new Date().toISOString()
      )
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: result.status })
      }
      await listingStore.update(result.value.listing)
      return NextResponse.json(
        { success: true, enquiry: result.value.enquiry, listing: result.value.listing },
        { status: 201 }
      )
    }

    // Mark a buyer message replied / declined / accepted
    if (action === "update-enquiry") {
      const parsed = updateEnquirySchema.safeParse(body)
      if (!parsed.success) return invalid(parsed.error)
      const listingStore = getListingStore()
      const result = updateEnquiryStatus(
        (await listingStore.get(parsed.data.listingId)) ?? undefined,
        parsed.data.enquiryId,
        parsed.data.status,
        new Date().toISOString()
      )
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: result.status })
      }
      await listingStore.update(result.value)
      return NextResponse.json({ success: true, listing: result.value })
    }

    // Confirm a listing was taken down on its platform after the asset sold
    if (action === "confirm-removed") {
      const { listingId } = body
      if (typeof listingId !== "string" || !listingId) {
        return NextResponse.json({ error: "listingId is required" }, { status: 400 })
      }
      const listingStore = getListingStore()
      const result = confirmRemoval((await listingStore.get(listingId)) ?? undefined)
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: result.status })
      }
      await listingStore.update(result.listing)
      return NextResponse.json({ success: true, listing: result.listing })
    }

    // Create single listing
    const {
      assetId,
      assetName,
      platform,
      listingType = "fixed_price",
      price,
      title,
      description,
      photos,
      category,
      condition,
      location,
    } = body

    if (!assetId || !platform || !price || !title) {
      return NextResponse.json(
        { error: "assetId, platform, price, and title are required" },
        { status: 400 }
      )
    }

    const newListing: MarketplaceListing = {
      id: `listing_${Date.now()}`,
      assetId,
      assetName: assetName || "",
      platform,
      listingType,
      price,
      title,
      description: description || "",
      photos: photos || [],
      category: category || "other",
      condition: condition || "good",
      location: location || "Stellenbosch",
      contactPhone: "+27711488390",
      contactEmail: "sales@houseofv.com",
      status: "draft",
      createdAt: new Date().toISOString(),
    }

    await getListingStore().create(newListing)

    return NextResponse.json({
      success: true,
      listing: newListing,
      postUrl: MARKETPLACE_PLATFORMS[platform as keyof typeof MARKETPLACE_PLATFORMS]?.postUrl,
    })
  } catch (error: unknown) {
    if (error instanceof MarketplaceStoreError) return storeUnavailable()
    logger.error("Marketplace listing operation failed", {
      error: error instanceof Error ? error.message : String(error),
    })
    return NextResponse.json({ error: "Operation failed" }, { status: 500 })
  }
})

// PUT - Update view and inquiry counts, or replace the ad link. Status changes
// go through mark-sold so a sold item cannot be reopened from this route.
export const PUT = withResponsibility("Marketplace")(async (request) => {
  try {
    const body = await request.json()
    const parsed = z
      .object({
        id: z.string().trim().min(1, "Listing ID required"),
        status: z.unknown().optional(),
        views: z.number().int().nonnegative().optional(),
        inquiries: z.number().int().nonnegative().optional(),
        listingUrl: httpsUrl.optional(),
      })
      .safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid listing update" },
        { status: 400 }
      )
    }
    if (parsed.data.status !== undefined) {
      return NextResponse.json(
        { error: "Use It sold to record a sale. This update cannot change status." },
        { status: 400 }
      )
    }
    const { id, views, inquiries, listingUrl } = parsed.data

    const store = getListingStore()
    const listing = await store.get(id)
    if (!listing) {
      return NextResponse.json({ error: "Listing not found" }, { status: 404 })
    }

    if (views !== undefined) listing.views = views
    if (inquiries !== undefined) listing.inquiries = inquiries
    if (listingUrl) listing.listingUrl = listingUrl

    const updated = await store.update(listing)
    if (!updated) {
      return NextResponse.json({ error: "Listing not found" }, { status: 404 })
    }

    return NextResponse.json({
      success: true,
      listing: updated,
    })
  } catch (error: unknown) {
    if (error instanceof MarketplaceStoreError) return storeUnavailable()
    logger.error("Marketplace listing update failed", {
      error: error instanceof Error ? error.message : String(error),
    })
    return NextResponse.json({ error: "Update failed" }, { status: 500 })
  }
})
