import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mongoMocks = vi.hoisted(() => ({
  getCollection: vi.fn(),
}))

vi.mock("@/lib/db/mongodb", () => ({
  getCollection: mongoMocks.getCollection,
  isMongoConfigured: () => true,
  withoutMongoId: <T extends { _id?: unknown }>(document: T) => {
    const { _id, ...rest } = document
    return rest
  },
}))

import {
  listRecipeMealInstances,
  listRecipeRatings,
  listRecipes,
} from "@/lib/repositories/recipe-repository"

function collectionOf(documents: Array<Record<string, unknown> & { _id?: string }>) {
  const sort = vi.fn()
  const toArray = vi.fn(async () => documents)
  const find = vi.fn(() => ({ sort, toArray }))
  return { find, sort }
}

describe("recipe repository Cosmos reads", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv("NODE_ENV", "production")
    vi.stubEnv("CI", "")
    vi.stubEnv("E2E_TEST", "")
    vi.stubEnv("MONGODB_URI", "mongodb://example")
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("orders recipes after the read and does not send ORDER BY", async () => {
    const collection = collectionOf([
      { _id: "a", id: "older", createdAt: "2026-01-01T00:00:00.000Z" },
      { _id: "b", id: "newer", createdAt: "2026-06-01T00:00:00.000Z" },
    ])
    mongoMocks.getCollection.mockResolvedValue(collection)

    const recipes = await listRecipes({ status: "published" })

    expect(collection.sort).not.toHaveBeenCalled()
    expect(collection.find).toHaveBeenCalledWith({ status: "published" })
    expect(recipes.map((recipe) => recipe.id)).toEqual(["newer", "older"])
    expect(recipes[0]).not.toHaveProperty("_id")
  })

  it("orders meals and ratings after the read", async () => {
    const meals = collectionOf([
      { _id: "m1", id: "earlier", recipeId: "recipe-1", servedAt: "2026-01-02T00:00:00.000Z" },
      { _id: "m2", id: "later", recipeId: "recipe-1", servedAt: "2026-03-02T00:00:00.000Z" },
    ])
    mongoMocks.getCollection.mockResolvedValueOnce(meals)

    const mealInstances = await listRecipeMealInstances("recipe-1")

    expect(meals.sort).not.toHaveBeenCalled()
    expect(mealInstances.map((meal) => meal.id)).toEqual(["later", "earlier"])

    const ratings = collectionOf([
      { _id: "r1", id: "first", recipeId: "recipe-1", submittedAt: "2026-01-03T00:00:00.000Z" },
      { _id: "r2", id: "second", recipeId: "recipe-1", submittedAt: "2026-04-03T00:00:00.000Z" },
    ])
    mongoMocks.getCollection.mockResolvedValueOnce(ratings)

    const storedRatings = await listRecipeRatings("recipe-1")

    expect(ratings.sort).not.toHaveBeenCalled()
    expect(storedRatings.map((rating) => rating.id)).toEqual(["second", "first"])
  })
})
