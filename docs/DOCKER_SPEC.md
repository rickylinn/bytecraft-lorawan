# Docker deployment specification

## 1. Distribution model
Deliver two Compose files, both operating with the same ByteCraft images. The source repository is public. Use immutable pinned image tags and digests. ByteCraft image publication and its registry namespace require separate owner approval. Config samples and operator guides accompany images. No separate manual installation of ChirpStack, PostgreSQL, Redis or Mosquitto in bundled mode; Docker Engine/Compose v2 and host resources still required. Document site-specific setup and gateway provisioning.

The M0 development image uses `compose.dev.yaml`. The [disposable ChirpStack fixture](../infra/chirpstack-baseline/README.md) is separate from the M1 deployment modes and has its own temporary project, upstream inputs and generated test-only credentials.

## M1 deployment

Both modes use the same locally built `bytecraft-web` and `bytecraft-api` images, tagged `local` by default. `BYTECRAFT_IMAGE_TAG` selects a versioned release built by `infra/scripts/build-release.sh` (ADR 071). The [operator guide](OPERATOR_GUIDE.md) covers installation, remote access, backup, restore, upgrade and rollback. Run from the repository root with Docker Engine and the Compose plugin. The HTTP web entrance defaults to loopback. Put a trusted HTTPS reverse proxy in front of ByteCraft for remote browser access.

### All-in-one

Generate the mounted secret files and explicitly select the LoRaWAN region. This example selects the checked upstream EU868 configuration for a lab. Choose the release-matched region file for an actual site and set `BYTECRAFT_REGION_DIR` to the directory containing `region_<id>.toml` as needed.

```sh
sh infra/scripts/init-bundled.sh
export LORAWAN_REGION=eu868
docker compose config --quiet
docker compose up -d --build --wait
```

The initialization script preserves existing secret files. Keep them backed up securely. PostgreSQL, Redis and authenticated MQTT are private to the backend network. ChirpStack listens on the management and backend networks. ByteCraft uses its private plaintext gRPC connection. Web traffic reaches only the ByteCraft web service.

Rotate the upstream initial administrator password using its interactive prompt before enabling upstream access.

```sh
docker compose exec chirpstack /usr/bin/chirpstack -c /run/chirpstack set-password --email admin
```

For temporary local access to the upstream UI, add `-f compose.yaml -f infra/chirpstack/loopback.yaml` to the project commands after password rotation, and open http://127.0.0.1:8080 (`BYTECRAFT_CHIRPSTACK_LOOPBACK_PORT` changes the port). ChirpStack is only on internal networks, and Docker does not publish ports for such containers, so the override adds a `chirpstack-ui` nginx proxy instead. The proxy joins the management network and its own non-internal network, publishes on loopback only, runs unprivileged with all capabilities dropped, and carries its configuration inline. ChirpStack keeps no route outside. Remove the proxy with `docker compose … rm -sf chirpstack-ui` when done. For a separately approved gateway setup, the optional `--profile gateway-udp` runs the pinned Semtech UDP bridge. Its default UDP port is loopback. Set `BYTECRAFT_GATEWAY_UDP_BIND` deliberately on a trusted private interface for a lab gateway. Basics Station and RF tests are separate work.

### Standalone

Set the verified TLS gRPC endpoint of an existing v4.20.2 deployment. The pinned upstream server speaks plaintext HTTP/2 on its API binding, so use a TLS-terminating gRPC ingress if necessary.

```sh
export CHIRPSTACK_GRPC_HOST=chirpstack.example.invalid:443
docker compose -f compose.standalone.yaml config --quiet
docker compose -f compose.standalone.yaml up -d --build --wait
```

For a private CA, set `BYTECRAFT_STANDALONE_CA_DIR` to a directory containing only public trust material. Set `CHIRPSTACK_GRPC_CA_FILE=/run/bytecraft/ca/upstream-ca.pem` for the corresponding file. The API validates the certificate chain and verifies the endpoint hostname against the certificate SAN. The default is standard root trust. The standalone Compose file manages only ByteCraft web and API.

### Device profile catalog (M5)

ChirpStack fills its vendor/device profile catalog only through its own CLI. ByteCraft adds no import path of its own. `infra/scripts/import-fixture-catalog.sh <compose args>` copies the fictional `infra/chirpstack/fixture-catalog` into the ChirpStack container, runs `chirpstack -c /run/chirpstack import-device-profiles` and removes the copy. Use it only for disposable test stacks and local demos (ADR 051). For a real catalog, run the same upstream command against the vendor's published repository. The bundled web entrance accepts request bodies up to 1 MiB (`client_max_body_size`) so codec scripts up to 256 KiB fit (ADR 049).

