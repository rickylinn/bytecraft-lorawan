---
version: alpha
name: ByteCraft Design Guide
description: "Visual standards for ByteCraft LoRaWAN. Neutral surfaces, fine borders, compact controls and clear signals for network operators."
colors:
  background: "#FFFFFF"
  foreground: "#050B14"
  card: "#FFFFFF"
  paper: "#FAFAFA"
  muted: "#F5F5F5"
  muted-foreground: "#595F68"
  border: "#EBEBEB"
  input: "#767B83"
  action: "#050B14"
  action-foreground: "#FFFFFF"
  highlight: "#B2ED1D"
  highlight-foreground: "#050B14"
  highlight-ink: "#48640C"
  ring: "#00695F"
  success: "#2F7657"
  warning: "#A35C00"
  destructive: "#B82D31"
  info: "#2563EB"
typography:
  page: { fontFamily: "Inter Variable", fontSize: "24px", lineHeight: "32px", fontWeight: "600" }
  panel: { fontFamily: "Inter Variable", fontSize: "16px", lineHeight: "24px", fontWeight: "600" }
  section: { fontFamily: "Inter Variable", fontSize: "13px", lineHeight: "20px", fontWeight: "600" }
  body: { fontFamily: "Inter Variable", fontSize: "14px", lineHeight: "20px", fontWeight: "400" }
  label: { fontFamily: "Inter Variable", fontSize: "12px", lineHeight: "16px", fontWeight: "500" }
  button: { fontFamily: "Inter Variable", fontSize: "14px", lineHeight: "20px", fontWeight: "500" }
  metric: { fontFamily: "Inter Variable", fontSize: "22px", lineHeight: "28px", fontWeight: "500" }
  metric-lg: { fontFamily: "Inter Variable", fontSize: "32px", lineHeight: "40px", fontWeight: "500" }
rounded:
  none: "0px"
  md: "4px"
  lg: "6px"
  full: "9999px"
spacing:
  tight: "4px"
  inline: "8px"
  control-x: "12px"
  stack: "16px"
  group: "24px"
  section: "32px"
  control-compact: "32px"
  control: "34px"
  control-mobile: "38px"
  touch: "44px"
  table-row: "40px"
  icon: "16px"
components:
  button:
    backgroundColor: "{colors.action}"
    textColor: "{colors.action-foreground}"
    typography: "{typography.button}"
    rounded: "{rounded.md}"
    height: "{spacing.control}"
    padding: "{spacing.control-x}"
  input:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    height: "{spacing.control}"
    padding: "{spacing.control-x}"
  card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.md}"
    padding: "{spacing.stack}"
  table-row:
    height: "{spacing.table-row}"
    typography: "{typography.body}"
  metric:
    textColor: "{colors.foreground}"
    typography: "{typography.metric}"
---

# ByteCraft Design Guide

Design every ByteCraft LoRaWAN screen around three questions. Which tenant and resource am I looking at? How fresh is the data? What can I safely do next?

This guide governs all UI changes, including sign-in, shared components, dashboards, charts, dialogs and responsive states. [UI_SPEC.md](docs/UI_SPEC.md) defines behavior and workflows. The [Chinese design reference](docs/references/bytecraft-design-guide.md) provides background only.

## Applying the guide

The front matter describes the target light theme. The app currently uses the earlier appearance described in ADR 079. Apply these rules within the approved scope of each change. Reuse [shared controls](apps/web/src/components/ui) and [theme variables](apps/web/src/styles.css). If a control still has the previous styling, keep it consistent across routes and flag the difference. Change shared defaults centrally when that work is in scope. Never patch a single page to simulate a new theme.

## Color and emphasis

Use white space, thin rules and aligned text to organize the workspace. Keep the sidebar, table headings and hover states neutral. Give the current navigation item a distinct weight and `aria-current`. Reserve lime for a small signal beside a confirmed live reading. Use dark ink on lime and `highlight-ink` for green text on a light surface. Never infer device health from the presence of a reading.

| Role | Light | Dark | Use |
| --- | --- | --- | --- |
| Background and card | `#FFFFFF` | `#050B14` | Canvas, panels and tables |
| Foreground | `#050B14` | `#FAFAFA` | Headings, readings and body text |
| Paper / muted | `#FAFAFA` / `#F5F5F5` | `#151A19` / `#262626` | Header rows, hover and selection |
| Muted foreground | `#595F68` | `#B7BDC5` | Timestamps, descriptions and units |
| Border / input | `#EBEBEB` / `#767B83` | `#343434` / `#9098A3` | Dividers / essential control boundaries |
| Action fill / text | `#050B14` / `#FFFFFF` | `#FFFFFF` / `#050B14` | Primary action and confirmation |
| Highlight / text on highlight | `#B2ED1D` / `#050B14` | `#B2ED1D` / `#050B14` | Live signal |
| Highlight ink | `#48640C` | `#B2ED1D` | Signal label |
| Focus ring | `#00695F` | `#33CAB3` | Default keyboard focus |
| Success / warning | `#2F7657` / `#A35C00` | `#6AD09D` / `#FBBC55` | Confirmed result / attention needed |
| Destructive / info | `#B82D31` / `#2563EB` | `#FF918C` / `#60A5FA` | Destructive action or error / information |

