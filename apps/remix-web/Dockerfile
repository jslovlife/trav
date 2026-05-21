FROM node:20-alpine AS build
WORKDIR /app

COPY package.json ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/remix-web/package.json ./apps/remix-web/package.json
RUN npm install --workspaces --include-workspace-root

COPY apps/remix-web ./apps/remix-web

RUN npm run build -w apps/remix-web

FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

COPY package.json ./
COPY apps/remix-web/package.json ./apps/remix-web/package.json
RUN npm install --omit=dev --workspace @trav/remix-web

COPY --from=build /app/apps/remix-web/build ./build
COPY --from=build /app/apps/remix-web/public ./public

EXPOSE 3000
CMD ["./node_modules/.bin/remix-serve", "./build/server/index.cjs"]
