# M9 advanced parity verification

Base `7c14f24` (the approved M8 squash merge). Development branch `milestone/m9-advanced`. The compatibility contract remains ChirpStack v4.20.2 at source revision `fbdd5bf76b67807670a0240b11bffc7034ac09d5` and the digest in Compose. [Pinned parity inventory](CHIRPSTACK_PARITY.md)

## Owner decisions (2026-12-11)

1. Multicast enqueue/flush and FUOTA start run only in the disposable test stack, whose gateways never connect. On the demo the controls exist but are not pressed. Connecting real hardware needs new approval (ADR 070).
2. No relay, mesh or physical gateway hardware is available. Relay forwarding, relay gateway reports and the radio delivery of multicast and FUOTA are named untested exceptions (ADR 068).
3. The firmware limit is measured on the running server, and ByteCraft's limit sits just below it (ADR 069).
4. Multicast session keys are handled like M7 device keys. They never appear in ordinary responses, are revealed only by a confirmed read-access request, and are kept out of logs and browser storage (ADR 067).

## Acceptance evidence

| Requirement | Coverage |
|---|---|
| F15 multicast groups | All 12 MulticastGroupService RPCs are reachable from Application → Multicast groups. The real suite checks create/update/delete for tenant administrators, device administrators and application write links, and refuses gateway administrators, regular members, application readers, outsiders and users without a tenant. Reads are allowed for application readers. |
| F15 membership | Devices must be in the group's application and gateways in its tenant. Upstream refuses foreign members, and the BFF refuses them before any write. The browser adds members from the group page and from the device-list selection, with confirmation. |
| F15 queue | Pinned enqueue/flush refuse application write links and allow tenant and device administrators; the UI shows queue controls only to them. Pinned ListQueue is open to any tenant member, so the BFF reads the group first. Typed-name confirmations state the radio consequence. The browser enqueues and flushes only in the lab. |
| F16 relays | List relays, then list, add and remove relayed devices. Upstream refuses non-relay devices and devices from another tenant; application readers and regular members are refused. |
| F21 relay gateways | List for every tenant member (empty without mesh hardware); outsiders refused; unknown relay ID is not found; regular members cannot delete. Edit and delete UI for tenant and gateway administrators. |
| F21 FUOTA | All 13 FuotaService RPCs. Role matrix for create/read/start, profile and tenant scope for devices and gateways, start once (409 on repeat), edits refused after start (409), CREATE_MC_GROUP job after start. The browser uploads an image, shows its size and SHA-256 (the image is never returned), adds devices, starts and deletes a deployment. |
| Firmware limit (measured) | Fixed timeout: 4,177,920 B accepted and read back intact; 4,194,304 B refused (gRPC 11). Calculated timeout at Class C, DR3, 10 % redundancy: 655,360 B accepted, 671,744 B refused (gRPC 13, now explained to the user). ByteCraft cap: 4,128,768 B. Stable over three runs. |
| Secret handling | Key and firmware values are checked against the DOM, every API response and browser storage; generated keys are added to the stack's log credential scan. |
| T17 parity | The M9 trace in CHIRPSTACK_PARITY maps each RPC to its ByteCraft route, role check and test. |

## Recorded checks

Node 24.24.0 and pnpm 11.29.0, local Linux arm64 Docker.

| Check | Outcome |
|---|---|
| `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build` | Passed. The web bundle is 973.01 kB minified and 281.84 kB gzip (M8: 917.60 kB / 270.86 kB). The existing large-chunk warning remains. |
| `pnpm test` | 127 unit tests passed, including 11 M9 route tests (key redaction, scope 404s, confirmations, enqueue validation, FUOTA size cap, digest-only reads, start and session-length errors). |
| `sh infra/scripts/test-stack.sh` (runs 1–2) | 60/61 integration. The firmware probe assumed a 4 MiB gRPC limit; the real limit depends on the timeout settings, so the probe now measures both limits. |
| Held lab, M9 suite only | 7/7 integration three times with identical limits. The browser spec needed locator fixes: a required-field asterisk, a region-labelled table, an order-dependent empty state, and 403 rather than 404 for another tenant's device, which upstream refuses before the BFF compares applications. |
| `sh infra/scripts/test-stack.sh` (run 3) | 61/61 integration and 4/4 M9 browser tests. Two M4 gateway tests failed because "Gateways" also matched the new "Relay gateways" link; those selectors are now exact. |
| `sh infra/scripts/test-stack.sh` (final) | Passed on Linux arm64: 61 real gRPC integration tests (7 M9), 42 bundled browser tests (4 M9, none skipped) and 25 standalone browser tests (2 M9). Session restart invalidation, identical images, the Gateway Bridge UDP listener, readiness recovery and log credential scans passed. |
| `pnpm test:e2e` | Two Chromium smoke tests passed. |
| `docker compose -f compose.dev.yaml config --quiet` | Passed. |
| `pnpm audit --audit-level moderate` | No known vulnerabilities found. |

The owner approved M9 on 2026-12-11. On 2026-12-11 the demo was rebuilt in place with the M9 images (bundle `index-Db11kSuL.js`, volumes unchanged, readiness 200). No downlink-generating control was pressed.

## Manual demo review

Open an application on [the loopback demo](http://127.0.0.1:3000) and use **Multicast groups**, **Relays** and **Firmware updates**, or open **Relay gateways** in a tenant. Create a group, reveal its keys and add members. Do not press **Review multicast downlink → Enqueue** or **Start deployment** on the demo (owner decision 1).

## Limits

Radio delivery of multicast downlinks and FUOTA fragments, device-side FUOTA progress, relay forwarding and relay gateway reports were not exercised (no hardware). The demo has no relay-enabled devices or relay gateways, so those pages show their empty states. Upstream offers gateway multicast/FUOTA membership from a gateway-list selection; ByteCraft uses the group and deployment pages for the same RPCs. Group and deployment pickers list the first 100 devices or gateways; identifiers can also be typed.

## Approval

The owner approved M9 and ADRs 067–070 on 2026-12-11. Hosted Linux amd64 Foundation had passed on `785fd99` (run 48701835876) and `c3abb35` (run 48701912035). PR #10 is squash-merged into `main` with the owner's GitHub noreply identity.
