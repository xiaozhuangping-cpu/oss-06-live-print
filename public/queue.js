// 排队调度：纯逻辑，无 DOM / three 依赖，可在 node 里单测。
import { GIFTS, TIERS, MAX_TIER, COMBO_UPGRADE, MAX_PRINTS_PER_JOB, COMMENT_STYLES } from './gifts.js';

let seq = 0;

export function effectiveTier(gift, count) {
  if (gift.tier === 0) return 0;
  let t = gift.tier;
  for (const th of COMBO_UPGRADE) if (count >= th) t++;
  return Math.min(MAX_TIER, t);
}

export function makeJob(user, giftId, count = 1, now = Date.now()) {
  const gift = GIFTS[giftId];
  return {
    id: ++seq,
    user,
    giftId,
    gift,
    count,
    likeCount: giftId === 'like' ? count : 0,
    tier: effectiveTier(gift, count),
    paid: gift.tier > 0,
    createdAt: now,
    lastAt: now,
  };
}

export function printCount(job) {
  return Math.min(MAX_PRINTS_PER_JOB, (job.gift.prints || 1) * (job.paid ? job.count : 1));
}

/** 徽章底座第二行文字 */
export function jobLabel(job) {
  if (job.user.note) return job.user.note; // 系统牌（如满能量纪念）自带说明
  const lv = job.user.level ? ` · LV${job.user.level}` : '';
  if (job.giftId === 'commentStyle' && COMMENT_STYLES[job.style]) return `${COMMENT_STYLES[job.style].label}${lv}`;
  if (job.giftId === 'like') return `点赞 ×${job.likeCount}`;
  const combo = job.combo >= 3 ? ` · ${job.combo}连` : ''; // 连击个数（外观升级见 gifts.js COMBO_LOOKS）
  if (job.paid && job.count > 1) return `${job.gift.label} ×${job.count}${combo || lv}`;
  if (combo) return `${job.gift.label}${combo}`;
  return `${job.gift.label}${lv}`;
}

/** 本单总时长：免费单随队伍长度自适应缩短 */
export function durationMs(job, queueLen) {
  if (job.tier === 0) return queueLen > 10 ? 1100 : queueLen >= 3 ? 1500 : 2200; // 排队 3 人起就加快，10 人以上最快
  return TIERS[job.tier].seconds * 1000;
}

export class PrintQueue {
  constructor(opts = {}) {
    this.now = opts.now || (() => Date.now());
    this.comboWindowMs = opts.comboWindowMs ?? 3000; // 连击合并窗口
    this.settleMs = opts.settleMs ?? 800; // 付费单等连击停下再开打
    this.freeCooldownMs = opts.freeCooldownMs ?? 60000; // 同一人免费单冷却
    this.paidPerFree = opts.paidPerFree ?? 3; // 每打 N 个付费至少插 1 个免费
    this.paid = [];
    this.free = new Map(); // userId → job，Map 保持插入顺序
    this.lastFreePrint = new Map();
    this.paidStreak = 0;
  }

  /** @returns {{status:'new'|'merged'|'cooldown'|'unknown', job?:object}} */
  push(ev) {
    const gift = GIFTS[ev.giftId];
    if (!gift || gift.hidden || !ev.user?.id) return { status: 'unknown' };
    const t = this.now();
    const n = Math.max(1, Math.floor(ev.count) || 1);
    if (gift.tier === 0) return this._pushFree(ev, gift, n, t);

    const merge = this.paid.find(
      (j) => j.user.id === ev.user.id && j.giftId === ev.giftId && t - j.lastAt <= this.comboWindowMs,
    );
    if (merge) {
      merge.count += n;
      merge.lastAt = t;
      merge.tier = effectiveTier(gift, merge.count);
      return { status: 'merged', job: merge };
    }
    const job = makeJob(ev.user, ev.giftId, n, t);
    this.paid.push(job);
    return { status: 'new', job };
  }

  _pushFree(ev, gift, n, t) {
    const uid = ev.user.id;
    const existing = this.free.get(uid);
    if (existing) {
      // 已在排队：只累加点赞数 / 升级成更好的免费款，不重复占位
      if (ev.giftId === 'like') existing.likeCount += n;
      if (ev.style) existing.style = ev.style;
      if (gift.freeRank > existing.gift.freeRank) {
        existing.gift = gift;
        existing.giftId = ev.giftId;
      }
      existing.lastAt = t;
      return { status: 'merged', job: existing };
    }
    const last = this.lastFreePrint.get(uid);
    if (last != null && t - last < this.freeCooldownMs) return { status: 'cooldown' };
    const job = makeJob(ev.user, ev.giftId, n, t);
    if (ev.style) job.style = ev.style;
    this.free.set(uid, job);
    return { status: 'new', job };
  }

  next() {
    const t = this.now();
    let top = null;
    for (const j of this.paid) {
      if (t - j.lastAt < this.settleMs) continue;
      if (!top || j.tier > top.tier || (j.tier === top.tier && j.createdAt < top.createdAt)) top = j;
    }
    const freeFirst = this.free.values().next().value;

    if (top && (top.tier >= MAX_TIER || !freeFirst || this.paidStreak < this.paidPerFree)) {
      this.paid.splice(this.paid.indexOf(top), 1);
      this.paidStreak++;
      return top;
    }
    if (freeFirst) {
      this.free.delete(freeFirst.user.id);
      this.lastFreePrint.set(freeFirst.user.id, t);
      this.paidStreak = 0;
      if (this.lastFreePrint.size > 5000) this._pruneCooldown(t);
      return freeFirst;
    }
    return null;
  }

  _pruneCooldown(t) {
    for (const [k, v] of this.lastFreePrint) if (t - v >= this.freeCooldownMs) this.lastFreePrint.delete(k);
  }

  size() {
    return this.paid.length + this.free.size;
  }
}
