import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WarmUp, WARM_AFTER_MS, WARM_PROMPT_MS, warmPrompts, pickWarmCrowd, WARM_CROWD_NAMES } from '../public/warmup.js';

const memory = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
};

test('安静够久才进暖场，有互动立刻退出；提示按间隔轮换', () => {
  let t = 0;
  const w = new WarmUp({ now: () => t });
  const stats = { printed: 12, energy: 132 };
  assert.equal(w.active, false);
  t = WARM_AFTER_MS + 1;
  assert.equal(w.active, true);
  const list = warmPrompts(stats);
  assert.deepEqual(w.nextPrompt(stats), list[0]);
  assert.equal(w.nextPrompt(stats), null);
  t += WARM_PROMPT_MS;
  assert.deepEqual(w.nextPrompt(stats), list[1]);
  w.touch();
  assert.equal(w.active, false);
  assert.equal(w.nextPrompt(stats), null);
});

test('暖场提示播报实时数据，不出现欢迎 / 示例这类冷清字眼', () => {
  const list = warmPrompts({ printed: 497, energy: 132, energyMax: 500, nextMilestone: 520, top: '橘子汽水' });
  const all = list.map((p) => p.bear + p.led).join('\n');
  assert.match(all, /今日已打印 497 张/);
  assert.match(all, /132\/500/);
  assert.match(all, /第 520 张是限定纪念款 · 还差 23 张/);
  assert.match(all, /今日榜一：橘子汽水/);
  assert.doesNotMatch(all, /欢迎|示例|快来|求/);
  // 数据为空时也有内容，且不播报「已打印 0 张」、离纪念款太远不播报
  const empty = warmPrompts({ printed: 0, nextMilestone: 100 });
  assert.ok(empty.length >= 3);
  assert.doesNotMatch(empty.map((p) => p.led).join(), /已打印|纪念款|榜一/);
});

test('暖场观众：只做免费款，不和最近的重名', () => {
  const free = new Set(['like', 'comment666', 'commentStyle']);
  const recent = WARM_CROWD_NAMES.slice(0, 5);
  for (let i = 0; i < 200; i++) {
    const c = pickWarmCrowd(recent);
    assert.ok(free.has(c.giftId), c.giftId);
    assert.ok(!recent.includes(c.user.name));
    assert.ok(c.user.id.startsWith('__warm_'));
    if (c.giftId === 'commentStyle') assert.ok(c.style);
    if (c.giftId === 'like') assert.ok(c.count >= 3 && c.count <= 40);
  }
});
