#!/bin/bash
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then echo '未找到 Node.js，请先安装 Node.js。'; read -r -p '按回车退出...'; exit 1; fi
node scripts/open-output.js
read -r -p '按回车关闭此窗口...'
