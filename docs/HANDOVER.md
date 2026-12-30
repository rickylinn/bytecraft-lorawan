# ByteCraft LoRaWAN — Agent Handover

Last updated 2026-12-11.

## Current state

- M1 (Docker foundation and gRPC proof): **Approved.** Merged into `main` by squash through PR #2 at the owner's choice, so author metadata stays on the GitHub noreply identity. The individual M1 commits (`123cc69`, `5c51b63`, `6e9afac`, `b04c565`, `0310d9e`, `04c9b7c` and this documentation commit) remain viewable on PR #2.
- M2 (auth, application shell and navigation): **Approved** after the owner's manual review; squash-merged into `main` through PR #3. Evidence: [M2 verification](M2_VERIFICATION.md).
- M3 (administration): **Approved** with ADR 042; squash-merged into `main` through PR #4. Evidence: [M3 verification](M3_VERIFICATION.md).
- M4 (gateway management): **Approved** with ADRs 043–047; squash-merged into `main` through PR #5. Physical gateway and radio traffic verification remain pending hardware testing. Evidence: [M4 verification](M4_VERIFICATION.md).
- M5 (device profiles): **Approved** with ADRs 048–053; squash-merged into `main` through PR #6. Evidence: [M5 verification](M5_VERIFICATION.md).
- M6 (applications and integrations): approved after manual review and final hosted acceptance, then squash-merged through PR #7 at `5a15c3c`. M7 and M8 were approved and squash-merged through PRs #8 and #9.
- M9 (multicast, relays, relay gateways, FUOTA): **Approved** with ADRs 067–070; squash-merged into `main` through PR #10. Radio, relay and mesh paths remain named untested exceptions. Evidence: [M9 verification](M9_VERIFICATION.md).
- M10 (release readiness): **Approved** with ADRs 071–075; squash-merged into `main` through PR #11. Release candidate 0.1.0-rc.1, not published. Evidence: [M10 verification](M10_VERIFICATION.md), [release readiness](RELEASE_READINESS.md).
- Upstream: ChirpStack v4.20.2, source `fbdd5bf`, image digest pinned in `compose.yaml`.
- Git identity: this checkout sets a repo-local `user.name`/`user.email` to the owner's GitHub noreply address. Keep commits on that identity.

## M1 delivered

- `packages/chirpstack-client`: typed client generated from checksummed v4.20.2 protos (fingerprint enforced), one channel per upstream, the user's own JWT as per-call metadata (ADR 017, approved), 5 s read and 10 s write deadlines (ADR 030), cancellation, a single read retry and no write retry, sanitized errors, `InternalService` isolated in `src/internal/service.ts`, and the version-specific auth mapping isolated in `src/compat/v4_20_2.ts` (ADR 029).
- `apps/api`: validated config, `/health/live`, `/health/ready`, operator probe.
- `compose.yaml` (bundled) and `compose.standalone.yaml` on shared images; `infra/scripts/test-stack.sh` runtime suite.

## M2 delivered

- `packages/shared`: Zod contract shared by API and web; `docs/openapi.json` is generated from it (`pnpm --filter @bytecraft/api openapi`) and a unit test fails on drift.
- `apps/api`: in-memory sessions (`src/session/`), cookie/origin/CSRF policy, login throttles, `/api/v1/auth/*` and `/api/v1/tenants[/:id]`. ADRs 011, 031–035.
- `apps/web`: router (`src/app/router.tsx`), shell (`src/features/shell`), sign-in, Tenants, tenant overview, Account; navigation gated by role and delivered milestone in `src/lib/access.ts` (add a milestone to `DELIVERED` when its pages land).
- `tests/e2e-stack` + `playwright.stack.config.ts`: real-upstream browser suite run by `infra/scripts/test-stack.sh` (renamed from `test-m1.sh`), which also checks restart invalidation and scans logs for every fixture password.
- Dependencies respect the workspace `minimumReleaseAge`; never add `minimumReleaseAgeExclude` entries without owner approval — pin the previous release instead.

## M3 delivered