Use semantic utilities such as `bg-card`, `text-foreground` and `border-border`. Map new roles in the shared theme before using them. Keep raw colors and per-theme overrides out of feature components. Use the selected accent for interactive cues such as links and focus. Keep status meanings stable across accents. Pair each status with text.

Preserve Light (default), Dark and System, plus teal (default), indigo and green. Keep [initial paint](apps/web/public/theme.js) and the [React provider](apps/web/src/lib/theme.tsx) in sync. A settings change must reach open overlays without resetting forms or interrupting streams.

## Type, layout and depth

- Use locally bundled Inter Variable and the type roles above. Use sentence case and tabular figures. Keep identifiers selectable and preserve their case and leading zeros. Use the system monospace stack for code and raw payloads.
- Space related items by 4–8 px, form rows by 12 px and groups by 16–24 px. Leave 32 px between major sections. Align adjacent panels at the top and let content determine height.
- Keep the tenant, breadcrumbs and resource name visible. Put the main permitted action at the right of the title row. Wrap actions on narrow screens, collapse navigation into a drawer and stack fields in reading order. Confine horizontal scrolling to labelled table or code regions.
- Give panels a 1 px border, a simple header and a 4 px radius. Avoid nested cards, gradients and decorative shadows. Reserve shadows for floating surfaces and dragged widgets. Outline dark overlays. Use 6 px for media and full rounding for switches, avatars and status dots.
- Use the shared control height of 34 px, 32 px on short desktops and 38 px on phones. Aim for a 44 px touch area with padding and spacing. Treat row and control heights as minimums when content wraps or text scales.

## Components and operator feedback

| Surface | Rules |
| --- | --- |
| Actions | Give one action visual priority per task. Use a verb and object such as “Add gateway”. Use outline or ghost controls for secondary actions. Give icon buttons accessible names and use 16 px Lucide icons that inherit text color. |
| Forms | Keep labels visible and associated. Align labels beside fields where space allows and above them on narrow screens. Use native selects and segmented controls for short choices. Link errors to fields, focus the first error and preserve safe input. |
| Dialogs | Keep the title visible, scroll the body and restore focus on close. Name the target and consequences before a destructive action. Prevent duplicate submissions. Show uncertain outcomes explicitly and never automatically retry a write. |
| Tables | Align numeric columns to the right. Keep units and sort order clear. Provide keyboard access to row actions and the full text of truncated values. Keep filters and pagination usable on phones. |
| Metrics and charts | Show label, value, unit, aggregation and time range. Use one neutral line for a single series. Distinguish multiple series with direct labels and line styles. Provide a text or table alternative. Leave missing samples as gaps. Only draw known thresholds. |
| Live diagnostics | Show connection state and last event time separately. Distinguish paused display from a lost connection. A queued downlink means “Queued”. Claim delivery only with evidence. |
| Secrets | Mask sensitive values by default. Use the shared secret field for authorized reveals. Keep secrets out of URLs, storage, screenshots and logs. |

On first load, match skeletons to the expected content. An empty list explains what is absent and offers a permitted next action. A failed refresh shows the last successful time and marks retained data stale. Clear protected content on access loss or a change of identity or tenant. For read failures, give a safe explanation and a retry action. Never present missing or denied data as zero.

## Interaction and review

Use a visible, offset focus ring at least 2 px wide. Keep keyboard order aligned with reading order and provide buttons for drag operations. Limit hover transitions to 150 ms and overlay transitions to 200 ms. Honor both system and application reduced motion. Avoid looping effects and animated counters.

Before shipping a UI change, follow the [testing guide](docs/TESTING.md) and check the affected states.

- Inspect 1440 px and 390 px layouts, keyboard navigation, focus return and touch access.
- Check light and dark surfaces, accent choices and reduced motion. Target WCAG 2.2 AA, including 4.5:1 contrast for ordinary text and 3:1 for essential control boundaries.
- Exercise loading, empty, success, stale, denied, disconnected and error states where applicable. Verify permission changes and pending, failed and uncertain writes.
- Record what was tested and any remaining differences from this guide. Keep evidence free of secrets.
