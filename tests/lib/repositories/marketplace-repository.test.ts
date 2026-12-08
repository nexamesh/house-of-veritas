import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  createRecordStoreResolver,
  MarketplaceStoreError,
} from "@/lib/repositories/marketplace-repository"
import { installFakeBaserowTable } from "@/tests/fixtures/fake-baserow-table"

interface Item {
  id: string
  name: string
  tags: string[]
}

const TABLE_ENV = "BASEROW_TABLE_TEST_ITEMS"

function resolver(seed: Item[] = []) {
  return createRecordStoreResolver<Item>({
    collection: "test_items",
    tableEnvVar: TABLE_ENV,
    seed: () => seed,
  })
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe("marketplace record store without Baserow", () => {
  beforeEach(() => {
    vi.stubEnv("BASEROW_API_TOKEN", "")
    vi.stubEnv(TABLE_ENV, "")
  })

  it("falls back to a memory store that keeps records between resolutions", async () => {
    const getStore = resolver([{ id: "seed", name: "Seed", tags: [] }])
    expect(getStore().backend).toBe("memory")

    await getStore().create({ id: "a", name: "Grinder", tags: ["tools"] })

    expect((await getStore().list()).map((i) => i.id)).toEqual(["seed", "a"])
    expect(await getStore().remove("missing")).toBe(false)
    expect(await getStore().update({ id: "missing", name: "x", tags: [] })).toBeNull()
  })

  it("returns copies so callers cannot mutate stored records", async () => {
    const getStore = resolver()
    await getStore().create({ id: "a", name: "Grinder", tags: [] })

    const copy = await getStore().get("a")
    copy!.name = "Changed"

    expect((await getStore().get("a"))?.name).toBe("Grinder")
  })

  it("treats a table id of 0 as not configured", () => {
    vi.stubEnv("BASEROW_API_TOKEN", "token")
    vi.stubEnv(TABLE_ENV, "0")
    expect(resolver()().backend).toBe("memory")
  })
})

describe("marketplace record store with Baserow", () => {
  beforeEach(() => {
    vi.stubEnv("BASEROW_API_TOKEN", "test-token")
    vi.stubEnv("BASEROW_API_URL", "https://baserow.test/api")
    vi.stubEnv(TABLE_ENV, "42")
  })

  it("stores records as Record ID plus JSON data and reads them back", async () => {
    const { rows, fetchMock } = installFakeBaserowTable("42")
    const store = resolver()()
    expect(store.backend).toBe("baserow")

    await store.create({ id: "a", name: "Grinder", tags: ["tools"] })

    expect(rows).toHaveLength(1)
    expect(rows[0]["Record ID"]).toBe("a")
    expect(JSON.parse(String(rows[0]["Data"]))).toEqual({
      id: "a",
      name: "Grinder",
      tags: ["tools"],
    })
    const [, init] = fetchMock.mock.calls[0]
    expect((init?.headers as Record<string, string>).Authorization).toBe("Token test-token")
    expect(await store.get("a")).toEqual({ id: "a", name: "Grinder", tags: ["tools"] })
  })

  it("reads every page of the table", async () => {
    installFakeBaserowTable("42", { pageSize: 2 })
    const store = resolver()()
    for (const id of ["a", "b", "c", "d", "e"]) {
      await store.create({ id, name: id, tags: [] })
    }

    expect((await store.list()).map((i) => i.id)).toEqual(["a", "b", "c", "d", "e"])
  })

  it("updates and deletes the matching Baserow row", async () => {
    const { rows } = installFakeBaserowTable("42")
    const store = resolver()()
    await store.create({ id: "a", name: "Grinder", tags: [] })
    await store.create({ id: "b", name: "Braai", tags: [] })

    expect(await store.update({ id: "b", name: "Weber braai", tags: ["outdoor"] })).toEqual({
      id: "b",
      name: "Weber braai",
      tags: ["outdoor"],
    })
    expect(JSON.parse(String(rows[1]["Data"])).name).toBe("Weber braai")

    expect(await store.remove("a")).toBe(true)
    expect(rows.map((r) => r["Record ID"])).toEqual(["b"])
    expect(await store.remove("a")).toBe(false)
    expect(await store.update({ id: "zzz", name: "", tags: [] })).toBeNull()
  })

  it("skips rows whose data is not a readable record", async () => {
    const { rows } = installFakeBaserowTable("42")
    const store = resolver()()
    await store.create({ id: "a", name: "Grinder", tags: [] })
    rows.push({ id: 99, "Record ID": "broken", Data: "{not json" })
    rows.push({ id: 100, "Record ID": "empty", Data: "" })

    expect((await store.list()).map((i) => i.id)).toEqual(["a"])
  })

  it("throws MarketplaceStoreError when Baserow responds with an error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("boom", { status: 500 }))
    )

    await expect(resolver()().list()).rejects.toBeInstanceOf(MarketplaceStoreError)
  })

  it("throws MarketplaceStoreError when Baserow is unreachable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed")
      })
    )

    await expect(
      resolver()().create({ id: "a", name: "Grinder", tags: [] })
    ).rejects.toBeInstanceOf(MarketplaceStoreError)
  })
})
