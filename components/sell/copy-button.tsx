"use client"

import { Button } from "@/components/ui/button"
import { Check, Copy } from "lucide-react"
import { useState } from "react"

/** Copies text for pasting into a platform's form; confirms with a tick. */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false)
  const [failed, setFailed] = useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setFailed(false)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setFailed(true)
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      className="h-11 min-w-28 text-base"
      onClick={() => void copy()}
      aria-label={`Copy ${label}`}
    >
      {copied ? <Check /> : <Copy />}
      {copied ? "Copied" : failed ? "Copy failed" : "Copy"}
    </Button>
  )
}
