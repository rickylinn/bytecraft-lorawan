# Bytecraft LoRaWAN — Agent Handover

Last updated 2026-12-10.

## Current milestone and approval

M0, Discovery and project foundation, is in progress. M1 requires owner approval after M0 acceptance.

## Git and synchronization

Active branch `milestone/m0-discovery`. The initial specification commit on `main` is `5a82c4d`; the remote branch matches it. The checkpoint that introduced the M0 workspace is `build: scaffold and verify the M0 workspace`. Remote is the verified public `rickylinn/bytecraft-lorawan`.

## Completed work and changed files

- Added root Node/pnpm, strict TypeScript, lint, format and test configuration and frozen lockfile.
- Added the React/Vite/Tailwind and Fastify foundation in `apps/`, a Vitest API check, and a Chromium same-origin test in `tests/e2e/`.
- Added the development build and isolated upstream Compose fixture. Neither has production deployment configuration.
- Verified the annotated ChirpStack tag, immutable source commit, local arm64 image and Docker Hub digest. Source inventory and a release-matched client smoke probe are in progress.

## Actual checks

- `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build` passed with Node 24.24.0/pnpm 11.29.0. Vitest has one API injection check. Its initial invocation included the Playwright test and failed; `vitest.config.ts` now limits collection to unit tests.
- `pnpm test:e2e` passed one Chromium test. `pnpm audit --audit-level high` reported no known vulnerabilities.
- `docker compose -f compose.dev.yaml config --quiet` passed. Isolated `up -d --build` passed using the frozen lockfile on Linux arm64 and returned the Bytecraft title and `/api` JSON via loopback.
- Isolated `docker compose -f compose.baseline.yaml up -d --wait` passed. `chirpstack --version` returned 4.20.2. The cached ChirpStack image was reused.

## Remaining work and exact next action

Complete the tagged UI/proto/auth/route inventory and the native gRPC smoke probe. Record the exact provenance and known compatibility gaps, then finish M0 verification and request review before M1.
