"use client"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import type { Enquiry, EnquiryStatus } from "@/lib/marketplace/listing-store"
import { QUICK_REPLIES, whatsAppLink } from "@/lib/marketplace/reply-links"
import { useState } from "react"
import { sendListingAction } from "./use-listings"

export interface EnquiryView extends Enquiry {
  listingId: string
  platformName: string
}

interface EnquiriesCardProps {
  itemName: string
  price: number
  enquiries: EnquiryView[]
  /** Ads a new enquiry can be logged against (platform it came through). */
  listingOptions: { listingId: string; platformName: string }[]
  onChanged: () => void
}

const STATUS_LABELS: Record<EnquiryStatus, string> = {
  new: "Needs a reply",
  replied: "Replied",
  declined: "Declined",
  accepted: "Accepted",
}

/** Buyer messages and offers, logged by hand, with quick WhatsApp replies. */
export function EnquiriesCard({
  itemName,
  price,
  enquiries,
  listingOptions,
  onChanged,
}: EnquiriesCardProps) {
  const [adding, setAdding] = useState(false)
  const sorted = [...enquiries].sort(
    (a, b) =>
      Number(b.status === "new") - Number(a.status === "new") ||
      b.createdAt.localeCompare(a.createdAt)
  )

  return (
    <section className="border-border bg-card flex flex-col gap-3 rounded-xl border p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Buyers</h2>
        {!adding && listingOptions.length > 0 && (
          <Button className="h-11 text-base" onClick={() => setAdding(true)}>
            Add a message
          </Button>
        )}
      </div>

      {adding && (
        <AddEnquiryForm
          listingOptions={listingOptions}
          onDone={(saved) => {
            setAdding(false)
            if (saved) onChanged()
          }}
        />
      )}

      {sorted.length === 0 && !adding && (
        <p className="text-muted-foreground text-base">
          No buyer messages logged yet. When someone asks about this item, add it here so you can
          keep track.
        </p>
      )}

      <ul className="flex flex-col gap-3">
        {sorted.map((enquiry) => (
          <EnquiryItem
            key={enquiry.id}
            enquiry={enquiry}
            itemName={itemName}
            price={price}
            onChanged={onChanged}
          />
        ))}
      </ul>
    </section>
  )
}

