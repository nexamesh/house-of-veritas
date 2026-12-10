/**
 * Persistence for marketplace listings and sale-tracked assets.
 *
 * Both collections used to live in module-level arrays inside their API routes,
 * so every restart or redeploy wiped them. Backends, in order of preference:
 *   1. PostgreSQL, when ESTATE_BACKEND=postgres and Postgres is configured
 *      (production). See `marketplace-repository-postgres.ts`. This ignores the
 *      Baserow table for the collection. Rows already stored there are not
 *      copied; the first list logs a warning when that table is set and the
 *      Postgres collection is empty.
 *   2. Baserow, when BASEROW_API_TOKEN and the collection's table id are set.
 *   3. Process memory otherwise (local dev, tests).
 *
 * Baserow table layout (one table per collection, same two fields each):
 *   - "Record ID"  single line text, primary field — the app-level id
 *   - "Data"       long text — the full record as JSON (source of truth)
 *
 * Records carry nested arrays (photos, maintenance history, sale listings), so
 * storing the JSON document keeps the schema stable as those shapes evolve. The
 * trade-off is that editing a record by hand in the Baserow UI means editing the
 * JSON; the app remains the primary editor.
 */

import { logger } from "@/lib/logger"

const DEFAULT_BASEROW_API_URL = "https://ops.nexamesh.ai/api"
const PAGE_SIZE = 200
const FETCH_TIMEOUT_MS = 10000

const RECORD_ID_FIELD = "Record ID"
const DATA_FIELD = "Data"

/** Thrown when the backing store fails, so routes can answer 503 instead of losing data silently. */
export class MarketplaceStoreError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "MarketplaceStoreError"
  }
}

export interface StoredRecord {
  id: string
}

export type MarketplaceStoreBackend = "postgres" | "baserow" | "memory"

export interface RecordStore<T extends StoredRecord> {
  readonly backend: MarketplaceStoreBackend
  list(): Promise<T[]>
  get(id: string): Promise<T | null>
  create(record: T): Promise<T>
  /** Replaces the stored record with the same id. Returns null when it does not exist. */
  update(record: T): Promise<T | null>
  /** Returns false when the record does not exist. */
  remove(id: string): Promise<boolean>
}

interface BaserowRow {
  id: number
  [field: string]: unknown
}

interface BaserowRowsPage {
  results?: unknown[]
  next?: string | null
}

function getBaserowApiUrl(): string {
  const raw = process.env.BASEROW_API_URL || DEFAULT_BASEROW_API_URL
  const trimmed = raw.replace(/\/$/, "")
  return trimmed.endsWith("/api") ? trimmed : `${trimmed}/api`
}

function getTableId(envVar: string): string | null {
  const value = (process.env[envVar] || "").trim()
  return /^\d+$/.test(value) && value !== "0" ? value : null
}

function clone<T>(record: T): T {
  return JSON.parse(JSON.stringify(record)) as T
}

function createMemoryStore<T extends StoredRecord>(seed: () => T[]): RecordStore<T> {
  let records: T[] | null = null
  const all = () => {
    if (!records) records = seed().map(clone)
    return records
  }

  return {
    backend: "memory",
    async list() {
      return all().map(clone)
    },
    async get(id) {
      const found = all().find((r) => r.id === id)
      return found ? clone(found) : null
    },
    async create(record) {
      all().push(clone(record))
      return clone(record)
    },
    async update(record) {
      const items = all()
      const index = items.findIndex((r) => r.id === record.id)
      if (index === -1) return null
      items[index] = clone(record)
      return clone(record)
    },
    async remove(id) {
      const items = all()
      const index = items.findIndex((r) => r.id === id)
      if (index === -1) return false
      items.splice(index, 1)
      return true
    },
  }
}

