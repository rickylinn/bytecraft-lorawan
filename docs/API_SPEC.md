# ByteCraft API contract (proposed v1)

Expose private application JSON endpoints under /api/v1, same origin as SPA. The contract is not upstream REST. Use schema validation for params/query/body/response, generated OpenAPI and shared TypeScript types. Swagger UI restricted to development or explicitly authorized administration. No unrestricted gRPC proxy. RPC mapping is validated at M0/M1.

## Conventions

- Resource IDs: UUID strings, EUI lowercase 16 hex chars. Timestamps RFC3339 UTC. Decimal string for 64-bit values that exceed safe integer. Binary payloads use explicit base64 property or validated hex property; never ambiguous encoding.
- GET read-only. POST creation/actions. PATCH user-editable fields (server fetch/merge as required by upstream), DELETE removal; return 201 + resource ID on create, 200 for reads/changes, 204 on deletion, or documented upstream-constrained response. Mutations may return queued/pending status, never imply RF delivery.
- Lists query limit (default 25, max 100), offset (default 0), search, documented upstream filters. Return { items, totalCount, limit, offset }. Validate offset >=0 and limit within range. Use returned authoritative count. Unsupported query options return 400 or are omitted from UI.
- Error shape: { error: { code, message, requestId, fieldErrors? } }. Request ID is generated or validated (bounded) by API; response header X-Request-Id. Never return raw upstream error containing secret material.
- Bodies use camelCase and explicit field schemas per feature; reject unknown mutation fields to prevent mass assignment. All tenant paths validate object relationships, not merely claimed tenantId.
- API endpoints below are route families; expand exact endpoint schemas, request/response and status examples at each milestone before implementation.

## Implemented endpoints (M2–M9)

The authoritative schema is [openapi.json](openapi.json), generated from `packages/shared` and checked against the registered routes in CI.

| Route | Session | Success | Notable errors |
|---|---|---|---|
| `GET /auth/settings` | No | 200 `{ openIdConnect: { enabled }, oauth2: { enabled } }` | 503/504 upstream |
| `POST /auth/login` | No | 200 profile (as `/auth/me`) + session cookie | 400 body, 401 `INVALID_CREDENTIALS` (generic message), 403 origin, 415 non-JSON, 429 throttled, 503 session cap or upstream |
| `POST /auth/logout` | Optional (CSRF if present) | 204, cookie cleared | 403 origin/CSRF |
| `GET /auth/me` | Yes | 200 `{ user, tenants, applications, deviceProfiles, session: { csrfToken, idleExpiresAt, absoluteExpiresAt } }` | 401 |
| `POST /auth/password` | Yes + CSRF | 204 | 400 wrong current password or same password, 429 |
| `GET /tenants` | Yes | 200 `{ items, totalCount, limit, offset }`, upstream-filtered for non-admins | 400 query |
| `GET /tenants/:tenantId` | Yes | 200 tenant detail | 400 id, 403 `ACCESS_DENIED` (also for unknown IDs, ADR 029) |

### Administration (M3)

Every write needs the session and the CSRF header, runs once with the 10 s write deadline and is authorized by ChirpStack with the caller's own token. `T` = `/tenants/:tenantId`. Lists take `limit` (1–100, default 25) and `offset`.

