// 控制台：服务状态 / 实时互动 / 直播画面地址（带选项）/ 测试互动 / 今日数据
import { GIFTS, MILESTONES, isMilestone } from './gifts.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = {
  get(k, d) {
    try {
      const v = localStorage.getItem(k);
      return v == null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* 无痕模式等 */
    }
  },
};

// ---------- 本地服务状态：每 5 秒探测一次，顺便拿到打开着的直播画面数量 ----------
let serviceUp = false;
let openPlatform = false; // 配置了开放平台（DOUYIN_APPID）才去查直播间状态
async function probe() {
  try {
    const h = await fetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout(3000) }).then((r) => r.json());
    serviceUp = true;
    openPlatform = !!h.openPlatform;
    // clients 包含本控制台自己的一条连接
    const screens = Math.max(0, (h.clients ?? 1) - (feedOpen ? 1 : 0));
    $('#clients').textContent = screens ? `${screens} 个` : '没有打开';
  } catch {
    serviceUp = false;
    $('#clients').textContent = '—';
  }
  $('#status-dot').classList.toggle('online', serviceUp);
  $('#service-status').textContent = serviceUp ? '本地服务已连接' : '本地服务未响应，请确认启动窗口还开着';
}
setInterval(probe, 5000);

// ---------- 直播画面地址：选项写进网址，记住上次的选择 ----------
const OPT_KEY = 'live-print-control-options';
const opts = Object.assign({ layout: '', safe: '', guides: false, time: '', quality: '', challenge: '', cooldown: '', bgm: true, vol: 0.2 }, store.get(OPT_KEY, {}));
if (Math.abs(opts.vol - 0.13) < 0.001) opts.vol = 0.2; // 旧版默认音量 0.13 偏小，没手动调过的直接升到新默认
const el = { layout: $('#opt-layout'), safe: $('#opt-safe'), guides: $('#opt-guides'), time: $('#opt-time'), quality: $('#opt-quality'), challenge: $('#opt-challenge'), cooldown: $('#opt-cooldown'), bgm: $('#opt-bgm'), vol: $('#opt-vol') };
el.layout.value = opts.layout;
el.safe.value = opts.safe;
el.guides.checked = opts.guides;
el.time.value = opts.time;
el.cooldown.value = opts.cooldown;
el.quality.value = opts.quality;
el.challenge.value = opts.challenge;
el.bgm.checked = opts.bgm;
el.vol.value = opts.vol;
function outputUrl(extra = {}) {
  const p = new URLSearchParams({ live: '1' });
  if (opts.layout) p.set('layout', opts.layout);
  if (opts.safe) p.set('safe', opts.safe);
  if (opts.guides) p.set('guides', '1');
  if (opts.time) p.set('time', opts.time);
  if (opts.quality) p.set('quality', opts.quality);
  if (opts.challenge) p.set('challenge', opts.challenge);
  if (opts.cooldown !== '') p.set('cooldown', opts.cooldown);
  if (!opts.bgm) p.set('bgm', '0');
  else if (Math.abs(opts.vol - 0.2) > 0.001) p.set('bgmvol', String(opts.vol));
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  return `${location.origin}/?${p}`;
}
function syncOptions() {
  Object.assign(opts, { layout: el.layout.value, safe: el.safe.value, guides: el.guides.checked, time: el.time.value, quality: el.quality.value, challenge: el.challenge.value, cooldown: el.cooldown.value, bgm: el.bgm.checked, vol: Number(el.vol.value) });
  store.set(OPT_KEY, opts);
  $('#output-url').value = outputUrl();
  $('#opt-vol-v').textContent = Math.round(opts.vol * 100);
  el.vol.disabled = !opts.bgm;
}
for (const e of Object.values(el)) e.addEventListener('input', syncOptions);
syncOptions();

const copyMsg = $('#copy-message');
$('#copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('#output-url').value);
    copyMsg.textContent = '地址已复制，可以粘贴到网页来源。改了上面的选项要重新复制。';
  } catch {
    $('#output-url').select();
    copyMsg.textContent = '请选择地址并手动复制。';
  }
});
const openWindow = (url, name) => {
  const w = window.open(url, name, 'popup=yes,width=450,height=800');
  if (!w) copyMsg.textContent = '浏览器阻止了弹出窗口，请允许弹出窗口或手动打开上方地址。';
};
$('#open-output').addEventListener('click', () => openWindow(outputUrl(), 'live-print-output'));
$('#open-perf').addEventListener('click', () => openWindow(outputUrl({ perf: '1' }), 'live-print-perf'));

