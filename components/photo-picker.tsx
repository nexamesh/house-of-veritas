"use client"

import { useEffect, useRef, useState } from "react"
import Image from "next/image"
import { ImageIcon, Loader2, Star, Upload, X } from "lucide-react"
import { apiFetch } from "@/lib/api-client"
import {
  makeCover,
  MAX_ITEM_PHOTOS,
  MAX_PHOTO_BYTES,
  PHOTO_MIME_TYPES,
  PHOTO_UPLOAD_CATEGORY,
} from "@/lib/assets/photos"

interface PhotoPickerProps {
  /** Ordered photo URLs; the first is the cover. */
  value: string[]
  onChange: (photos: string[]) => void
  max?: number
  /** Links uploads to an existing asset in file metadata. */
  assetId?: string
  disabled?: boolean
  label?: string
  /** Called with true when a batch starts uploading and false when it ends, so forms can hold submit. */
  onUploadingChange?: (uploading: boolean) => void
}

interface UploadResponse {
  success?: boolean
  file?: { url?: string }
  error?: string
}

function rejectReason(file: File): string | null {
  if (!(PHOTO_MIME_TYPES as readonly string[]).includes(file.type)) {
    return `${file.name}: only JPEG, PNG, WebP or GIF images`
  }
  if (file.size > MAX_PHOTO_BYTES) {
    return `${file.name}: larger than ${MAX_PHOTO_BYTES / 1024 / 1024}MB`
  }
  return null
}

/**
 * Controlled multi-photo picker: upload several images at once, pick the cover,
 * remove. Uploads go to /api/files and the returned URLs are what the parent
 * stores, so the same list works for assets and listings.
 */
export function PhotoPicker({
  value,
  onChange,
  max = MAX_ITEM_PHOTOS,
  assetId,
  disabled = false,
  label = "Photos",
  onUploadingChange,
}: PhotoPickerProps) {
  const [uploading, setUploading] = useState(0)
  const [errors, setErrors] = useState<string[]>([])
  const inputRef = useRef<HTMLInputElement>(null)
  // Bumped when the picker unmounts (dialog closed) or moves to another asset, so a
  // batch still uploading from an earlier session can't write into the new one.
  const sessionRef = useRef(0)
  useEffect(() => {
    const session = sessionRef
    return () => {
      session.current += 1
      // The old batch stops counting down once its session ends; clear its count so
      // the picker accepts uploads again for the next asset.
      setUploading(0)
    }
  }, [assetId])
  const remaining = Math.max(0, max - value.length)

  async function handleFiles(fileList: FileList | null) {
    const files = Array.from(fileList ?? [])
    if (inputRef.current) inputRef.current.value = ""
    if (files.length === 0) return

    const problems: string[] = []
    const accepted = files.filter((file) => {
      const reason = rejectReason(file)
      if (reason) problems.push(reason)
      return !reason
    })
    if (accepted.length > remaining) {
      problems.push(`Only ${remaining} more photo${remaining === 1 ? "" : "s"} allowed`)
      accepted.splice(remaining)
    }

    setErrors(problems)
    if (accepted.length === 0) return

    const session = sessionRef.current
    setUploading(accepted.length)
    onUploadingChange?.(true)
    const uploaded: string[] = []
    for (const file of accepted) {
      const form = new FormData()
      form.append("file", file)
      form.append("category", PHOTO_UPLOAD_CATEGORY)
      if (assetId) form.append("assetId", assetId)
      try {
        const data = await apiFetch<UploadResponse>("/api/files", {
          method: "POST",
          body: form,
          label: "UploadPhoto",
        })
        if (data?.success && data.file?.url) uploaded.push(data.file.url)
        else problems.push(`${file.name}: upload failed`)
      } catch {
        problems.push(`${file.name}: upload failed`)
      }
      if (session !== sessionRef.current) return
      setUploading((n) => n - 1)
    }

    if (session !== sessionRef.current) return
    setErrors([...problems])
    if (uploaded.length) onChange([...value, ...uploaded])
    onUploadingChange?.(false)
  }

  const busy = disabled || uploading > 0

  return (
    <div className="space-y-2" data-testid="photo-picker">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-xs text-white/40">
          {value.length}/{max}
        </span>
      </div>

      {value.length > 0 && (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {value.map((src, index) => (
            <li
              key={`${src}-${index}`}
              className="relative aspect-square overflow-hidden rounded-lg border border-white/10"
              data-testid="photo-picker-item"
            >
              <Image
                src={src}
                alt={`${label} ${index + 1}`}
                fill
                className="object-cover"
                unoptimized
              />
              {index === 0 ? (
                <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-white">
                  Cover
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onChange(makeCover(value, index))}
                  disabled={busy}
                  className="absolute bottom-1 left-1 rounded-full bg-black/70 p-1 text-white"
                  aria-label={`Make photo ${index + 1} the cover`}
                >
                  <Star className="h-3 w-3" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onChange(value.filter((_, i) => i !== index))}
                disabled={busy}
                className="absolute top-1 right-1 rounded-full bg-black/70 p-1 text-white"
                aria-label={`Remove photo ${index + 1}`}
              >
                <X className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {remaining > 0 && (
        <label
          className={`flex cursor-pointer flex-col items-center rounded-lg border-2 border-dashed p-4 text-center transition-colors ${
            busy ? "border-white/20 opacity-70" : "border-white/10 hover:border-white/30"
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept={PHOTO_MIME_TYPES.join(",")}
            multiple
            disabled={busy}
            onChange={(e) => void handleFiles(e.target.files)}
            className="sr-only"
            data-testid="photo-picker-input"
          />
          {uploading > 0 ? (
            <>
              <Loader2 className="mb-1 h-6 w-6 animate-spin text-white/60" />
              <span className="text-sm text-white/60">
                Uploading {uploading} photo{uploading === 1 ? "" : "s"}…
              </span>
            </>
          ) : (
            <>
              <span className="mb-1 flex gap-1 text-white/40">
                <Upload className="h-5 w-5" />
                <ImageIcon className="h-5 w-5" />
              </span>
              <span className="text-sm text-white/60">Add photos</span>
              <span className="text-xs text-white/40">
                Up to {remaining} more, 10MB each. The first photo is the cover.
              </span>
            </>
          )}
        </label>
      )}

      {errors.length > 0 && (
        <ul role="alert" className="space-y-0.5 text-xs text-red-400">
          {errors.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}
    </div>
  )
}
