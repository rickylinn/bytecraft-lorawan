# M1 gRPC and deployment verification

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
sh infra/scripts/test-m1.sh
```

The last command builds the two image targets, uses both deployment modes, seeds synthetic resources through the official gRPC services and validates role boundaries. It uses a local TLS ingress with a generated CA, checks startup and readiness recovery, and removes its own containers and volumes. Login credentials and JWTs stay in test memory or temporary protected input files.

## Recorded results (2026-12-10)

Host: macOS arm64, Node.js 24.24.0, pnpm 11.29.0, Docker 29.10.1 (Linux arm64 containers). Code commit `6e9afac`.

| Command | Result |
|---|---|
| `pnpm install --frozen-lockfile` | Passed |
| `pnpm format:check`, `pnpm lint`, `pnpm typecheck` | Passed |
| `pnpm test` | 8 passed (API 4, transport 4: retry/sanitizing, deadline/cancel, denial vs credential mapping, 64-bit precision) |
| `pnpm build` | Passed; generated client matched the approved fingerprint |
| `pnpm test:e2e` | 1 passed (Chromium) |
| `pnpm audit --audit-level high` | No known vulnerabilities |
| `sh infra/scripts/test-m1.sh` | Passed: 10 integration tests (Login/Profile/Version/gateways, 7 role cases, concurrent identities, TLS), both modes healthy, identical images, probe output, UDP bridge listener, 503 during outage and recovery, log secret scan |

The first runtime run on this host failed 9 of 10 tests: the pinned release signals denial as UNAUTHENTICATED (see [ADR 029](DECISIONS.md)) and Profile application links carry timestamps. Both were fixed in `6e9afac` and the rerun passed. Source-level checks use mocks only in the unit tests; every authorization claim comes from the real runtime run. GitHub CI runs the same suite on Linux amd64; see the PR checks.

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
