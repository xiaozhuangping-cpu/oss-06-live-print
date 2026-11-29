#!/usr/bin/env bash
# 服务器上一键部署（Docker + Caddy 自动 HTTPS）
#   ./scripts/deploy.sh            首次部署 / 更新后重新部署
#   ./scripts/deploy.sh logs       看日志
#   ./scripts/deploy.sh restart    改了 config/douyin-gifts.json 后重启
#   ./scripts/deploy.sh stop       停止
set -euo pipefail
cd "$(dirname "$0")/.."

red() { printf '\033[31m%s\033[0m\n' "$*"; }
green() { printf '\033[32m%s\033[0m\n' "$*"; }
yellow() { printf '\033[33m%s\033[0m\n' "$*"; }

case "${1:-up}" in
  logs) exec docker compose logs -f --tail=200 ;;
  restart) docker compose restart app && green "已重启" && exit 0 ;;
  stop) docker compose down && green "已停止" && exit 0 ;;
esac

# 1. Docker
if ! command -v docker >/dev/null 2>&1; then
  yellow "未检测到 Docker，正在用官方脚本安装（需要 sudo）…"
  curl -fsSL https://get.docker.com | sh
  sudo systemctl enable --now docker
fi
docker compose version >/dev/null 2>&1 || { red "缺少 docker compose 插件，请升级 Docker"; exit 1; }

# 2. .env
if [ ! -f .env ]; then
  cp .env.example .env
  yellow "已生成 .env，请先填写后重新运行本脚本："
  echo "  DOMAIN               你的域名（已解析到这台服务器）"
  echo "  DOUYIN_APPID         抖音开放平台 · 直播玩法 AppID"
  echo "  DOUYIN_SECRET        AppSecret"
  echo "  DOUYIN_PUSH_SECRET   直播间数据能力开发配置里的推送签名密钥"
  echo "  ADMIN_KEY            随便设一串长随机字符，防止别人往画面里塞假事件"
  exit 1
fi
set -a; . ./.env; set +a
missing=()
for k in DOMAIN DOUYIN_APPID DOUYIN_SECRET; do [ -n "${!k:-}" ] || missing+=("$k"); done
if [ ${#missing[@]} -gt 0 ]; then red ".env 里还没填：${missing[*]}"; exit 1; fi
[ "${DOUYIN_SKIP_VERIFY:-0}" = "1" ] && { red "线上不能设置 DOUYIN_SKIP_VERIFY=1"; exit 1; }
[ -n "${ADMIN_KEY:-}" ] || yellow "建议设置 ADMIN_KEY"

# 3. 域名是否解析到本机（证书申请依赖这一步）
myip=$(curl -fsS4 https://ifconfig.me 2>/dev/null || true)
dnsip=$(getent ahostsv4 "$DOMAIN" 2>/dev/null | awk 'NR==1{print $1}' || true)
if [ -n "$myip" ] && [ -n "$dnsip" ] && [ "$myip" != "$dnsip" ]; then
  yellow "注意：${DOMAIN} 解析到 ${dnsip}，本机公网 IP 是 ${myip}。解析没生效时 HTTPS 证书会申请失败。"
fi

# 4. 启动
mkdir -p data
docker compose up -d --build
green "已启动，等待服务就绪…"
for i in $(seq 1 30); do
  if curl -fsS "https://$DOMAIN/api/backdrop" >/dev/null 2>&1; then
    green "✅ 部署完成：https://$DOMAIN"
    echo "  抖音后台回调地址：https://$DOMAIN/douyin/callback"
    echo "  画面地址（直播伴侣/OBS 采集）：https://$DOMAIN/?token=<启动token>"
    echo "  检查状态：./scripts/check.sh"
    exit 0
  fi
  sleep 2
done
yellow "HTTPS 还没通（证书可能还在申请中），看日志：./scripts/deploy.sh logs"
