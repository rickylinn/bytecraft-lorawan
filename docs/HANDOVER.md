# Bytecraft LoRaWAN — Agent Handover

Last updated 2026-12-10 by Claude Code.

## Current state

- M1 (Docker foundation and gRPC proof): **Approved.** Merged into `main` by squash through PR #2 at the owner's choice, so author metadata stays on the GitHub noreply identity. The individual M1 commits (`123cc69`, `5c51b63`, `6e9afac`, `b04c565`, `0310d9e`, `04c9b7c` and this documentation commit) remain viewable on PR #2.
- M2 (auth, application shell and navigation): authorized by the owner and starts on `milestone/m2-auth-shell` from the updated `main`. Do not merge M2 or start M3 without explicit owner approval.
- Upstream: ChirpStack v4.20.2, source `fbdd5bf`, image digest pinned in `compose.yaml`.
- Git identity: this checkout sets a repo-local `user.name`/`user.email` to the owner's GitHub noreply address. Keep commits on that identity.

## M1 delivered

- `packages/chirpstack-client`: typed client generated from checksummed v4.20.2 protos (fingerprint enforced), one channel per upstream, the user's own JWT as per-call metadata (ADR 017, approved), 5 s read and 10 s write deadlines (ADR 030), cancellation, a single read retry and no write retry, sanitized errors, `InternalService` isolated in `src/internal/service.ts`, and the version-specific auth mapping isolated in `src/compat/v4_20_2.ts` (ADR 029).
- `apps/api`: validated config, `/health/live`, `/health/ready`, operator probe.
- `compose.yaml` (bundled) and `compose.standalone.yaml` on shared images; `infra/scripts/test-m1.sh` runtime suite.

## 401/403 contract (ADR 029)

Missing, forged and expired credentials and the Profile session check of a deactivated user return 401 `AUTH_REQUIRED`. A valid user without permission or with a foreign or missing resource gets 403 `ACCESS_DENIED`. Resource calls by a deactivated user also return 403, so the session layer must re-check Profile after a 403 and end the session if Profile returns 401.

## Test commands and actual results

Use Node 24.24.0 (`nvm install 24.24.0`); pnpm 11.29.0 rejects other versions.

| Command | macOS arm64 (local) | GitHub `ubuntu-24.04` x86_64 |
|---|---|---|
| format, lint, typecheck, build | Passed | Passed |
| `pnpm test` | 17 passed | 17 passed |
| `pnpm test:e2e` | 1 passed | 1 passed |
| `pnpm audit --audit-level high` | No known vulnerabilities | not run in CI |
| `sh infra/scripts/test-m1.sh` | 11 integration tests and Docker checks passed (linux/arm64 images) | 11 integration tests and Docker checks passed (linux/amd64 images), run 48511254013 |

## Repository audit (M1 close)

No credentials, keys, tokens, 64-hex secrets, private addresses or secret files in tracked content or history. Two pushed commits (`6e9afac`, `b04c565`) carried a personal author email; the owner chose a squash merge so it does not enter `main`. Upstream licence notices ship with the protos, the EU868 region file and the API image. Bytecraft's own licence awaits the owner (ADR 019).

## Known limitations

- Enabled OIDC/OAuth2 login untested (needs a test identity provider).
- Missing and foreign resources both surface as 403; the UI must not present this as "not found".
- Upstream JWTs last one day and cannot be revoked (no Logout RPC); Bytecraft sessions must bound lifetime and drop the token on logout.
- No physical gateway, RF, Basics Station or backup/restore evidence.

## Exact next steps

Continue M2 on `milestone/m2-auth-shell` following [MVP_PLAN](MVP_PLAN.md) M2 and [SECURITY](SECURITY.md); this file is updated on that branch as M2 progresses.
