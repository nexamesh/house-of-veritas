import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  extractComparablesFromScreenshots,
  isSluicePricingConfigured,
  suggestListingPrice,
} from "@/lib/integrations/sluice-pricing"

const KEBAB_CASE = /^[a-z0-9]+(-[a-z0-9]+)*$/
const SCREENSHOT = "data:image/png;base64,iVBORw0KGgo="

function reply(content: unknown) {
  return {
    ok: true,
    json: async () => ({
      choices: [
        { message: { content: typeof content === "string" ? content : JSON.stringify(content) } },
      ],
    }),
  }
}

interface SentBody {
  model: string
  messages: Array<{ role: string; content: Array<{ type: string; text?: string }> }>
  metadata: Record<string, string>
}

function sentBody(fetchMock: ReturnType<typeof vi.fn>) {
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
  return { url, body: JSON.parse(String(init.body)) as SentBody }
}

describe("Sluice listing pricing", () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.stubEnv("SLUICE_BASE_URL", "https://litellm.sluice.example/")
    vi.stubEnv("SLUICE_API_KEY", "sk-test")
    vi.stubEnv("SLUICE_GATEWAY_URL", "")
    vi.stubEnv("SLUICE_GUIDANCE_MODEL", "")
    fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it("is unconfigured without a key and makes no request", async () => {
    vi.stubEnv("SLUICE_API_KEY", "")
    expect(isSluicePricingConfigured()).toBe(false)
    expect(
      await suggestListingPrice({ item: { name: "Braai" }, comparables: [], pastSales: [] })
    ).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("sends screenshots as images with the required metadata and parses the ads", async () => {
    fetchMock.mockResolvedValue(reply({ ads: [{ title: "Weber", priceRands: 4500 }] }))

    const comps = await extractComparablesFromScreenshots([SCREENSHOT])

    expect(comps).toEqual([expect.objectContaining({ title: "Weber", priceCents: 450_000 })])
    const { url, body } = sentBody(fetchMock)
    expect(url).toBe("https://litellm.sluice.example/v1/chat/completions")
    expect(body.model).toBe("cheap-long-context")
    expect(body.messages[1].content).toContainEqual({
      type: "image_url",
      image_url: { url: SCREENSHOT },
    })
    expect(body.metadata).toMatchObject({
      app: "house-of-veritas",
      agent: "listing-comparables-vision",
    })
    for (const key of ["app", "agent", "workflow", "stage"]) {
      expect(body.metadata[key]).toMatch(KEBAB_CASE)
    }
  })

  it("puts comparables and past sales in the untrusted evidence block", async () => {
    fetchMock.mockResolvedValue(
      reply({
        quickSaleRands: 4000,
        fairRands: 4500,
        bestCaseRands: 5000,
        confidence: "high",
        reasoning: "Matches our own sale.",
      })
    )

    const suggestion = await suggestListingPrice({
      item: { name: "Weber Genesis", purchasePriceCents: 1_500_000 },
      comparables: [{ title: "Weber Genesis II", priceCents: 550_000, source: "manual" }],
      pastSales: [
        { name: "Weber Q", category: "outdoor", condition: "good", saleAmountCents: 300_000 },
      ],
    })

    expect(suggestion?.fairCents).toBe(450_000)
    const { body } = sentBody(fetchMock)
    const evidence = body.messages[1].content[0].text as string
    expect(evidence).toContain("<evidence>")
    expect(evidence).toContain('"price":"R5500"')
    expect(evidence).toContain('"soldFor":"R3000"')
    expect(evidence).toContain('"purchasePrice":"R15000"')
    expect(body.metadata).toMatchObject({ agent: "listing-pricing", stage: "with-comparables" })
  })

  it("forces low confidence when there is no evidence, whatever the model claims", async () => {
    fetchMock.mockResolvedValue(
      reply({
        quickSaleRands: 400,
        fairRands: 500,
        bestCaseRands: 600,
        confidence: "high",
        reasoning: "Sure about this.",
      })
    )

    const suggestion = await suggestListingPrice({
      item: { name: "Braai" },
      comparables: [],
      pastSales: [],
    })

    expect(suggestion?.confidence).toBe("low")
  })

  it("fails closed on a non-OK reply, a network error or unreadable output", async () => {
    const args = { item: { name: "Braai" }, comparables: [], pastSales: [] }

    fetchMock.mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) })
    expect(await suggestListingPrice(args)).toBeNull()

    fetchMock.mockRejectedValueOnce(new Error("timeout"))
    expect(await suggestListingPrice(args)).toBeNull()

    fetchMock.mockResolvedValueOnce(reply("Probably around R500"))
    expect(await suggestListingPrice(args)).toBeNull()

    fetchMock.mockResolvedValueOnce(reply({ ads: "none" }))
    expect(await extractComparablesFromScreenshots([SCREENSHOT])).toBeNull()
  })
})
