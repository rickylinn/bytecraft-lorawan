# Architectural decision register

Status definitions: Confirmed = explicitly owner-selected; Proposed = implementation default to validate; Implemented = evidence-backed M0 choice subject to the milestone gate; Open = unresolved decision or external dependency. Do not change confirmed direction without owner approval.

| ADR | Status | Decision | Rationale / implications |
|---|---|---|---|
| 001 | Confirmed | Product Bytecraft LoRaWAN, public GitHub repository | Owner approved public source and docs. Software licensing, container image publication and production releases require separate approval. |
| 002 | Confirmed | ChirpStack v4 source of truth, independent UI | Avoid reimplementing network server or copying its UI |
| 003 | Confirmed | Full pinned web UI functional parity in Phase 1 | Explicit parity matrix, not merely CRUD |
| 004 | Confirmed | React + TypeScript + Fastify + shadcn/ui | Developer-oriented monorepo |
| 005 | Confirmed | Reuse ChirpStack identities/permissions where supported | Cannot replace per-user authorization with admin key |
| 006 | Confirmed | No separate Bytecraft database initially | Session memory only proposed; existing upstream data store remains |
| 007 | Confirmed | Bundled and standalone Docker modes | Same Bytecraft images and contracts |
| 008 | Confirmed | Modern SaaS design, light/dark | Original design, accessibility |
| 009 | Confirmed | Gated milestone agent development | Explicit approval and test evidence before advancing |
| 010 | Proposed | BFF REST + authenticated SSE, native gRPC upstream | Browser-safe contracts, server-side credentials, no upstream REST gateway |
| 011 | Proposed | Bounded single-process session map, opaque cookies | No separate store; restart logs out users; M1 validation |
| 012 | Proposed | Vite, React Router, TanStack Query, Zod, pnpm, Vitest, Playwright | Minimal supporting tools; M0 pins and validates Node.js 24.24.0 LTS and pnpm 11.29.0. Defer routing, queries and form/schema libraries until their first consumer. |
| 013 | Proposed | One configured upstream per instance; user context by tenant | Avoid multi-server identity mixing and SSRF |
| 014 | Proposed | Separate web and API images | Reuse both modes; private network and proxy |
| 015 | Proposed | gRPC live diagnostics in Phase 1, direct MQTT ingestion later | Matches parity without premature persistence |
| 016 | Confirmed | ChirpStack v4.20.2 (`fbdd5bf`) as the first baseline | Independently matched OCI digest and release source, compiled the pinned protos and probed native gRPC on Linux arm64. The owner approved M0. Broader M1 compatibility tests are in progress. |
| 017 | Open | User JWT/native RPC coverage and configured OAuth/OIDC | M1 proof; blocked coverage owner decision |
| 018 | Open | Regulatory region, actual gateway transport, broker TLS, site hostname and certificate | Operator site configuration; not a blocker to spec; choose before real deployment |
| 019 | Open | Registry namespace, license plan and public branding clearance | Owner decides before distribution |
| 020 | Open | Existing repository and PoC location and actual server version | Inspected provided path during M0: documentation archive only, no `.git`, source, dependencies, test setup, prior PoC or server config. No other repository assumed accessible. |
| 021 | Open | Hardware test gateway/device and permitted downlink testing | Owner provides approval and lab setup before live operations |
| 022 | Implemented | Small M0 React/Fastify workspace | React 19.3.1 and Vite 8.4.2 mount and build the foundation page. Tailwind 4.3.5 wires CSS compilation for future shadcn/ui components. Fastify 5.12.8 exposes the scaffold identity check. TypeScript 6.0.3, ESLint 10.16.0 with typescript-eslint 8.75.0 and Prettier 3.10.2 enforce project checks. Vitest 4.1.12 and Playwright 1.65.2 cover API injection and same-origin smoke, respectively. Versions are exact in the manifests and frozen lockfile. |
| 023 | Implemented | Isolated Docker M0 fixtures | The development image runs the built web and API using an immutable Node base and can bind only its web ingress to loopback. The independent upstream fixture uses disposable secrets, loopback-only management and no open gateway/broker/database port. Production image and deployment contracts are M1 work. |
| 024 | Implemented | Exact-proto TypeScript generation for native gRPC | Proved `protoc` 36.2 and `ts-proto` 2.24.3 with grpc-js output and string 64-bit fields. Tested with `@grpc/grpc-js` 1.14.7. M1 integrates the generator and isolates the version-dependent internal RPCs. |
| 025 | Confirmed | Release-specific parity additions | Include application and per-profile assignments, gateway duty-cycle metrics, gateway relays and FUOTA identified in the tagged UI. Owner approved the source-level inventory; refine proposed paths and verify action behavior at the applicable milestone. |
| 026 | Implemented | One native channel per configured upstream and per-login request facades | Pin grpc-js 1.14.7, ts-proto 2.24.3, protoc 36.2.0 and the generated wire runtime 2.17.0. Check both source and generated fingerprints before builds. The temporary login credential stays in a private server-side closure and fresh metadata is created per call. Bounded reads can retry UNAVAILABLE once. Login and fixture writes run at most once. |
| 027 | Implemented | Explicit bundled plaintext and verified standalone TLS | The protocol terminates at the upstream gRPC ingress for standalone use. ChirpStack v4.20.2's native API has no TLS listener configuration. Bytecraft validates the normal CA chain and hostname. It probes anonymous Settings for readiness and reserves GetVersion for a user authorized by upstream. |
| 028 | Implemented | Shared non-root Bytecraft images and protected bundled topology | Pinned Node and unprivileged NGINX runtimes. Both Compose modes use identical web/API targets. Bundled state is private and MQTT requires distinct credentials for ChirpStack and the opt-in UDP bridge. |

## Decision change template
ADR ID, date, proposal, context, options considered, security/compatibility impact, scope change, owner approval, files/tests affected. Record rejected alternatives and revisit only if assumptions change.
