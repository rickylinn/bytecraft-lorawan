# Bytecraft LoRaWAN — Agent Handover

Last updated 2026-12-10 by Claude Code.

## Current state

- M1 (Docker foundation and gRPC proof): **Approved.** Merged into `main` by squash through PR #2 at the owner's choice, so author metadata stays on the GitHub noreply identity. The individual M1 commits (`123cc69`, `5c51b63`, `6e9afac`, `b04c565`, `0310d9e`, `04c9b7c` and this documentation commit) remain viewable on PR #2.
- M2 (auth, application shell and navigation): **Approved** after the owner's manual review; squash-merged into `main` through PR #3. Evidence: [M2 verification](M2_VERIFICATION.md).
- M3 (administration): **Awaiting approval.** Implemented on `milestone/m3-administration` with a draft PR to `main`. Evidence: [M3 verification](M3_VERIFICATION.md). Do not merge M3 or start M4 without explicit owner approval.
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

## M3 delivered

- `packages/chirpstack-client`: facade methods for TenantService (Create/Update/Delete, memberships), UserService and the internal API key RPCs; application and device-profile option lists.
- `apps/api/src/routes/admin.ts`: 22 routes (see [API_SPEC](API_SPEC.md)). PATCH routes get, merge, update, get (ADR 038). AddUser is gated by a live Profile check and links are validated first (ADR 036). Duplicates are pre-checked because v4.20.2 reports them as INTERNAL (ADR 037). Self-lockout guards and scoped key revocation (ADR 039). Audit events are logged without tokens.
- `apps/web`: tenant create/edit/delete (typed-name confirmation), tenant users list and member permission editor, global users (create, edit, set password, delete), global and tenant API keys with a one-time token reveal. Shared primitives: dialogs, confirm dialog, pager, mutation error (unknown outcome after timeouts), unsaved-changes guard.
- `packages/shared` `newPassword` mirrors upstream's 8–128 byte rule (ADR 040), also used by the M2 account form.
- Tests: `apps/api/src/admin.test.ts`, `packages/shared/src/index.test.ts`, `packages/chirpstack-client/src/admin.integration.ts` and `tests/e2e-stack/admin.spec.ts`; the stack fixture now seeds a spare user in no tenant.
- Upstream defect (ADR 042): GetTenantUser returns every member's application links and every UpdateTenantUser replaces them; no RPC lets an admin read a member's own assignments. Bytecraft fails closed: membership updates need the complete list plus `replaceApplications: true` (else 428), and the editor requires typing `replace` in a confirmation that lists the resulting assignments.
- `infra/scripts/test-stack.sh` runs each bundled browser spec file against a freshly restarted API: all identities sign in from one lab address, and the in-memory login throttle (ADR 032) stays at its approved limit instead of being relaxed for tests.
- Gaps (ADR 041): no "tenants of a user" view, no search in user or API key lists, no key creation time or last use.

## 401/403 contract (ADR 029)

Missing, forged and expired credentials and the Profile session check of a deactivated user return 401 `AUTH_REQUIRED`. A valid user without permission or with a foreign or missing resource gets 403 `ACCESS_DENIED`. Resource calls by a deactivated user also return 403, so the session layer must re-check Profile after a 403 and end the session if Profile returns 401.

## Test commands and actual results

Use Node 24.24.0 (`nvm install 24.24.0`); pnpm 11.29.0 rejects other versions.

| Command | macOS arm64 (local, M2) | GitHub `ubuntu-24.04` x86_64 |
|---|---|---|
| format, lint, typecheck, build | Passed | Passed (run 48516787453) |
| `pnpm test` | 52 passed | Passed |
| `pnpm test:e2e` | 2 passed | 2 passed |
| `pnpm audit --audit-level high` | No known vulnerabilities | not run in CI |
| `sh infra/scripts/test-stack.sh` | 11 integration + 8 bundled + 7 standalone browser tests, restart and Docker checks passed (linux/arm64) | M2: 11 integration + 8 + 7 browser tests passed on linux/amd64, run 48516787453 |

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

Wait for the owner's review of M3 on the demo deployment and the draft PR. On approval: mark ADRs 036–041 and M3 approved, squash-merge with the owner's noreply identity, sync `main` and start M4 (gateways) only when the owner authorizes it.

## Local demo deployment

The owner reviews milestones on a bundled stack run as Compose project `bytecraft-demo` with git-ignored settings and credentials in `secrets/` (`demo.env`, `demo-credentials.txt`, `demo-seed.mjs`). Use `docker compose -p bytecraft-demo --env-file secrets/demo.env --profile gateway-udp …`. Browse to http://127.0.0.1:3000 (not `localhost`; the origin check is exact). Never commit anything from `secrets/`.
