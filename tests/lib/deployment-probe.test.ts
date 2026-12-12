import { describe, expect, it } from "vitest"
import { hasDeploymentProbeClaims } from "@/lib/auth/deployment-probe"

const allowed = {
  repository_id: "1162746202",
  repository: "nexamesh/house-of-veritas",
  ref: "refs/heads/main",
  sub: "repo:nexamesh/house-of-veritas:environment:production",
  workflow_ref: "nexamesh/house-of-veritas/.github/workflows/deploy-on-merge.yml@refs/heads/main",
  event_name: "push",
}

describe("deployment probe workload identity", () => {
  it("accepts only the production deploy workflow on main", () => {
    expect(hasDeploymentProbeClaims(allowed)).toBe(true)
    expect(hasDeploymentProbeClaims({ ...allowed, repository_id: 1162746202 })).toBe(true)
    expect(hasDeploymentProbeClaims({ ...allowed, event_name: "workflow_dispatch" })).toBe(true)
  })

  it.each([
    { repository_id: "other" },
    { ref: "refs/heads/feature" },
    { sub: "repo:nexamesh/house-of-veritas:ref:refs/heads/main" },
    { workflow_ref: "nexamesh/house-of-veritas/.github/workflows/other.yml@refs/heads/main" },
    { event_name: "pull_request" },
  ])("rejects a changed trust claim: %j", (change) => {
    expect(hasDeploymentProbeClaims({ ...allowed, ...change })).toBe(false)
  })
})
