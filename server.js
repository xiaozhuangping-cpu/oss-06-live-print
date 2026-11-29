// 零依赖服务：静态文件 + SSE 推给画面 + 抖音直播玩法数据对接
//
//   POST /douyin/callback      抖音数据推送回调（后台「直播间数据能力开发配置」填这个地址，需公网 HTTPS）
//   POST /api/session/start    {token} 直播伴侣启动玩法时传来的 token → 拿直播间 → 启动推送任务
//                              调试可传 {roomId}
//   POST /api/session/stop     停止推送任务
//   GET  /api/session          当前直播间与各任务状态
//   POST /event                通用事件 {giftId, user:{id,name,avatar?,level?}, count?}（可数组）
//   GET  /events               SSE，画面端订阅
import http from 'node:http';
import { readFile, appendFile, mkdir, writeFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from './lib/env.js';
import { COMMENT_STYLES } from './public/gifts.js';
import { verifyPush } from './douyin/sign.js';
import { toEvents, loadGiftMap, Deduper, MSG_TYPES } from './douyin/adapter.js';
import { DouyinClient } from './douyin/client.js';
import { LiveSession } from './douyin/session.js';

const DIR = fileURLToPath(new URL('.', import.meta.url));
loadEnv(join(DIR, '.env'));

const env = process.env;
const PORT = Number(env.PORT) || 5178;
const ROOT = join(DIR, 'public');
const PUSH_SECRET = env.DOUYIN_PUSH_SECRET || env.DOUYIN_SECRET || '';
const SKIP_VERIFY = env.DOUYIN_SKIP_VERIFY === '1';
const ALLOW_TEST = env.DOUYIN_ALLOW_TEST_GIFTS === '1';
const ADMIN_KEY = env.ADMIN_KEY || ''; // 设了之后 /event 和 /api/session/stop 需要 x-admin-key
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };

if (SKIP_VERIFY) console.warn('⚠️  DOUYIN_SKIP_VERIFY=1：推送签名校验已关闭，只能用于本机联调');

// ---------- 画面端 SSE ----------
const clients = new Set();
const KIND_CN = { like: '点赞', enter: '进场/评论', comment666: '评论666', commentStyle: '评论换款', follow: '粉丝团', guanzhu: '关注', share: '分享' };
// 场次记录：每条互动和在线人数写进 data/live-YYYYMMDD.jsonl（按本地日期，一行一条），下播后拿来复盘
const localDay = () => { const d = new Date(); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; };
let logReady = null;
function record(rows) {
  if (!rows.length || process.env.LIVE_LOG === '0') return; // 单元测试会起服务发假事件，测试时设 LIVE_LOG=0 不记
  logReady ||= mkdir(join(DIR, 'data'), { recursive: true });
  logReady.then(() => appendFile(join(DIR, `data/live-${localDay()}.jsonl`), rows.map((r) => JSON.stringify(r)).join('\n') + '\n')).catch((e) => console.warn('[记录] 写入失败', e.message));
}
function broadcast(events) {
  if (!events.length) return;
  const at = new Date().toISOString();
  record(events.filter((e) => !e.user?.sim && !String(e.user?.id || '').startsWith('test_')).map((e) => ({ at, type: 'event', giftId: e.giftId, name: e.user?.name, avatar: !!e.user?.avatar, count: e.count || 1, entered: !!e.entered, value: e.value || undefined })));
  const data = `data: ${JSON.stringify(events)}\n\n`;
  for (const res of clients) res.write(data);
  // 启动窗口里逐条显示收到的互动，排查「插件抓到了但画面没反应」时先看这里
  const screens = Math.max(0, clients.size);
  for (const e of events.slice(0, 20)) {
    const what = KIND_CN[e.giftId] || `礼物 ${e.giftId}`;
    console.log(`[互动] ${new Date().toLocaleTimeString('zh-CN', { hour12: false })} ${e.user?.name ?? '?'} · ${what}${e.count > 1 ? ' ×' + e.count : ''}${e.style ? ' (' + e.style + ')' : ''}${e.value ? ' ' + e.value + '钻' : ''} → ${screens} 个页面`);
  }
  if (!screens) console.log('[互动] 注意：现在没有打开着的直播画面，互动不会被打印（先在直播伴侣里添加画面或打开预览）');
}

