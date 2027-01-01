FROM node:24-bookworm-slim AS build
WORKDIR /studio
COPY package.json package-lock.json ./
COPY server/package.json ./server/
COPY shared/contracts/package.json ./shared/contracts/
RUN npm ci --include=dev
COPY . .
RUN VITE_PUBLIC_ORIGIN=https://shutterpact.qonicsystems.com VITE_API_BASE_URL="" npm run build:web && npm run build -w server
RUN npm prune --omit=dev

FROM node:24-bookworm-slim AS base
WORKDIR /studio
ENV NODE_ENV=production
COPY --from=build /studio/node_modules ./node_modules
COPY --from=build /studio/package.json ./
USER node

FROM base AS app
COPY --from=build /studio/dist ./dist
COPY web.mjs ./
ENV WEB_HOST=0.0.0.0 WEB_PORT=8080
EXPOSE 8080
CMD ["node", "web.mjs"]

FROM base AS backend
WORKDIR /studio/server
COPY --from=build /studio/server/dist ./dist
COPY server/resources ./resources
COPY server/db/migrations ./db/migrations
COPY server/db/content.json ./db/

FROM backend AS worker
CMD ["node", "dist/server/src/worker.js"]

FROM backend AS server
ENV HOST=0.0.0.0 PORT=8080
EXPOSE 8080
CMD ["node", "dist/server/src/main.js"]
