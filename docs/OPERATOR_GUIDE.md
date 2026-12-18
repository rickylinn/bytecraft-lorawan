# Operator guide

This guide is for people who install and run ByteCraft LoRaWAN 0.1.0-rc.1, a web management interface for ChirpStack v4.20.2. ByteCraft keeps no data of its own. Every user signs in with their ChirpStack account, and every action runs with that user's ChirpStack permissions. For what is supported, see the [support matrix](RELEASE_READINESS.md#supported-versions-and-platforms).

## What you need

- Linux on amd64 or arm64 with Docker Engine and the Docker Compose v2 plugin. Docker Desktop on macOS also works for evaluation.
- Enough host capacity for your fleet. Local arm64 testing ran with Docker limited to 8 CPUs and 4 GiB of memory, and the bundled stack and test suite fit within it. The ByteCraft API used 60–210 MiB of memory under the M10 load baseline. Size production hosts from your own measurements.
- A TLS-terminating reverse proxy, such as nginx, Caddy or Traefik, for any access from outside the host.
- For standalone mode: an existing ChirpStack v4.20.2 whose gRPC API is reachable over TLS.

## Choose a mode

| | Bundled | Standalone |
|---|---|---|
| Runs | ByteCraft web and API, ChirpStack, PostgreSQL, Redis, Mosquitto, optional UDP gateway bridge | ByteCraft web and API only |
| Compose file | `compose.yaml` | `compose.standalone.yaml` |
| ChirpStack connection | Private network, plaintext gRPC | Your endpoint, TLS with certificate and hostname checks |
| You back up | PostgreSQL, Redis, Mosquitto data and secrets (see below) | Nothing from ByteCraft; back up ChirpStack as you already do |

Both modes use the same `bytecraft-web` and `bytecraft-api` images.

## Build the images

Images are built locally from the repository; none are published.

```sh
git clone https://github.com/rickylinn/bytecraft-lorawan.git
cd bytecraft-lorawan
git checkout <release tag or commit>
sh infra/scripts/build-release.sh
export BYTECRAFT_IMAGE_TAG=0.1.0-rc.1
```

The script requires a clean working tree. It tags `bytecraft-api:0.1.0-rc.1` and `bytecraft-web:0.1.0-rc.1` and labels them with the version and Git revision. It also writes `release/0.1.0-rc.1/` with a `docker save` archive, its SHA-256 checksum and a manifest of image IDs. To install on another host without building there, copy the archive and load it:

```sh
sha256sum -c bytecraft-0.1.0-rc.1-linux-amd64.tar.gz.sha256
gunzip -c bytecraft-0.1.0-rc.1-linux-amd64.tar.gz | docker load
```

Without `BYTECRAFT_IMAGE_TAG`, Compose builds and uses `:local` images from the checkout.

## Install: bundled

```sh
sh infra/scripts/init-bundled.sh          # creates ./secrets once, mode 0600
export LORAWAN_REGION=as923               # your site's region, never a guess
docker compose config --quiet
docker compose up -d --wait
```

`init-bundled.sh` never overwrites existing secret files. Choose the region your gateways and devices are certified for and your country permits. Two unmodified upstream region files are included:

| `LORAWAN_REGION` | Channel plan | Examples (LoRa Alliance RP002-1.0.3 country table) |
|---|---|---|
| `as923` | AS923-1 | Singapore (920–925 MHz), Myanmar (919–924 MHz) |
| `eu868` | EU863-870 | European Union |

The AS923 file defines only the two mandatory channels, 923.2 and 923.4 MHz, which lie inside both bands above. Configure further channels on your gateways to match your regulator's rules. The UDP gateway bridge publishes under the same region name, so gateways and ChirpStack agree. To use another region, point `BYTECRAFT_REGION_DIR` at a directory with the upstream `region_<id>.toml` file.

Then, before anyone else can reach the installation:

1. Change the ChirpStack administrator password. The initial `admin`/`admin` comes from ChirpStack itself.
   ```sh
   docker compose exec chirpstack /usr/bin/chirpstack -c /run/chirpstack set-password --email admin
   ```
