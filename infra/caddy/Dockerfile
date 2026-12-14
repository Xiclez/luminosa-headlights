# Builds the admin SPA, then serves it + the static public site with Caddy (automatic HTTPS).
# Build context: repository root.
FROM node:24-slim AS admin
WORKDIR /admin
COPY apps/admin/package.json apps/admin/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY apps/admin/ ./
RUN npm run build

FROM caddy:2-alpine
COPY infra/caddy/Caddyfile /etc/caddy/Caddyfile
COPY apps/web/ /srv/web/
COPY --from=admin /admin/dist/ /srv/admin/
RUN rm -rf /srv/web/scripts /srv/web/build.py /srv/web/package*.json /srv/web/node_modules /srv/web/publish
