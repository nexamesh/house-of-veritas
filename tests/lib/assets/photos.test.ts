import { describe, expect, it } from "vitest"
import { isAllowedPhotoUrl, makeCover, MAX_ITEM_PHOTOS, photoListSchema } from "@/lib/assets/photos"

describe("isAllowedPhotoUrl", () => {
  it.each([
    "/api/files/serve?id=3f1c",
    "/assets/grinder-1.jpg",
    "https://cdn.example.com/a.jpg",
    "HTTPS://cdn.example.com/a.jpg",
  ])("accepts %s", (url) => {
    expect(isAllowedPhotoUrl(url)).toBe(true)
  })

  it.each([
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    "http://example.com/a.jpg",
    "//evil.example.com/a.jpg",
    "https:cdn.example.com/a.jpg",
    "https:/cdn.example.com/a.jpg",
    "photo.jpg",
    "",
  ])("rejects %s", (url) => {
    expect(isAllowedPhotoUrl(url)).toBe(false)
  })
})

describe("photoListSchema", () => {
  it("keeps order and trims entries", () => {
    expect(photoListSchema.parse([" /api/files/serve?id=b ", "/api/files/serve?id=a"])).toEqual([
      "/api/files/serve?id=b",
      "/api/files/serve?id=a",
    ])
  })

  it("rejects more than the photo limit", () => {
    const tooMany = Array.from({ length: MAX_ITEM_PHOTOS + 1 }, (_, i) => `/p/${i}.jpg`)
    expect(photoListSchema.safeParse(tooMany).success).toBe(false)
  })

  it("rejects non-arrays and unsafe URLs", () => {
    expect(photoListSchema.safeParse("/p/1.jpg").success).toBe(false)
    expect(photoListSchema.safeParse(["javascript:alert(1)"]).success).toBe(false)
  })
})

describe("makeCover", () => {
  it("moves the chosen photo to the front and keeps the rest in order", () => {
    expect(makeCover(["a", "b", "c", "d"], 2)).toEqual(["c", "a", "b", "d"])
  })

  it("returns an unchanged copy for the cover or an out-of-range index", () => {
    const photos = ["a", "b"]
    expect(makeCover(photos, 0)).toEqual(["a", "b"])
    expect(makeCover(photos, 5)).toEqual(["a", "b"])
    expect(makeCover(photos, 0)).not.toBe(photos)
  })
})
