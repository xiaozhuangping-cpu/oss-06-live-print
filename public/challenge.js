// 限时挑战：每隔几分钟自动发起一个全场目标（如「60 秒点赞 300 下」），画面顶部显示进度条和倒计时，
// 达成就全场庆祝 + 打印一张巨型「挑战成功」纪念牌；没达成只提示「差一点」，不惩罚。
// 只拿点赞 / 评论 / 礼物做目标，不拿关注、分享做目标（平台规范）。
//
// ChallengeState 是纯逻辑（无 DOM），可以在 node 里单测；ChallengeCard 负责画面。

/** 挑战种类。target 会按最近的互动热度自动调整（小直播间也能完成），再限制在 [min, max] 并取整到 step */
export const CHALLENGES = [
  { kind: 'like', seconds: 60, min: 100, max: 2000, step: 50, title: (n, s) => `${s} 秒点赞 ${n} 下` },
  { kind: 'comment666', seconds: 60, min: 5, max: 60, step: 5, title: (n, s) => `${s} 秒 ${n} 人评论「666」` },
  { kind: 'gift', seconds: 90, min: 3, max: 30, step: 1, title: (n, s) => `${s} 秒收到 ${n} 份礼物` },
];
/** 自动发起间隔（毫秒）：上一个挑战结束后至少隔这么久 */
export const CHALLENGE_GAP_MS = 4 * 60 * 1000;
/** 自动发起至少要几位最近在互动的观众 */
export const CHALLENGE_MIN_CROWD = 2;

export class ChallengeState {
  constructor({ now = () => Date.now() } = {}) {
    this.now = now;
    this.active = null;
    this.endedAt = -Infinity;
    // 最近 2 分钟的互动记录，用来定目标
    this.history = { like: [], comment666: [], gift: [] };
  }

  /** 记录一次互动（无论有没有挑战都要记，用来估算热度）；返回本次是否推进了当前挑战 */
  record(ev) {
    const t = this.now();
    const kind = ev.giftId === 'like' ? 'like' : ev.giftId === 'comment666' ? 'comment666' : ev.paid ? 'gift' : null;
    if (!kind) return false;
    const n = kind === 'like' ? Math.max(1, ev.count | 0) : kind === 'gift' ? Math.max(1, ev.count | 0) : 1;
    const h = this.history[kind];
    h.push([t, n, ev.user?.id]);
    while (h.length && t - h[0][0] > 120000) h.shift();
    const a = this.active;
    if (!a || a.done || a.def.kind !== kind) return false;
    if (kind === 'comment666') {
      // 评论按人数算，同一人刷屏只算一次
      if (!ev.user?.id || a.users.has(ev.user.id)) return false;
      a.users.add(ev.user.id);
      a.progress = a.users.size;
    } else a.progress += n;
    if (a.progress >= a.target) {
      a.done = 'success';
      this.endedAt = t;
    }
    return true;
  }

  /** 按最近热度定目标：最近 2 分钟的速率 × 时长 × 1.4（要稍微努力才够），限制在 [min, max] */
  targetFor(def) {
    const t = this.now();
    const h = this.history[def.kind].filter(([at]) => t - at <= 120000);
    let rate;
    if (def.kind === 'comment666') rate = new Set(h.map((x) => x[2])).size / 120;
    else rate = h.reduce((s, x) => s + x[1], 0) / 120;
    const raw = rate * def.seconds * 1.4;
    const clamped = Math.min(def.max, Math.max(def.min, raw));
    return Math.max(def.min, Math.round(clamped / def.step) * def.step);
  }

  /** 发起挑战；kind 不传就轮流选 */
  start(kind) {
    const t = this.now();
    this._turn = ((this._turn ?? -1) + 1) % CHALLENGES.length;
    const def = CHALLENGES.find((c) => c.kind === kind) || CHALLENGES[this._turn];
    const target = this.targetFor(def);
    this.active = { def, target, progress: 0, users: new Set(), startAt: t, endAt: t + def.seconds * 1000, done: null, title: def.title(target, def.seconds) };
    return this.active;
  }

  /** 每帧调用：到时间没完成就判失败。返回 'success' | 'fail' | null（只在状态刚变的那一下返回） */
  tick() {
    const a = this.active;
    if (!a) return null;
    if (a.done && !a.reported) {
      a.reported = true;
      return a.done;
    }
    if (!a.done && this.now() >= a.endAt) {
      a.done = 'fail';
      a.reported = true;
      this.endedAt = this.now();
      return 'fail';
    }
    return null;
  }

  /** 最近 2 分钟内互动过的不同观众数（点赞 / 评论 / 礼物合并去重） */
  crowd() {
    const t = this.now();
    const ids = new Set();
    for (const h of Object.values(this.history)) for (const [at, , id] of h) if (id && t - at <= 120000) ids.add(id);
    return ids.size;
  }

  /** 该不该自动发起下一个：冷却到了，且最近有至少 minCrowd 位观众在互动（空房间发起挑战只会以「差一点」收场） */
  due(gapMs = CHALLENGE_GAP_MS, minCrowd = CHALLENGE_MIN_CROWD) {
    return (!this.active || this.active.done) && this.now() - this.endedAt >= gapMs && this.crowd() >= minCrowd;
  }

  remainingSec() {
    const a = this.active;
    return a ? Math.max(0, Math.ceil((a.endAt - this.now()) / 1000)) : 0;
  }
}

/** 画面顶部的挑战卡片：标题 + 进度条 + 倒计时；成功变金色、失败变灰，几秒后收起 */
export class ChallengeCard {
  constructor(parent) {
    this.el = document.createElement('div');
    this.el.id = 'challenge';
    this.el.innerHTML = `<div class="ch-head"><b>⏱ 限时挑战</b><span class="ch-time"></span></div>
      <div class="ch-title"></div>
      <div class="ch-bar"><i></i></div>
      <div class="ch-foot"><span class="ch-num"></span><span class="ch-reward">达成解锁 🏆 巨型徽章</span></div>`;
    parent.appendChild(this.el);
    this.q = (s) => this.el.querySelector(s);
    this._last = '';
  }
  show(a) {
    this.el.className = 'show';
    this.q('.ch-title').textContent = a.title;
    this.q('.ch-reward').textContent = '达成解锁 🏆 巨型徽章';
    this._last = '';
  }
  update(a, remain) {
    if (!a) return;
    const key = `${a.progress}|${remain}|${a.done}`;
    if (key === this._last) return;
    this._last = key;
    this.q('.ch-time').textContent = a.done ? '' : `${remain}s`;
    this.q('.ch-num').textContent = `${Math.min(a.progress, a.target)} / ${a.target}`;
    this.q('.ch-bar i').style.width = `${Math.min(100, (a.progress / a.target) * 100)}%`;
    this.el.classList.toggle('urgent', !a.done && remain <= 10);
  }
  finish(result) {
    this.el.classList.remove('urgent');
    this.el.classList.add(result === 'success' ? 'success' : 'fail');
    this.q('.ch-reward').textContent = result === 'success' ? '挑战成功！巨型徽章打印中' : '差一点！下次再来';
    clearTimeout(this._t);
    this._t = setTimeout(() => (this.el.className = ''), result === 'success' ? 6000 : 4000);
  }
}
