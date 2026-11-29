import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { loadEnv } from '../lib/env.js';

loadEnv(fileURLToPath(new URL('../.env', import.meta.url)));

const port = Number(process.env.PORT) || 5178;
// LIVE_LAYOUT=pc（环境变量或 .env）开电脑横屏 16:9，默认手机竖屏 9:16
const PC = (process.env.LIVE_LAYOUT || '').trim() === 'pc';
// LIVE_SAFE=8：四边各留 8% 边缘留白（直播伴侣把画面放大裁边时用）
const SAFE = Number(process.env.LIVE_SAFE) || 0;
const url = `http://127.0.0.1:${port}/?live=1${PC ? '&layout=pc' : ''}${SAFE ? `&safe=${SAFE}` : ''}`;
const win = process.platform === 'win32';
const candidates = win ? [
  `${process.env.PROGRAMFILES || 'C:\\Program Files'}\\Google\\Chrome\\Application\\chrome.exe`,
  `${process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)'}\\Google\\Chrome\\Application\\chrome.exe`,
  `${process.env.LOCALAPPDATA || ''}\\Google\\Chrome\\Application\\chrome.exe`,
] : process.platform === 'darwin' ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'] : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
const chrome = candidates.find(existsSync);
if (!chrome) { console.error('未找到 Chrome，请安装 Google Chrome，或使用控制台中的网页地址。'); process.exit(1); }
const request = http.get(`http://127.0.0.1:${port}/api/health`, { timeout: 2000 }, (res) => {
  let body = '';
  res.on('data', (chunk) => { body += chunk; });
  res.on('end', () => {
    try { if (JSON.parse(body).app !== 'live-print') throw new Error(); }
    catch { console.error('本地端口不是虚拟打印工坊，请检查服务。'); process.exitCode = 1; return; }
    const child = spawn(chrome, [`--app=${url}`, '--autoplay-policy=no-user-gesture-required', `--window-size=${(PC ? 960 : 540) + (win ? 16 : 0)},${(PC ? 540 : 960) + (win ? 39 : 28)}`], { detached: true, stdio: 'ignore' }); // 内容区 540×960（9:16）或 960×540（16:9），加上标题栏
    child.on('error', (error) => { console.error(`无法打开直播画面：${error.message}`); process.exitCode = 1; });
    child.unref();
    console.log('已请求打开直播画面。请在直播伴侣中选择该窗口。');
  });
});
request.on('timeout', () => request.destroy());
request.on('error', () => { console.error('本地服务未启动，请先双击启动脚本。'); process.exitCode = 1; });