// ---------- 抖音对接 ----------
const giftMap = loadGiftMap(join(DIR, 'config/douyin-gifts.json'));
const dedupe = new Deduper();
const stats = { pushed: 0, compensated: 0, duplicates: 0, badSignature: 0, testSkipped: 0 };
const loggedUnknown = new Set();

function handlePush(msgType, payload, source = 'push') {
  const { events, unknownGifts, skippedTest } = toEvents(msgType, payload, { giftMap, allowTest: ALLOW_TEST });
  stats.testSkipped += skippedTest;
  const fresh = events.filter((e) => {
    const ok = dedupe.fresh(e.msgId);
    if (!ok) stats.duplicates++;
    return ok;
  });
  stats[source === 'compensate' ? 'compensated' : 'pushed'] += fresh.length;
  broadcast(fresh.map(({ msgId, ...e }) => e));
  for (const g of unknownGifts) {
    if (loggedUnknown.has(g.sec_gift_id)) continue;
    loggedUnknown.add(g.sec_gift_id);
    logUnknownGift(g);
  }
}

async function logUnknownGift(g) {
  try {
    await mkdir(join(DIR, 'data'), { recursive: true });
    await appendFile(join(DIR, 'data/unknown-gifts.log'), JSON.stringify({ at: new Date().toISOString(), ...g }) + '\n');
    console.info(`[douyin] 未映射礼物 ${g.sec_gift_id}（单价 ${g.unit_fen} 分）→ 暂按 ${g.guessed}`);
  } catch (e) {
    console.warn('写 unknown-gifts.log 失败', e.message);
  }
}

let client = null;
try {
  client = new DouyinClient({ appid: env.DOUYIN_APPID, secret: env.DOUYIN_SECRET, tokenBase: env.DOUYIN_TOKEN_BASE, webcastBase: env.DOUYIN_WEBCAST_BASE });
} catch {
  console.info('[douyin] 未配置 DOUYIN_APPID / DOUYIN_SECRET，只能用模拟器和 /event');
}
const session = client ? new LiveSession({ client, onPush: handlePush }) : null;

// ---------- HTTP ----------
async function readBody(req) {
  let body = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 2e6) throw new Error('body too large');
  }
  return body;
}
const readJson = async (req) => JSON.parse((await readBody(req)) || '{}');

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}
const needAdmin = (req) => ADMIN_KEY && req.headers['x-admin-key'] !== ADMIN_KEY;
// 浏览器插件每几秒探测一次 /api/backdrop（带 ?plugin=1&found=0|1），记下来给一键开播脚本做自检
let plugin = { seenAt: 0, found: false };
const STARTED_AT = Date.now(); // 一键开播用它判断端口上的服务是不是改代码之前启动的旧进程
const EVENT_GIFTS = new Set(['enter', 'like', 'comment666', 'commentStyle', 'follow', 'guanzhu', 'share', 'xiaoxinxin', 'renqipiao', 'bangbangtang', 'xianhua', 'coin5', 'coin100', 'idle']);
function normalizeEvent(event) {
  if (!event || typeof event !== 'object' || !EVENT_GIFTS.has(event.giftId)) return null;
  const result = { ...event };
  if (event.user && typeof event.user === 'object') result.user = { ...event.user, name: Array.from(String(event.user.name ?? '')).slice(0, 30).join('') };
  const count = Number(event.count);
  result.count = Number.isFinite(count) ? Math.min(999, Math.max(1, Math.floor(count))) : 1;
  if (result.text !== '666') delete result.text;
  if (!(result.giftId === 'commentStyle' && Object.hasOwn(COMMENT_STYLES, result.style))) delete result.style; // 只认预设款式 id
  const value = Number(event.value); // 礼物单价（抖币），只接受合理范围内的数字
  if (Number.isFinite(value) && value > 0 && value <= 100000) result.value = value;
  else delete result.value;
  if (result.giftId === 'commentStyle' && !result.style) result.giftId = 'enter';
  return result;
}

