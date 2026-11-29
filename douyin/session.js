// 一场直播的生命周期：拿直播间 → 启动 4 类推送任务 → 定时巡检任务状态 → 定时补拉推送失败的礼物 / 粉丝团数据 → 停止
import { MSG_TYPES } from './adapter.js';

const COMPENSATE_TYPES = ['live_gift', 'live_fansclub']; // 官方只支持这两类补拉

export class LiveSession {
  constructor({ client, onPush, log = console, monitorMs = 60_000, compensateMs = 30_000 }) {
    Object.assign(this, { client, onPush, log, monitorMs, compensateMs });
    this.reset();
  }

  reset() {
    this.roomId = null;
    this.anchor = null;
    this.startedAt = null;
    this.ended = false;
    this.tasks = Object.fromEntries(MSG_TYPES.map((t) => [t, { state: 'idle', error: null }]));
    this.consumed = Object.fromEntries(COMPENSATE_TYPES.map((t) => [t, 0])); // 补拉游标：已处理条数
    clearInterval(this._mon);
    clearInterval(this._comp);
  }

  /** launchToken：直播伴侣启动玩法时传入的 token；调试时也可以直接给 roomId */
  async start({ launchToken, roomId }) {
    if (this.roomId) await this.stop();
    this.reset();
    if (launchToken) {
      const info = await this.client.roomInfo(launchToken);
      this.roomId = info.roomId;
      this.anchor = { openId: info.anchorOpenId, name: info.nickName, avatar: info.avatarUrl };
    } else if (roomId) {
      this.roomId = String(roomId);
    } else {
      throw new Error('需要 launchToken 或 roomId');
    }
    this.startedAt = Date.now();
    await Promise.all(MSG_TYPES.map((t) => this._startOne(t)));
    this._mon = setInterval(() => this.monitor().catch((e) => this.log.warn('[douyin] 巡检失败', e.message)), this.monitorMs);
    this._comp = setInterval(() => this.compensate().catch((e) => this.log.warn('[douyin] 补拉失败', e.message)), this.compensateMs);
    this.log.info(`[douyin] 直播间 ${this.roomId} 已启动推送任务`, this.summary().tasks);
    return this.summary();
  }

  async _startOne(type) {
    try {
      await this.client.startTask(this.roomId, type);
      this.tasks[type] = { state: 'running', error: null };
    } catch (e) {
      // 5003019：主播未开播 / 玩法没开通该能力 / 推送 QPS 超限
      this.tasks[type] = { state: 'error', error: e.message };
      this.log.warn(`[douyin] 启动 ${type} 失败：${e.message}`);
    }
  }

  async monitor() {
    if (!this.roomId || this.ended) return;
    for (const type of MSG_TYPES) {
      const status = await this.client.taskStatus(this.roomId, type);
      if (status === 3) this.tasks[type] = { state: 'running', error: null };
      else if (status === 2) await this._startOne(type); // 未启动 → 重新拉起
      else if (status === 1) {
        // 任务不存在：下播或卸载了玩法
        this.tasks[type] = { state: 'ended', error: null };
      }
    }
    if (MSG_TYPES.every((t) => this.tasks[t].state === 'ended')) {
      this.ended = true;
      clearInterval(this._mon);
      this.log.info(`[douyin] 直播间 ${this.roomId} 已下播`);
    }
  }

  /** 补拉推送失败的数据。平台没有 ack，按已处理条数自己记游标；和推送重叠的部分由 msg_id 去重。 */
  async compensate() {
    if (!this.roomId) return 0;
    let total = 0;
    for (const type of COMPENSATE_TYPES) {
      for (let guard = 0; guard < 20; guard++) {
        const size = 100;
        const page = Math.floor(this.consumed[type] / size) + 1;
        const skip = this.consumed[type] % size;
        const data = await this.client.failData(this.roomId, type, page, size);
        const list = (data?.data_list || []).slice(skip);
        if (!list.length) break;
        for (const item of list) {
          try {
            const payload = typeof item.payload === 'string' ? JSON.parse(item.payload) : item.payload;
            this.onPush(item.msg_type || type, payload, 'compensate');
          } catch (e) {
            this.log.warn('[douyin] 补拉数据解析失败', e.message);
          }
        }
        this.consumed[type] += list.length;
        total += list.length;
        if (this.consumed[type] >= Number(data.total_count || 0)) break;
      }
    }
    return total;
  }

  async stop() {
    clearInterval(this._mon);
    clearInterval(this._comp);
    if (!this.roomId) return;
    await Promise.allSettled(MSG_TYPES.map((t) => this.client.stopTask(this.roomId, t)));
    this.log.info(`[douyin] 直播间 ${this.roomId} 已停止推送任务`);
    for (const t of MSG_TYPES) this.tasks[t] = { state: 'stopped', error: null };
  }

  summary() {
    return { roomId: this.roomId, anchor: this.anchor, startedAt: this.startedAt, ended: this.ended, tasks: this.tasks };
  }
}
