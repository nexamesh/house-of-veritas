/**
 * Live PostgreSQL round-trip for the marketplace record store.
 *
 * Skips unless DATABASE_URL is set, like postgres-roundtrip.test.ts. Proves the
 * DDL is valid and that JSONB data survives a write/read with nested arrays.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest"

const DSN = process.env.HOV_SAVED_DATABASE_URL ?? process.env.DATABASE_URL
const describeIfDb = DSN ? describe : describe.skip

interface Item {
  id: string
  name: string
  photos: string[]
}

describeIfDb("marketplace postgres round-trip", () => {
  const collection = `roundtrip_${Date.now()}`
  let store: import("@/lib/repositories/marketplace-repository").RecordStore<Item>
  let query: typeof import("@/lib/db/postgres").query

  beforeAll(async () => {
    process.env.DATABASE_URL = DSN
    const { createPostgresRecordStore } =
      await import("@/lib/repositories/marketplace-repository-postgres")
    ;({ query } = await import("@/lib/db/postgres"))
    store = createPostgresRecordStore<Item>(collection)
  })

  afterAll(async () => {
    await query("DELETE FROM marketplace_records WHERE collection = $1", [collection]).catch(
      () => {}
    )
  })

  it("creates, lists, updates and removes records", async () => {
    await store.create({ id: "a", name: "Grinder", photos: ["/x/1.jpg", "/x/2.jpg"] })
    await store.create({ id: "b", name: "Braai", photos: [] })

    expect((await store.list()).map((r) => r.id)).toEqual(["a", "b"])
    expect((await store.get("a"))?.photos).toEqual(["/x/1.jpg", "/x/2.jpg"])

    expect(await store.update({ id: "a", name: "Renamed", photos: [] })).not.toBeNull()
    expect((await store.get("a"))?.name).toBe("Renamed")

    expect(await store.remove("b")).toBe(true)
    expect(await store.remove("b")).toBe(false)
    expect((await store.list()).map((r) => r.id)).toEqual(["a"])
  })
})
