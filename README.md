# Bytecraft LoRaWAN

Self-hosted LoRaWAN management software powered by ChirpStack v4.

**Specification release:** 1.0 · 2026-12-10 · Owner-approved project direction. See `docs/PROGRESS.md` for current milestone status.

Bytecraft provides an independently designed web dashboard and a backend-for-frontend (BFF), while ChirpStack remains the network server and source of truth. Phase 1 targets complete functional coverage of the web UI of a pinned ChirpStack v4 release. Both bundled and existing-server deployment are required.

## Start here (for humans and AI agents)

1. Read `AGENTS.md` first.
2. Read `docs/PROJECT_SPEC.md`, then `docs/ARCHITECTURE.md`.
3. Use `docs/MVP_PLAN.md` to implement **M0 only** initially. Run its checks, update `docs/PROGRESS.md`, report evidence and stop for owner approval.
4. Use the relevant API, UI, security, Docker and test documents at each milestone.
5. Record decisions and unresolved questions in `docs/DECISIONS.md`; maintain the parity matrix in `docs/CHIRPSTACK_API.md`.

Development starts with the M0 foundation. The public GitHub repository tracks specifications, decisions, code and milestone evidence.

## M0 development foundation

Use Node.js 24.24.0 (`.node-version`) and pnpm 11.29.0. Run:

```sh
pnpm install --frozen-lockfile
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

For the local development image, run `docker compose -f compose.dev.yaml up -d --build` and open `http://127.0.0.1:3000`. The smoke endpoint at `/api` identifies the Bytecraft API through the web origin. Readiness and upstream connectivity are M1 deliverables.

## Deployment

Release candidate 0.1.0-rc.1 supports ChirpStack v4.20.2 in two modes: a bundled ChirpStack stack, or an existing ChirpStack server reached over TLS gRPC. The [operator guide](docs/OPERATOR_GUIDE.md) covers building the versioned images, installation, remote access, backup, restore, upgrade and rollback. The [release readiness report](docs/RELEASE_READINESS.md) records the evidence, the supported platforms and the known limits.

## Documents

| Path | Subject |
|---|---|
| AGENTS.md | Agent execution contract |
| docs/PROJECT_SPEC.md | Product scope and functional requirements |
| docs/ARCHITECTURE.md | Architecture, stack and package boundaries |
| docs/CHIRPSTACK_API.md | Pinned upstream baseline and RPC integration |
| docs/CHIRPSTACK_PARITY.md | Tagged UI routes, action-level RPCs and permission checks |
| docs/API_SPEC.md | Bytecraft HTTP and streaming contract |
| docs/UI_SPEC.md | UI design, navigation and workflows |
| docs/SECURITY.md | Identity, permissions and secret handling |
| docs/DOCKER_SPEC.md | Both deployment modes and operations |
| docs/OPERATOR_GUIDE.md | Install, configure, back up, upgrade and troubleshoot |
| docs/RELEASE_READINESS.md | Release evidence, supported platforms and known limits |
| docs/LICENSING_REVIEW.md | Dependency licenses and distribution decisions |
| docs/TESTING.md | Testing and acceptance evidence |
| docs/MVP_PLAN.md | Ordered development milestones |
| docs/DECISIONS.md | Decision register and open questions |
| docs/PROGRESS.md | Implementation status |
| docs/HANDOVER.md | Agent-to-agent continuity record |

The owner has authorized public GitHub source and documentation. A project license, container image publication and production releases require separate approval. Respect the licenses of all upstream components.
