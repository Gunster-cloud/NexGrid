# syntax=docker/dockerfile:1
# NexGrid: imagem para o Coolify (Traefik na frente). Multi-stage: deps -> build -> runner.

FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:24-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# O build não precisa de segredos: as variáveis são lidas em tempo de execução.
RUN npm run build && npm run build:scripts

FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

RUN addgroup -S -g 1001 nexgrid && adduser -S -u 1001 -G nexgrid nexgrid

# Servidor standalone (node_modules enxuto) + arquivos estáticos.
COPY --from=build --chown=nexgrid:nexgrid /app/.next/standalone ./
COPY --from=build --chown=nexgrid:nexgrid /app/.next/static ./.next/static
COPY --from=build --chown=nexgrid:nexgrid /app/public ./public
# Migrações e scripts de operação (migrar, criar-agencia, criar-pessoa-cliente).
COPY --from=build --chown=nexgrid:nexgrid /app/drizzle ./drizzle
COPY --from=build --chown=nexgrid:nexgrid /app/dist-scripts ./dist-scripts
# Pacotes que os scripts empacotados importam em tempo de execução (nativos/WASM, fora do pacote).
COPY --from=deps --chown=nexgrid:nexgrid /app/node_modules/@node-rs ./node_modules/@node-rs
COPY --from=deps --chown=nexgrid:nexgrid /app/node_modules/postgres ./node_modules/postgres
COPY --from=deps --chown=nexgrid:nexgrid /app/node_modules/@electric-sql/pglite ./node_modules/@electric-sql/pglite

USER nexgrid
EXPOSE 3000

# O Alpine traz wget (busybox), não curl.
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \n  CMD wget -qO- http://127.0.0.1:3000/api/saude || exit 1

# Aplica as migrações; se falharem (código != 0), o servidor não sobe.
CMD ["sh", "-c", "node dist-scripts/migrar.mjs && exec node server.js"]
