// 声波线：直播画面最底部平铺一条霓虹声波，跟着背景音乐的频谱起伏。
// 画在 HUD 的 2D 画布上（不进 3D 场景，不被徽章 / 榜单挡）：两端低音鼓点、中间高音，左右对称，
// 上下镜像的填充波形 + 顶边亮线，粉→紫→青渐变，带一点外发光。
const N = 96; // 横向采样点数

export class SoundWave {
  /** root：#hud（画布用 CSS .sound-wave 贴在最底部） */
  constructor(root) {
    this.cv = document.createElement('canvas');
    this.cv.className = 'sound-wave';
    root.appendChild(this.cv);
    this.ctx = this.cv.getContext('2d');
    this.level = new Float32Array(N);
    this.data = null;
    this.w = this.h = 0;
  }

  _fit() {
    const r = this.cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (w !== this.w || h !== this.h) {
      this.cv.width = this.w = w;
      this.cv.height = this.h = h;
      const g = this.ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, '#ff2a1f'); // 红金机甲风：两端红、中间金，正中一点冰蓝
      g.addColorStop(0.3, '#ffb52e');
      g.addColorStop(0.5, '#ffe9a8');
      g.addColorStop(0.7, '#ffb52e');
      g.addColorStop(1, '#ff2a1f');
      this.grad = g;
    }
  }

  /** analyser：配乐的 AnalyserNode（null 时声波慢慢落回一条细线） */
  update(dt, t, analyser) {
    if (analyser && (!this.data || this.data.length !== analyser.frequencyBinCount)) this.data = new Uint8Array(analyser.frequencyBinCount);
    if (analyser) analyser.getByteFrequencyData(this.data);
    const bins = this.data ? Math.floor(this.data.length * 0.6) : 0;
    const up = 1 - Math.exp(-dt * 30), down = 1 - Math.exp(-dt * 7); // 起得快、落得慢，跟拍子更明显
    for (let i = 0; i < N; i++) {
      const m = 1 - Math.abs(i / (N - 1) - 0.5) * 2; // 0 = 两端（低音）→ 1 = 中间（高音）
      let v = 0;
      if (analyser) {
        const f = Math.pow(m, 1.3) * (bins - 1), b0 = Math.floor(f), b1 = Math.min(bins - 1, b0 + 1);
        v = (this.data[b0] + (this.data[b1] - this.data[b0]) * (f - b0)) / 255;
        v = Math.min(1, Math.pow(v, 1.05) * (1 + m * 3.2)); // 高频能量本来就小，抬起来，整条都在跳
      }
      this.level[i] += (v - this.level[i]) * (v > this.level[i] ? up : down);
    }

    this._fit();
    const { ctx: c, w, h } = this;
    if (!w || !h) return;
    c.clearRect(0, 0, w, h);
    const mid = h * 0.62, amp = h * 0.56;
    const ys = [];
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1);
      const ripple = 0.82 + 0.18 * Math.sin(u * 40 - t * 7);
      ys.push(this.level[i] * amp * ripple + h * 0.012);
    }
    const x = (i) => (i / (N - 1)) * w;
    const path = (dir) => {
      c.beginPath();
      c.moveTo(0, mid);
      for (let i = 0; i < N - 1; i++) { // 二次曲线连点，平滑
        const xc = (x(i) + x(i + 1)) / 2, yc = mid - dir * (ys[i] + ys[i + 1]) / 2;
        c.quadraticCurveTo(x(i), mid - dir * ys[i], xc, yc);
      }
      c.lineTo(w, mid);
    };
    // 填充（上下镜像，下半淡）
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = this.grad;
    c.globalAlpha = 0.5;
    path(1); c.closePath(); c.fill();
    c.globalAlpha = 0.18;
    path(-0.45); c.closePath(); c.fill();
    // 顶边亮线 + 外发光
    c.globalAlpha = 1;
    c.strokeStyle = this.grad;
    c.lineWidth = Math.max(2.5, h * 0.045);
    c.shadowColor = '#ff4a1f';
    c.shadowBlur = h * 0.18;
    path(1); c.stroke();
    c.shadowBlur = 0;
    c.lineWidth = Math.max(1, h * 0.015);
    c.globalAlpha = 0.6;
    path(-0.45); c.stroke();
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
  }
}