| Route | Upstream RPCs | Success | Notable errors |
|---|---|---|---|
| `POST /tenants` | TenantService Create | 201 `{ id }` | 400 body (name, limits 0–2147483647, DevAddr prefix `8hex/len`), 403 non-admin |
| `PATCH T` | Get, Update, Get (ADR 038) | 200 tenant detail | 400 empty patch, 403 |
| `DELETE T` | Delete | 204 | 403 |
| `GET T/users` | TenantService ListUsers | 200 page of members | 403 |
| `POST T/users` | Profile, application/device-profile lists, ListUsers, AddUser (ADR 036/037) | 204 | 400 foreign link, 403 not tenant admin (no upstream lookup), 404 unknown email, 409 already a member |
| `GET/PATCH/DELETE T/users/:userId` | GetUser; Get, Update, Get; DeleteUser | 200 member detail without application links / 204 | 400 foreign or duplicate link; 428 `PRECONDITION_FAILED` unless PATCH carries the complete `applications` list and `replaceApplications: true` (every update replaces assignments, ADR 042); 403 |
| `GET /users` | UserService List | 200 page | 403 non-admin |
| `POST /users` | List, Create | 201 `{ id }` | 400 email or password (8–128 bytes, ADR 040), 409 email taken |
| `GET/PATCH/DELETE /users/:userId` | Get; Get, List, Update, Get; Delete | 200 / 204 | 400 self-lockout (ADR 039), 409 email taken |
| `POST /users/:userId/password` | UpdatePassword | 204 | 400 own account (use `/auth/password`) |
| `GET/POST /api-keys`, `DELETE /api-keys/:keyId` | InternalService ListApiKeys, CreateApiKey, DeleteApiKey (global keys) | 200 page / 201 `{ id, token }` once / 204 | 403 non-admin, 404 key not in scope |
| `GET/POST T/api-keys`, `DELETE T/api-keys/:keyId` | Same, tenant-scoped | as above | 403 not a tenant admin for writes, 404 key not in this tenant |
| `GET T/applications`, `GET T/device-profiles` | ApplicationService List, DeviceProfileService List | 200 pages including `id` and `name`, with `search` | 403 |

### Gateways (M4)

`G` = `/tenants/:tenantId/gateways/:gatewayId`, where `gatewayId` is 16 hex digits (either case, normalised to lower case). Every route under `G` first loads the gateway as the user and answers 404 when it belongs to another tenant (ADR 043). Missing and foreign gateways are otherwise 403, as upstream reports them (ADR 029).

| Route | Upstream RPCs | Success | Notable errors |
|---|---|---|---|
| `GET T/gateways` | GatewayService List | 200 page of `{ gatewayId, name, description, state, lastSeenAt, location, createdAt, updatedAt }`; `search` (name), `orderBy` `name`/`gatewayId`/`lastSeenAt`, `desc` | 400 query, 403 not a member |
| `POST T/gateways` | TenantService Get, List (count), Get, Create | 201 `{ gatewayId }` | 400 ID/body, tenant cannot have gateways, `LIMIT_EXCEEDED` gateway limit; 403 not a global, tenant or gateway administrator; 409 ID already registered (ADR 043) |
| `GET G` | Get, List (state) | 200 detail with `tenantId`, `tags`, read-only `metadata`, `statsInterval`, `downlinkPriority`, `certificates` | 403, 404 other tenant |
| `PATCH G` | Get, Update, Get, List | 200 detail; fields merged (ADR 038); `location: null` clears it (ADR 044) | 400 empty or unknown field (`metadata`, `tenantId`), 403 |
| `DELETE G` | Get, Delete | 204 | 403 |
| `GET G/metrics?range=24h\|31d\|1y` | Get, GetMetrics | 200 `{ range, aggregation: hour\|day\|month, start, end, rxPackets, txPackets, rx/txPacketsPerFrequency, rx/txPacketsPerDataRate, txPacketsPerStatus }`, each `{ name, kind, timestamps, datasets: [{ label, data }] }` | 400 other range or parameter (ADR 045) |
| `GET G/duty-cycle-metrics` | Get, GetDutyCycleMetrics | 200 `{ start, end, maxLoadPercentage, windowPercentage }`, last hour per minute | 403 |
| `POST G/certificate` | Get, GenerateClientCertificate | 200 `{ tlsCert, tlsKey, caCert, expiresAt }`, `Cache-Control: no-store`, returned once and never logged (ADR 046) | 501 `UNSUPPORTED_CAPABILITY` unless `BYTECRAFT_GATEWAY_CERTIFICATES=true`; 403 not a gateway administrator |

Live frames (`G/frames/stream`) are documented with the M8 routes below.

### Device profiles (M5)

