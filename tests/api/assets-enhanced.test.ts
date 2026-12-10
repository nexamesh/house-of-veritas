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
  return import("@/app/api/assets/enhanced/route")
}

function request(method: string, path = "/api/assets/enhanced", body?: unknown) {
  return new Request(`http://localhost${path}`, {
    method,
    headers: adminHeaders,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

describe("/api/assets/enhanced persistence", () => {
  beforeEach(() => {
    vi.stubEnv("ALLOW_DEMO_DATA", "false")
    vi.stubEnv("BASEROW_API_TOKEN", "test-token")
    vi.stubEnv("BASEROW_API_URL", "https://baserow.test/api")
    vi.stubEnv("BASEROW_TABLE_SALE_ASSETS", "502")
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it("keeps a created asset, its updates and its removal across route reloads", async () => {
    installFakeBaserowTable("502")

    const created = await (
      await loadRoute()
    ).POST(
      request("POST", undefined, {
        name: "Weber Genesis II",
        category: "outdoor_furniture",
        saleStatus: "for_sale",
        salePrice: 15000,
      })
    )
    expect(created.status).toBe(200)
    const { asset } = await created.json()
    expect(asset.responsiblePerson).toBe("lucky")

    const reloaded = await loadRoute()
    const forSale = await (
      await reloaded.GET(request("GET", "/api/assets/enhanced?saleStatus=for_sale"))
    ).json()
    expect(forSale.assets).toEqual([asset])

    const updated = await reloaded.PUT(
      request("PUT", undefined, { id: asset.id, category: "electronics", saleStatus: "sold" })
    )
    expect(updated.status).toBe(200)
    const afterUpdate = await (await (await loadRoute()).GET(request("GET"))).json()
    expect(afterUpdate.assets[0]).toMatchObject({
      id: asset.id,
      saleStatus: "sold",
      category: "electronics",
      responsiblePerson: "hans",
    })

    const { DELETE } = await loadRoute()
    expect((await DELETE(request("DELETE", `/api/assets/enhanced?id=${asset.id}`))).status).toBe(
      200
    )
    expect((await DELETE(request("DELETE", `/api/assets/enhanced?id=${asset.id}`))).status).toBe(
      404
    )
    const afterDelete = await (await (await loadRoute()).GET(request("GET"))).json()
    expect(afterDelete.assets).toEqual([])
  })

  it("answers 503 when Baserow is down", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed")
      })
    )
    const { GET, DELETE } = await loadRoute()

    expect((await GET(request("GET"))).status).toBe(503)
    expect((await DELETE(request("DELETE", "/api/assets/enhanced?id=asset_1"))).status).toBe(503)
  })

  it("stores photos in order and rejects unsafe photo URLs", async () => {
    installFakeBaserowTable("502")
    const route = await loadRoute()
    const photos = ["/api/files/serve?id=cover", "/api/files/serve?id=second"]

    const created = await route.POST(
      request("POST", undefined, { name: "Braai", category: "outdoor_furniture", photos })
    )
    expect(created.status).toBe(200)
    const { asset } = await created.json()
    expect(asset.photos).toEqual(photos)

    const badCreate = await route.POST(
      request("POST", undefined, {
        name: "Braai",
        category: "outdoor_furniture",
        photos: ["javascript:alert(1)"],
      })
    )
    expect(badCreate.status).toBe(400)

    const badUpdate = await route.PUT(
      request("PUT", undefined, { id: asset.id, photos: Array(13).fill("/p.jpg") })
    )
    expect(badUpdate.status).toBe(400)

    const reordered = await route.PUT(
      request("PUT", undefined, { id: asset.id, photos: [...photos].reverse() })
    )
    expect((await reordered.json()).asset.photos).toEqual([...photos].reverse())
  })
})
