# ByteCraft LoRaWAN

A self-hosted web console for [ChirpStack](https://www.chirpstack.io/) v4 LoRaWAN networks.

ByteCraft is a new web interface and API for managing ChirpStack. ChirpStack remains the network server and the source of truth. ByteCraft talks to it only through ChirpStack's official gRPC API, signed in as each user, so every person sees and changes exactly what their ChirpStack account allows. ByteCraft stores no data and has no user database of its own.

**Status:** release candidate **0.1.0-rc.1**, for ChirpStack **v4.20.2**. All planned milestones (M0–M10) are complete and pass automated tests against a real ChirpStack. Nothing is published yet: there are no prebuilt images and no software license. See [Project status](#project-status).

## Features

- **Administration:** tenants, users, memberships, and global and tenant API keys.
- **Gateways:** registration, details, certificates and live frames.
- **Device profiles:** profiles, codecs, a profile library and region settings.
- **Applications:** applications and all ChirpStack integrations (HTTP, MQTT, InfluxDB and others).
- **Devices:** devices, activation and keys, tags, the downlink queue, metrics, and live events and frames.
- **Monitoring:** network and tenant dashboards, live diagnostics and global search.
- **Advanced:** multicast groups, relays, relay gateways and firmware updates over the air (FUOTA).
- **Interface:** light and dark themes, phone layouts, and keyboard and screen-reader support (checked against WCAG 2.2 AA).

Every action in the ChirpStack v4.20.2 web UI has an equivalent, traced to its RPC, permission check and test in the [parity inventory](docs/CHIRPSTACK_PARITY.md).

## How it works

```
Browser ──HTTPS──▶ bytecraft-web (nginx) ──▶ bytecraft-api (Fastify) ──gRPC──▶ ChirpStack v4.20.2
```

- **`bytecraft-web`:** serves the React app and forwards `/api` to the API.
- **`bytecraft-api`:** a backend-for-frontend.
  - It keeps each user's ChirpStack session on the server, behind a secure cookie, and never exposes it to the browser.
  - It validates input and calls ChirpStack with that user's own credentials.

There are two deployment modes, both using the same two images:

| Mode | What runs | Use it when |
|---|---|---|
| **Bundled** | ByteCraft plus ChirpStack, PostgreSQL, Redis, Mosquitto and an optional UDP gateway bridge | You are starting a new network |
| **Standalone** | ByteCraft only, connected to your ChirpStack over TLS gRPC | You already run ChirpStack v4.20.2 |

## Quick start (bundled)

You need Docker with the Compose v2 plugin, on Linux (amd64 or arm64) or Docker Desktop.

```sh
git clone https://github.com/rickylinn/bytecraft-lorawan.git
cd bytecraft-lorawan
sh infra/scripts/init-bundled.sh    # creates ./secrets once
export LORAWAN_REGION=eu868         # the bundled region; others need BYTECRAFT_REGION_DIR
docker compose up -d --build --wait
```

1. Open http://127.0.0.1:3000.
2. Sign in with ChirpStack's initial `admin` / `admin` account.
3. Change that password immediately; the [operator guide](docs/OPERATOR_GUIDE.md#install-bundled) shows how.

The web entrance listens only on `127.0.0.1` by default. For access from other machines, put a TLS reverse proxy in front ([remote access](docs/OPERATOR_GUIDE.md#remote-access)).

For standalone mode, versioned release images, backups, upgrades and troubleshooting, read the **[operator guide](docs/OPERATOR_GUIDE.md)**.

## Development

Use Node.js 24.24.0 (see `.node-version`) and pnpm 11.29.0.

```sh
pnpm install --frozen-lockfile
pnpm format:check && pnpm lint && pnpm typecheck
pnpm test            # unit tests
pnpm build
```

Other checks:
- `pnpm exec playwright install chromium`, then `pnpm test:e2e` for a browser smoke test.
- `docker compose -f compose.dev.yaml up -d --build` for a development image at http://127.0.0.1:3000.
- `sh infra/scripts/test-stack.sh` for the full suite against real ChirpStack in both modes, in disposable containers (about 10 minutes). It runs the gRPC integration tests, the browser tests, accessibility, security and performance checks, and a scan of the logs for secrets.

The [testing guide](docs/TESTING.md) has details.

| Path | Contents |
|---|---|
| `apps/web` | React, TypeScript, Tailwind and shadcn/ui front end |
| `apps/api` | Fastify backend-for-frontend |
| `packages/chirpstack-client` | Typed gRPC client generated from the pinned ChirpStack protos |
| `packages/shared` | Schemas shared by the API and the web app |
| `infra/` | Compose services, ChirpStack configuration and operations scripts |
| `tests/` | Browser and real-stack test suites |

## Project status

| | |
|---|---|
| Version | 0.1.0-rc.1, not yet a final release |
| ChirpStack | v4.20.2 only |
| Platforms | linux/amd64 and linux/arm64, Docker Compose v2 |
| Browsers | Tested in Chromium. Firefox and Safari not yet tested. |
| Images | Build locally with `infra/scripts/build-release.sh`. None are published. |
| Hardware | Not yet tested with physical gateways, radio traffic or over-the-air multicast and FUOTA |

The [release readiness report](docs/RELEASE_READINESS.md) gives the full evidence, the security scan results and the decisions still open before a final release.

## Documentation

**Using ByteCraft**
- [Operator guide](docs/OPERATOR_GUIDE.md): install, configure, back up, upgrade and troubleshoot.
- [Release readiness](docs/RELEASE_READINESS.md): supported platforms, test evidence and known limits.

**Design**
- [Project specification](docs/PROJECT_SPEC.md): scope and requirements.
- [Architecture](docs/ARCHITECTURE.md): stack and package boundaries.
- [API specification](docs/API_SPEC.md): ByteCraft's HTTP and streaming API.
- [UI specification](docs/UI_SPEC.md): design, navigation and workflows.
- [Security](docs/SECURITY.md): identity, permissions and secret handling.
- [Docker specification](docs/DOCKER_SPEC.md): both deployment modes.

**ChirpStack integration**
- [ChirpStack API](docs/CHIRPSTACK_API.md): the pinned upstream baseline and RPC integration.
- [Parity inventory](docs/CHIRPSTACK_PARITY.md): each ChirpStack UI action mapped to its RPC, permission check and test.

**Project records**
- [Decisions](docs/DECISIONS.md), [progress](docs/PROGRESS.md), [milestone plan](docs/MVP_PLAN.md), [testing](docs/TESTING.md), [licensing review](docs/LICENSING_REVIEW.md) and [handover](docs/HANDOVER.md).
- Each milestone's evidence is in `docs/M*_VERIFICATION.md`.

**Contributors and AI agents** should read [AGENTS.md](AGENTS.md) first.

## License

There is no license yet, so all rights are reserved until one is chosen. The options are in the [licensing review](docs/LICENSING_REVIEW.md). ChirpStack and every other bundled component remain under their own licenses.

ByteCraft is an independent project, not affiliated with or endorsed by the ChirpStack project.