`P` = `/tenants/:tenantId/device-profiles/:profileId`, `L` = `/global-device-profiles`, `V` = `/profile-vendors/:vendorId`. Every route under `P` or `L/:profileId` first loads the profile as the user and answers 404 when its owner differs from the path (ADR 048). Bodies use the proto field names in camelCase and enum names (`EU868`, `LORAWAN_1_0_3`, `RP002_1_0_3`, `JS`, …); the complete schema is in [openapi.json](openapi.json). Create, copy and PATCH accept up to 1 MiB (codec scripts up to 256 KiB, ADR 049).

| Route | Upstream RPCs | Success | Notable errors |
|---|---|---|---|
| `GET T/device-profiles` | DeviceProfileService List (`tenant_only`) | 200 page of `{ id, name, region, macVersion, regParamsRevision, supportsOtaa, supportsClassB, supportsClassC, vendor/device names, firmwareVersion, createdAt, updatedAt }`; `search` | 403 not a member |
| `POST T/device-profiles` | Create | 201 `{ id }` | 400 body (every editable field required, strict), 403 not a global, tenant or device administrator, 413 |
| `POST T/device-profiles/copy` | Get (global), Create | 201 `{ id }`; body `{ globalProfileId, name? }` (ADR 050) | 404 not a global profile, 403 |
| `GET P` | Get | 200 every editable field plus `id`, `tenantId`, read-only `deviceId`/`firmwareVersion` (catalog link), timestamps | 403, 404 other owner |
| `PATCH P` | Get, Update, Get | 200 detail; only sent fields change, the rest are written back as stored (ADR 049) | 400 empty or unknown field (`deviceId`, `tenantId`), 403 (including a link-scoped member on another profile) |
| `DELETE P` | Get, Delete | 204; ChirpStack also deletes the profile's devices (ADR 052) | 403 (link-scoped members cannot delete) |
| `GET L` | List (`global_only`, optional `deviceId`) | 200 page; `search` also matches vendor and device names | 400 query |
| `POST L`, `PATCH L/:profileId`, `DELETE L/:profileId` | Create / Get, Update / Get, Delete | as for `P` | 403 unless global administrator |
| `GET L/:profileId` | Get | 200 detail | 404 tenant profile |
| `GET L/by-vendor-profile?vendorId=&vendorProfileId=` | GetByProfileId | 200 detail | 404/403 unknown |
| `GET /profile-vendors`, `GET V` | ListVendors, GetVendor | 200 page / `{ id, name, vendorId, ouis, metadata, createdAt, updatedAt }` | — |
| `GET V/devices`, `GET V/devices/:deviceId` | ListDevices, GetDevice | 200 page / `{ id, vendorId, name, description, metadata, … }` | 404 device of another vendor |
| `DELETE V`, `DELETE V/devices/:deviceId` | DeleteVendor, (GetDevice) DeleteDevice | 204; cascades to global profiles and their devices (ADR 052) | 403 unless global administrator |
| `GET /metadata/adr-algorithms` | ListAdrAlgorithms | 200 `{ items: [{ id, name }] }` | — |
| `GET /metadata/regions`, `GET /metadata/regions/:regionConfigId` | InternalService ListRegions, GetRegion | 200 `{ items: [{ id, region, description }] }` / defaults (`rx1Delay`, `rx1DrOffset`, `rx2Dr`, `rx2Frequency`, `classBPingSlotDr`, `classBPingSlotFrequency`), `uplinkDataRates`, `uplinkChannels` | 400 id |

The former M3 option list `GET T/device-profiles` now returns the full summary page; its `id` and `name` are unchanged for the membership link picker.

### Applications and integrations (M6)

Let A be `/tenants/:tenantId/applications/:applicationId`. Every detail, usage and integration route checks application ownership as the session user.

| Route | Behavior |
|---|---|
| `GET/POST T/applications` | Paged name search and role-filtered results, or create with name, description and tags. |
| `GET/PATCH/DELETE A` | Detail with tags, timestamps and measurement keys. PATCH merges sent fields. DELETE returns 204 and cascades. |
| `GET A/usage` | Actual device profiles and tag values in use. |
| `GET A/integrations` | Configured kinds and MQTT certificate capability. |
| `GET/POST/PATCH/DELETE A/integrations/:kind` | Typed settings and credential presence. Creation is 201, duplicates are 409, deletion is 204. |
| `POST A/integrations/mqtt/certificate` | One-time PEM material with no-store. Requires write permission and certificate opt-in. |

