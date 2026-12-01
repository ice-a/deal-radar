FROM oven/bun:1.3.10-slim AS build
WORKDIR /app

# 先装依赖（利用缓存层）
COPY package.json bun.lock bunfig.toml ./
COPY standalone/space-sdk ./standalone/space-sdk
RUN bun install --frozen-lockfile

COPY . .
RUN bun run build:client

FROM oven/bun:1.3.10-slim
WORKDIR /app
COPY --from=build --chown=bun:bun /app /app
RUN mkdir -p /app/data && chown bun:bun /app/data

ENV NODE_ENV=production \
    PORT=3000 \
    DATA_DIR=/app/data
VOLUME ["/app/data"]
USER bun
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD bun -e "fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["bun", "standalone/server.ts"]
