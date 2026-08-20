FROM mcr.microsoft.com/playwright:v1.55.0-noble
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/worker/package.json apps/worker/package.json
COPY packages/core/package.json packages/core/package.json
COPY packages/db/package.json packages/db/package.json
COPY packages/sources/package.json packages/sources/package.json
COPY packages/scanner/package.json packages/scanner/package.json
RUN corepack enable && pnpm install --frozen-lockfile
COPY packages/core packages/core
COPY packages/db packages/db
COPY packages/sources packages/sources
COPY packages/scanner packages/scanner
COPY apps/worker apps/worker
RUN pnpm --filter @kyltornet/worker build
USER pwuser
CMD ["node", "apps/worker/dist/index.js"]
