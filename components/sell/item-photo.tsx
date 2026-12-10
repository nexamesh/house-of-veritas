"use client"

import { Package } from "lucide-react"
import { useState } from "react"

/** Item thumbnail; falls back to an icon when there is no photo or it fails to load. */
export function ItemPhoto({ src, className }: { src?: string; className: string }) {
  const [broken, setBroken] = useState(false)
  if (!src || broken) {
    return (
      <div className={`bg-muted flex shrink-0 items-center justify-center rounded-lg ${className}`}>
        <Package className="text-muted-foreground size-8" aria-hidden />
      </div>
    )
  }
  return (
    // Photos are stored URLs (often /api/files/serve), which next/image remote
    // patterns can't cover.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      className={`shrink-0 rounded-lg object-cover ${className}`}
      loading="lazy"
      onError={() => setBroken(true)}
    />
  )
}
