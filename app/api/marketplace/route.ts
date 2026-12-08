import { NextResponse } from "next/server"
import {
  MarketplaceService,
  MarketplaceListing as ServiceListing,
} from "@/lib/services/marketplace-service"
import { withAuth, withRole } from "@/lib/auth/rbac"
import { buildListingPack, LISTING_PACK_PLATFORMS } from "@/lib/services/listing-pack"
import { z } from "zod"
import { logger } from "@/lib/logger"
import {
  createRecordStoreResolver,
  MarketplaceStoreError,
} from "@/lib/repositories/marketplace-repository"

const DEMO_DATA_ENABLED = process.env.ALLOW_DEMO_DATA === "true"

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
    platform: "olx",
    enabled: true,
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
  olx: {
    name: "OLX",
    url: "https://www.olx.co.za",
    postUrl: "https://www.olx.co.za/post",
    icon: "🟡",
    categories: ["vehicles", "electronics", "furniture"],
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

// Listing interface
interface MarketplaceListing {
  id: string
  assetId: string
  assetName: string
  platform: string
  listingType: "fixed_price" | "auction" | "best_offer"
  price: number
  reservePrice?: number
  title: string
  description: string
  photos: string[]
  category: string
  condition: string
  location: string
  contactPhone: string
  contactEmail: string
  status: "draft" | "pending" | "active" | "sold" | "expired" | "cancelled"
  listingUrl?: string
  externalListingId?: string
  manualInstructions?: string
  views?: number
  inquiries?: number
  createdAt: string
  expiresAt?: string
}

const DEMO_LISTINGS: MarketplaceListing[] = [
  {
    id: "listing_001",
    assetId: "asset_003",
    assetName: "Bosch GWS 22-230 Angle Grinder",
    platform: "gumtree",
    listingType: "fixed_price",
    price: 650,
    title: "Bosch 230mm Angle Grinder - Good Condition",
    description:
      "Bosch GWS 22-230 angle grinder, 2200W. Well maintained, works perfectly. New brushes fitted Aug 2025. Selling due to upgrade.",
    photos: ["/assets/grinder-1.jpg"],
    category: "tools",
    condition: "fair",
    location: "Stellenbosch",
    contactPhone: "+27711488390",
    contactEmail: "sales@houseofv.com",
    status: "active",
    listingUrl: "https://gumtree.co.za/a-123456",
    views: 45,
    inquiries: 3,
    createdAt: "2026-02-15T10:00:00Z",
    expiresAt: "2026-03-15T10:00:00Z",
  },
  {
    id: "listing_002",
    assetId: "asset_005",
    assetName: "Weber Genesis II E-410",
    platform: "gumtree",
    listingType: "fixed_price",
    price: 15000,
    title: "Weber Genesis II 4-Burner Gas Braai - Excellent Condition",
    description:
      "Premium Weber Genesis II E-410 gas braai. 4 burners, stainless steel. Regularly cleaned and maintained. Cover included. Ideal for entertaining.",
    photos: ["/assets/braai-1.jpg"],
    category: "outdoor",
    condition: "good",
    location: "Stellenbosch",
    contactPhone: "+27711488390",
    contactEmail: "sales@houseofv.com",
    status: "active",
    listingUrl: "https://gumtree.co.za/a-789012",
    views: 128,
    inquiries: 7,
    createdAt: "2026-02-10T10:00:00Z",
    expiresAt: "2026-03-10T10:00:00Z",
  },
]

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
  photos: z.array(z.string().max(2048)).max(50).default([]),
  negotiable: z.boolean().optional(),
  platforms: z
    .array(z.enum(LISTING_PACK_PLATFORMS))
    .min(1)
    .default([...LISTING_PACK_PLATFORMS]),
})

// Persisted in Baserow when BASEROW_TABLE_MARKETPLACE_LISTINGS is set; memory otherwise.
const getListingStore = createRecordStoreResolver<MarketplaceListing>({
  collection: "marketplace_listings",
  tableEnvVar: "BASEROW_TABLE_MARKETPLACE_LISTINGS",
  seed: () => (DEMO_DATA_ENABLED ? DEMO_LISTINGS : []),
})

function storeUnavailable() {
  return NextResponse.json({ error: "Listing storage is unavailable" }, { status: 503 })
}

// GET - List marketplace listings or get platforms
export const GET = withAuth(async (request) => {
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
    active: filteredListings.filter((l) => l.status === "active").length,
    totalViews: filteredListings.reduce((sum, l) => sum + (l.views || 0), 0),
    totalInquiries: filteredListings.reduce((sum, l) => sum + (l.inquiries || 0), 0),
    potentialRevenue: filteredListings
      .filter((l) => l.status === "active")
      .reduce((sum, l) => sum + l.price, 0),
  }

  return NextResponse.json({
    listings: filteredListings,
    summary,
  })
}

// POST - Create listing or auto-publish
export const POST = withRole("admin")(async (request) => {
  try {
    const body = await request.json()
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
        photos,
        category,
        condition,
        location,
      } = body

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
        images: photos || [],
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

// PUT - Update listing status
export const PUT = withRole("admin")(async (request) => {
  try {
    const body = await request.json()
    const { id, status, views, inquiries, listingUrl } = body

    if (!id) {
      return NextResponse.json({ error: "Listing ID required" }, { status: 400 })
    }

    const store = getListingStore()
    const listing = await store.get(id)
    if (!listing) {
      return NextResponse.json({ error: "Listing not found" }, { status: 404 })
    }

    if (status) listing.status = status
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