Omitted PATCH fields preserve stored values. An HTTP headers object is the desired header set, with null preserving an existing value. Explicit empty strings clear optional InfluxDB credentials. Required credentials are removed by deleting the integration. [OpenAPI](openapi.json) · [M6 evidence](M6_VERIFICATION.md)

### Devices, activation and downlink queues (M7)

D is `A/devices/:devEui`, where DevEUI is 16 hexadecimal digits. The BFF resolves tenant and application ownership through the caller's JWT before using a device ID. A device move requires write access in both applications and stays within the tenant.

| Route | Behavior |
|---|---|
| `GET/POST A/devices` | Page and sort by name, DevEUI, last seen or profile name. Search uses the ChirpStack name filter. Filter by device profile and exact tag. Registration returns 201 with DevEUI. |
| `GET/PATCH/DELETE D` | Configuration and timestamps. PATCH preserves omitted fields. Variables accept set and remove operations. Detail returns variable names and presence. |
| `POST A/devices/bulk-state` | Enable or disable up to ten explicitly listed DevEUIs. Returns an outcome for each device. |
| `GET/POST/PATCH/DELETE D/keys` | Key presence, create, replace supplied keys and delete. |
| `POST D/keys/reveal` | Confirmed OTAA root-key reveal with upstream device read permission. |
| `GET/POST/DELETE D/activation` | Redacted session metadata, manual ABP activation and deactivation. |
| `POST D/activation/reveal` | Confirmed session-key reveal. Wrapped application keys stay with the external Join Server. |
| `POST D/random-dev-addr` | Generate a DevAddr using the device's tenant prefixes. |
| `POST D/reset-nonces` | Confirmed reset of stored join nonces. |
| `GET/POST/DELETE D/queue` | List upstream queue state, enqueue bytes or a codec object, or flush the queue. |
| `GET D/queue/next-frame-counter` | Read the current downlink frame-counter estimate for an encrypted payload. |
| `DELETE D/queue/:itemId` | Confirmed removal of a non-pending item with an exact UUID. |

Destructive actions and secret reveals require a JSON confirmation and session CSRF. ByteCraft sends each write once, with the user's JWT and the configured deadline. If the result is uncertain, refresh and reconcile resource state before trying again. ByteCraft keeps queue and acknowledgment states distinct. [OpenAPI](openapi.json)

### Monitoring, live views and search (M8)

| Route | Upstream RPCs | Behavior |
|---|---|---|
| `GET /dashboard/summary` | InternalService GetDevicesSummary, GetGatewaysSummary (`tenant_id` empty) | Server-wide counts; global administrators only, otherwise 403 (ADR 063). |
| `GET T/dashboard/summary` | Same, with `tenant_id` | Tenant-wide counts for any member, including applications they cannot open. `{ scope, devices: { active, inactive, neverSeen, dataRates[] }, gateways: { online, offline, neverSeen } }`. |
| `GET /search?q=&limit=` | InternalService GlobalSearch | 1–100 characters, 1–20 results (default 10). Upstream limits results to what the user may open; only tenant, application, device and gateway kinds are returned (ADR 065). |
| `GET /metadata/version` | InternalService GetVersion | Global administrators only (ADR 066). |
| `GET D/metrics?range=24h\|31d\|1y` | DeviceService Get, GetMetrics | Numeric profile measurements per period plus the last value of STRING measurements. |
| `GET D/link-metrics?range=24h\|31d\|1y` | DeviceService Get, GetLinkMetrics | Received uplinks, RSSI, SNR, uplinks by frequency and data rate, errors. |
| `GET G/frames/stream` | GatewayService Get, InternalService StreamGatewayFrames | Server-sent events (ADR 064). |
| `GET D/frames/stream`, `GET D/events/stream` | Application/Device Get, StreamDeviceFrames, StreamDeviceEvents | Server-sent events (ADR 064). |