// ---------- 实时互动：计数 + 最近 8 条 + 最后一次互动多久之前 ----------
const KIND = {
  like: ['like', '点赞'], enter: ['enter', '进场'], follow: ['follow', '粉丝团'],
  guanzhu: ['social', '关注'], share: ['social', '分享'],
  comment666: ['comment', '评论 666'], commentStyle: ['comment', '评论换款'],
};
const counts = { like: 0, comment: 0, gift: 0, enter: 0, follow: 0, social: 0 };
const recent = [];
let lastEventAt = 0;
let feedOpen = false;
function describe(ev) {
  const g = GIFTS[ev.giftId];
  if (KIND[ev.giftId]) {
    const [k, label] = KIND[ev.giftId];
    return { k, label: ev.giftId === 'like' ? `点赞 ×${ev.count || 1}` : ev.giftId === 'commentStyle' ? `评论换款（${ev.style}）` : label };
  }
  if (g && g.tier > 0) return { k: 'gift', label: `${g.icon} ${g.label}${ev.count > 1 ? ' ×' + ev.count : ''}${ev.value ? ` · ${ev.value}钻` : ''}` };
  return { k: null, label: ev.giftId };
}
function onEvents(events) {
  const now = Date.now();
  for (const ev of events) {
    const d = describe(ev);
    if (d.k) counts[d.k] += d.k === 'like' || d.k === 'gift' ? Math.max(1, ev.count | 0) : 1;
    recent.unshift({ name: ev.user?.name || '?', label: d.label, kind: d.k, at: now });
  }
  recent.length = Math.min(recent.length, 8);
  lastEventAt = now;
  for (const k of Object.keys(counts)) $(`#c-${k}`).textContent = counts[k];
  $('#recent').innerHTML = recent
    .map((r) => `<li class="k-${r.kind || 'other'}"><b>${esc(r.name)}</b><span>${esc(r.label)}</span><time>${new Date(r.at).toLocaleTimeString('zh-CN', { hour12: false })}</time></li>`)
    .join('');
  refreshLiveness();
}
/** 最后一次互动：3 分钟内绿色「正常」，3~10 分钟黄色「安静」，更久红色（可能事件来源断了） */
function refreshLiveness() {
  const st = $('#event-status'), last = $('#last-event');
  if (!lastEventAt) return;
  const sec = Math.round((Date.now() - lastEventAt) / 1000);
  const [cls, text] = sec < 180 ? ['ok', '正在收到互动'] : sec < 600 ? ['quiet', '直播间比较安静'] : ['stale', '很久没有互动了'];
  st.innerHTML = `<i class="pill ${cls}"></i>${text}`;
  last.textContent = sec < 5 ? '刚刚收到' : sec < 60 ? `${sec} 秒前收到` : `${Math.floor(sec / 60)} 分钟前收到`;
  if (cls === 'stale') last.textContent += ' · 检查你的事件来源是否还在推送';
}
setInterval(refreshLiveness, 1000);

const feed = new EventSource('/events');
feed.onopen = () => {
  feedOpen = true;
  probe();
};
feed.onerror = () => {
  feedOpen = false;
  probe();
};
feed.onmessage = (m) => {
  try {
    const data = JSON.parse(m.data);
    const events = Array.isArray(data) ? data : [data];
    if (events.length) onEvents(events);
  } catch {
    /* 忽略无效数据 */
  }
};

// 开放平台模式（配置了 DOUYIN_APPID）时显示直播间和推送任务状态；没配置就不显示
async function sessionLine() {
  if (!openPlatform) return;
  try {
    const r = await fetch('/api/session', { cache: 'no-store' });
    if (!r.ok) return;
    const s = await r.json();
    const line = $('#session-line');
    if (!s.roomId) {
      line.hidden = true;
      return;
    }
    const tasks = Object.entries(s.tasks || {}).map(([k, v]) => `${k}:${v.state === 'running' ? '✓' : '✗'}`).join(' ');
    line.hidden = false;
    line.textContent = `开放平台直播间 ${s.roomId}${s.ended ? '（已下播）' : ''} · ${tasks} · 已推送 ${s.stats?.pushed ?? 0} 条`;
  } catch {
    /* 没有这个接口就算了 */
  }
}
setInterval(sessionLine, 10000);