### Read-only diagnostics

`/health/live` indicates an answering ByteCraft API. `/health/ready` uses a bounded anonymous upstream Settings RPC and returns 503 if that probe fails. It establishes reachability and TLS trust where configured. The version check requires the operator's own upstream administrator identity.

`docker compose exec -T api node dist/probe.js` accepts a small JSON object with `email`, `password` and `tenantId` on stdin. Feed it from a secure local source. Avoid shell arguments and command history for credential values. The command proves upstream Login, Profile and ListGateways with that user, plus GetVersion for an administrator. Output contains only authentication status, gateway count and version when authorized.

Use `docker compose down` to stop a normal bundled installation while keeping its volumes. Config and SQL/Redis/MQTT state requires planned backups. [Testing and recovery evidence](M1_VERIFICATION.md)

## 2. Services

| Service | Bundled | Standalone | Responsibility |
|---|---|---|---|
| web | yes | yes | Static SPA + reverse proxy to API |
| api | yes | yes | Fastify BFF, native gRPC client |
| chirpstack | yes | external | Official v4 image |
| postgres | yes | external | ChirpStack DB, init scripts and durable volume |
| redis | yes | external | ChirpStack state and persistence |
| mosquitto | yes | external | MQTT gateway/application broker |
| gateway-bridge-udp | optional | external | Semtech UDP, correct regional config |
| gateway-bridge-basicstation | optional | external | Basics Station transport, TLS as configured |

Use official image families chirpstack/chirpstack, chirpstack/chirpstack-gateway-bridge, postgres, redis, eclipse-mosquitto. Select compatible exact versions using the matching official Docker example and test once pinned in M0/M1. No upstream REST API container needed for ByteCraft. Official example is a testing skeleton, not secure production defaults: https://github.com/chirpstack/chirpstack-docker.

