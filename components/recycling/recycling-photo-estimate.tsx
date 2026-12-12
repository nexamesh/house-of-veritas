"use client"

import { useEffect, useMemo, useState } from "react"
import { Camera, CircleHelp } from "lucide-react"
import { estimatePhotoValue, type RecyclingPhotoItem } from "@/lib/recycling-photo-estimate"
import { PRICE_CHECKED_AT, RECYCLING_MATERIALS } from "@/lib/recycling-guide"

const rand = new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR" })

export default function RecyclingPhotoEstimate({ available }: { available: boolean }) {
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [consent, setConsent] = useState(false)
  const [items, setItems] = useState<RecyclingPhotoItem[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const total = useMemo(() => estimatePhotoValue(items), [items])
  const validWeights = items.every(
    (item) =>
      Number.isFinite(item.minKg) &&
      Number.isFinite(item.maxKg) &&
      item.minKg >= 0 &&
      item.maxKg >= item.minKg &&
      item.maxKg <= 1000
  )

  useEffect(() => {
    if (!file) return
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  function updateItem(index: number, change: Partial<RecyclingPhotoItem>) {
    setItems((current) => current.map((item, i) => (i === index ? { ...item, ...change } : item)))
  }

  async function estimate() {
    if (!file || !consent || busy) return
    setBusy(true)
    setError("")
    setItems([])
    try {
      const body = new FormData()
      body.append("photo", file)
      const response = await fetch("/api/recycling/estimate-photo", { method: "POST", body })
      const result = (await response.json()) as { error?: string; items?: RecyclingPhotoItem[] }
      if (!response.ok || !result.items)
        throw new Error(result.error || "Photo estimate unavailable")
      setItems(result.items)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Photo estimate unavailable")
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      aria-labelledby="photo-estimate-heading"
      className="rounded-3xl border border-emerald-300/20 bg-[#142d27] p-6 lg:p-8"
    >
      <div className="max-w-2xl">
        <p className="text-xs font-bold tracking-[0.2em] text-emerald-300 uppercase">
          Photo preview
        </p>
        <h2 id="photo-estimate-heading" className="mt-2 flex items-center gap-2 text-2xl font-bold">
          <Camera className="text-emerald-300" /> Identify and estimate
        </h2>
        <p className="mt-3 text-sm leading-6 text-white/70">
          Choose a photo of clean, sorted items. AI suggests material types, approximate regions and
          very rough weight ranges. Review the markings and edit every guess. A photo cannot measure
          weight or confirm a resin code, grade or buyer acceptance.
        </p>
        {!available && (
          <p className="mt-3 rounded-lg border border-amber-200/30 bg-amber-200/10 p-3 text-sm text-amber-100">
            AI photo estimates are not active yet. The manual calculator below is available.
          </p>
        )}
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <label className="block text-sm font-medium">
            Recycling photo
            <input
              type="file"
              disabled={!available}
              accept="image/jpeg,image/png,image/webp"
              className="mt-2 block w-full rounded-lg border border-white/20 bg-black/20 p-3 text-sm text-white/75 file:mr-3 file:rounded-md file:border-0 file:bg-emerald-300 file:px-3 file:py-2 file:font-semibold file:text-[#10221e]"
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null)
                setPreview(null)
                setItems([])
                setError("")
                setConsent(false)
              }}
            />
          </label>
          <p className="text-xs text-white/60">
            JPEG, PNG or WebP, up to 5 MB. Crop out faces, documents and addresses before uploading.
            The photo is sent to the configured Sluice vision model only when you choose to analyse
            it; this tool does not save the upload.
          </p>
          <label className="flex items-start gap-3 text-sm text-white/75">
            <input
              type="checkbox"
              disabled={!available}
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
              className="mt-1 accent-emerald-300"
            />
            I want this photo sent to the AI gateway for a one-time estimate.
          </label>
          <button
            type="button"
            disabled={
              !available || !file || !consent || busy || (file?.size ?? 0) > 5 * 1024 * 1024
            }
            onClick={estimate}
            className="rounded-lg bg-emerald-300 px-5 py-2.5 font-semibold text-[#10221e] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {busy ? "Estimating…" : "Estimate from photo"}
          </button>
          {error && (
            <p role="alert" className="text-sm text-amber-200">
              {error}
            </p>
          )}
          {preview && (
            <div className="relative overflow-hidden rounded-xl border border-white/20 bg-black/30">
              {/* A blob URL from a local, unsaved file cannot use the Next image optimizer. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={preview}
                alt="Your recycling photo with approximate sorting overlays"
                className="block h-auto w-full"
              />
              {items.map((item, index) => (
                <div
                  key={index}
                  title={`${item.label}: ${RECYCLING_MATERIALS.find((m) => m.id === item.materialId)?.name ?? "Check manually"}`}
                  className="pointer-events-none absolute border-2 border-emerald-300 bg-emerald-300/15"
                  style={{
                    left: `${item.bounds.x * 100}%`,
                    top: `${item.bounds.y * 100}%`,
                    width: `${item.bounds.width * 100}%`,
                    height: `${item.bounds.height * 100}%`,
                  }}
                >
                  <span className="absolute -top-5 left-0 rounded bg-emerald-300 px-1 text-xs font-bold text-[#10221e]">
                    {index + 1}{" "}
                    {RECYCLING_MATERIALS.find((m) => m.id === item.materialId)?.name ?? "Check"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
        <div aria-live="polite" className="space-y-4">
          {items.length > 0 ? (
            <>
              <h3 className="text-lg font-semibold">Review each suggested sorting area</h3>
              {items.map((item, index) => (
                <div key={index} className="rounded-xl border border-white/15 bg-black/20 p-4">
                  <p className="font-medium">
                    {index + 1}. {item.label}
                  </p>
                  {item.note && <p className="mt-1 text-xs text-white/60">{item.note}</p>}
                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    <label className="text-xs">
                      Material
                      <select
                        aria-label={`Material for area ${index + 1}`}
                        value={item.materialId}
                        onChange={(event) => updateItem(index, { materialId: event.target.value })}
                        className="mt-1 w-full rounded-md border border-white/20 bg-[#203a33] px-2 py-2 text-sm text-white"
                      >
                        <option value="unidentified">Check manually</option>
                        {RECYCLING_MATERIALS.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-xs">
                      Low weight (kg)
                      <input
                        aria-label={`Low weight for area ${index + 1}`}
                        type="number"
                        min="0"
                        step="0.01"
                        value={item.minKg}
                        onChange={(event) =>
                          updateItem(index, { minKg: Number(event.target.value) })
                        }
                        className="mt-1 w-full rounded-md border border-white/20 bg-[#203a33] px-2 py-2 text-sm text-white"
                      />
                    </label>
                    <label className="text-xs">
                      High weight (kg)
                      <input
                        aria-label={`High weight for area ${index + 1}`}
                        type="number"
                        min="0"
                        step="0.01"
                        value={item.maxKg}
                        onChange={(event) =>
                          updateItem(index, { maxKg: Number(event.target.value) })
                        }
                        className="mt-1 w-full rounded-md border border-white/20 bg-[#203a33] px-2 py-2 text-sm text-white"
                      />
                    </label>
                  </div>
                  {RECYCLING_MATERIALS.find((material) => material.id === item.materialId) ? (
                    <p className="mt-3 text-xs text-emerald-200/80">
                      Sort:{" "}
                      {
                        RECYCLING_MATERIALS.find((material) => material.id === item.materialId)
                          ?.sorting
                      }
                    </p>
                  ) : (
                    <p className="mt-3 text-xs text-amber-200">
                      Check the material marking and ask the buyer before sorting this area.
                    </p>
                  )}
                  {item.minKg > item.maxKg && (
                    <p className="mt-2 text-xs text-amber-200">
                      Low weight must not exceed high weight.
                    </p>
                  )}
                </div>
              ))}
              <div className="rounded-xl border border-emerald-300/20 bg-black/20 p-5">
                <p className="text-sm text-white/70">Indicative total for priced items</p>
                <p className="mt-1 text-2xl font-bold text-emerald-300">
                  {!validWeights
                    ? "Check weights"
                    : total.unpriced === items.length
                      ? "No priced items"
                      : `${rand.format(total.minCents / 100)}–${rand.format(total.maxCents / 100)}`}
                </p>
                {total.unpriced > 0 && (
                  <p className="mt-2 text-xs text-amber-200">
                    {total.unpriced} area{total.unpriced === 1 ? "" : "s"} unpriced or unidentified;
                    excluded from the total.
                  </p>
                )}
                <p className="mt-2 flex gap-2 text-xs text-white/60">
                  <CircleHelp size={14} className="shrink-0" /> Based on one buyer’s rates checked{" "}
                  {PRICE_CHECKED_AT}. The buyer weighs and grades items and may pay differently.
                  This is not a quote.
                </p>
              </div>
            </>
          ) : (
            <p className="rounded-xl border border-white/10 bg-black/20 p-5 text-sm text-white/60">
              Suggested sorting areas and an indicative value range will appear here after analysis.
              You can still use the manual calculator below.
            </p>
          )}
        </div>
      </div>
    </section>
  )
}
