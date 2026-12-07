import { describe, expect, it } from "vitest"
import {
  buildListingPack,
  formatListingPrice,
  LISTING_PACK_LIMITS,
  truncateAtWord,
  type ListingPackInput,
} from "@/lib/services/listing-pack"

const baseInput: ListingPackInput = {
  title: "Bosch angle grinder 230mm",
  description: "Works perfectly.\nNew brushes fitted.",
  priceCents: 65000,
  condition: "Good",
  location: { city: "Stellenbosch", province: "Western Cape" },
  photos: ["https://example.com/a.jpg", "/assets/b.jpg"],
}

describe("formatListingPrice", () => {
  it("gives whole rands for the price box and grouped rands for display", () => {
    expect(formatListingPrice(150000)).toEqual({ cents: 150000, field: "1500", display: "R1 500" })
    expect(formatListingPrice(1234567800)).toEqual({
      cents: 1234567800,
      field: "12345678",
      display: "R12 345 678",
    })
  })

  it("rounds cents to the nearest rand", () => {
    expect(formatListingPrice(64950).field).toBe("650")
    expect(formatListingPrice(64949).field).toBe("649")
  })
})

describe("truncateAtWord", () => {
  it("leaves short text alone", () => {
    expect(truncateAtWord("short", 10)).toEqual({ text: "short", truncated: false })
  })

  it("cuts at a word boundary and appends the suffix within the limit", () => {
    const result = truncateAtWord("one two three four five", 15, "…")
    expect(result).toEqual({ text: "one two three…", truncated: true })
    expect(Array.from(result.text).length).toBeLessThanOrEqual(15)
  })

  it("hard-cuts a single long word", () => {
    expect(truncateAtWord("abcdefghijklmnop", 5)).toEqual({ text: "abcde", truncated: true })
  })
})

describe("buildListingPack", () => {
  it("builds a pack per platform with price, photos and a paste block", () => {
    const { packs, rejectedPhotos } = buildListingPack(baseInput)

    expect(packs.map((p) => p.platform)).toEqual(["gumtree", "facebook"])
    expect(rejectedPhotos).toEqual([])

    const gumtree = packs[0]
    expect(gumtree.title).toBe("Bosch angle grinder 230mm")
    expect(gumtree.price.field).toBe("650")
    expect(gumtree.description).toBe(
      "Works perfectly.\nNew brushes fitted.\n\nCondition: Good\nCollection in Stellenbosch, Western Cape"
    )
    expect(gumtree.photos).toEqual(["https://example.com/a.jpg", "/assets/b.jpg"])
    expect(gumtree.truncated).toEqual({ title: false, description: false })
    expect(gumtree.pasteText).toContain("Post at: https://www.gumtree.co.za/post")
    expect(gumtree.pasteText).toContain("Price: 650")
    expect(gumtree.pasteText).toContain("1. https://example.com/a.jpg")
  })

  it("states negotiability only when it is given", () => {
    const negotiable = buildListingPack({ ...baseInput, negotiable: true }, ["gumtree"])
    const firm = buildListingPack({ ...baseInput, negotiable: false }, ["gumtree"])
    expect(negotiable.packs[0].description).toMatch(/Price negotiable\.$/)
    expect(firm.packs[0].description).toMatch(/Price firm\.$/)
    expect(buildListingPack(baseInput, ["gumtree"]).packs[0].description).not.toMatch(/Price/)
  })

  it("trims titles to each platform's limit", () => {
    const title = "Vintage ".repeat(20).trim() // 159 characters
    const { packs } = buildListingPack({ ...baseInput, title })

    for (const pack of packs) {
      const max = LISTING_PACK_LIMITS[pack.platform].titleMax
      expect(pack.title.length).toBeLessThanOrEqual(max)
      expect(pack.title.endsWith("Vintage")).toBe(true)
      expect(pack.truncated.title).toBe(true)
    }
  })

  it("shortens a long description but keeps the condition and location footer", () => {
    const description = "word ".repeat(2000) // 10 000 characters
    const { packs } = buildListingPack({ ...baseInput, description }, ["facebook"])
    const pack = packs[0]

    expect(pack.description.length).toBeLessThanOrEqual(LISTING_PACK_LIMITS.facebook.descriptionMax)
    expect(pack.description).toContain("…\n\nCondition: Good")
    expect(pack.description.endsWith("Collection in Stellenbosch, Western Cape")).toBe(true)
    expect(pack.truncated.description).toBe(true)
  })

  it("caps photos per platform and reports the ones left out", () => {
    const photos = Array.from({ length: 14 }, (_, i) => `https://example.com/${i}.jpg`)
    const { packs } = buildListingPack({ ...baseInput, photos })
    const [gumtree, facebook] = packs

    expect(gumtree.photos).toHaveLength(12)
    expect(gumtree.omittedPhotos).toEqual(photos.slice(12))
    expect(facebook.photos).toHaveLength(10)
    expect(facebook.omittedPhotos).toHaveLength(4)
  })

  it("drops unsafe or invalid photo links and duplicates", () => {
    const { packs, rejectedPhotos } = buildListingPack({
      ...baseInput,
      photos: [
        "https://example.com/a.jpg",
        "https://example.com/a.jpg",
        "javascript:alert(1)",
        "//evil.example/x.jpg",
        "not a url",
        "  ",
      ],
    })

    expect(packs[0].photos).toEqual(["https://example.com/a.jpg"])
    expect(rejectedPhotos).toEqual(["javascript:alert(1)", "//evil.example/x.jpg", "not a url"])
  })

  it("handles an item with no description or photos", () => {
    const { packs } = buildListingPack({ title: "Chair", description: "", priceCents: 10000 }, [
      "facebook",
    ])
    expect(packs[0].description).toBe("")
    expect(packs[0].photos).toEqual([])
    expect(packs[0].pasteText).toContain("Photos: none yet.")
  })

  it("builds each requested platform once", () => {
    const { packs } = buildListingPack(baseInput, ["facebook", "facebook"])
    expect(packs.map((p) => p.platform)).toEqual(["facebook"])
  })
})
