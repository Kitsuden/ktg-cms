# KTG Web CMS: the newsroom for the sites on a Kitsuden, as one small image next to it.
#
# It imports nothing from Kitsuden: it talks to kon-blog's routes (and the few core routes it
# needs) through its own server, with the person's own session. The build stage installs and
# builds; the final image holds `build/` (adapter-node bundles every dependency) and the server
# that also forwards Kitsuden's WebSocket (server.js, server/realtime-proxy.js), on a bare Node,
# as a non-root user.
#
#   docker build -t kitsuden/ktg-cms:local .
#   docker build --build-arg KTG_CMS_BASE=/cms -t kitsuden/ktg-cms:local .   # served under /cms
#
# Runtime settings (none is a secret: the CMS holds no credential, it forwards the person's own
# Kitsuden session). See .env.example:
#   KITSUDEN_API_URL    Kitsuden's API as this container reaches it, e.g. http://kitsuden_api:3000
#                       (empty: an in-memory demo)
#   KTG_SITES           the sites, as JSON (empty: one site with the whole blog)
#   ORIGIN              the public origin the CMS is served at (adapter-node; also the only
#                       origin whose pages may open the realtime socket)

FROM node:22-alpine AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
# tallao comes from GitHub at a pinned commit and builds its dist/ on install (its `prepare`).
RUN pnpm install --frozen-lockfile
COPY . .
ARG KTG_CMS_BASE=""
ENV KTG_CMS_BASE=${KTG_CMS_BASE}
RUN pnpm build

FROM node:22-alpine
WORKDIR /app
# The base path again: the server reads it, and the healthcheck asks for the page under it.
ARG KTG_CMS_BASE=""
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0 KTG_CMS_BASE=${KTG_CMS_BASE}
COPY --from=build --chown=node:node /app/build ./build
COPY --from=build --chown=node:node /app/server ./server
COPY --from=build --chown=node:node /app/server.js /app/package.json ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:3000${KTG_CMS_BASE:-}/" >/dev/null || exit 1
# Not `node build`: server.js serves the app and forwards <base>/api/realtime on the same port.
CMD ["node", "server.js"]
