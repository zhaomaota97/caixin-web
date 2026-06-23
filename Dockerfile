# —— 构建阶段 ——
FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
# Logto config baked into the bundle (override via --build-arg); defaults to prod tenant.
ARG VITE_LOGTO_ENDPOINT=https://auth.focus.beer/
ARG VITE_LOGTO_APP_ID=3bdujivqjviw34l76i7cy
ENV VITE_LOGTO_ENDPOINT=$VITE_LOGTO_ENDPOINT VITE_LOGTO_APP_ID=$VITE_LOGTO_APP_ID
RUN npm run build

# —— 运行阶段：nginx 托管静态产物 ——
FROM nginx:alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1/healthz || exit 1
CMD ["nginx", "-g", "daemon off;"]