// ---------- 互动来源 ----------
// 开源版只内置两种来源：抖音开放平台官方推送（douyin/）和通用接口 POST /event。
// 想接其他来源（自己的弹幕工具、直播助手软件等），把事件转成 {giftId, user:{id,name,avatar?}, count?} POST 到 /event 即可。
const listener = { state: 'off', detail: '', lastAt: 0, room: null };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const route = `${req.method} ${url.pathname}`;
  try {
    if (route === 'GET /api/health') return json(res, 200, { app: 'live-print', pid: process.pid, clients: clients.size, openPlatform: !!session, startedAt: STARTED_AT, plugin: { seenAgoMs: plugin.seenAt ? Date.now() - plugin.seenAt : null, found: plugin.found }, listener: { state: listener.state, detail: listener.detail, seenAgoMs: listener.lastAt ? Date.now() - listener.lastAt : null, room: listener.room } }); // clients：打开着的画面 / 控制台连接数；openPlatform：是否配置了开放平台
    if (url.pathname === '/event' || url.pathname === '/api/backdrop' || url.pathname === '/api/room') {
      res.setHeader('Access-Control-Allow-Origin', '*');
      if (req.method === 'OPTIONS') {
        res.writeHead(204, { 'Access-Control-Allow-Headers': 'content-type, x-admin-key', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' });
        return res.end();
      }
    }
    // 画面开始打印一张真实观众的徽章时报上来：等了多久（收到互动 → 开始打印），只记录
    if (route === 'POST /api/printed') {
      const body = JSON.parse((await readBody(req)).toString() || '{}');
      record([{ at: new Date().toISOString(), type: 'printed', name: String(body.name || '').slice(0, 30), giftId: String(body.giftId || '').slice(0, 20), waitMs: Math.max(0, Math.floor(Number(body.waitMs) || 0)), queue: Math.max(0, Math.floor(Number(body.queue) || 0)) }]);
      return json(res, 200, { ok: true });
    }
    // 插件转来的直播间在线人数（推送数据里的 RoomUserSeqMessage），只记录，不上屏
    if (route === 'POST /api/room') {
      if (needAdmin(req)) return json(res, 401, { error: 'unauthorized' });
      const body = JSON.parse((await readBody(req)).toString() || '{}');
      const online = Math.max(0, Math.floor(Number(body.online) || 0)), total = Math.max(0, Math.floor(Number(body.total) || 0));
      record([{ at: new Date().toISOString(), type: 'room', online, total }]);
      return json(res, 200, { ok: true });
    }
    if (route === 'GET /events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      res.write(': ok\n\n');
      clients.add(res);
      const ping = setInterval(() => res.write(': ping\n\n'), 20000);
      req.on('close', () => { clearInterval(ping); clients.delete(res); });
      return;
    }

    if (route === 'POST /douyin/callback') {
      const raw = await readBody(req);
      if (!SKIP_VERIFY) {
        if (!PUSH_SECRET) return json(res, 503, { error: '未配置推送密钥' });
        if (!verifyPush(req.headers, raw, PUSH_SECRET)) {
          stats.badSignature++;
          return json(res, 401, { error: 'bad signature' });
        }
      }
      const msgType = String(req.headers['x-msg-type'] || '');
      if (session?.roomId && req.headers['x-roomid'] && String(req.headers['x-roomid']) !== session.roomId) {
        console.warn(`[douyin] 收到其他直播间的推送 ${req.headers['x-roomid']}（当前 ${session.roomId}）`);
      }
      // 平台 2 秒（礼物 3 秒）内收不到 2xx 算失败，连续 10 次会熔断：先回 200 再处理
      json(res, 200, { ok: true });
      if (MSG_TYPES.includes(msgType)) {
        try {
          handlePush(msgType, JSON.parse(raw));
        } catch (e) {
          console.warn('[douyin] 推送解析失败', e.message);
        }
      }
      return;
    }

    // 本机离线录制 demo：逐帧上传 JPEG 到 dist/frames/。仅限本机访问、非生产环境
    if (route === 'POST /dev/frame') {
      const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
      if (!local || process.env.NODE_ENV === 'production') return json(res, 403, { error: 'forbidden' });
      const i = Math.max(0, Math.floor(Number(url.searchParams.get('i')) || 0));
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const dir = join(DIR, 'dist', 'frames');
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, `f${String(i).padStart(5, '0')}.jpg`), Buffer.concat(chunks));
      return json(res, 200, { ok: true });
    }

    // 本机录制 demo 用：把浏览器里录好的视频存到 dist/。仅限本机访问、非生产环境
    if (route === 'POST /dev/recording') {
      const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
      if (!local || process.env.NODE_ENV === 'production') return json(res, 403, { error: 'forbidden' });
      const chunks = [];
      let size = 0;
      for await (const c of req) {
        size += c.length;
        if (size > 300e6) return json(res, 413, { error: 'too large' });
        chunks.push(c);
      }
      await mkdir(join(DIR, 'dist'), { recursive: true });
      const out = join(DIR, 'dist', `demo-raw-${Date.now()}.webm`);
      await writeFile(out, Buffer.concat(chunks));
      return json(res, 200, { ok: true, file: out, bytes: size });
    }

    if (url.pathname.startsWith('/api/session')) {
      if (!session) return json(res, 503, { error: '未配置 DOUYIN_APPID / DOUYIN_SECRET' });
      if (route === 'GET /api/session') return json(res, 200, { ...session.summary(), stats });
      if (route === 'POST /api/session/start') {
        const { token, roomId } = await readJson(req);
        return json(res, 200, await session.start({ launchToken: token, roomId }));
      }
      if (route === 'POST /api/session/stop') {
        if (needAdmin(req)) return json(res, 403, { error: 'forbidden' });
        await session.stop();
        return json(res, 200, session.summary());
      }
    }

    if (route === 'GET /api/backdrop') {
      if (url.searchParams.get('plugin') === '1') plugin = { seenAt: Date.now(), found: url.searchParams.get('found') === '1' };
      // ?night=1 时优先夜晚背景（assets/backdrop-night.jpg），没有就退回白天那张
      const exists = (f) => readFile(join(ROOT, f)).then(() => true).catch(() => false);
      const night = url.searchParams.get('night') === '1' && (await exists('assets/backdrop-night.jpg'));
      const day = !night && (await exists('assets/backdrop.jpg'));
      return json(res, 200, { url: night ? 'assets/backdrop-night.jpg' : day ? 'assets/backdrop.jpg' : null, night });
    }

    if (route === 'POST /event') {
      if (needAdmin(req)) return json(res, 403, { error: 'forbidden' });
      const body = await readJson(req);
      const events = (Array.isArray(body) ? body : [body]).map(normalizeEvent).filter(Boolean);
      broadcast(events);
      return json(res, 200, { ok: true, forwarded: events.length, clients: clients.size });
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      const rel = normalize(decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)).replace(/^(\.\.[/\\])+/, '');
      const file = join(ROOT, rel);
      if (!file.startsWith(ROOT)) return json(res, 403, { error: 'forbidden' });
      const buf = await readFile(file).catch(() => null);
      if (!buf) return json(res, 404, { error: 'not found' });
      res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      return res.end(req.method === 'HEAD' ? undefined : buf);
    }
    json(res, 405, { error: 'method not allowed' });
  } catch (err) {
    if (!res.headersSent) json(res, err.code ? 502 : 400, { error: String(err.message || err), code: err.code });
  }
});

server.listen(PORT, env.HOST || undefined, () => console.log(`live-print → http://localhost:${PORT}`));

async function shutdown() {
  try {
    await session?.stop();
  } finally {
    process.exit(0);
  }
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
