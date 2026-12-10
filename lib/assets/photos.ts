import { z } from "zod"

/**
 * Photos on a sale asset or marketplace listing.
 *
 * Stored as an ordered list of URLs; the first one is the cover photo. Uploads
 * go through POST /api/files (category "asset-photos") and come back as
 * same-origin `/api/files/serve?id=...` URLs, so every screen can render the
 * list as a gallery without knowing where the bytes live.
 */

/** Matches Gumtree SA, the most generous platform we post to (12 photos). */
export const MAX_ITEM_PHOTOS = 12

/** Per-file cap; mirrors UPLOAD_CONFIG.maxFileSize in app/api/files/route.ts. */
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024

export const PHOTO_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const

export const PHOTO_UPLOAD_CATEGORY = "asset-photos"

/**
 * Same-origin paths (not protocol-relative "//host") or https URLs. Anything
 * else, such as javascript:, data: or plain http, is rejected at the API.
 */
export function isAllowedPhotoUrl(value: string): boolean {
  if (value.startsWith("/")) return !value.startsWith("//")
  return isHttpsPhotoUrl(value)
}

/**
 * An absolute https URL a third party could fetch. Requires the literal "https://"
 * prefix (any case) because the URL parser also accepts forms like "https:host/a".
 */
export function isHttpsPhotoUrl(value: string): boolean {
  if (!/^https:\/\//i.test(value)) return false
  try {
    return new URL(value).protocol === "https:"
  } catch {
    return false
  }
}

export const photoListSchema = z
  .array(
    z
      .string()
      .trim()
      .min(1)
      .max(2048)
      .refine(isAllowedPhotoUrl, "Photo URL must be https or a path")
  )
  .max(MAX_ITEM_PHOTOS, `At most ${MAX_ITEM_PHOTOS} photos`)

/** Moves the photo at `index` to the front, making it the cover. */
export function makeCover(photos: readonly string[], index: number): string[] {
  if (index <= 0 || index >= photos.length) return [...photos]
  const next = [...photos]
  const [cover] = next.splice(index, 1)
  return [cover, ...next]
}
