# M5 device profile management verification

Status: **Approved** by the owner on 2026-12-10, including ADRs 048–053, after the pre-merge checks below. A local demo (`bytecraft-demo`) holds six realistic tenant profiles and the fictional catalog for manual review.

Scope: [MVP_PLAN](MVP_PLAN.md) M5 (F07 device profiles, F08 profile library and vendor catalog, the region and ADR metadata of F18) against ChirpStack v4.20.2 (`fbdd5bf`, digest-pinned in `compose.yaml`). Every runtime result below comes from a disposable stack started by `sh infra/scripts/test-stack.sh`: real ChirpStack, PostgreSQL, Redis, Mosquitto and Gateway Bridge containers, random fixture identities and a fictional vendor catalog imported with ChirpStack's own CLI (ADR 051), all removed on exit. ByteCraft never touches ChirpStack's database and never runs codec scripts. Applications and devices are M6 and M7.

## Fields and operations checked against v4.20.2

Every `DeviceProfile` field in `api/device_profile.proto` is editable and round-trips through Create, Get and Update in the integration suite: name, description, region, region configuration, MAC version, regional parameters revision, ADR algorithm, codec runtime and script, flush queue on activation, uplink interval, device-status request frequency, OTAA, ABP RX1 delay/DR offset/RX2 DR/RX2 frequency, class B (timeout, ping-slot periodicity, DR, frequency, downlink only), class C timeout, tags, measurements, automatic measurement detection, every relay field (relay and relay end device, CAD periodicity, default channel, second channel frequency/DR/ACK offset, activation mode, smart enable level, back-off and all limit bucket sizes and reload rates), roaming, RX1 delay, app-layer parameters (TS003/TS004/TS005 versions and fPorts) and supported uplink data rates. `tenant_id`, `device_id`, `firmware_version` and `vendor_profile_id` are read-only. Enum names were compared with the generated code (11 enums). There is no template service in v4.20.2; global profiles and the vendor catalog replace it (ADR 050).

## Acceptance mapping (T07)

| Criterion | Evidence |
|---|---|
| Listing, search and pagination | Integration: members list only their tenant (`tenant_only`), search matches profile, vendor and device names, global lists use `global_only` and the catalog-device filter. Unit: query bounds and mapping. Browser: list shows region, LoRaWAN version, activation and class badges. |
| Create, edit, delete | Integration: tenant and device administrators create, update and delete. Browser (bundled): a device administrator creates a profile through every tab, edits it, and deletes it after typing the name. The dialog states that devices using it are deleted too; the integration suite proves that cascade (ADR 052). |
| Unedited fields preserved | Unit: PATCH merges over the stored profile and writes back every other field; a global PATCH keeps the catalog link. Integration: the catalog link survives an update that sends it empty. Browser: renaming sends exactly `{ name }`, and the stored profile is otherwise identical afterwards (ADR 049). |
| Region, MAC version, revision | Browser: saving without them is refused on the General tab ("Select a region.") with no guessed defaults; only regions this server runs are offered. Data-rate checkboxes come from `GetRegion` for the selected region. "Use region defaults" fills the ABP RX fields from ChirpStack's region. Integration: upstream accepts an unknown region configuration ID and odd region/revision pairs, which ByteCraft's own validation covers (ADR 049). |
| Conditional fields | Browser: ABP RX fields appear only when OTAA is off; ping-slot fields only with class B; relay end-device fields (relay only, activation mode) appear only for a relay-capable end device, and relay-only fields (relay enabled, CAD periodicity) stay hidden for it, as in ChirpStack; invalid submit jumps to the first tab with errors; duplicate measurement keys are refused. Unit: changed-field diff and form conversion. |
| Codec | Browser: JavaScript codec saved verbatim; the page shows that it runs in ChirpStack only; a script that would set a global flag is never executed. Unit: 200 KB scripts accepted, scripts over 256 KiB rejected (400), bodies over 1 MiB 413 (ADR 053, ADR 049). |
| Measurements, tags, relay, app layer | Integration: every field round-trips. Browser: measurements and tags saved as maps. |
| Library and templates | Integration: everyone reads global profiles and the vendor catalog; only global administrators write them or delete catalog entries; GetByProfileId; a copy is independent of the library. Browser (bundled): a tenant administrator browses vendor → device → profiles and copies the EU868 library profile into the tenant with a new name; the copy keeps the codec and has no catalog link (ADR 050). |
| Scoped permissions | Integration and browser `@both`: a member whose only right is a link to one profile can edit that profile, sees others as view only, and is refused (403 from ChirpStack) for other profiles, deletion and creation. Regular members see "View only" with readable tabs and get 403 for direct writes. Unit: button hints follow the v4.20.2 rules (`rights.ts`). |
| Cross-tenant isolation | Integration: outsiders and users without a tenant are denied. Browser `@both`: a member of tenant B gets 403 for tenant A's list and profile; a global administrator gets 404 for a tenant A profile under tenant B's path (read and write) and under the library path, and the stored profile is unchanged (ADR 048). |
| UI states | Loading, empty, error, permission denied, not found, stale data and unsaved-change guards reuse the M2–M4 primitives; read-only viewers can switch tabs. |

