import { describe, expect, it } from "vitest"
import { POST } from "@/app/api/marketplace/route"

const adminHeaders = {
  "Content-Type": "application/json",
  "x-user-id": "hans",
  "x-user-role": "admin",
  "x-user-email": "hans@example.com",
}

function post(body: unknown, headers: Record<string, string> = adminHeaders) {
  return POST(
    new Request("http://localhost/api/marketplace", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    })
  )
}

describe("POST /api/marketplace action=listing-pack", () => {
  it("returns a pack for both platforms with the price in cents", async () => {
    const response = await post({
      action: "listing-pack",
      title: "Weber braai",
      description: "Four burners.",
      price: 1500.5,
      condition: "Good",
      photos: ["https://example.com/braai.jpg", "ftp://example.com/x.jpg"],
    })

    expect(response.status).toBe(200)
    const json = await response.json()
    expect(json.summary).toEqual({
      platforms: ["gumtree", "facebook"],
      truncated: false,
      rejectedPhotos: 1,
    })
    const [gumtree] = json.data.packs
    expect(gumtree.price).toEqual({ cents: 150050, field: "1501", display: "R1 501" })
    expect(gumtree.photos).toEqual(["https://example.com/braai.jpg"])
    expect(gumtree.description).toContain("Collection in Stellenbosch, Western Cape")
  })

  it("accepts a price that rounds up to R1", async () => {
    const response = await post({ action: "listing-pack", title: "Chair", price: 0.5 })
    expect(response.status).toBe(200)
    const json = await response.json()
    expect(json.data.packs[0].price.field).toBe("1")
  })

  it("limits the pack to the requested platforms", async () => {
    const response = await post({
      action: "listing-pack",
      title: "Chair",
      price: 100,
      platforms: ["facebook"],
    })
    const json = await response.json()
    expect(json.data.packs.map((p: { platform: string }) => p.platform)).toEqual(["facebook"])
  })

  it.each([
    ["missing title", { price: 100 }],
    ["zero price", { title: "Chair", price: 0 }],
    ["price that rounds to R0", { title: "Chair", price: 0.49 }],
    ["price as text", { title: "Chair", price: "100" }],
    ["unknown platform", { title: "Chair", price: 100, platforms: ["olx"] }],
  ])("rejects %s with 400", async (_label, fields) => {
    const response = await post({ action: "listing-pack", ...fields })
    expect(response.status).toBe(400)
    const json = await response.json()
    expect(json.error).toBe("Invalid listing pack request")
  })

  it("requires an admin", async () => {
    const response = await post(
      { action: "listing-pack", title: "Chair", price: 100 },
      {
        "Content-Type": "application/json",
        "x-user-id": "lucky",
        "x-user-role": "operator",
        "x-user-email": "lucky@example.com",
      }
    )
    expect(response.status).toBe(403)
  })
})
