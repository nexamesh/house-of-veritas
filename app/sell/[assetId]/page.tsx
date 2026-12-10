"use client"

import { MarkSoldDialog, type MarkSoldTarget } from "@/components/marketplace/mark-sold-dialog"
import { EnquiriesCard, type EnquiryView } from "@/components/sell/enquiries-card"
import { ItemDetailsCard } from "@/components/sell/item-details-card"
import { ItemPhoto } from "@/components/sell/item-photo"
import { PlatformRow } from "@/components/sell/platform-row"
import { SellHeader } from "@/components/sell/sell-header"
import { useListings } from "@/components/sell/use-listings"
import { Button } from "@/components/ui/button"
import { useAuth } from "@/lib/auth-context"
import { canManageListings, getDashboardPath } from "@/lib/auth/dashboard-path"
import { groupListingsByItem } from "@/lib/marketplace/listing-groups"
import type { MarketplaceListing } from "@/lib/marketplace/listing-store"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { useEffect, useMemo, useState } from "react"

export default function SellItemPage() {
  const params = useParams<{ assetId: string }>()
  const assetId = decodeURIComponent(params?.assetId ?? "")
  const { user, isLoading: authLoading } = useAuth()
  const router = useRouter()
  const allowed = !!user && canManageListings(user.role, user.responsibilities)
  const { listings, platforms, platformName, loading, loadFailed, reload } = useListings(allowed)
  const [markSoldTarget, setMarkSoldTarget] = useState<MarkSoldTarget | null>(null)

  useEffect(() => {
    if (authLoading || !user || allowed) return
    router.replace(getDashboardPath(user.id, user.role, user.responsibilities))
  }, [authLoading, user, allowed, router])

  const itemListings = useMemo(
    () => listings.filter((l) => (l.assetId || l.id) === assetId),
    [listings, assetId]
  )
  const item = useMemo(() => groupListingsByItem(itemListings)[0], [itemListings])
  const enquiries = useMemo<EnquiryView[]>(
    () =>
      itemListings.flatMap((l) =>
        (l.enquiries ?? []).map((e) => ({
          ...e,
          listingId: l.id,
          platformName: platformName(l.platform),
        }))
      ),
    [itemListings, platformName]
  )

  if (authLoading || !allowed) {
    return <main className="bg-background min-h-dvh" aria-busy="true" />
  }

  const shown = item ? canonicalListing(itemListings, item.price) : undefined

  return (
    <main className="bg-background text-foreground min-h-dvh pb-16" data-testid="sell-item-page">
      <SellHeader
        title={item?.name ?? "Listing"}
        backHref="/sell"
        loading={loading}
        onRefresh={() => void reload()}
      />

      <div className="mx-auto flex max-w-2xl flex-col gap-4 px-4 pt-4">
        {loadFailed && (
          <p role="alert" className="bg-destructive/15 rounded-lg p-4 text-base">
            We couldn&apos;t load this listing. Check your connection and tap refresh.
          </p>
        )}

        {!loading && !loadFailed && !item && (
          <div className="border-border flex flex-col items-center gap-3 rounded-xl border border-dashed p-8 text-center">
            <p className="text-lg font-medium">This listing isn&apos;t here any more</p>
            <Link href="/sell" className="text-base underline">
              Back to all listings
            </Link>
          </div>
        )}

        {item && shown && (
          <>
            <div className="flex items-center gap-4">
              <ItemPhoto src={item.photo} className="size-24" />
              <div className="min-w-0">
                <p className="text-2xl font-bold">R {item.price.toLocaleString("en-ZA")}</p>
                {item.sold && <p className="text-base text-sky-300">Sold</p>}
              </div>
            </div>

            {!item.sold && (
              <Button
                size="lg"
                className="h-12 w-full text-base"
                onClick={() => {
                  const liveAds = item.platforms.filter((p) => p.state === "live")
                  const channel = liveAds[0]
                  setMarkSoldTarget({
                    ...(channel
                      ? {
                          listingId: channel.listingId,
                          platformName: platformName(channel.platform),
                        }
                      : { platformName: "a private buyer" }),
                    assetId: item.assetId,
                    assetName: item.name,
                    askingPrice: item.price,
                    listingOptions: liveAds.map((p) => ({
                      listingId: p.listingId,
                      platformName: platformName(p.platform),
                    })),
                  })
                }}
              >
                It sold
              </Button>
            )}

            <section className="border-border bg-card overflow-hidden rounded-xl border">
              <h2 className="px-4 pt-4 text-lg font-semibold">Where it&apos;s listed</h2>
              <ul className="divide-border divide-y">
                {item.platforms.map((view) => (
                  <PlatformRow
                    key={view.listingId}
                    view={view}
                    platform={platforms[view.platform]}
                    onChanged={() => void reload()}
                  />
                ))}
              </ul>
            </section>

            <EnquiriesCard
              itemName={item.name}
              price={item.price}
              enquiries={enquiries}
              listingOptions={item.platforms.map((p) => ({
                listingId: p.listingId,
                platformName: platformName(p.platform),
              }))}
              onChanged={() => void reload()}
            />

            <ItemDetailsCard
              key={`${shown.title}|${shown.price}|${shown.description}`}
              assetId={item.assetId}
              title={shown.title}
              description={shown.description}
              price={shown.price}
              sold={item.sold}
              onChanged={() => void reload()}
            />
          </>
        )}
      </div>

      <MarkSoldDialog
        target={markSoldTarget}
        onClose={() => setMarkSoldTarget(null)}
        onSold={() => void reload()}
      />
    </main>
  )
}

/** The ad whose price the header shows, preferring one that is live. */
function canonicalListing(
  listings: readonly MarketplaceListing[],
  shownPrice: number
): MarketplaceListing | undefined {
  const atPrice = listings.filter((listing) => listing.price === shownPrice)
  return (
    atPrice.find((listing) => listing.status === "active") ??
    atPrice[0] ??
    listings.find((listing) => listing.status === "active") ??
    listings[0]
  )
}
