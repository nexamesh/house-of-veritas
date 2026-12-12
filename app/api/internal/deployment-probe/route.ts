import { NextResponse } from "next/server"
import { isAuthorizedDeploymentProbe } from "@/lib/auth/deployment-probe"
import { listProjects } from "@/lib/repositories/project-repository"
import { isPostgresConfigured, query } from "@/lib/db/postgres"
import { logger } from "@/lib/logger"

export const dynamic = "force-dynamic"

// A dedicated workload identity protects this read-only endpoint. It never
// impersonates an admin or unlocks the regular user-management routes.
export async function GET(request: Request) {
  if (!(await isAuthorizedDeploymentProbe(request.headers.get("authorization")))) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 })
  }

  try {
    // The management helpers initialize schema and fall back to seed users.
    // A deployment probe must do neither: fail on missing configuration and
    // use a read-only SELECT against the actual production users table.
    if (!isPostgresConfigured()) {
      return NextResponse.json({ error: "Probe failed" }, { status: 503 })
    }
    const projects = await listProjects()
    const { rows } = await query<{ count: number }>("SELECT COUNT(*)::integer AS count FROM users")

    return NextResponse.json({
      status: "ok",
      projectStore: "ok",
      userStore: "ok",
      projectCount: projects.length,
      userCount: rows[0].count,
    })
  } catch (error) {
    logger.error("Deployment data probe failed", {
      error: error instanceof Error ? error.message : String(error),
    })
    return NextResponse.json({ error: "Probe failed" }, { status: 503 })
  }
}
