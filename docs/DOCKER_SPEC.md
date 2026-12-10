# Docker deployment specification

## 1. Distribution model
Deliver two Compose files, both operating with the same Bytecraft images. The source repository is public. Use immutable pinned image tags and digests. Bytecraft image publication and its registry namespace require separate owner approval. Config samples and operator guides accompany images. No separate manual installation of ChirpStack, PostgreSQL, Redis or Mosquitto in bundled mode; Docker Engine/Compose v2 and host resources still required. Document site-specific setup and gateway provisioning.

The M0 development image uses `compose.dev.yaml`. The [disposable ChirpStack fixture](../infra/chirpstack-baseline/README.md) is separate from the M1 deployment modes and has its own temporary project, upstream inputs and generated test-only credentials.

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

Use official image families chirpstack/chirpstack, chirpstack/chirpstack-gateway-bridge, postgres, redis, eclipse-mosquitto. Select compatible exact versions using the matching official Docker example and test once pinned in M0/M1. No upstream REST API container needed for Bytecraft. Official example is a testing skeleton, not secure production defaults: https://github.com/chirpstack/chirpstack-docker.

## 3. Networks and ports
- Public entrypoint web (proposed local default 127.0.0.1:3000; production HTTPS via reverse proxy). API container listens on private interface port 3001 (internal service, no host publish). Proxy /api/v1 and health as appropriate; SSE no buffering/long read timeout.
- In bundled mode the API connects to chirpstack:8080 via private network. ChirpStack UI may be made available for troubleshooting by optional localhost-only binding, never publicly by default. Host port 8080 is not required for Bytecraft.
- Separate network segments: frontend web↔api; management api↔chirpstack; backend chirpstack↔postgres/redis/mosquitto/bridge. Add only required links. No published database/Redis ports. UDP gateway profile port 1700/udp or Basics Station 3001/tcp (host port independent of API's nonpublished internal port) only when configured and approved. Broker 1883 insecure/plaintext restricted to internal/explicit trusted lab; prefer authenticated TLS listener for external gateways. Never make anonymous broker publicly reachable.
- Standalone uses external host name/address set by operator (not localhost from inside container; document host.docker.internal/host mapping only if applicable); provide CA trust and TLS server name. Do not run bundled server or overwrite upstream config. Connectivity and permission diagnostics only.

## 4. Config contract (proposal)

| Key | Example | Notes |
|---|---|---|
| BYTECRAFT_MODE | bundled or standalone | deployment documentation and config validation |
| BYTECRAFT_PUBLIC_ORIGIN | https://lorawan.example.invalid | CSRF/origin, callbacks |
| BYTECRAFT_WEB_BIND | 127.0.0.1:3000 | local bind example; production reverse proxy |
| BYTECRAFT_API_PORT | 3001 | private container port |
| CHIRPSTACK_GRPC_HOST | chirpstack:8080 | host:port, fixed operator config |
| CHIRPSTACK_GRPC_TLS | false | bundled internal only; true remote default |
| CHIRPSTACK_GRPC_CA_FILE | /run/secrets/upstream_ca.pem | optional custom CA |
| CHIRPSTACK_RPC_TIMEOUT_MS | 5000 | bounded default read budget |
| SESSION_IDLE_SECONDS | 1800 | bounded session idle TTL |
| SESSION_MAX_SECONDS | 28800 | absolute lifetime |
| LOG_LEVEL | info | no secret logging |
| LORAWAN_REGION | operator-selected | exact upstream region and enabled config; no assumed site region |
| POSTGRES_PASSWORD_FILE | /run/secrets/postgres_password | upstream config rendered safely as needed |
| CHIRPSTACK_API_SECRET_FILE | /run/secrets/chirpstack_api_secret | upstream signing secret if supported by pinned config |
| MQTT_PASSWORD_FILE | /run/secrets/mqtt_password | broker and client config consistent, separate identities where possible |

Names are Bytecraft operator interface proposals, not a claim upstream images support each _FILE variable. Scripts must render release-specific configuration securely, avoid revealing secrets in arguments/logs and validate resulting files. Use env examples only placeholder values. No required global API token for end-user auth. Any diagnostic service account requires separate approved least-privilege purpose never used for user RPCs.

## 5. First-run procedure (implementation deliverable)
1. Install Docker and Compose, clone the public repository or obtain release configuration via approved channel.
2. Copy .env.example, choose hostname/security/region, generate unique secrets with provided script; validate config without exposing secrets. Choose transport (UDP, Basics Station, MQTT-capable remote bridge) and matching upstream regional topic prefixes. Do not assume EU868 or AS923 without gateway/site confirmation.
3. Run documented `docker compose config --quiet` then `docker compose up -d` (bundled) or alternative standalone file.
4. Verify container health; initialize/rotate upstream credentials using supported flow, provide documented safe loopback access to upstream UI when necessary. Bytecraft authenticates using existing ChirpStack users. Initial install must not expose default password to external clients.
5. Register gateway/device profile/application/device in Bytecraft; configure physical gateway separately to approved broker or bridge endpoint. Verify status and stream events with hardware when available.
6. Take backup and document credentials/region securely.

Do not claim fully unattended secure first run until verified. Startup health checks must reflect actual readiness, not just process launch. Use healthy dependencies where viable and bounded retry; handle upstream startup independently. No automatic region or network changes.

## 6. Storage, builds, updates
Named volumes: chirpstack PostgreSQL data, Redis data, broker persistence when configured; retain on ordinary down/recreate. Upstream config mounted read-only where possible; secret mounts restricted. Avoid deleting volumes in reset instructions; destructive reset separately confirmed and explicitly warned. No Bytecraft DB/volume for identity or network data. Local session map restart invalidation is expected.

Multi-stage web build with pinned lockfile and production static runtime; backend non-root, production deps only, explicit healthcheck and SIGTERM shutdown, no build secrets. Build private images for target architecture (amd64 initially; arm64 only when verified). Development Compose may mount sources and enable hot reload, not shared publicly. Production uses fixed versions, no latest, separate dev defaults, limit resources and use restart policies. Validate image contains no .env, private keys, node dev credentials or unnecessary artifacts.

Backup: upstream-supported logical Postgres backup/restore, consistent Redis/config and secrets backup as required by pinned docs; test restore with disposable volumes. Do not restore by editing DB internals. Document backup scope, retention, operator ownership and encrypted storage. Upgrade: read ChirpStack release notes/migrations; verify pin, compatibility suite, snapshot/backup, maintenance window, stage test then deploy. Rollback may require restoring compatible data, not merely switching image tag; never assume downgrade compatibility.
