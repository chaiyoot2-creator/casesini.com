# syntax=docker/dockerfile:1

# ==============================================================================
# CASESINI — Multi-stage Production Dockerfile (Next.js 16 standalone, Node 24)
# Build args:
#   NEXT_PUBLIC_SITE_URL           (default: https://casesini.com)
#   NEXT_PUBLIC_PAYMENT_MOCK_MODE  (default: false)
#   NEXT_PUBLIC_PAYPAL_CLIENT_ID   (default: empty)
#   NEXT_PUBLIC_LINE_OA_ID              (default: empty)
#   NEXT_PUBLIC_PLERDY_SITE_HASH_CODE   (default: empty)
#   NEXT_PUBLIC_PLERDY_SUID             (default: empty)
#   NEXT_PUBLIC_PLERDY_SCRIPT_HOST      (default: d.plerdy.com)
# ==============================================================================

FROM node:24-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
# Pin pnpm 12 to match local pnpm-lock.yaml (lockfileVersion 9.0) and
# --config.strict-dep-builds=false behavior for @parcel/watcher, @swc/core, esbuild.
RUN apk add --no-cache libc6-compat \
  && corepack enable \
  && corepack prepare pnpm@12.30.1 --activate
WORKDIR /app

# ------------------------------------------------------------------------------
# Stage 1: Install dependencies (includes devDependencies required for build)
# ------------------------------------------------------------------------------
FROM base AS deps
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --config.strict-dep-builds=false

# ------------------------------------------------------------------------------
# Stage 2: Build Next.js standalone bundle
# ------------------------------------------------------------------------------
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Ensure public/ exists even if the repo has no static files in public/ yet,
# so the runner stage COPY never fails.
RUN mkdir -p /app/public

ARG NEXT_PUBLIC_SITE_URL=https://casesini.com
ARG NEXT_PUBLIC_PAYMENT_MOCK_MODE=false
ARG NEXT_PUBLIC_PAYPAL_CLIENT_ID=""
ARG NEXT_PUBLIC_LINE_OA_ID=""
ARG NEXT_PUBLIC_PLERDY_SITE_HASH_CODE=""
ARG NEXT_PUBLIC_PLERDY_SUID=""
ARG NEXT_PUBLIC_PLERDY_SCRIPT_HOST="d.plerdy.com"

ENV NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL}
ENV NEXT_PUBLIC_PAYMENT_MOCK_MODE=${NEXT_PUBLIC_PAYMENT_MOCK_MODE}
ENV NEXT_PUBLIC_PAYPAL_CLIENT_ID=${NEXT_PUBLIC_PAYPAL_CLIENT_ID}
ENV NEXT_PUBLIC_LINE_OA_ID=${NEXT_PUBLIC_LINE_OA_ID}
ENV NEXT_PUBLIC_PLERDY_SITE_HASH_CODE=${NEXT_PUBLIC_PLERDY_SITE_HASH_CODE}
ENV NEXT_PUBLIC_PLERDY_SUID=${NEXT_PUBLIC_PLERDY_SUID}
ENV NEXT_PUBLIC_PLERDY_SCRIPT_HOST=${NEXT_PUBLIC_PLERDY_SCRIPT_HOST}
ENV NEXT_TELEMETRY_DISABLED=1
# Prevent build-time DB connections to Postgres; runtime pages use force-dynamic.
ENV DATABASE_URL=pglite://memory
ENV SEED_DEMO_DATA=false
ENV NODE_ENV=production

RUN pnpm build

# ------------------------------------------------------------------------------
# Stage 3: Minimal non-root production runner
# ------------------------------------------------------------------------------
FROM node:24-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
ENV UPLOAD_DIR=/app/uploads/products

RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 nextjs

# Copy static assets & standalone output
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

# Create writable upload directory (Docker preserves ownership when initializing named volume)
RUN mkdir -p /app/uploads/products \
  && chown -R nextjs:nodejs /app/uploads

USER nextjs

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
