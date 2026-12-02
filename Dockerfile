FROM node:22-alpine AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-alpine AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=dependencies /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
ENV TZ=Asia/Kolkata

RUN apk add --no-cache tzdata su-exec \
  && ln -snf /usr/share/zoneinfo/Asia/Kolkata /etc/localtime \
  && mkdir -p /app/private-uploads \
  && chown -R node:node /app/private-uploads

COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
COPY --chown=node:node scripts/cleanup-documents.mjs ./scripts/cleanup-documents.mjs
COPY docker/document-cleanup.cron /etc/crontabs/root
RUN chmod 600 /etc/crontabs/root

USER node
EXPOSE 3000
CMD ["node", "server.js"]
