/**
 * Access control configuration per ADR-006.
 * Role = primary permission level; responsibilities = feature-level access.
 */

import type { UserRole } from "@/lib/users"

export const RESPONSIBILITIES = [
  "Projects",
  "Expenses",
  "Inventory",
  "Household",
  "Assets",
  "Vehicles",
  "Time",
  "Documents",
  "Marketplace",
] as const

export type Responsibility = (typeof RESPONSIBILITIES)[number]

export const DEFAULT_RESPONSIBILITIES_BY_ROLE: Record<UserRole, readonly Responsibility[]> = {
  admin: RESPONSIBILITIES,
  operator: ["Projects", "Assets", "Vehicles", "Time", "Documents"],
  employee: ["Projects", "Inventory", "Expenses", "Vehicles", "Time", "Documents"],
  resident: ["Household", "Documents", "Projects"],
}

/**
 * Responsibilities only an admin can grant. Users cannot add these to themselves
 * (e.g. during onboarding), and keep them when they edit their own list.
 */
export const ADMIN_GRANTED_RESPONSIBILITIES: readonly Responsibility[] = ["Marketplace"]

function isAdminGranted(r: string): boolean {
  return (ADMIN_GRANTED_RESPONSIBILITIES as readonly string[]).includes(r)
}

/** The responsibilities a user may pick for themselves (onboarding checkboxes). */
export const SELF_SELECTABLE_RESPONSIBILITIES = RESPONSIBILITIES.filter((r) => !isAdminGranted(r))

/**
 * Merge a user's self-selected responsibilities with what they already hold:
 * admin-granted ones are kept if held and dropped if newly requested.
 */
export function mergeSelfSelectedResponsibilities(
  current: readonly string[],
  requested: readonly string[]
): string[] {
  const kept = current.filter(isAdminGranted)
  const chosen = requested.filter((r) => !isAdminGranted(r))
  return [...new Set([...chosen, ...kept])]
}

export function getDefaultResponsibilities(role: UserRole): Responsibility[] {
  return [...DEFAULT_RESPONSIBILITIES_BY_ROLE[role]]
}

export function hasResponsibility(
  userResponsibilities: string[],
  required: Responsibility
): boolean {
  return userResponsibilities.includes(required)
}
