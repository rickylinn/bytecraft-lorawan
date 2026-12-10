# Security and identity

## Threat model

Unauthorized users and tenants, stolen sessions, browser XSS/CSRF, exposed upstream tokens and device keys, malicious integration config, compromised container, unsafe gateway/network exposure and accidental destructive/downlink operations. Treat all client inputs and upstream strings as untrusted. Trust boundary is the BFF and ChirpStack, not the UI.

## Session design — approval-gated at M1

Preferred design: use version-verified ChirpStack login and profile RPCs. Server retains user bearer credential in an in-process bounded session map keyed by a cryptographically random opaque session ID, not browser storage. Browser receives only a session cookie. Do not retain password after the call. Avoid separately issued admin API tokens for interactive access.

This is deliberately single-replica Phase 1 with no new persistence. Restart logs users out. Set explicit idle and absolute lifetime (proposed 30 minutes idle, 8 hours absolute, never beyond upstream validity), rotate ID at login, delete on logout, use random 256-bit IDs, cap sessions and sweep expired entries, protect process memory and crash dumps. Never return upstream JWT to the browser. Session validity depends on live upstream authorization; refresh profile and enforce upstream errors. Re-evaluate long-lived streams at bounded checkpoints; cancel on expiry, logout or permission denial. Record logout limitations if upstream sessions are not revocable. Federated login requires verified state/nonce, callback and PKCE where applicable; no custom insecure identity shortcuts. If design cannot support baseline login, escalate and obtain owner decision, not silent fallback.

## Authorization matrix

M0 mapped the release handlers and ran a native gRPC smoke sample. M1 tests the resulting access boundaries with real roles. See the [pinned action and validator inventory](CHIRPSTACK_PARITY.md). The following is a policy direction, not a claim about every upstream role flag.

| Principal | Expected boundary |
|---|---|
| Global admin | Upstream-authorized global/tenant administration |
| Tenant admin | Assigned tenant(s) only, including allowed membership and resource management |
| Tenant scoped device/gateway admin if supported | Only upstream-granted device/gateway operations for assigned tenants |
| Application assignment | Upstream-authorized access to the assigned applications. Honor the read-only flag per application. |
| Device-profile assignment | Upstream-authorized access to the specifically assigned profile. Verify allowed operations using the pinned validators. |
| Regular tenant user | Upstream-authorized reads only, no unsupported mutation |
| No valid session | Login/public-health only, no protected resources |

For every request, derive role/identity server-side, send that user's credential as per-RPC metadata, rely on upstream authorization and validate route resource relationships. Never accept user ID/tenant role from request as proof. Do not fetch data using global API token then filter on UI. For nested routes, verify resource's actual parent association through authorized upstream reads; if identity lacks required access, fail closed. Normalize not found/permission denied to avoid disclosing foreign resource existence. A data fetch or SSE stream cannot use a more privileged fallback credential.

## HTTP security
- Same-origin production deployment, no broad CORS. Cookies HttpOnly, Secure, SameSite=Lax (or stricter when compatible); __Host- prefix with path / and no Domain for production HTTPS. Loopback HTTP only explicit dev config. Never allow insecure production cookie fallback.
- CSRF protection on every non-safe browser request, including login/logout: validate origin and enforce an appropriate CSRF token strategy; no GET side effects. Federated callbacks use verified state/nonce. No bearer/query token in URLs.
- TLS browser to reverse proxy and native gRPC TLS on remote upstream; verify hostname/CA. No skip certificate validation setting for production. Explicit plaintext only on trusted bundled/internal network or local dev. Harden proxy trust (only actual proxy addresses).
- CSP restrictive: scripts self; no unsafe eval; frame-ancestors none, content-type nosniff, referrer policy, HSTS on production HTTPS. No dangerous raw HTML rendering. Validate request and response schemas, size caps (proposed 1 MiB general; specific bounded limits for supported codecs/payloads), login throttling by source and account identifier, bounded JSON parsing and queue sizes.
- No frontend arbitrary URL configuration, generic RPC proxy or backend request to UI-supplied integration URLs. ChirpStack integration destinations may themselves cause server-side egress; warn and restrict with operator/network controls, not Bytecraft probing.

## Secrets and logging
- Operator-only secrets via mounted files or environment injection, never Git/build layers, browser bundle or .env.example actual values. Restrict file permissions (0600 where possible). Redact passwords, API tokens, cookies, app/network/session keys, integration tokens, Authorization, certificate private keys and secret-bearing request paths/bodies.
- Protected responses no-store. Secret reveal requires distinct authorized action, explicit user confirmation where appropriate and short-lived display with cache disabled. API key creation response one time if upstream supports only creation reveal; never invent secret retrieval. Sensitive fields omitted from ordinary lists, logs, error traces, browser analytics and retained diagnostics. Device payloads may be sensitive; restrict diagnostic content and logs.
- Audit-worthy events: sanitized actor ID, operation, resource ID if non-sensitive, target context, result, timestamp, correlation ID. No separate persistent audit DB; operator controls collection and retention of structured logs. Avoid log injection.
- For bundled install, require unique generated credentials, rotate initial ChirpStack admin password before non-loopback exposure, explicitly configure broker ACL/auth and limit ports, no public PostgreSQL/Redis. Protect backup encryption/permissions, keep keys out of repo. Image scans and dependency review; no root runtime for Bytecraft unless justified.

## Required negative tests
Expired cookie, session replay after logout, malformed/forged ID, invalid credentials throttle, CSRF from another origin, XSS text in labels/codec, unauthorized role mutation, cross-tenant list/detail/write/stream by UUID and EUI, membership revoked mid-session, remote TLS invalid certificate, accidental token in response/log, redaction on RPC failures, direct API request without UI, secret endpoint permission denial. Include test artifacts only sanitized. Security gaps block milestone completion.
