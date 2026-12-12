"use client"

import DashboardLayout from "@/components/dashboard-layout"
import { AssetsPage } from "@/components/shared/assets-page"
import { hasResponsibility } from "@/lib/access-config"
import { useAuth } from "@/lib/auth-context"

export default function ResidentAssetsPage() {
  const { user, isLoading } = useAuth()
  const allowed =
    user?.role === "admin" || hasResponsibility(user?.responsibilities ?? [], "Assets")

  return (
    <DashboardLayout persona="irma">
      {isLoading ? null : allowed ? (
        <AssetsPage personaId="irma" title="Assets" />
      ) : (
        <p role="alert">You need Assets access to view this page.</p>
      )}
    </DashboardLayout>
  )
}
