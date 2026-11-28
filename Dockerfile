# syntax=docker/dockerfile:1

# Stage 1: Build both the React + Vite frontend (dist/) and compiled Express backend (dist-server/)
FROM node:22-slim AS builder

WORKDIR /app

COPY package*.json ./
RUN if [ -f package-lock.json ]; then \
      npm ci --no-audit --no-fund; \
    else \
      npm install --no-audit --no-fund; \
    fi

COPY index.html tsconfig.json tsconfig.server.json vite.config.ts server.ts firebase-applet-config.json ./
COPY src ./src
COPY server ./server

RUN npm run build

# Stage 2: Install production runtime dependencies only (express, dotenv, @google/genai)
FROM node:22-slim AS prod-deps

WORKDIR /app

COPY package*.json ./
RUN if [ -f package-lock.json ]; then \
      npm ci --omit=dev --no-audit --no-fund; \
    else \
      npm install --omit=dev --no-audit --no-fund; \
    fi

# Stage 3: Minimal non-root Node.js 22 Cloud Run runtime executing compiled JavaScript
FROM node:22-slim AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080

COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --from=builder --chown=node:node /app/dist-server ./dist-server
COPY --chown=node:node package.json firebase-applet-config.json ./

USER node

EXPOSE 8080

CMD ["node", "dist-server/server.js"]
