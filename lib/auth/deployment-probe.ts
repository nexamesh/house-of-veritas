import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose"
import { logger } from "@/lib/logger"

const ISSUER = "https://token.actions.githubusercontent.com"
const AUDIENCE = "https://hov.neuralliquid.ai/deployment-probe"
const REPOSITORY_ID = "1162746202"
const WORKFLOW_REF =
  "nexamesh/house-of-veritas/.github/workflows/deploy-on-merge.yml@refs/heads/main"
const jwks = createRemoteJWKSet(new URL(`${ISSUER}/.well-known/jwks`))

export function hasDeploymentProbeClaims(payload: JWTPayload): boolean {
  return (
    String(payload.repository_id) === REPOSITORY_ID &&
    payload.repository === "nexamesh/house-of-veritas" &&
    payload.ref === "refs/heads/main" &&
    payload.sub === "repo:nexamesh/house-of-veritas:environment:production" &&
    payload.workflow_ref === WORKFLOW_REF &&
    (payload.event_name === "push" || payload.event_name === "workflow_dispatch")
  )
}

/** A GitHub environment-bound job may run this one read-only probe. */
export async function isAuthorizedDeploymentProbe(authorization: string | null): Promise<boolean> {
  const token = authorization?.match(/^Bearer ([A-Za-z0-9._-]+)$/)?.[1]
  if (!token) return false

  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: ISSUER,
      audience: AUDIENCE,
      algorithms: ["RS256"],
    })
    const allowed = hasDeploymentProbeClaims(payload)
    if (!allowed) logger.warn("Deployment probe rejected OIDC claims", { reason: "claims" })
    return allowed
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? error.code : null
    logger.warn("Deployment probe rejected OIDC token", {
      reason: code === "ERR_JWKS_NO_MATCHING_KEY" ? "jwks_key" : "verification",
    })
    return false
  }
}
