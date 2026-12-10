# Bytecraft LoRaWAN — Agent Handover

## Current milestone and approval

M1, Docker foundation and gRPC proof of concept, is authorized and in progress. The owner approved the M0 baseline, workspace, inventory and reported verification. M2 requires separate approval.

## Git and GitHub synchronization

PR #1 was verified at `effc48d`, marked ready and merged on GitHub after the Foundation check passed. Local `main` was fast-forwarded to `origin/main` at `cbed540`. Active branch `milestone/m1-grpc` starts at that merge commit. The public remote is [rickylinn/bytecraft-lorawan](https://github.com/rickylinn/bytecraft-lorawan).

## Delivered and changed files

The approved M0 evidence is in [PROGRESS](PROGRESS.md), [CHIRPSTACK_API](CHIRPSTACK_API.md) and [PR #1](https://github.com/rickylinn/bytecraft-lorawan/pull/1). This checkpoint updates the milestone state in `PROGRESS.md`, `DECISIONS.md` and this handover.

## Actual checks

- `gh pr view 1` and `git ls-remote` agreed on `effc48d` before merge.
- `gh pr checks 1` passed the Foundation check. GitHub reported no separately configured required checks.
- `gh pr ready 1` and `gh pr merge 1 --merge --match-head-commit` succeeded. Local `main` matched the verified GitHub merge.

## Remaining work and exact next action

Integrate clients generated from the checked upstream source. Implement a server-only proof with immutable per-user credentials, bounded RPCs and readiness. Add the common Bytecraft images and both Compose modes. Verify both modes, TLS and the upstream role matrix against a disposable two-tenant stack, then open an M1 draft PR for owner review.
