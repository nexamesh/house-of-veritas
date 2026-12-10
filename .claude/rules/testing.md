# Testing Rules

Rules for writing and maintaining tests in HouseOfVeritas.

## Framework

- Unit tests: Vitest with `happy-dom` environment
- E2E tests: Playwright with Chromium
- Test setup: `tests/setup.ts` imports `@testing-library/jest-dom/vitest`
- Path aliases: `@/` resolves to project root via `vitest.config.ts`

## Test Structure

- Unit tests go in `tests/lib/` mirroring the `lib/` structure
- API route tests go in `tests/api/` mirroring `app/api/`
- Component tests go in `tests/components/`
- E2E tests go in `tests/e2e/`

## Quality Standards

- Tests must be independent — no shared mutable state between tests
- Use specific assertions (`toBe`, `toEqual`), not just `toBeTruthy`
- Cover edge cases: empty inputs, error conditions, boundary values
- Mock external services (Baserow, DocuSeal, Twilio) — never call real APIs in tests
- Use `vi.useFakeTimers()` instead of busy-waits for time-dependent tests

## Fail Closed

A check, gate, validator or AI suggestion that cannot produce a real answer must say so. It must
never pass, and never return a default that looks like a real answer.

- Unparseable or unmatched model output returns `null` or an error, not a fallback value presented
  as AI output (`options[0]` returned as a suggestion is the known case in `lib/ai/azure-foundry.ts`)
- A safety check tests the property it names, not that some field is non-empty
- Tests for a gate include the case where its input or dependency is missing, and assert failure

## Coverage

- All security-critical code MUST have tests (auth, RBAC, rate limiting, middleware)
- New API routes must include at least basic unit tests
- Coverage thresholds should be enforced in CI (target: 60% statements)
- E2E (Playwright): critical flows (login, dashboards, protected routes) must have E2E coverage

## CI Integration

- Unit tests run in the `build` job of `deploy.yml` via `npm test`
- E2E tests should run after build, before deploy
- Failed tests must block deployment
