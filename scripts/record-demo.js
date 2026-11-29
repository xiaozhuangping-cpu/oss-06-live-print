#!/usr/bin/env node
// 录制提案 demo 视频：用本机 Chrome 无头模式打开 ?offline 页面，虚拟时钟逐帧渲染（严格 30fps、不掉帧），
// 帧存到 dist/frames/，最后用 ffmpeg 合成 dist/demo-虚拟打印工坊.mp4（1080×1920）。
//   先启动服务：node server.js
//   再运行：   node scripts/record-demo.js
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const BASE = process.env.DEMO_BASE || 'http://localhost:5178';
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9333;
const FRAMES = join(ROOT, 'dist', 'frames');
const OUT = join(ROOT, 'dist', 'demo-虚拟打印工坊.mp4');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 页面里执行的演示脚本：时间线 + 逐帧渲染上传
const DEMO = `(async () => {
  // 注意：?offline 下 setTimeout 由虚拟时钟接管，等待只能用 fetch 等真实异步
  while (!(window.__live && window.__rec && window.__step)) await fetch('/api/backdrop');
  const stage = document.getElementById('stage');
  __live.setPixelRatio(1080 / stage.clientWidth);
  for (let i = 0; i < 45; i++) __step(1000 / 30); // 先让镜头、场景稳定 1.5 秒
  const U = (i, n, extra = {}) => ({ id: 'demo' + i, name: n, avatar: 'assets/demo-avatars/' + (i % 14) + '.jpg', sim: true, ...extra });
  const ev = (g, user, count = 1) => __live.onEvent({ giftId: g, user, count });
  const names = ['夏禾竹', '橙灌西', '费尼熊', '晚风', '北岛', '山海', '小鹿乱撞', '奶茶三分糖'];
  const plan = [
    [800, () => ev('like', U(0, names[0]), 3)],
    [1400, () => ev('like', U(1, names[1]), 1)],
    [2000, () => ev('comment666', U(2, names[2]))],
    [2600, () => ev('like', U(3, names[3]), 12)],
    [3300, () => ev('comment666', U(4, names[4]))],
    [3900, () => ev('follow', U(5, names[5], { level: 2 }))],
    [5000, () => { for (let k = 0; k < 3; k++) ev('like', U(10 + k, names[(k + 6) % 8]), 25); }],
    [9000, () => ev('xiaoxinxin', U(20, '阿拉里阿拉蕾', { level: 1 }))],
    [12000, () => ev('comment666', U(30, '小鹿乱撞'))],
    [17000, () => ev('bangbangtang', U(40, '棒棒糖哥', { level: 3 }))],
    [20000, () => { for (let k = 0; k < 2; k++) ev('like', U(50 + k, names[(k + 4) % 8]), 30); }],
    [27000, () => ev('coin100', U(60, '山海不渝', { level: 5 }))],
  ];
  plan.forEach(([t, fn]) => setTimeout(fn, t));
  const FPS = 30, MAX = 80 * FPS;
  let idleSince = null, i = 0;
  for (; i < MAX; i++) {
    __step(1000 / FPS);
    const b = await __rec.snapshot(0.92);
    await fetch('/dev/frame?i=' + i, { method: 'POST', body: b });
    const t = i / FPS * 1000;
    const idle = t > 28000 && !__live.current && __live.queue.size() === 0 && !__live.shelf.some(s => s.carried);
    if (idle) { idleSince ??= t; if (t - idleSince > 2500) break; } else idleSince = null;
    if (i % 90 === 0) console.log('frame ' + i);
  }
  return i;
})()`;

async function main() {
  if (!existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  rmSync(FRAMES, { recursive: true, force: true });
  const profile = mkdtempSync(join(tmpdir(), 'live-print-rec-'));
  const chrome = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
    '--window-size=900,1000', '--hide-scrollbars', '--mute-audio', '--no-first-run',
    '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=metal',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    'about:blank',
  ], { stdio: 'ignore' });
  try {
    let target;
    for (let k = 0; k < 50 && !target; k++) {
      await sleep(200);
      try {
        const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
        target = list.find((t) => t.type === 'page');
      } catch {}
    }
    if (!target) throw new Error('Chrome 调试端口没起来');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0;
    const pending = new Map();
    ws.onmessage = (m) => {
      const msg = JSON.parse(m.data);
      if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
      if (msg.method === 'Runtime.consoleAPICalled') console.log('  [page]', msg.params.args.map((a) => a.value).join(' '));
      if (msg.method === 'Runtime.exceptionThrown') console.error('  [page error]', msg.params.exceptionDetails.text, msg.params.exceptionDetails.exception?.description || '');
    };
    const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.navigate', { url: `${BASE}/?offline` });
    await sleep(4000);
    console.log('开始逐帧渲染…');
    const t0 = Date.now();
    const res = await send('Runtime.evaluate', { expression: DEMO, awaitPromise: true, returnByValue: true, timeout: 3600e3 });
    if (res.result?.exceptionDetails) throw new Error(JSON.stringify(res.result.exceptionDetails));
    const n = readdirSync(FRAMES).length;
    console.log(`渲染完成：${n} 帧（${(n / 30).toFixed(1)} 秒视频），耗时 ${Math.round((Date.now() - t0) / 1000)} 秒`);
    ws.close();
  } finally {
    chrome.kill();
    rmSync(profile, { recursive: true, force: true });
  }
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', '30', '-i', join(FRAMES, 'f%05d.jpg'),
    '-vf', 'scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,format=yuv420p',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '23', '-movflags', '+faststart', OUT], { stdio: 'inherit' });
  console.log('已输出：' + OUT);
}

main().catch((e) => { console.error(e); process.exit(1); });
