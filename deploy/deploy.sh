#!/usr/bin/env bash
# 在 ECS 上执行：构建镜像并以 8084 端口运行容器
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/caixin-web}"
IMAGE="caixin-web:latest"
CONTAINER="caixin-web"
PORT="${PORT:-8084}"

cd "$APP_DIR"

echo "==> 构建镜像 $IMAGE"
docker build -t "$IMAGE" .

echo "==> 停止并删除旧容器（若存在）"
docker rm -f "$CONTAINER" 2>/dev/null || true

echo "==> 启动新容器 $CONTAINER（${PORT}:80）"
docker run -d \
  --name "$CONTAINER" \
  --restart unless-stopped \
  -p "${PORT}:80" \
  "$IMAGE"

echo "==> 清理悬空镜像"
docker image prune -f >/dev/null 2>&1 || true

sleep 2
echo "==> 健康检查"
curl -fsS "http://127.0.0.1:${PORT}/healthz" && echo " <- OK"
docker ps --filter "name=$CONTAINER"
