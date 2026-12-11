# System architecture

## Logical components

```mermaid
flowchart TD
  B["Browser: React and shadcn/ui"] -->|"HTTPS / same origin"| W["Web / reverse proxy"]
  W -->|"REST / SSE"| A["Fastify BFF"]
  A -->|"gRPC with user identity"| C["ChirpStack v4"]
  C --> P["PostgreSQL"]
  C --> R["Redis"]
  C <--> M["MQTT broker"]
  M <--> G["Gateway Bridge / gateway"]
```

ByteCraft web and API are the only ByteCraft runtime services. The other components belong to the LoRaWAN network stack; existing-server deployments omit them. In bundled mode use official upstream images and release-matched configuration. No optional upstream REST gateway is necessary: the BFF speaks native gRPC. Neither database is exposed to ByteCraft.

## Stack and responsibilities

| Layer | Choice | Responsibility |
|---|---|---|
| UI | React, TS, Vite, shadcn/ui, Tailwind | Pages and accessible forms |
| Routing | React Router | Nested tenant/application/device context |
| Remote state | TanStack Query | Request lifecycle and cache invalidation |
| Forms | React Hook Form + Zod | Shared validation and error display |
| Backend | Node.js supported LTS, TS, Fastify | Auth, REST, SSE, DTO validation, policy, observability |
| RPC | @grpc/grpc-js + compatible pinned generated clients | Native calls, metadata, deadlines and cancellation |
| Contracts | Zod and generated OpenAPI | Shared API DTOs, not raw protos |
| Charts | Lightweight shadcn-compatible chart library | Real upstream metrics |
| Tooling | pnpm workspace, ESLint, Prettier, Vitest, Playwright | Reproducible development and tests |
| Deployment | Multi-stage Dockerfiles, Compose v2 | Build, run and update |
| Persistence | ChirpStack PostgreSQL and Redis only | Resource source of truth and upstream state |

Choose exact versions at M0 after checking support and compatibility. Pin pnpm/Node, dependencies and image tags; commit lockfile. Avoid introducing Nx/Turborepo, GraphQL, microservices, ORM, job queues or state-management libraries without a demonstrated need.

## Proposed layout

```text
bytecraft-lorawan/
  AGENTS.md
  README.md
  apps/
    web/
      src/
        app/                  # routes, app providers, guards
        components/           # reusable UI; shadcn primitives
        features/             # auth, tenants, gateways, profiles, apps, devices...
        lib/                  # REST client, query keys, formatters
        styles/
      Dockerfile
    api/
      src/
        app.ts                # construct app without listening
        server.ts             # entrypoint and shutdown
        config/
        plugins/              # auth, grpc, errors, rate limits, logging
        modules/              # routes, schema, service, mapper per resource
        lib/
      Dockerfile
  packages/
    chirpstack-client/
      proto/                  # pinned upstream source/dependencies + notices
      src/generated/          # reproducible output if checked in
      src/services/           # typed upstream adapters
      src/transport/          # metadata, TLS, deadlines, stream lifecycle
      src/internal/           # isolated internal/unstable API
      scripts/
    shared/                   # API schemas and common types (browser-safe)
    config/                   # shared lint/ts config only
  infra/
    web/                      # reverse proxy config
    chirpstack/               # upstream config and regional templates
    gateway-bridge/
    mosquitto/
    postgresql/initdb/
    scripts/                  # setup, validate, backup/restore tooling
  tests/
    integration/
    e2e/
    fixtures/
  docs/
  compose.yaml
  compose.standalone.yaml
  compose.dev.yaml
  .env.example
  .gitignore
  .dockerignore
  package.json
  pnpm-workspace.yaml
  pnpm-lock.yaml
```

This is the target structure. Do not create empty packages merely to match the tree. Start minimal and add features as milestones progress.

## Dependency directions

Web imports shared browser-safe contracts, never imports server adapters, Node modules or raw credentials. API routes import service and validation code; services use the client package via typed interfaces. Client package is independent of Fastify and React. Shared is framework-independent and never references ChirpStack credentials. Generated code is immutable output; edit generator input, not output. HTTP DTO mappers handle protobuf defaults, enum values, bytes, timestamps and 64-bit integers explicitly. No generic pass-through RPC endpoint.

## Request sequence

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as ByteCraft API
  participant C as ChirpStack
  B->>A: GET tenant gateways + session cookie
  A->>A: Validate session and request scope
  A->>C: List with per-user bearer metadata
  C-->>A: Resources or permission error
  A->>A: Map and validate response
  A-->>B: JSON + request ID
```

For create/edit/delete, the API derives identity from the session rather than client input; ChirpStack authorizes the RPC. Check nested resource membership where routes include parents. Re-fetch real resource after mutations and invalidate affected cache keys. For streams, authorize first using the same identity; bridge server stream to authenticated SSE and cancel upstream when client disconnects.

## Runtime and configuration

Validate configuration before opening the server. Startup requires a valid configured endpoint and explicit security mode; liveness stays true if the process is healthy, readiness reflects ability to reach configured upstream (without privileged credentials or fake health RPC). If the server is offline, UI should render a meaningful connection error. Use bounded timeouts/backoff and graceful shutdown. There is one endpoint fixed by operator config; do not accept arbitrary endpoints from browsers.

## Testing and future changes

PoC reuse: inspect any existing gateway-listing Fastify code before M1; salvage compatible transport or schemas if tests pass. Do not depend on its unverified files being present. Phase 2 may add a separate MQTT ingestion service; Phase 3 may add ByteCraft database, independent data retention and analytics, via new ADRs. No premature persistence abstractions. If stateless/memory session limits become unacceptable, propose a separately owned session store without touching ChirpStack Redis; approval required.
