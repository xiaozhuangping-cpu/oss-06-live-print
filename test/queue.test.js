import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PrintQueue, printCount, jobLabel, durationMs } from '../public/queue.js';

function clock() {
  let t = 1_000_000;
  return { now: () => t, tick: (ms) => (t += ms) };
}
const u = (id) => ({ id, name: id });

test('同一人重复点赞只占一个位，点赞数累加', () => {
  const c = clock();
  const q = new PrintQueue({ now: c.now });
  for (let i = 0; i < 5; i++) q.push({ giftId: 'like', user: u('a') });
  assert.equal(q.size(), 1);
  const job = q.next();
  assert.equal(job.likeCount, 5);
  assert.equal(jobLabel(job), '点赞 ×5');
});

test('免费单冷却期内忽略', () => {
  const c = clock();
  const q = new PrintQueue({ now: c.now, freeCooldownMs: 60000 });
  q.push({ giftId: 'like', user: u('a') });
  q.next();
  assert.equal(q.push({ giftId: 'like', user: u('a') }).status, 'cooldown');
  c.tick(60000);
  assert.equal(q.push({ giftId: 'like', user: u('a') }).status, 'new');
});

test('评论666 覆盖点赞，升级为大张', () => {
  const c = clock();
  const q = new PrintQueue({ now: c.now });
  q.push({ giftId: 'like', user: u('a') });
  q.push({ giftId: 'comment666', user: u('a') });
  q.push({ giftId: 'like', user: u('a') });
  assert.equal(q.next().giftId, 'comment666');
});

test('连击合并并升档，等连击停下才开打', () => {
  const c = clock();
  const q = new PrintQueue({ now: c.now, settleMs: 1200 });
  for (let i = 0; i < 10; i++) {
    q.push({ giftId: 'xiaoxinxin', user: u('a') });
    c.tick(200);
  }
  assert.equal(q.size(), 1);
  assert.equal(q.next(), null, '连击刚停，还没 settle');
  c.tick(1200);
  const job = q.next();
  assert.equal(job.count, 10);
  assert.equal(job.tier, 2, '小心心 T1 ×10 升到 T2');
});

test('付费按档位插队，大额礼最先', () => {
  const c = clock();
  const q = new PrintQueue({ now: c.now, settleMs: 0 });
  q.push({ giftId: 'xiaoxinxin', user: u('a') });
  q.push({ giftId: 'coin5', user: u('b') });
  q.push({ giftId: 'coin100', user: u('c') });
  assert.deepEqual([q.next(), q.next(), q.next()].map((j) => j.giftId), ['coin100', 'coin5', 'xiaoxinxin']);
});

test('每 3 个付费保底插 1 个免费，大额礼不受限', () => {
  const c = clock();
  const q = new PrintQueue({ now: c.now, settleMs: 0, paidPerFree: 3 });
  q.push({ giftId: 'like', user: u('f1') });
  for (let i = 0; i < 4; i++) q.push({ giftId: 'xiaoxinxin', user: u('p' + i) });
  const order = [];
  for (let i = 0; i < 5; i++) order.push(q.next().paid ? 'P' : 'F');
  assert.deepEqual(order, ['P', 'P', 'P', 'F', 'P']);

  q.push({ giftId: 'like', user: u('f2') });
  q.push({ giftId: 'xiaoxinxin', user: u('x1') });
  q.push({ giftId: 'xiaoxinxin', user: u('x2') });
  q.next(); q.next(); // streak 1 → 3 (含上一轮最后一个 P)
  q.push({ giftId: 'coin100', user: u('big') });
  assert.equal(q.next().giftId, 'coin100', '大额礼无视保底');
});

test('打印张数与时长', () => {
  const c = clock();
  const q = new PrintQueue({ now: c.now, settleMs: 0 });
  q.push({ giftId: 'bangbangtang', user: u('a'), count: 4 });
  const job = q.next();
  assert.equal(printCount(job), 5, '3×4 封顶 5 张');
  q.push({ giftId: 'like', user: u('b') });
  const free = q.next();
  assert.equal(durationMs(free, 0), 2200);
  assert.equal(durationMs(free, 30), 1100);
  assert.equal(durationMs(free, 3), 1500);
});

test('评论口令款式随排队单走，后来的口令覆盖之前的', async () => {
  const { PrintQueue, jobLabel } = await import('../public/queue.js');
  const q = new PrintQueue({ now: () => 0 });
  const u = { id: 'a', name: 'A' };
  q.push({ giftId: 'like', user: u });
  q.push({ giftId: 'commentStyle', user: u, style: 'gold' });
  q.push({ giftId: 'commentStyle', user: u, style: 'ears' });
  const job = q.next();
  assert.equal(job.style, 'ears');
  assert.equal(jobLabel(job), '猫耳款');
});
test('系统牌（满能量纪念）用自带说明做铭牌第二行', async () => {
  const { makeJob, jobLabel } = await import('../public/queue.js');
  assert.equal(jobLabel(makeJob({ id: '__e1', name: '全场助力', note: '第1次满能量' }, 'energy')), '第1次满能量');
});

test('连击外观：门槛逐级叠加，铭牌带连击数', async () => {
  const { comboLooks } = await import('../public/gifts.js');
  const { makeJob, jobLabel } = await import('../public/queue.js');
  assert.deepEqual([...comboLooks(2)], []);
  assert.deepEqual([...comboLooks(10)], ['wings', 'halo']);
  assert.deepEqual([...comboLooks(70)], ['wings', 'halo', 'gold', 'rainbow']);
  const job = makeJob({ id: 'a', name: 'A' }, 'xiaoxinxin', 4);
  job.combo = 12;
  assert.equal(jobLabel(job), '小心心 ×4 · 12连');
});

test('里程碑张数固定触发', async () => {
  const { isMilestone } = await import('../public/gifts.js');
  assert.deepEqual([99, 100, 520, 521, 1314, 12000, 12001].map(isMilestone), [false, true, true, false, true, true, false]);
});
