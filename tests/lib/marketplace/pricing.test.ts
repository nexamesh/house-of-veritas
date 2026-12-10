import { describe, expect, it } from "vitest"
import {
  comparableSearchLinks,
  omitPricesAboveHelperCeiling,
  parseExtractedComparables,
  parseModelJson,
  parsePriceSuggestion,
  screenshotListSchema,
} from "@/lib/marketplace/pricing"

describe("omitPricesAboveHelperCeiling", () => {
  it("drops an asking price and a comparable above R5,000,000", () => {
    const result = omitPricesAboveHelperCeiling({
      item: { askingPriceCents: 600_000_000, purchasePriceCents: 100 },
      comparables: [
        { title: "Huge", priceCents: 600_000_000 },
        { title: "Ok", priceCents: 1_000 },
      ],
    })
    expect(result.item.askingPriceCents).toBeUndefined()
    expect(result.item.purchasePriceCents).toBe(100)
    expect(result.comparables.map((c) => c.title)).toEqual(["Ok"])
  })
})

describe("comparableSearchLinks", () => {
  it("builds encoded search links for each platform", () => {
    const links = comparableSearchLinks("  Weber   Genesis & cover ")
    expect(links.map((l) => l.platform)).toEqual(["facebook", "gumtree", "bobshop", "junkmail"])
    expect(links[0].url).toBe(
      "https://www.facebook.com/marketplace/search/?query=Weber%20Genesis%20%26%20cover"
    )
    expect(links[1].url).toBe(
      "https://www.google.com/search?q=site%3Agumtree.co.za%20Weber%20Genesis%20%26%20cover"
    )
  })

  it("returns no links for an empty query", () => {
    expect(comparableSearchLinks("   ")).toEqual([])
  })
})

describe("parsePriceSuggestion", () => {
  const valid = {
    quickSaleRands: 4500,
    fairRands: 5200.4,
    bestCaseRands: 6000,
    confidence: "medium",
    reasoning: "Two sold ads near R5 000.",
  }

  it("converts whole rands to cents", () => {
    expect(parsePriceSuggestion(valid)).toEqual({
      quickSaleCents: 450_000,
      fairCents: 520_000,
      bestCaseCents: 600_000,
      confidence: "medium",
      reasoning: "Two sold ads near R5 000.",
    })
  })

  it.each([
    ["missing fields", { fairRands: 5 }],
    ["out of order", { ...valid, quickSaleRands: 7000 }],
    ["unknown confidence", { ...valid, confidence: "certain" }],
    ["below R1", { ...valid, quickSaleRands: 0.2 }],
    ["empty reasoning", { ...valid, reasoning: " " }],
    ["not an object", "R5000"],
    ["null", null],
  ])("fails closed on %s", (_, value) => {
    expect(parsePriceSuggestion(value)).toBeNull()
  })
})

describe("parseExtractedComparables", () => {
  it("keeps priced ads and drops unreadable ones", () => {
    expect(
      parseExtractedComparables({
        ads: [
          { title: "Weber braai", priceRands: 4999.6, platform: "Gumtree", sold: true },
          { title: "No price", priceRands: 0 },
          { title: "", priceRands: 100 },
          { title: "Cover only", priceRands: 350, condition: null },
        ],
      })
    ).toEqual([
      {
        title: "Weber braai",
        priceCents: 500_000,
        platform: "Gumtree",
        condition: undefined,
        location: undefined,
        status: "sold",
        source: "screenshot",
      },
      {
        title: "Cover only",
        priceCents: 35_000,
        platform: undefined,
        condition: undefined,
        location: undefined,
        status: "asking",
        source: "screenshot",
      },
    ])
  })

  it("returns null when the model did not return an ads list", () => {
    expect(parseExtractedComparables({ items: [] })).toBeNull()
    expect(parseExtractedComparables(null)).toBeNull()
  })
})

describe("parseModelJson", () => {
  it("unwraps a fenced JSON block and returns null for prose", () => {
    expect(parseModelJson('```json\n{"a":1}\n```')).toEqual({ a: 1 })
    expect(parseModelJson("I think about R500")).toBeNull()
  })
})

describe("screenshotListSchema", () => {
  it("accepts image data URLs and rejects other content", () => {
    expect(screenshotListSchema.safeParse(["data:image/png;base64,iVBORw0KGgo="]).success).toBe(
      true
    )
    expect(screenshotListSchema.safeParse(["https://example.com/a.png"]).success).toBe(false)
    expect(screenshotListSchema.safeParse(["data:text/html;base64,PGI+"]).success).toBe(false)
    expect(screenshotListSchema.safeParse([]).success).toBe(false)
  })
})
