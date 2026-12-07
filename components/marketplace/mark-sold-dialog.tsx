"use client"

import { useEffect, useState } from "react"
import { CheckCircle, ExternalLink } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { ApiError, apiFetch } from "@/lib/api-client"
import { toISODateString } from "@/lib/utils"

export interface MarkSoldTarget {
  listingId: string
  assetId: string
  assetName: string
  platformName: string
  askingPrice: number
}

export interface RemovalTask {
  listingId: string
  platform: string
  platformName: string
  manageUrl?: string
}

interface MarkSoldDialogProps {
  target: MarkSoldTarget | null
  onClose: () => void
  /** Called after the sale is saved so the page can refresh its listings. */
  onSold: () => void
}

export function MarkSoldDialog({ target, onClose, onSold }: MarkSoldDialogProps) {
  const [amount, setAmount] = useState("")
  const [soldOn, setSoldOn] = useState(toISODateString())
  const [soldPrivately, setSoldPrivately] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [removalChecklist, setRemovalChecklist] = useState<RemovalTask[] | null>(null)

  useEffect(() => {
    if (!target) return
    setAmount(String(target.askingPrice))
    setSoldOn(toISODateString())
    setSoldPrivately(false)
    setError(null)
    setRemovalChecklist(null)
  }, [target])

  const handleSubmit = async () => {
    if (!target) return
    const saleAmount = Number(amount)
    if (!Number.isFinite(saleAmount) || saleAmount <= 0) {
      setError("Enter the amount the item sold for.")
      return
    }

    setSaving(true)
    setError(null)
    try {
      const data = await apiFetch<{ removalChecklist?: RemovalTask[] }>("/api/marketplace", {
        method: "POST",
        body: {
          action: "mark-sold",
          assetId: target.assetId,
          // A private sale omits the listing, so every live listing goes on the removal list.
          soldListingId: soldPrivately ? undefined : target.listingId,
          saleAmount,
          soldAt: soldOn,
        },
        label: "MarkSold",
      })
      setRemovalChecklist(data?.removalChecklist ?? [])
      onSold()
    } catch (err) {
      const body =
        err instanceof ApiError ? (err.body as { error?: string } | undefined) : undefined
      setError(body?.error ?? "Could not save the sale. Try again.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-w-lg border-white/10 bg-[#0d0d12] text-white"
        data-testid="mark-sold-dialog"
      >
        <DialogHeader>
          <DialogTitle>Mark as sold</DialogTitle>
          <DialogDescription className="text-white/60">
            {target
              ? soldPrivately
                ? `${target.assetName} sold privately or elsewhere`
                : `${target.assetName} sold through ${target.platformName}`
              : null}
          </DialogDescription>
        </DialogHeader>

        {removalChecklist === null ? (
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="sale-amount">Sold for (R)</Label>
              <Input
                id="sale-amount"
                type="number"
                min="0"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="border-white/10 bg-white/5"
                data-testid="sale-amount-input"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="sale-date">Date sold</Label>
              <Input
                id="sale-date"
                type="date"
                value={soldOn}
                max={toISODateString()}
                onChange={(e) => setSoldOn(e.target.value)}
                className="border-white/10 bg-white/5"
              />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="sold-privately"
                checked={soldPrivately}
                onCheckedChange={(checked) => setSoldPrivately(checked === true)}
                data-testid="sold-privately-checkbox"
              />
              <Label htmlFor="sold-privately" className="font-normal">
                Sold privately or somewhere else
                {target ? ` (not through ${target.platformName})` : ""}
              </Label>
            </div>
            {error && (
              <p className="text-sm text-red-400" role="alert">
                {error}
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-3 py-4" data-testid="removal-checklist">
            {removalChecklist.length === 0 ? (
              <p className="flex items-center gap-2 text-white/80">
                <CheckCircle className="h-4 w-4 text-green-400" />
                Sale saved. It was not listed anywhere else.
              </p>
            ) : (
              <>
                <p className="text-white/80">
                  Sale saved. Take the item down on these marketplaces, then confirm each one on its
                  listing card:
                </p>
                <ul className="space-y-2">
                  {removalChecklist.map((task) => (
                    <li
                      key={task.listingId}
                      className="flex items-center justify-between rounded-lg border border-white/10 bg-white/5 p-3"
                    >
                      <span>{task.platformName}</span>
                      {task.manageUrl && (
                        <a
                          href={task.manageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1 text-sm text-amber-400 hover:underline"
                        >
                          Open <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}

        <DialogFooter>
          {removalChecklist === null ? (
            <>
              <Button variant="outline" onClick={onClose} disabled={saving}>
                Cancel
              </Button>
              <Button
                onClick={handleSubmit}
                disabled={saving || !amount}
                className="bg-purple-600 hover:bg-purple-700"
                data-testid="confirm-sold-btn"
              >
                {saving ? "Saving…" : "Mark as sold"}
              </Button>
            </>
          ) : (
            <Button onClick={onClose}>Done</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
