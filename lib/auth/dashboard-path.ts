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

export function isPersonaId(id: string | undefined | null): id is PersonaId {
  if (!id) return false
  return (PERSONA_IDS as readonly string[]).includes(id.toLowerCase())
}

export function getDashboardPath(
  userId: string,
  role: string,
  responsibilities?: readonly string[]
): string {
  if (isPersonaId(userId)) return `/dashboard/${userId.toLowerCase()}`
  if (role !== "admin" && responsibilities?.includes("Marketplace")) return LISTINGS_HOME_PATH
  return `/dashboard/${ROLE_TO_PERSONA[role] ?? "hans"}`
}