A stream answers with JSON errors (400, 401, 403, 404, 429) before it opens. Once open it is `text/event-stream` with `item` events `{ id, time, description, properties, body, truncated }` and exactly one closing `end` event `{ reason }`, where reason is `expired`, `permission-lost`, `signed-out`, `upstream-closed`, `upstream-unavailable` or `server-shutdown`. ChirpStack replays its retained history when a stream opens. [OpenAPI](openapi.json) · [M8 evidence](M8_VERIFICATION.md)

### Multicast, relays and FUOTA (M9)

M is `A/multicast-groups/:groupId`, R is `A/relays/:relayDevEui` and F is `A/fuota-deployments/:deploymentId`. Each route loads the resource with the user's JWT and compares its application with the path first (404 otherwise).

| Route | Upstream RPCs | Behavior |
|---|---|---|
| `GET/POST A/multicast-groups`, `GET/PATCH/DELETE M` | MulticastGroupService List, Create, Get, Update, Delete | Detail never contains McNwkSKey/McAppSKey. PATCH merges into the current group under a per-group lock; keys are replaced only when supplied (ADR 067). |
| `POST M/keys/reveal` | Get | Confirmed, audited reveal with upstream group read access. |
| `GET/POST M/devices`, `DELETE M/devices/:devEui` | DeviceService List (`multicast_group_id`), AddDevice, RemoveDevice | Confirmed. The device must be in the group's application. |
| `GET/POST M/gateways`, `DELETE M/gateways/:gatewayId` | GatewayService List (`multicast_group_id`), AddGateway, RemoveGateway | Confirmed. The gateway must be in the group's tenant. |
| `GET/POST/DELETE M/queue` | ListQueue, Enqueue, FlushQueue | Hex or Base64 bytes, FPort 1–255, optional future expiry; returns the frame counter. Enqueue and flush need global, tenant or device administration upstream (ADR 070). |
| `GET A/relays`, `GET/POST R/devices`, `DELETE R/devices/:devEui` | RelayService List, ListDevices, AddDevice, RemoveDevice | Relay and relayed device are both checked against the path's application (ADR 068). |
| `GET T/relay-gateways`, `GET/PATCH/DELETE T/relay-gateways/:relayId` | GatewayService ListRelayGateways, GetRelayGateway, UpdateRelayGateway, DeleteRelayGateway | Relay ID is 8 hexadecimal digits. Detail state comes from the list and is null when it cannot be read. |
| `GET/POST A/fuota-deployments`, `GET/PATCH/DELETE F` | FuotaService ListDeployments, CreateDeployment, GetDeployment, UpdateDeployment, DeleteDeployment | Firmware is padded Base64 of at most 4,128,768 bytes (ADR 069); the route body limit follows. Reads return `payloadBytes` and `payloadSha256`, never the image. Updates after start return 409. |
| `POST F/start` | StartDeployment | Confirmed; a second start returns 409. |
| `GET/POST/DELETE F/devices`, `F/gateways` | ListDevices, AddDevices, RemoveDevices, ListGateways, AddGateways, RemoveGateways | 1–100 distinct identifiers per confirmed change. |
| `GET F/jobs` | ListJobs | The deployment's job timeline. |

[OpenAPI](openapi.json) · [M9 evidence](M9_VERIFICATION.md)

All unsafe requests need a same-origin `Origin` and JSON bodies (ADR 031). All `/api/v1` responses carry `Cache-Control: no-store` and `X-Request-Id`.

## Endpoint inventory

