# Deployment data probe

The `Deploy on Merge` workflow runs one read-only data probe after the web app
deploys. The job requests a short-lived GitHub Actions OIDC token for the
`https://hov.neuralliquid.ai/deployment-probe` audience. No human Auth.js cookie
or stored probe secret is required.

`GET /api/internal/deployment-probe` verifies GitHub's token signature and
expiry, issuer, audience, repository ID, production environment subject, main
ref, workflow path, and event. It checks that the project and management-user
stores respond. The user check requires configured PostgreSQL and performs one
read-only count query, without initializing schema or accepting static seed
users as a successful result. It returns only status and counts, never user
records or the token. The regular admin APIs
continue to require an Auth.js session.

The probe job uses the `production` environment. Its reviewer gate remains in
force; this workflow change does not approve it automatically. On a failed
probe, inspect the job's HTTP status and the app's structured
`Deployment data probe failed` log entry. A 401 means token trust failed; a 503
means a data check failed. Do not log the OIDC token or use a human session
cookie to work around either failure.
