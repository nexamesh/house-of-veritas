"use client"

import { LogOut } from "lucide-react"
import { useAuth } from "@/lib/auth-context"

/**
 * Lets someone stuck on a dead end sign out and come back as a different
 * account. Uses the app's normal logout, which also ends the Mystira session;
 * a local-only sign-out would just sign the same account straight back in.
 */
export function NotFoundSignOut() {
  const { isAuthenticated, logout } = useAuth()
  if (!isAuthenticated) return null

  return (
    <button
      type="button"
      onClick={() => void logout()}
      data-testid="not-found-sign-out"
      className="inline-flex items-center justify-center gap-3 rounded-sm border border-sigilGold/20 px-6 py-3 text-parchment/70 ceremonial-text text-xs font-bold transition-all hover:border-sigilGold/40 hover:text-parchment"
    >
      <LogOut className="h-4 w-4" />
      Sign out
    </button>
  )
}
