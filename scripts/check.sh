#!/usr/bin/env bash
# 部署后自检：HTTPS、页面、回调验签、直播会话状态
#   ./scripts/check.sh            用 .env 里的 DOMAIN
#   ./scripts/check.sh 域名
set -uo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] && { set -a; . ./.env; set +a; }
D="${1:-${DOMAIN:-}}"
[ -n "$D" ] || { echo "用法：$0 你的域名"; exit 1; }
base="https://$D"
ok() { printf '  \033[32m✔\033[0m %s\n' "$*"; }
bad() { printf '  \033[31m✘\033[0m %s\n' "$*"; }

echo "检查 $base"
code=$(curl -s -o /dev/null -w '%{http_code}' "$base/") && [ "$code" = 200 ] && ok "画面页面可访问" || bad "画面页面打不开（HTTP ${code}）"
curl -fsS "$base/api/backdrop" >/dev/null && ok "服务接口正常" || bad "服务接口不通"

# 不带签名请求回调地址：应被拒绝（401），说明验签开着
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$base/douyin/callback" -H 'x-msg-type: live_like' -d '[]')
case "$code" in
  401) ok "回调地址可达，验签已开启" ;;
  503) bad "回调地址可达，但没配置推送密钥（DOUYIN_PUSH_SECRET / DOUYIN_SECRET）" ;;
  200) bad "回调地址没有验签（是不是开了 DOUYIN_SKIP_VERIFY=1？）" ;;
  *) bad "回调地址异常（HTTP ${code}）" ;;
esac

echo "直播会话："
curl -fsS "$base/api/session" 2>/dev/null | (command -v python3 >/dev/null && python3 -m json.tool || cat) || bad "会话接口不可用（没配 AppID/Secret？）"
