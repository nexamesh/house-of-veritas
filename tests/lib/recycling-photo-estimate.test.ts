import { describe, expect, it } from "vitest"
import { estimatePhotoValue, recyclingPhotoResultSchema } from "@/lib/recycling-photo-estimate"

describe("recycling photo suggestions", () => {
  const area = {
    label: "Bottle",
    materialId: "pet",
    bounds: { x: 0.1, y: 0.1, width: 0.2, height: 0.4 },
    minKg: 0.1,
    maxKg: 0.3,
    note: "Read the resin code",
  }

  it("rejects invented material IDs, out-of-image overlays and reversed weight ranges", () => {
    expect(
      recyclingPhotoResultSchema.safeParse({ items: [{ ...area, materialId: "gold" }] }).success
    ).toBe(false)
    expect(
      recyclingPhotoResultSchema.safeParse({
        items: [{ ...area, bounds: { ...area.bounds, x: 0.9 } }],
      }).success
    ).toBe(false)
    expect(recyclingPhotoResultSchema.safeParse({ items: [{ ...area, minKg: 2 }] }).success).toBe(
      false
    )
  })

  it("excludes unknown and unpriced areas from the value range", () => {
    const result = recyclingPhotoResultSchema.parse({
      items: [
        area,
        { ...area, materialId: "unidentified", label: "Unknown" },
        { ...area, materialId: "pvc", label: "Pipe" },
      ],
    })
    expect(estimatePhotoValue(result.items)).toEqual({ minCents: 30, maxCents: 90, unpriced: 2 })
  })
})
