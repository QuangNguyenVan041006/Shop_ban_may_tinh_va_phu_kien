FROM node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS base
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

FROM base AS build
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run db:generate
ARG VITE_STORE_NAME="PC & Phụ kiện"
ARG VITE_STORE_ADDRESS=""
ARG VITE_STORE_PHONE=""
ARG VITE_STORE_EMAIL=""
ENV VITE_DATA_SOURCE=api
RUN npm run build

FROM build AS tooling
USER node
CMD ["npm", "run", "db:migrate"]

FROM build AS production-dependencies
RUN npm prune --omit=dev

FROM base AS api
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3001 MEDIA_ROOT=/data/media
COPY --from=production-dependencies /app/node_modules ./node_modules
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma
COPY package.json ./
COPY src/backend ./src/backend
COPY scripts/create-admin.js ./scripts/create-admin.js
COPY scripts/ops ./scripts/ops
RUN mkdir -p /data/media && chown node:node /data/media
USER node
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 CMD node -e "fetch('http://127.0.0.1:3001/api/v1/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "src/backend/server.js"]

FROM caddy:2-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0 AS web
COPY --from=build /app/dist /srv
COPY deploy/caddy/ /etc/caddy/
CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile.staging"]
