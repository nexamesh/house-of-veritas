"use client"

import { useEffect, useRef, useState } from "react"
import { AlertCircle, CheckCircle, Copy, ExternalLink, Package } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ApiError, apiFetch } from "@/lib/api-client"
import { logger } from "@/lib/logger"
import { LISTING_PACK_MAX_PHOTOS } from "@/lib/services/listing-pack"
import type { ListingPack, PlatformListingPack } from "@/lib/services/listing-pack"

interface ListingPackPanelProps {
  title: string
  description: string
  /** Price in rands as typed in the form. */
  price: string
  condition?: string
  photos?: string[]
}

const FIELD_LABELS: Record<string, string> = {
  title: "Title",
  description: "Description",
  price: "Price",
  condition: "Condition",
  location: "Location",
  province: "Province",
  photos: "Photos",
  negotiable: "Negotiable",
  platforms: "Platforms",
}

function isValidationIssue(value: unknown): value is { path: string; message: string } {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { path?: unknown }).path === "string" &&
    typeof (value as { message?: unknown }).message === "string"
  )
}

/** Name the fields the server rejected; fall back to a generic message otherwise. */
export function describeBuildError(err: unknown): string {
  if (err instanceof ApiError && err.status === 400) {
    const issues = (err.body as { issues?: unknown } | undefined)?.issues
    if (Array.isArray(issues)) {
      const lines = issues.filter(isValidationIssue).map((issue) => {
        const field = issue.path.split(".")[0] ?? ""
        return `${FIELD_LABELS[field] ?? "Listing"}: ${issue.message}`
      })
      if (lines.length > 0) return `Could not build the listing pack. ${lines.join(". ")}`
    }
  }
  return "Could not build the listing pack. Please try again."
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle")

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setState("copied")
      setTimeout(() => setState("idle"), 1500)
    } catch (error: unknown) {
      logger.error("Failed to copy listing pack field", {
        error: error instanceof Error ? error.message : String(error),
      })
      setState("failed")
    }
  }

  return (
    <Button type="button" size="sm" variant="outline" onClick={copy} aria-label={`Copy ${label}`}>
      {state === "copied" ? (
        <CheckCircle className="mr-1 h-3 w-3" />
      ) : (
        <Copy className="mr-1 h-3 w-3" />
      )}
      {state === "copied" ? "Copied" : state === "failed" ? `${label}: copy failed, retry` : label}
    </Button>
  )
}

function PlatformPackCard({ pack }: { pack: PlatformListingPack }) {
  const truncated = pack.truncated.title || pack.truncated.description
  return (
    <div
      className="space-y-2 rounded-lg border border-white/10 bg-white/5 p-3"
      data-testid={`listing-pack-${pack.platform}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-white">{pack.platformName}</span>
        <a
          href={pack.postUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1 text-xs text-amber-400 hover:underline"
        >
          Open posting page <ExternalLink className="h-3 w-3" />
        </a>
      </div>
      <p className="text-sm text-white">{pack.title}</p>
      <p className="text-sm text-white/70">{pack.price.display}</p>
      <p className="text-xs text-white/50">
        {pack.photos.length} photo{pack.photos.length === 1 ? "" : "s"}
        {pack.omittedPhotos.length > 0 && `, ${pack.omittedPhotos.length} over the limit left out`}
      </p>
      {truncated && (
        <p className="flex items-center gap-1 text-xs text-yellow-400">
          <AlertCircle className="h-3 w-3" /> Shortened to fit {pack.platformName}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <CopyButton text={pack.title} label="Title" />
        <CopyButton text={pack.price.field} label="Price" />
        <CopyButton text={pack.description} label="Description" />
        <CopyButton text={pack.pasteText} label="Whole pack" />
      </div>
      {/* Manual fallback when the clipboard is blocked: the text stays selectable. */}
      <details className="text-xs text-white/60">
        <summary className="cursor-pointer">Show the whole pack to select by hand</summary>
        <pre
          className="mt-2 max-h-64 overflow-auto rounded bg-black/30 p-2 whitespace-pre-wrap text-white/80 select-all"
          data-testid={`listing-pack-text-${pack.platform}`}
        >
          {pack.pasteText}
        </pre>
      </details>
    </div>
  )
}

export function ListingPackPanel({
  title,
  description,
  price,
  condition,
  photos,
}: ListingPackPanelProps) {
  const [built, setBuilt] = useState<{ key: string; pack: ListingPack } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const priceValue = Number.parseFloat(price)
  const canBuild = title.trim().length > 0 && Number.isFinite(priceValue) && priceValue > 0

  // A pack is only valid for the inputs it was built from. When any input
  // changes, drop the old pack and ignore any response still in flight, so a
  // copy button never hands out an outdated title, price or description.
  // The API takes at most LISTING_PACK_MAX_PHOTOS; platforms use far fewer, so send the first ones.
  const sentPhotos = (photos ?? []).slice(0, LISTING_PACK_MAX_PHOTOS)
  const photosLeftOut = (photos?.length ?? 0) - sentPhotos.length

  const inputsKey = JSON.stringify([title, description, price, condition, photos])
  const requestKey = useRef(inputsKey)
  useEffect(() => {
    requestKey.current = inputsKey
    setBuilt(null)
    setError(null)
    setLoading(false)
  }, [inputsKey])

  const build = async () => {
    const builtFor = inputsKey
    setLoading(true)
    setError(null)
    try {
      const result = await apiFetch<{ data?: ListingPack }>("/api/marketplace", {
        method: "POST",
        body: {
          action: "listing-pack",
          title,
          description,
          price: priceValue,
          condition: condition || undefined,
          photos: sentPhotos,
        },
        label: "ListingPack",
      })
      if (requestKey.current !== builtFor) return
      setBuilt(result?.data ? { key: builtFor, pack: result.data } : null)
    } catch (err: unknown) {
      if (requestKey.current !== builtFor) return
      logger.error("Failed to build listing pack", {
        error: err instanceof Error ? err.message : String(err),
      })
      setError(describeBuildError(err))
    } finally {
      if (requestKey.current === builtFor) setLoading(false)
    }
  }

  // Never show a pack built from other inputs, even for the render before the effect runs.
  const pack = built && built.key === inputsKey ? built.pack : null

  return (
    <div className="space-y-3" data-testid="listing-pack-panel">
      <Button
        type="button"
        variant="outline"
        onClick={build}
        disabled={!canBuild || loading}
        data-testid="build-listing-pack-btn"
      >
        <Package className="mr-2 h-4 w-4" />
        {loading ? "Building…" : "Build listing pack for Gumtree and Facebook"}
      </Button>
      {error && <p className="text-sm text-red-400">{error}</p>}
      {pack && (
        <div className="space-y-2">
          {photosLeftOut > 0 && (
            <p className="text-xs text-yellow-400" data-testid="listing-pack-photos-left-out">
              Only the first {LISTING_PACK_MAX_PHOTOS} photos were used; {photosLeftOut} left out.
            </p>
          )}
          {pack.rejectedPhotos.length > 0 && (
            <p className="text-xs text-yellow-400">
              {pack.rejectedPhotos.length} photo link
              {pack.rejectedPhotos.length === 1 ? " was" : "s were"} not a web address and left out.
            </p>
          )}
          {pack.packs.map((p) => (
            <PlatformPackCard key={p.platform} pack={p} />
          ))}
        </div>
      )}
    </div>
  )
}
