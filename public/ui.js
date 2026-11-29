// HUD（推流画面里的字幕/规则/感谢横幅）+ 模拟器面板（只给本地调试，不进推流画面）
import { GIFTS } from './gifts.js';
import { cuteAvatarUrl } from './cute-avatar.js';

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const settings = { sound: true, voice: true };

// ---------- 音效：WebAudio 合成，免素材 ----------
let actx = null;
/** 音效和背景音乐共用一个 AudioContext */
export function audioCtx() {
  return (actx ||= new AudioContext());
}
// 甜美风音效：钟琴 / 音乐盒音色 + 「啵」的气泡声
/** 钟琴：基音 + 泛音，起音快、亮晶晶 */
function bell(t, f, gain = 0.16, dur = 0.9) {
  [[1, 1, 1], [2, 0.3, 0.55], [3, 0.1, 0.35], [4.2, 0.05, 0.22]].forEach(([mul, amp, len]) => {
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = 'sine';
    o.frequency.value = f * mul;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain * amp, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur * len);
    o.connect(g).connect(actx.destination);
    o.start(t);
    o.stop(t + dur * len + 0.05);
  });
}
/** 气泡「啵」：音高快速往上滑的短正弦 */
function pop(t, from = 500, to = 1400, gain = 0.22) {
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + 0.07);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  o.connect(g).connect(actx.destination);
  o.start(t);
  o.stop(t + 0.14);
}
// 每种音效：[相对时间秒, 音高 Hz, 音量]；snap 是掰支撑（换成两个小气泡声，不再是"咔"）
const SFX = {
  ding: [[0, 1568, 0.15], [0.07, 2093, 0.12]], // 叮~叮（G6 → C7）
  chime: [[0, 1047, 0.14], [0.09, 1319, 0.14], [0.18, 1568, 0.14], [0.27, 2093, 0.12]], // 音乐盒上行琶音
  welcome: [[0, 1319, 0.07], [0.11, 1760, 0.06]], // 进场：轻轻的「叮咚」，人多时 2.5 秒最多一次
  fanfare: [[0, 1047, 0.15], [0.1, 1319, 0.15], [0.2, 1568, 0.15], [0.3, 2093, 0.15], [0.42, 2637, 0.12], [0.42, 1568, 0.08], [0.58, 3136, 0.1]], // 欢快琶音 + 星星闪
};

export function playSfx(kind) {
  if (!settings.sound) return;
  try {
    actx ||= new AudioContext();
    const t0 = actx.currentTime;
    if (kind === 'snap') {
      pop(t0, 420, 1100, 0.16);
      pop(t0 + 0.06, 600, 1600, 0.12);
      return;
    }
    for (const [dt, f, gain] of SFX[kind] || [[0, 1760, 0.14]]) bell(t0 + dt, f, gain, kind === 'fanfare' ? 1.4 : 0.9);
    if (kind === 'fanfare' || kind === 'chime') pop(t0, 700, 1800, 0.1); // 开头一个小气泡
  } catch {
    /* 没有用户手势时浏览器会拒绝，忽略 */
  }
}

