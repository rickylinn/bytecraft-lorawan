# AI coding agent instructions — ByteCraft LoRaWAN

## Mission
Build ByteCraft LoRaWAN, an independently designed web management platform for ChirpStack v4. Read all relevant docs before writing code. Follow the owner-confirmed product scope and implementation gates.

## Non-negotiable rules
- Inspect the existing repository, Git status, local instructions, toolchain, available tests and prior PoC before making changes. Never overwrite or delete unrelated work. Do not assume the former Nordris repository is accessible.
- Start at M0 (see docs/MVP_PLAN.md); implement only the current owner-approved milestone. Stop after its report and request explicit approval for the next milestone. Approval to build one milestone does not authorize the next.
- No source modification or fork of ChirpStack, no direct reads/writes of its PostgreSQL or Redis, no network-server implementation. Use official gRPC services; isolate version-dependent internal RPCs and document their risk.
- No new ByteCraft persistence database, independent accounts or role system in Phase 1 unless owner explicitly approves a change. Authentication must preserve ChirpStack user identity and permission boundaries. Never substitute a global service token for an end user's RPC.
- Do not use dummy data, invented RPC names/fields or mock UI as evidence of real integration. Mock fixtures may exist strictly in tests or clearly labeled development stories.
- Pin versions and generate clients from the matching immutable upstream release. Verify exact request/response and authorization against the running pinned release. No floating tags in production assets. Do not treat master/main as a compatibility contract.
- Never store secrets in Git, frontend bundles, browser storage, screenshots or test logs. Do not print raw tokens, credentials, device keys, session keys or integration secrets.
- Before **every UI change**, read and follow the [ByteCraft Design Guide](DESIGN.md) for visuals and [UI specification](docs/UI_SPEC.md) for behavior. This includes shared components, styling, copy, charts, dialogs and responsive states. Use shared theme tokens and controls, run the guide’s applicable review checks and report gaps. The archived reference is background only.
- UI must be visually distinct, not a pixel-level copy of ChirpStack. Use React, TypeScript, Fastify, shadcn/ui, Tailwind and Docker Compose. Follow TS strict mode, typed schemas, modular architecture and accessibility.
- Do not execute real downlinks, key resets, destructive changes, deploy to production, push outside the confirmed repository, publish images or contact external people without appropriate owner approval. Use disposable fixtures and sandbox gateways.
- Keep dependencies minimal; justify additions in DECISIONS. Preserve upstream licensing/notices. The confirmed public GitHub repository is `bytecraft-lorawan`. Image publication and a ByteCraft software license require separate owner approval.
- Never bypass upstream restrictions or invent unsupported capabilities. Report gaps explicitly. A feature is complete only when UI, API, authorization, error handling, tests and evidence are complete.

## Git and cross-agent continuity
- Keep `main` stable. Initialize an empty repository on `main` and work on dedicated `milestone/` branches. Verify the authenticated GitHub account, existing remotes and remote history before creating or synchronizing the public repository. Never change an existing repository's visibility without separate approval.
- Review all staged content and commit metadata for secrets, private addresses/IDs, confidential information and unauthorized artifacts. Commit and push meaningful checkpoints using Conventional Commits. Do not force-push, rewrite shared history, delete remote branches or merge a milestone without owner approval.
- Open a pull request against `main` after the milestone acceptance checks pass. Include evidence and remaining limitations, then wait for approval before merging or beginning the next milestone.
- Maintain `docs/HANDOVER.md`, `docs/PROGRESS.md`, `docs/DECISIONS.md` and the parity inventory at checkpoints. Confirm the branch, commits, working tree, remote status and test evidence on resume. Historical claims without independent evidence are not current implementation status.
- Diagnose failures, attempt permitted recovery, continue independent work and record exact remaining blockers. Keep the public code and documentation suitable for disclosure.

## Work cycle (each milestone)
1. Read acceptance criteria and inspect current code.
2. Present a concise plan; identify conflicts and missing constraints. Resolve routine implementation details within spec; ask for approval for significant boundary changes.
3. Write smallest coherent implementation and tests; update docs, generated files and lockfile deliberately.
4. Run formatter/linter/typecheck, relevant unit/integration/E2E checks and Docker checks as applicable. Report actual commands, results, skipped checks and reasons.
5. Update PROGRESS and parity matrix, note deviations in DECISIONS. No claim of completion if tests or mandatory checks are missing.
6. Summarize modified files, proof of behavior, security implications, unresolved gaps and next milestone. Mark status Awaiting approval.

## Definition of done
- Requirements traceable to tested RPCs and role restrictions; no cross-tenant leakage.
- UI handles loading, empty, success, failure, permission denied and disconnected states.
- API validates all input, maps upstream errors, sets deadlines, avoids accidental retries of writes; secrets redacted.
- Relevant automated checks pass; real pinned Docker stack tested where required.
- Reproducible build, documented config, migration/rollback if applicable.
- No unexplained TODOs, placeholder features or secret files in committed changes.

If spec documents conflict: security invariants and owner-approved decisions take precedence; flag conflict rather than silently redefining scope.
