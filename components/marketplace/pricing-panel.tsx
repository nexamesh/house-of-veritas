"use client"

import { useMemo, useRef, useState, type KeyboardEvent } from "react"
import { ExternalLink, ImagePlus, Loader2, Plus, Sparkles, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ApiError, apiFetch } from "@/lib/api-client"
import {
  comparableSearchLinks,
  MAX_COMPARABLES,
  MAX_HELPER_PRICE_RANDS,
  MAX_SCREENSHOTS,
  type Comparable,
  type PriceSuggestion,
} from "@/lib/marketplace/pricing"

export interface PricingPanelItem {
  name: string
  category?: string
  condition?: string
  brand?: string
  model?: string
  description?: string
  /** Rands, as stored on the asset. */
  purchasePrice?: number
  /** Rands, the price currently in the listing form. */
  askingPrice?: number
}

interface PricingPanelProps {
  item: PricingPanelItem
  /** Called with whole rands when the seller picks a suggested price. */
  onUsePrice: (rands: number) => void
}

const MAX_SCREENSHOT_BYTES = 4 * 1024 * 1024
const SCREENSHOT_TYPES = ["image/jpeg", "image/png", "image/webp"]

const rands = (cents: number) => `R ${Math.round(cents / 100).toLocaleString("en-ZA")}`
const toCents = (value?: number) =>
  value && Number.isFinite(value) && value > 0 ? Math.round(value * 100) : undefined

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError && error.status === 503) {
    return "Price help is unavailable right now. Set the price yourself or try again later."
  }
  return fallback
}

/**
 * Helps the seller price an item: open searches for similar ads, upload
 * screenshots of the ones that match (Sluice reads the prices), add any by
 * hand, then ask for quick-sale / fair / best-case prices.
 */
