FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json

RUN npm ci --workspace=apps/api --include-workspace-root=false

COPY apps/api ./apps/api

RUN npm run build --workspace=apps/api

EXPOSE 4000

CMD ["node", "apps/api/dist/index.js"]
