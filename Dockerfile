FROM node:24.24.0-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS workspace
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

FROM node:24.24.0-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS api
ENV NODE_ENV=production
WORKDIR /app
COPY --from=api-build --chown=node:node /runtime/ ./
USER node
CMD ["node", "dist/server.js"]

FROM workspace AS web-build
RUN pnpm --filter @bytecraft/web... build

FROM nginxinc/nginx-unprivileged:1.28-alpine@sha256:7377697a821c131a924a7105fafbe7414db4e9fcc77a6f08f776f33f141ec3f8 AS web
COPY infra/web/default.conf /etc/nginx/conf.d/default.conf
COPY --from=web-build /workspace/apps/web/dist/ /usr/share/nginx/html/
