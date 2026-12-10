import { describe, expect, it } from "vitest"
import { LISTINGS_HOME_PATH, getDashboardPath } from "@/lib/auth/dashboard-path"

describe("getDashboardPath", () => {
  it("sends the four personas to their own dashboards", () => {
    expect(getDashboardPath("hans", "admin")).toBe("/dashboard/hans")
    expect(getDashboardPath("Irma", "resident", ["Marketplace"])).toBe("/dashboard/irma")
  })

  it("sends a non-persona listings manager to the listings page", () => {
    expect(getDashboardPath("user-1", "resident", ["Marketplace"])).toBe(LISTINGS_HOME_PATH)
  })

  it("keeps the role dashboard for other non-persona users", () => {
    expect(getDashboardPath("user-1", "resident", ["Household"])).toBe("/dashboard/irma")
    expect(getDashboardPath("user-1", "operator")).toBe("/dashboard/charl")
  })

  it("keeps a non-persona admin on the admin dashboard", () => {
    expect(getDashboardPath("user-1", "admin", ["Marketplace"])).toBe("/dashboard/hans")
  })
})
