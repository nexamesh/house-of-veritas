import { createRecordStoreResolver } from "@/lib/repositories/marketplace-repository"

const DEMO_DATA_ENABLED = process.env.ALLOW_DEMO_DATA === "true"

export const LISTING_STATUSES = [
  "draft",
  "pending",
  "active",
  "sold",
  "expired",
  "cancelled",
] as const
export type ListingStatus = (typeof LISTING_STATUSES)[number]
export type RemovalStatus = "pending" | "removed"

export const ENQUIRY_STATUSES = ["new", "replied", "declined", "accepted"] as const
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number]

/** A buyer message or offer, logged by hand (no platform exposes messages by API). */
export interface Enquiry {
  id: string
  buyerName: string
  /** Phone number the buyer gave, if any (used for WhatsApp replies). */
  buyerPhone?: string
  message: string
  /** Offer in whole rands, if the buyer named a price. */
  offerAmount?: number
  status: EnquiryStatus
  createdAt: string
  updatedAt?: string
}

// Listing interface
export interface MarketplaceListing {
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
  status: ListingStatus
  /**
   * Set when the asset sold elsewhere and this listing still has to be taken down
   * on its platform. "removed" once the seller confirms it is gone.
   */
  removalStatus?: RemovalStatus
  /** Final sale amount in integer cents, on the listing the asset sold through. */
  saleAmountCents?: number
  soldAt?: string
  /** When the item sold on any channel (set on all of its listings, even for a private sale). */
  itemSoldAt?: string
  listingUrl?: string
  externalListingId?: string
  manualInstructions?: string
  views?: number
  inquiries?: number
  /** Buyer messages and offers that came in through this platform. */
  enquiries?: Enquiry[]
  /**
   * True when the item was edited after this ad went up, so the change still has
   * to be copied onto the platform by hand.
   */
  needsUpdate?: boolean
  updatedAt?: string
  createdAt: string
  expiresAt?: string
}

export const DEMO_LISTINGS: MarketplaceListing[] = [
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

// Persisted in Postgres (ESTATE_BACKEND=postgres), else Baserow, else memory; see marketplace-repository.
export const getListingStore = createRecordStoreResolver<MarketplaceListing>({
  collection: "marketplace_listings",
  tableEnvVar: "BASEROW_TABLE_MARKETPLACE_LISTINGS",
  seed: () => (DEMO_DATA_ENABLED ? DEMO_LISTINGS : []),
})
