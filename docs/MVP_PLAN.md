# Milestone implementation plan

Phase 1 is full pinned UI parity, not a small CRUD-only MVP. Each milestone is an approval gate. M0 is the only initial work authorized by this specification; owner approval is required to start M1 and each subsequent milestone. Read AGENTS.md.

## M0 — Discovery, baseline and project foundation
**Inputs:** existing repository/PoC if present; approved docs. Inspect existing files and dependencies. Choose exact stable ChirpStack v4 release matching existing server if verified, or a documented supported test baseline; pin release tag, proto checksum, image tag/digest and upstream Docker reference. Inventory all upstream UI workflows by role using tagged UI source and actual test stack where possible. Choose supported Node LTS/pnpm versions, scaffold minimal monorepo, strict TS, format/lint/typecheck/test scripts, lockfile, Docker dev skeleton; no feature CRUD or fake dashboard.
**Deliverables:** initialized Git repository and verified public GitHub remote, baseline compatibility record, action-level parity matrix (F21), ADR updates, repo skeleton, validated build plan, first real test stack configuration if available.
**Acceptance:** clean build/checks, reproducible toolchain, exact pin and source links, complete initial action inventory with internal RPC risks, no hidden assumptions. If upstream not accessible, record blocked verification and do not claim pass.
**Gate:** owner approves baseline and initial inventory.

## M1 — Docker foundation and gRPC proof of concept
Build both deployment skeletons, pinned bundled official stack and standalone configuration. Implement reusable typed client, config, connection/TLS, deadline, metadata, status mapping, read-only connectivity, real gateway list and auth PoC. Prove user Login/Profile and per-user RPC role enforcement, including tenant A vs B. Assess federated login and internal API risks. Build health endpoints and sanitized diagnostics; no permanent admin token fallback.
**Acceptance:** both modes build/run, real gRPC read (T02), valid/invalid credentials and role/tenant proof, timeout/TLS tests, explicit supported auth decision and pinned generated client. Approved exceptions/alternative architecture if user reuse impossible. Stop before UI feature work.

## M2 — Auth, application shell and navigation
Implement real login, logout, profile, session cookie, memory map, CSRF, rate limit, route guards, role-aware navigation, error state, theme and shared table/form primitives. Implement pinned upstream auth workflows where configured, or document approved exceptions. Build protected pages with real profile/context only; no fake completed feature.
**Acceptance:** T03/T04, unauthorized direct API access blocked, identity cache isolation, session expiry and restart behavior, no token in browser, responsive shell and secure defaults.

## M3 — Administration: tenants, users, API keys
F02/F03/F04. Implement global/tenant CRUD, memberships, roles/permissions and key scopes. Key create/revoke and one-time secret display, password actions where supported. All actions mapped to exact RPCs.
**Acceptance:** T05 and relevant permission/CSRF/secret tests for each action; real upstream state and role restrictions verified.

## M4 — Gateway management
F05/F06. Gateway CRUD, search/pagination, config and certificate flows as baseline requires, overview, real metrics/status where available. Stream presentation may land in M8; track the pending subaction.
**Acceptance:** T06, actual upstream equivalence including round-trip fields, invalid/foreign/duplicate EUI tests, gateway policy enforcement; no invented online indicator.

## M5 — Device profiles and global templates
F07/F08/F18. Implement tenant profile workflows with release fields (region, MAC, classes, activation, codec, measurements, relay, tags), global profiles/templates and applicable metadata selection.
**Acceptance:** T07, create from template/global selection tested, conditionals and parameter validation, preserve upstream-only fields, no local codec execution.

## M6 — Applications and integrations
F09/F10. Application lifecycle and typed integration forms for all baseline-exposed types; manage credentials and certificates safely. No ByteCraft MQTT ingestion service.
**Acceptance:** T08, actual configured integrations round-trip, no external live secrets or unauthorized egress tests; permission-aware UI.

## M7 — Devices, activation and queue
F11/F12/F13. Real CRUD, profile assignment, tags/variables, bulk operations, keys, ABP/OTAA activation, nonce operations and queue workflow. Implement user confirmations, prevent retry/double submit.
**Acceptance:** T09, keys excluded from lists and caches, queue status semantics correct, authorization and uncertain mutation tests; RF testing separately if owner permits.

## M8 — Dashboard, real-time diagnostics and search
F06/F14/F17/F18. Real resource summaries, metrics/link stats, upstream gRPC streams for frames/events, global search, scoped system metadata. SSE BFF with cancellation, limits/re-auth. No new persistent telemetry or direct MQTT ingestion.
**Acceptance:** T10/T12, real API-backed aggregates with correct scope, server streams bounded and canceled, permission loss handled, truthful unknown/gap displays. Hardware-dependent streams flagged if not tested.

## M9 — Multicast, relay and remaining baseline features
F15/F16/F21. Complete group CRUD, membership, queue, device and gateway relay workflows, FUOTA and any remaining parity actions identified in M0. No hidden scope reductions.
**Acceptance:** T11/T17 and role/negative tests, confirm target groups/members for mutations, complete action-level parity evidence or explicit owner-approved exception.

## M10 — Release readiness and documentation
Full regression, performance, accessibility, security, Docker fresh installs in bundled/standalone, backups and upgrade/rollback rehearsal, versioned build artifacts and operator documentation. Review licensing and distribution before any release. Build local images, publish only if owner explicitly authorizes.
**Acceptance:** T01–T17 as applicable; no unresolved critical/high security issues or unapproved parity gaps; release readiness report, supported version/platform matrix, operator guide, owner approval for deployment or publication.

## Post-RC — Tenant device Dashboard v1

Owner approved the tenant Dashboard on 2026-12-14. Add number, line chart, status, and table widgets backed by existing F14 device measurement and link-metric endpoints. Users arrange widgets and save one browser-local layout per tenant and account. The pinned ChirpStack service remains the data source and authorization boundary.

Acceptance extends T10 with selectable application, device and field, a real lab reading, empty and denied states, pointer and keyboard reordering, and layout recovery after reload. Cross-browser layouts, shared layouts and retained telemetry require separate scope approval.

## Future plans (not authorized for implementation yet)
Phase 2: application MQTT events, dynamic data processing, real-time custom monitoring and read-only subscriptions; explicit tenant isolation and topic contract. Phase 3: dedicated data store (separate from ChirpStack), historical charts, configurable dashboards, alarms and analytics. Define architecture, retention and data ownership with new specifications before starting.

## Owner approval template

Milestone: M__ | Status: Awaiting approval
- Requirements implemented / still open:
- Commit and exact server version:
- Automated checks (actual command + results):
- Real upstream evidence:
- Security and parity gaps:
- Changes to docs:
- Proposed next milestone and prerequisites:
- Request: Approve next milestone, or request changes.