| Method | Route (relative to /api/v1) | Purpose |
|---|---|---|
| POST | /auth/login | Authenticate against ChirpStack, set cookie |
| POST | /auth/logout | Invalidate ByteCraft session, clear cookie |
| GET | /auth/me | Authenticated upstream profile + authorized tenant memberships |
| POST | /auth/password | Supported password workflow; self only unless admin route |
| GET | /auth/settings | Safe login capabilities, never secrets |
| GET/POST | /auth/federated/... | Version-supported callback/start only where enabled |
| GET/POST | /tenants | List / create tenant |
| GET/PATCH/DELETE | /tenants/:tenantId | Tenant detail / edit / delete |
| GET/POST | /users | Global user list/create |
| GET/PATCH/DELETE | /users/:userId | Global user detail/manage |
| POST | /users/:userId/password | Authorized password update/reset |
| GET/POST | /tenants/:tenantId/users | List / assign existing user |
| PATCH/DELETE | /tenants/:tenantId/users/:userId | Membership permissions / remove membership |
| GET/POST | /api-keys | Global key list/create |
| DELETE | /api-keys/:keyId | Revoke global key |
| GET/POST | /tenants/:tenantId/api-keys | Tenant key list/create |
| DELETE | /tenants/:tenantId/api-keys/:keyId | Revoke tenant key |
| GET/POST | /tenants/:tenantId/gateways | List/create |
| GET/PATCH/DELETE | /tenants/:tenantId/gateways/:gatewayId | Gateway detail/manage |
| GET | .../gateways/:gatewayId/metrics | Upstream metrics |
| GET | .../gateways/:gatewayId/frames/stream | Authorized SSE |
| POST | .../gateways/:gatewayId/certificate | Supported certificate operation |
| GET/POST | /tenants/:tenantId/device-profiles | Profile list/create |
| GET/PATCH/DELETE | .../device-profiles/:profileId | Profile detail/manage |
| GET/POST | /device-profile-templates | List/create if role permits |
| GET/PATCH/DELETE | /device-profile-templates/:templateId | Detail/manage |
| GET | /global-device-profiles | Browse if baseline provides separate global profiles |
| GET | /metadata/regions | Version-matched upstream region/config identifiers |
| GET | /metadata/adr-algorithms | Upstream options |
| GET/POST | /tenants/:tenantId/applications | Application list/create |
| GET/PATCH/DELETE | .../applications/:applicationId | Application detail/manage |
| GET | .../applications/:applicationId/integrations | Configured integrations |
| GET/POST/PATCH/DELETE | .../applications/:applicationId/integrations/:type | Allowlisted typed integration manage endpoints |
| POST | .../applications/:applicationId/integrations/:type/certificate | Supported certificate operation |
| GET/POST | .../applications/:applicationId/devices | Device list/create |
| GET/PATCH/DELETE | .../devices/:devEui | Device detail/manage |
| POST | .../applications/:applicationId/devices/bulk-state | Allowlisted upstream-supported bulk action, explicit IDs |
| GET/POST/PATCH/DELETE | .../devices/:devEui/keys | Authorized explicit sensitive operations |
| GET/POST/DELETE | .../devices/:devEui/activation | Read / activate / deactivate |
| POST | .../devices/:devEui/random-dev-addr | Generate upstream address |
| POST | .../devices/:devEui/reset-nonces | Confirmed nonce reset |
| GET/POST/DELETE | .../devices/:devEui/queue | List / enqueue / flush |
| GET | .../devices/:devEui/metrics | Decoded metrics |
| GET | .../devices/:devEui/link-metrics | Signal and network stats |
| GET | .../devices/:devEui/events/stream | SSE device events |
| GET | .../devices/:devEui/frames/stream | SSE radio frames |
| GET/POST | .../applications/:applicationId/multicast-groups | Group list/create |
| GET/PATCH/DELETE | .../multicast-groups/:groupId | Group detail/manage |
| POST | .../multicast-groups/:groupId/keys/reveal | Confirmed session-key reveal |
| GET/POST/DELETE | .../multicast-groups/:groupId/devices, .../gateways | Device/gateway membership |
| GET/POST/DELETE | .../multicast-groups/:groupId/queue | List/enqueue/flush |
| GET | .../applications/:applicationId/relays | List |
| GET/POST/DELETE | .../relays/:relayDevEui/devices/... | List/add/remove relayed devices |
| GET/PATCH/DELETE | /tenants/:tenantId/relay-gateways[/:relayId] | Relay (mesh) gateways |
| GET/POST | .../applications/:applicationId/fuota-deployments | FUOTA list/create |
| GET/PATCH/DELETE | .../fuota-deployments/:deploymentId | FUOTA detail/manage |
| POST | .../fuota-deployments/:deploymentId/start | Confirmed start |
| GET/POST/DELETE | .../fuota-deployments/:deploymentId/devices, .../gateways | FUOTA membership |
| GET | .../fuota-deployments/:deploymentId/jobs | Job timeline |
| GET | /dashboard/summary | Permission-scoped summary |
| GET | /search | Scope-aware global search |

