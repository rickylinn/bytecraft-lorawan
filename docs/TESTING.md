# Verification and acceptance strategy

## Environments

1. Unit/contract tests: pure DTO/protobuf mappings, validators, error mapping, permission/context policies, session/CSRF behavior, UI components. Mock gRPC only here; clearly separate mocks from integration tests.
2. Integration: disposable real ChirpStack v4 stack pinned to baseline, known region/config and two tenants with test users at each supported role. Use upstream APIs to seed and clean up. Test independently of any live production infrastructure. Do not query internal DB for verification.
3. E2E: Playwright against ByteCraft web + API + real upstream. Assert both visible UI results and actual upstream state via separate authorized reads or upstream UI. Test both deployment modes, not only one.
4. Hardware lab: owner-approved gateway(s) and test devices, known regional configuration and benign payloads. Tests needing real RF hardware must be separately labeled and not passed via fake events. Use explicit owner permission before real downlinks, nonce resets or disruptive operations.

## Test groups
| ID | Acceptance group | Evidence |
|---|---|---|
| T01 | Reproducible build | Fresh clone, frozen lockfile, lint, typecheck, unit tests, build, generated artifacts deterministic |
| T02 | Real upstream | Native gRPC calls using intended credentials, correct mappings and error codes, timeout/recovery, correct baseline |
| T03 | Auth | Correct/incorrect login, cookie flags, CSRF, session idle/absolute expiry, logout, restart behavior, no raw credential exposure |
| T04 | Access boundaries | Global/tenant/scoped/read-only roles, tenant A cannot access B by URL or RPC resource ID; permission denial and cache/stream cleanup |
| T05 | Tenant/user/key administration | All supported workflows, permission constraints, safe create/reveal/revoke, user password and membership operations |
| T06 | Gateway CRUD | Valid/invalid/duplicate EUI, list filters/page, read/write round-trip, tenant restrictions, upstream status/metrics, cert flow if supported |
| T07 | Profile creation | Legal region/activation/classes/codec/measurements, template copy, global selection, unknown field preservation, invalid combos |
| T08 | Applications/integrations | CRUD, per integration type full round-trip and credential handling, no stale secrets, scoped auth |
| T09 | Devices | CRUD, profile selection, activation, keys, queues, bulk operations, invalid FPort/encoding, uncertain write result, permissions |
| T10 | Monitoring | Real summaries, timestamps, units, metric gaps; stream connect/cancel/reconnect; event/frame visibility and bounded buffers |
| T11 | Multicast and relay | CRUD, member attach/detach, queue semantics, capability restrictions, cross-tenant negative tests |
| T12 | Resilience | Upstream offline/restart, transient read retry, no automatic write retry, invalid TLS, DB state persists across container recreation |
| T13 | UI | Light/dark/mobile, keyboard, validation, error/empty/loading/stale states, no deceptive metrics or mock data |
| T14 | Docker | Fresh bundled setup; standalone using same images, no bundled dependencies, health checks, restart, backup/restore rehearsal, secret scan |
| T15 | Performance | Paginated synthetic fleet, documented p95 and concurrency, no unbounded scans, memory and streams bounded |
| T16 | Security | Full SECURITY negative tests; inspect images/config/headers/logs and frontend storage; dependency and image findings addressed |
| T17 | Parity | Each baseline UI action traceable to exact release RPC, route, role and test; approved exceptions recorded |

## Test fixtures and safe practices

Use random test IDs/tenant names and synthetic secrets generated per test environment. Never use production credentials or reuse default secrets outside disposable local stack. Use unique project names and ephemeral isolated volumes (cleanup only those created by tests). Verify cross-tenant access for both list and direct resource ID. Test a read-only user attempting mutation even where UI hides the action. Test that response fields with secret material cannot appear in ordinary list, logging, errors or cached query data.

RPC tests cover happy path, invalid data, permission denial, missing ID, duplicate ID, deadline, cancellation and version mismatch. DTO tests cover leading zero EUI, absent fields, unknown enums, byte encoding/decoding, timestamps and large integers. Snapshot or schema tests cover round-trip edit preservation.

Streams test auth before creating upstream RPC, disconnect cancellation, logout, session expiry, permission revocation, backpressure/drop visibility, restart reconnect and no unauthorized event leak. If no real RF events, test connection/cancellation and a clearly identified authorized supported synthetic event path only if one exists; actual RF event behavior remains hardware pending.

The device profile suites (M5) use the fictional vendor catalog in `infra/chirpstack/fixture-catalog`, imported by `test-stack.sh` with ChirpStack's own CLI. Browser specs must delete every profile they create and restore any seeded profile they edit. The stack fixture exports a device administrator and a member whose only right is a link to the seeded profile (`profileAdmin`). Codec scripts are never executed by ByteCraft; the browser suite saves a script that would set a global flag and checks it never runs.

## CI expectations

The M0 Foundation workflow runs on pull requests with read-only repository permissions, a frozen lockfile, source checks, a Chromium smoke test and development Compose parsing. Real identity, upstream feature and deployment acceptance checks are added at their respective milestones.