2. Put the reverse proxy in front (see [Remote access](#remote-access)).
3. Take a first backup.

The UDP gateway bridge starts only with `--profile gateway-udp`. Its port is bound to loopback until you set `BYTECRAFT_GATEWAY_UDP_BIND` to a trusted interface on purpose. Basics Station and MQTT-connected gateways are configured in ChirpStack as upstream documents.

### Device catalog (optional)

To offer real devices when creating device profiles, import the official ChirpStack device-profile catalog: 19 vendors such as Dragino, Milesight, RAKwireless, Seeed and Decentlab, with codecs and profiles for AS923, EU868 and other regions.

```sh
sh infra/scripts/import-device-catalog.sh   # add your usual -p/-f compose arguments
```

The script fetches one pinned commit from GitHub, checks it, and loads it with ChirpStack's own `import-device-profiles` command. Run it again to update the same entries.

## Install: standalone

```sh
export CHIRPSTACK_GRPC_HOST=chirpstack.example.invalid:443
# For a private CA, mount a directory of public certificates only:
export BYTECRAFT_STANDALONE_CA_DIR=/etc/bytecraft/ca
export CHIRPSTACK_GRPC_CA_FILE=/run/bytecraft/ca/upstream-ca.pem
docker compose -f compose.standalone.yaml config --quiet
docker compose -f compose.standalone.yaml up -d --wait
```

ChirpStack serves plaintext gRPC on its API port, so terminate TLS in front of it with a gRPC-capable proxy. ByteCraft verifies the certificate chain and the host name, and has no option to skip those checks.

## Remote access

The web entrance listens on `127.0.0.1:3000` by default. To serve users elsewhere:

1. Run a reverse proxy with a valid certificate. Forward `/` to the web entrance and keep it on the same origin.
2. Set `BYTECRAFT_PUBLIC_ORIGIN=https://lorawan.example.com`. An HTTPS origin switches the session cookie to `__Host-…; Secure`, and the API refuses a remote plain-HTTP origin.
3. Set `BYTECRAFT_WEB_BIND` to the interface the proxy reaches.
4. Set `BYTECRAFT_TRUST_PROXY` to the proxy's address, so sign-in throttling sees real client addresses.
5. Add `Strict-Transport-Security` at the proxy. Turn off response buffering for `/api/` so live frame and event views stream, and allow reads of at least 10 minutes.

## Configuration reference

Set these in the environment or in a `.env` file beside the Compose file. Never put secret values in `.env`: secrets live in `BYTECRAFT_SECRETS_DIR`.

| Variable | Default | Meaning |
|---|---|---|
| `BYTECRAFT_IMAGE_TAG` | `local` | Image tag to run, for example `0.1.0-rc.1` |
| `BYTECRAFT_PUBLIC_ORIGIN` | `http://127.0.0.1:3000` | Browser origin for CSRF and cookie policy. HTTPS is required except on loopback. |
| `BYTECRAFT_WEB_BIND` | `127.0.0.1:3000` | Host address of the web entrance |
| `BYTECRAFT_TRUST_PROXY` | `uniquelocal` | Proxy addresses allowed to set `X-Forwarded-For` |
| `BYTECRAFT_MAX_SESSIONS` | `10000` | Session cap; when it is full, new sign-ins get 503 and live users stay signed in |
| `SESSION_IDLE_SECONDS` / `SESSION_MAX_SECONDS` | `1800` / `28800` | Idle and absolute session lifetimes |
| `CHIRPSTACK_RPC_TIMEOUT_MS` / `CHIRPSTACK_RPC_WRITE_TIMEOUT_MS` | `5000` / `10000` | Read and write deadlines; writes are never retried |
| `LOG_LEVEL` | `info` | API log level; credentials are always redacted |
| `LORAWAN_REGION` | required (bundled) | ChirpStack region configuration ID |
| `BYTECRAFT_REGION_DIR` | `./infra/chirpstack/regions` | Directory with `region_<id>.toml` files |
| `BYTECRAFT_SECRETS_DIR` | `./secrets` | Bundled secret files |
| `BYTECRAFT_GATEWAY_UDP_BIND` | `127.0.0.1:1700` | UDP bridge port when the `gateway-udp` profile runs |
| `BYTECRAFT_GATEWAY_CERTIFICATES` | `false` | `true` only when ChirpStack has a gateway CA (ADR 046) |
| `BYTECRAFT_MQTT_CERTIFICATES` | `false` | `true` only when ChirpStack has an MQTT integration CA |
| `CHIRPSTACK_GRPC_HOST` | required (standalone) | TLS gRPC `host:port` of your ChirpStack |
| `CHIRPSTACK_GRPC_CA_FILE` | system trust | Private CA file inside `/run/bytecraft/ca` |
| `BYTECRAFT_STANDALONE_CA_DIR` | `./infra/standalone-ca` | Host directory mounted at `/run/bytecraft/ca` |

The [Docker specification](DOCKER_SPEC.md#4-config-contract-proposal) has the validation ranges.

## Health and monitoring

| Check | Meaning |
|---|---|
| `GET /health/live` | The API process answers. |
| `GET /health/ready` | ChirpStack answered a bounded anonymous call. Returns 503 while it is down. |
| `docker compose ps` | The API container's health check uses readiness. |
| `docker compose exec -T api node dist/probe.js` | Reads `{"email","password","tenantId"}` on stdin and proves sign-in, Profile, ListGateways and, for administrators, the ChirpStack version. Feed it from a file, never from shell arguments. |

API logs are JSON on standard output. They include sanitized audit events such as `tenant-user-add` and `fuota-start`, plus a request ID. They never contain passwords, tokens, keys or payloads. Collect and keep them with your usual log tooling; ByteCraft keeps no audit database.

## Backup and restore (bundled)

```sh
sh infra/scripts/backup.sh -p <project>          # online; writes ./backups/<UTC time>/
```

A backup contains:
- a PostgreSQL custom-format dump;
- a Redis snapshot;
- the Mosquitto data;
- the four secret files, because ChirpStack signs its API keys with its API secret;
- a manifest of versions and image IDs, and SHA-256 sums.

It also contains device root keys, so encrypt it and store it away from the host. Test a restore regularly.

To restore, use a new project or one whose volumes you removed, and an empty secrets directory:

```sh
BYTECRAFT_SECRETS_DIR=./secrets-restored sh infra/scripts/restore.sh backups/<time> -p <new project>
```

The script checks the sums, puts the secrets back, restores PostgreSQL, Mosquitto and Redis, and starts the stack. The Redis step loads the snapshot before it turns append-only files back on: Redis started in append-only mode would ignore the snapshot. In standalone mode ByteCraft has nothing to back up.

## Upgrade and rollback

ByteCraft has no database and no migrations, so an upgrade or rollback of ByteCraft only replaces the two images:

1. Take a backup.
2. Build the new release (or load its archive) and set `BYTECRAFT_IMAGE_TAG` to it.
3. `docker compose up -d --wait`. Signed-in users must sign in again, because sessions live in API memory.
4. To roll back, set the previous tag and run `docker compose up -d --wait` again.

`infra/scripts/rehearse-upgrade.sh <previous commit>` runs this whole procedure against disposable projects: install, data, backup, upgrade, rollback and restore. Run it before upgrading production.

Upgrading ChirpStack, PostgreSQL or Redis is a separate change. Each ByteCraft release supports exactly one ChirpStack version. A ChirpStack upgrade runs database migrations that may not be reversible, so roll it back by restoring a backup, not by switching image tags.

## Security checklist

- Change the ChirpStack `admin` password before any other access, and use personal accounts.
- Keep `./secrets` and backups at mode 0600, outside Git and out of shared storage.
- Expose only the reverse proxy. PostgreSQL, Redis, MQTT and the ChirpStack API stay on internal networks; the bundle publishes none of them.
- Keep `BYTECRAFT_PUBLIC_ORIGIN` on HTTPS for remote use.
- Rebuild images for each release to pick up distribution security fixes, and scan them (for example with `docker scout cves`). The findings known at this release are listed in the [release readiness report](RELEASE_READINESS.md#security).
- Multicast enqueue, queue flush and firmware-update start transmit over the air. They ask for typed confirmation, and are audited and never retried. Use them only with approved hardware.

## Troubleshooting

| Symptom | Check |
|---|---|
| Readiness 503 | `docker compose logs chirpstack`; in standalone mode, the TLS endpoint, CA file and host name in `CHIRPSTACK_GRPC_HOST` |
| Sign-in 429 | The sign-in throttle (20 per 5 minutes per address and per account). Check `BYTECRAFT_TRUST_PROXY` if every user shares the proxy's address. |
| Sign-in 503 | The session cap is full, or ChirpStack is unreachable |
| Everyone signed out | The API restarted; sessions are deliberately kept in memory |
| Live views stop | The proxy is buffering or timing out `/api/`; views also end deliberately after 10 minutes |
| Certificate buttons missing | `BYTECRAFT_GATEWAY_CERTIFICATES` / `BYTECRAFT_MQTT_CERTIFICATES` are off |

## Known limits

- One API replica: sessions are in memory, so restarts sign users out, and running more than one replica needs sticky sessions (not tested).
- Federated (OIDC/OAuth2) sign-in is not offered.
- Untested exceptions: physical gateway, radio, relay and mesh behaviour, multicast and FUOTA delivery over the air. No hardware was available.
- The upstream images (ChirpStack, gateway bridge, PostgreSQL, Mosquitto, Redis) carry scanner findings that only their maintainers can fix. See the [release readiness report](RELEASE_READINESS.md#security).
