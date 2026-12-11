# M7 device management verification

Base `5a15c3c` includes the approved M6 squash merge. Development branch `milestone/m7-devices`. The compatibility contract remains ChirpStack v4.20.2 at source revision `fbdd5bf76b67807670a0240b11bffc7034ac09d5` and the digest in Compose. [Pinned parity inventory](CHIRPSTACK_PARITY.md)

## Acceptance evidence

| Requirement | Coverage |
|---|---|
| F11 device management | Name search, paging, sorting, exact tag and profile filters, validated DevEUI, tenant/global profile assignment, scoped CRUD, configuration preservation, tags, write-only variable values and explicit removal. Bulk state uses up to ten selected DevEUIs and returns each outcome. Native multicast, relay and FUOTA selection actions are M9. |
| F12 activation and keys | Root-key create/update/delete and presence, scoped explicit reveal, nonce reset, random DevAddr, ABP activation and deactivation. The LoRaWAN 1.0 editor uses one network session key and one downlink counter. LoRaWAN 1.1 uses separate network keys and counters. OTAA session creation follows the upstream join process. |
| F13 downlink queue | Hex, Base64 or a codec JSON object, confirmation request, expiration and optional encrypted frame counter. List shows upstream queued or pending state. Explicit actions remove an individual non-pending item or flush the queue. Enqueue retains existing queue items. The next frame counter is an upstream estimate. |
| T09 authorization | Concurrency across distinct JWTs for the global, tenant, device and gateway administrator roles, regular tenant member, read-only and read-write application assignees, and device-profile assignee. Manually substituted foreign DevEUIs are denied. Same-tenant reassignment requires write access in the destination, and the BFF checks assignment ownership even for global administrators. |
| T09 credentials | No key values or variable values in ordinary BFF responses. Explicit reveal uses same-origin POST, CSRF and upstream device read rights. The browser keeps keys in component memory and drops them at close or after 30 seconds. External Join Server key envelopes are omitted. Confirmed writes use the same end-user JWT and the normal cancellation and deadline rules. |
| T09 uncertain writes | Controlled 504 shows the unknown-outcome state, and the browser submits once. Bounded bulk results flag individual failures. Standalone and bundled tests use actual ChirpStack and disabled synthetic devices. |

## Recorded checks

Implementation checkpoint `8986766`, Node 24.24.0 and pnpm 11.29.0.

| Check | Outcome |
|---|---|
| `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build` | Passed. The web JavaScript bundle is 890.37 kB minified and 263.48 kB gzip. The existing large-chunk warning remains. |
| `pnpm test` | 100 unit tests passed, including four new BFF cases and the generated OpenAPI contract check. |
| `pnpm test:e2e` | Two Chromium smoke tests passed. |
| `docker compose -f compose.dev.yaml config --quiet` | Passed. |
| `pnpm audit --audit-level moderate` | No known vulnerabilities reported. |
| `sh infra/scripts/test-stack.sh` | Passed on Linux arm64. 47 real gRPC integration tests, 33 bundled browser tests and 19 standalone browser tests. Session restart invalidation, identical Bytecraft images, UDP listener, readiness recovery and service-log credential scans passed. |
| GitHub Foundation on Linux amd64 | Passed on exact head `a201b16` in draft PR #8 (run 48683327841, 4 min 51 s). |

The role cases use native DeviceService calls and concurrent browser BFF requests. Every role used its own logged-in JWT.

| Role | In-scope device read | In-scope device write |
|---|---|---|
| Global administrator | Allowed | Allowed |
| Tenant administrator | Allowed | Allowed |
| Tenant device administrator | Allowed | Allowed |
| Tenant gateway administrator | Denied without an application grant | Denied |
| Regular tenant member | Denied without an application grant | Denied |
| Read-only application assignee | Allowed for linked application | Denied |
| Read-write application assignee | Allowed for linked application | Allowed for linked application |
| Scoped device-profile assignee | Profile grant alone gives no device access | Denied |

Foreign DevEUI reads, credential actions, device deletion and queue changes failed for tenant-scoped identities. The global administrator successfully accessed the foreign device through its true path and received 404 when substituting it in another application's path.

## Manual demo review

Use the existing demo login at [the loopback demo](http://127.0.0.1:3000). The demo was rebuilt in place on 2026-12-11 with the M7 images; the postgres, redis and mosquitto volumes and all earlier tenants, gateways, profiles and applications were kept. Eleven sample devices were registered through the Bytecraft API as the tenant administrators: three reefer probes and a power relay in **Harbour Logistics → Cold-chain sensors**, two vehicle trackers in **Yard tracking**, and three soil probes, an irrigation valve and an ABP weather mast in **Northfield Farms → Soil moisture**. They use the existing demo profiles and tags, have no keys or activation set, and receive no radio traffic. Open one, review Details and Tags and variables, then the OTAA keys, Activation and Downlink queue tabs. Use a disposable environment for credential replacement, activation, nonce resets and queue mutations.

## Limits

Physical-device join, nonce recovery, uplink, RF transmission and acknowledgment, and hardware-backed gateway behavior require separate review. Camera and QR-image decoding depend on the browser and device. The pasted LoRaWAN provisioning-code and real catalog lookup workflows are in the browser suite. Device configuration updates are serialized within one Bytecraft process. ChirpStack DeviceService provides no revision precondition across independent writers. Monitoring, streams and advanced membership workflows remain under their later milestones.

The initial browser run exposed a disposable variable marker in a local Playwright failure page snapshot. That artifact was removed. The isolated stack script now disables failure page snapshots in addition to screenshots and traces, and scans both deployments’ service logs for fixture credential markers.

## Approval

The owner approved M7 and ADRs 059–062 on 2026-12-11 after the hosted Linux amd64 Foundation passed on `a201b16` (run 48683327841) and on `2d5ae2a` (run 48684873583). PR #8 is squash-merged into `main` with the owner's GitHub noreply identity.