// ---------- 打印机运转声：真实 3D 打印机的机械声 ----------
// - 步进电机：锯齿 + 方波（斩波驱动的「嗞—」），过金属机架的两个共振峰，再用步进频率做一点调幅，带颗粒感；
//   每走一段（约 140ms）速度突变 → 音高直接跳（不滑音），偶尔停顿一下（换层 / 回抽），像真的在走线；
// - 换向：每段开头一个「咔哒」（高频噪声）+ 皮带 / 滑块的低频「咚」；
// - 风扇：一直在的气流噪声。整体压得较轻，不抢配乐。
let hum = null;
export function printHum(on, segment = 0) {
  if (!settings.sound || !actx) {
    if (hum && !settings.sound) hum.out.gain.value = 0;
    return;
  }
  if (!hum) {
    const out = actx.createGain();
    out.gain.value = 0;
    out.connect(actx.destination);
    // 噪声素材
    const len = actx.sampleRate * 2, buf = actx.createBuffer(1, len, actx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // 风扇：带通噪声
    const fan = actx.createBufferSource(), fanF = actx.createBiquadFilter(), fanG = actx.createGain();
    fan.buffer = buf;
    fan.loop = true;
    fanF.type = 'bandpass';
    fanF.frequency.value = 1100;
    fanF.Q.value = 0.5;
    fanG.gain.value = 0.18;
    fan.connect(fanF).connect(fanG).connect(out);
    fan.start();
    // 步进电机
    const m1 = actx.createOscillator(), m2 = actx.createOscillator(), am = actx.createOscillator(), amG = actx.createGain();
    m1.type = 'sawtooth';
    m2.type = 'square';
    am.type = 'square';
    const mix = actx.createGain(), motor = actx.createGain();
    mix.gain.value = 1;
    motor.gain.value = 0;
    m1.connect(mix);
    const m2g = actx.createGain();
    m2g.gain.value = 0.5;
    m2.connect(m2g).connect(mix);
    amG.gain.value = 0.35; // 调幅深度：「嗞嗞」的颗粒
    am.connect(amG).connect(mix.gain);
    const peaks = [[1150, 6, 1], [2800, 5, 0.6], [420, 3, 0.5]].map(([f, q, g]) => { // 机架共振
      const bp = actx.createBiquadFilter(), bg = actx.createGain();
      bp.type = 'bandpass';
      bp.frequency.value = f;
      bp.Q.value = q;
      bg.gain.value = g;
      mix.connect(bp).connect(bg).connect(motor);
      return bp;
    });
    motor.connect(out);
    [m1, m2, am].forEach((o) => o.start());
    hum = { out, m1, m2, am, motor, peaks, buf, seg: -1 };
  }
  const t = actx.currentTime;
  if (on && segment !== hum.seg) {
    hum.seg = segment;
    const r = (Math.sin(segment * 12.9898) * 43758.5453) % 1, rr = Math.abs(r);
    const pause = rr < 0.12; // 偶尔停一下：换层 / 回抽
    const f = 160 + Math.floor(rr * 8) * 85; // 速度档位离散：音高直接跳
    hum.m1.frequency.setValueAtTime(f, t);
    hum.m2.frequency.setValueAtTime(f * 2.01, t);
    hum.am.frequency.setValueAtTime(f / 4, t);
    hum.motor.gain.cancelScheduledValues(t);
    hum.motor.gain.setValueAtTime(hum.motor.gain.value, t);
    hum.motor.gain.linearRampToValueAtTime(pause ? 0.05 : 0.9, t + 0.008);
    // 换向咔哒 + 低频咚
    const src = actx.createBufferSource(), hp = actx.createBiquadFilter(), cg = actx.createGain();
    src.buffer = hum.buf;
    hp.type = 'highpass';
    hp.frequency.value = 3500;
    cg.gain.setValueAtTime(0.5, t);
    cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.015);
    src.connect(hp).connect(cg).connect(hum.out);
    src.start(t, Math.random());
    src.stop(t + 0.02);
    const th = actx.createOscillator(), tg = actx.createGain();
    th.frequency.setValueAtTime(140, t);
    th.frequency.exponentialRampToValueAtTime(60, t + 0.04);
    tg.gain.setValueAtTime(0.35, t);
    tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    th.connect(tg).connect(hum.out);
    th.start(t);
    th.stop(t + 0.06);
  }
  hum.out.gain.setTargetAtTime(on ? 0.05 : 0, t, on ? 0.04 : 0.2);
}

