import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  authorized: vi.fn(),
  postgresConfigured: vi.fn(),
  query: vi.fn(),
  listProjects: vi.fn(),
}))

vi.mock("@/lib/auth/deployment-probe", () => ({
  isAuthorizedDeploymentProbe: mocks.authorized,
}))
vi.mock("@/lib/db/postgres", () => ({
  isPostgresConfigured: mocks.postgresConfigured,
  query: mocks.query,
}))
vi.mock("@/lib/repositories/project-repository", () => ({ listProjects: mocks.listProjects }))

import { GET } from "@/app/api/internal/deployment-probe/route"

const request = () => new Request("https://hov.neuralliquid.ai/api/internal/deployment-probe")

describe("deployment data probe", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.authorized.mockResolvedValue(true)
    mocks.postgresConfigured.mockReturnValue(true)
    mocks.listProjects.mockResolvedValue([])
    mocks.query.mockResolvedValue({ rows: [{ count: 0 }], rowCount: 1 })
  })

  it("rejects unauthenticated requests before reading stores", async () => {
    mocks.authorized.mockResolvedValue(false)
    expect((await GET(request())).status).toBe(401)
    expect(mocks.query).not.toHaveBeenCalled()
  })

  it("fails closed instead of accepting seed users when PostgreSQL is absent", async () => {
    mocks.postgresConfigured.mockReturnValue(false)
    expect((await GET(request())).status).toBe(503)
    expect(mocks.listProjects).not.toHaveBeenCalled()
    expect(mocks.query).not.toHaveBeenCalled()
  })

  it("accepts a configured but empty database using only a SELECT", async () => {
    const response = await GET(request())
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ status: "ok", userCount: 0 })
    expect(mocks.query).toHaveBeenCalledWith("SELECT COUNT(*)::integer AS count FROM users")
  })
})
