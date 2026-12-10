import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { Asset } from "@/lib/assets/asset-store"
import type { MarketplaceListing } from "@/lib/marketplace/listing-store"
import type { RecordStore } from "@/lib/repositories/marketplace-repository"

type Route = typeof import("@/app/api/marketplace/route")

const managerHeaders = {
  "x-user-id": "user-mom",
  "x-user-role": "resident",
  "x-user-email": "mom@example.test",
  "x-user-responsibilities": JSON.stringify(["Marketplace"]),
  "Content-Type": "application/json",
}
const operatorHeaders = {
  "x-user-id": "charl",
  "x-user-role": "operator",
  "x-user-email": "charl@example.test",
  "Content-Type": "application/json",
}

let route: Route
let assetStore: RecordStore<Asset>
let listingStore: RecordStore<MarketplaceListing>

function listing(id: string, status: MarketplaceListing["status"]): MarketplaceListing {
  return {
    id,
    assetId: "asset_1",
    assetName: "Weber braai",
    platform: id,
    listingType: "fixed_price",
    price: 15000,
    title: "Weber braai",
    description: "",
    photos: [],
    category: "outdoor",
    condition: "good",
    location: "Stellenbosch",
    contactPhone: "",
    contactEmail: "",
    status,
    createdAt: "2026-12-01T00:00:00Z",
  }
}

function post(body: unknown, headers: Record<string, string> = managerHeaders) {
  return route.POST(
    new Request("http://localhost/api/marketplace", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    })
  )
}

beforeEach(async () => {
  vi.stubEnv("ALLOW_DEMO_DATA", "false")
  vi.stubEnv("BASEROW_API_TOKEN", "")
  vi.resetModules()
  route = await import("@/app/api/marketplace/route")
  assetStore = (await import("@/lib/assets/asset-store")).getAssetStore()
  listingStore = (await import("@/lib/marketplace/listing-store")).getListingStore()
  await assetStore.create({
    id: "asset_1",
    name: "Weber braai",
    description: "",
    category: "outdoor_furniture",
    condition: "good",
    location: "Patio",
    responsiblePerson: "lucky",
    photos: [],
    maintenanceHistory: [],
    saleStatus: "for_sale",
    salePrice: 15000,
    tags: [],
    lastInventoryCheck: "2026-12-01",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  })
  await listingStore.create(listing("gumtree", "active"))
  await listingStore.create(listing("junkmail", "draft"))
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("GET /api/marketplace", () => {
  it("is limited to listing managers because listings hold buyer details", async () => {
    const denied = await route.GET(
      new Request("http://localhost/api/marketplace", { headers: operatorHeaders })
    )
    expect(denied.status).toBe(403)
    const allowed = await route.GET(
      new Request("http://localhost/api/marketplace", { headers: managerHeaders })
    )
    expect(allowed.status).toBe(200)
  })

  it("offers Junk Mail and no longer offers OLX", async () => {
    const response = await route.GET(
      new Request("http://localhost/api/marketplace?action=platforms", { headers: managerHeaders })
    )
    const { platforms } = await response.json()
    expect(platforms.junkmail).toMatchObject({ name: "Junk Mail", hasApi: false })
    expect(platforms.olx).toBeUndefined()
  })
})

describe("POST /api/marketplace auto-publish", () => {
  it("hands Junk Mail off for manual posting and tracks it as not yet posted", async () => {
    const response = await post({
      action: "auto-publish",
      assetId: "asset_2",
      assetName: "Chair",
      platforms: ["junkmail"],
      title: "Chair",
      description: "Oak chair",
      price: 500,
      category: "furniture",
      condition: "good",
    })
    expect(response.status).toBe(200)
    const data = await response.json()
    expect(data.publishResults).toEqual([
      expect.objectContaining({ platform: "junkmail", success: true, requiresManualAction: true }),
    ])
    const stored = (await listingStore.list()).filter((l) => l.assetId === "asset_2")
    expect(stored).toEqual([expect.objectContaining({ platform: "junkmail", status: "pending" })])
  })
})

describe("POST /api/marketplace edit-item", () => {
  it("updates every ad, flags the live one and keeps the asset price in step", async () => {
    const response = await post({ action: "edit-item", assetId: "asset_1", price: 14000 })
    expect(response.status).toBe(200)
    expect(await listingStore.get("gumtree")).toMatchObject({ price: 14000, needsUpdate: true })
    const draft = await listingStore.get("junkmail")
    expect(draft?.price).toBe(14000)
    expect(draft?.needsUpdate).toBeUndefined()
    expect((await assetStore.get("asset_1"))?.salePrice).toBe(14000)

    const confirm = await post({ action: "confirm-updated", listingId: "gumtree" })
    expect(confirm.status).toBe(200)
    expect((await listingStore.get("gumtree"))?.needsUpdate).toBe(false)
  })

  it("rejects an invalid price and an unknown item", async () => {
    expect((await post({ action: "edit-item", assetId: "asset_1", price: -5 })).status).toBe(400)
    expect((await post({ action: "edit-item", assetId: "nope", price: 5 })).status).toBe(404)
  })

  it("is refused for a user without the Marketplace responsibility", async () => {
    const response = await post(
      { action: "edit-item", assetId: "asset_1", price: 1 },
      operatorHeaders
    )
    expect(response.status).toBe(403)
    expect((await listingStore.get("gumtree"))?.price).toBe(15000)
  })
})

describe("POST /api/marketplace mark-posted", () => {
  it("makes a draft live with its link", async () => {
    const response = await post({
      action: "mark-posted",
      listingId: "junkmail",
      listingUrl: "https://www.junkmail.co.za/ad/123",
    })
    expect(response.status).toBe(200)
    expect(await listingStore.get("junkmail")).toMatchObject({
      status: "active",
      listingUrl: "https://www.junkmail.co.za/ad/123",
    })
  })

  it("rejects a non-https link", async () => {
    const response = await post({
      action: "mark-posted",
      listingId: "junkmail",
      listingUrl: "javascript:alert(1)",
    })
    expect(response.status).toBe(400)
    expect((await listingStore.get("junkmail"))?.status).toBe("draft")
  })
})

describe("POST /api/marketplace enquiries", () => {
  it("logs an enquiry and updates its status", async () => {
    const created = await post({
      action: "add-enquiry",
      listingId: "gumtree",
      buyerName: "Sipho",
      buyerPhone: "082 555 1234",
      message: "Would you take R12 000?",
      offerAmount: 12000,
    })
    expect(created.status).toBe(201)
    const { enquiry } = await created.json()
    expect(enquiry).toMatchObject({ buyerName: "Sipho", offerAmount: 12000, status: "new" })

    const updated = await post({
      action: "update-enquiry",
      listingId: "gumtree",
      enquiryId: enquiry.id,
      status: "replied",
    })
    expect(updated.status).toBe(200)
    const stored = await listingStore.get("gumtree")
    expect(stored?.enquiries?.[0].status).toBe("replied")
    expect(stored?.inquiries).toBeUndefined()
  })

  it("rejects a missing buyer name, an unknown status and an unknown enquiry", async () => {
    expect((await post({ action: "add-enquiry", listingId: "gumtree" })).status).toBe(400)
    expect(
      (
        await post({
          action: "update-enquiry",
          listingId: "gumtree",
          enquiryId: "e1",
          status: "maybe",
        })
      ).status
    ).toBe(400)
    expect(
      (
        await post({
          action: "update-enquiry",
          listingId: "gumtree",
          enquiryId: "e1",
          status: "replied",
        })
      ).status
    ).toBe(404)
  })
})