function EnquiryItem({
  enquiry,
  itemName,
  price,
  onChanged,
}: {
  enquiry: EnquiryView
  itemName: string
  price: number
  onChanged: () => void
}) {
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const setStatus = async (status: EnquiryStatus) => {
    setSaving(true)
    const message = await sendListingAction({
      action: "update-enquiry",
      listingId: enquiry.listingId,
      enquiryId: enquiry.id,
      status,
    })
    setSaving(false)
    setError(message)
    if (!message) onChanged()
  }

  return (
    <li className="border-border flex flex-col gap-2 rounded-lg border p-3" data-testid="enquiry">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-base font-semibold">{enquiry.buyerName}</span>
        <span className="text-muted-foreground text-sm">via {enquiry.platformName}</span>
        <span
          className={`ml-auto rounded-full px-2 py-0.5 text-sm ${
            enquiry.status === "new" ? "bg-amber-500/25 text-amber-100" : "bg-muted"
          }`}
        >
          {STATUS_LABELS[enquiry.status]}
        </span>
      </div>
      {enquiry.offerAmount !== undefined && (
        <p className="text-base">
          Offer: <strong>R {enquiry.offerAmount.toLocaleString("en-ZA")}</strong>
        </p>
      )}
      {enquiry.message && <p className="text-base whitespace-pre-wrap">{enquiry.message}</p>}

      {enquiry.buyerPhone && enquiry.status === "new" && (
        <div className="flex flex-col gap-1">
          <p className="text-muted-foreground text-sm">Reply on WhatsApp</p>
          <div className="flex flex-wrap gap-2">
            {QUICK_REPLIES.map((reply) => {
              const href = whatsAppLink(
                enquiry.buyerPhone ?? "",
                reply.text({ buyerName: enquiry.buyerName, itemName, price })
              )
              if (!href) return null
              return (
                <a
                  key={reply.label}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center rounded-md border border-emerald-500/40 px-3 text-base hover:bg-emerald-500/10"
                >
                  {reply.label}
                </a>
              )
            })}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {enquiry.status !== "replied" && (
          <Button
            variant="outline"
            className="h-11 text-base"
            disabled={saving}
            onClick={() => void setStatus("replied")}
          >
            Replied
          </Button>
        )}
        {enquiry.status !== "declined" && (
          <Button
            variant="outline"
            className="h-11 text-base"
            disabled={saving}
            onClick={() => void setStatus("declined")}
          >
            Declined
          </Button>
        )}
        {enquiry.status !== "accepted" && enquiry.offerAmount !== undefined && (
          <Button
            variant="outline"
            className="h-11 text-base"
            disabled={saving}
            onClick={() => void setStatus("accepted")}
          >
            Accept offer
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-base text-red-300">
          {error}
        </p>
      )}
    </li>
  )
}

function AddEnquiryForm({
  listingOptions,
  onDone,
}: {
  listingOptions: { listingId: string; platformName: string }[]
  onDone: (saved: boolean) => void
}) {
  const [listingId, setListingId] = useState(listingOptions[0]?.listingId ?? "")
  const [buyerName, setBuyerName] = useState("")
  const [buyerPhone, setBuyerPhone] = useState("")
  const [message, setMessage] = useState("")
  const [offer, setOffer] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const save = async () => {
    const offerValue = offer.trim() ? Number(offer.replace(/[\s,R]/g, "")) : undefined
    if (offerValue !== undefined && (!Number.isInteger(offerValue) || offerValue <= 0)) {
      setError("Enter the offer in whole rands, like 1200.")
      return
    }
    setSaving(true)
    const result = await sendListingAction({
      action: "add-enquiry",
      listingId,
      buyerName: buyerName.trim(),
      ...(buyerPhone.trim() ? { buyerPhone: buyerPhone.trim() } : {}),
      message: message.trim(),
      ...(offerValue !== undefined ? { offerAmount: offerValue } : {}),
    })
    setSaving(false)
    setError(result)
    if (!result) onDone(true)
  }

  return (
    <form
      className="bg-muted/40 flex flex-col gap-3 rounded-lg p-3"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-base">Where did they message you?</legend>
        <div className="flex flex-wrap gap-2">
          {listingOptions.map((option) => (
            <label
              key={option.listingId}
              className={`flex h-11 cursor-pointer items-center rounded-md border px-3 text-base ${
                listingId === option.listingId ? "border-primary bg-primary/15" : "border-border"
              }`}
            >
              <input
                type="radio"
                name="enquiry-platform"
                className="sr-only"
                checked={listingId === option.listingId}
                onChange={() => setListingId(option.listingId)}
              />
              {option.platformName}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="flex flex-col gap-1 text-base">
        Buyer&apos;s name
        <Input
          value={buyerName}
          onChange={(e) => setBuyerName(e.target.value)}
          required
          maxLength={100}
          className="h-11 text-base"
        />
      </label>
      <label className="flex flex-col gap-1 text-base">
        Phone number (optional, for WhatsApp)
        <Input
          value={buyerPhone}
          onChange={(e) => setBuyerPhone(e.target.value)}
          type="tel"
          inputMode="tel"
          maxLength={30}
          className="h-11 text-base"
        />
      </label>
      <label className="flex flex-col gap-1 text-base">
        What did they say?
        <Textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          rows={3}
          maxLength={2000}
          className="text-base"
        />
      </label>
      <label className="flex flex-col gap-1 text-base">
        Their offer in rands (optional)
        <Input
          value={offer}
          onChange={(e) => setOffer(e.target.value)}
          inputMode="numeric"
          className="h-11 text-base"
        />
      </label>
      {error && (
        <p role="alert" className="text-base text-red-300">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button
          type="submit"
          className="h-12 flex-1 text-base"
          disabled={saving || !buyerName.trim()}
        >
          Save
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-12 text-base"
          onClick={() => onDone(false)}
          disabled={saving}
        >
          Cancel
        </Button>
      </div>
    </form>
  )
}
