"use client"

import { Button } from "@/components/ui/button"
import { ArrowLeft, LogOut, RefreshCw } from "lucide-react"
import Link from "next/link"

interface SellHeaderProps {
  title: string
  subtitle?: string
  backHref?: string
  loading: boolean
  onRefresh: () => void
  onSignOut?: () => void
}

export function SellHeader({
  title,
  subtitle,
  backHref,
  loading,
  onRefresh,
  onSignOut,
}: SellHeaderProps) {
  return (
    <header className="border-border bg-background/95 sticky top-0 z-10 flex items-center gap-3 border-b px-4 py-3 backdrop-blur">
      {backHref && (
        <Link
          href={backHref}
          className="hover:bg-muted flex size-11 shrink-0 items-center justify-center rounded-md"
          aria-label="Back to all listings"
        >
          <ArrowLeft className="size-6" />
        </Link>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-xl font-semibold">{title}</h1>
        {subtitle && <p className="text-muted-foreground truncate text-sm">{subtitle}</p>}
      </div>
      <Button variant="outline" size="icon-lg" onClick={onRefresh} aria-label="Refresh">
        <RefreshCw className={loading ? "animate-spin" : undefined} />
      </Button>
      {onSignOut && (
        <Button variant="outline" size="icon-lg" onClick={onSignOut} aria-label="Sign out">
          <LogOut />
        </Button>
      )}
    </header>
  )
}
