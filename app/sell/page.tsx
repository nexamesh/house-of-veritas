"use client"

import { MarkSoldDialog, type MarkSoldTarget } from "@/components/marketplace/mark-sold-dialog"
import { Button } from "@/components/ui/button"
import { apiFetch } from "@/lib/api-client"
import { useAuth } from "@/lib/auth-context"
import { logger } from "@/lib/logger"
import type { MarketplaceListing } from "@/lib/marketplace/listing-store"
import {
  groupListingsByItem,
  type ItemListingGroup,
  type PlatformState,
} from "@/lib/marketplace/listing-groups"
import { ExternalLink, LogOut, Package, RefreshCw } from "lucide-react"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useMemo, useState } from "react"
import { canManageListings, getDashboardPath } from "@/lib/auth/dashboard-path"

interface Platform {
  name: string
  url: string
}

const STATE_LABELS: Record<PlatformState, { label: string; className: string }> = {
  draft: { label: "Not posted yet", className: "bg-slate-500/20 text-slate-200" },
  live: { label: "Live", className: "bg-emerald-500/20 text-emerald-200" },
  take_down: { label: "Take it down", className: "bg-amber-500/25 text-amber-100" },
  removed: { label: "Taken down", className: "bg-slate-500/20 text-slate-300" },
  sold: { label: "Sold here", className: "bg-sky-500/20 text-sky-100" },
  ended: { label: "Ended", className: "bg-slate-500/20 text-slate-300" },
}

const zar = new Intl.NumberFormat("en-ZA", {
  style: "currency",
  currency: "ZAR",
  maximumFractionDigits: 0,
})

export default function SellPage() {
  const { user, isLoading: authLoading, logout } = useAuth()
  const router = useRouter()
  const allowed = !!user && canManageListings(user.role, user.responsibilities)
  const [listings, setListings] = useState<MarketplaceListing[]>([])
  const [platforms, setPlatforms] = useState<Record<string, Platform>>({})
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [markSoldTarget, setMarkSoldTarget] = useState<MarkSoldTarget | null>(null)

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
    if (authLoading || !user || allowed) return
    router.replace(getDashboardPath(user.id, user.role, user.responsibilities))
  }, [authLoading, user, allowed, router])

  useEffect(() => {
    if (allowed) void load()
  }, [allowed, load])

  const items = useMemo(() => groupListingsByItem(listings), [listings])
  const platformName = (id: string) => platforms[id]?.name ?? id

  if (authLoading || !allowed) {
    return <main className="bg-background min-h-dvh" aria-busy="true" />
  }

  return (
    <main className="bg-background text-foreground min-h-dvh pb-16" data-testid="sell-page">
      <header className="border-border bg-background/95 sticky top-0 z-10 flex items-center justify-between gap-3 border-b px-4 py-3 backdrop-blur">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold">Our listings</h1>
          {user && <p className="text-muted-foreground truncate text-sm">Hi {user.name}</p>}
        </div>
        <div className="flex shrink-0 gap-2">
          <Button
            variant="outline"
            size="icon-lg"
            onClick={() => void load()}
            aria-label="Refresh listings"
          >
            <RefreshCw className={loading ? "animate-spin" : undefined} />
          </Button>
          <Button
            variant="outline"
            size="icon-lg"
            onClick={() => void logout()}
            aria-label="Sign out"
          >
            <LogOut />
          </Button>
        </div>
      </header>

      <div className="mx-auto flex max-w-2xl flex-col gap-4 px-4 pt-4">
        {loadFailed && (
          <p role="alert" className="bg-destructive/15 rounded-lg p-4 text-base">
            We couldn&apos;t load the listings. Check your connection and tap refresh.
          </p>
        )}

        {!loading && !loadFailed && items.length === 0 && (
          <div
            className="border-border flex flex-col items-center gap-3 rounded-xl border border-dashed p-8 text-center"
            data-testid="sell-empty"
          >
            <Package className="text-muted-foreground size-10" aria-hidden />
            <p className="text-lg font-medium">No listings yet</p>
            <p className="text-muted-foreground text-base">
              New listings show up here as soon as they are started.
            </p>
          </div>
        )}

        {items.map((item) => (
          <ItemCard
            key={item.assetId}
            item={item}
            platformName={platformName}
            onChanged={() => void load()}
            onMarkSold={() => {
              const liveAds = item.platforms.filter((p) => p.state === "live")
              const first = liveAds[0] ?? item.platforms[0]
              setMarkSoldTarget({
                listingId: first.listingId,
                assetId: item.assetId,
                assetName: item.name,
                platformName: platformName(first.platform),
                askingPrice: item.price,
                listingOptions: liveAds.map((p) => ({
                  listingId: p.listingId,
                  platformName: platformName(p.platform),
                })),
              })
            }}
          />
        ))}
      </div>

      <MarkSoldDialog
        target={markSoldTarget}
        onClose={() => setMarkSoldTarget(null)}
        onSold={() => void load()}
      />
    </main>
  )
}

