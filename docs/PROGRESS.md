# Implementation progress

The fresh checkout contained the specification archive. No previous implementation, prior PoC, or Git metadata was present. The previous logs below are historical records carried in the archive.

| Milestone | State | Evidence / next action |
|---|---|---|
| M0 Discovery/foundation | Approved | Owner accepted baseline and evidence. PR #1 merged at `cbed540` after the Foundation check passed. |
| M1 Docker + gRPC proof | Approved | Owner approved ADR 017 and authorized the merge once checks passed. Local arm64 and GitHub amd64 runtime suites pass. Squash-merged via PR #2. |
| M2 Auth + UI shell | Approved | Owner reviewed the running bundled deployment and approved. Local arm64 and GitHub amd64 runtime suites pass (run 48516787453). Squash-merged via PR #3. [M2 verification](M2_VERIFICATION.md) |
| M3 Administration | Approved | Owner approved M3 and ADR 042 (fail-closed membership application assignments). Local arm64 and GitHub amd64 runtime suites pass (run 48557170755). Squash-merged via PR #4. [M3 verification](M3_VERIFICATION.md) |
| M4 Gateways | Approved | Owner approved M4 and ADRs 043–047 on 2026-12-10. Local arm64 and GitHub amd64 runtime suites pass (run 48564251320). Squash-merged via PR #5. Physical gateway and radio traffic verification pending hardware testing. [M4 verification](M4_VERIFICATION.md) |
| M5 Device profiles | Approved | Owner approved M5 and ADRs 048–053 on 2026-12-10. Local arm64 and GitHub amd64 runtime suites pass. Squash-merged via PR #6. Frontend bundle size recorded as technical debt. [M5 verification](M5_VERIFICATION.md) |
| M6 Applications | Approved | Owner approved after manual review and final Linux amd64 CI passed. Squash-merged via PR #7 at `5a15c3c`. [M6 evidence](M6_VERIFICATION.md) |
| M7 Devices | Approved | Owner approved M7 and ADRs 059–062 on 2026-12-11. Local arm64 and GitHub amd64 runtime suites pass. Squash-merged via PR #8. [M7 verification](M7_VERIFICATION.md) |
| M8 Monitoring | Approved | Owner approved M8 and ADRs 063–066 on 2026-12-11. Local arm64 and GitHub amd64 runtime suites pass (run 48693755189). Squash-merged via PR #9. Physical gateway and radio traffic verification pending hardware testing. [M8 verification](M8_VERIFICATION.md) |
| M9 Advanced parity | Approved | Owner approved M9 and ADRs 067–070 on 2026-12-11. Multicast groups, relays, relay gateways and FUOTA cover all 33 RPCs. Local arm64 stack and GitHub amd64 Foundation (run 48701912035) passed. Squash-merged via PR #10. Radio, relay and mesh hardware verification is a named untested exception. [M9 verification](M9_VERIFICATION.md) |
| M10 Release readiness | Approved | Owner approved M10 and ADRs 071–075 on 2026-12-11. Release candidate 0.1.0-rc.1: hardened versioned images, WCAG 2.2 AA checks, performance baseline, backup/restore/upgrade/rollback rehearsal, operator guide, licensing review. Local arm64 stack and GitHub amd64 Foundation (run 48724374042) passed. Squash-merged via PR #11. Third-party image findings, license, publication and final version remain open owner decisions. [Readiness report](RELEASE_READINESS.md), [M10 verification](M10_VERIFICATION.md) |
| Post-RC Tenant Dashboard v1 | Awaiting approval | Owner approved scope on 2026-12-14. Full local regression and hosted Linux checks passed on `fae75d4`. |
| Post-RC application-wide appearance | Awaiting approval | The current build uses the VPP layout, local Inter and browser appearance settings. [ByteCraft Design Guide](../DESIGN.md) adopted for future UI changes (ADR 080). No screens migrated in this documentation update. See [handover](HANDOVER.md#application-wide-appearance). |

## Initial coding-agent instruction
Read AGENTS.md and all docs. Inspect existing repo, then carry out M0 only according to its acceptance criteria. Produce evidence and update this tracker; stop for approval before M1. Do not implement later features yet.

## Historical archive (previous attempts, preserved as supplied)
- Date: 2026-12-10
- Milestone: M0 — Discovery, baseline and project foundation
- State (Not started / In progress / Blocked / Awaiting approval / Approved): Blocked; M0 acceptance is not met. Do not start M1.
- Changed files/commit: Updated `docs/CHIRPSTACK_API.md`, `docs/DECISIONS.md`, and this log. No Git repository exists in the supplied directory, so no commit/revision can be reported.
- Requirements and matrix action IDs: Reviewed F01–F21 definitions and all API/UI/security/deployment/testing specifications. Initial candidate mappings remain in `docs/CHIRPSTACK_API.md`; action-by-action UI inventory is incomplete and no row is Verified.
- Exact commands and results:
  - `find . -maxdepth 4 -type f -print | sort` — only the provided instruction/readme/specification files were present; no application or prior PoC.
  - `git status --short --branch` and `git rev-parse --show-toplevel` — failed: `fatal: not a git repository`.
  - `node --version` — `v24.22.3`.
  - `pnpm --version` — `11.25.0`.
  - `docker --version` — `Docker version 29.10.1, build c48360f`.
  - `docker compose version` — `Docker Compose version v5.8.1`.
  - `docker buildx imagetools inspect chirpstack/chirpstack:4.20.2` — failed: DNS lookup for `registry-1.docker.io` unavailable; no registry digest or image pulled.
- Test environment and upstream release: Host tools above. Candidate upstream `v4.20.2` / source commit `fbdd5bf` is based on the official release page only; no local upstream stack, image digest, proto checksum, or client generation was tested.
- Known problems/skipped tests: No package manifests, lockfile, source scaffold, or tests were created because dependencies and upstream source could not be retrieved, and a lockfile/check result could not be produced reproducibly. Tagged UI navigation/actions, RPC request/response/role mapping, test-stack behavior, Docker Compose config/build/smoke, build/lint/typecheck/unit tests, and image/proto checksums are skipped and block M0.
- Decisions or requested approvals: Candidate Node.js `24.24.0` LTS / pnpm `11.29.0` and ChirpStack `v4.20.2` are documented as proposals only. Owner approval for the compatibility baseline and completed initial inventory remains the M0 gate.
- Next approved task: Continue M0 after upstream registry/source access and baseline disposition are available; after M0 passes, request explicit approval before M1.

## M0 continuation log
- Date: 2026-12-10
- Repository state at resume: No Git repository, no prior commits, and no application implementation. `CLAUDE.md` exists and delegates project rules to `AGENTS.md`; `docs/HANDOVER.md` did not exist.
- Actions: Initialized Git on `milestone/m0-discovery`; added `.gitignore` before any commit; created `docs/HANDOVER.md`; added the handover to the README document index.
- Current branch/commit: `milestone/m0-discovery`; no commit created. The tree remains uncommitted pending M0 validation.
- Tests: No application checks could run because no implementation or package scripts exist. `.gitignore` behavior and documentation consistency still need local verification after these edits.
- State: M0 remains Blocked. Do not start M1.
- Exact next action: Obtain the full tagged UI/proto source and OCI manifest/checksum evidence (or provide equivalent verified artifacts), finish action-by-role inventory, then scaffold and run the M0 checks. Do not start M1.

## M0 checkpoint addendum
- Date: 2026-12-10
- Branch: `milestone/m0-discovery`.
- Commit: `0c8f353` — `docs(m0): capture baseline blockers and handover` (root commit; specification archive and `.gitignore`).
- Commit: `e83bec0` — `docs(m0): add tagged UI route inventory` (partial observed UI routes/menu/form evidence).
- Verification: `.gitignore`/handover assertions passed; `git diff --cached --check` passed before commit. No project build/test scripts exist, so M0 build checks remain unavailable.
- Upstream discovery: Raw `v4.20.2` `App.tsx`, `Menu.tsx`, and `DeviceForm.tsx` were inspected via official tagged source URLs; partial routes/menu/form evidence added to the parity document. Full action/role/RPC inventory remains incomplete.
- Working tree: Handover/progress now record the latest commit and checkpoint; these follow-up edits are not committed.
- M0 acceptance: Still Blocked. No M1 authorization or work.

## Fresh M0 checkpoint (2026-12-10)

- In progress on `milestone/m0-discovery`; the fresh workspace had no existing code, tests, PoC or Git history.
- Initialized and synchronized `main` at `5a82c4d` to the public GitHub repository. The foundation checkpoint follows on the milestone branch.
- Added the pinned pnpm/Node workspace, React and Fastify scaffold, build and source checks, Playwright smoke and disposable Compose fixtures.
- Passed `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (1), `pnpm build`, `pnpm test:e2e` (1), `pnpm audit --audit-level high`, development Compose config/build/loopback smoke, and baseline Compose config/start/version. See the handover for scope.
- Confirmed the owner-provided ChirpStack OCI index digest against Docker Desktop and Docker Hub independently. Remaining at this checkpoint: exact source and role inventory, gRPC baseline evidence and final M0 gate.


## M0 acceptance report (2026-12-10)

| Criterion | Evidence |
|---|---|
| Repository initialized and synchronized | Public GitHub destination and `main`/milestone sync verified. Specifications, foundation and evidence use separate Conventional Commits. |
| Clean build/checks and reproducible toolchain | Exact manifests and frozen lockfile, host formatting/lint/strict-type/unit/Chromium/build checks, and frozen Linux arm64 Docker build. The PR workflow runs the source suite without upstream secrets. |
| Exact upstream baseline | v4.20.2 annotated tag, full source and archive checksum, OCI index and platform manifests independently checked. Cached ChirpStack image was reused. |
| Protobuf and initial UI parity | Descriptor and 17 generated files independently regenerated with matching hashes. Source inventory maps 90 route entries and 153 UI-linked RPCs with validators and test targets. Findings include FUOTA, relay gateways, duty-cycle metrics, and scoped application/profile role flags. |
| Real baseline runtime sample | Disposable stack starts; bundled UI login loads and native gRPC returns the expected anonymous, invalid credential and authorized administrative outcomes. |
| Open validation for later milestones | Role and tenant isolation with scoped credentials, TLS, federation, streams and full deployment modes are M1 or later. Gateways, RF effects, Linux amd64 runtime and unsupported configurations have no runtime evidence yet. |

M0 was approved and merged in [PR #1](https://github.com/rickylinn/bytecraft-lorawan/pull/1). See [HANDOVER](HANDOVER.md) for exact checks and [CHIRPSTACK_API](CHIRPSTACK_API.md) for compatibility evidence. The owner explicitly approved this baseline, inventory and M1.

## M1 implementation checkpoint

- Owner approved M0 and M1. Verified M0 tip `effc48d` and the passing Foundation check, marked PR #1 ready, merged it at `cbed540`, synchronized local main, and opened `milestone/m1-grpc` with checkpoint `123cc69`.
- Integrated the exact M0 generated client, anonymous readiness and server-only user proof. Added shared web/API Docker targets, protected bundled services and standalone TLS configuration.
- Passed source build/checks, API and transport unit cases and local browser smoke. Docker built both targets and the bundled services started. Full authorization, TLS and deployment recovery evidence remains in progress. [M1 verification](M1_VERIFICATION.md)

## M1 acceptance report (2026-12-10)

| Criterion | Evidence |
|---|---|
| Linux amd64 runtime | GitHub `ubuntu-24.04` runs `test-stack.sh` with the real digest-pinned stack on every PR, not just source checks. |
| Both modes build and run | Same `bytecraft-api`/`bytecraft-web` image IDs in bundled and standalone projects; health, readiness and probe pass in both. |
| Real gRPC read (T02) | User-token Profile, GetVersion, ListGateways, Get on gateway/application/device/profile against digest-pinned v4.20.2. |
| Valid/invalid credentials | Successful login per role. Wrong password, missing, forged and expired tokens and a deactivated user's session check give 401 `AUTH_REQUIRED`; a valid user without permission gets 403 `ACCESS_DENIED` (ADR 029). |
| Role and tenant proof (T04) | Global admin, tenant admin, device admin, gateway admin, regular user, application read/write links and a device-profile link across two tenants, including direct foreign IDs and EUIs, and concurrent identities on one channel. |
| Timeout and TLS (T12) | 5 s read and 10 s write deadlines (ADR 030), cancellation, one bounded read retry and no write retry (unit); private-CA TLS success, unknown CA and hostname mismatch (runtime); real outage gives 503 and recovers. |
| Pinned generated client | protoc 36.2 / ts-proto 2.24.3 output fingerprint checked on every build. 64-bit fields are decimal strings; precision tested above 2^53. |
| Explicit auth decision | ADR 017 (per-user JWT, no fallback) approved by the owner; ADR 029 records the version-isolated denial mapping. Federation assessed and deferred. |
| No credential leakage | Upstream messages dropped from errors; probe prints status only; service logs scanned for operator password, JWTs and bearer headers. |

Exact commands and results are in [M1 verification](M1_VERIFICATION.md). Repository audit: no credentials, keys, tokens or private addresses in tracked content or history; upstream licence notices ship with the protos, region file and API image. Not covered: enabled OIDC/OAuth2 login, physical gateways and RF, Basics Station, backup/restore.

## M2 acceptance report (2026-12-10)

| Area | Delivered |
|---|---|
| API | In-memory sessions (ADR 011), cookie/origin/CSRF policy (ADR 031), login throttles (ADR 032), `/auth/login`, `/auth/logout`, `/auth/me`, `/auth/password`, `/auth/settings`, `/tenants`, `/tenants/:tenantId`, generated OpenAPI with drift test (ADR 033). |
| Web | shadcn/ui-style components on Radix and Tailwind 4, sign-in page, protected routes with `next` return, shell with tenant switcher, role- and milestone-gated navigation (ADR 034), Tenants list (search, pagination, stale-data notice), tenant overview, account page with password change, light/dark/system theme, mobile drawer, loading/empty/error/denied/offline states. |
| Tests | 52 unit tests; source smoke; real-upstream browser suite in both modes; restart invalidation; log and response secret scans. |
| Docs | ADRs 011, 012 and 031–035; [M2 verification](M2_VERIFICATION.md); API and Docker spec updates; runtime script renamed to `infra/scripts/test-stack.sh`. |

Not covered: federated sign-in, global search, multi-replica sessions. State: **Approved** (owner, 2026-12-10; GitHub amd64 run 48516787453 passed).


## M6 local acceptance — 2026-12-11

- Started from 72d8689 on milestone/m6-applications. Commit 8e7f5d8 implemented the remaining applications and integration pages and the two upstream regression fixes.
- Verified 43 native integration tests, 29 bundled browser tests and 16 standalone browser tests. The consolidated script passed Docker, restart, readiness and service-log checks. All 96 unit tests and two browser smoke tests passed. Build, lint, types, formatting and audit passed.
- See [M6 verification](M6_VERIFICATION.md) for the exact checks, credential protection, cascade behavior and unverified limits. M6 and M7 are approval-gated.