## Commands and results (2026-12-10, macOS arm64, linux/arm64 images)

| Command | Result |
|---|---|
| `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build` | Passed |
| `pnpm test` | 85 passed (10 files), including 12 API and 3 web profile tests |
| `pnpm test:e2e` | 2 passed (source smoke) |
| `pnpm audit --audit-level high` | No known vulnerabilities |
| `sh infra/scripts/test-stack.sh` | 35 integration tests (23 earlier + 12 M5), 24 bundled browser tests (6 admin, 8 auth, 5 gateways, 5 device profiles) and 15 standalone (TLS) `@both` browser tests, restart invalidation, identical images, readiness recovery and log secret scan passed |
| GitHub CI | Run 48583158300 on `c9ccaf8` (ubuntu-24.04, linux/amd64): full suite including `test-stack.sh` passed with the same totals (24 bundled + 15 standalone browser tests) |

## Pre-merge checks requested with the approval

| Check | Result |
|---|---|
| Delete warnings | Profile and catalog delete dialogs state that devices using the profile are deleted too, and now also state that ByteCraft cannot show how many (ChirpStack lists devices only per application; ADR 052). The browser test asserts both sentences. |
| Exposed demo credentials | During M5 a command printed part of the git-ignored demo credentials file into the agent's tool output (nothing was committed or sent anywhere). The two affected disposable logins (the demo global administrator and the Harbour tenant administrator) were rotated through ByteCraft's own password routes; each new password was proven by signing in, and the old ones now get 401. The API was restarted, which ends every in-memory ByteCraft session; ChirpStack JWTs held by those sessions never left the server. |
| Credentials in Git | All 13 current demo secrets were searched for in every commit and message on all local and remote branches: no match. No `secrets/` path has ever been tracked, and no demo login address appears in tracked files. The two old values were not searched for directly (their temporary copy was deleted first); they existed only in the git-ignored `secrets/` folder. |
| Frontend bundle size | Recorded as technical debt in [HANDOVER](HANDOVER.md). |
| GitHub CI | Re-run on the final M5 commit before merging. |

## Not covered in M5

- Applications and devices (M6, M7): the device-count warning before deleting a profile is not possible in v4.20.2 without walking every application, so the dialog states the cascade instead (ADR 052).
- Codec syntax checks and test decoding: ChirpStack runs codecs; ByteCraft does not (ADR 053).
- Real vendor catalogs: tests and the demo use a small fictional catalog (ADR 051).
- The web bundle exceeds Vite's 500 kB warning (762 kB on `main`, 816 kB now); route-level splitting is a later improvement.

## Earlier runs

The first browser run located the Region and Codec selects by label text, which includes the required-field asterisk and the Codec tab panel; the locators now use the combobox role. A later standalone run read the profile before the scoped save had finished; the test now waits for the PATCH response. Neither change touched product code.
