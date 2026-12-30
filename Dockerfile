FROM oven/bun:1.3.8-slim
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production
COPY . .
ENV NODE_ENV=production DATABASE=/data/tarnfield.sqlite
EXPOSE 4310
CMD ["sh", "-c", "bun samples/seed.ts && exec bun src/web/server.tsx"]
