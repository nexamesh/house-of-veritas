import type { AssetCategory } from "@/lib/constants/asset-categories"
import { createRecordStoreResolver } from "@/lib/repositories/marketplace-repository"

const DEMO_DATA_ENABLED = process.env.ALLOW_DEMO_DATA === "true"

// Asset Conditions
export type AssetCondition = "excellent" | "good" | "fair" | "poor" | "needs_repair" | "for_parts"

// Sale Status
export type SaleStatus = "not_for_sale" | "for_sale" | "pending_sale" | "sold"

// Asset interface
export interface Asset {
  id: string
  name: string
  description: string
  category: AssetCategory
  condition: AssetCondition
  brand?: string
  model?: string
  serialNumber?: string
  purchaseDate?: string
  purchasePrice?: number
  currentValue?: number
  location: string
  storageOption?: string
  responsiblePerson: string
  photos: string[]
  maintenanceHistory: Array<{
    date: string
    type: string
    cost: number
    notes: string
  }>
  saleStatus: SaleStatus
  /** Asking price in rands. */
  salePrice?: number
  /** Final agreed sale amount in integer cents, set when the asset is marked sold. */
  saleAmountCents?: number
  /** ISO timestamp of the sale, set when the asset is marked sold. */
  soldAt?: string
  /** Marketplace platform the asset sold through, or "private" for an off-platform sale. */
  soldVia?: string
  saleListings?: Array<{
    platform: string
    listingId: string
    listingUrl: string
    status: "active" | "sold" | "expired"
  }>
  tags: string[]
  lastInventoryCheck: string
  createdAt: string
  updatedAt: string
}

export const DEMO_ASSETS: Asset[] = [
  {
    id: "asset_001",
    name: "Toyota Hilux 2.8 GD-6",
    description: "Double cab bakkie, white, leather seats, canopy",
    category: "vehicles",
    condition: "good",
    brand: "Toyota",
    model: "Hilux 2.8 GD-6",
    serialNumber: "AHTBB3CD109012345",
    purchaseDate: "2022-03-15",
    purchasePrice: 650000,
    currentValue: 520000,
    location: "Garage",
    storageOption: "garage",
    responsiblePerson: "charl",
    photos: ["/assets/hilux-1.jpg", "/assets/hilux-2.jpg"],
    maintenanceHistory: [
      { date: "2025-11-15", type: "Full Service", cost: 4500, notes: "Oil, filters, brake pads" },
    ],
    saleStatus: "not_for_sale",
    tags: ["vehicle", "bakkie", "work"],
    lastInventoryCheck: "2026-02-01",
    createdAt: "2022-03-15T10:00:00Z",
    updatedAt: "2026-02-20T10:00:00Z",
  },
  {
    id: "asset_002",
    name: "Husqvarna Automower 450X",
    description: "Robotic lawn mower, covers up to 5000m²",
    category: "garden_equipment",
    condition: "excellent",
    brand: "Husqvarna",
    model: "Automower 450X",
    serialNumber: "HSQ450X2024001",
    purchaseDate: "2024-01-10",
    purchasePrice: 45000,
    currentValue: 38000,
    location: "Garden Shed",
    storageOption: "garden shed",
    responsiblePerson: "lucky",
    photos: ["/assets/automower-1.jpg"],
    maintenanceHistory: [],
    saleStatus: "not_for_sale",
    tags: ["garden", "automated", "premium"],
    lastInventoryCheck: "2026-02-15",
    createdAt: "2024-01-10T10:00:00Z",
    updatedAt: "2026-02-15T10:00:00Z",
  },
  {
    id: "asset_003",
    name: "Bosch GWS 22-230 Angle Grinder",
    description: "230mm angle grinder, 2200W",
    category: "workshop_tools",
    condition: "fair",
    brand: "Bosch",
    model: "GWS 22-230",
    purchaseDate: "2020-06-20",
    purchasePrice: 2800,
    currentValue: 800,
    location: "Workshop",
    storageOption: "workshop",
    responsiblePerson: "charl",
    photos: [],
    maintenanceHistory: [
      { date: "2025-08-10", type: "Brush replacement", cost: 150, notes: "Carbon brushes worn" },
    ],
    saleStatus: "for_sale",
    salePrice: 650,
    tags: ["power-tool", "workshop"],
    lastInventoryCheck: "2026-02-10",
    createdAt: "2020-06-20T10:00:00Z",
    updatedAt: "2026-02-20T10:00:00Z",
  },
  {
    id: "asset_004",
    name: 'Samsung 65" QLED TV',
    description: "Smart TV, 4K, Wall mounted in lounge",
    category: "electronics",
    condition: "excellent",
    brand: "Samsung",
    model: "QN65Q80C",
    serialNumber: "SAM65Q80C2023456",
    purchaseDate: "2023-11-25",
    purchasePrice: 28000,
    currentValue: 22000,
    location: "Main Lounge",
    storageOption: "main lounge",
    responsiblePerson: "hans",
    photos: ["/assets/tv-1.jpg"],
    maintenanceHistory: [],
    saleStatus: "not_for_sale",
    tags: ["electronics", "entertainment", "smart-home"],
    lastInventoryCheck: "2026-02-01",
    createdAt: "2023-11-25T10:00:00Z",
    updatedAt: "2026-02-01T10:00:00Z",
  },
  {
    id: "asset_005",
    name: "Weber Genesis II E-410",
    description: "4-burner gas braai, stainless steel",
    category: "outdoor_furniture",
    condition: "good",
    brand: "Weber",
    model: "Genesis II E-410",
    purchaseDate: "2021-12-15",
    purchasePrice: 32000,
    currentValue: 18000,
    location: "Patio",
    storageOption: "patio",
    responsiblePerson: "lucky",
    photos: ["/assets/braai-1.jpg"],
    maintenanceHistory: [
      { date: "2025-09-01", type: "Deep clean", cost: 0, notes: "Annual cleaning" },
    ],
    saleStatus: "for_sale",
    salePrice: 15000,
    saleListings: [
      {
        platform: "Gumtree",
        listingId: "GT123456",
        listingUrl: "https://gumtree.co.za/123",
        status: "active",
      },
    ],
    tags: ["outdoor", "braai", "entertainment"],
    lastInventoryCheck: "2026-02-05",
    createdAt: "2021-12-15T10:00:00Z",
    updatedAt: "2026-02-20T10:00:00Z",
  },
]

// Persisted in Postgres (ESTATE_BACKEND=postgres), else Baserow when BASEROW_TABLE_SALE_ASSETS
// is set, else memory; see marketplace-repository.
// This is a separate table from BASEROW_TABLE_ASSETS (the check-out register),
// whose row shape is different.
export const getAssetStore = createRecordStoreResolver<Asset>({
  collection: "sale_assets",
  tableEnvVar: "BASEROW_TABLE_SALE_ASSETS",
  seed: () => (DEMO_DATA_ENABLED ? DEMO_ASSETS : []),
})
