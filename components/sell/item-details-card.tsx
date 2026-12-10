"use client"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { useState } from "react"
import { CopyButton } from "./copy-button"
import { sendListingAction } from "./use-listings"

interface ItemDetailsCardProps {
  assetId: string
  title: string
  description: string
  price: number
  sold: boolean
  onChanged: () => void
}

/** The ad text with copy buttons for pasting into a platform, and an edit form. */
export function ItemDetailsCard({
  assetId,
  title,
  description,
  price,
  sold,
  onChanged,
}: ItemDetailsCardProps) {
  const [editing, setEditing] = useState(false)
  const [draftTitle, setDraftTitle] = useState(title)
  const [draftPrice, setDraftPrice] = useState(String(price))
  const [draftDescription, setDraftDescription] = useState(description)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const startEditing = () => {
    setDraftTitle(title)
    setDraftPrice(String(price))
    setDraftDescription(description)
    setError(null)
    setEditing(true)
  }

  const save = async () => {
    const priceValue = Number(draftPrice.replace(/[\s,R]/g, ""))
    if (!Number.isInteger(priceValue) || priceValue <= 0) {
      setError("Enter the price in whole rands, like 1500.")
      return
    }
    const nextTitle = draftTitle.trim()
    const nextDescription = draftDescription.trim()
    if (nextTitle === title && nextDescription === description && priceValue === price) {
      setEditing(false)
      return
    }
    setSaving(true)
    // Send the whole ad, not only the field that changed, so sibling ads do not
    // keep an older title or price.
    const message = await sendListingAction({
      action: "edit-item",
      assetId,
      title: nextTitle,
      description: nextDescription,
      price: priceValue,
    })
    setSaving(false)
    setError(message)
    if (!message) {
      setEditing(false)
      onChanged()
    }
  }

  if (editing) {
    return (
      <section className="border-border bg-card flex flex-col gap-3 rounded-xl border p-4">
        <h2 className="text-lg font-semibold">Edit the ad</h2>
        <label className="flex flex-col gap-1 text-base">
          Title
          <Input
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            maxLength={150}
            className="h-11 text-base"
          />
        </label>
        <label className="flex flex-col gap-1 text-base">
          Price (rands)
          <Input
            value={draftPrice}
            onChange={(e) => setDraftPrice(e.target.value)}
            inputMode="numeric"
            className="h-11 text-base"
          />
        </label>
        <label className="flex flex-col gap-1 text-base">
          Description
          <Textarea
            value={draftDescription}
            onChange={(e) => setDraftDescription(e.target.value)}
            rows={6}
            maxLength={5000}
            className="text-base"
          />
        </label>
        {error && (
          <p role="alert" className="text-base text-red-300">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <Button className="h-12 flex-1 text-base" disabled={saving} onClick={() => void save()}>
            Save changes
          </Button>
          <Button
            variant="outline"
            className="h-12 text-base"
            onClick={() => setEditing(false)}
            disabled={saving}
          >
            Cancel
          </Button>
        </div>
      </section>
    )
  }

  return (
    <section className="border-border bg-card flex flex-col gap-4 rounded-xl border p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Ad text</h2>
        {!sold && (
          <Button variant="outline" className="h-11 text-base" onClick={startEditing}>
            Edit
          </Button>
        )}
      </div>
      <Field label="Title" value={title} />
      <Field label="Price" value={String(price)} display={`R ${price.toLocaleString("en-ZA")}`} />
      <Field label="Description" value={description} multiline />
    </section>
  )
}

function Field({
  label,
  value,
  display,
  multiline,
}: {
  label: string
  value: string
  display?: string
  multiline?: boolean
}) {
  return (
    <div className="flex items-start gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-muted-foreground text-sm">{label}</p>
        <p className={multiline ? "text-base whitespace-pre-wrap" : "text-base font-medium"}>
          {display ?? (value || "—")}
        </p>
      </div>
      {value && <CopyButton text={value} label={label.toLowerCase()} />}
    </div>
  )
}
