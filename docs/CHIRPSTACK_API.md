# ChirpStack API integration and parity baseline

## 1. Upstream references (consulted 2026-12-10)

- [Official gRPC guide](https://www.chirpstack.io/docs/chirpstack/api/grpc.html)
- [v4 API changes](https://www.chirpstack.io/docs/v4-breaking-changes.html)
- [Upstream API proto directory at candidate v4.20.2](https://github.com/chirpstack/chirpstack/tree/v4.20.2/api/proto/api)
- [InternalService definitions at candidate v4.20.2](https://github.com/chirpstack/chirpstack/blob/v4.20.2/api/proto/api/internal.proto)
- [DeviceService definitions at candidate v4.20.2](https://github.com/chirpstack/chirpstack/blob/v4.20.2/api/proto/api/device.proto)
- [Upstream UI source at candidate v4.20.2](https://github.com/chirpstack/chirpstack/tree/v4.20.2/ui)
- [Tenant model](https://www.chirpstack.io/docs/chirpstack/use/tenants.html)
- [Device profiles](https://www.chirpstack.io/docs/chirpstack/use/device-profiles.html)
- [Devices](https://www.chirpstack.io/docs/chirpstack/use/devices.html)
- [Device-profile templates](https://www.chirpstack.io/docs/chirpstack/use/device-profile-templates.html)
- [Docker example](https://github.com/chirpstack/chirpstack-docker)

These release-tag links refer to the **proposed** baseline below. They do not constitute a completed source inventory or compatibility proof. Native gRPC uses per-call authorization metadata with a bearer credential; upstream browser UI uses gRPC-Web, while Bytecraft uses backend native gRPC. InternalService is explicitly an internal interface and is not assumed stable.

## 1.1 M0 candidate baseline (not owner-approved or runtime-verified)

| Item | Candidate | Evidence / status |
|---|---|---|
| ChirpStack release | `v4.20.2`, source commit `fbdd5bf` | [Official release](https://github.com/chirpstack/chirpstack/releases/tag/v4.20.2), released 2026-11-26. Candidate only; owner approval pending. |
| Container | `chirpstack/chirpstack:4.20.2` | [Official image tags](https://hub.docker.com/r/chirpstack/chirpstack/tags). Registry manifest digest not captured: local Docker Hub DNS lookup failed. Do not use the tag alone in a production asset. |
| Proto source | `api/proto/api` at `v4.20.2` | Immutable source path linked above. File checksums and imported dependency versions not captured; source could not be fetched in this environment. |
| Generated client | Undecided | Must be selected after exact proto/dependency checks and validated against the real release. |
| Platform | Undetermined | Docker CLI version is available, but daemon OS/architecture was not inspected; actual pull/build evidence is pending. |

This is a proposed M0 baseline to make the approval decision concrete. The release source is available in the browser, but exact OCI digests, proto checksums, generated-client reproducibility, visible UI action mapping, role behavior, and upstream RPC behavior remain unverified. No parity row below is Verified.

## 2. Compatibility proof before feature work

M0/M1 must record: exact server image version/digest, upstream release tag/commit, proto path and checksum, generated client tool/version/options, dependent proto versions, supported transport modes, actual authentication method/credential lifetime, role flags, and behavior of each required internal endpoint. Test on the real pinned Docker stack, and separately against an owner-approved existing test server if available. No production writes.

Inspect release UI navigation and actions by role; inventory actual RPC mapping by reading tagged UI stores and proto definitions. Include route, control/action, message and field constraints, authorization, data presentation, failure behavior and test links. If release differs from this draft, update matrix before proceeding, and ask owner to approve significant gaps. If package lacks InternalService, generate client from exact upstream proto or use documented supported alternative; do not switch to a privileged API token or DB access.

## 3. Initial coverage matrix

All rows are **Planned / not runtime-verified**. RPC names/services below remain discovery candidates; the tagged UI has not yet been inspected action by action. M0 action inventory is therefore incomplete. Before M0 can pass, expand every visible UI action into its own row with exact request/response fields, role, Bytecraft HTTP route, milestone and test evidence. Do not claim parity from this initial table alone.

| Req | Candidate upstream service | Coverage to inventory | Milestone |
|---|---|---|---|
| F01 | InternalService, UserService | Login, Profile, Settings; password changes; configured OIDC/OAuth2 flows | M2 |
| F02 | TenantService | List, Get, Create, Update, Delete | M3 |
| F03 | UserService, TenantService | Global user and password operations; tenant user list/add/update/remove | M3 |
| F04 | InternalService | ListApiKeys, CreateApiKey, DeleteApiKey and scope | M3 |
| F05 | GatewayService | List, Get, Create, Update, Delete; gateway cert and configuration actions | M4 |
| F06 | GatewayService, InternalService | Metrics, region-related data, StreamGatewayFrames | M4/M8 |
| F07 | DeviceProfileService | Profile CRUD, ADR/region selectable parameters, codec, measurements, class settings | M5 |
| F08 | DeviceProfileTemplateService and release-specific global profile services | List, Get, Create, Update, Delete where allowed; template application/global profile selection | M5 |
| F09 | ApplicationService | List, Get, Create, Update, Delete, tags | M6 |
| F10 | ApplicationService | Integration list, type-specific create/get/update/delete and certificate actions | M6 |
| F11 | DeviceService | List, Get, Create, Update, Delete, supported bulk operations | M7 |
| F12 | DeviceService | CreateKeys, GetKeys, UpdateKeys, DeleteKeys, Activate, GetActivation, Deactivate, GetRandomDevAddr, FlushDevNonces | M7 |
| F13 | DeviceService | Enqueue, queue list/flush and other baseline operations | M7 |
| F14 | DeviceService, InternalService | GetMetrics, GetLinkMetrics, StreamDeviceFrames, device event stream | M8 |
| F15 | MulticastGroupService | CRUD; add/remove device and gateway; queue operations | M9 |
| F16 | RelayService | Relay list and attached-device operations | M9 |
| F17 | InternalService | GetDevicesSummary, GetGatewaysSummary, GlobalSearch; scope and availability | M8 |
| F18 | InternalService and release-specific services | Settings, regions, ADR algorithms, enabled capabilities | M2/M5/M8 |
| F19 | all feature services | Pagination, auth errors, validation, safe state, UI | all |
| F21 | release-specific | Newly found UI workflows; expand list before M2 | M0, then appropriate milestone |

## 3.1 Tagged UI navigation observed (partial, 2026-12-10)

Sources inspected at the immutable `v4.20.2` tag: [App.tsx](https://raw.githubusercontent.com/chirpstack/chirpstack/v4.20.2/ui/src/App.tsx), [Menu.tsx](https://raw.githubusercontent.com/chirpstack/chirpstack/v4.20.2/ui/src/components/Menu.tsx), and [DeviceForm.tsx](https://raw.githubusercontent.com/chirpstack/chirpstack/v4.20.2/ui/src/views/devices/DeviceForm.tsx).

| Visible area / route | Actions or controls observed | UI visibility condition | RPC and authorization status |
|---|---|---|---|
| `/login` | Login view | Public route | Exact auth calls and credential behavior not inspected. |
| `/dashboard` | Network-server dashboard | `SessionStore.isAdmin()` menu branch | Dashboard data calls/fields and role enforcement not inspected. |
| `/tenants`, `/tenants/create`, `/tenants/:tenantId/*` | Tenant list/create and nested tenant pages | Global menu is admin-only; tenant routes reached from tenant selection | Nested route/action inventory and exact methods not inspected. |
| `/users`, `/users/create`, `/users/:userId`, `/users/:userId/password` | User list/create/edit/password-change routes | Global menu is admin-only | Exact methods, field constraints and role matrix not inspected. |
| `/api-keys`, `/api-keys/create` | Global API key list/create routes | Global menu is admin-only | Secret reveal and exact API behavior not inspected. |
| `/device-profiles/vendors`, `/device-profiles/vendors/:vendorId/*` | Global device-profile vendor/template area | Global menu is admin-only | Nested actions and version-specific service mapping not inspected. |
| `/regions`, `/regions/:id` | Region list/detail | Shown in both admin and non-admin network-server menu branches | Data source and role enforcement not inspected. |
| Tenant menu | Dashboard, users, API keys, device profiles, gateways, gateway mesh/relays, applications | Rendered when a tenant ID is selected; this is UI visibility, not proof of API authorization | Nested pages and role-specific access were not inspected. |
| Device form (nested route not yet mapped) | Name, description, DevEUI, JoinEUI, device profile, disabled state, frame-counter validation toggle, tags, variables; QR scan can populate identifiers/profile | Form supports a disabled mode; exact role conditions for that mode not inspected | Form invokes `DeviceProfileStore.getByProfileId` with `GetDeviceProfileByProfileIdRequest`; underlying RPC mapping and authorization not inspected. |

This is a partial route/navigation inventory, not the required complete action-level parity matrix. It omits nested tenant/application/gateway/device routes, forms and action buttons, all request/response schemas, failure handling, and runtime role results. UI menu visibility is not an authorization boundary; direct API calls and upstream permissions still require real-stack verification. No parity rows are marked Verified.

## 4. Required adapter mechanics

- Channel singleton per configured endpoint per process; per-RPC metadata created fresh for each session. No shared mutable token.
- TLS with normal hostname/trust validation by default for remote endpoints. For bundled trusted internal network, plaintext requires explicit config, not an insecure silent fallback. Do not log metadata.
- Map request DTO to exact typed proto; avoid loosely typed string method dispatch. Validate enums and 64-bit integer widths; handle decimal strings for values outside JS safe integer. Encode bytes to base64 on API boundary; hex input is validated and normalized. Timestamp ISO 8601 UTC. Preserve missing vs zero where meaningful.
- Initial proposed deadline: 5 s list/get; 10 s mutations; configurable bounded limits. Streams separate deadlines/heartbeat rules. Retry at most once for safe reads on transient unavailability within overall deadline; no mutation retry; cancellation propagated. Do not retry auth/validation errors.
- List responses respect limit/offset and returned total count; never assume exact total from page length. Explain unsupported sorting. Avoid N+1 calls; cache only safe short-lived metadata scoped by user/context.
- Maintain stable error codes and sanitized detail; redact protobuf messages containing credentials. If incomplete response indicates unknown status, surface unknown and re-read.
- Handle gRPC streaming backpressure: one stream per approved resource view; cap per-session/global concurrency and per-client buffered events, heartbeat, cancel on disconnect/permission loss and bounded reconnect; no persistent replay guarantee.
- When a full-resource update requires fetching the original object, preserve fields not edited. Do not silently drop new enum values/unknown fields; block unsafe edits when version mismatches.
- Separate cluster/transport health from session authorization. A failed unauthorized protected call is not proof that upstream is unhealthy.

## 5. Authentication investigation

Official external API auth uses API tokens. The upstream internal proto includes Login and Profile plus configured federated login routines. M1 must prove that the returned user credential can authenticate the necessary native gRPC methods and that the server enforces its own permissions for each role. Investigate API key creation and revocation, expiry semantics, logout and password changes. Record findings in decisions and matrix. If user-token reuse, federation or any workflow is not supported on the selected deployment, owner must approve alternative architecture or reduced coverage. No credential forging.

## 6. Matrix state convention

Planned → Mapped (exact tag and proto checked) → Implemented (UI + API) → Verified (real RPC, end-to-end tests, permissions); or Blocked / Not applicable / Owner-approved exception. Store test IDs, command output location, exact version, identity role and date for Verified. Maintain regression when changing upstream versions.
