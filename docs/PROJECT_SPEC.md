# Product specification — ByteCraft LoRaWAN

Version 1.0 | Phase 1 target | 2026-12-10

## 1. Purpose and users

Build a self-hosted web application to manage a LoRaWAN network powered by ChirpStack v4. The application should be a useful replacement management experience, not a network server or simple iframe/wrapper. It is suitable for an engineer operating a deployment, a tenant administrator managing devices, and a limited tenant user observing authorized resources.

Success: a user can deploy ByteCraft with the underlying network services or connect it to an existing server, authenticate using ChirpStack credentials, and perform the supported management and monitoring operations available in the selected release's upstream UI. Both interfaces reflect the same data. Development is tracked in the public GitHub repository.

## 2. Confirmed product decisions

- Phase 1: complete ChirpStack web UI functional parity at an explicitly pinned v4 baseline, rather than a CRUD-only MVP. A parity inventory is mandatory before implementation.
- React + TypeScript + Fastify + shadcn/ui.
- Reuse ChirpStack users, tenants, roles and permissions where supported. Verify with real identities and tokens; no universal admin key behind normal requests.
- No separate ByteCraft database initially. ChirpStack owns all network resources.
- All-in-one and standalone Docker deployments.
- Original modern SaaS UI with light and dark themes.
- Public GitHub repository and milestone-based implementation with explicit approval between stages. A software license and publication of container images require separate approval.

## 3. Scope boundaries

Phase 1 includes upstream dashboard/monitoring, existing metrics and gRPC live diagnostics. It does not require new storage of sensor history, direct MQTT consumers in ByteCraft or custom IoT business dashboards. ChirpStack itself requires its MQTT broker in bundled mode. Phase 2 may add MQTT application events and real-time extensible data processing. Phase 3 may add retained history, custom dashboards, alerts, reports and analytics. The owner separately approved a post-RC Tenant Dashboard v1 that rearranges authorized ChirpStack device data and stores layout preferences in the current browser. Shared dashboards, server-side layout storage and new telemetry collection remain separate scope decisions.

Not in Phase 1: custom network server, gateway firmware management, cloud multi-server control plane, billing, independent identity or roles, custom automation engine, mobile application, custom packet codec execution in ByteCraft, arbitrary gRPC browser proxy, direct DB access. One configured ChirpStack server per ByteCraft instance; no UI-driven server switching.

Functional parity is with the **pinned release's visible supported UI workflows** and enabled capabilities, not every obscure upstream API including non-UI endpoints. Include upstream UI-only workflows discovered in M0. Capture global settings, regional metadata and feature flags as applicable. Upstream internal services are version-dependent; a blocked function is an explicit parity gap requiring owner disposition, not a silently dropped requirement or insecure workaround. Upstream deployment-file changes/CLI tasks are documented operator activities, never arbitrary browser-managed shell execution.

## 4. Functional requirements

Each feature has an ID used in tests, routes, parity tracking and milestones. More granular action rows must be added to the matrix after M0 inventory.

| ID | Feature | Required capabilities |
|---|---|---|
| F01 | Identity | Login, logout, current profile, password/update flows and configured federated login flows if present in baseline; no self-registration unless upstream supports it |
| F02 | Tenants | List/search/page, create, detail, edit, delete, tenant switching, upstream gateway policy and quotas, authorized context |
| F03 | Users | Global users CRUD, active/admin state, password operations, tenant membership assignment/removal and scoped permissions |
| F04 | API keys | Global and tenant key list/create/revoke; one-time reveal and safe copy; no secret recovery unless upstream supports it |
| F05 | Gateway management | List/search/page, create, view, update/delete, EUI, tenant, metadata/location, gateway configuration/certificates if upstream exposes them |
| F06 | Gateway diagnostics | Last seen, upstream status, metrics/statistics, gateway radio frames and available regional data |
| F07 | Device profile | List/create/update/delete, RF and MAC parameters, region/revision, activation, classes B/C, relay options, codec, measurements, tags, applicable ADR options; profile-based device creation |
| F08 | Global profiles/templates | Browse/search/select global profiles; CRUD or administration only where upstream permits; template application and import/operator guidance |
| F09 | Applications | List/create/read/update/delete, tags, device inventory, links to multicast groups and relays; correct tenant scoping |
| F10 | Integrations | List configured and supported integration types; configure/edit/delete each type surfaced by pinned UI; validation, sensitive credentials and certificate operations where present |
| F11 | Devices | List/search/page, create/read/update/delete, DevEUI, assigned app/profile, disabled state, tags and variables; supported bulk operations with per-item outcomes |
| F12 | Device activation | OTAA keys create/update/delete; ABP activation and deactivation; view session fields, random DevAddr, nonce reset and supported activation utilities |
| F13 | Downlink queue | Queue list, enqueue, flush and supported individual actions; FPort, confirmation flag, bytes/JSON where supported, scheduling options if baseline supports them; never imply delivery from enqueue |
| F14 | Device diagnostics | Dashboard/status, link and decoded measurements, frames, device events, raw payload representations; read from upstream only |
| F15 | Multicast | Group CRUD, devices and gateways membership where supported, parameters, queue and send/flush operations; require confirmation for disruptive operations |
| F16 | Relay | Relay discovery, attached device management and other relay workflows in baseline; validate capability prerequisites |
| F17 | Network overview | Global/tenant summary, device/gateway status counts, available metrics, navigation to resources, global search |
| F18 | System metadata | Upstream version/settings, region identifiers/config metadata, available options and capability awareness; only allowed settings mutations |
| F19 | Cross-cutting UI | Pagination/search, refresh, safe errors, empty state, transitions, keyboard use, theme, permissions, session management |
| F20 | Deployment | All-in-one and standalone, readiness, upgrade and backup instructions; no manual install of bundled components |
| F21 | Parity discovery | Additional upstream UI workflows discovered at M0 tracked and implemented or explicitly owner-approved exceptions |

