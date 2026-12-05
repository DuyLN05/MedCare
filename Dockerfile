FROM node:24-bookworm-slim
WORKDIR /app
COPY server/ server/
COPY shared/catalog.json shared/catalog.json
ENV NODE_ENV=production
ENV MEDCARE_DATA_DIR=/data
CMD ["node", "server/start.cjs"]
