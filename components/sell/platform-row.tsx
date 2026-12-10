"use client"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { PlatformListingView, PlatformState } from "@/lib/marketplace/listing-groups"
import { platformReplyLink } from "@/lib/marketplace/reply-links"
import { ExternalLink, MessageCircle } from "lucide-react"
import { useState } from "react"
import { sendListingAction, type Platform } from "./use-listings"

export const STATE_LABELS: Record<PlatformState, { label: string; className: string }> = {
  draft: { label: "Not posted yet", className: "bg-slate-500/20 text-slate-200" },
  live: { label: "Live", className: "bg-emerald-500/20 text-emerald-200" },
  take_down: { label: "Take it down", className: "bg-amber-500/25 text-amber-100" },
  removed: { label: "Taken down", className: "bg-slate-500/20 text-slate-300" },
  sold: { label: "Sold here", className: "bg-sky-500/20 text-sky-100" },
  ended: { label: "Ended", className: "bg-slate-500/20 text-slate-300" },
}

export function StateChip({ state }: { state: PlatformState }) {
  const { label, className } = STATE_LABELS[state]
  return (
    <span className={`shrink-0 rounded-full px-3 py-1 text-sm font-medium ${className}`}>
      {label}
    </span>
  )
}

const linkButton =
  "inline-flex h-11 items-center justify-center gap-2 rounded-md border border-border px-4 text-base hover:bg-muted"

interface PlatformRowProps {
  view: PlatformListingView
  platform?: Platform
  onChanged: () => void
}

/** One platform's ad for an item, with the next thing to do on it. */
export function PlatformRow({ view, platform, onChanged }: PlatformRowProps) {
  const [askingLink, setAskingLink] = useState(false)
  const [link, setLink] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const name = platform?.name ?? view.platform
  const replyLink = platformReplyLink(view.platform, view.listingUrl)

  const run = async (body: Record<string, unknown>) => {
    setSaving(true)
    const message = await sendListingAction(body)
    setSaving(false)
    setError(message)
    if (!message) {
      setAskingLink(false)
      setLink("")
      onChanged()
    }
  }

  return (
    <li className="flex flex-col gap-3 px-4 py-4" data-testid={`platform-${view.platform}`}>
      <div className="flex items-center gap-3">
        <span className="min-w-0 flex-1 truncate text-lg font-medium">{name}</span>
        <StateChip state={view.state} />
      </div>

      {view.needsUpdate && view.state === "live" && (
        <div className="flex flex-col gap-2 rounded-lg bg-amber-500/10 p-3">
          <p className="text-base">
            You changed this item. Copy the new details onto the {name} ad.
          </p>
          <Button
            variant="outline"
            className="h-11 text-base"
            disabled={saving}
            onClick={() => void run({ action: "confirm-updated", listingId: view.listingId })}
          >
            Done, the ad is updated
          </Button>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {view.state === "draft" && platform?.postUrl && (
          <a
            href={platform.postUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={linkButton}
          >
            <ExternalLink className="size-5" /> Post on {name}
          </a>
        )}
        {view.state === "draft" && !askingLink && (
          <Button className="h-11 text-base" onClick={() => setAskingLink(true)}>
            I&apos;ve posted it
          </Button>
        )}
        {(view.state === "live" || view.state === "take_down") && view.listingUrl && (
          <a
            href={view.listingUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={linkButton}
          >
            <ExternalLink className="size-5" /> Open ad
          </a>
        )}
        {view.state === "live" && replyLink && (
          <a href={replyLink} target="_blank" rel="noopener noreferrer" className={linkButton}>
            <MessageCircle className="size-5" /> Messages
          </a>
        )}
        {view.state === "take_down" && (
          <Button
            className="h-11 text-base"
            disabled={saving}
            onClick={() => void run({ action: "confirm-removed", listingId: view.listingId })}
          >
            I&apos;ve taken it down
          </Button>
        )}
      </div>

      {askingLink && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void run({
              action: "mark-posted",
              listingId: view.listingId,
              ...(link.trim() ? { listingUrl: link.trim() } : {}),
            })
          }}
        >
          <label className="text-base" htmlFor={`link-${view.listingId}`}>
            Paste the link to the ad (optional)
          </label>
          <Input
            id={`link-${view.listingId}`}
            type="url"
            inputMode="url"
            placeholder="https://"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            className="h-11 text-base"
          />
          <div className="flex gap-2">
            <Button type="submit" className="h-11 flex-1 text-base" disabled={saving}>
              Save
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11 text-base"
              onClick={() => setAskingLink(false)}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}

      {error && (
        <p role="alert" className="text-base text-red-300">
          {error}
        </p>
      )}
    </li>
  )
}