- `packages/chirpstack-client`: facade methods for TenantService (Create/Update/Delete, memberships), UserService and the internal API key RPCs; application and device-profile option lists.
- `apps/api/src/routes/admin.ts`: 22 routes (see [API_SPEC](API_SPEC.md)). PATCH routes get, merge, update, get (ADR 038). AddUser is gated by a live Profile check and links are validated first (ADR 036). Duplicates are pre-checked because v4.20.2 reports them as INTERNAL (ADR 037). Self-lockout guards and scoped key revocation (ADR 039). Audit events are logged without tokens.
- `apps/web`: tenant create/edit/delete (typed-name confirmation), tenant users list and member permission editor, global users (create, edit, set password, delete), global and tenant API keys with a one-time token reveal. Shared primitives: dialogs, confirm dialog, pager, mutation error (unknown outcome after timeouts), unsaved-changes guard.
- `packages/shared` `newPassword` mirrors upstream's 8–128 byte rule (ADR 040), also used by the M2 account form.
- Tests: `apps/api/src/admin.test.ts`, `packages/shared/src/index.test.ts`, `packages/chirpstack-client/src/admin.integration.ts` and `tests/e2e-stack/admin.spec.ts`; the stack fixture now seeds a spare user in no tenant.
- Upstream defect (ADR 042): GetTenantUser returns every member's application links and every UpdateTenantUser replaces them; no RPC lets an admin read a member's own assignments. ByteCraft fails closed: membership updates need the complete list plus `replaceApplications: true` (else 428), and the editor requires typing `replace` in a confirmation that lists the resulting assignments.
- `infra/scripts/test-stack.sh` runs each bundled browser spec file against a freshly restarted API: all identities sign in from one lab address, and the in-memory login throttle (ADR 032) stays at its approved limit instead of being relaxed for tests.
- Gaps (ADR 041): no "tenants of a user" view, no search in user or API key lists, no key creation time or last use.

## M4 delivered

- `packages/chirpstack-client`: GatewayService Create/Update/Delete, GenerateClientCertificate, GetMetrics, GetDutyCycleMetrics; gateway enums exported.
- `apps/api/src/routes/gateways.ts` (shared helpers moved to `routes/support.ts`): 8 tenant-scoped routes (see [API_SPEC](API_SPEC.md)). A gateway of another tenant under this tenant's path is 404 (ADR 043); duplicates and tenant gateway rules are named before writing; state comes only from ChirpStack's List (ADR 045); no location is `null`, stored upstream as 0, 0, 0 (ADR 044).
- Certificates (ADR 046): `BYTECRAFT_GATEWAY_CERTIFICATES=true` only when ChirpStack's `[gateway]` CA is configured; the bundled start script adds it when a CA is mounted at `/bytecraft/gateway-ca` (the lab mounts a throwaway one). Keys are returned once with `no-store`, never logged, stored or cached.
- `apps/web/src/features/gateways`: list (search, sortable headers, pager, 60 s refresh), add/edit form, detail (status, last seen, tags, metadata, setup guidance), metrics and duty cycle as inline SVG with value tables (ADR 047), certificate dialog, typed-ID delete. `M4` added to `DELIVERED`.
- Tests: `apps/api/src/gateways.test.ts`, `packages/chirpstack-client/src/gateways.integration.ts`, `tests/e2e-stack/gateways.spec.ts`; the fixture now exports the gateway admin. Browser specs must delete every gateway they create: the stack probe expects the seeded tenant to hold exactly one.
- Upstream gap: v4.20.2 registers an empty gateway ID as `0000000000000000`; the BFF requires 16 hex digits.

## M5 delivered

