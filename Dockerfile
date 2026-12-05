FROM node:24-bookworm-slim AS web
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build:web

FROM node:24-bookworm-slim
WORKDIR /app
COPY server/ server/
COPY shared/catalog.json shared/catalog.json
COPY --from=web /app/dist/ dist/
ENV NODE_ENV=production
ENV MEDCARE_DATA_DIR=/data
CMD ["node", "server/start.cjs"]
