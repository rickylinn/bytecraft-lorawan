# M4 gateway management verification

Status: **Approved** by the owner on 2026-12-10, including ADRs 043–047, after a manual review of the running bundled deployment. GitHub CI (ubuntu-24.04, linux/amd64) run 48564251320 on `3d03cf3` passed the full suite. Physical gateway connectivity and real radio traffic remain pending for later hardware testing.

Scope: [MVP_PLAN](MVP_PLAN.md) M4 (F05 gateway management, F06 gateway diagnostics) against ChirpStack v4.20.2 (`fbdd5bf`, digest-pinned in `compose.yaml`). Every runtime result below comes from a disposable stack started by `sh infra/scripts/test-stack.sh`: real ChirpStack, PostgreSQL, Redis, Mosquitto and Gateway Bridge containers, random fixture identities and a throwaway gateway CA, all removed on exit. No physical gateway was contacted. Gateway IDs in the tests are random and never connect. Live frames are M8, relay gateways M9.

## Acceptance mapping (T06)

| Criterion | Evidence |
|---|---|
| Gateway CRUD and round-trip fields | Integration: tenant admin and gateway admin create, read, update and delete; name, description, location, tags, stats interval and downlink priority round-trip; reported metadata is not writable. Browser (bundled): a gateway admin registers a gateway with location and tags, edits it (clears the location, changes the stats interval) and deletes it after typing its ID. Unit: PATCH merges with the current gateway and `location: null` writes 0, 0, 0 (ADR 044). |
| Valid, invalid and duplicate EUI | Unit: empty, 15-digit, 17-digit, non-hex and separated IDs are 400 with no upstream call; upper case is normalised. Integration: upstream refuses malformed IDs but registers an empty ID as `0000000000000000` (ADR 043), so the BFF check is required; duplicates in the same or another tenant are INTERNAL upstream. Unit and browser: a visible duplicate is 409 before any write; an invisible one (another tenant) is 409 after the upstream INTERNAL, with no tenant revealed. |
| Search and pagination | Integration: case-insensitive name search (not ID), limit/offset with total count, ordering by name, ID and last seen, descending. Browser: 26 gateways page as 1–25 and 26–26, descending sort by name, search narrows to one. Unit: query bounds (limit 1–100, known order fields, boolean `desc`, no unknown parameters). |
| Gateway policy | Integration: a tenant without gateways and a full gateway quota are refused upstream (INVALID_ARGUMENT). Unit: the BFF names both before writing (400, `LIMIT_EXCEEDED`). The web hides "Add gateway" in a tenant that cannot have gateways. |
| Global administrator | Integration: creates and deletes in any tenant and can read any gateway by ID. Browser `@both`: every route for another tenant's gateway under this tenant's path is 404, and the page shows "Page not found" (ADR 043). |
| Tenant administrator | Integration: full gateway CRUD and certificates in their tenant; other tenant denied. Browser: pages and sorts the list and creates gateways through the API. |
| Gateway administrator | Integration: full gateway CRUD and certificates in their tenant only. Browser: the whole register, edit, certificate and delete flow. |
| Read-only user | Integration: a regular member and a device admin read gateways and metrics but are denied create, update, delete and certificates. Browser `@both`: no Add, Edit, Delete or certificate controls; `/gateways/new` shows Access denied; direct API writes are 403 from ChirpStack. |
| Cross-tenant rejection | Integration: members of A, including admins, cannot list, read, update, delete, read metrics of or create in tenant B; missing and foreign gateways are indistinguishable. Browser `@both`: tenant B's list is denied for a member of A and the reverse. |
| Status and last seen | Integration: a never-seen gateway is NEVER_SEEN with no last-seen time in List; Get has no state. Unit: detail state comes from the List item. Browser: "Never seen" with the bridge setup guidance (ADR 045). |
| Metrics and duty cycle | Integration: real GetMetrics/GetDutyCycleMetrics responses as members; zero values only for a gateway that never reported; foreign gateway denied. Unit: presets map to hour/day/month aggregation and exact windows; other ranges are 400. Browser: "packets per hour" / "per day" and "% per minute" units; "Nothing reported in this period." |
| Certificates and sensitive information | Integration: certificate `CN=<gateway ID>`, verified against the lab CA, matching private key, future expiry, a new key per call, never returned by Get; regular member denied. Unit: 501 unless enabled; `Cache-Control: no-store`; key absent from logs and from the detail response. Browser: one-time reveal, `no-store` response, key gone from the DOM after closing and absent from local and session storage; the key body is added to the stack's log secret scan (passed). |

## Commands and results (2026-12-10, macOS arm64, linux/arm64 images)

| Command | Result |
|---|---|
| `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build` | Passed |
| `pnpm test` | 70 passed (8 files) |
| GitHub CI | Run 48563497410 on `74cd1ba` (ubuntu-24.04, linux/amd64): full suite including `test-stack.sh` passed with the same totals (19 bundled + 12 standalone browser tests) |
| `pnpm test:e2e` | 2 passed (source smoke) |
| `pnpm audit --audit-level high` | No known vulnerabilities |
| `sh infra/scripts/test-stack.sh` | 23 integration tests (11 M1/M2 + 6 M3 + 6 M4), 19 bundled browser tests (6 admin, 8 auth, 5 gateways) and 12 standalone (TLS) `@both` browser tests, restart invalidation, identical images, Gateway Bridge listener, readiness recovery and log secret scan (including the issued gateway key) passed |

## Not covered in M4

- Live frame streaming (M8) and relay gateways (M9).
- Online status and non-zero metrics from a real gateway: no physical or simulated gateway was connected (owner approval required). The states and charts are tested with ChirpStack's real responses for a gateway that never reported.
- Bundled deployments do not enable certificates: the bundled Mosquitto has no TLS listener (ADR 046).
- The gateway list's search matches names only (upstream); there is no ID search.

## Earlier runs

The first stack run exposed the upstream empty-ID behaviour (the integration test expected a rejection; ADR 043 now records it). The second exposed a browser-test locator that matched the tenant breadcrumb (`lab-<tag>-a`) instead of the gateway (`lab-<tag>`); the match was made exact. Neither change touched product code.
