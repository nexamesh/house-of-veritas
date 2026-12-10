import { describe, expect, it } from "vitest"
import { LISTINGS_HOME_PATH, canManageListings, getDashboardPath } from "@/lib/auth/dashboard-path"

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

  it("keeps the role dashboard when Marketplace is not their only responsibility", () => {
    expect(getDashboardPath("user-1", "resident", ["Household", "Marketplace"])).toBe(
      "/dashboard/irma"
    )
    expect(getDashboardPath("user-1", "employee", ["Marketplace", "Time"])).toBe("/dashboard/lucky")
  })

  it("lets admins and Marketplace holders open listings", () => {
    expect(canManageListings("admin", [])).toBe(true)
    expect(canManageListings("resident", ["Marketplace", "Household"])).toBe(true)
    expect(canManageListings("resident", ["Household"])).toBe(false)
  })

  it("keeps a non-persona admin on the admin dashboard", () => {
    expect(getDashboardPath("user-1", "admin", ["Marketplace"])).toBe("/dashboard/hans")
  })
})
