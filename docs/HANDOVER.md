# Bytecraft LoRaWAN — Agent Handover

Last updated 2026-12-10 by Claude Code.

## Current state

- M1 (Docker foundation and gRPC proof): **Approved.** Merged into `main` by squash through PR #2 at the owner's choice, so author metadata stays on the GitHub noreply identity. The individual M1 commits (`123cc69`, `5c51b63`, `6e9afac`, `b04c565`, `0310d9e`, `04c9b7c` and this documentation commit) remain viewable on PR #2.
- M2 (auth, application shell and navigation): **Awaiting approval** on `milestone/m2-auth-shell` (draft PR to `main`). Do not merge M2 or start M3 without explicit owner approval. Evidence: [M2 verification](M2_VERIFICATION.md).
- Upstream: ChirpStack v4.20.2, source `fbdd5bf`, image digest pinned in `compose.yaml`.
- Git identity: this checkout sets a repo-local `user.name`/`user.email` to the owner's GitHub noreply address. Keep commits on that identity.

## M1 delivered

- `packages/chirpstack-client`: typed client generated from checksummed v4.20.2 protos (fingerprint enforced), one channel per upstream, the user's own JWT as per-call metadata (ADR 017, approved), 5 s read and 10 s write deadlines (ADR 030), cancellation, a single read retry and no write retry, sanitized errors, `InternalService` isolated in `src/internal/service.ts`, and the version-specific auth mapping isolated in `src/compat/v4_20_2.ts` (ADR 029).
- `apps/api`: validated config, `/health/live`, `/health/ready`, operator probe.
- `compose.yaml` (bundled) and `compose.standalone.yaml` on shared images; `infra/scripts/test-stack.sh` runtime suite.

## M2 delivered

- `packages/shared`: Zod contract shared by API and web; `docs/openapi.json` is generated from it (`pnpm --filter @bytecraft/api openapi`) and a unit test fails on drift.
- `apps/api`: in-memory sessions (`src/session/`), cookie/origin/CSRF policy, login throttles, `/api/v1/auth/*` and `/api/v1/tenants[/:id]`. ADRs 011, 031–035.
- `apps/web`: router (`src/app/router.tsx`), shell (`src/features/shell`), sign-in, Tenants, tenant overview, Account; navigation gated by role and delivered milestone in `src/lib/access.ts` (add a milestone to `DELIVERED` when its pages land).
- `tests/e2e-stack` + `playwright.stack.config.ts`: real-upstream browser suite run by `infra/scripts/test-stack.sh` (renamed from `test-m1.sh`), which also checks restart invalidation and scans logs for every fixture password.
- Dependencies respect the workspace `minimumReleaseAge`; never add `minimumReleaseAgeExclude` entries without owner approval — pin the previous release instead.

## 401/403 contract (ADR 029)

Missing, forged and expired credentials and the Profile session check of a deactivated user return 401 `AUTH_REQUIRED`. A valid user without permission or with a foreign or missing resource gets 403 `ACCESS_DENIED`. Resource calls by a deactivated user also return 403, so the session layer must re-check Profile after a 403 and end the session if Profile returns 401.

## Test commands and actual results

Use Node 24.24.0 (`nvm install 24.24.0`); pnpm 11.29.0 rejects other versions.

| Command | macOS arm64 (local, M2) | GitHub `ubuntu-24.04` x86_64 |
|---|---|---|
| format, lint, typecheck, build | Passed | see the M2 PR run |
| `pnpm test` | 52 passed | see the M2 PR run |
| `pnpm test:e2e` | 2 passed | see the M2 PR run |
| `pnpm audit --audit-level high` | No known vulnerabilities | not run in CI |
| `sh infra/scripts/test-stack.sh` | 11 integration + 8 bundled + 7 standalone browser tests, restart and Docker checks passed (linux/arm64) | M1: run 48511254013 passed; M2: see the PR run |

## Repository audit (M1 close)

No credentials, keys, tokens, 64-hex secrets, private addresses or secret files in tracked content or history. Two pushed commits (`6e9afac`, `b04c565`) carried a personal author email; the owner chose a squash merge so it does not enter `main`. Upstream licence notices ship with the protos, the EU868 region file and the API image. Bytecraft's own licence awaits the owner (ADR 019).

## Known limitations

- Enabled OIDC/OAuth2 login unsupported and untested (needs a test identity provider).
- Sessions live in one API process; a restart signs everyone out and the API must not be scaled out.
- Global search and operator map/branding settings are not implemented yet.
- Missing and foreign resources both surface as 403; the UI must not present this as "not found".
- Upstream JWTs last one day and cannot be revoked (no Logout RPC); Bytecraft sessions must bound lifetime and drop the token on logout.
- No physical gateway, RF, Basics Station or backup/restore evidence.

## Exact next steps

M2 awaits owner review. On approval: squash-merge the M2 PR, sync `main`, create `milestone/m3-administration` and start M3 (tenants, users, API keys) per [MVP_PLAN](MVP_PLAN.md). Do nothing beyond review fixes before that approval.