export class Hud {
  constructor(root) {
    this.root = root;
    this.qEl = $('#led-queue', root);
    this.pEl = $('#led-printing', root);
    this.banner = $('#thanks', root);
    this.floatLayer = $('#floats', root);
    this.energyEl = $('#energy', root);
    this.energyFill = $('#energy i', root);
    this.energyText = $('#energy em', root);
    this.energy = 0;
    this.energyMax = 500;
    this._q = this._r = this._d = -1;
  }
  renderRules() {
    const free = Object.values(GIFTS).filter((g) => g.tier === 0 && !g.hidden && !g.system);
    const paid = Object.values(GIFTS).filter((g) => g.tier > 0 && !g.system);
    const row = (g) => `<li><span>${g.icon}</span>${esc(g.rule)}</li>`;
    $('#rules-free ul', this.root).innerHTML = free.map(row).join('');
    $('#rules-paid ul', this.root).innerHTML = paid.map(row).join('');
  }
  setQueue(n) {
    if (n === this._q) return;
    this._q = n;
    this.qEl.textContent = `当前排队：${n}人`;
  }
  setPrinting(name) {
    this.pEl.textContent = name ? `正在打印中：${name}` : '等待打印…';
  }
  setStats(remain, done) {
    this.setQueue(remain);
    // 剩余 / 已打印显示在 3D 场景里的小屏上（scene-art.js setScreen）
  }
  /** 评论飘字：从左侧往上飘、渐隐（对照直播间的 "666" 飘字） */
  floatText(text) {
    if (!text) return;
    const layer = this.floatLayer;
    if (layer.children.length > 14) layer.firstChild.remove();
    const el = document.createElement('div');
    el.className = 'float-text';
    el.textContent = text;
    el.style.left = `${3 + Math.random() * 22}cqw`;
    el.style.top = `${52 + Math.random() * 14}cqh`;
    el.style.fontSize = `${(2.6 + Math.random() * 1.4) * (document.documentElement.classList.contains('layout-pc') ? 1.6 : 1)}cqh`; // 横屏画面矮，飘字放大
    layer.appendChild(el);
    el.addEventListener('animationend', () => el.remove());
  }
  /** 点赞能量条：攒满一轮闪一下再清零，并通知 onEnergyFull（全场事件） */
  addLikes(n) {
    this.energy += n;
    while (this.energy >= this.energyMax) {
      this.energy -= this.energyMax;
      this.energyEl.classList.remove('full');
      void this.energyEl.offsetWidth;
      this.energyEl.classList.add('full');
      this.onEnergyFull?.();
    }
    this.energyFill.style.width = `${(this.energy / this.energyMax) * 100}%`; // 横向能量条
    this.energyText.textContent = `${this.energy}/${this.energyMax}`;
  }
  /**
   * 进场欢迎条：左下滑入「头像 + 欢迎 昵称」，一次一位，人多时合并成「昵称 等 N 位」。
   * 抖音网页的在线观众列表只列贡献前几名，普通观众拿不到真头像 → 按昵称固定的卡通小动物头像（cute-avatar.js），和 3D 徽章一致。
   */
  welcome(user) {
    if (!user?.name) return;
    (this._wq ||= []).push(user);
    if (!this._wBusy) this._nextWelcome();
  }
  _nextWelcome() {
    const q = this._wq, el = $('#welcome', this.root);
    if (!q.length || !el) { this._wBusy = false; return; }
    this._wBusy = true;
    const user = q.pop(); // 显示最新进来的那位
    const more = q.length;
    q.length = 0; // 排着的合并进「等 N 位」，不让欢迎条越积越久
    const cute = cuteAvatarUrl(user.id || user.name);
    el.innerHTML = `<span class="face"><img src="${esc(user.avatar || cute)}" referrerpolicy="no-referrer" alt=""></span><span class="txt"><b>欢迎 <em>${esc(user.name)}</em>${more ? ` 等${more + 1}位` : ''}</b><small>来到虚拟打印工坊 ✨ 评论就能免费打印</small></span>`;
    el.querySelector('img').addEventListener('error', (e) => { e.target.src = cute; }, { once: true }); // 真头像加载失败 → 卡通头像
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    if (performance.now() - (this._wSfx || 0) > 2500) { this._wSfx = performance.now(); playSfx('welcome'); }
    clearTimeout(this._wt);
    this._wt = setTimeout(() => {
      el.classList.remove('show');
      this._wt = setTimeout(() => this._nextWelcome(), 380);
    }, more ? 2600 : 2200);
  }
  thanks(job) {
    const b = this.banner;
    b.className = `thanks tier${job.tier}`;
    b.innerHTML = `<b>感谢 ${esc(job.user.name)}</b><span>送出 ${esc(job.gift.label)}${job.count > 1 ? ' ×' + job.count : ''} ${job.gift.icon}</span>`;
    void b.offsetWidth; // 重启动画
    b.classList.add('show');
    clearTimeout(this._bt);
    this._bt = setTimeout(() => b.classList.remove('show'), 4200);
  }
}

