FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY frontend/package.json frontend/package.json
COPY backend/package.json backend/package.json
RUN npm ci
COPY frontend frontend
COPY shared shared
RUN npm run build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production PORT=5000
COPY package.json package-lock.json ./
COPY frontend/package.json frontend/package.json
COPY backend/package.json backend/package.json
RUN npm ci --omit=dev && npm cache clean --force
COPY --chown=node:node backend/src backend/src
COPY --chown=node:node backend/assets backend/assets
COPY --chown=node:node backend/scripts/seed.js backend/scripts/seed.js
COPY --chown=node:node shared shared
COPY --from=build --chown=node:node /app/frontend/dist frontend/dist
RUN mkdir -p backend/uploads backend/private && chown -R node:node backend/uploads backend/private
USER node
EXPOSE 5000
CMD ["node", "backend/src/server.js"]
