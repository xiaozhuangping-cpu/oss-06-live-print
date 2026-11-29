#!/usr/bin/env node
// 本地模拟抖音数据推送：按官方格式签名后 POST 到 /douyin/callback，用来端到端验证。
//   node scripts/mock-push.js [gift|comment|like|fansclub] [次数]
// 密钥读 .env 里的 DOUYIN_PUSH_SECRET / DOUYIN_SECRET；都没有时用 "local-test"（服务端需同值或 DOUYIN_SKIP_VERIFY=1）
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from '../lib/env.js';
import { signPush } from '../douyin/sign.js';

loadEnv(join(fileURLToPath(new URL('..', import.meta.url)), '.env'));
const secret = process.env.DOUYIN_PUSH_SECRET || process.env.DOUYIN_SECRET || 'local-test';
const base = process.env.MOCK_TARGET || `http://localhost:${process.env.PORT || 5178}`;
const [kind = 'gift', times = '1'] = process.argv.slice(2);

const NAMES = ['夏禾竹', '橙灌西', '费尼熊', '阿拉里阿拉蕾', '晚风', '北岛'];
const viewer = () => {
  const i = Math.floor(Math.random() * NAMES.length);
  return { sec_openid: 'mock_' + i, nickname: NAMES[i], avatar_url: '' };
};
const GIFTS = [
  { sec_gift_id: 'MOCK_XIAOXINXIN', unit: 10 },
  { sec_gift_id: 'MOCK_50', unit: 50 },
  { sec_gift_id: 'MOCK_1000', unit: 1000 },
];

function payload() {
  const base = { msg_id: randomUUID(), timestamp: Date.now(), ...viewer() };
  if (kind === 'comment') return { ...base, content: Math.random() < 0.5 ? '666' : '主播好' };
  if (kind === 'like') return { ...base, like_num: 1 + Math.floor(Math.random() * 10) };
  if (kind === 'fansclub') return { ...base, fansclub_reason_type: 2, fansclub_level: 1 };
  const g = GIFTS[Math.floor(Math.random() * GIFTS.length)];
  const num = 1 + Math.floor(Math.random() * 3);
  return { ...base, sec_gift_id: g.sec_gift_id, gift_num: num, gift_value: g.unit * num, test: false };
}

for (let i = 0; i < Number(times); i++) {
  const body = JSON.stringify([payload()]);
  const headers = {
    'content-type': 'application/json',
    'x-nonce-str': randomUUID().slice(0, 8),
    'x-timestamp': String(Date.now()),
    'x-roomid': process.env.MOCK_ROOM_ID || '42',
    'x-msg-type': 'live_' + kind,
  };
  headers['x-signature'] = signPush(headers, body, secret);
  const r = await fetch(`${base}/douyin/callback`, { method: 'POST', headers, body });
  console.log(r.status, await r.text(), body);
}
