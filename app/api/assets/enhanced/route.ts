import { NextResponse } from "next/server"
import { withAuth } from "@/lib/auth/rbac"
import { photoListSchema } from "@/lib/assets/photos"
import { ASSET_CATEGORIES, type AssetCategory } from "@/lib/constants/asset-categories"
import { logger } from "@/lib/logger"
import { MarketplaceStoreError } from "@/lib/repositories/marketplace-repository"
import {
  getAssetStore,
  type Asset,
  type AssetCondition,
  type SaleStatus,
} from "@/lib/assets/asset-store"

export { ASSET_CATEGORIES, type AssetCategory }
export type { Asset, AssetCondition, SaleStatus }

// Azure AI Configuration (with mock fallback)
const AZURE_AI_CONFIG = {
  endpoint: process.env.AZURE_AI_ENDPOINT,
  apiKey: process.env.AZURE_AI_KEY,
  documentIntelligenceEndpoint: process.env.AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT,
  documentIntelligenceKey: process.env.AZURE_DOCUMENT_INTELLIGENCE_KEY,
}

// Check if Azure AI is configured
export function isAzureAIConfigured(): boolean {
  return !!(AZURE_AI_CONFIG.endpoint && AZURE_AI_CONFIG.apiKey)
}

function handleStoreError(error: unknown, message: string) {
  if (error instanceof MarketplaceStoreError) {
    return NextResponse.json({ error: "Asset storage is unavailable" }, { status: 503 })
  }
  logger.error(message, { error: error instanceof Error ? error.message : String(error) })
  return NextResponse.json({ error: message }, { status: 500 })
}

// GET - List assets with filters
export const GET = withAuth(async (request) => {
  try {
    return await listAssets(request)
  } catch (error: unknown) {
    return handleStoreError(error, "Failed to load assets")
  }
})

async function listAssets(request: Request) {
  const { searchParams } = new URL(request.url)
  const category = searchParams.get("category") as AssetCategory | null
  const condition = searchParams.get("condition") as AssetCondition | null
  const saleStatus = searchParams.get("saleStatus") as SaleStatus | null
  const responsible = searchParams.get("responsible")
  const search = searchParams.get("search")

  let filteredAssets = await getAssetStore().list()

  if (category) {
    filteredAssets = filteredAssets.filter((a) => a.category === category)
  }
  if (condition) {
    filteredAssets = filteredAssets.filter((a) => a.condition === condition)
  }
  if (saleStatus) {
    filteredAssets = filteredAssets.filter((a) => a.saleStatus === saleStatus)
  }
  if (responsible) {
    filteredAssets = filteredAssets.filter((a) => a.responsiblePerson === responsible)
  }
  if (search) {
    const searchLower = search.toLowerCase()
    filteredAssets = filteredAssets.filter(
      (a) =>
        a.name.toLowerCase().includes(searchLower) ||
        a.description.toLowerCase().includes(searchLower) ||
        a.brand?.toLowerCase().includes(searchLower) ||
        a.tags.some((t) => t.toLowerCase().includes(searchLower))
    )
  }

  // Calculate summary
  const summary = {
    total: filteredAssets.length,
    totalValue: filteredAssets.reduce((sum, a) => sum + (a.currentValue || 0), 0),
    forSale: filteredAssets.filter((a) => a.saleStatus === "for_sale").length,
    needsAttention: filteredAssets.filter(
      (a) => a.condition === "poor" || a.condition === "needs_repair"
    ).length,
    byCategory: Object.keys(ASSET_CATEGORIES).reduce(
      (acc, cat) => {
        acc[cat] = filteredAssets.filter((a) => a.category === cat).length
        return acc
      },
      {} as Record<string, number>
    ),
  }

  const { loadStorageOptions } = await import("@/lib/storage-options")
  const storageOptions = await loadStorageOptions()

  return NextResponse.json({
    assets: filteredAssets,
    summary,
    categories: ASSET_CATEGORIES,
    storageOptions,
  })
}

// POST - Create new asset
export const POST = withAuth(async (request) => {
  try {
    const body = await request.json()
    const {
      name,
      description,
      category,
      condition = "good",
      brand,
      model,
      serialNumber,
      purchaseDate,
      purchasePrice,
      currentValue,
      location,
      storageOption,
      photos = [],
      tags = [],
      saleStatus = "not_for_sale",
      salePrice,
    } = body

    if (!name || !category) {
      return NextResponse.json({ error: "name and category are required" }, { status: 400 })
    }

    const parsedPhotos = photoListSchema.safeParse(photos)
    if (!parsedPhotos.success) {
      return NextResponse.json({ error: "Invalid photos" }, { status: 400 })
    }

    const { loadStorageOptions } = await import("@/lib/storage-options")
    const storageOptions = await loadStorageOptions()
    const resolvedStorage =
      storageOption && storageOptions.includes(storageOption)
        ? storageOption
        : location || storageOptions[0]

    const responsiblePerson = ASSET_CATEGORIES[category as AssetCategory]?.responsible || "hans"

    const newAsset: Asset = {
      id: `asset_${Date.now()}`,
      name,
      description: description || "",
      category,
      condition,
      brand,
      model,
      serialNumber,
      purchaseDate,
      purchasePrice,
      currentValue: currentValue || purchasePrice,
      location: location || resolvedStorage,
      storageOption: resolvedStorage,
      responsiblePerson,
      photos: parsedPhotos.data,
      maintenanceHistory: [],
      saleStatus,
      salePrice,
      tags,
      lastInventoryCheck: new Date().toISOString().split("T")[0],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }

    await getAssetStore().create(newAsset)

    return NextResponse.json({
      success: true,
      asset: newAsset,
    })
  } catch (error: unknown) {
    return handleStoreError(error, "Failed to create asset")
  }
})

// PUT - Update asset
export const PUT = withAuth(async (request) => {
  try {
    const body = await request.json()
    const { id, ...updates } = body

    if (!id) {
      return NextResponse.json({ error: "Asset ID required" }, { status: 400 })
    }

    if (updates.photos !== undefined) {
      const parsedPhotos = photoListSchema.safeParse(updates.photos)
      if (!parsedPhotos.success) {
        return NextResponse.json({ error: "Invalid photos" }, { status: 400 })
      }
      updates.photos = parsedPhotos.data
    }

    const store = getAssetStore()
    const existing = await store.get(id)
    if (!existing) {
      return NextResponse.json({ error: "Asset not found" }, { status: 404 })
    }

    // Update responsible person if category changed
    if (updates.category && updates.category !== existing.category) {
      updates.responsiblePerson = ASSET_CATEGORIES[updates.category as AssetCategory]?.responsible
    }

    const updated = await store.update({
      ...existing,
      ...updates,
      updatedAt: new Date().toISOString(),
    })
    if (!updated) {
      return NextResponse.json({ error: "Asset not found" }, { status: 404 })
    }

    return NextResponse.json({
      success: true,
      asset: updated,
    })
  } catch (error: unknown) {
    return handleStoreError(error, "Failed to update asset")
  }
})

// DELETE - Remove asset
export const DELETE = withAuth(async (request) => {
  const { searchParams } = new URL(request.url)
  const id = searchParams.get("id")

  if (!id) {
    return NextResponse.json({ error: "Asset ID required" }, { status: 400 })
  }

  try {
    const removed = await getAssetStore().remove(id)
    if (!removed) {
      return NextResponse.json({ error: "Asset not found" }, { status: 404 })
    }

    return NextResponse.json({
      success: true,
      deleted: id,
    })
  } catch (error: unknown) {
    return handleStoreError(error, "Failed to delete asset")
  }
})