### Functional behavior
- List responses use server pagination and upstream filter support; sorting only when supported or clearly limited to current page. Search and filters must never silently act on just the visible rows as though global.
- Use resource IDs returned by ChirpStack (UUID, EUI, etc.) and preserve leading zeros. Canonicalize EUI to lowercase 16 hex chars at the boundary; never store as numbers.
- Validate fields using version-matched protobuf definitions and upstream semantics. Do not guess regional or radio values. Forms must round-trip fields without resetting hidden or unknown settings: read latest full resource before replacing, retain non-editable fields, detect stale change where feasible; document upstream limitations.
- Delete, deactivate, reset, queue flush, membership removal and sending downlinks require a clear confirmation with target and consequences. Never automatically retry mutations or destructive operations after uncertain results; refresh and explain uncertainty.
- Distinguish saved configuration, queued payload, transmitted/acknowledged state and failed operations. Do not display false online/delivery metrics. Use real timestamps, units and upstream indicators; missing data is unknown.
- Tenant context is not a security boundary alone; upstream identity and permissions plus resource checks enforce it. A user can navigate only authorized contexts; forbidden requests cannot be made successful via URL changes.
- Device or integration keys and secrets: authorized explicit reveal/edit only, masked default; keys excluded from list responses, caches, logs and telemetry. Never assume masking a field means upstream supports keeping the key unchanged.
- Handle unsupported RPCs, version mismatch and feature-disabled state explicitly. Do not silently fall back to privileged credentials.

## 5. Non-functional requirements (proposed engineering targets)

| Area | Target |
|---|---|
| Compatibility | One pinned ChirpStack v4 version at first; support additional tested versions deliberately |
| Performance | Typical list of 25–50 on local LAN: p95 API response < 1 s excluding upstream outages; measured on documented test environment, not guaranteed for all networks |
| Scalability | Paginated lists, bounded queries, no unbounded streams or client-side full fleet scans; test at 1,000 synthetic device records if feasible |
| Availability | Service restarts recover without manual data restoration; stale/outage UI truthful; no independent resource cache persistence |
| Security | TLS in production, secure cookie, upstream per-user authorization, input validation, secret redaction, no default production credentials |
| Accessibility | Keyboard navigation, semantic labels, focus management and contrast target WCAG 2.2 AA; test primary flows |
| Observability | Structured sanitized logs, correlation ID, liveness/readiness, upstream latency and error counters; no high-cardinality resource secrets |
| Maintainability | Strict TS, reusable gRPC adapter, schema contracts, modular features, pinned dependencies, documented ADRs, automated checks |
| Deployment | Build and run from Compose, named volumes, documented safe upgrade/rollback and separate config for development |

These targets are design/acceptance goals and must be validated or explicitly revised with the owner, not represented as measured facts.

## 6. Phase 1 exit
All baseline UI actions mapped, tested and marked Verified, Not applicable (feature disabled or operator-only with rationale), or owner-approved exception. Both Docker modes tested. Permission and cross-tenant negative tests pass. A clean install and restart preserve ChirpStack data; no direct DB calls or secret exposure. Visual UI is independently designed. Documentation enables a new engineer to install, configure, test and troubleshoot without relying on this chat. Hardware-dependent flows may require separate lab validation; clearly report evidence and outstanding items.
