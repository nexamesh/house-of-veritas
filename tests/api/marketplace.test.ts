import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { installFakeBaserowTable } from "@/tests/fixtures/fake-baserow-table"

const adminHeaders = {
  "x-user-id": "hans",
  "x-user-role": "admin",
  "x-user-email": "hans@houseofv.com",
  "Content-Type": "application/json",
}

async function loadRoute() {
  vi.resetModules()
  return import("@/app/api/marketplace/route")
}

function post(body: unknown) {
  return new Request("http://localhost/api/marketplace", {
    method: "POST",
    headers: adminHeaders,
    body: JSON.stringify(body),
  })
}

const listingBody = {
  assetId: "asset_003",
  assetName: "Bosch angle grinder",
  platform: "gumtree",
  price: 650,
  title: "Bosch 230mm angle grinder",
  category: "tools",
  condition: "fair",
}

const autoPublishBody = {
  assetId: "asset_003",
  assetName: "Bosch angle grinder",
  platforms: ["gumtree"],
  title: "Bosch 230mm angle grinder",
  description: "Works well",
  price: 650,
  category: "tools",
  condition: "fair",
}

describe("/api/marketplace persistence", () => {
  beforeEach(() => {
    vi.stubEnv("ALLOW_DEMO_DATA", "false")
    vi.stubEnv("BASEROW_API_TOKEN", "test-token")
    vi.stubEnv("BASEROW_API_URL", "https://baserow.test/api")
    vi.stubEnv("BASEROW_TABLE_MARKETPLACE_LISTINGS", "501")
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it("keeps a created listing after the route module is reloaded", async () => {
    const { rows } = installFakeBaserowTable("501")

    const created = await (await loadRoute()).POST(post(listingBody))
    expect(created.status).toBe(200)
    const { listing } = await created.json()
    expect(rows).toHaveLength(1)

    // A fresh module instance stands in for a restarted server.
    const { GET } = await loadRoute()
    const response = await GET(
      new Request("http://localhost/api/marketplace", { headers: adminHeaders })
    )
    expect(response.status).toBe(200)
    const data = await response.json()
    expect(data.listings).toEqual([listing])
    expect(data.summary.total).toBe(1)
  })

  it("persists status updates and returns 404 for unknown listings", async () => {
    installFakeBaserowTable("501")
    const { POST, PUT, GET } = await loadRoute()
    const { listing } = await (await POST(post(listingBody))).json()

    const put = (body: unknown) =>
      PUT(
        new Request("http://localhost/api/marketplace", {
          method: "PUT",
          headers: adminHeaders,
          body: JSON.stringify(body),
        })
      )

    expect((await put({ id: listing.id, status: "sold", inquiries: 4 })).status).toBe(400)
    expect((await put({ id: listing.id, listingUrl: "javascript:alert(1)" })).status).toBe(400)

    const updated = await put({
      id: listing.id,
      inquiries: 4,
      listingUrl: "https://www.gumtree.co.za/a/1",
    })
    expect(updated.status).toBe(200)

    const data = await (
      await GET(new Request("http://localhost/api/marketplace", { headers: adminHeaders }))
    ).json()
    expect(data.listings).toHaveLength(1)
    expect(data.listings[0]).toMatchObject({
      id: listing.id,
      status: "draft",
      inquiries: 4,
      listingUrl: "https://www.gumtree.co.za/a/1",
    })

    expect((await put({ id: "listing_missing", inquiries: 1 })).status).toBe(404)
  })

  it("answers 503 instead of an empty list when Baserow is down", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("down", { status: 502 }))
    )
    const { GET, POST } = await loadRoute()

    const list = await GET(
      new Request("http://localhost/api/marketplace", { headers: adminHeaders })
    )
    expect(list.status).toBe(503)
    expect(await list.json()).toEqual({ error: "Listing storage is unavailable" })

    expect((await POST(post(listingBody))).status).toBe(503)
  })

  it("saves auto-published listings for each platform", async () => {
    const { rows } = installFakeBaserowTable("501")
    const { POST } = await loadRoute()

    const response = await POST(post({ action: "auto-publish", ...autoPublishBody }))
    const data = await response.json()

    expect(data.success).toBe(true)
    expect(rows.map((r) => JSON.parse(String(r.Data)).platform)).toEqual(["gumtree"])
  })

  it("still returns publish links when listings cannot be saved after publishing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("down", { status: 502 }))
    )
    const { POST } = await loadRoute()

    const response = await POST(post({ action: "auto-publish", ...autoPublishBody }))

    expect(response.status).toBe(200)
    const data = await response.json()
    expect(data).toMatchObject({ success: false, persisted: false })
    expect(data.error).toMatch(/Do not publish again/)
    expect(data.publishResults[0].platform).toBe("gumtree")
    expect(data.publishResults[0].listingUrl).toContain("gumtree")
    expect(data.listings).toHaveLength(1)
  })
})
