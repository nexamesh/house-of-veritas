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

  it("saves the chosen photos on each published listing", async () => {
    const { rows } = installFakeBaserowTable("501")
    const { POST } = await loadRoute()
    const photos = ["/api/files/serve?id=cover", "/api/files/serve?id=2"]

    const response = await POST(post({ action: "auto-publish", ...autoPublishBody, photos }))

    expect((await response.json()).success).toBe(true)
    expect(JSON.parse(String(rows[0].Data)).photos).toEqual(photos)
  })

  it("passes only absolute https photos to platform publishers", async () => {
    installFakeBaserowTable("501")
    const { POST } = await loadRoute()
    // After loadRoute's module reset, so this is the class the route instantiated.
    const { MarketplaceService } = await import("@/lib/services/marketplace-service")
    const publish = vi.spyOn(MarketplaceService.prototype, "publishToMultiplePlatforms")

    await POST(
      post({
        action: "auto-publish",
        ...autoPublishBody,
        photos: [
          "/api/files/serve?id=private",
          "https://cdn.example.com/public.jpg",
          "HTTPS://cdn.example.com/upper.jpg",
        ],
      })
    )

    expect(publish.mock.calls[0][0].images).toEqual([
      "https://cdn.example.com/public.jpg",
      "HTTPS://cdn.example.com/upper.jpg",
    ])
    publish.mockRestore()
  })

  it("rejects auto-publish with unsafe photo URLs before publishing", async () => {
    const { rows } = installFakeBaserowTable("501")
    const { POST } = await loadRoute()

    const response = await POST(
      post({ action: "auto-publish", ...autoPublishBody, photos: ["data:image/png;base64,AA"] })
    )

    expect(response.status).toBe(400)
    expect(rows).toHaveLength(0)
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

describe("/api/marketplace price help", () => {
  beforeEach(() => {
    vi.stubEnv("ALLOW_DEMO_DATA", "false")
    vi.stubEnv("BASEROW_API_TOKEN", "test-token")
    vi.stubEnv("BASEROW_API_URL", "https://baserow.test/api")
    vi.stubEnv("BASEROW_TABLE_SALE_ASSETS", "502")
    vi.stubEnv("SLUICE_BASE_URL", "https://litellm.sluice.example")
    vi.stubEnv("SLUICE_API_KEY", "sk-test")
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  const item = { name: "Weber Genesis", category: "outdoor_furniture", condition: "good" }

  it("rejects screenshots that are not image data URLs", async () => {
    const { POST } = await loadRoute()
    const res = await POST(
      post({ action: "parse-comparables", screenshots: ["https://example.com/a.png"] })
    )
    expect(res.status).toBe(400)
  })

  it("refuses an oversized body before parsing it", async () => {
    const { POST } = await loadRoute()
    const request = post({ action: "parse-comparables", screenshots: [] })
    // undici drops a hand-set content-length, so present one the way a proxy would.
    const headers = new Headers(request.headers)
    const get = headers.get.bind(headers)
    Object.defineProperty(request, "headers", {
      value: {
        get: (name: string) => (name.toLowerCase() === "content-length" ? "100000000" : get(name)),
      },
    })
    const res = await POST(request)
    expect(res.status).toBe(413)
  })

  it("stops reading an oversized chunked body that has no content-length", async () => {
    const { POST } = await loadRoute()
    const chunk = new TextEncoder().encode("x".repeat(1_000_000))
    let sent = 0
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent++ < 60) controller.enqueue(chunk)
        else controller.close()
      },
    })
    const res = await POST(
      new Request("http://localhost/api/marketplace", {
        method: "POST",
        headers: adminHeaders,
        body: stream,
        duplex: "half",
      } as RequestInit)
    )
    expect(res.status).toBe(413)
    // Stopped shortly after the 36.1 MB cap rather than draining all 60 MB.
    expect(sent).toBeLessThan(40)
  })

  it("rate limits screenshot reads per user", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ choices: [{ message: { content: '{"ads":[]}' } }] })
    )
    vi.stubGlobal("fetch", fetchMock)
    const { POST } = await loadRoute()
    const screenshots = ["data:image/png;base64,iVBORw0KGgo="]

    for (let i = 0; i < 10; i++) {
      expect((await POST(post({ action: "parse-comparables", screenshots }))).status).toBe(200)
    }
    const blocked = await POST(post({ action: "parse-comparables", screenshots }))

    expect(blocked.status).toBe(429)
    expect(fetchMock).toHaveBeenCalledTimes(10)
  })

  it("answers 503 without calling anything when Sluice is not configured", async () => {
    vi.stubEnv("SLUICE_API_KEY", "")
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)
    const { POST } = await loadRoute()

    const res = await POST(post({ action: "suggest-price", item }))

    expect(res.status).toBe(503)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("suggests prices using our own past sales from the asset store", async () => {
    const { rows } = installFakeBaserowTable("502")
    rows.push({
      id: 900,
      "Record ID": "asset_sold",
      Data: JSON.stringify({
        id: "asset_sold",
        name: "Weber Q2200",
        category: "outdoor_furniture",
        condition: "good",
        saleStatus: "sold",
        saleAmountCents: 320_000,
      }),
    })
    const realFetch = globalThis.fetch
    const sluiceCalls: string[] = []
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (!url.startsWith("https://litellm.sluice.example")) return realFetch(input, init)
        sluiceCalls.push(String(init?.body))
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    quickSaleRands: 3000,
                    fairRands: 3500,
                    bestCaseRands: 4000,
                    confidence: "medium",
                    reasoning: "Based on our Weber Q sale.",
                  }),
                },
              },
            ],
          })
        )
      })
    )
    const { POST } = await loadRoute()

    const res = await POST(
      post({
        action: "suggest-price",
        item,
        comparables: [{ title: "Weber Genesis", priceCents: 400_000, source: "manual" }],
      })
    )

    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.data).toMatchObject({ fairCents: 350_000, confidence: "medium" })
    expect(body.summary).toEqual({ comparables: 1, pastSales: 1 })
    expect(sluiceCalls[0]).toContain("R3200")
  })

  it("sends the newest same-category sales and skips amounts that are not a real price", async () => {
    const { rows } = installFakeBaserowTable("502")
    for (let i = 0; i < 16; i++) {
      rows.push({
        id: 1000 + i,
        "Record ID": `sale_${i}`,
        Data: JSON.stringify({
          id: `sale_${i}`,
          name: i === 0 ? "OldestSale" : i === 15 ? "NewestSale" : `Sale${i}`,
          category: "outdoor_furniture",
          saleStatus: "sold",
          saleAmountCents: 1_000 * (i + 1),
          soldAt: `2020-01-${String(i + 1).padStart(2, "0")}T00:00:00Z`,
        }),
      })
    }
    rows.push({
      id: 1100,
      "Record ID": "zero",
      Data: JSON.stringify({
        id: "zero",
        name: "ZeroSale",
        category: "outdoor_furniture",
        saleStatus: "sold",
        saleAmountCents: 0,
        soldAt: "2024-01-01T00:00:00Z",
      }),
    })
    const realFetch = globalThis.fetch
    const sluiceCalls: string[] = []
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (!url.startsWith("https://litellm.sluice.example")) return realFetch(input, init)
        sluiceCalls.push(String(init?.body))
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    quickSaleRands: 1,
                    fairRands: 2,
                    bestCaseRands: 3,
                    confidence: "low",
                    reasoning: "Enough history.",
                  }),
                },
              },
            ],
          })
        )
      })
    )
    const { POST } = await loadRoute()
    const res = await POST(post({ action: "suggest-price", item, comparables: [] }))
    expect(res.status).toBe(200)
    expect((await res.json()).summary.pastSales).toBe(15)
    expect(sluiceCalls[0]).toContain("NewestSale")
    expect(sluiceCalls[0]).not.toContain("OldestSale")
    expect(sluiceCalls[0]).not.toContain("ZeroSale")
  })

  it("still suggests a price when the asking price is above the helper ceiling", async () => {
    installFakeBaserowTable("502")
    const realFetch = globalThis.fetch
    const sluiceCalls: string[] = []
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (!url.startsWith("https://litellm.sluice.example")) return realFetch(input, init)
        sluiceCalls.push(String(init?.body))
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    quickSaleRands: 1,
                    fairRands: 2,
                    bestCaseRands: 3,
                    confidence: "low",
                    reasoning: "Ignored the huge ask.",
                  }),
                },
              },
            ],
          })
        )
      })
    )
    const { POST } = await loadRoute()
    const res = await POST(
      post({
        action: "suggest-price",
        item: { ...item, askingPriceCents: 600_000_000 },
        comparables: [
          { title: "Huge", priceCents: 600_000_000, source: "manual" },
          { title: "Ok", priceCents: 1_000, source: "manual" },
        ],
      })
    )
    expect(res.status).toBe(200)
    expect((await res.json()).summary.comparables).toBe(1)
    expect(sluiceCalls[0]).toContain("Ok")
    expect(sluiceCalls[0]).not.toContain("Huge")
    expect(sluiceCalls[0]).not.toContain("sellersCurrentAsk")
  })

  it("answers 503 when the model output cannot be trusted", async () => {
    installFakeBaserowTable("502")
    const realFetch = globalThis.fetch
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
        String(input).startsWith("https://litellm.sluice.example")
          ? new Response(JSON.stringify({ choices: [{ message: { content: "about R500" } }] }))
          : realFetch(input, init)
      )
    )
    const { POST } = await loadRoute()

    expect((await POST(post({ action: "suggest-price", item }))).status).toBe(503)
  })
})
