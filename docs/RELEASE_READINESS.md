# Release readiness report: 0.1.0-rc.1

Date 2026-12-11. Branch `milestone/m10-release`, based on the approved M9 merge `a3c1362`. State: **awaiting owner approval**. This is a release candidate. Nothing is published, and a final release, a license and any publication need separate owner decisions ([licensing review](LICENSING_REVIEW.md)).

## Summary

Bytecraft covers every pinned ChirpStack v4.20.2 web UI action listed in the [parity inventory](CHIRPSTACK_PARITY.md), in both deployment modes, with per-user ChirpStack authorization. M10 added:
- hardened, versioned images;
- WCAG 2.2 AA checks;
- a measured performance baseline;
- backup, restore, upgrade and rollback scripts with a passing rehearsal;
- an operator guide.

Before a production release the owner must decide the items under [Open decisions](#open-decisions). The main ones are the third-party image findings that Bytecraft cannot fix, the license, and publication.

## Supported versions and platforms

| Component | Supported | Evidence |
|---|---|---|
| ChirpStack | v4.20.2 only (source `fbdd5bf`, image digest pinned) | Real gRPC suites in every stack run |
| Gateway bridge | chirpstack-gateway-bridge 4.1.2 (bundled, optional UDP profile) | Synthetic uplink in the M8 suite |
| PostgreSQL / Redis / Mosquitto | 18.7 / 8.12 / 2.1, digest-pinned (bundled) | Stack runs; backup and restore rehearsal |
| Host | linux/amd64 and linux/arm64, Docker Engine with Compose v2 | amd64 in hosted CI (Ubuntu 24.04); arm64 locally (Docker Desktop on macOS, Linux VM) |
| Browsers | Current Chromium (tested). Firefox and Safari: expected to work, not tested | Playwright Chromium |
| Bytecraft images | `bytecraft-api` / `bytecraft-web` 0.1.0-rc.1, built locally | `build-release.sh` manifest |
| Deployment modes | Bundled; standalone over TLS gRPC with CA and host-name checks | Both run every shared browser spec |

Not supported: other ChirpStack versions, more than one API replica, and federated (OIDC/OAuth2) sign-in.

## Acceptance groups

| ID | Group | Status | Evidence |
|---|---|---|---|
| T01 | Reproducible build | Pass | Fresh clone, frozen lockfile, lint, types, unit tests and build ([M10 verification](M10_VERIFICATION.md)). OpenAPI and the generated client are checked for drift. Images are reproducible by image ID per manifest; they are not byte-identical, because current distribution fixes are applied at build time (ADR 071). |
| T02 | Real upstream | Pass | 61 real gRPC tests against the pinned server; 49 bundled and 28 standalone browser tests |
| T03 | Auth | Pass | Unit tests and stack checks for sign-in, cookies, CSRF, expiry, sign-out replay, restart invalidation and throttling |
| T04 | Access boundaries | Pass | Role matrices across two tenants. New: a member removed mid-session loses access immediately. |
| T05–T11 | Feature groups | Pass | M3–M9 suites, rerun in this candidate |
| T12 | Resilience | Pass | Upstream stop/start gives 503 then recovery; no write retries; invalid TLS refused; volumes survive recreation. New: backup and restore. |
| T13 | UI | Pass | axe-core WCAG 2.2 A/AA on 28 pages in light and dark themes, device tabs, a dialog and a phone layout; keyboard sign-in, skip link and dialog focus return (ADR 072) |
| T14 | Docker | Pass | Fresh bundled and standalone installs on new volumes each run; identical images in both modes; health checks; restart; backup, restore, upgrade and rollback rehearsal; secret scan of service logs |
| T15 | Performance | Pass | 1,000-device fleet; every p95 at or below 107 ms against a 1 s budget; API memory bounded (below) |
| T16 | Security | Pass with open items | Negative test suite complete; Bytecraft images patched; third-party image findings listed below for owner decision |
| T17 | Parity | Pass | Every pinned UI action traced to RPC, route, role and test. The named hardware exceptions were approved by the owner. |

## Security

Bytecraft's own code:
- `pnpm audit` reports no known vulnerabilities.
- The browser stores only the theme choice.
- Markup in user-supplied names is rendered as text.
- Service logs and every API response are scanned for credentials on each run.
- nginx no longer reports its version.

Image findings at critical and high severity (`docker scout cves`, 2026-12-11):

| Image | Before M10 | Now | Remaining, and why |
|---|---|---|---|
| bytecraft-web | 36 critical, 107 high | 0 critical, 2 high | musl CVE-2026-107891 and busybox CVE-2026-140044. The fixed packages are not yet in Alpine 3.24. nginx does not run either through untrusted input. Fixes arrive with a rebuild once Alpine ships them. |
| bytecraft-api | 0 critical, 32 high | 0 critical, 1 high | perl CVE-2026-148636, CPAN::Meta::YAML quadratic parsing. Debian has no fix. Bytecraft never runs Perl or parses YAML. |
| chirpstack 4.20.2 | 1 critical, 12 high (Alpine base) | unchanged | Upstream image; already the newest 4.20.2 build. Only the maintainers can fix it, or the owner can approve a newer ChirpStack. |
| chirpstack-gateway-bridge 4.1.2 | 7 critical, 39 high (Go standard library, OpenSSL) | unchanged | Newest upstream release. It runs only with the optional `gateway-udp` profile. |
| postgres 18.7 | 4 critical, 30 high | unchanged | All in the Go standard library of the bundled `gosu` helper, which only switches users at startup. A newer image digest scans the same. |
| eclipse-mosquitto 2.1.4 | 0 critical, 13 high | unchanged | OpenSSL, cJSON, musl, busybox. Newest tag. The broker sits only on the internal backend network. |
| redis 8.12.2 | 0 critical, 1 high | unchanged | busybox |

A newer image digest of these upstream components would not lower the counts. Bytecraft does not rebuild third-party images: it would then be distributing modified upstream builds.

## Accessibility

axe-core 4.14.1 checks WCAG 2.0, 2.1 and 2.2 A/AA rules and runs in every stack run. M10 fixed four kinds of finding:
- badge text contrast, at 4.1–4.3:1 against a 4.5:1 minimum;
- a link inside text that was marked only by colour;
- the loading skeleton, which had a label but no role;
- dialogs that dropped focus to the page body on close instead of returning it to the button that opened them (WCAG 2.4.3).

A scripted keyboard walk-through of the rebuilt demo covered:
- sign-in with the keyboard alone;
- the tab order starting at the skip link, with a visible focus style on every stop;
- the user and theme menus (Enter, arrow keys, Escape, focus return);
- a dialog that keeps focus inside and returns it on close.

Automated rules and scripts cannot judge every success criterion, for example meaningful reading order, so this is evidence for WCAG 2.2 AA, not a certification. A human screen-reader pass is still recommended before a final release.

## Performance

The web entry chunk is 703 kB (219 kB gzip); before M10 the single bundle was 973 kB. Pages now load on first visit, and the build fails above 750 kB.

API baseline through the bundled web entrance, from the final stack run at `1a445bb` on arm64: 1,000 devices, 200 reads per endpoint at concurrency 10, all with zero errors.

| Endpoint | p50 ms | p95 ms | p99 ms |
|---|---|---|---|
| Device create (1,000 at concurrency 8) | 13.1 | 39.2 | 62.2 |
| Device list, first page of 50 | 25.1 | 106.5 | 146.8 |
| Device list, last page of 50 | 16.8 | 34.4 | 42.3 |
| Device list, name search | 15.0 | 61.0 | 133.9 |
| Device list, tag filter | 17.0 | 29.9 | 32.7 |
| Device detail | 14.1 | 21.7 | 26.8 |
| Application list | 5.7 | 19.3 | 24.1 |
| Gateway list | 3.4 | 7.2 | 8.6 |
| Tenant dashboard summary | 8.4 | 13.4 | 20.3 |
| Global search | 9.3 | 20.5 | 30.0 |

Results vary with host load. The previous stack run had a highest p95 of 75 ms, and a held lab 60 ms; the budget is deliberately loose for that reason.

In the final stack run, API memory went from 61 MiB to 199 MiB. In the held lab it was 62 MiB before, 82 MiB idle afterwards, and peaked at 190–210 MiB in each of three repeated runs, so it does not grow from run to run. Lists are paged at most 100 per request, live views are capped (ADR 064), and duplicate-name checks stop after 10,000 items.

These numbers were measured on one arm64 laptop and are baselines, not a service-level commitment.

## Operations

- [Operator guide](OPERATOR_GUIDE.md): installation, remote access, configuration, health, backup, restore, upgrade, rollback, troubleshooting.
- Rehearsal (`rehearse-upgrade.sh a3c1362`) passed in disposable projects:
  1. installed M9 and added an application;
  2. took a backup;
  3. upgraded to 0.1.0-rc.1, data present;
  4. rolled back to M9, data present;
  5. restored the backup into a new 0.1.0-rc.1 installation, data present and the administrator sign-in working.
- The rehearsal found and fixed two real problems:
  - Redis ignored a restored snapshot while in append-only mode.
  - The web image's nginx configuration was unreadable when it was built from a checkout made under umask 077.

## Named untested exceptions (owner-approved)

- Physical gateways, radio traffic, Basics Station.
- Relay forwarding, relay gateway reports, mesh.
- Over-the-air delivery of multicast and FUOTA.

No hardware is available (M4, M8 and M9 decisions). Downlink-generating actions have run only in the disposable lab.

## Open decisions

1. **Upstream image findings.** Accept the table above for a release candidate, wait for upstream rebuilds, or approve a ChirpStack version change. The last would be a new compatibility baseline.
2. **Software license and brand clearance** (ADR 019). Options are in the licensing review.
3. **Publication.** Registry, namespace and multi-architecture images. Not done, and not requested.
4. **Final version.** Promote 0.1.0-rc.1 to 0.1.0 after the decisions above.
5. **Redis 8 licensing** for a published bundle (RSALv2, SSPLv1 or AGPLv3), or a BSD-licensed alternative.
