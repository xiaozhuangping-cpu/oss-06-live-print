import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';

test('事件接口预检、权限与规范化', async t => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const child = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: String(port), ADMIN_KEY: 'test-key', LIVE_LOG: '0' }, stdio: 'ignore' });
  t.after(() => child.kill());
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) {
    try { await fetch(`${base}/api/backdrop`); break; } catch (e) { if (i === 50) throw e; await new Promise(resolve => setTimeout(resolve, 20)); }
  }
  for (const path of ['/event', '/api/backdrop']) {
    const response = await fetch(base + path, { method: 'OPTIONS' });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get('access-control-allow-origin'), '*');
    assert.match(response.headers.get('access-control-allow-headers'), /x-admin-key/);
  }
  assert.equal((await fetch(`${base}/event`, { method: 'POST', body: '{}' })).status, 403);
  const stream = await fetch(`${base}/events`);
  const reader = stream.body.getReader();
  t.after(() => reader.cancel());
  await reader.read();
  const response = await fetch(`${base}/event`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-admin-key': 'test-key' }, body: JSON.stringify([{ giftId: 'like', user: { id: '1', name: '甲'.repeat(35) }, count: 2000, text: '原文' }, { giftId: 'invalid' }, { giftId: 'comment666', user: { name: '乙' }, count: 0, text: '666' }]) });
  assert.equal(response.headers.get('access-control-allow-origin'), '*');
  assert.equal((await response.json()).forwarded, 2);
  const chunk = new TextDecoder().decode((await reader.read()).value);
  const events = JSON.parse(chunk.match(/data: (.*)/)[1]);
  assert.equal(events[0].user.name.length, 30);
  assert.equal(events[0].count, 999);
  assert.equal(events[0].text, undefined);
  assert.equal(events[1].count, 1);
  assert.equal(events[1].text, '666');
  // 评论款式只认预设 id；礼物单价只收合理数字；系统牌（energy / challenge）不能从外部伪造
  await fetch(`${base}/event`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-admin-key': 'test-key' }, body: JSON.stringify([
    { giftId: 'commentStyle', user: { id: 'a', name: '甲' }, style: 'ears', text: '想要猫耳' },
    { giftId: 'commentStyle', user: { id: 'b', name: '乙' }, style: '<script>' },
    { giftId: 'coin100', user: { id: 'c', name: '丙' }, count: 1, value: 520 },
    { giftId: 'coin5', user: { id: 'd', name: '丁' }, count: 1, value: 'abc' },
    { giftId: 'energy', user: { id: 'e', name: '戊' } },
    { giftId: 'challenge', user: { id: 'f', name: '己' } },
  ]) });
  const chunk2 = new TextDecoder().decode((await reader.read()).value);
  const ev2 = JSON.parse(chunk2.match(/data: (.*)/)[1]);
  assert.equal(ev2.length, 4);
  assert.deepEqual([ev2[0].giftId, ev2[0].style, ev2[0].text], ['commentStyle', 'ears', undefined]);
  assert.deepEqual([ev2[1].giftId, ev2[1].style], ['enter', undefined]);
  assert.equal(ev2[2].value, 520);
  assert.equal(ev2[3].value, undefined);
});
