import { z } from "zod"
import { estimateRecyclingCents, RECYCLING_MATERIALS } from "@/lib/recycling-guide"

const MATERIAL_IDS = RECYCLING_MATERIALS.map((material) => material.id)

export const recyclingPhotoItemSchema = z
  .object({
    label: z.string().trim().min(1).max(80),
    materialId: z.string().refine((id) => MATERIAL_IDS.includes(id) || id === "unidentified"),
    // Fractions of the original image, not screen pixels. These are suggestions, not detections.
    bounds: z
      .object({
        x: z.number().min(0).max(1),
        y: z.number().min(0).max(1),
        width: z.number().positive().max(1),
        height: z.number().positive().max(1),
      })
      .refine((b) => b.x + b.width <= 1.01 && b.y + b.height <= 1.01),
    minKg: z.number().min(0).max(50),
    maxKg: z.number().min(0).max(50),
    note: z.string().trim().max(160),
  })
  .refine((item) => item.minKg <= item.maxKg)

export const recyclingPhotoResultSchema = z
  .object({
    items: z.array(recyclingPhotoItemSchema).max(20),
  })
  .refine((result) => result.items.length > 0)

export type RecyclingPhotoItem = z.infer<typeof recyclingPhotoItemSchema>

export function estimatePhotoValue(items: RecyclingPhotoItem[]) {
  let minCents = 0
  let maxCents = 0
  let unpriced = 0
  for (const item of items) {
    const material = RECYCLING_MATERIALS.find((entry) => entry.id === item.materialId)
    const low = estimateRecyclingCents(material?.priceCentsPerKg ?? null, item.minKg)
    const high = estimateRecyclingCents(material?.priceCentsPerKg ?? null, item.maxKg)
    if (low === null || high === null) {
      unpriced++
      continue
    }
    minCents += low
    maxCents += high
  }
  return { minCents, maxCents, unpriced }
}
