import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signPush, verifyPush } from '../douyin/sign.js';
import { toEvents, Deduper, giftByUnitValue } from '../douyin/adapter.js';
import { DouyinClient } from '../douyin/client.js';
import { LiveSession } from '../douyin/session.js';

test('签名：官方文档示例向量', () => {
  const headers = { 'x-nonce-str': '123456', 'x-timestamp': '456789', 'x-roomid': '268', 'x-msg-type': 'live_gift', 'content-type': 'application/json' };
  const sig = signPush(headers, 'abc123你好', '123abc');
  assert.equal(sig, 'PDcKhdlsrKEJif6uMKD2dw==');
  assert.ok(verifyPush({ ...headers, 'X-Signature': sig }, 'abc123你好', '123abc'));
  assert.ok(!verifyPush({ ...headers, 'x-signature': sig }, 'abc123你好!', '123abc'), 'body 被改');
  assert.ok(!verifyPush({ ...headers, 'x-signature': sig }, 'abc123你好', 'wrong'), '密钥不对');
});

test('字段映射：评论 / 点赞 / 礼物 / 粉丝团', () => {
  const u = { sec_openid: 'o1', nickname: '夏禾竹', avatar_url: 'https://x/a.png' };
  assert.equal(toEvents('live_comment', [{ ...u, msg_id: 'c1', content: '666666' }]).events[0].giftId, 'comment666');
  assert.equal(toEvents('live_comment', [{ ...u, msg_id: 'c2', content: '主播好' }]).events[0].giftId, 'enter');
  assert.equal(toEvents('live_like', [{ ...u, msg_id: 'l1', like_num: 7 }]).events[0].count, 7);

  const gift = toEvents('live_gift', [{ ...u, msg_id: 'g1', sec_gift_id: 'AAA', gift_num: 3, gift_value: 30 }], { giftMap: { AAA: 'bangbangtang' } });
  assert.deepEqual([gift.events[0].giftId, gift.events[0].count, gift.unknownGifts.length], ['bangbangtang', 3, 0]);

  const unknown = toEvents('live_gift', [{ ...u, msg_id: 'g2', sec_gift_id: 'BBB', gift_num: 2, gift_value: 2000 }]);
  assert.equal(unknown.events[0].giftId, 'coin100', '单价 1000 分 = 100 抖币');
  assert.deepEqual(unknown.unknownGifts[0], { sec_gift_id: 'BBB', unit_fen: 1000, guessed: 'coin100' });

  const fans = toEvents('live_fansclub', [{ ...u, msg_id: 'f1', fansclub_reason_type: 2, fansclub_level: 1 }]);
  assert.equal(fans.events[0].user.level, 1);
});

test('平台测试礼物默认丢弃', () => {
  const m = [{ sec_openid: 'o', msg_id: 't', sec_gift_id: 'X', gift_num: 1, gift_value: 10, test: true }];
  assert.equal(toEvents('live_gift', m).events.length, 0);
  assert.equal(toEvents('live_gift', m).skippedTest, 1);
  assert.equal(toEvents('live_gift', m, { allowTest: true }).events.length, 1);
});

test('单价兜底分档与 msg_id 去重', () => {
  assert.equal(giftByUnitValue(10), 'xiaoxinxin');
  assert.equal(giftByUnitValue(50), 'coin5');
  const d = new Deduper(2);
  assert.ok(d.fresh('a'));
  assert.ok(!d.fresh('a'));
  d.fresh('b');
  d.fresh('c'); // 挤掉 a
  assert.ok(d.fresh('a'));
});

