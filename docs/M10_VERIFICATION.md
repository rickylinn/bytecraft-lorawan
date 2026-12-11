# M10 release readiness verification

Base: `a3c1362`, the approved M9 squash merge. Development branch: `milestone/m10-release`. The compatibility contract is still ChirpStack v4.20.2 at source revision `fbdd5bf76b67807670a0240b11bffc7034ac09d5`, with the image digests in Compose. The [release readiness report](RELEASE_READINESS.md) summarises the results; this file records how they were obtained.

## Owner decisions (2026-12-11)

1. Build and tag images locally only. Publishing to a registry needs separate approval (ADR 071).
2. M10 drafts a license comparison and notice requirements. The owner chooses the license afterwards ([licensing review](LICENSING_REVIEW.md)).
3. Supported: ChirpStack v4.20.2 only, on linux/amd64 (hosted CI) and linux/arm64 (owner's host), with Docker Compose v2 (ADR 075).
4. Targets: WCAG 2.2 AA, checked with an automated tool plus keyboard passes. Performance uses measured baselines with written budgets. One dev-only checker dependency, justified in an ADR (ADRs 072, 073).

## Changes

| Area | Change |
|---|---|
| Images | API on Node 24.24.0 / Debian 13 slim; web on nginx-unprivileged 1.31 Alpine slim. Both pinned by digest, with distribution fixes applied at build. npm, npx and corepack removed from the API runtime. nginx `server_tokens off`. OCI version and revision labels. File modes made independent of the builder's umask. |
| Release | Version 0.1.0-rc.1. `build-release.sh` (versioned images, `docker save` archive, checksum, manifest), `BYTECRAFT_IMAGE_TAG` |
| Operations | `backup.sh`, `restore.sh`, `rehearse-upgrade.sh`; [operator guide](OPERATOR_GUIDE.md) |
| Web | Pages load on demand; entry budget 750 kB; badge contrast tokens; underlined inline link; skeleton `role="status"`; dialogs return focus to their opener |
| Tests | `accessibility.spec.ts`, `security.spec.ts`, `performance.mjs` in `test-stack.sh` |
| Docs | ADRs 071–075, release readiness report, licensing review, operator guide, TESTING, DOCKER_SPEC, README |

## Recorded checks

Node 24.24.0 and pnpm 11.29.0 on local Linux arm64 Docker (Docker Desktop, 8 CPUs, 4 GiB).

| Check | Command | Outcome |
|---|---|---|
| Fresh clone (T01) | `git clone --branch milestone/m10-release`, then `pnpm install --frozen-lockfile`, `format:check`, `lint`, `typecheck`, `test`, `build` | All passed at `192e12a`; 127 unit tests |
| Build determinism | Two web builds in the fresh clone | Identical file hashes |
| Generated artifacts | `pnpm --filter @bytecraft/api openapi` in the fresh clone | No change; the generated client fingerprint is checked in every build |
| Browser smoke | `pnpm test:e2e` | 2 passed |
| Dependencies | `pnpm audit --audit-level low` | No known vulnerabilities |
| Full stack | `sh infra/scripts/test-stack.sh` | Final run at `1a445bb` passed: 61 real gRPC tests, 49 bundled and 28 standalone browser tests, the performance baseline (zero errors, highest p95 107 ms), restart invalidation, readiness, probes, identical images in both modes and the log secret scan. Earlier runs at `38c286d` and `73e9df9` failed and are described below; the run at `192e12a` passed. |
| Release build | `sh infra/scripts/build-release.sh` under `umask 077` | Images, archive, checksum and manifest written; web configuration mode 0644 |
| Upgrade rehearsal | `sh infra/scripts/rehearse-upgrade.sh a3c1362` | Passed: M9 install with data, backup, upgrade to 0.1.0-rc.1, rollback to M9, and restore into a new 0.1.0-rc.1 installation. Data and administrator sign-in present at each step. Nothing left behind. |
| Image scan | `docker scout cves --only-severity critical,high` | See the security table in the readiness report |
| Demo | `docker compose -p bytecraft-demo … up -d --build --wait` | Rebuilt in place with this candidate; volumes unchanged; readiness 200. No downlink controls pressed. |

Problems found and fixed during M10:
- **Redis restore.** In append-only mode, Redis ignores a restored snapshot. Shown with a disposable key; `restore.sh` now loads the snapshot first and then turns append-only on.
- **Web image file modes.** Built from a checkout made under umask 077, the nginx configuration was unreadable and the web container restarted in a loop. Found by the rehearsal; the image now sets the modes itself.
- **Compose override.** An override file on services that use `extends` dropped their ports and dependencies. The rehearsal renders the previous release's configuration instead.
- **FUOTA probe.** The M9 firmware-limit probe failed once at `73e9df9`: pinned DeleteFuotaDeployment answered NOT_FOUND for a deployment created moments before. This also happened once during M9. The probe measures create acceptance, so it now accepts this only when a follow-up read confirms the deployment is gone. ByteCraft's own delete route would show the same response as "not found".
- **Accessibility.** Four issues: badge contrast, an inline link marked only by colour, a skeleton labelled without a role, and dialogs not returning focus.

## Keyboard walk-through

A scripted, read-only Playwright walk ran against the rebuilt demo. The admin credentials were read from the git-ignored file and never printed.
- The sign-in form focuses its first field, and sign-in works from the keyboard alone.
- The tab order runs: skip link, tenant selector, navigation links, global search, theme menu, user menu. Every element shows a visible focus style. The other stops reported as "body" are where focus left the page at the end of the document.
- The user and theme menus open with Enter, move with the arrow keys, close with Escape and return focus to their buttons.
- The API-key dialog keeps focus inside over 12 Tab presses. After the fix, Escape returns focus to "Create API key"; before it, focus fell to the page body.
- Not walked by hand: arrow-key movement between device tabs. These are standard Radix tabs, and the accessibility spec exercises them.

A screen-reader pass by a person has not been done.

## Performance baseline

Lab run on a held disposable stack (`performance.mjs`):
- every p95 was at or below 60.1 ms, against the 1 s budget;
- the fleet of 1,000 devices was listed in full and then deleted;
- API memory went from 62 MiB to 209 MiB, back to 82 MiB when idle, and peaked at 192 and 196 MiB on two further runs.

The final stack-run figures are in the readiness report.

## Not covered

- Physical gateways, radio, relays, mesh, and over-the-air multicast and FUOTA (owner-approved exceptions).
- Browsers other than Chromium.
- More than one API replica.
- A screen-reader pass.
- Upgrades of ChirpStack, PostgreSQL or Redis themselves.
- A hosted amd64 run of the rehearsal. CI runs the full stack on amd64, but not `rehearse-upgrade.sh`.
