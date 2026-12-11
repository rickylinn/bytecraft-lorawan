FROM node:24.24.0-trixie-slim@sha256:dba4ec110a0d6a2f5c030319586a231e634325e344b80577e25f9cbf303aa6f7 AS workspace
WORKDIR /workspace
RUN npm install --global --no-audit --no-fund pnpm@11.29.0

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/chirpstack-client/package.json packages/chirpstack-client/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile
COPY tsconfig.base.json ./
COPY apps/ apps/
COPY docs/CHIRPSTACK_PROTO.sha256 docs/
COPY packages/ packages/

FROM workspace AS api-build
RUN pnpm --filter @bytecraft/api... build
RUN pnpm --filter @bytecraft/api deploy --prod --legacy /runtime

FROM node:24.24.0-trixie-slim@sha256:dba4ec110a0d6a2f5c030319586a231e634325e344b80577e25f9cbf303aa6f7 AS api
ARG BYTECRAFT_VERSION=0.0.0-local
ARG BYTECRAFT_REVISION=unknown
LABEL org.opencontainers.image.title="ByteCraft LoRaWAN API" \
      org.opencontainers.image.source="https://github.com/rickylinn/bytecraft-lorawan" \
      org.opencontainers.image.version="$BYTECRAFT_VERSION" \
      org.opencontainers.image.revision="$BYTECRAFT_REVISION"
# Distribution security fixes published after the pinned base (ADR 071). The
# runtime never installs packages, so npm, npx and corepack are removed.
RUN apt-get update \
    && apt-get upgrade -y --no-install-recommends \
    && rm -rf /var/lib/apt/lists/* \
       /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
       /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
ENV NODE_ENV=production
WORKDIR /app
COPY --from=api-build --chown=node:node /runtime/ ./
USER node
CMD ["node", "dist/server.js"]

FROM workspace AS web-build
RUN pnpm --filter @bytecraft/web... build

FROM nginxinc/nginx-unprivileged:1.31-alpine-slim@sha256:a8cb0f33d51fa107c96fd2bd3a71aaf564ec131e9d2bdf8700944f0ed8b170d7 AS web
ARG BYTECRAFT_VERSION=0.0.0-local
ARG BYTECRAFT_REVISION=unknown
LABEL org.opencontainers.image.title="ByteCraft LoRaWAN web" \
      org.opencontainers.image.source="https://github.com/rickylinn/bytecraft-lorawan" \
      org.opencontainers.image.version="$BYTECRAFT_VERSION" \
      org.opencontainers.image.revision="$BYTECRAFT_REVISION"
# Distribution security fixes published after the pinned base (ADR 071).
USER root
RUN apk upgrade --no-cache
# Copied files keep the builder's modes; a checkout made under umask 077 would
# leave them unreadable to nginx, so make them world-readable explicitly.
COPY infra/web/default.conf /etc/nginx/conf.d/default.conf
COPY --from=web-build /workspace/apps/web/dist/ /usr/share/nginx/html/
RUN chmod 0644 /etc/nginx/conf.d/default.conf && chmod -R a+rX,go-w /usr/share/nginx/html
USER 101
