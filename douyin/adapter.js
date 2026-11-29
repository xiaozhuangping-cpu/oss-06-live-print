// 平台推送 → 内部事件 {giftId, user:{id,name,avatar,level}, count}
// 字段依据官方「数据开放说明」：每次推送的 body 是 JSON 数组。
import { readFileSync, existsSync } from 'node:fs';
import { styleFromComment } from '../public/gifts.js';

export const MSG_TYPES = ['live_comment', 'live_gift', 'live_like', 'live_fansclub'];

/**
 * sec_gift_id → giftId 映射。官方文档里没有公开礼物 ID 表，
 * 第一次开播后从 data/unknown-gifts.log 里把出现过的 ID 抄进 config/douyin-gifts.json 即可。
 */
export function loadGiftMap(file) {
  if (!file || !existsSync(file)) return {};
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  return raw.map || {};
}

/** 映射表里没有的礼物按单价（分）兜底分档。1 抖币 = 10 分 */
export function giftByUnitValue(unitFen) {
  if (unitFen >= 1000) return 'coin100';
  if (unitFen >= 50) return 'coin5';
  return 'xiaoxinxin';
}

const user = (m, extra) => ({ id: m.sec_openid, name: m.nickname || '神秘观众', avatar: m.avatar_url || undefined, ...extra });

/**
 * @returns {{events: object[], unknownGifts: object[], skippedTest: number}}
 */
export function toEvents(msgType, payload, { giftMap = {}, allowTest = false } = {}) {
  const list = Array.isArray(payload) ? payload : [payload];
  const events = [], unknownGifts = [];
  let skippedTest = 0;
  for (const m of list) {
    if (!m || !m.sec_openid) continue;
    switch (msgType) {
      case 'live_comment':
        // 评论"666"打大张，其他评论按普通互动打印
        const style = /6{3,}/.test(m.content || '') ? null : styleFromComment(m.content);
        events.push({ msgId: m.msg_id, giftId: /6{3,}/.test(m.content || '') ? 'comment666' : style ? 'commentStyle' : 'enter', user: user(m), text: String(m.content || '').slice(0, 30), ...(style && { style }) });
        break;
      case 'live_like':
        events.push({ msgId: m.msg_id, giftId: 'like', user: user(m), count: Number(m.like_num) || 1 });
        break;
      case 'live_gift': {
        if (m.test === true && !allowTest) {
          skippedTest++;
          break;
        }
        const num = Math.max(1, Number(m.gift_num) || 1);
        const total = Number(m.gift_value) || 0; // 礼物总价值，单位分
        let giftId = giftMap[m.sec_gift_id];
        if (!giftId) {
          giftId = giftByUnitValue(total / num);
          unknownGifts.push({ sec_gift_id: m.sec_gift_id, unit_fen: Math.round(total / num), guessed: giftId });
        }
        const unit = total / num / 10; // 单价：分 → 抖币，画面的榜一积分按它算
        events.push({ msgId: m.msg_id, giftId, user: user(m), count: num, ...(unit > 0 && { value: Math.round(unit * 10) / 10 }) });
        break;
      }
      case 'live_fansclub':
        // fansclub_reason_type: 1 升级 / 2 加团；加团默认 1 级
        events.push({ msgId: m.msg_id, giftId: 'follow', user: user(m, { level: Number(m.fansclub_level) || 1 }) });
        break;
    }
  }
  return { events, unknownGifts, skippedTest };
}

/** msg_id 去重（评论/点赞/粉丝团可能重复推送，补偿拉取也会和推送重叠） */
export class Deduper {
  constructor(max = 50000) {
    this.max = max;
    this.seen = new Set();
  }
  fresh(id) {
    if (!id) return true;
    if (this.seen.has(id)) return false;
    this.seen.add(id);
    if (this.seen.size > this.max) this.seen.delete(this.seen.values().next().value);
    return true;
  }
}
