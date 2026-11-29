import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ChallengeState, CHALLENGES } from '../public/challenge.js';

const clock = () => {
  let t = 1_000_000;
  return { now: () => t, add: (ms) => (t += ms) };
};

test('点赞挑战：目标按热度定并取整，达成后只报告一次成功', () => {
  const c = clock();
  const s = new ChallengeState({ now: c.now });
  for (let i = 0; i < 60; i++) s.record({ giftId: 'like', count: 5, user: { id: 'u' + i } }); // 2 分钟内 300 赞 → 2.5/s
  const a = s.start('like');
  assert.equal(a.target, 200); // 2.5 × 60 × 1.4 = 210 → 取整到 50 的倍数
  assert.equal(a.title, '60 秒点赞 200 下');
  s.record({ giftId: 'like', count: 150, user: { id: 'x' } });
  assert.equal(s.tick(), null);
  s.record({ giftId: 'like', count: 60, user: { id: 'y' } });
  assert.equal(s.tick(), 'success');
  assert.equal(s.tick(), null);
});

test('冷清直播间用下限目标；超时判失败', () => {
  const c = clock();
  const s = new ChallengeState({ now: c.now });
  const a = s.start('like');
  assert.equal(a.target, CHALLENGES[0].min);
  c.add(61_000);
  assert.equal(s.tick(), 'fail');
});

test('评论挑战按人数算，同一人刷屏只算一次；礼物挑战只认付费礼物', () => {
  const c = clock();
  const s = new ChallengeState({ now: c.now });
  const a = s.start('comment666');
  for (let i = 0; i < 3; i++) s.record({ giftId: 'comment666', user: { id: 'same' } });
  assert.equal(a.progress, 1);
  s.active.done = 'fail';
  const g = s.start('gift');
  s.record({ giftId: 'enter', user: { id: 'a' } });
  s.record({ giftId: 'xiaoxinxin', paid: true, count: 2, user: { id: 'a' } });
  assert.equal(g.progress, 2);
});

test('结束后隔够时间才自动发起下一个', () => {
  const c = clock();
  const s = new ChallengeState({ now: c.now });
  s.start('like');
  c.add(61_000);
  s.tick();
  assert.equal(s.due(undefined, 0), false); // 只测冷却，不管人数
  c.add(4 * 60 * 1000);
  assert.equal(s.due(undefined, 0), true);
});

test('空房间不自动发起挑战：最近 2 分钟至少 2 位观众互动才发起', () => {
  const c = clock();
  const s = new ChallengeState({ now: c.now });
  s.endedAt = -Infinity;
  assert.equal(s.due(), false); // 没人
  s.record({ giftId: 'like', count: 455, user: { id: 'only' } });
  assert.equal(s.due(), false); // 只有一个人狂点赞
  s.record({ giftId: 'comment666', user: { id: 'second' } });
  assert.equal(s.crowd(), 2);
  assert.equal(s.due(), true);
  c.add(121_000); // 两分钟没人了
  s.record({ giftId: 'like', count: 1, user: { id: 'third' } });
  assert.equal(s.crowd(), 1);
  assert.equal(s.due(), false);
});
