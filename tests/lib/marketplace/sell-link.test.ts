import { describe, expect, it } from "vitest"
import { SELL_ASSET_PARAM, marketplaceSellHref } from "@/lib/marketplace/sell-link"

describe("marketplaceSellHref", () => {
  it("links to the marketplace with the asset param", () => {
    expect(SELL_ASSET_PARAM).toBe("asset")
    expect(marketplaceSellHref("asset-1")).toBe("/dashboard/hans/marketplace?asset=asset-1")
  })

  it("encodes ids containing reserved characters and round-trips them", () => {
    const id = "a b&c=d/é#1"
    const href = marketplaceSellHref(id)
    expect(href).toBe("/dashboard/hans/marketplace?asset=a%20b%26c%3Dd%2F%C3%A9%231")
    expect(new URL(href, "http://x").searchParams.get(SELL_ASSET_PARAM)).toBe(id)
  })
})
