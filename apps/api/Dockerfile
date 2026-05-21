FROM node:20-alpine AS build
WORKDIR /app

COPY package.json ./
COPY apps/api/package.json ./apps/api/package.json
RUN npm install --workspaces --include-workspace-root

COPY apps/api/tsconfig.json ./apps/api/tsconfig.json
COPY apps/api/src ./apps/api/src
COPY apps/api/migrations ./apps/api/migrations

RUN npm run build -w apps/api

FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY package.json ./
COPY apps/api/package.json ./apps/api/package.json
RUN npm install --omit=dev --workspace @trav/api

COPY --from=build /app/apps/api/dist ./dist
COPY --from=build /app/apps/api/migrations ./migrations

EXPOSE 8080
CMD ["node", "dist/index.js"]
