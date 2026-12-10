# M2 auth, shell and navigation verification

Status: **Approved** by the owner on 2026-12-10 after a manual review of the running bundled deployment.

Scope: [MVP_PLAN](MVP_PLAN.md) M2 against ChirpStack v4.20.2 (`fbdd5bf`, digest-pinned in `compose.yaml`). Every runtime result below comes from a disposable stack started by `sh infra/scripts/test-stack.sh`; fixture identities are random per run and deleted with the lab directory.

## Acceptance mapping

| Criterion | Evidence |
|---|---|
| T03 correct and incorrect login | Stack suite: valid sign-in per role lands on the right page; wrong password shows only "The email or password is incorrect.", clears the field and sets no cookie. API unit tests cover malformed bodies, upstream outage (503) and both throttles (429 + `Retry-After`). |
| T03 cookie flags | Stack: one cookie, `HttpOnly`, `SameSite=Lax`, `Path=/`, invisible to `document.cookie`. Unit: `__Host-` + `Secure` on an HTTPS origin, plain name on loopback HTTP; config rejects non-HTTPS public origins outside loopback (ADR 031). |
| T03 CSRF | Stack: a signed-in write without the token is 403 `CSRF_REJECTED`; a foreign `Origin` is 403 on login and logout; the session survives both. Unit: foreign Origin, missing Origin, cross-site `Sec-Fetch-Site`, `text/plain` bodies (415), unknown body fields (400), missing CSRF token on logout and password change. |
| T03 idle and absolute expiry | Unit tests with an injected clock: idle expiry, absolute cap despite activity, cookie `Max-Age`, 401 + cleared cookie afterwards; login rotates the session ID; a full session map refuses new logins. Config bounds keep both below the 24 h upstream JWT. |
| T03 logout and replay | Stack: after sign-out the browser holds no cookie and a copy of the old cookie replayed from a fresh context gets 401; protected URLs redirect to `/login?next=…`. |
| T03 restart behaviour | Stack: a session valid before `docker compose restart api` is 401 afterwards (sessions are memory-only, ADR 011). |
| T03 no raw credential exposure | Stack: every `/api/` response body and header seen by the browser is scanned for JWTs and every known fixture password; local and session storage hold nothing but the theme preference. Service logs of both modes are scanned for all fixture passwords (including rotated ones), JWTs and bearer headers. Unit: logger redacts headers; errors never include upstream messages. |
| T04 tenant isolation by URL and API | Stack: a regular user of tenant A opening tenant B's URL sees Access denied and no B data; the direct API call is 403 `ACCESS_DENIED`; the tenant list (upstream-filtered) contains only A; the session stays valid. |
| T04 roles | Stack: tenant admin, regular user, global admin (both tenants, upstream search). M1's integration suite (re-run in the same script) still covers every role and scoped link at RPC level. |
| Identity cache isolation | Web: sign-in, sign-out and any 401 clear the whole query cache. Stack: the global admin signs out and a regular user signs in in the same browser; only tenant A is listed and the switcher offers no tenant B. |
| Unauthorized direct API access | Source smoke and unit: every protected route is 401 without a session; 401 from upstream ends the session; 403 re-checks Profile and ends a deactivated user's session (ADR 034). |
| Password workflow | Stack: wrong current password is rejected; the change takes effect upstream (old password fails, new one signs in) for a dedicated fixture user. |
| Responsive shell, themes, accessibility | Stack at 390 px: sidebar hidden, drawer opens, Escape closes it and focus returns to the trigger. Dark theme persists across reload without a flash (pre-paint script). Skip link, labelled landmarks, breadcrumbs, text alongside icons for capabilities, reduced motion. Screenshots were reviewed locally and not committed. |
| Contract | `docs/openapi.json` generated from the shared Zod schemas; a unit test fails when it or the route list drifts (ADR 033). |

## Commands and results (2026-12-10)

| Command | macOS arm64 (local) | GitHub `ubuntu-24.04` x86_64 |
|---|---|---|
| `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build` | Passed | Passed |
| `pnpm test` | 52 passed (5 files) | Passed |
| `pnpm test:e2e` | 2 passed (source smoke without upstream) | 2 passed |
| `pnpm audit --audit-level high` | No known vulnerabilities | not run in CI |
| `sh infra/scripts/test-stack.sh` | 11 integration tests, 8 browser tests (bundled), 7 browser tests (standalone over TLS), restart invalidation, Docker and log checks passed (linux/arm64 images) | Same suite passed on linux/amd64 images: 8 + 7 browser tests, run 48516787453 on `0cac25f` |

A `curl: (22) … 502` line in the script output is expected: NGINX answers 502 while the API restarts, and the readiness retry then succeeds.

## Not covered in M2

- Federated OIDC/OAuth2 sign-in (ADR 017; the login page explains it is unsupported when upstream enables it).
- Global search and operator map/branding settings (later milestones per the parity inventory).
- Multi-replica API deployments (sessions are per process, ADR 011).
- Pages beyond Tenants, Overview and Account: navigation hides undelivered features rather than showing placeholders.
