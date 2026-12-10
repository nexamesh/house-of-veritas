/**
 * PostgreSQL record store for marketplace listings and sale-tracked assets.
 *
 * Same contract as the Baserow store in `marketplace-repository.ts`: one JSON
 * document per record, keyed by the app-level id. Both collections share one
 * table, split by `collection`, so adding a collection needs no DDL.
 *
 * Loaded lazily (dynamic `import()`) by the resolver so the `pg` driver stays
 * out of the module graph of every route that imports a store; see the note on
 * `getRadarListingRepository`.
 */

import { query, withClient } from "@/lib/db/postgres"
import { logger } from "@/lib/logger"
import {
  MarketplaceStoreError,
  type RecordStore,
  type StoredRecord,
} from "@/lib/repositories/marketplace-repository"

const MARKETPLACE_SCHEMA = `
  CREATE TABLE IF NOT EXISTS marketplace_records (
    seq BIGINT GENERATED ALWAYS AS IDENTITY,
    collection TEXT NOT NULL,
    id TEXT NOT NULL,
    data JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (collection, id)
  );
  CREATE INDEX IF NOT EXISTS idx_marketplace_records_order ON marketplace_records(collection, seq);
`

let schemaReady: Promise<void> | null = null

function ensureMarketplaceSchema(): Promise<void> {
  schemaReady ??= withClient(async (client) => {
    await client.query(MARKETPLACE_SCHEMA)
  }).catch((error: unknown) => {
    schemaReady = null
    throw error
  })
  return schemaReady
}

function clone<T>(record: T): T {
  return JSON.parse(JSON.stringify(record)) as T
}

function parseData<T extends StoredRecord>(collection: string, raw: unknown): T | null {
  // JSONB arrives already parsed; a string only appears if someone wrote one by hand.
  let value: unknown = raw
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw)
    } catch {
      value = null
    }
  }
  if (value && typeof value === "object" && typeof (value as StoredRecord).id === "string") {
    return value as T
  }
  logger.warn("Skipping unreadable marketplace record", { collection })
  return null
}

export function createPostgresRecordStore<T extends StoredRecord>(
  collection: string
): RecordStore<T> {
  async function run<R>(operation: string, fn: () => Promise<R>): Promise<R> {
    try {
      await ensureMarketplaceSchema()
      return await fn()
    } catch (error: unknown) {
      logger.error("Marketplace store query failed", {
        collection,
        operation,
        error: error instanceof Error ? error.message : String(error),
      })
      throw new MarketplaceStoreError(`${collection} store ${operation} failed`)
    }
  }

  return {
    backend: "postgres",
    async list() {
      const { rows } = await run("list", () =>
        query<{ data: unknown }>(
          "SELECT data FROM marketplace_records WHERE collection = $1 ORDER BY seq ASC",
          [collection]
        )
      )
      return rows
        .map((row) => parseData<T>(collection, row.data))
        .filter((record): record is T => record !== null)
    },
    async get(id) {
      const { rows } = await run("get", () =>
        query<{ data: unknown }>(
          "SELECT data FROM marketplace_records WHERE collection = $1 AND id = $2",
          [collection, id]
        )
      )
      return rows.length ? parseData<T>(collection, rows[0].data) : null
    },
    async create(record) {
      await run("create", () =>
        query("INSERT INTO marketplace_records (collection, id, data) VALUES ($1, $2, $3::jsonb)", [
          collection,
          record.id,
          JSON.stringify(record),
        ])
      )
      return clone(record)
    },
    async update(record) {
      const { rowCount } = await run("update", () =>
        query(
          `UPDATE marketplace_records SET data = $3::jsonb, updated_at = NOW()
           WHERE collection = $1 AND id = $2`,
          [collection, record.id, JSON.stringify(record)]
        )
      )
      return rowCount > 0 ? clone(record) : null
    },
    async remove(id) {
      const { rowCount } = await run("remove", () =>
        query("DELETE FROM marketplace_records WHERE collection = $1 AND id = $2", [collection, id])
      )
      return rowCount > 0
    },
  }
}

export function resetMarketplaceSchemaForTests(): void {
  schemaReady = null
}

/**
 * Writes a sale's asset and listings in one transaction. Returns the id of the
 * first row that was not already stored, or null when every row committed.
 * Callers stamp listings only after the asset row is part of that commit.
 */
export async function replaceMarketplaceRecords(
  updates: ReadonlyArray<{ collection: string; record: StoredRecord }>
): Promise<string | null> {
  try {
    await ensureMarketplaceSchema()
    return await withClient(async (client) => {
      await client.query("BEGIN")
      try {
        for (const update of updates) {
          const result = await client.query(
            `UPDATE marketplace_records SET data = $3::jsonb, updated_at = NOW()
             WHERE collection = $1 AND id = $2`,
            [update.collection, update.record.id, JSON.stringify(update.record)]
          )
          if ((result.rowCount ?? 0) < 1) {
            await client.query("ROLLBACK")
            return update.record.id
          }
        }
        await client.query("COMMIT")
        return null
      } catch (error) {
        await client.query("ROLLBACK")
        throw error
      }
    })
  } catch (error: unknown) {
    if (error instanceof MarketplaceStoreError) throw error
    logger.error("Marketplace sale commit failed", {
      error: error instanceof Error ? error.message : String(error),
    })
    throw new MarketplaceStoreError("marketplace sale commit failed")
  }
}