function createBaserowStore<T extends StoredRecord>(
  tableId: string,
  collection: string
): RecordStore<T> {
  async function request(path: string, init?: RequestInit): Promise<Response> {
    let response: Response
    try {
      response = await fetch(`${getBaserowApiUrl()}${path}`, {
        ...init,
        cache: "no-store",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: {
          Authorization: `Token ${process.env.BASEROW_API_TOKEN}`,
          "Content-Type": "application/json",
        },
      })
    } catch (error: unknown) {
      logger.error("Marketplace store request failed", {
        collection,
        error: error instanceof Error ? error.message : String(error),
      })
      throw new MarketplaceStoreError(`${collection} store unreachable`)
    }
    if (!response.ok) {
      logger.error("Marketplace store responded with an error", {
        collection,
        status: response.status,
      })
      throw new MarketplaceStoreError(`${collection} store responded ${response.status}`)
    }
    return response
  }

  function parseRow(row: BaserowRow): T | null {
    const raw = row[DATA_FIELD]
    if (typeof raw !== "string" || !raw.trim()) return null
    try {
      const parsed: unknown = JSON.parse(raw)
      if (parsed && typeof parsed === "object" && typeof (parsed as StoredRecord).id === "string") {
        return parsed as T
      }
    } catch {
      // fall through to the warning below
    }
    logger.warn("Skipping unreadable marketplace row", { collection, rowId: row.id })
    return null
  }

  async function listRows(): Promise<Array<{ rowId: number; record: T }>> {
    const rows: Array<{ rowId: number; record: T }> = []
    for (let page = 1; ; page++) {
      const response = await request(
        `/database/rows/table/${tableId}/?user_field_names=true&size=${PAGE_SIZE}&page=${page}`
      )
      const body = (await response.json()) as BaserowRowsPage
      for (const item of body.results ?? []) {
        const row = item as BaserowRow
        const record = parseRow(row)
        if (record) rows.push({ rowId: row.id, record })
      }
      if (!body.next) break
    }
    return rows
  }

  async function findRow(id: string) {
    return (await listRows()).find((row) => row.record.id === id) ?? null
  }

  const toFields = (record: T) => ({
    [RECORD_ID_FIELD]: record.id,
    [DATA_FIELD]: JSON.stringify(record),
  })

  return {
    backend: "baserow",
    async list() {
      return (await listRows()).map((row) => row.record)
    },
    async get(id) {
      return (await findRow(id))?.record ?? null
    },
    async create(record) {
      await request(`/database/rows/table/${tableId}/?user_field_names=true`, {
        method: "POST",
        body: JSON.stringify(toFields(record)),
      })
      return clone(record)
    },
    async update(record) {
      const existing = await findRow(record.id)
      if (!existing) return null
      await request(`/database/rows/table/${tableId}/${existing.rowId}/?user_field_names=true`, {
        method: "PATCH",
        body: JSON.stringify(toFields(record)),
      })
      return clone(record)
    },
    async remove(id) {
      const existing = await findRow(id)
      if (!existing) return false
      await request(`/database/rows/table/${tableId}/${existing.rowId}/`, { method: "DELETE" })
      return true
    },
  }
}

/**
 * Mirrors `isPostgresConfigured()` from `lib/db/postgres` without importing it,
 * so resolving a store does not pull the `pg` driver into the module graph.
 */
function isPostgresSelected(): boolean {
  if (process.env.ESTATE_BACKEND?.toLowerCase() !== "postgres") return false
  return Boolean(
    process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.AZURE_POSTGRES_AUTH_MODE
  )
}

function createLazyPostgresStore<T extends StoredRecord>(
  collection: string,
  tableEnvVar: string
): RecordStore<T> {
  let store: Promise<RecordStore<T>> | null = null
  let noted = false
  const load = () =>
    (store ??= import("./marketplace-repository-postgres").then((m) =>
      m.createPostgresRecordStore<T>(collection)
    ))

  function noteRowCount(count: number) {
    if (noted) return
    noted = true
    if (!process.env.BASEROW_API_TOKEN || !getTableId(tableEnvVar) || count > 0) return
    logger.warn("Postgres marketplace collection is empty; existing Baserow rows are not copied", {
      collection,
      tableEnvVar,
    })
  }

  return {
    backend: "postgres",
    list: async () => {
      const rows = await (await load()).list()
      noteRowCount(rows.length)
      return rows
    },
    get: async (id) => (await load()).get(id),
    create: async (record) => (await load()).create(record),
    update: async (record) => (await load()).update(record),
    remove: async (id) => (await load()).remove(id),
  }
}

/**
 * Builds a store resolver for one collection. The backend is chosen per call so
 * a configuration change (or a test stubbing env) takes effect without a
 * restart; the Postgres and memory stores are created once and reused.
 */
export function createRecordStoreResolver<T extends StoredRecord>(options: {
  collection: string
  tableEnvVar: string
  seed: () => T[]
}): () => RecordStore<T> {
  let memoryStore: RecordStore<T> | null = null
  let postgresStore: RecordStore<T> | null = null
  let warned = false

  return () => {
    if (isPostgresSelected()) {
      postgresStore ??= createLazyPostgresStore<T>(options.collection, options.tableEnvVar)
      return postgresStore
    }
    const tableId = getTableId(options.tableEnvVar)
    if (process.env.BASEROW_API_TOKEN && tableId) {
      return createBaserowStore<T>(tableId, options.collection)
    }
    if (!warned && process.env.NODE_ENV === "production") {
      warned = true
      logger.warn("Marketplace store not configured; data will not survive a restart", {
        collection: options.collection,
        tableEnvVar: options.tableEnvVar,
      })
    }
    memoryStore ??= createMemoryStore<T>(options.seed)
    return memoryStore
  }
}