function ItemCard({
  item,
  platformName,
  onMarkSold,
  onChanged,
}: {
  item: ItemListingGroup
  platformName: (id: string) => string
  onMarkSold: () => void
  onChanged: () => void
}) {
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const confirmTakenDown = async (listingId: string) => {
    setBusyId(listingId)
    setError(null)
    try {
      await apiFetch("/api/marketplace", {
        method: "POST",
        body: { action: "confirm-removed", listingId },
        label: "ConfirmRemoved",
      })
      onChanged()
    } catch {
      setError("That didn't save. Check your connection and try again.")
    } finally {
      setBusyId(null)
    }
  }

  const [photoBroken, setPhotoBroken] = useState(false)
  const showPhoto = item.photo && !photoBroken
  return (
    <article
      className="border-border bg-card text-card-foreground overflow-hidden rounded-xl border"
      data-testid="sell-item"
    >
      <div className="flex gap-4 p-4">
        {showPhoto ? (
          // Photos are user-supplied URLs (often /api/files/serve), so next/image
          // remote patterns can't cover them.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.photo}
            alt=""
            className="size-20 shrink-0 rounded-lg object-cover"
            loading="lazy"
            onError={() => setPhotoBroken(true)}
          />
        ) : (
          <div className="bg-muted flex size-20 shrink-0 items-center justify-center rounded-lg">
            <Package className="text-muted-foreground size-8" aria-hidden />
          </div>
        )}
        <div className="min-w-0">
          <h2 className="text-lg leading-snug font-semibold">{item.name}</h2>
          <p className="text-xl font-bold">{zar.format(item.price)}</p>
          {item.sold && <p className="text-base text-sky-300">Sold</p>}
        </div>
      </div>

      <ul className="divide-border border-border divide-y border-t">
        {item.platforms.map((p) => {
          const state = STATE_LABELS[p.state]
          return (
            <li key={p.listingId} className="flex min-h-14 items-center gap-3 px-4 py-2">
              <span className="min-w-0 flex-1 truncate text-base">{platformName(p.platform)}</span>
              <span className={`rounded-full px-3 py-1 text-sm font-medium ${state.className}`}>
                {state.label}
              </span>
              {p.state === "take_down" && (
                <Button
                  variant="outline"
                  className="h-11 text-base"
                  disabled={busyId === p.listingId}
                  onClick={() => void confirmTakenDown(p.listingId)}
                  aria-label={`I've taken down the ${platformName(p.platform)} ad`}
                >
                  Done
                </Button>
              )}
              {p.listingUrl && (
                <a
                  href={p.listingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:bg-muted flex size-11 items-center justify-center rounded-md"
                  aria-label={`Open the ${platformName(p.platform)} ad`}
                >
                  <ExternalLink className="size-5" />
                </a>
              )}
            </li>
          )
        })}
      </ul>

      {error && (
        <p role="alert" className="border-border border-t px-4 py-3 text-base text-red-300">
          {error}
        </p>
      )}

      {!item.sold && (
        <div className="border-border border-t p-4">
          <Button size="lg" className="h-12 w-full text-base" onClick={onMarkSold}>
            It sold
          </Button>
        </div>
      )}
    </article>
  )
}
