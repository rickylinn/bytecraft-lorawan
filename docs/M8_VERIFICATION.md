# M8 monitoring verification

Base `f91b667` includes the approved M7 squash merge. Development branch `milestone/m8-dashboard`. The compatibility contract remains ChirpStack v4.20.2 at source revision `fbdd5bf76b67807670a0240b11bffc7034ac09d5` and the digest in Compose. [Pinned parity inventory](CHIRPSTACK_PARITY.md)

## Acceptance evidence

| Requirement | Coverage |
|---|---|
| F06 dashboards | `/dashboard` (global administrators) and the tenant overview show ChirpStack's own device and gateway summaries. Active, inactive, never-seen and online/offline follow the pinned storage definitions (ADR 063). A failed load shows an error, never zero. |
| F14 metrics and live views | Device link-quality and measurement metrics for 24 h, 31 d and 1 y. Gateway frames, device frames and device events over a bounded SSE bridge (ADR 064): 4 views per session, 100 per process, 10-minute expiry, 15 s heartbeat, 30 s scope and session re-check, immediate end at sign-out and shutdown, upstream cancellation on disconnect, 64 KiB item cap. The browser keeps 200 items, shows the gap when older items drop out, and reconnects with backoff only for expiry and outages. |
| F17 global search | Header search passes through GlobalSearch with the user's JWT, at most 20 results, keyboard navigation and links to ByteCraft pages (ADR 065). |
| F18 system metadata | Read-only region list and detail for every user; server version for global administrators only (ADR 066). |
| T10 scope | Server summaries and version: 403 for non-administrators. Tenant summaries: any member, 403 for other tenants. Search results per role match what each user may open. Device streams refused to regular members, gateway administrators, outsiders and users without a tenant; gateway streams refused to outsiders and users without a tenant. Wrong-application paths answer 404 before a stream opens. |
| T10 real data | One synthetic LoRaWAN 1.0.x ABP uplink, sent as a Semtech UDP packet to the lab gateway bridge on loopback, appears in ChirpStack's gateway frames, device frames and `up` event (decoded by the profile codec) and in device link metrics. No key appears in a stream body or API response. |
| T10 bounds and failure | Unit tests cover per-session limits and slot release, expiry, permission loss at re-check, sign-out, upstream denial and outage reasons, truncation and cancellation of the upstream call. |

## Recorded checks

Node 24.24.0 and pnpm 11.29.0.

| Check | Outcome |
|---|---|
| `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build` | Passed. The web JavaScript bundle is 917.60 kB minified and 270.86 kB gzip (M7: 890.37 kB / 263.48 kB). The existing large-chunk warning remains. |
| `pnpm test` | 116 unit tests passed, including 10 SSE bridge and route cases, 4 client stream-buffer cases, 2 RFC 4493 AES-CMAC and framing cases, and the generated OpenAPI contract check. |
| `sh infra/scripts/test-stack.sh` (run 1) | 53/54 real gRPC integration tests; the tag-only search assertion assumed filtering. Pinned upstream ORs the tag with a name match, so the test now asserts that behavior (ADR 065). |
| `sh infra/scripts/test-stack.sh` (runs 2–5) | 54/54 real gRPC integration tests each time. Browser findings, each fixed: the header search could not shrink at 390 px (`min-w-0`); global administrators now land on `/dashboard`, so the M2 landing test was updated; the header search's label contained "Search tenants" and is now "Global search"; the live-view test now confirms the frame-counter opt-out, as M7 requires. |
| `sh infra/scripts/test-stack.sh` (run 6, final) | Passed on Linux arm64: 54 real gRPC integration tests, 38 bundled browser tests (all 5 M8 tests, none skipped) and 23 standalone browser tests. Session restart invalidation, identical images, UDP listener, readiness recovery and log credential scans passed. |
| `pnpm test:e2e` | Two Chromium smoke tests passed. |
| `docker compose -f compose.dev.yaml config --quiet` | Passed. |
| `pnpm audit --audit-level moderate` | No known vulnerabilities reported. |

| GitHub Foundation on Linux amd64 | Passed on exact head `e1cda40` in draft PR #9 (run 48693755189, 4 min 38 s). |

M8 is awaiting owner approval. The demo was rebuilt in place with the M8 images on 2026-12-11 (volumes kept).

## Manual demo review

Sign in to [the loopback demo](http://127.0.0.1:3000) as the global administrator to land on **Network dashboard**. Open a tenant overview for its counts, try the header search, open **Regions → eu868**, and open a gateway or device for the Metrics and live tabs. The demo has no radio traffic, so live views show only what ChirpStack retained and metrics are empty; the empty states say so.

## Limits

Frames and events from physical gateways and radio devices were not exercised: stream evidence uses a synthetic loopback UDP packet to the disposable lab bridge. Upstream authorizes a stream once at open, so access lost mid-stream is noticed at the next 30 s re-check. Stream limits are held per API process. Tenant summaries count devices in every application, including ones a member cannot open; only counts are shown. Pinned `key:value` search widens results, so it is not offered. No telemetry is stored and no MQTT data is ingested.

## Approval

The owner approved M8 and ADRs 063–066 on 2026-12-11 after the hosted Linux amd64 Foundation passed on `e1cda40` (run 48693755189) and on `797645a` (run 48694406673). PR #9 is squash-merged into `main` with the owner's GitHub noreply identity.
