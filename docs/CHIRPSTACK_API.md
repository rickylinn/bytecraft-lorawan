# ChirpStack API integration and parity baseline

## Verified baseline

| Item | Pin and evidence |
|---|---|
| ChirpStack release | [v4.20.2](https://github.com/chirpstack/chirpstack/releases/tag/v4.20.2), annotated tag object `872f9e7a02c37f2fe0a30e50d9b9015e4f0382bf`, [source commit](https://github.com/chirpstack/chirpstack/tree/fbdd5bf76b67807670a0240b11bffc7034ac09d5) `fbdd5bf76b67807670a0240b11bffc7034ac09d5`. OCI source/revision/version labels match. |
| Source archive | GitHub codeload tarball at the full commit, SHA-256 `2e6dfbf6ed4a92ce4f96b38d7f91ab1e2655adb0021abcae946f816f87dd4b8a`. |
| OCI index | `chirpstack/chirpstack:4.20.2@sha256:8dc272e14f323c1cbc437a3fda2eff6a130bea060db9eb906d3a5bbdba772f74`. The owner reported the digest after a Terminal pull. Independent local image inspection and Docker Hub manifest inspection both returned this digest. The existing local image was reused. |
| Platform | Docker Desktop `desktop-linux`, Linux arm64 local image. Registry platform manifests are arm64 `sha256:6df180edc4f03806d85a8acb861851cf5b6ab49f8d7444958d1c9f16d7174dba` and amd64 `sha256:d9d4ce77f54888f5255dfc6a1aacbd0d3fca5a33e5dc3cab12d54ba4a7dd0c96`. Linux amd64 runtime remains pending. |
| Protobuf | [20 upstream files and SHA-256 hashes](CHIRPSTACK_PROTO.sha256) under `api/proto`, including release-vendored Google API annotations and HTTP options. Manifest SHA-256 `ad22789c0764e1fc60e0d53f85cbd347efa6b433a4e1c2fbef171687917b12fc`. The compiler supplies Google well-known types. The API descriptor set with imports has SHA-256 `d29bd345002becbfa0d8871e02f0050ea91b5a4b83582f73731a112db217dd64`. |
| Compose reference | [Official ChirpStack Docker example](https://github.com/chirpstack/chirpstack-docker/blob/91a7826adfc52beb3c0624adeaa8049a4645bd3a/docker-compose.yml) at commit `91a7826adfc52beb3c0624adeaa8049a4645bd3a` and [release source development example](https://github.com/chirpstack/chirpstack/blob/fbdd5bf76b67807670a0240b11bffc7034ac09d5/docker-compose.yml). The source release example establishes the PostgreSQL 18 and Redis 8 families. The Bytecraft fixture pins the tested images by digest. |

## Exact source and client verification

M0 generated and type-checked native clients in a temporary directory. M1 will integrate the generated clients into the reusable workspace adapter. Retain upstream notices and the [upstream license](https://github.com/chirpstack/chirpstack/blob/fbdd5bf76b67807670a0240b11bffc7034ac09d5/LICENSE) when vendoring the official definitions. The M0 repository records hashes and links for the source.

Using the extracted release archive, run the following from `api/proto` with the repository checksum manifest path, `protoc 36.2` and the `protoc-gen-ts_proto` binary from `ts-proto 2.24.3`. The output directory must exist.

```sh
shasum -a 256 -c /path/to/bytecraft-lorawan/docs/CHIRPSTACK_PROTO.sha256
protoc -I . --include_imports --descriptor_set_out=/tmp/bytecraft-chirpstack.pb api/*.proto
protoc -I . \
  --plugin=protoc-gen-ts_proto=/path/to/node_modules/.bin/protoc-gen-ts_proto \
  --ts_proto_out=/path/to/generated \
  --ts_proto_opt=outputServices=grpc-js,forceLong=string,esModuleInterop=true,importSuffix=.js \
  api/*.proto
```

Generation produced 17 TypeScript files. The compiler emitted one upstream unused-import warning in `api/fuota.proto`. The files compiled under TypeScript 6.0.3 in Node16 module mode with `@grpc/grpc-js` 1.14.7, `@bufbuild/protobuf` 2.17.0 and `@types/node` 24.19.4. `forceLong=string` preserves the range of 64-bit fields. Two clean generations yielded byte-identical output. The SHA-256 of the sorted generated-file SHA-256 manifest is `e820ccd48cfcc3641b72814d7701cd6f4a063bffed3fcce22e093a4060967e25`. Repeat these comparisons before any version change.

## Native gRPC fixture results

On the [disposable digest-pinned Linux arm64 stack](../infra/chirpstack-baseline/README.md), `chirpstack --version` reported 4.20.2. Companion binaries reported PostgreSQL 18.7, Redis 8.12.2 and Mosquitto 2.1.4. Chromium reached the upstream login form without entering credentials. The optional Gateway Bridge candidate is `chirpstack/chirpstack-gateway-bridge:4.1.2@sha256:cc820a195e739fa653c6d7fd403abe73b9b0c79b5dd4ab0f4bf9c6443470121b`, registry-verified and pending runtime validation. With generated clients, native gRPC plaintext over loopback and a five-second deadline, the runtime returned:

| Call | Observed result |
|---|---|
| `InternalService.Settings` | Anonymous OK. |
| `InternalService.Profile`, `InternalService.GetVersion`, `TenantService.List` | Anonymous UNAUTHENTICATED. |
| `InternalService.Login` | Invalid synthetic identity UNAUTHENTICATED. |
| `InternalService.Login`, `InternalService.Profile`, `InternalService.GetVersion`, `TenantService.List` | Disposable upstream administrator succeeded with its own user JWT. Version was 4.20.2. The credential stayed in process memory and no secret-bearing values were logged. |

This sample established baseline reachability, generated request/response encoding, and both public and protected handling.

### M1 runtime results (2026-12-10, v4.20.2 digest `8dc272e1…`, Linux arm64 containers)

`sh infra/scripts/test-stack.sh` seeds two tenants through the official services and logs in eight distinct users. Observed behavior:

- Each user's own Login JWT authenticates Internal, Gateway, Application, Device and DeviceProfile RPCs. Profile returns the tenant flags, application links (with `isReadOnly` and timestamps) and device-profile links.
- A valid user without permission, a foreign tenant ID, a foreign gateway EUI, a foreign application or device, and an unassigned profile all return **UNAUTHENTICATED with an empty message**, not PERMISSION_DENIED. Missing, forged and expired tokens return UNAUTHENTICATED with a reason. A deactivated user gets an empty UNAUTHENTICATED from every call, including Profile. Bytecraft maps the empty case on resource calls to `ACCESS_DENIED` and keeps Profile as the session check (ADR 029). Existence of foreign resources is not disclosed.
- GetVersion is global-administrator only. Gateway updates need tenant or gateway admin; application updates need tenant admin, device admin or a writable application link; a device-profile link grants update on that profile only.
- TLS through a private-CA gRPC ingress preserves per-user permissions; unknown CA and hostname mismatch fail as `UPSTREAM_UNAVAILABLE`.

## Internal API and release-specific risks

- `InternalService` is version-dependent. Isolate login, profile, settings, dashboards, search, region metadata, keys and diagnostics behind adapter interfaces and record the upstream version used in compatibility tests.
- The tagged [authentication interceptor](https://github.com/chirpstack/chirpstack/blob/fbdd5bf76b67807670a0240b11bffc7034ac09d5/chirpstack/src/api/auth/mod.rs) accepts `authorization: Bearer …` and separates user identities from API keys. Tagged [JWT claims](https://github.com/chirpstack/chirpstack/blob/fbdd5bf76b67807670a0240b11bffc7034ac09d5/chirpstack/src/api/auth/claims.rs) set a one-day user expiry. Bytecraft must apply its own shorter lifetime and clear its session on logout. Upstream UI [logout](https://github.com/chirpstack/chirpstack/blob/fbdd5bf76b67807670a0240b11bffc7034ac09d5/ui/src/stores/SessionStore.ts#L75) clears local state. A Logout RPC is absent from the release proto.
- `ProfileResponse` carries tenant flags, application access with read-only state and device-profile assignments. Tenant membership controls can configure scoped access. Preserve those identities and verify differing scopes against the actual RPC validators. Existing generic “tenant read-only” assumptions are insufficient.
- Federated callbacks, external integration effects, certificate issuance, diagnostics streams and RF operations require configuration or later lab evidence. They remain source-mapped.
- The sole pinned upstream today is v4.20.2. Use native TLS for remote upstreams. Keep exact request/response semantics and access checks tied to [the action inventory](CHIRPSTACK_PARITY.md).

## Coverage by feature

The [action inventory](CHIRPSTACK_PARITY.md) is the source-level M0 matrix. It maps 90 route entries, 153 UI-linked methods and two explicitly specified API-only actions. RPC names, request/response messages, server access validators, proposed Bytecraft routes and test groups are recorded for each. The feature-level requirements below preserve the Phase 1 scope.

| Req | Pinned upstream service | Coverage | Milestone |
|---|---|---|---|
| F01 | InternalService, UserService | Login, Profile, Settings; password changes; configured OIDC/OAuth2 flows | M2 |
| F02 | TenantService | List, Get, Create, Update, Delete | M3 |
| F03 | UserService, TenantService | Global user and password operations; tenant user list/add/update/remove | M3 |
| F04 | InternalService | ListApiKeys, CreateApiKey, DeleteApiKey and scope | M3 |
| F05 | GatewayService | List, Get, Create, Update, Delete; gateway cert and configuration actions | M4 |
| F06 | GatewayService, InternalService | Metrics, region-related data, StreamGatewayFrames | M4/M8 |
| F07 | DeviceProfileService | Profile CRUD, ADR/region selectable parameters, codec, measurements, class settings | M5 |
| F08 | DeviceProfileService | Vendor, device and global profiles; copy/select and lifecycle controls where the tagged UI exposes them | M5 |
| F09 | ApplicationService | List, Get, Create, Update, Delete, tags | M6 |
| F10 | ApplicationService | Integration list, type-specific create/get/update/delete and certificate actions | M6 |
| F11 | DeviceService | List, Get, Create, Update, Delete, supported bulk operations | M7 |
| F12 | DeviceService | CreateKeys, GetKeys, UpdateKeys, DeleteKeys, Activate, GetActivation, Deactivate, GetRandomDevAddr, FlushDevNonces. Deactivate and DeleteKeys are specified API-only actions. | M7 |
| F13 | DeviceService | Enqueue, queue list/flush and other baseline operations | M7 |
| F14 | DeviceService, InternalService | GetMetrics, GetLinkMetrics, StreamDeviceFrames, device event stream | M8 |
| F15 | MulticastGroupService | CRUD; add/remove device and gateway; queue operations | M9 |
| F16 | RelayService | Relay list and attached-device operations | M9 |
| F17 | InternalService | GetDevicesSummary, GetGatewaysSummary, GlobalSearch; scope and availability | M8 |
| F18 | InternalService and release-specific services | Settings, regions, ADR algorithms, enabled capabilities | M2/M5/M8 |
| F19 | all feature services | Pagination, auth errors, validation, safe state, UI | all |
| F21 | release-specific | FUOTA deployments and jobs, relay gateways, duty-cycle metrics and scoped application/profile roles | M0 source discovery, M4/M8/M9 implementation |

## Required adapter mechanics

- Channel singleton per configured endpoint per process; per-RPC metadata created fresh for each session. No shared mutable token.
- TLS with normal hostname/trust validation by default for remote endpoints. For bundled trusted internal network, plaintext requires explicit config, not an insecure silent fallback. Do not log metadata.
- Map request DTO to exact typed proto; avoid loosely typed string method dispatch. Validate enums and 64-bit integer widths; handle decimal strings for values outside JS safe integer. Encode bytes to base64 on API boundary; hex input is validated and normalized. Timestamp ISO 8601 UTC. Preserve missing vs zero where meaningful.
- Initial proposed deadline: 5 s list/get; 10 s mutations; configurable bounded limits. Streams separate deadlines/heartbeat rules. Retry at most once for safe reads on transient unavailability within overall deadline; no mutation retry; cancellation propagated. Do not retry auth/validation errors.
- List responses respect limit/offset and returned total count; never assume exact total from page length. Explain unsupported sorting. Avoid N+1 calls; cache only safe short-lived metadata scoped by user/context.
- Maintain stable error codes and sanitized detail; redact protobuf messages containing credentials. If incomplete response indicates unknown status, surface unknown and re-read.
- Handle gRPC streaming backpressure: one stream per approved resource view; cap per-session/global concurrency and per-client buffered events, heartbeat, cancel on disconnect/permission loss and bounded reconnect; no persistent replay guarantee.
- When a full-resource update requires fetching the original object, preserve fields not edited. Do not silently drop new enum values/unknown fields; block unsafe edits when version mismatches.
- Separate cluster/transport health from session authorization. A failed unauthorized protected call is not proof that upstream is unhealthy.

## Authentication investigation for M1

Official external API auth uses API tokens. The upstream internal proto includes Login and Profile plus configured federated login routines. M1 must prove that the returned user credential can authenticate the necessary native gRPC methods and that the server enforces its own permissions for each role. Investigate API key creation and revocation, expiry semantics, logout and password changes. Record findings in decisions and matrix. If user-token reuse, federation or any workflow is not supported on the selected deployment, owner must approve alternative architecture or reduced coverage. No credential forging.

## Matrix state convention

Planned → Mapped (exact tag and proto checked) → Implemented (UI + API) → Verified (real RPC, end-to-end tests, permissions); or Blocked / Not applicable / Owner-approved exception. Store test IDs, command output location, exact version, identity role and date for Verified. Maintain regression when changing upstream versions.
