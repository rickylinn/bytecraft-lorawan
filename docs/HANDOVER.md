# Bytecraft LoRaWAN — Agent Handover

Last updated 2026-12-10 by Claude Code (took over from Codex).

## Current state

- Milestone: **M1 — Docker foundation and gRPC proof of concept. Status: Awaiting owner approval.** Do not merge M1 or start M2 without explicit owner approval.
- Branch: `milestone/m1-grpc`, based on `main` at `cbed540` (PR #1 merge of M0).
- Commits on the branch: `123cc69` (M0 approval record), `5c51b63` (transport and deployment modes), `6e9afac` (denial mapping and runtime verification fixes), followed by the documentation checkpoint that contains this file. Run `git log --oneline main..HEAD` for the exact tip.
- Pull request: draft PR from `milestone/m1-grpc` to `main` (see `gh pr list`). M0 PR #1 is merged.
- Upstream: ChirpStack v4.20.2, source `fbdd5bf`, image digest pinned in `compose.yaml`.

## Completed

- M0 closure verified: `gh pr view 1` reports MERGED with merge commit `cbed540`; local `main` equals `origin/main`.
- Typed client `packages/chirpstack-client`: generated from checksummed v4.20.2 protos with a fingerprint check, one channel per upstream, per-user metadata per call, deadlines, cancellation, one bounded retry for reads only, sanitized error mapping, `InternalService` isolated in `src/internal/service.ts`.
- API `apps/api`: validated config (bundled plaintext only on the private network; standalone TLS with CA and hostname verification), `/health/live`, `/health/ready`, operator probe `dist/probe.js`.
- Compose: `compose.yaml` (bundled) and `compose.standalone.yaml` sharing `infra/bytecraft-services.yaml` images.
- Runtime suite `infra/scripts/test-m1.sh` with `authorization.integration.ts`: passes locally.
- This session: discovered that v4.20.2 returns UNAUTHENTICATED with an empty message for permission denials; added `fromServiceError` (ADR 029), fixed integration assertions, added forged-token probe, 64-bit precision and mapping unit tests, and a log secret scan.

## Test commands and actual results (macOS arm64, Node 24.24.0, pnpm 11.29.0, Docker 29.10.1)

Use the pinned Node version (`nvm install 24.24.0`; pnpm refuses other versions via `engines`).

| Command | Result |
|---|---|
| `pnpm install --frozen-lockfile` | Passed |
| `pnpm format:check` / `pnpm lint` / `pnpm typecheck` | Passed |
| `pnpm test` | 8 passed |
| `pnpm build` | Passed |
| `pnpm test:e2e` | 1 passed |
| `pnpm audit --audit-level high` | No known vulnerabilities |
| `docker compose -f compose.dev.yaml config --quiet` | Passed |
| `sh infra/scripts/test-m1.sh` | Passed (10 integration tests plus Docker smoke, recovery and log scan); no containers, volumes or networks left behind |

GitHub CI (`.github/workflows/foundation.yml`, runs on pull requests, Linux amd64) runs the same source suite and `test-m1.sh`. Check `gh pr checks` for the current result.

## Technical decisions

See [DECISIONS](DECISIONS.md): ADR 017 (per-user JWT, no admin fallback, federation deferred) is proposed for owner approval at this gate; ADR 026–029 are implemented. Error mapping and the version-dependent denial rule live in `packages/chirpstack-client/src/errors.ts`.

## Known limitations

- Enabled OIDC/OAuth2 login is not tested (needs a test identity provider); only disabled-provider Settings is verified.
- One timeout budget (5 s default) applies to all calls; the spec's separate 10 s mutation budget arrives with the first mutation feature.
- Because the validator runs before lookups, missing and foreign resources both surface as `ACCESS_DENIED`. M2+ must not present this as "not found".
- No physical gateway, RF, Basics Station, backup/restore or amd64 runtime outside CI.
- Upstream JWTs last one day and cannot be revoked (no Logout RPC); M2 session design must bound lifetime.

## Blockers

None for M1. M2 needs owner approval.

## Exact next steps

1. Owner reviews the draft M1 PR and approves or requests changes.
2. On approval: mark the PR ready, merge with `gh pr merge --merge --match-head-commit <sha>`, fast-forward local `main`, then branch `milestone/m2-auth-shell` from `main`.
3. M2 starts with the session design in [SECURITY](SECURITY.md) and the ADR 017 decision; re-run `sh infra/scripts/test-m1.sh` after any client change.
