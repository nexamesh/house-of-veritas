import "@testing-library/jest-dom/vitest"

// Auth.js requires a secret to initialise; provide a deterministic dummy in
// tests so the proxy/auth wrapper doesn't emit MissingSecret noise. No auth
// cookie is present in tests, so sessions still resolve to null.
process.env.AUTH_SECRET ??= "test-secret-not-used-in-production"

// Unit tests exercise the production-like empty-state behavior. Explicitly
// disable opt-in demo fixtures so a developer's shell environment cannot
// change assertions while modules are imported.
process.env.ALLOW_DEMO_DATA = "false"
process.env.ALLOW_DEMO_USERS = "false"

// Marketplace unit tests must not follow a developer shell into a live database.
// The opt-in Postgres round-trips read the saved values back.
for (const name of [
  "ESTATE_BACKEND",
  "DATABASE_URL",
  "POSTGRES_URL",
  "AZURE_POSTGRES_AUTH_MODE",
] as const) {
  const value = process.env[name]
  if (value) process.env[`HOV_SAVED_${name}`] = value
  delete process.env[name]
}