export function PricingPanel({ item, onUsePrice }: PricingPanelProps) {
  const defaultQuery = [item.brand, item.model].filter(Boolean).join(" ") || item.name
  const [query, setQuery] = useState(defaultQuery)
  const [comparables, setComparables] = useState<Comparable[]>([])
  const [manualTitle, setManualTitle] = useState("")
  const [manualPrice, setManualPrice] = useState("")
  const [reading, setReading] = useState(false)
  const [suggesting, setSuggesting] = useState(false)
  const [suggestion, setSuggestion] = useState<PriceSuggestion | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editingPrice, setEditingPrice] = useState<{ index: number; text: string } | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const links = useMemo(() => comparableSearchLinks(query), [query])
  const room = MAX_COMPARABLES - comparables.length
  // Evidence is frozen while a request runs, so a suggestion always matches the list shown.
  const busy = reading || suggesting

  async function handleScreenshots(fileList: FileList | null) {
    const files = Array.from(fileList ?? []).slice(0, MAX_SCREENSHOTS)
    if (inputRef.current) inputRef.current.value = ""
    if (files.length === 0) return
    const bad = files.find(
      (f) => !SCREENSHOT_TYPES.includes(f.type) || f.size > MAX_SCREENSHOT_BYTES
    )
    if (bad) {
      setError(`${bad.name}: use JPEG, PNG or WebP screenshots under 4MB`)
      return
    }

    setError(null)
    setReading(true)
    try {
      const screenshots = await Promise.all(files.map(readAsDataUrl))
      const res = await apiFetch<{ data: { comparables: Comparable[] } }>("/api/marketplace", {
        method: "POST",
        body: { action: "parse-comparables", screenshots },
        label: "ParseComparables",
      })
      const found = res.data.comparables
      if (found.length === 0) {
        setError("No prices could be read from those screenshots. Add them by hand below.")
      }
      setComparables((prev) => [...prev, ...found].slice(0, MAX_COMPARABLES))
      setSuggestion(null)
    } catch (err: unknown) {
      setError(errorMessage(err, "Could not read the screenshots. Add the prices by hand below."))
    } finally {
      setReading(false)
    }
  }

  const helperCeilingMessage = `Price help only goes up to R${MAX_HELPER_PRICE_RANDS.toLocaleString("en-ZA")}.`

  function addManual() {
    const price = Number(manualPrice)
    if (!manualTitle.trim() || !Number.isFinite(price) || price < 1) {
      setError("Enter what the item is and its price in rand.")
      return
    }
    if (price > MAX_HELPER_PRICE_RANDS) {
      setError(helperCeilingMessage)
      return
    }
    setError(null)
    setComparables((prev) => [
      ...prev,
      { title: manualTitle.trim(), priceCents: Math.round(price) * 100, source: "manual" },
    ])
    setManualTitle("")
    setManualPrice("")
    setSuggestion(null)
  }

  function changePrice(index: number, value: string) {
    setEditingPrice({ index, text: value })
    setSuggestion(null)
  }

  function commitPrice(index: number) {
    if (editingPrice?.index !== index) return
    const price = Number(editingPrice.text)
    if (!Number.isFinite(price) || price < 1) {
      setEditingPrice(null)
      return
    }
    if (price > MAX_HELPER_PRICE_RANDS) {
      setError(helperCeilingMessage)
      setEditingPrice(null)
      return
    }
    const priceCents = Math.round(price) * 100
    setComparables((prev) => prev.map((c, i) => (i === index ? { ...c, priceCents } : c)))
    setEditingPrice(null)
    setSuggestion(null)
  }

  async function suggest() {
    setError(null)
    setSuggesting(true)
    try {
      const res = await apiFetch<{ data: PriceSuggestion }>("/api/marketplace", {
        method: "POST",
        body: {
          action: "suggest-price",
          item: {
            name: item.name,
            category: item.category || undefined,
            condition: item.condition || undefined,
            brand: item.brand || undefined,
            model: item.model || undefined,
            description: item.description?.slice(0, 2000) || undefined,
            purchasePriceCents: toCents(item.purchasePrice),
            askingPriceCents: toCents(item.askingPrice),
          },
          comparables,
        },
        label: "SuggestPrice",
      })
      setSuggestion(res.data)
    } catch (err: unknown) {
      setSuggestion(null)
      setError(errorMessage(err, "Could not suggest a price. Set the price yourself."))
    } finally {
      setSuggesting(false)
    }
  }

  // This panel is rendered inside the asset form. Enter in a text field must not
  // submit that form; the seller confirms with Update Asset or Create Asset.
  function keepEnterInsidePanel(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== "Enter") return
    const target = event.target
    if (target instanceof HTMLInputElement && target.type === "file") return
    if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return
    event.preventDefault()
  }

  return (
    <section
      className="space-y-4 rounded-lg border border-white/10 bg-white/5 p-4"
      data-testid="pricing-panel"
      onKeyDown={keepEnterInsidePanel}
    >
      <h3 className="text-sm font-semibold text-white">Price help</h3>

      <div className="space-y-2">
        <Label htmlFor="pricing-query">1. Look for similar items</Label>
        <Input
          id="pricing-query"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="border-white/10 bg-white/5"
        />
        <div className="grid grid-cols-2 gap-2">
          {links.map((link) => (
            <a
              key={link.platform}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-1 rounded-md border border-white/10 px-3 py-2 text-sm text-white hover:bg-white/10"
              data-testid={`comparable-search-${link.platform}`}
            >
              {link.label}
              <ExternalLink className="h-3 w-3" />
            </a>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <span className="text-sm font-medium">2. Add the ones that match</span>
        <label
          className={`flex cursor-pointer items-center justify-center gap-2 rounded-md border-2 border-dashed border-white/10 p-3 text-sm text-white/70 ${
            busy || room <= 0 ? "opacity-60" : "hover:border-white/30"
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept={SCREENSHOT_TYPES.join(",")}
            multiple
            disabled={busy || room <= 0}
            onChange={(e) => void handleScreenshots(e.target.files)}
            className="sr-only"
            data-testid="comparable-screenshot-input"
          />
          {reading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Reading prices…
            </>
          ) : (
            <>
              <ImagePlus className="h-4 w-4" /> Upload screenshots (up to {MAX_SCREENSHOTS})
            </>
          )}
        </label>
        <div className="flex gap-2">
          <Input
            placeholder="Similar item"
            value={manualTitle}
            onChange={(e) => setManualTitle(e.target.value)}
            className="border-white/10 bg-white/5"
            aria-label="Similar item"
          />
          <Input
            placeholder="R"
            type="number"
            inputMode="numeric"
            value={manualPrice}
            onChange={(e) => setManualPrice(e.target.value)}
            className="w-28 border-white/10 bg-white/5"
            aria-label="Its price in rand"
          />
          <Button
            type="button"
            variant="outline"
            onClick={addManual}
            disabled={busy || room <= 0}
            aria-label="Add similar item"
          >
            <Plus className="h-4 w-4" />
          </Button>
        </div>

        {comparables.length > 0 && (
          <ul className="space-y-1" data-testid="comparable-list">
            {comparables.map((c, index) => (
              <li
                key={`${c.title}-${index}`}
                className="flex items-center gap-2 rounded-md bg-black/20 px-2 py-1 text-sm"
              >
                <span className="min-w-0 flex-1 truncate text-white/80" title={c.title}>
                  {c.title}
                  {c.status === "sold" && <span className="ml-1 text-emerald-400">(sold)</span>}
                  {c.platform && <span className="ml-1 text-white/40">· {c.platform}</span>}
                </span>
                <Input
                  type="number"
                  inputMode="numeric"
                  value={
                    editingPrice?.index === index
                      ? editingPrice.text
                      : String(Math.round(c.priceCents / 100))
                  }
                  onChange={(e) => changePrice(index, e.target.value)}
                  onBlur={() => commitPrice(index)}
                  disabled={busy}
                  className="h-8 w-24 border-white/10 bg-white/5"
                  aria-label={`Price of ${c.title}`}
                />
                <button
                  type="button"
                  onClick={() => {
                    setComparables((prev) => prev.filter((_, i) => i !== index))
                    setSuggestion(null)
                  }}
                  disabled={busy}
                  className="rounded p-1 text-white/60 hover:text-white disabled:opacity-40"
                  aria-label={`Remove ${c.title}`}
                >
                  <X className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Button
        type="button"
        onClick={() => void suggest()}
        disabled={busy || !item.name}
        className="w-full bg-amber-600 hover:bg-amber-700"
        data-testid="suggest-price-btn"
      >
        {suggesting ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <Sparkles className="mr-2 h-4 w-4" />
        )}
        3. Suggest a price
      </Button>

      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}

      {suggestion && (
        <div className="space-y-2" data-testid="price-suggestion">
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ["Quick sale", suggestion.quickSaleCents],
                ["Fair", suggestion.fairCents],
                ["Best case", suggestion.bestCaseCents],
              ] as const
            ).map(([label, cents]) => (
              <button
                key={label}
                type="button"
                onClick={() => onUsePrice(Math.round(cents / 100))}
                className="rounded-md border border-white/10 bg-black/20 p-2 text-center hover:border-amber-500"
                aria-label={`Use ${label.toLowerCase()} price ${rands(cents)}`}
              >
                <span className="block text-xs text-white/50">{label}</span>
                <span className="block text-base font-semibold text-white">{rands(cents)}</span>
                <span className="block text-[10px] text-amber-400">Use</span>
              </button>
            ))}
          </div>
          <p className="text-xs text-white/60">
            Confidence: {suggestion.confidence}. {suggestion.reasoning}
          </p>
        </div>
      )}
    </section>
  )
}