Ellipses stand for complete tenant/application path from the preceding family, not literal paths. The [M0 action matrix](CHIRPSTACK_PARITY.md) records the proposed exact paths and version-specific additions. It supersedes candidate route families where release discovery changed a resource or a path, including vendor/device profile browsing and scoped FUOTA. Verify the route contract in the implementing milestone. Do not implement endpoints unsupported by baseline; record approved exceptions. Expose system liveness /health/live and readiness /health/ready separately with low-detail body.

## Examples (ByteCraft contract, not actual upstream message)

```http
GET /api/v1/tenants/86de573b-6d80-4f7d-b022-7a5784c5a60e/gateways?limit=25&offset=0
```
```json
{
  "items": [
    {"gatewayId":"0016c001f1231234","name":"Lab Gateway","lastSeenAt":null}
  ],
  "totalCount":1,
  "limit":25,
  "offset":0
}
```
Sample data for illustrating shapes only, not runtime fixtures. Response should omit unauthorized or sensitive details; optional lastSeenAt null represents unknown.

```json
{
  "error":{
    "code":"ACCESS_DENIED",
    "message":"You do not have permission to access this resource.",
    "requestId":"req-abc123"
  }
}
```

| gRPC status | HTTP | ByteCraft code |
|---|---:|---|
| INVALID_ARGUMENT / OUT_OF_RANGE | 400 | VALIDATION_ERROR |
| UNAUTHENTICATED | 401 | AUTH_REQUIRED |
| PERMISSION_DENIED | 403 or 404 when resource concealment required | ACCESS_DENIED / NOT_FOUND |
| NOT_FOUND | 404 | NOT_FOUND |
| ALREADY_EXISTS / ABORTED | 409 | CONFLICT |
| FAILED_PRECONDITION | 409 | PRECONDITION_FAILED |
| RESOURCE_EXHAUSTED | 429 | LIMIT_EXCEEDED |
| UNIMPLEMENTED | 501 | UNSUPPORTED_CAPABILITY |
| UNAVAILABLE | 503 | UPSTREAM_UNAVAILABLE |
| DEADLINE_EXCEEDED | 504 | UPSTREAM_TIMEOUT |
| INTERNAL / UNKNOWN / DATA_LOSS | 502 | UPSTREAM_ERROR |

Review error details before exposing field-level message. For mutation timeout, explicitly indicate uncertain result and advise checking current resource, not retrying automatically.

## Streaming

Implemented in M8 (ADR 064). GET, authenticated same-origin server-sent events after the BFF's ownership check; the upstream stream uses the user's own JWT. Typed `item` envelopes carry the upstream LogItem ID, time, description, properties and parsed JSON body; bodies over 64 KiB are not forwarded and are flagged `truncated`. Heartbeat comments every 15 seconds. The BFF re-checks scope and session every 30 seconds, ends a view immediately at sign-out, and closes it after 10 minutes. Limits: 4 views per session and 100 per API process (429 beyond). The browser keeps the newest 200 items, counts items pushed out of view and shows the gap, and reconnects with exponential backoff and jitter up to 30 s for expiry, upstream closure, outages and restarts, but never after a loss of access or sign-out. No fabricated history: what is shown is ChirpStack's own retained history and live items. Proxy buffering is off and responses are `no-store`; a client disconnect cancels the upstream stream at once. Bodies are passed as ChirpStack produces them; frames keep encrypted payloads encrypted and contain no session or root keys.

## OpenAPI and tests

Each milestone adds schemas, exact request/response examples, schema tests, role negative tests and upstream integration tests. Generate OpenAPI from actual route schemas; fail CI on undocumented route/contract drift. No query-string token or secret fields. Set Cache-Control: no-store on auth and protected sensitive responses.
