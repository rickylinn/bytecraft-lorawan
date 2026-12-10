# Bytecraft LoRaWAN — Agent Handover

Last updated 2026-12-10.

## Current milestone and approval

**M0, Discovery and project foundation, is awaiting owner approval.** The local acceptance checks ran against the pinned development toolchain and disposable ChirpStack stack. M1 is gated on approval of the baseline and inventory.

## Git and GitHub synchronization

- Active branch `milestone/m0-discovery`. The public remote is [rickylinn/bytecraft-lorawan](https://github.com/rickylinn/bytecraft-lorawan).
- `5a82c4d` initialized `main` with the reviewed specification archive. `ddb795a` introduced the M0 workspace. Both commits were independently verified on their remote refs.
- The tip checkpoint `docs: record verified ChirpStack baseline and M0 parity` contains this handover and the acceptance evidence. Use `git log -1 --oneline` for the tip and `gh pr view milestone/m0-discovery` for the review and synchronization state.

## Delivered and modified files

- Root Node/pnpm, frozen workspace lockfile, strict TypeScript, ESLint, Prettier, Vitest and Playwright configuration.
- `apps/web`, `apps/api` and `tests/e2e` for the minimal React/Vite/Tailwind page, Fastify foundation endpoint and same-origin smoke coverage.
- `Dockerfile.dev`, `compose.dev.yaml`, `compose.baseline.yaml` and `infra/chirpstack-baseline` for separate Bytecraft development and upstream verification.
- `.github/workflows/foundation.yml` for pull-request checks. The GitHub check status is available in the pull request.
- `docs/CHIRPSTACK_API.md`, `docs/CHIRPSTACK_PROTO.sha256`, and `docs/CHIRPSTACK_PARITY.md` contain exact provenance, 90 route entries, 153 UI-linked RPC mappings and two explicitly required API-only actions. Decisions, API/security plans and README reflect the new evidence.

## Test evidence

| Command or verification | Observed result |
|---|---|
| `pnpm install`; container `pnpm install --frozen-lockfile` | Passed on the exact Node.js 24.24.0/pnpm 11.29.0 toolchain. |
| `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` | Passed. Vitest passed one check after restricting unit collection to unit tests. |
| `pnpm exec playwright install chromium`, `pnpm test:e2e` | Passed. Chromium verified the built web heading and proxied API response. |
| `pnpm audit --audit-level high` | Completed with no known vulnerabilities reported. |
| `docker compose -f compose.dev.yaml config --quiet` and isolated `up -d --build` | Passed on Linux arm64. Loopback HTTP returned the expected HTML title and `/api` JSON. |
| Baseline Compose `config --quiet`, `up -d --wait` and `exec -T chirpstack /usr/bin/chirpstack --version` | Passed. ChirpStack reported 4.20.2; Chromium showed its login form. |
| `shasum -a 256 -c`, `protoc`, `cmp`, `diff -qr` and `tsc` as recorded in the baseline | 20 upstream files matched. The descriptor and 17 generated files reproduced byte-for-byte. Strict client compile succeeded. Only the upstream FUOTA unused-import warning was emitted. |
| Generated native gRPC probe | Public Settings succeeded. Protected anonymous requests and invalid login were rejected. The disposable administrator's own user JWT worked for Profile, GetVersion and Tenant.List. |
| Public commit review and `git diff --cached --check` | Reviewed file lists and tracked text for credentials/private material. Used GitHub noreply metadata. Historical checkpoint commits from the archive are reference material only. |

## Remaining work and exact next action

After explicit approval, begin M1 by integrating the generated client behind a typed transport with deadlines, TLS and per-user metadata. Prove both deployment modes and the positive and negative role matrix with two tenants before feature UI work. Linux amd64 baseline startup, federated login, streams, gateway hardware and on-air operations remain unverified. The fixture uses disposable state and no live gateway.