// ---------- 用假 fetch 跑通：token → 直播间 → 启动任务 → 巡检 → 补拉 → 停止 ----------
function mockPlatform() {
  const calls = [];
  const state = { status: 3, fail: [] };
  const fetchImpl = async (url, opt) => {
    const u = new URL(url);
    const body = opt.body ? JSON.parse(opt.body) : Object.fromEntries(u.searchParams);
    calls.push({ path: u.pathname, headers: opt.headers, body });
    const ok = (data) => ({ status: 200, text: async () => JSON.stringify({ err_no: 0, err_msg: '', data }) });
    switch (u.pathname) {
      case '/api/apps/v2/token':
        return ok({ access_token: 'AT1', expires_in: 7200 });
      case '/api/webcastmate/info':
        return { status: 200, text: async () => JSON.stringify({ data: { info: { room_id: 7214015683695250235n.toString(), anchor_open_id: 'anchor', nick_name: '主播', avatar_url: '' } } }) };
      case '/api/live_data/task/start':
      case '/api/live_data/task/stop':
        return ok({ task_id: '1' });
      case '/api/live_data/task/get':
        return ok({ status: state.status });
      case '/api/live_data/task/fail_data/get': {
        const p = Number(body.page_num), s = Number(body.page_size);
        const list = body.msg_type === 'live_gift' ? state.fail.slice((p - 1) * s, p * s) : [];
        return ok({ page_num: p, total_count: body.msg_type === 'live_gift' ? state.fail.length : 0, data_list: list });
      }
    }
    return { status: 404, text: async () => 'nope' };
  };
  return { calls, state, fetchImpl };
}

test('会话：启动 4 类任务、带正确请求头', async () => {
  const m = mockPlatform();
  const client = new DouyinClient({ appid: 'app1', secret: 's', fetchImpl: m.fetchImpl });
  const s = new LiveSession({ client, onPush: () => {}, log: { info() {}, warn() {} }, monitorMs: 1e9, compensateMs: 1e9 });
  const sum = await s.start({ launchToken: 'LT' });
  assert.equal(sum.roomId, '7214015683695250235');
  const info = m.calls.find((c) => c.path === '/api/webcastmate/info');
  assert.equal(info.headers['x-token'], 'AT1');
  assert.equal(info.body.token, 'LT');
  const starts = m.calls.filter((c) => c.path === '/api/live_data/task/start');
  assert.deepEqual(starts.map((c) => c.body.msg_type).sort(), ['live_comment', 'live_fansclub', 'live_gift', 'live_like']);
  assert.ok(starts.every((c) => c.headers['access-token'] === 'AT1' && c.body.appid === 'app1'));
  assert.equal(m.calls.filter((c) => c.path === '/api/apps/v2/token').length, 1, 'token 复用');
  await s.stop();
});

test('会话：巡检重启未启动任务、全部不存在视为下播', async () => {
  const m = mockPlatform();
  const client = new DouyinClient({ appid: 'app1', secret: 's', fetchImpl: m.fetchImpl });
  const s = new LiveSession({ client, onPush: () => {}, log: { info() {}, warn() {} }, monitorMs: 1e9, compensateMs: 1e9 });
  await s.start({ roomId: '42' });
  m.state.status = 2;
  const before = m.calls.filter((c) => c.path === '/api/live_data/task/start').length;
  await s.monitor();
  assert.equal(m.calls.filter((c) => c.path === '/api/live_data/task/start').length - before, 4);
  m.state.status = 1;
  await s.monitor();
  assert.ok(s.ended);
  await s.stop();
});

test('会话：补拉失败礼物，游标不重复处理', async () => {
  const m = mockPlatform();
  const client = new DouyinClient({ appid: 'app1', secret: 's', fetchImpl: m.fetchImpl });
  const got = [];
  const s = new LiveSession({ client, onPush: (t, p) => got.push(p.msg_id), log: { info() {}, warn() {} }, monitorMs: 1e9, compensateMs: 1e9 });
  await s.start({ roomId: '42' });
  const item = (i) => ({ roomid: '42', msg_type: 'live_gift', payload: JSON.stringify({ msg_id: 'm' + i, sec_openid: 'o' }) });
  m.state.fail = Array.from({ length: 130 }, (_, i) => item(i));
  assert.equal(await s.compensate(), 130);
  m.state.fail.push(item(130), item(131));
  assert.equal(await s.compensate(), 2);
  assert.equal(new Set(got).size, 132);
  await s.stop();
});

test('开放平台：评论口令款式、礼物真实单价（分 → 抖币）', () => {
  const u = { sec_openid: 'o1', nickname: '甲' };
  const c = toEvents('live_comment', [{ ...u, msg_id: 'k1', content: '想要猫耳' }]).events[0];
  assert.deepEqual([c.giftId, c.style], ['commentStyle', 'ears']);
  const g = toEvents('live_gift', [{ ...u, msg_id: 'g9', sec_gift_id: 'x', gift_num: 2, gift_value: 1040 }]).events[0];
  assert.deepEqual([g.count, g.value], [2, 52]);
});