## 3. Networks and ports
- Public entrypoint web (proposed local default 127.0.0.1:3000; production HTTPS via reverse proxy). API container listens on private interface port 3001 (internal service, no host publish). Proxy /api/v1 and health as appropriate; SSE no buffering/long read timeout.
- In bundled mode the API connects to chirpstack:8080 via private network. ChirpStack UI may be made available for troubleshooting by optional localhost-only binding, never publicly by default. Host port 8080 is not required for ByteCraft.
- Separate network segments: frontend web↔api; management api↔chirpstack; backend chirpstack↔postgres/redis/mosquitto/bridge. Add only required links. No published database/Redis ports. UDP gateway profile port 1700/udp or Basics Station 3001/tcp (host port independent of API's nonpublished internal port) only when configured and approved. Broker 1883 insecure/plaintext restricted to internal/explicit trusted lab; prefer authenticated TLS listener for external gateways. Never make anonymous broker publicly reachable.
- Standalone uses external host name/address set by operator (not localhost from inside container; document host.docker.internal/host mapping only if applicable); provide CA trust and TLS server name. Do not run bundled server or overwrite upstream config. Connectivity and permission diagnostics only.

## 4. Config contract (proposal)

| Key | Example | Notes |
|---|---|---|
| BYTECRAFT_MODE | bundled or standalone | deployment documentation and config validation |
| BYTECRAFT_PUBLIC_ORIGIN | https://lorawan.example.invalid | browser origin for CSRF and cookie policy; HTTPS required except on loopback; no path. HTTPS enables the `__Host-` Secure cookie |
| BYTECRAFT_TRUST_PROXY | uniquelocal | which proxy addresses may set `X-Forwarded-For` for throttling (IP, CIDR, `loopback`, `linklocal`, `uniquelocal`) |
| BYTECRAFT_MAX_SESSIONS | 10000 | in-memory session cap; a full map refuses new logins with 503 |
| BYTECRAFT_GATEWAY_CERTIFICATES | false | `true` only when the ChirpStack `[gateway]` `ca_cert`/`ca_key` are configured, so gateway client certificates can be issued (ADR 046) |
| BYTECRAFT_WEB_BIND | 127.0.0.1:3000 | local bind example; production reverse proxy |
| BYTECRAFT_API_PORT | 3001 | private container port |
| CHIRPSTACK_GRPC_HOST | chirpstack:8080 | host:port, fixed operator config |
| CHIRPSTACK_GRPC_TLS | false | bundled internal only; true remote default |
| CHIRPSTACK_GRPC_CA_FILE | /run/secrets/upstream_ca.pem | optional custom CA |
| CHIRPSTACK_RPC_TIMEOUT_MS | 5000 | bounded read and login budget (100–15000) |
| CHIRPSTACK_RPC_WRITE_TIMEOUT_MS | 10000 | bounded single-attempt write budget (100–30000), never retried |
| SESSION_IDLE_SECONDS | 1800 | idle timeout (60–86400, not above the absolute lifetime) |
| SESSION_MAX_SECONDS | 28800 | absolute lifetime (300–82800, below the 24 h upstream JWT) |
| LOG_LEVEL | info | headers redacted; no credentials logged |
| LORAWAN_REGION | operator-selected | exact upstream region and enabled config; no assumed site region |
| POSTGRES_PASSWORD_FILE | /run/secrets/postgres_password | upstream config rendered safely as needed |
| CHIRPSTACK_API_SECRET_FILE | /run/secrets/chirpstack_api_secret | upstream signing secret if supported by pinned config |
| MQTT_PASSWORD_FILE | /run/secrets/mqtt_password | broker and client config consistent, separate identities where possible |

Names are ByteCraft operator interface proposals, not a claim upstream images support each _FILE variable. Scripts must render release-specific configuration securely, avoid revealing secrets in arguments/logs and validate resulting files. Use env examples only placeholder values. No required global API token for end-user auth. Any diagnostic service account requires separate approved least-privilege purpose never used for user RPCs.

## 5. First-run procedure (implementation deliverable)
1. Install Docker and Compose, clone the public repository or obtain release configuration via approved channel.
2. Copy .env.example, choose hostname/security/region, generate unique secrets with provided script; validate config without exposing secrets. Choose transport (UDP, Basics Station, MQTT-capable remote bridge) and matching upstream regional topic prefixes. Do not assume EU868 or AS923 without gateway/site confirmation.
3. Run documented `docker compose config --quiet` then `docker compose up -d` (bundled) or alternative standalone file.
4. Verify container health; initialize/rotate upstream credentials using supported flow, provide documented safe loopback access to upstream UI when necessary. ByteCraft authenticates using existing ChirpStack users. Initial install must not expose default password to external clients.
5. Register gateway/device profile/application/device in ByteCraft; configure physical gateway separately to approved broker or bridge endpoint. Verify status and stream events with hardware when available.
6. Take backup and document credentials/region securely.

Do not claim fully unattended secure first run until verified. Startup health checks must reflect actual readiness, not just process launch. Use healthy dependencies where viable and bounded retry; handle upstream startup independently. No automatic region or network changes.

## 6. Storage, builds, updates
Named volumes: chirpstack PostgreSQL data, Redis data, broker persistence when configured; retain on ordinary down/recreate. Upstream config mounted read-only where possible; secret mounts restricted. Avoid deleting volumes in reset instructions; destructive reset separately confirmed and explicitly warned. No ByteCraft DB/volume for identity or network data. Local session map restart invalidation is expected.

Multi-stage web build with pinned lockfile and production static runtime; backend non-root, production deps only, explicit healthcheck and SIGTERM shutdown, no build secrets. Build private images for target architecture (amd64 initially; arm64 only when verified). Development Compose may mount sources and enable hot reload, not shared publicly. Production uses fixed versions, no latest, separate dev defaults, limit resources and use restart policies. Validate image contains no .env, private keys, node dev credentials or unnecessary artifacts.

Backup: upstream-supported logical Postgres backup/restore, consistent Redis/config and secrets backup as required by pinned docs; test restore with disposable volumes. Do not restore by editing DB internals. Document backup scope, retention, operator ownership and encrypted storage. Upgrade: read ChirpStack release notes/migrations; verify pin, compatibility suite, snapshot/backup, maintenance window, stage test then deploy. Rollback may require restoring compatible data, not merely switching image tag; never assume downgrade compatibility.

## MQTT application certificates

BYTECRAFT_MQTT_CERTIFICATES defaults to false. Enable it only when ChirpStack has an MQTT integration signing CA and the broker accepts the resulting certificates. The bundle can mount a read-only directory at /bytecraft/integration-mqtt-ca with ca.pem and ca.key. Gateway and application CA options are independent. Stock bundled Mosquitto uses password authentication. The lab tests issuance with a disposable CA.
