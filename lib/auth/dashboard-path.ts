export const PERSONA_IDS = ["hans", "charl", "irma", "lucky"] as const
export type PersonaId = (typeof PERSONA_IDS)[number]

/** Landing page for people who only manage sale listings (e.g. a family helper). */
export const LISTINGS_HOME_PATH = "/sell"

const ROLE_TO_PERSONA: Record<string, PersonaId> = {
  admin: "hans",
  operator: "charl",
  resident: "irma",
  employee: "lucky",
}

/** The persona dashboard a role lands on; the page folders only exist per persona. */
export function personaForRole(role: string): PersonaId {
  return ROLE_TO_PERSONA[role] ?? "hans"
}

export function isPersonaId(id: string | undefined | null): id is PersonaId {
  if (!id) return false
  return (PERSONA_IDS as readonly string[]).includes(id.toLowerCase())
}

/** Admins, and anyone granted Marketplace, may open the listings manager. */
export function canManageListings(role: string, responsibilities?: readonly string[]): boolean {
  return role === "admin" || responsibilities?.includes("Marketplace") === true
}

export function getDashboardPath(
  userId: string,
  role: string,
  responsibilities?: readonly string[]
): string {
  if (isPersonaId(userId)) return `/dashboard/${userId.toLowerCase()}`
  // Only a listings-only account loses the role dashboard. Marketplace plus
  // Household (or any other responsibility) still has a role home.
  const listingsOnly = responsibilities?.length === 1 && responsibilities.includes("Marketplace")
  if (role !== "admin" && listingsOnly) return LISTINGS_HOME_PATH
  return `/dashboard/${personaForRole(role)}`
}
