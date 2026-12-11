# M6 applications and integrations

The M6 contract covers F09, F10 and T08 against pinned ChirpStack v4.20.2. [Action inventory](CHIRPSTACK_PARITY.md) · [ADRs 054–058](DECISIONS.md)

## Confirmed upstream behavior

- Application update parses its UUID before checking authorization. The regression sends an existing foreign ID, checks 403 and verifies that the target record is unchanged. [Pinned API](https://github.com/chirpstack/chirpstack/blob/fbdd5bf76b67807670a0240b11bffc7034ac09d5/chirpstack/src/api/application.rs)
- Duplicate integration inserts are INTERNAL upstream. The client translates only the exact PostgreSQL integration primary-key failure during create. Two concurrent creates yield one success and one conflict. A foreign caller still gets 403. [Pinned storage](https://github.com/chirpstack/chirpstack/blob/fbdd5bf76b67807670a0240b11bffc7034ac09d5/chirpstack/src/storage/application.rs#L507) · [Primary key](https://github.com/chirpstack/chirpstack/blob/fbdd5bf76b67807670a0240b11bffc7034ac09d5/chirpstack/migrations_postgres/00000000000000_initial/up.sql#L129)
- HTTP accepts comma-separated endpoint URLs. The shared contract validates each endpoint separately. [Pinned integration](https://github.com/chirpstack/chirpstack/blob/fbdd5bf76b67807670a0240b11bffc7034ac09d5/chirpstack/src/integration/http.rs)
- MQTT is global. Its application certificate action is separate from the ten typed settings forms. The lab verifies the application's certificate CN and signing CA.

## Deletion and safety

The confirmation requires the application's name and explains the cascade and unknown affected counts. The lab tests device and integration deletion. The exact tagged schema additionally specifies the queue/key, multicast, FUOTA and application access assignment foreign keys. [Initial schema](https://github.com/chirpstack/chirpstack/blob/fbdd5bf76b67807670a0240b11bffc7034ac09d5/chirpstack/migrations_postgres/00000000000000_initial/up.sql) · [FUOTA schema](https://github.com/chirpstack/chirpstack/blob/fbdd5bf76b67807670a0240b11bffc7034ac09d5/chirpstack/migrations_postgres/2025-01-21-093745_add_fuota_support/up.sql) · [Assignment schema](https://github.com/chirpstack/chirpstack/blob/fbdd5bf76b67807670a0240b11bffc7034ac09d5/chirpstack/migrations_postgres/2026-06-15-141114-0000_add_tenant_user_app_and_device_profile_admin/up.sql)

## Actual checks

| Check | Local macOS arm64 / Docker Linux arm64 |
|---|---|
| pnpm format:check, pnpm lint, pnpm typecheck, pnpm build | Passed. Build emitted the existing Vite chunk-size warning. |
| pnpm test | 96 unit tests passed. |
| pnpm test:e2e | 2 browser smoke tests passed. |
| pnpm audit --audit-level high | No known vulnerabilities reported. |
| sh infra/scripts/test-stack.sh | 43 native integration tests, 29 bundled browser tests and 16 standalone browser tests passed. The script checked shared images, Compose startup, restart invalidation, the Gateway Bridge listener, readiness recovery and service logs. |

The M6 browser suite covers application CRUD, confirmation and search, every integration form, read-write and read-only assignments, a foreign tenant, and a dark mobile viewport. HTTP credential readback checks omission, replacement and removal against actual upstream state. The MQTT browser test observes no-store and the one-time dialog lifecycle. No screenshots or traces are captured for credential flows. Linux amd64 Foundation passed on 851617e, including the expanded integration-secret and MQTT PEM log scan. The owner approved M6 after manual review. [CI run](https://github.com/rickylinn/bytecraft-lorawan/actions/runs/48594388936)

## Limits

HTTP header values and named credentials are write-only. URL authority credentials, query strings and fragments are omitted from ordinary reads. Unchanged settings preserve the original upstream URL. The fixture configures only reserved .invalid integration destinations and sends no external events. Live delivery, broker authentication using the issued certificate, physical gateway and RF behavior remain unverified. Concurrent edits use ChirpStack's whole-record last-writer-wins behavior. The duplicate translation was verified on PostgreSQL. No authoritative aggregate count is available for application deletion.

## Local demo

The existing Compose project was rebuilt in place. Named volumes and the counts of tenants, users, gateways and device profiles matched the before snapshot. Two sample applications were added where needed and both selected existing tenants were verified. Sample application integrations were left unconfigured. Readiness returned 200 and an authenticated Chromium session opened the Applications page, an application detail and its Integrations page. The demo stayed running at http://127.0.0.1:3000.

## Merge

The [final GitHub Actions run](https://github.com/rickylinn/bytecraft-lorawan/actions/runs/48678558676) passed on the approved PR head `cfdeb4c`. PR #7 was squash-merged at `5a15c3c` using the owner’s GitHub noreply identity. Local `main` was fast-forwarded to that commit.
