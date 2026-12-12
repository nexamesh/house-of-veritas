import { NextResponse } from "next/server"
import { isAuthorizedDeploymentProbe } from "@/lib/auth/deployment-probe"
import { listProjects } from "@/lib/repositories/project-repository"
import { getAllUsersWithManagement, getUserWithManagement } from "@/lib/user-management"
import { logger } from "@/lib/logger"

export const dynamic = "force-dynamic"

// A dedicated workload identity protects this read-only endpoint. It never
// impersonates an admin or unlocks the regular user-management routes.
export async function GET(request: Request) {
  if (!(await isAuthorizedDeploymentProbe(request.headers.get("authorization")))) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 })
  }

  try {
    const projects = await listProjects()
    const users = await getAllUsersWithManagement()
    const sampledUsersResolve = (
      await Promise.all(users.slice(0, 5).map((user) => getUserWithManagement(user.id)))
    ).every(Boolean)

    if (!sampledUsersResolve) {
      return NextResponse.json({ error: "Probe failed" }, { status: 503 })
    }

    return NextResponse.json({
      status: "ok",
      projectStore: "ok",
      userStore: "ok",
      projectCount: projects.length,
      userCount: users.length,
    })
  } catch (error) {
    logger.error("Deployment data probe failed", {
      error: error instanceof Error ? error.message : String(error),
    })
    return NextResponse.json({ error: "Probe failed" }, { status: 503 })
  }
}