// ---------- 测试互动：直接发到本机服务，打开着的直播画面马上有反应 ----------
const TESTS = {
  like: () => [{ giftId: 'like', count: 20 }],
  style: () => [{ giftId: 'commentStyle', style: 'ears' }],
  c666: () => [{ giftId: 'comment666', text: '666' }],
  gift: () => [{ giftId: 'xiaoxinxin', count: 1, value: 1 }],
  big: () => [{ giftId: 'coin100', count: 1, value: 100 }],
  energy: () => [{ giftId: 'like', count: 500 }],
};
const testMsg = $('#test-message');
const keyInput = $('#admin-key');
keyInput.value = store.get('live-print-control-key', '');
keyInput.addEventListener('input', () => store.set('live-print-control-key', keyInput.value));
let testN = 0;
for (const btn of document.querySelectorAll('[data-test]')) {
  btn.addEventListener('click', async () => {
    testN++;
    const user = { id: `test_${Date.now()}_${testN}`, name: `测试观众${testN}`, avatar: `assets/demo-avatars/${testN % 14}.jpg`, sim: true }; // sim：模拟 / 测试观众
    const events = TESTS[btn.dataset.test]().map((e) => ({ ...e, user }));
    try {
      const r = await fetch('/event', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(keyInput.value ? { 'x-admin-key': keyInput.value } : {}) },
        body: JSON.stringify(events),
      });
      if (r.status === 403) {
        $('#key-row').hidden = false;
        testMsg.textContent = '服务设置了管理密钥，请在上面输入后再试。';
        return;
      }
      const j = await r.json();
      const screens = Math.max(0, j.clients - (feedOpen ? 1 : 0));
      testMsg.textContent = screens ? `已发送「${btn.textContent.trim()}」，${screens} 个直播画面收到。` : '已发送，但现在没有打开着的直播画面：先点「浏览器预览」或在直播伴侣里添加画面。';
    } catch {
      testMsg.textContent = '发送失败：本地服务没有响应。';
    }
  });
}

// ---------- 今日数据：直接读直播画面存在本机浏览器里的数据（同一个网址同一份） ----------
const day = () => new Date().toISOString().slice(0, 10);
const COUNT_KEY = () => `live-print-count-${day()}`;
const RANK_KEY = () => `live-print-rank-${day()}`;
function refreshToday() {
  const n = Number(store.get(COUNT_KEY(), 0)) || 0;
  $('#today-count').textContent = `${n} 张`;
  const next = MILESTONES.find((m) => m > n) ?? (Math.floor(n / 1000) + 1) * 1000;
  $('#next-milestone').textContent = isMilestone(n) ? `刚刚打出第 ${n} 张纪念款！` : `下一个纪念款：第 ${next} 张（还差 ${next - n}）`;
  const top = store.get(RANK_KEY(), []).sort((a, b) => b.score - a.score).slice(0, 3);
  const medal = ['🥇', '🥈', '🥉'];
  $('#top3').innerHTML = top.length
    ? top.map((r, i) => `<li><span>${medal[i]}</span><b>${esc(r.user.name)}</b><em>${r.score} 分</em></li>`).join('')
    : '<li class="empty">今天还没有人送礼。</li>';
}
addEventListener('storage', (e) => e.key?.startsWith('live-print-') && refreshToday()); // 直播画面在别的窗口更新时立刻刷新
setInterval(refreshToday, 3000);
refreshToday();
$('#reset-rank').addEventListener('click', () => {
  if (!confirm('清零今天的礼物榜单？直播画面刷新后领奖台会变空。')) return;
  try {
    localStorage.removeItem(RANK_KEY());
  } catch {
    /* 忽略 */
  }
  refreshToday();
});
$('#reset-count').addEventListener('click', () => {
  if (!confirm('清零今天的打印张数？里程碑纪念款会从头开始计算（直播画面刷新后生效）。')) return;
  try {
    localStorage.removeItem(COUNT_KEY());
  } catch {
    /* 忽略 */
  }
  refreshToday();
});

probe();