Root scripts: pnpm format:check, lint, typecheck, test, build, test:integration, test:e2e, and documented Docker config/build/smoke commands. Implement scripts milestone by milestone (never add no-op checks). CI on pull requests runs fast checks and builds; integration job spins dedicated stack, runs real tests, collects sanitized artifacts, tears down only its own resources. E2E job exercises required flows. Production publishing and deployment require separate owner approval. Avoid external secrets and repository modifications from untrusted PRs.

## Release evidence
Every milestone report must include:
- exact commit/revision, upstream version/digest, environment, date, test IDs and commands;
- pass/fail/skipped with reason, observed results, known gaps; no invented output;
- links to test files/sanitized evidence and parity rows;
- differences from spec, remaining risk, follow-on item and owner approval status.

Phase 1 release blocked by unapproved gaps, cross-tenant failures, credential exposures, unstable core flows, broken packaging or incomplete compatibility inventory. Owner may explicitly accept a hardware-only pending item for software prerelease; never label hardware verified until tested.

## M6 integration regression

The full test-stack suite covers application roles, duplicate races, integration kinds and credential lifecycle. Destinations use reserved .invalid names, and the suite sends no application events. Browser credential checks compare against disposable upstream state without printing the values. [M6 verification](M6_VERIFICATION.md)

## M7 device regression

T09 uses disabled synthetic devices in the disposable pinned stack. DeviceService covers role and concurrent JWT cases across two tenants, OTAA root keys, ABP sessions and a real codec-backed queue. The browser suite checks registration and profile assignment, ordinary response redaction, explicit reveals, scoped authorization, queue semantics and uncertain writes. Dynamic credential markers are scanned in both API and web logs. Playwright failure page snapshots are disabled because they can include password-field values. RF delivery and physical-device behavior require separate authorized hardware evidence.

## M8 monitoring regression

T10 runs in the disposable pinned stack. The real gRPC suite checks dashboard summaries, search and version per role, refuses device and gateway streams to users without access, and cancels streams. It also sends one synthetic LoRaWAN 1.0.x ABP uplink as a Semtech UDP packet to the lab gateway bridge on loopback (`packages/chirpstack-client/src/fixtures/uplink.ts`, AES-CMAC per RFC 4493 with random disposable keys). The test checks that ChirpStack's own gateway frames, device frames, `up` event and device metrics reflect it, and that no key appears in a body. The browser suite covers the admin dashboard, tenant counts, scoped search, region detail, live views (start, stop, replay) and metrics, with leak checks on every API response. The bridge itself is unit-tested for limits, expiry, permission loss, sign-out, truncation and upstream cancellation. Physical gateways and radio traffic are not used.


## M9 multicast, relay and FUOTA regression

T11/T17 run in the disposable pinned stack (`packages/chirpstack-client/src/advanced.integration.ts`, `tests/e2e-stack/advanced.spec.ts`). The real gRPC suite exercises every MulticastGroupService, RelayService, relay-gateway and FuotaService RPC, with eight identities across two tenants. It checks the role matrix for each write and read and confirms that members stay in the group's application and tenant. It also checks that queue writes are refused to application write links, that a relay cannot relay for a foreign or non-relay device, and that a FUOTA deployment starts once and refuses edits afterwards. A probe measures the firmware limits on the running server (ADR 069). Multicast enqueue/flush and FUOTA start run only here: the lab gateways never connect, so nothing is transmitted (ADR 070). The browser suite covers confirmed key reveal with checks of the DOM, API responses and storage, membership from the group page and from the device list, typed-name queue and start confirmations, image upload with size and digest read-back, and read-only views. Relay forwarding, relay gateway reports and radio delivery of multicast and FUOTA need hardware and are named untested exceptions (ADR 068, ADR 070).

## M10 release regression

The full stack run (`infra/scripts/test-stack.sh`) is the release regression (T01–T17). It installs both deployment modes fresh from new volumes and secrets, then runs every real gRPC suite and every browser spec. Two specs are added:
- `accessibility.spec.ts` checks WCAG 2.0–2.2 A/AA rules with axe-core on the main pages in both themes, device tabs, an open dialog and the phone layout, and walks the keyboard path through sign-in and the skip link (ADR 072).
- `security.spec.ts` covers markup in names rendered as text, a member removed mid-session losing access at once, and browser storage in an uncustomized session. The browser smoke suite also verifies theme, accent and motion persistence, keyboard focus restoration and short viewports.

`infra/scripts/performance.mjs` (T15, ADR 073) measures a 1,000-device synthetic fleet through the bundled web entrance, prints p50/p95/p99 per endpoint, and fails on errors or a p95 over 1 s. The script records the API's memory before and after.

Release procedures are rehearsed outside the test stack with disposable projects:
- `build-release.sh` builds the versioned images and archive;
- `rehearse-upgrade.sh <previous commit>` covers install, backup, upgrade, rollback and restore (ADR 074).

Image findings come from `docker scout cves` against the built images and the pinned upstream digests. The [release readiness report](RELEASE_READINESS.md) records the results.
