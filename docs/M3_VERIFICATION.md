# M3 administration verification

Status: **Awaiting approval.** Not merged; M4 not started.

Scope: [MVP_PLAN](MVP_PLAN.md) M3 (F02 tenants, F03 users and memberships, F04 API keys) against ChirpStack v4.20.2 (`fbdd5bf`, digest-pinned in `compose.yaml`). Every runtime result below comes from a disposable stack started by `sh infra/scripts/test-stack.sh`; fixture identities are random per run and deleted with the lab directory.

## Acceptance mapping

| Criterion | Evidence |
|---|---|
| T05 tenant CRUD | Integration: global admin creates, updates (merge keeps unedited fields, limits, DevAddr prefixes, tags) and deletes; tenant admin denied create, update and delete. Browser (bundled): create with inline prefix validation, edit, typed-name delete, API 404 afterwards. |
| T05 global users | Integration: list/create/update/delete/reset password are admin-only; a user may read only themself; reset changes the live password; deactivation stops the user's token; password rule 8–128 bytes. Browser: create with confirmation mismatch error, set password (old fails, new signs in from a fresh context), typed-email delete. Unit: self-lockout guards, merge, 409 email pre-check, short password 400. |
| T05 memberships and permissions | Integration: tenant admin of A adds, updates and removes members of A only; member and admin of B denied; members list their own tenant. Browser: tenant admin adds an existing user (unknown email message), changes flags, reload shows the stored state, removes the member; regular member sees the list read-only and gets 403 for every admin API call (both modes); tenant admin of A gets Access denied and 403 for tenant B (both modes). |
| T05 API keys and one-time secret | Integration: member lists tenant keys, list never contains the token; tenant admin creates and revokes in own tenant only; another tenant's admin cannot revoke; global keys admin-only; the token reads its own tenant only and is refused after revocation. Browser: token shown once in the dialog (masked by default), absent from the page after closing, from local/session storage and from cookies; revoke with confirmation. Unit: revoke outside the path's scope is 404 without an upstream delete. |
| CSRF and direct API | Unit: every admin write without the CSRF header is 403; browser `@both` cases call the API directly with a valid session and receive upstream 403s. |
| Upstream behaviours handled | AddUser email probe by a member proven upstream and blocked by the BFF (ADR 036); foreign links refused upstream with NOT_FOUND and named by the BFF first; duplicates reported upstream as INTERNAL and pre-checked as 409 (ADR 037); GetTenantUser leaks every member's application links, so they are write-only (ADR 042); TenantService.List ignores `user_id` for user tokens (ADR 041). |
| Secrets | The stack script scans service logs of both modes for fixture passwords, JWTs and bearer headers (passed). API logs audit events without tokens or passwords. Screenshots were reviewed locally and not committed. |
| Contract | `docs/openapi.json` regenerated (22 new routes); drift test passes. |

## Commands and results (2026-12-10, macOS arm64, linux/arm64 images)

| Command | Result |
|---|---|
| `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build` | Passed |
| `pnpm test` | 60 passed (7 files) |
| `pnpm test:e2e` | 2 passed (source smoke) |
| `pnpm audit --audit-level high` | No known vulnerabilities |
| `sh infra/scripts/test-stack.sh` | 16 integration tests (11 M1/M2 + 5 M3), 13 bundled and 9 standalone (TLS) browser tests, restart invalidation, identical images, readiness recovery and log secret scan passed |

GitHub CI (amd64) results are recorded on the draft pull request.

## Not covered in M3

- A user's tenant list (ADR 041), search in user and API key lists (no upstream search), key creation time or last use (not returned upstream).
- Reading a member's application links (ADR 042, upstream defect).
- Federated sign-in remains deferred (ADR 017).
