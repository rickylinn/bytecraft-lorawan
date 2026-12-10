# M1 gRPC and deployment verification

The runtime script was named `infra/scripts/test-m1.sh` during M1 and renamed to `infra/scripts/test-stack.sh` in M2, when the real-upstream browser suite joined it. Run IDs and results below were produced under the old name.

The fixture starts a disposable, digest-pinned ChirpStack v4.20.2 deployment and a separate standalone Bytecraft deployment. It uses generated secrets and loopback test ports. No physical gateways or devices are required.

## Run the checks

From the repository root with the pinned Node.js and pnpm versions, Docker Compose and OpenSSL:

```sh
pnpm install --frozen-lockfile
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
pnpm audit --audit-level high
sh infra/scripts/test-stack.sh
```

The last command builds the two image targets, uses both deployment modes, seeds synthetic resources through the official gRPC services and validates role boundaries. It uses a local TLS ingress with a generated CA, checks startup and readiness recovery, and removes its own containers and volumes. Login credentials and JWTs stay in test memory or temporary protected input files.

## Recorded results (2026-12-10)

### Local runtime: macOS arm64 host, Linux arm64 containers

Node.js 24.24.0, pnpm 11.29.0, Docker 29.10.1. The script prints `Host architecture: arm64; Docker server: linux/arm64` and `ChirpStack image platform: linux/arm64`.

| Command | Result |
|---|---|
| `pnpm install --frozen-lockfile` | Passed |
| `pnpm format:check`, `pnpm lint`, `pnpm typecheck` | Passed |
| `pnpm test` | 17 passed: API 4; transport 13 (read retry and sanitizing, deadline and cancellation, 9-case auth error table, write deadline without retry, 64-bit precision) |
| `pnpm build` | Passed; generated client matched the approved fingerprint |
| `pnpm test:e2e` | 1 passed (Chromium) |
| `pnpm audit --audit-level high` | No known vulnerabilities |
| `sh infra/scripts/test-stack.sh` | Passed: 11 integration tests plus both modes, identical images, probe, UDP bridge listener, 503 during outage and recovery, log secret scan |

### GitHub Actions: Linux amd64 runtime

The `Foundation` workflow runs on `ubuntu-24.04` (x86-64) for every pull request. It runs the same source suite **and** `sh infra/scripts/test-stack.sh`, which pulls the digest-pinned images, starts both deployment modes and runs the real-ChirpStack integration tests. Run [48509954597](https://github.com/rickylinn/bytecraft-lorawan/actions/runs/48509954597) on `b04c565` passed with 10/10 integration tests. Run [48511254013](https://github.com/rickylinn/bytecraft-lorawan/actions/runs/48511254013) on `04c9b7c` passed with 17 unit and 11 integration tests and printed `Host architecture: x86_64; Docker server: linux/amd64` and `ChirpStack image platform: linux/amd64`.

### 401/403 contract (ADR 029), verified against the real server

| Case | Upstream | Bytecraft |
|---|---|---|
| No credential | UNAUTHENTICATED, reason | 401 `AUTH_REQUIRED` |
| Forged or malformed token | UNAUTHENTICATED, reason | 401 `AUTH_REQUIRED` |
| Expired token (fixture-signed, valid signature) | UNAUTHENTICATED, `ExpiredSignature` | 401 `AUTH_REQUIRED` |
| Deactivated user, Profile session check | UNAUTHENTICATED, empty | 401 `AUTH_REQUIRED` |
| Valid user, insufficient permission or foreign resource | UNAUTHENTICATED, empty | 403 `ACCESS_DENIED` |
| Deactivated user, resource call | UNAUTHENTICATED, empty | 403 `ACCESS_DENIED` (fails closed; the session layer must re-check Profile) |
| Unknown or internal upstream error | other codes | 502 `UPSTREAM_ERROR`, no upstream text |

The expired case signs claims with the disposable fixture's own API secret, so expiry is reached without waiting a day; an unexpired token signed the same way succeeds as a control. This technique exists only in the integration test against throwaway secrets.

The first local runtime run on this branch failed 9 of 10 tests: the pinned release signals denial as UNAUTHENTICATED and Profile application links carry timestamps. Both were fixed in `6e9afac`. Unit tests use local stub servers; every authorization claim comes from the real runtime runs.

## Authorization and parity targets

| Requirement | Probe |
|---|---|
| F01 Login/Profile | Successful and invalid logins, anonymous rejection, per-user profiles and scoped role fields. |
| F18 GetVersion/Settings | Version 4.20.2 for global administrator, permission denial for tenant actors and anonymous Settings for readiness. |
| F05/F06 Gateways | Filtered own listings, foreign tenant ID, foreign gateway EUI, permission differences for gateway updates. |
| F07/F08 Device profiles | Own profile reads, foreign profile ID and exact per-profile write scope. |
| F09/F11 Applications/devices | Direct foreign identifiers, own application assignments, same-tenant unassigned application, scoped write and read-only updates. |
| T04 Concurrent identities | Two tenant identities use the same client concurrently with private metadata. Each profile ID and gateway list matches its own identity. |
| T02/T12 Transport | TLS with a trusted private CA, unknown CA and hostname mismatch, bounded retries, deadlines, cancellation and real outage/recovery. |

See the [source-level parity inventory](CHIRPSTACK_PARITY.md) for RPC names and upstream validators. M1 proves a representative set of native calls. The action inventory requires later UI and feature verification.

## Federation compatibility

The pinned [Settings handler](https://github.com/chirpstack/chirpstack/blob/fbdd5bf76b67807670a0240b11bffc7034ac09d5/chirpstack/src/api/internal.rs#L428) reports a configured mode and the upstream login paths. [OIDC](https://github.com/chirpstack/chirpstack/blob/fbdd5bf76b67807670a0240b11bffc7034ac09d5/chirpstack/src/api/oidc.rs) and [OAuth2](https://github.com/chirpstack/chirpstack/blob/fbdd5bf76b67807670a0240b11bffc7034ac09d5/chirpstack/src/api/oauth2.rs) use the upstream HTTP start and callback routes. Provider registration and redirect handling are tied to the upstream server. Upstream stores callback state and PKCE information. OIDC also validates its nonce. Each internal exchange RPC takes code and state and returns a user token after the release's provider and provisioning checks.

M1 exercises the disabled provider settings in the disposable environment. Enabled provider login, redirect proof, account linking/provisioning and logout require a separately configured test identity provider. An eventual Bytecraft federation adapter needs a way to complete the upstream exchange server-side while preserving callback ownership and preventing JWTs from reaching browser storage. See F01 and the M2 gate.

## Platform limits

The UDP Gateway Bridge listener can be exercised in the isolated project. Physical gateway traffic, antenna and region compliance, downlinks and other RF behavior require owner-approved hardware. Basics Station, multi-node and full release backup/restore remain outside this milestone. Record the actual tested host/container platform and results in the M1 checkpoint.
