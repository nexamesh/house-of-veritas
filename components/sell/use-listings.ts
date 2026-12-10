"use client"

import { ApiError, apiFetch } from "@/lib/api-client"
import { logger } from "@/lib/logger"
import type { MarketplaceListing } from "@/lib/marketplace/listing-store"
import { legacyPlatformName } from "@/lib/marketplace/platform-names"
import { useCallback, useEffect, useState } from "react"

export interface Platform {
  name: string
  url: string
  postUrl?: string
}

/** Loads all listings and the platform list for the listings manager pages. */
export function useListings(enabled: boolean) {
  const [listings, setListings] = useState<MarketplaceListing[]>([])
  const [platforms, setPlatforms] = useState<Record<string, Platform>>({})
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [listingData, platformData] = await Promise.all([
        apiFetch<{ listings?: MarketplaceListing[] }>("/api/marketplace", { label: "Listings" }),
        apiFetch<{ platforms?: Record<string, Platform> }>("/api/marketplace?action=platforms", {
          label: "Platforms",
        }),
      ])
      setListings(listingData?.listings ?? [])
      setPlatforms(platformData?.platforms ?? {})
      setLoadFailed(false)
    } catch (error: unknown) {
      logger.error("Failed to load listings", {
        error: error instanceof Error ? error.message : String(error),
      })
      setLoadFailed(true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (enabled) void load()
  }, [enabled, load])

  const platformName = useCallback(
    (id: string) => platforms[id]?.name ?? legacyPlatformName(id) ?? id,
    [platforms]
  )

  return { listings, platforms, platformName, loading, loadFailed, reload: load }
}

/**
 * Sends a listing-manager action. Returns null on success, or a message the
 * seller can read on failure.
 */
export async function sendListingAction(body: Record<string, unknown>): Promise<string | null> {
  try {
    await apiFetch("/api/marketplace", { method: "POST", body, label: "Listings" })
    return null
  } catch (error: unknown) {
    if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
      const body = error.body as { error?: unknown } | undefined
      return typeof body?.error === "string" ? body.error : "Please check what you entered."
    }
    logger.error("Listing action failed", {
      action: String(body.action),
      error: error instanceof Error ? error.message : String(error),
    })
    return "That didn't save. Check your connection and try again."
  }
}
