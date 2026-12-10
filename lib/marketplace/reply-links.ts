/**
 * Links that open the right place to reply to a buyer. No platform lets us send
 * messages for the seller, so these hand off to the platform's own app or site.
 */

/** Turn a South African number as people type it into wa.me format (digits, country code). */
export function toWhatsAppNumber(phone: string): string | null {
  // 00 is the international prefix people type instead of +.
  let raw = phone.trim()
  if (raw.startsWith("00")) raw = `+${raw.slice(2)}`
  const digits = raw.replace(/\D/g, "")
  if (/^0\d{9}$/.test(digits)) return `27${digits.slice(1)}`
  if (/^27\d{9}$/.test(digits)) return digits
  // +27 082… keeps the national trunk 0. wa.me wants 27 and the nine-digit mobile.
  if (/^270\d{9}$/.test(digits)) return `27${digits.slice(3)}`
  if (raw.startsWith("+") && /^\d{8,15}$/.test(digits)) return digits
  return null
}

/** Ad links are only safe to put in href when they are https. */
export function httpsListingUrl(url: string | undefined): string | null {
  if (!url) return null
  try {
    const parsed = new URL(url)
    return parsed.protocol === "https:" ? url : null
  } catch {
    return null
  }
}

export function whatsAppLink(phone: string, text: string): string | null {
  const number = toWhatsAppNumber(phone)
  if (!number) return null
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`
}

export interface QuickReply {
  label: string
  text: (ctx: { buyerName: string; itemName: string; price: number }) => string
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name

export const QUICK_REPLIES: readonly QuickReply[] = [
  {
    label: "Still available",
    text: ({ buyerName, itemName }) =>
      `Hi ${firstName(buyerName)}, yes, the ${itemName} is still available.`,
  },
  {
    label: "Best price",
    text: ({ buyerName, itemName, price }) =>
      `Hi ${firstName(buyerName)}, the lowest I can do on the ${itemName} is R${price.toLocaleString("en-ZA")}.`,
  },
  {
    label: "Arrange viewing",
    text: ({ buyerName, itemName }) =>
      `Hi ${firstName(buyerName)}, you're welcome to come and see the ${itemName}. When suits you?`,
  },
  {
    label: "Sold, sorry",
    text: ({ buyerName, itemName }) =>
      `Hi ${firstName(buyerName)}, sorry, the ${itemName} has been sold. Thanks for your interest.`,
  },
]

/** Where the seller reads and answers messages for a platform, when we know it. */
const PLATFORM_INBOX: Record<string, string> = {
  facebook: "https://www.facebook.com/marketplace/inbox",
}

/**
 * Best link for replying on a platform: its inbox when known, else the ad
 * itself (buyers' messages are reachable from the ad page), else nothing.
 */
export function platformReplyLink(platform: string, listingUrl?: string): string | null {
  return PLATFORM_INBOX[platform] ?? httpsListingUrl(listingUrl)
}