// ---------- 模拟器 ----------
const NAMES = ['阿拉里阿拉蕾', '夏禾竹', '橙灌西', '费尼熊', '小鹿乱撞', '一只咸鱼', '奶茶三分糖', '风吹麦浪', '今天也要加油', '山海不渝', '橘子汽水', '晚风', '星河滚烫', '不吃香菜', '柠檬精', '吴彦祖本祖', '早睡早起', '摸鱼达人', '云朵棉花糖', '快乐小狗', '月亮邮递员', '北岛', '芝士就是力量', '路过的猫'];
let uid = 0;
function randomUser() {
  const name = NAMES[Math.floor(Math.random() * NAMES.length)] + (Math.random() < 0.4 ? Math.floor(Math.random() * 99) : '');
  // 模拟器里一半观众带演示头像（同源图片，可以取色），一半用占位头像
  const avatar = Math.random() < 0.5 ? `assets/demo-avatars/${Math.floor(Math.random() * 14)}.jpg` : undefined;
  // sim：模拟器观众（不计入今日统计）
  return { id: 'u' + ++uid + '_' + Date.now().toString(36), name, avatar, level: Math.random() < 0.5 ? 1 + Math.floor(Math.random() * 5) : 0, sim: true };
}

const AUTO_MIX = [
  ['like', 55], ['enter', 14], ['comment666', 9], ['commentStyle', 4], ['follow', 4], ['guanzhu', 2], ['share', 1.5],
  ['xiaoxinxin', 6], ['renqipiao', 3], ['bangbangtang', 2], ['xianhua', 1.2], ['coin5', 0.6], ['coin100', 0.2],
];
function pickWeighted() {
  const total = AUTO_MIX.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [id, w] of AUTO_MIX) if ((r -= w) <= 0) return id;
  return 'like';
}

