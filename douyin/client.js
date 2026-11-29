// 抖音开放平台 · 直播玩法 服务端 OpenAPI
//   access_token     POST https://developer.toutiao.com/api/apps/v2/token
//   直播间信息        POST https://webcast.bytedance.com/api/webcastmate/info   (header x-token)
//   启动 / 停止任务    POST https://webcast.bytedance.com/api/live_data/task/start|stop (header access-token)
//   查询任务状态      GET  https://webcast.bytedance.com/api/live_data/task/get
//   推送失败数据      GET  https://webcast.bytedance.com/api/live_data/task/fail_data/get
// base URL 可配置，便于本地 mock 测试。

export class DouyinApiError extends Error {
  constructor(api, code, msg, body) {
    super(`${api} 失败：${code} ${msg || ''}`.trim());
    this.code = code;
    this.body = body;
  }
}

export class DouyinClient {
  constructor({ appid, secret, tokenBase = 'https://developer.toutiao.com', webcastBase = 'https://webcast.bytedance.com', fetchImpl = fetch, now = () => Date.now() }) {
    if (!appid || !secret) throw new Error('缺少 DOUYIN_APPID / DOUYIN_SECRET');
    Object.assign(this, { appid, secret, tokenBase, webcastBase, fetch: fetchImpl, now });
    this._token = null;
    this._tokenExp = 0;
    this._tokenPending = null;
  }

  /** access_token 有效期 2 小时；重新获取后旧 token 还能用 5 分钟。这里提前 30 分钟刷新。 */
  async accessToken() {
    if (this._token && this.now() < this._tokenExp - 30 * 60_000) return this._token;
    this._tokenPending ||= (async () => {
      try {
        const body = await this._json(`${this.tokenBase}/api/apps/v2/token`, {
          method: 'POST',
          body: { appid: this.appid, secret: this.secret, grant_type: 'client_credential' },
        });
        if (body.err_no !== 0) throw new DouyinApiError('获取 access_token', body.err_no, body.err_tips, body);
        this._token = body.data.access_token;
        this._tokenExp = this.now() + (Number(body.data.expires_in) || 7200) * 1000;
        return this._token;
      } finally {
        this._tokenPending = null;
      }
    })();
    return this._tokenPending;
  }

  /** 直播伴侣启动玩法时传来的 token（30 分钟有效）→ 直播间信息 */
  async roomInfo(launchToken) {
    const body = await this._json(`${this.webcastBase}/api/webcastmate/info`, {
      method: 'POST',
      headers: { 'x-token': await this.accessToken() },
      body: { token: launchToken },
    });
    if (body.err_no && body.err_no !== 0) throw new DouyinApiError('获取直播间信息', body.err_no, body.err_msg || body.err_tips, body);
    const info = body.data?.info;
    if (!info?.room_id) throw new DouyinApiError('获取直播间信息', body.errcode ?? 'no_room', '返回里没有 room_id', body);
    return { roomId: String(info.room_id), anchorOpenId: info.anchor_open_id, nickName: info.nick_name, avatarUrl: info.avatar_url };
  }

  startTask(roomid, msgType) {
    return this._webcast('启动任务', 'POST', '/api/live_data/task/start', { roomid, appid: this.appid, msg_type: msgType });
  }
  stopTask(roomid, msgType) {
    return this._webcast('停止任务', 'POST', '/api/live_data/task/stop', { roomid, appid: this.appid, msg_type: msgType });
  }
  /** @returns 1 任务不存在（已下播/卸载）2 未启动 3 运行中 */
  async taskStatus(roomid, msgType) {
    const data = await this._webcast('查询任务状态', 'GET', '/api/live_data/task/get', { roomid, appid: this.appid, msg_type: msgType });
    return Number(data?.status);
  }
  /** 只支持 live_gift / live_fansclub；page_size 最大 100 */
  failData(roomid, msgType, pageNum, pageSize = 100) {
    return this._webcast('查询推送失败数据', 'GET', '/api/live_data/task/fail_data/get', { roomid, appid: this.appid, msg_type: msgType, page_num: pageNum, page_size: pageSize });
  }

  async _webcast(api, method, path, params) {
    const headers = { 'access-token': await this.accessToken() };
    let url = this.webcastBase + path;
    let body;
    if (method === 'GET') url += '?' + new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
    else body = params;
    const res = await this._json(url, { method, headers, body });
    if (res.err_no !== 0) throw new DouyinApiError(api, res.err_no, res.err_msg || res.err_tips, res);
    return res.data;
  }

  async _json(url, { method, headers = {}, body }) {
    const r = await this.fetch(url, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(8000),
    });
    const text = await r.text();
    try {
      return JSON.parse(text);
    } catch {
      throw new DouyinApiError(url, r.status, `非 JSON 响应：${text.slice(0, 120)}`);
    }
  }
}
