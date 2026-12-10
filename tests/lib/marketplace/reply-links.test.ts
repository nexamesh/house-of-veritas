import { describe, expect, it } from "vitest"
import {
  QUICK_REPLIES,
  platformReplyLink,
  toWhatsAppNumber,
  whatsAppLink,
} from "@/lib/marketplace/reply-links"

describe("toWhatsAppNumber", () => {
  it("normalises South African numbers", () => {
    expect(toWhatsAppNumber("082 555 1234")).toBe("27825551234")
    expect(toWhatsAppNumber("+27 82 555 1234")).toBe("27825551234")
    expect(toWhatsAppNumber("+27 082 555 1234")).toBe("27825551234")
    expect(toWhatsAppNumber("0027 082 555 1234")).toBe("27825551234")
  })

  it("accepts other international numbers only with a leading +", () => {
    expect(toWhatsAppNumber("+44 7700 900123")).toBe("447700900123")
    expect(toWhatsAppNumber("7700900123")).toBeNull()
    expect(toWhatsAppNumber("")).toBeNull()
  })
})

describe("whatsAppLink", () => {
  it("builds a wa.me link with the message encoded", () => {
    expect(whatsAppLink("0825551234", "Hi & bye")).toBe(
      "https://wa.me/27825551234?text=Hi%20%26%20bye"
    )
  })

  it("returns null for an unusable number", () => {
    expect(whatsAppLink("123", "Hi")).toBeNull()
  })
})

describe("QUICK_REPLIES", () => {
  it("greets the buyer by first name and names the item", () => {
    const text = QUICK_REPLIES[0].text({ buyerName: "Sipho Dlamini", itemName: "braai", price: 1 })
    expect(text).toBe("Hi Sipho, yes, the braai is still available.")
  })
})

describe("platformReplyLink", () => {
  it("prefers the platform inbox, then the ad", () => {
    expect(platformReplyLink("facebook", "https://fb/ad")).toBe(
      "https://www.facebook.com/marketplace/inbox"
    )
    expect(platformReplyLink("gumtree", "https://gumtree/ad")).toBe("https://gumtree/ad")
    expect(platformReplyLink("gumtree", "javascript:alert(1)")).toBeNull()
    expect(platformReplyLink("junkmail")).toBeNull()
  })
})