- `packages/shared`: the complete device profile contract (`deviceProfileFields`, strict create input, non-empty PATCH), every proto enum by name, catalog, region and ADR schemas. Enum names were checked against the generated v4.20.2 code (including upstream's odd `TS003_v200`).
- `packages/chirpstack-client`: DeviceProfileService create/update/delete, global list, GetByProfileId, vendor and catalog-device list/get/delete, ADR algorithms; `InternalService.ListRegions`/`GetRegion` in `src/internal/service.ts`.
- `apps/api/src/routes/profiles.ts` + `profileMappers.ts`: tenant, global, catalog and metadata routes (see [API_SPEC](API_SPEC.md)). Owner mismatch is 404 (ADR 048); PATCH merges over a fresh Get and keeps upstream-only fields (ADR 049); copy from the library is server-side (ADR 050); 1 MiB body limit on profile writes, also in nginx. The M3 option route was replaced by the full list (same `id`/`name`).
- `apps/web/src/features/device-profiles`: list with search and pager, tabbed editor (general, join, class B/C, codec, relay, measurements, tags, app layer) with conditional fields, per-tab error markers, region data rates and "use region defaults" from ChirpStack, a changed-fields-only PATCH, typed-name delete stating the device cascade (ADR 052), the profile library (global profiles, vendors, catalog devices, copy to tenant) and admin-only catalog deletes. `form.ts` and `rights.ts` are pure and unit-tested. New `Tabs` and `NativeSelect` primitives use the existing `radix-ui` package (no new dependency). Codec scripts are plain text (ADR 053). `M5` added to `DELIVERED`.
- Fixture catalog `infra/chirpstack/fixture-catalog` (fictional) and `infra/scripts/import-fixture-catalog.sh` using ChirpStack's CLI (ADR 051); `test-stack.sh` imports it.
- Tests: `apps/api/src/profiles.test.ts`, `apps/web/src/features/device-profiles/profile.test.ts`, `packages/chirpstack-client/src/profiles.integration.ts`, `tests/e2e-stack/device-profiles.spec.ts`; the stack fixture now exports `deviceAdmin`, `profileAdmin` and the seeded profile.
- Gaps: no device count before deleting a profile (ListDevices needs an application, ADR 052); v4.20.2 accepts unknown region configuration IDs and mismatched region/revision pairs, so ByteCraft validates choices itself; the web bundle exceeds Vite's 500 kB warning (762 kB before M5, 816 kB now), route-level code splitting is a later improvement.

## 401/403 contract (ADR 029)

Missing, forged and expired credentials and the Profile session check of a deactivated user return 401 `AUTH_REQUIRED`. A valid user without permission or with a foreign or missing resource gets 403 `ACCESS_DENIED`. Resource calls by a deactivated user also return 403, so the session layer must re-check Profile after a 403 and end the session if Profile returns 401.

## Test commands and actual results

Use Node 24.24.0 (`nvm install 24.24.0`); pnpm 11.29.0 rejects other versions.

| Command | macOS arm64 (local, M2) | GitHub `ubuntu-24.04` x86_64 |
|---|---|---|
| format, lint, typecheck, build | Passed | Passed (run 48516787453) |
| `pnpm test` | 52 passed | Passed |
| `pnpm test:e2e` | 2 passed | 2 passed |
| `pnpm audit --audit-level high` | No known vulnerabilities | not run in CI |
| `sh infra/scripts/test-stack.sh` | 11 integration + 8 bundled + 7 standalone browser tests, restart and Docker checks passed (linux/arm64) | M2: 11 integration + 8 + 7 browser tests passed on linux/amd64, run 48516787453 |

## Repository audit (M1 close)

No credentials, keys, tokens, 64-hex secrets, private addresses or secret files in tracked content or history. Two pushed commits (`6e9afac`, `b04c565`) carried a personal author email; the owner chose a squash merge so it does not enter `main`. Upstream licence notices ship with the protos, the EU868 region file and the API image. ByteCraft's own licence awaits the owner (ADR 019).

## Tenant device Dashboard v1

Approved 2026-12-14. The Dashboard follows Overview within a tenant and lives under `apps/web/src/features/tenant-dashboard/`. It reads native device measurement and link metrics via existing tenant/application/device routes. Its versioned layout stores only widget preferences in local storage per user and tenant. Upstream response values never enter that layout. Reordering supports a pointer grip and move buttons. See ADR 078 and the expanded monitoring browser test.

Local verification passed for 130 unit tests, two browser smoke tests, and 22 focused authorization and monitoring integration tests. The pinned Docker lab passed five bundled and four standalone monitoring browser scenarios. A synthetic loopback uplink populated all four widget types. The checks covered drag and keyboard reordering, canceled edits, reload persistence, and a forged cross-tenant selection. The initial FUOTA probe failure cleared on the full rerun. Commit `fae75d4` passed 61 integration, 49 bundled and 28 standalone browser tests locally and [hosted CI](https://github.com/rickylinn/bytecraft-lorawan/actions/runs/52717538117).

## Application-wide appearance

Follow the [ByteCraft Design Guide](../DESIGN.md) for every UI change (ADR 080). The [reference](references/bytecraft-design-guide.md) preserves the original visual examples. The checks below cover the earlier implementation. This guide update changed no running UI.

The owner extended [draft PR #20](https://github.com/rickylinn/bytecraft-lorawan/pull/20) on `milestone/tenant-dashboard` to cover the VPP design guide across ByteCraft. See ADR 079 and [UI specification](UI_SPEC.md). The gear opens application settings on the sign-in page and in the signed-in header. Styles live in `apps/web/src/styles.css` and shared controls in `apps/web/src/components/ui`. Keep initial paint in `apps/web/public/theme.js` consistent with the React provider in `apps/web/src/lib/theme.tsx`. The previous web image can be restored without data migration.

Local checks passed for formatting, lint, types, build, 130 unit tests and three browser smoke tests. The arm64 Docker regression passed 61 integration, 49 bundled browser and 28 standalone browser tests. This includes axe checks for both themes, settings, phone navigation and the tenant Dashboard. Count standalone results starting immediately after the performance baseline in `test-stack.sh`. The first standalone spec runs before the first standalone API restart.

After the final table, search and time-range adjustments, the rebuilt preview at `02c1d79` passed a 31-route width check at 390 px (dark green) and 1440 px (light indigo). The settings smoke test also exercises a 390 × 320 viewport. The PR checks track the full pinned regression on Linux amd64.

## Technical debt

- **Frontend bundle size** (recorded at the owner's request with M5 approval): the web build is one 816 kB JavaScript chunk (244 kB gzip), up from 762 kB on M4's `main`, above Vite's 500 kB warning. M6 measured 844.95 kB minified and 252.56 kB gzip. Planned fix: route-level code splitting with `React.lazy` for feature pages, then re-measure. Not a functional defect; track size in each milestone report until fixed.

## Known limitations

- Enabled OIDC/OAuth2 login unsupported and untested (needs a test identity provider).
- Sessions live in one API process; a restart signs everyone out and the API must not be scaled out.
- Global search and operator map/branding settings are not implemented yet.
- Missing and foreign resources both surface as 403; the UI must not present this as "not found".
- Upstream JWTs last one day and cannot be revoked (no Logout RPC); ByteCraft sessions must bound lifetime and drop the token on logout.
- No physical gateway, RF, Basics Station or backup/restore evidence.

## Exact next steps

All MVP milestones (M0–M10) are approved and merged. The post-RC tenant Dashboard and application-wide appearance update are awaiting review. Before a final release the owner must decide on the remaining third-party image findings, a software license (with the web third-party notices file), publication and the final version; see the [release readiness report](RELEASE_READINESS.md#open-decisions). Nothing may be published without approval. Phase 2 and 3 need new specifications and separate approval (MVP_PLAN).

## Local demo deployment

Demo logins for `admin` and `harbour.admin` were rotated on 2026-12-10 after an accidental display in agent tool output. Scripts that read `secrets/demo-credentials.txt` must never print its values.

The owner reviews milestones on a bundled stack run as Compose project `bytecraft-demo` with git-ignored settings and credentials in `secrets/` (`demo.env`, `demo-credentials.txt`, `demo-seed.mjs`). Use `docker compose -p bytecraft-demo --env-file secrets/demo.env --profile gateway-udp …`. Browse to http://127.0.0.1:3000 (not `localhost`; the origin check is exact). Never commit anything from `secrets/`.

## M6 resumption checkpoint

On 2026-12-11, confirmed M5 merge 836d33b, synchronized M6 tip 72d8689, repository-local noreply identity and the running demo. Preserved Claude's API and query work. The first backend fix verification passed 43/43 real integration tests. Commit 8e7f5d8 completes the application and integration UI. The local regression passed 96 unit tests, two smoke tests and the full pinned stack (43 integration, 29 bundled browser, 16 standalone browser). See [M6 verification](M6_VERIFICATION.md) for the checks, upstream status mapping, certificate handling and limits. The owner approved M6 after manual review and authorized M7. Linux amd64 Foundation passed on 851617e (run 48594388936).

The existing bytecraft-demo project completed an in-place rebuild on 2026-12-11. The before/after volume names and four resource counts matched. Two sample applications were added without integration destinations. Readiness and authenticated browser navigation passed. The stack is running at http://127.0.0.1:3000 for the owner's review.

## M7 development checkpoint

M6 PR #7 is merged at `5a15c3c` and local main matches origin/main. The M7 branch started at `979f882`. The typed DeviceService adapter is in `packages/chirpstack-client/src/devices.ts`. The app-scoped BFF and OpenAPI cover F11–F13, with authorization and secret handling in ADRs 059–062. The browser feature is in `apps/web/src/features/devices`. The isolated test stack exercises role-specific calls and real queue operations on disabled synthetic devices.

Initial local v4.20.2 integration passed 46 tests. A browser selector failure left the registration name blank; the test now addresses the exact input. Playwright traces, screenshots and failure page snapshots are disabled on the stack credential suite. The final local regression passed on implementation checkpoint `8986766`: 100 unit, 2 smoke browser, 47 real gRPC integration, 33 bundled browser and 19 standalone browser checks. Hosted Linux amd64 acceptance is tracked on the draft PR. On 2026-12-11 the demo was rebuilt in place with the M7 build (volumes kept) and given eleven sample devices through the API by the git-ignored `secrets/demo-devices.mjs`, which prints only device names. See [M7 verification](M7_VERIFICATION.md) for current scope, review steps and limitations.

## M8 development checkpoint

The owner authorized M8 on 2026-12-11. Branch `milestone/m8-dashboard` starts at the M7 merge `f91b667`. The API adds InternalService summaries, search, version and the three gRPC server streams (`packages/chirpstack-client/src/transport.ts` `serverStream`), device metrics, and the bounded SSE bridge in `apps/api/src/routes/monitoring.ts` (ADRs 063–066, confirmed). The web adds `/dashboard`, tenant summaries, header search, `/regions`, device Metrics/Events/Frames tabs and gateway frames (`apps/web/src/features/monitoring`). `BYTECRAFT_M1_LAB_UDP` points the tests at the lab gateway bridge for one synthetic loopback uplink. The final local regression passed (116 unit, 2 smoke, 54 integration, 38 bundled and 23 standalone browser tests). See [M8 verification](M8_VERIFICATION.md). Hosted Linux amd64 Foundation passed on `e1cda40` (run 48693755189). The demo at http://127.0.0.1:3000 was rebuilt in place with M8 (volumes kept). The owner approved M8 and ADRs 063–066 on 2026-12-11, and it is squash-merged through PR #9. M9 (advanced parity) requires separate owner approval before any work starts.


## M9 development checkpoint

The owner authorized M9 on 2026-12-11 and set four binding decisions:
1. Multicast enqueue/flush and FUOTA start are exercised only in the disposable lab. They are never pressed on the demo, and connecting real hardware needs new approval.
2. Relay, mesh and radio paths are named untested exceptions.
3. The firmware limit is measured on the running server.
4. Multicast keys are handled like M7 device keys.

Branch `milestone/m9-advanced` starts at the M8 merge `7c14f24`. The typed adapter is `packages/chirpstack-client/src/advanced.ts`, and the BFF is `apps/api/src/routes/advanced.ts` (ADRs 067–070). The web pages are in `apps/web/src/features/advanced`: application Multicast groups, Relays and Firmware updates; tenant Relay gateways; device-list "Add to…" selection actions. The real gRPC suite (`advanced.integration.ts`) measured the firmware limits: 4,177,920 B accepted with a fixed timeout, and 655,360 B with a calculated Class C/DR3 timeout. ByteCraft caps images at 4,128,768 B. The demo at http://127.0.0.1:3000 runs the M9 build (volumes kept). The owner approved M9 and ADRs 067–070 on 2026-12-11; it is squash-merged through PR #10. M10 requires separate owner approval before any work starts.

## M10 development checkpoint

The owner authorized M10 on 2026-12-11 with four decisions:
1. Images are built locally only.
2. M10 drafts the license options and the owner chooses.
3. Supported: ChirpStack v4.20.2 on linux/amd64 and linux/arm64.
4. Targets: WCAG 2.2 AA through axe-core plus keyboard passes, and measured performance budgets.

Release scripts are in `infra/scripts`:
- `build-release.sh` writes artifacts to the git-ignored `release/` and never pushes;
- `backup.sh` and `restore.sh` cover bundled installations;
- `rehearse-upgrade.sh <previous commit>` rehearses install, backup, upgrade, rollback and restore;
- `performance.mjs` runs from `test-stack.sh`.

`BYTECRAFT_IMAGE_TAG` selects the image tag (default `local`). Pitfalls already solved:
- Redis ignores a restored snapshot while in append-only mode.
- Compose override files drop attributes that services inherit through `extends`.
- Image file modes depended on the builder's umask.

The demo runs this candidate; its volumes are unchanged.

Hosted Linux amd64 Foundation passed on `0f7856d` (run 48724374042). The owner approved M10 and ADRs 071–075 on 2026-12-11, and it is squash-merged through PR #11.
