# UI and interaction specification

## Product identity

Brand: ByteCraft LoRaWAN. Repository: bytecraft-lorawan. Tagline (optional): Engineering connected systems. Create a visually distinct design from the upstream UI; functional parity does not mean visual cloning. Follow the VPP design guide throughout ByteCraft. Use locally bundled Inter Variable, tabular numbers, a 14 px base, 16 px panel titles, 13 px section headings and 12 px labels and supporting text. Use sentence case for interface labels.

Use shared surfaces and spacing from `apps/web/src/styles.css`. Panels use a 12 px radius, thin border, subtle shadow and divided header. Dialogs use a 10 px radius with a fixed heading and scrollable body. Place actions at the right and allow wrapping. Pair labels with controls horizontally when the field has space, stacking them in narrow columns. Keep native selects and use segmented buttons for short choices. Controls are 34 px high on desktop, 32 px on short desktops and 38 px on phones.

The gear opens **Application settings** on sign-in and within the shell. Appearance offers Light (default), Dark and System, teal (default), indigo or green accents, and System or Reduced motion. Store those choices locally in this browser. Respect system motion reduction in either mode. Theme changes apply immediately to dialogs and do not interrupt live data.

Desktop-first for network administration, responsive at tablet/mobile sizes: collapsible sidebar, horizontally scrollable tables with accessible labels, mobile-friendly forms, no hidden mandatory controls. Use semantic landmarks, keyboard navigation, focus rings, focus restoration on dialogs, proper input labels, descriptions and error associations. Respect reduced motion. Never convey status by color alone.

## Navigation and access

| Section | Pages / tabs |
|---|---|
| Authentication | Login, allowed provider(s), profile, password if supported |
| Overview | Global or tenant dashboard and scoped search |
| Administration | Tenants, global users, global API keys, profile templates/global profiles, upstream metadata as allowed |
| Tenant | Overview, personal device Dashboard, users, tenant API keys, tenant config |
| Gateways | List, create, edit, overview, metrics, frames, supported certificate/config controls |
| Device profiles | List, create/edit, template selection, general, radio, join, class, codec, relay, tags, measurements |
| Applications | List, create/edit, application overview, devices, integrations, multicast groups, relays |
| Device | Overview, event stream, frame stream, activation/keys, queue, measurements, link metrics, edit |
| Multicast | Group overview, memberships, queue, settings |
| Relay | List, attached devices and supported controls |

Use explicit tenant selection and breadcrumbs containing authorized context, human-readable labels plus stable resource IDs. Navigation derived from profile and verified permission model; a hidden tab is not security. Direct-link requests are API-authorized and show access denied or not found consistently. Preserve valid filters through URL query parameters without sensitive values. Clear query cache, streams and context on logout/session loss/identity or tenant change.

The tenant **Dashboard** links from the sidebar below **Overview**. Add a number, line chart, status or table, then select an application, device and available field. Edit layout provides drag handles and keyboard move controls, with Save, Cancel and Reset layout. Widget order becomes the reading order on a phone. Saved choices are per account and tenant in the current browser. Readings use the existing device metrics APIs, and an unavailable or denied source shows its actual state.

## Core page pattern

Header: title, contextual description, primary action permitted by role. Filters/search and refresh; server-paginated table (25 default, 50 and 100 options), total count where available; accessible actions menu and optional selectable rows for supported bulk flows. Table skeleton during first load; stale-data banner if refresh failed, with last successful time; empty explanation plus create action if permitted. No fake counts, "online" guesses, loading forever or blank error screens.

Details: identity/status summary, important metadata, tabs grouped by workflow, optional copy buttons for non-sensitive IDs, edit link. All timestamps shown in operator timezone with UTC available; null displays em dash/unknown. Metrics label units and aggregation, time selection constrained by upstream; missing samples remain gaps, not zeros. Diagnostics stream shows connection/disconnection state, last event time, dropped count, pause display, reconnect and clear local buffer. View raw JSON as escaped text; never execute HTML or scripts.

Forms: accordions/tabs for complex profiles; inline and top-level errors, required markers, conditional fields driven by actual supported flags. Preserve entered values on safe validation error. Load upstream select options (regions, tenants, profiles etc.). Confirm abandoning dirty form. Disable double submits, keep server errors visible, no automatic destructive retry. Never default RF parameters guessed by UI.

## Workflow details

- Login: upstream identity email/password, safe generic error, optional provider if configured, rate limit feedback. Avoid asking for API token in regular user login. Profile displays role/context and logout.
- Tenants/users: create/modify authorized fields; adding existing user vs creating user clearly separate; show permissions as version-matched flags, not invented roles; confirmation for removal.
- Gateway: canonical 16-hex ID; name/description, location and metadata as supported; no default location fake. Gateway status from upstream. Certificate generation/download explicitly authorized, reveal once and never cache. Show gateway bridge setup guidance outside mutation forms.
- Profiles: distinguish global template copy from a linked shared global profile. Conditional ABP/OTAA, class B/C, relay fields, data rate and MAC versions. Codec editor is text; allow syntax errors from upstream; no execution in browser/BFF. Measurements and tags support key-value editor with duplicate checking.
- Apps/integrations: list device counts only when obtained; typed form per supported integration, mask secret by default, explain secret preservation/rotation semantics; no raw secret default in list.
- Devices: profile selector and activation type guide; keys and activation shown in separate authorized tabs. Explicit reveal with auto-hide and no browser persistence. Distinguish saved device registration from successful network join. Downlink requires review of FPort, payload/JSON, confirmed flag, destination and mutation confirmation; show queue ID and upstream result, not delivery inferred from enqueue. Nonce reset and deactivation warn about operational effects.
- Bulk operations: confirm exact scope and selected count; never apply to undisplayed matches without clear selection and supported API; show per-item success/error, refresh affected resources. No retry all automatically.
- Multicast: group members and RF config, queue actions with confirmation including recipients; relay: supported selection and detach flow with capability warnings.
- Dashboard: cards for actual authorized device/gateway aggregates, upstream metrics, link to filtered inventories. Global search only within upstream-authorized resources. No fabricated analytics or external map dependency without approval.

## State handling and acceptance

Every page has loading, empty, success, denied, offline, stale and error behavior. Every mutation has pending and confirmed/failed/uncertain outcome. Test desktop 1440px and mobile 390px, keyboard-only core workflows, light/dark color contrast, 401 redirect without exposing previous identity cache, cross-tenant direct link and loss of permission. Design system includes Button, Input, Select, DataTable, Badge, Dialog, Alert, Tabs, Toast, Skeleton, Breadcrumb, Chart, and SecretField; avoid rebuilding accessible primitives.
