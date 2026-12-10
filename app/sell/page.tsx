"use client"

import { ItemPhoto } from "@/components/sell/item-photo"
import { StateChip } from "@/components/sell/platform-row"
import { SellHeader } from "@/components/sell/sell-header"
import { useListings } from "@/components/sell/use-listings"
import { useAuth } from "@/lib/auth-context"
import { canManageListings, getDashboardPath } from "@/lib/auth/dashboard-path"
import { groupListingsByItem, type ItemListingGroup } from "@/lib/marketplace/listing-groups"
import { ChevronRight, Package } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useMemo } from "react"

export default function SellPage() {
  const { user, isLoading: authLoading, logout } = useAuth()
  const router = useRouter()
  const allowed = !!user && canManageListings(user.role, user.responsibilities)
  const { listings, platformName, loading, loadFailed, reload } = useListings(allowed)
  const items = useMemo(() => groupListingsByItem(listings), [listings])

  useEffect(() => {
    if (authLoading || !user || allowed) return
    router.replace(getDashboardPath(user.id, user.role, user.responsibilities))
  }, [authLoading, user, allowed, router])

  if (authLoading || !allowed) {
    return <main className="bg-background min-h-dvh" aria-busy="true" />
  }

  return (
    <main className="bg-background text-foreground min-h-dvh pb-16" data-testid="sell-page">
      <SellHeader
        title="Our listings"
        subtitle={user ? `Hi ${user.name}` : undefined}
        loading={loading}
        onRefresh={() => void reload()}
        onSignOut={() => void logout()}
      />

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
          <ItemCard key={item.assetId} item={item} platformName={platformName} />
        ))}
      </div>
    </main>
  )
}

function ItemCard({
  item,
  platformName,
}: {
  item: ItemListingGroup
  platformName: (id: string) => string
}) {
  const nudges = [
    item.newEnquiries > 0 &&
      `${item.newEnquiries} buyer ${item.newEnquiries === 1 ? "message needs" : "messages need"} a reply`,
    item.adsToUpdate > 0 &&
      `${item.adsToUpdate} ${item.adsToUpdate === 1 ? "ad needs" : "ads need"} your latest changes`,
    item.platforms.some((p) => p.state === "take_down") && "Take the other ads down",
  ].filter((n): n is string => Boolean(n))

  return (
    <Link
      href={`/sell/${encodeURIComponent(item.assetId)}`}
      className="border-border bg-card text-card-foreground hover:border-primary/60 block overflow-hidden rounded-xl border"
      data-testid="sell-item"
    >
      <div className="flex gap-4 p-4">
        <ItemPhoto src={item.photo} className="size-20" />
        <div className="min-w-0 flex-1">
          <h2 className="text-lg leading-snug font-semibold">{item.name}</h2>
          <p className="text-xl font-bold">R {item.price.toLocaleString("en-ZA")}</p>
          {item.sold && <p className="text-base text-sky-300">Sold</p>}
        </div>
        <ChevronRight className="text-muted-foreground size-6 shrink-0 self-center" aria-hidden />
      </div>

      {nudges.length > 0 && (
        <ul className="border-border flex flex-col gap-1 border-t bg-amber-500/10 px-4 py-3">
          {nudges.map((n) => (
            <li key={n} className="text-base">
              {n}
            </li>
          ))}
        </ul>
      )}

      <ul className="border-border flex flex-wrap gap-2 border-t px-4 py-3">
        {item.platforms.map((p) => (
          <li key={p.listingId} className="flex items-center gap-2 text-base">
            <span>{platformName(p.platform)}</span>
            <StateChip state={p.state} />
          </li>
        ))}
      </ul>
    </Link>
  )
}
