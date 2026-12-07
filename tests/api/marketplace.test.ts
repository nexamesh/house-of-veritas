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

    const updated = await put({ id: listing.id, status: "sold", inquiries: 4 })
    expect(updated.status).toBe(200)

    const data = await (
      await GET(
        new Request("http://localhost/api/marketplace?status=sold", { headers: adminHeaders })
      )
    ).json()
    expect(data.listings).toHaveLength(1)
    expect(data.listings[0]).toMatchObject({ id: listing.id, status: "sold", inquiries: 4 })

    expect((await put({ id: "listing_missing", status: "sold" })).status).toBe(404)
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
})