export class Simulator {
  constructor(root, onEvent) {
    this.root = root;
    this.onEvent = onEvent;
    this.fixed = randomUser();
    this.autoTimer = null;

    const giftBtns = Object.entries(GIFTS)
      .filter(([, g]) => !g.hidden && !g.system)
      .map(([id, g]) => `<button data-gift="${id}" class="t${g.tier}">${g.icon} ${esc(g.label)}</button>`)
      .join('');
    root.innerHTML = `
      <h2>事件模拟器 <small id="feed-status">推送：未连接</small></h2>
      <label class="row"><input type="checkbox" id="sim-fixed"> 固定同一个观众（测连击 / 冷却）<em id="sim-fixed-name"></em></label>
      <div class="grid">${giftBtns}</div>
      <h3>组合场景</h3>
      <div class="grid">
        <button data-scene="combo">💗 同一人小心心 ×10（连击升档）</button>
        <button data-scene="likestorm">👍 点赞潮 ×40 人</button>
        <button data-scene="spamlike">🔁 同一人狂点赞 ×20</button>
        <button data-scene="bigwave">🎆 大额礼 + 排队插队</button>
        <button data-scene="party">🪩 五彩灯（不打印，单独看灯）</button>
        <button data-scene="challenge">⏱ 限时挑战（立即发起）</button>
      </div>
      <h3>自动流量</h3>
      <label class="row"><input type="checkbox" id="sim-auto"> 开启 <input type="range" id="sim-rate" min="0.5" max="12" step="0.5" value="3"> <em id="sim-rate-v">3</em> 条/秒</label>
      <label class="row"><input type="checkbox" id="sim-sound" checked> 音效 <input type="checkbox" id="sim-voice" checked> 甜美语音 <input type="checkbox" id="sim-bgm" checked> 背景音乐</label>
      <label class="row">配乐音量 <input type="range" id="sim-bgm-vol" min="0" max="0.5" step="0.01" value="0.2"></label>
      <h3>事件日志</h3>
      <ol id="sim-log"></ol>`;

    $('#sim-fixed-name', root).textContent = this.fixed.name;
    root.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.dataset.gift) this.fire(btn.dataset.gift);
      if (btn.dataset.scene) this.scene(btn.dataset.scene);
    });
    $('#sim-auto', root).addEventListener('change', () => this.toggleAuto());
    $('#sim-rate', root).addEventListener('input', (e) => {
      $('#sim-rate-v', root).textContent = e.target.value;
      if (this.autoTimer) this.toggleAuto(true);
    });
    $('#sim-sound', root).addEventListener('change', (e) => (settings.sound = e.target.checked));
    $('#sim-voice', root).addEventListener('change', (e) => (settings.voice = e.target.checked));
  }

  user() {
    return $('#sim-fixed', this.root).checked ? this.fixed : randomUser();
  }
  fire(giftId, user = this.user(), count = 1) {
    const text = giftId === 'comment666' ? ['666', '6666', '666666', '主播666'][Math.floor(Math.random() * 4)] : undefined;
    const style = giftId === 'commentStyle' ? ['gold', 'pink', 'blue', 'ears', 'crown'][Math.floor(Math.random() * 5)] : undefined;
    this.onEvent({ giftId, user, count, text, style });
  }
  scene(name) {
    const seq = (n, ms, fn) => { for (let i = 0; i < n; i++) setTimeout(fn, i * ms); };
    if (name === 'combo') { const u = randomUser(); seq(10, 160, () => this.fire('xiaoxinxin', u)); }
    if (name === 'likestorm') seq(40, 60, () => this.fire('like', randomUser()));
    if (name === 'spamlike') { const u = randomUser(); seq(20, 80, () => this.fire('like', u)); }
    if (name === 'party') window.__live?.party.on(10, 3);
    if (name === 'challenge') window.__startChallenge?.();
    if (name === 'bigwave') {
      seq(8, 50, () => this.fire('like', randomUser()));
      seq(3, 120, () => this.fire('xiaoxinxin', randomUser()));
      setTimeout(() => this.fire('coin100', randomUser()), 500);
    }
  }
  toggleAuto(restart = false) {
    clearInterval(this.autoTimer);
    this.autoTimer = null;
    const on = $('#sim-auto', this.root).checked;
    if (!on && !restart) return;
    if (!on) return;
    const rate = Number($('#sim-rate', this.root).value);
    this.autoTimer = setInterval(() => this.fire(pickWeighted(), randomUser()), 1000 / rate);
  }
  // 在线演示：持续的自动流量 + 每 20 秒一个组合场景
  startDemo() {
    this.setFeedStatus('在线演示 · 模拟观众');
    $('#sim-auto', this.root).checked = true;
    $('#sim-rate', this.root).value = '1.5';
    $('#sim-rate-v', this.root).textContent = '1.5';
    this.toggleAuto();
    const scenes = ['combo', 'bigwave', 'likestorm', 'challenge'];
    let i = 0;
    setTimeout(() => this.scene('bigwave'), 4000);
    setInterval(() => this.scene(scenes[i++ % scenes.length]), 20000);
  }
  setFeedStatus(s) {
    $('#feed-status', this.root).textContent = `推送：${s}`;
  }
  log(ev, status) {
    const ol = $('#sim-log', this.root);
    const g = GIFTS[ev.giftId];
    const tag = { new: '入队', merged: '合并', cooldown: '冷却中·忽略', unknown: '未知礼物' }[status] || status;
    const li = document.createElement('li');
    li.className = status;
    li.innerHTML = `<span>${g?.icon || '?'} ${esc(ev.user?.name || '?')}</span><span>${esc(g?.label || ev.giftId)}${ev.count > 1 ? ' ×' + ev.count : ''}</span><em>${tag}</em>`;
    ol.prepend(li);
    while (ol.children.length > 30) ol.lastChild.remove();
  }
}

// ---------- 服务端推送（SSE）：server.js 收到平台推送后转发过来 ----------
export function connectFeed(onEvent, onStatus) {
  if (location.protocol === 'file:') return onStatus('离线（直接打开文件）');
  const es = new EventSource('/events');
  es.onopen = () => onStatus('已连接');
  es.onerror = () => onStatus('断开，重连中…');
  es.onmessage = (e) => {
    try {
      const data = JSON.parse(e.data);
      (Array.isArray(data) ? data : [data]).forEach(onEvent);
    } catch (err) {
      console.warn('bad event', err);
    }
  };
}
