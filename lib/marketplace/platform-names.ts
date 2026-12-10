/**
 * Platforms that were removed from the posting list but may still be stored on old
 * listings. Display-only: they must never be offered as a place to post a new ad.
 */
const LEGACY_PLATFORM_NAMES: Record<string, string> = {
  olx: "OLX",
}

export function legacyPlatformName(id: string): string | undefined {
  return LEGACY_PLATFORM_NAMES[id]
}
