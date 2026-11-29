#!/usr/bin/env bash
# 本机打包部署包（不含 .env / data / 测试），上传到服务器解压后运行 ./scripts/deploy.sh
#   ./scripts/pack.sh  →  dist/live-print-YYYYMMDD.tar.gz
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p dist
out="dist/live-print-$(date +%Y%m%d).tar.gz"
tar --exclude='live-print/.env' --exclude='*/data' --exclude='*/dist' --exclude='*/test' --exclude='.DS_Store' \
  -czf "$out" -C .. "$(basename "$PWD")"
echo "已打包：${out}（$(du -h "${out}" | cut -f1)）"
echo "上传：scp $out 用户@服务器:/opt/"
echo "服务器上：cd /opt && tar xzf $(basename "$out") && cd $(basename "$PWD") && ./scripts/deploy.sh"
