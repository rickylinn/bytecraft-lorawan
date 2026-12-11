# Licensing and distribution review (M10)

Status: review for owner decision. This is not legal advice, and no license has been applied. Under ADRs 001 and 019, choosing a ByteCraft software license, publishing images and clearing the brand all remain separate owner decisions.

## Current position

- The source repository is public but has **no license file**. Until one is chosen, others may read the code but have no granted rights to reuse it.
- Nothing has been published: no images, packages or release archives. `build-release.sh` writes local artifacts only.

## What ByteCraft redistributes

| Artifact | Contains | Obligations found |
|---|---|---|
| Source repository | ByteCraft code; unmodified ChirpStack v4.20.2 `.proto` files and Google API protos; ChirpStack region TOML files; a fictional test catalog | ChirpStack MIT notice and Google Apache-2.0 license are kept in `packages/chirpstack-client/proto/` and `infra/chirpstack/regions/NOTICE.md` |
| `bytecraft-api` image | Node.js 24 runtime on Debian 13; Fastify, Zod, gRPC and protobuf libraries; generated ChirpStack client | 83 npm packages: MIT (58), BSD-3-Clause (14), ISC (7), Apache-2.0 (3), Apache-2.0 AND BSD-3-Clause (1). Their license files stay in `node_modules`; the upstream proto notices ship with the client. Debian and Node.js keep their own notices in the base image. |
| `bytecraft-web` image | nginx 1.31 on Alpine; minified React app | Web bundle packages: MIT (89), Apache-2.0 (1, class-variance-authority), ISC (1, lucide-react), BSD-3-Clause (1), 0BSD (1). **Gap:** minification drops their notices, so before the web image or a built bundle is published, a third-party notices file must be generated into it. nginx (BSD-2-Clause) and Alpine notices stay in the base. |
| Compose files | References to upstream images by digest; ByteCraft redistributes none of them | ChirpStack and its gateway bridge (MIT), PostgreSQL (PostgreSQL License), Eclipse Mosquitto (EPL-2.0 / EDL-1.0) and Redis 8 (owner choice of RSALv2, SSPLv1 or AGPLv3) are pulled by the operator, unmodified. Running them unmodified behind ByteCraft creates no source-offer duty for ByteCraft. Operators should note the Redis 8 terms, and the owner should decide whether Valkey or Redis 7.2 (BSD) would suit a published bundle better. |
| Dev-only tools | Playwright (Apache-2.0), axe-core (MPL-2.0), Vitest, ESLint, Prettier, TypeScript | Not shipped in any image or bundle |

Inventory commands: `pnpm --filter @bytecraft/api licenses list --prod`, `pnpm --filter @bytecraft/web licenses list --prod`, and a scan of `/app/node_modules/.pnpm` inside the built API image.

## Options for a ByteCraft license (owner choice)

| Option | Effect | Fit |
|---|---|---|
| Apache-2.0 | Permissive, with an explicit patent grant and NOTICE handling | Matches the gRPC and Google dependencies; common for infrastructure tools |
| MIT | Permissive, minimal | Matches ChirpStack and most dependencies |
| AGPL-3.0 | Anyone offering it as a network service must share their changes | Keeps hosted forks open, but limits commercial adoption |
| Keep proprietary / no license | Source visible, no reuse rights | Possible, but unusual for a public repository |

All four are compatible with the permissive dependencies listed above. If you pick Apache-2.0 or MIT, I would add a `LICENSE` file and a `NOTICE` that lists the bundled upstream notices, and generate the web third-party notices file in the image build.

## Before any publication

1. Choose the license (decision above) and clear the brand (ADR 019).
2. Generate third-party notices into the web image.
3. Choose the registry and namespace and get approval to publish (ADR 001). Then publish multi-architecture images by digest, with the SBOMs and the release manifest.
4. Re-scan the images at publication time, and record any findings that remain.
