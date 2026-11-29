// 甜美语音：播放预先生成好的语音片段（scripts/gen_voice.py，微软 Edge 神经语音「晓伊」），不再用系统机器朗读。
// 名字不念（屏幕上已经显示），只说通用台词。一次只说一句：重要的事件（大礼物 / 纪念款 / 挑战成功…）能打断次要的，
// 次要的在别的语音播放时直接跳过；小礼物道谢有最短间隔，免得礼物多时一直在说话。说话时背景音乐自动压低。

const PRIORITY = { gift_big: 5, milestone: 5, challenge_ok: 5, energy: 4, new_top: 4, challenge_start: 3, challenge_fail: 3, gift_mid: 3, fansclub: 3, combo: 2, guanzhu: 2, share: 2, gift_small: 1, welcome: 1, comment666: 1, style: 1, like: 1, warm: 0, hype: 0 };
// 互动人声的最短间隔：人多时不至于一直在说话（被跳过的照样有画面反馈）
// 暖场 75 秒一句（原来 20 秒一句，复盘里整场循环口号像机器人，也容易被判无人直播）；hype 3 分钟一句
const MIN_GAP_MS = { gift_small: 8000, combo: 6000, warm: 75000, gift_mid: 3000, welcome: 5000, like: 9000, comment666: 6000, style: 5000, fansclub: 3000, guanzhu: 4000, share: 4000, hype: 180000 };
const BASE = 'assets/voice/';

export class Voice {
  /** getCtx：共用的 AudioContext；onSpeak(seconds)：开口时回调（用来压低背景音乐） */
  constructor(getCtx, { onSpeak, volume = 1 } = {}) {
    this.getCtx = getCtx;
    this.onSpeak = onSpeak;
    this.volume = volume;
    this.enabled = true;
    this.buffers = {}; // key → [AudioBuffer]
    this.lastAt = {};
    this.current = null; // { src, prio, endAt }
    this.ready = this._load();
  }

  async _load() {
    try {
      const m = await fetch(BASE + 'manifest.json').then((r) => (r.ok ? r.json() : null));
      if (!m) return console.info('[voice] 没有语音片段（public/assets/voice），不播报');
      const ctx = this.getCtx();
      await Promise.all(
        Object.entries(m.clips).map(async ([key, files]) => {
          this.buffers[key] = (
            await Promise.all(files.map((f) => fetch(BASE + f).then((r) => r.arrayBuffer()).then((a) => ctx.decodeAudioData(a)).catch(() => null)))
          ).filter(Boolean);
        }),
      );
    } catch (e) {
      console.info('[voice] 语音片段加载失败', e?.message);
    }
  }

  /** 播一句 key 对应的台词（随机挑一条）。返回是否真的播了 */
  play(key) {
    if (!this.enabled) return false;
    const list = this.buffers[key];
    if (!list?.length) return false;
    const now = performance.now();
    const prio = PRIORITY[key] ?? 1;
    if (MIN_GAP_MS[key] && now - (this.lastAt[key] ?? -Infinity) < MIN_GAP_MS[key]) return false;
    if (this.current && now < this.current.endAt) {
      if (prio <= this.current.prio) return false; // 正在说更重要或同等的话，这句跳过
      try {
        this.current.src.stop(); // 更重要的事件打断当前这句
      } catch {
        /* 已经停了 */
      }
    }
    try {
      const ctx = this.getCtx();
      if (ctx.state !== 'running') return false; // 还没有用户手势
      const buf = list[Math.floor(Math.random() * list.length)];
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = buf;
      g.gain.value = this.volume;
      src.connect(g).connect(ctx.destination);
      src.start();
      this.current = { src, prio, endAt: now + buf.duration * 1000 };
      this.lastAt[key] = now;
      this.onSpeak?.(buf.duration + 0.4);
      return true;
    } catch {
      return false;
    }
  }
}
