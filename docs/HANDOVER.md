# Bytecraft LoRaWAN — Agent Handover

## Current milestone and approval

M1, Docker foundation and gRPC proof of concept, is authorized and in progress. The owner approved the M0 baseline, workspace, inventory and reported verification. M2 requires separate approval.

## Git and GitHub synchronization

PR #1 was verified at `effc48d`, marked ready and merged on GitHub after the Foundation check passed. Local `main` was fast-forwarded to `origin/main` at `cbed540`. Active branch `milestone/m1-grpc` starts at that merge commit. The public remote is [rickylinn/bytecraft-lorawan](https://github.com/rickylinn/bytecraft-lorawan).

## Delivered and changed files

- The approved M0 evidence is in [PROGRESS](PROGRESS.md), [CHIRPSTACK_API](CHIRPSTACK_API.md) and [PR #1](https://github.com/rickylinn/bytecraft-lorawan/pull/1). Commit `123cc69` recorded the approval and M1 branch start.
- The implementation checkpoint integrates `packages/chirpstack-client`, the backend config, health and local proof in `apps/api`, both Compose files and their common images. Tests are in the client package, API and `infra/scripts/test-m1.sh`. See [M1 verification](M1_VERIFICATION.md).
- Bundled and standalone use the same Node API and NGINX web targets. The upstream version and generated hashes remain pinned to M0.

## Actual checks

- `gh pr view 1` and `git ls-remote` agreed on `effc48d` before merge.
- `gh pr checks 1` passed the Foundation check. GitHub reported no separately configured required checks.
- `gh pr ready 1` and `gh pr merge 1 --merge --match-head-commit` succeeded. Local `main` matched the verified GitHub merge.

- `pnpm install --frozen-lockfile`, `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (6), `pnpm build`, `pnpm test:e2e` (1) and `pnpm audit --audit-level high` passed on macOS arm64 with the pinned toolchain.
- Docker built both Bytecraft image targets on Linux arm64. The bundled API, web, ChirpStack, PostgreSQL, Redis, MQTT and optional Gateway Bridge started. The first integration attempt exposed an upstream `set-password --stdin` TTY dependency. The fixture now feeds the documented file argument using a protected temporary in-container file.

## Remaining work and exact next action

Complete `sh infra/scripts/test-m1.sh` against the two deployment modes and validate all role cases, TLS failures and readiness recovery. Record the final result and verify the GitHub-hosted suite before the owner review. Keep M2 gated.
