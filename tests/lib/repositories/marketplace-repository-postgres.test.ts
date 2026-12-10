import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const postgres = vi.hoisted(() => ({
  isPostgresConfigured: vi.fn(() => true),
  query: vi.fn(),
  withClient: vi.fn(
    async (
      fn: (client: {
        query: (sql: string, params?: unknown[]) => Promise<unknown>
      }) => Promise<unknown>
    ) => fn({ query: async () => undefined })
  ),
  getPool: vi.fn(),
  ensureSchema: vi.fn(),
  closePool: vi.fn(),
}))

vi.mock("@/lib/db/postgres", () => postgres)

import {
  createRecordStoreResolver,
  MarketplaceStoreError,
} from "@/lib/repositories/marketplace-repository"
import { resetMarketplaceSchemaForTests } from "@/lib/repositories/marketplace-repository-postgres"

interface Item {
  id: string
  name: string
}

function resolver() {
  return createRecordStoreResolver<Item>({
    collection: "test_items",
    tableEnvVar: "BASEROW_TABLE_TEST_ITEMS",
    seed: () => [],
  })
}

beforeEach(() => {
  postgres.query.mockReset()
  resetMarketplaceSchemaForTests()
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("marketplace store backend selection", () => {
  it("uses Postgres when ESTATE_BACKEND=postgres and a database is configured", () => {
    vi.stubEnv("ESTATE_BACKEND", "postgres")
    vi.stubEnv("DATABASE_URL", "postgres://example.invalid/db")
    // Postgres wins even when Baserow is also configured.
    vi.stubEnv("BASEROW_API_TOKEN", "token")
    vi.stubEnv("BASEROW_TABLE_TEST_ITEMS", "42")

    expect(resolver()().backend).toBe("postgres")
  })

  it("does not use Postgres when ESTATE_BACKEND is not postgres", () => {
    vi.stubEnv("ESTATE_BACKEND", "baserow")
    vi.stubEnv("DATABASE_URL", "postgres://example.invalid/db")
    vi.stubEnv("BASEROW_API_TOKEN", "")
    vi.stubEnv("BASEROW_TABLE_TEST_ITEMS", "")

    expect(resolver()().backend).toBe("memory")
  })

  it("does not use Postgres when no database is configured", () => {
    vi.stubEnv("ESTATE_BACKEND", "postgres")
    vi.stubEnv("DATABASE_URL", "")
    vi.stubEnv("POSTGRES_URL", "")
    vi.stubEnv("AZURE_POSTGRES_AUTH_MODE", "")
    vi.stubEnv("BASEROW_API_TOKEN", "")

    expect(resolver()().backend).toBe("memory")
  })
})

describe("marketplace Postgres record store", () => {
  beforeEach(() => {
    vi.stubEnv("ESTATE_BACKEND", "postgres")
    vi.stubEnv("DATABASE_URL", "postgres://example.invalid/db")
  })

  it("creates the table once, then inserts the record as JSON scoped to its collection", async () => {
    postgres.query.mockResolvedValue({ rows: [], rowCount: 1 })
    const store = resolver()()

    await store.create({ id: "a", name: "Grinder" })
    await store.create({ id: "b", name: "Braai" })

    expect(postgres.withClient).toHaveBeenCalledTimes(1)
    expect(postgres.query.mock.calls[0][0]).toContain("INSERT INTO marketplace_records")
    expect(postgres.query.mock.calls[0][1]).toEqual([
      "test_items",
      "a",
      JSON.stringify({ id: "a", name: "Grinder" }),
    ])
  })

  it("lists records in insertion order and skips unreadable data", async () => {
    postgres.query.mockResolvedValue({
      rows: [{ data: { id: "a", name: "Grinder" } }, { data: { name: "no id" } }, { data: "{bad" }],
      rowCount: 3,
    })

    expect(await resolver()().list()).toEqual([{ id: "a", name: "Grinder" }])
    expect(postgres.query.mock.calls[0][0]).toContain("ORDER BY seq ASC")
    expect(postgres.query.mock.calls[0][1]).toEqual(["test_items"])
  })

  it("returns null or false when the record does not exist", async () => {
    postgres.query.mockResolvedValue({ rows: [], rowCount: 0 })
    const store = resolver()()

    expect(await store.get("missing")).toBeNull()
    expect(await store.update({ id: "missing", name: "x" })).toBeNull()
    expect(await store.remove("missing")).toBe(false)
  })

  it("returns the record when update and remove match a row", async () => {
    postgres.query.mockResolvedValue({ rows: [], rowCount: 1 })
    const store = resolver()()

    expect(await store.update({ id: "a", name: "Renamed" })).toEqual({ id: "a", name: "Renamed" })
    expect(await store.remove("a")).toBe(true)
  })

  it("throws MarketplaceStoreError when the query fails", async () => {
    postgres.query.mockRejectedValue(new Error("connection refused"))

    await expect(resolver()().list()).rejects.toBeInstanceOf(MarketplaceStoreError)
  })

  it("throws MarketplaceStoreError and retries schema creation when it fails", async () => {
    postgres.withClient.mockRejectedValueOnce(new Error("permission denied"))
    postgres.query.mockResolvedValue({ rows: [], rowCount: 0 })
    const store = resolver()()

    await expect(store.list()).rejects.toBeInstanceOf(MarketplaceStoreError)
    expect(await store.list()).toEqual([])
  })

  it("warns once when Postgres is empty and a Baserow table is still configured", async () => {
    vi.stubEnv("BASEROW_API_TOKEN", "token")
    vi.stubEnv("BASEROW_TABLE_TEST_ITEMS", "42")
    postgres.query.mockResolvedValue({ rows: [], rowCount: 0 })
    const { logger } = await import("@/lib/logger")
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined)
    try {
      const store = resolver()()
      await store.list()
      await store.list()
      expect(warn).toHaveBeenCalledTimes(1)
      expect(String(warn.mock.calls[0]?.[0])).toContain("not copied")
    } finally {
      warn.mockRestore()
    }
  })

  it("commits a sale in one transaction and rolls back a missing row", async () => {
    const calls: string[] = []
    const original = postgres.withClient.getMockImplementation()
    postgres.withClient.mockImplementation(async (fn) =>
      fn({
        query: async (sql: string, params?: unknown[]) => {
          calls.push(sql)
          const id = params?.[1]
          return { rowCount: id === "missing" ? 0 : 1 }
        },
      })
    )
    try {
      const { replaceMarketplaceRecords } =
        await import("@/lib/repositories/marketplace-repository-postgres")
      expect(
        await replaceMarketplaceRecords([
          { collection: "sale_assets", record: { id: "asset_1" } },
          { collection: "marketplace_listings", record: { id: "l1" } },
        ])
      ).toBeNull()
      expect(calls).toContain("BEGIN")
      expect(calls).toContain("COMMIT")

      calls.length = 0
      expect(
        await replaceMarketplaceRecords([{ collection: "sale_assets", record: { id: "missing" } }])
      ).toBe("missing")
      expect(calls).toContain("ROLLBACK")
      expect(calls).not.toContain("COMMIT")
    } finally {
      if (original) postgres.withClient.mockImplementation(original)
    }
  })
})
