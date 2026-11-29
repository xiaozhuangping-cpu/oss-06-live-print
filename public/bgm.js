// 背景音乐：WebAudio 实时合成（原创，无版权素材，免下载）。默认酒吧 / 夜店 House（club，夜晚 deep），?song=day|night 可切回甜美音乐盒
// 以下是甜美音乐盒两首的说明：
// 甜美风：音乐盒 / 钟琴音色。白天 C 大调 I–V–vi–IV，约 112 BPM，音乐盒主旋律 + 钟琴点缀 + 拨弦反拍 + 圆润低音 + 软软的「啵」和沙锤；
// 夜晚 88 BPM，无鼓，音乐盒摇篮曲 + 分解和弦。
// 浏览器要求用户手势后才能出声：页面加载时先尝试播放（OBS / 直播伴侣浏览器源一般允许），
// 不行就等第一次点击 / 按键再开始。URL 带 ?bgm=0 关闭。

// 两首：白天轻快、夜晚舒缓。和弦每小节一个，旋律每小节 16 格（16 分音符），null 为休止（MIDI 音高）
const _ = null;
const SONGS = {
  day: {
    bpm: 112, lead: 'triangle', hats: true,
    // C G Am F C G F G
    chords: [[48, 52, 55], [43, 47, 50], [45, 48, 52], [41, 45, 48], [48, 52, 55], [43, 47, 50], [41, 45, 48], [43, 47, 50]],
    melody: [
      [72, _, 76, _, 79, _, 76, _, 77, _, 76, _, 74, _, _, _],
      [71, _, 74, _, 79, _, 74, _, 76, _, 74, _, 71, _, _, _],
      [72, _, 76, _, 81, _, 79, _, 76, _, 79, _, 81, _, 84, _],
      [77, _, 76, _, 74, _, 72, _, 74, _, _, _, 69, _, _, _],
      [72, _, 76, _, 79, _, 84, _, 83, _, 79, _, 76, _, 79, _],
      [74, _, 79, _, 83, _, 81, _, 79, _, 77, _, 74, _, _, _],
      [77, _, 81, _, 84, _, 81, _, 79, _, 77, _, 76, _, 74, _],
      [74, _, 76, _, 77, _, 79, _, 83, _, _, _, 79, _, _, _],
    ],
  },
  night: {
    bpm: 88, lead: 'sine', hats: false,
    // F G Em Am Dm G C C
    chords: [[41, 45, 48], [43, 47, 50], [40, 43, 47], [45, 48, 52], [38, 41, 45], [43, 47, 50], [48, 52, 55], [48, 52, 55]],
    melody: [
      [_, _, 72, _, _, _, 69, _, 72, _, 74, _, _, _, _, _],
      [_, _, 74, _, _, _, 71, _, 74, _, 76, _, _, _, _, _],
      [_, _, 76, _, 79, _, _, _, 76, _, 74, _, 71, _, _, _],
      [72, _, _, _, 76, _, _, _, 72, _, 69, _, _, _, _, _],
      [_, _, 74, _, 77, _, _, _, 81, _, 79, _, 77, _, _, _],
      [_, _, 74, _, 79, _, _, _, 77, _, 76, _, 74, _, _, _],
      [76, _, _, _, 72, _, _, _, 79, _, _, _, 76, _, _, _],
      [72, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _],
    ],
  },
  // 酒吧 / 夜店风（默认）：House 四踩，124 BPM，A 小调 Am–F–C–G。底鼓每拍一下，其余声部跟着底鼓「呼吸」（侧链压缩），
  // 反拍贝斯 + 开镲，切分和弦 stab，16 小节一轮：8 小节律动 → 4 小节加琶音主旋律 → 4 小节军鼓滚奏 + 上扫推高 → 落拍（Drop）
  club: { bpm: 128, club: true, bright: 1, chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]] },
  // 夜晚：同样是四踩 House，122 BPM，和弦换一组、音色稍暗一点（晚上是直播黄金时段，要燃）
  deep: { bpm: 126, club: true, bright: 0.82, chords: [[57, 60, 64], [50, 53, 57], [53, 57, 60], [52, 55, 59]] },
};
const BARS = 8;

const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function createBgm(getCtx, { volume = 0.2, song = 'club' } = {}) {
  let analyser = null;
  let ctx = null, master = null, bus = null, space = null, pump = null, timer = null, nextT = 0, step = 0, noise = null, startT = 0;
  let enabled = true, duckUntil = 0;
  const S = SONGS[song] || SONGS.club;
  const STEP = 60 / S.bpm / 4; // 16 分音符
  const level = () => (performance.now() < duckUntil ? volume * 0.45 : volume); // 压低到 45%：语音 / 礼物时配乐不断档

  function ensure() {
    ctx ||= getCtx();
    if (!master) {
      // 所有声部 → master（淡入淡出 / 压低）→ 干声 + 立体声回声空间 → 压缩 → 补一点增益 → 输出
      master = ctx.createGain();
      master.gain.value = 0;
      bus = ctx.createGain();
      bus.gain.value = 1.6; // 压缩后补增益：整体更响、更饱满（直播伴侣采集后配乐常常显得太小）
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -20;
      comp.ratio.value = 3.5;
      comp.attack.value = 0.01;
      comp.release.value = 0.25;
      master.connect(comp);
      // 空间感：左右错开的两路回声（乒乓），只送高频清亮的部分，不糊低音
      space = ctx.createGain();
      space.gain.value = 0.28;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 500;
      const merger = ctx.createChannelMerger(2);
      [[0.19, 0], [0.29, 1]].forEach(([time, ch]) => {
        const d = ctx.createDelay(1), fb = ctx.createGain(), lp = ctx.createBiquadFilter();
        d.delayTime.value = time;
        fb.gain.value = 0.32;
        lp.type = 'lowpass';
        lp.frequency.value = 3800;
        hp.connect(d).connect(lp).connect(fb).connect(d);
        lp.connect(merger, 0, ch);
      });
      master.connect(space).connect(hp);
      pump = ctx.createGain(); // 侧链：底鼓一响，和弦 / 贝斯 / 镲先让开再涌回来，夜店那种「呼吸感」
      pump.connect(master);
      merger.connect(comp);
      comp.connect(bus).connect(ctx.destination);
      analyser = ctx.createAnalyser(); // 给画面上的声波线用（只读，不改声音）
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.75;
      bus.connect(analyser);
      const len = ctx.sampleRate * 1.2;
      noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
  }

  function tone(t, freq, dur, { type = 'triangle', gain = 0.2, attack = 0.005, cutoff = 4000 } = {}) {
    const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    o.type = type;
    o.frequency.value = freq;
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** 音乐盒 / 钟琴：基音 + 2、3、4 倍泛音，起音极快、按泛音高低先后衰减，听起来亮晶晶、甜 */
  function bell(t, freq, dur, gain) {
    const g = ctx.createGain();
    g.connect(master);
    [[1, 1, 1], [2, 0.32, 0.6], [3, 0.12, 0.4], [4.2, 0.05, 0.25]].forEach(([mul, amp, len]) => {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = freq * mul;
      og.gain.setValueAtTime(0.0001, t);
      og.gain.exponentialRampToValueAtTime(gain * amp, t + 0.004);
      og.gain.exponentialRampToValueAtTime(0.0001, t + dur * len);
      o.connect(og).connect(g);
      o.start(t);
      o.stop(t + dur * len + 0.05);
    });
  }

  function hat(t, gain) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise;
    f.type = 'highpass';
    f.frequency.value = 7000;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    s.connect(f).connect(g).connect(master);
    s.start(t);
    s.stop(t + 0.06);
  }

  /** 软软的「啵」：比普通底鼓高、短、轻 */
  function kick(t) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(190, t);
    o.frequency.exponentialRampToValueAtTime(85, t + 0.09);
    g.gain.setValueAtTime(0.2, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + 0.2);
  }

  /** 轻拍手：带通噪声，短促 */
  function clap(t) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise;
    f.type = 'bandpass';
    f.frequency.value = 1800;
    f.Q.value = 0.9;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.07, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    s.connect(f).connect(g).connect(master);
    s.start(t);
    s.stop(t + 0.14);
  }

  // ---------- 夜店风声部 ----------
  const BEAT = 60 / S.bpm;
  function duckPump(t) {
    pump.gain.setValueAtTime(0.08, t); // 压得更深、回得更快：一拍一「吸」，节奏感更强
    pump.gain.linearRampToValueAtTime(1, t + BEAT * 0.45);
  }
  /** 底鼓：正弦从 150Hz 快速掉到 48Hz + 一点噪声「哒」头，有冲击感 */
  function clubKick(t) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(180, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.09);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(1, t + 0.003);
    g.gain.setValueAtTime(1, t + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
    // 第二层：三角波中频「咚」，小音箱 / 手机外放也有冲击
    const o2 = ctx.createOscillator(), g2 = ctx.createGain();
    o2.type = 'triangle';
    o2.frequency.setValueAtTime(260, t);
    o2.frequency.exponentialRampToValueAtTime(90, t + 0.05);
    g2.gain.setValueAtTime(0.35, t);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    o2.connect(g2).connect(master);
    o2.start(t);
    o2.stop(t + 0.1);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + 0.42);
    noiseHit(t, { type: 'highpass', freq: 2500, gain: 0.16, dur: 0.02, dest: master });
    duckPump(t);
  }
  function noiseHit(t, { type = 'highpass', freq = 7000, q = 0.7, gain = 0.05, dur = 0.05, dest = pump, attack = 0.002 } = {}) {
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noise;
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(dest);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }
  /** 锯齿合成器：多个微失谐锯齿叠在一起（supersaw），低通 + 包络 */
  function saw(t, freq, dur, { gain = 0.03, cutoff = 2000, cutEnd = null, voices = 3, detune = 12, attack = 0.005, dest = pump, type = 'sawtooth' } = {}) {
    const f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'lowpass';
    f.Q.value = 2;
    f.frequency.setValueAtTime(cutoff, t);
    if (cutEnd) f.frequency.exponentialRampToValueAtTime(cutEnd, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.setValueAtTime(gain, t + Math.max(attack, dur * 0.6));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    f.connect(g).connect(dest);
    for (let v = 0; v < voices; v++) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      o.detune.value = voices > 1 ? (v / (voices - 1) - 0.5) * 2 * detune : 0;
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }
  function scheduleClub(t, s) {
    const bar16 = Math.floor(s / 16) % 16, i = s % 16, bar = bar16 % 4;
    const chord = S.chords[bar];
    const B = S.bright;
    const build = bar16 >= 12; // 最后 4 小节推高
    const dropIn = bar16 === 0 && i === 0 && s > 0;
    const breakdown = bar16 === 15 && i >= 8; // 落拍前半小节：鼓停，留白
    // 鼓
    if (i % 4 === 0 && !breakdown) clubKick(t);
    if (!breakdown && (i === 4 || i === 12)) { // 拍手：两层噪声，略错开
      noiseHit(t, { type: 'bandpass', freq: 1500, q: 1.2, gain: 0.26, dur: 0.18, dest: master });
      noiseHit(t + 0.011, { type: 'bandpass', freq: 2400, q: 1, gain: 0.14, dur: 0.14, dest: master });
      noiseHit(t + 0.022, { type: 'bandpass', freq: 1100, q: 1, gain: 0.1, dur: 0.2, dest: master });
      tone(t, 190, 0.09, { type: 'triangle', gain: 0.14, cutoff: 1200 }); // 军鼓鼓皮，拍手更「实」
    }
    if (!breakdown && i % 4 === 2) noiseHit(t, { freq: 7500, gain: 0.12 * (0.7 + B * 0.3), dur: 0.22, dest: master }); // 反拍开镲（经典 House 的「次—」），不进侧链，拍拍都清楚
    if (!breakdown && i % 4 !== 2) noiseHit(t, { freq: 9500, gain: i % 2 ? 0.045 : 0.03, dur: 0.035, dest: master }); // 十六分闭镲，轻重交替推着走
    if (!breakdown && (i === 7 || i === 10 || i === 15)) noiseHit(t, { type: 'bandpass', freq: 5200, q: 2.5, gain: 0.07, dur: 0.05, dest: master }); // 切分沙锤 / 边击，增加律动
    if (!breakdown && i === 14 && bar16 % 4 === 3) [0, 1].forEach((k) => { // 每 4 小节末尾一个小鼓花：两下通通鼓
      const tt = t + k * BEAT / 4, o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(k ? 140 : 190, tt);
      o.frequency.exponentialRampToValueAtTime(k ? 80 : 110, tt + 0.15);
      g.gain.setValueAtTime(0.28, tt);
      g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.2);
      o.connect(g).connect(master);
      o.start(tt);
      o.stop(tt + 0.22);
    });
    if (dropIn) noiseHit(t, { freq: 4000, gain: 0.14, dur: 1.8, dest: master }); // 落拍镲片
    // 推高段：军鼓滚奏越来越密 + 白噪声上扫
    if (build) {
      const every = bar16 < 14 ? 4 : bar16 === 14 ? 2 : 1;
      if (i % every === 0) noiseHit(t, { type: 'bandpass', freq: 1800 + (bar16 - 12) * 300, q: 0.8, gain: 0.04 + ((bar16 - 12) * 16 + i) / 64 * 0.08, dur: 0.09, dest: master });
      if (bar16 === 12 && i === 0) {
        const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        src.buffer = noise;
        src.loop = true;
        f.type = 'bandpass';
        f.Q.value = 1.4;
        f.frequency.setValueAtTime(400, t);
        f.frequency.exponentialRampToValueAtTime(9000, t + BEAT * 16);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.06, t + BEAT * 15.5);
        g.gain.exponentialRampToValueAtTime(0.0001, t + BEAT * 16);
        src.connect(f).connect(g).connect(master);
        src.start(t);
        src.stop(t + BEAT * 16 + 0.05);
      }
    }
    // 贝斯：反拍根音 + 十六分「滚」音，低通随段落打开
    const root = chord[0] - 24;
    if (!breakdown && i % 4 === 2) saw(t, hz(root), BEAT * 0.4, { gain: 0.14, cutoff: 260 + 700 * B, cutEnd: 180, voices: 2, detune: 6 });
    if (!breakdown && (i === 3 || i === 11)) saw(t, hz(root + 12), BEAT * 0.2, { gain: 0.06, cutoff: 500 + 600 * B, cutEnd: 200, voices: 1 });
    if (!breakdown && i % 4 === 2) tone(t, hz(root), BEAT * 0.38, { type: 'sine', gain: 0.2 }); // 正弦超低音托底
    // 和弦 stab：切分节奏（第 1 拍后半、第 2 拍后半、第 3 拍后十六分），滤波按小节慢慢开合
    const sweep = build ? 0.4 + ((bar16 - 12) * 16 + i) / 64 * 1.6 : 0.75 + 0.35 * Math.sin((s / 64) * Math.PI);
    if ([2, 6, 11, 14].includes(i) && !breakdown) chord.forEach((m) => saw(t, hz(m + 12), BEAT * 0.3, { gain: 0.03, cutoff: (900 + 2600 * sweep) * B, cutEnd: 600, voices: 3, detune: 14 }));
    // 铺底：每小节一个长和弦（被侧链压得一呼一吸）
    if (i === 0) chord.forEach((m) => saw(t, hz(m), BEAT * 4, { gain: 0.016, cutoff: 900 * B + 300, attack: 0.25, voices: 2, detune: 18 }));
    // 主旋律琶音（第 9–16 小节）：方波拨弦，走回声空间
    if (bar16 >= 8 && !breakdown) {
      const arp = [0, 1, 2, 1, 2, 0, 2, 1][(i >> 1) % 8];
      if (i % 2 === 0) saw(t, hz(chord[arp] + 24), BEAT * 0.24, { gain: 0.035 * (0.7 + B * 0.3), cutoff: 4200 * B + 800, cutEnd: 1200, voices: 1, type: 'square' });
    }
    if (dropIn || (bar16 === 8 && i === 0)) bell(t, hz(chord[2] + 24), 1.6, 0.06); // 段落开头一声亮晶晶
  }

  function schedule(t, s) {
    if (S.club) return scheduleClub(t, s);
    const bar = Math.floor(s / 16) % BARS, i = s % 16;
    const chord = S.chords[bar];
    const note = S.melody[bar][i];
    if (note) bell(t, hz(note), S.hats ? 1.1 : 2.2, S.hats ? 0.15 : 0.17); // 音乐盒主旋律
    if (note && i % 4 === 0) bell(t, hz(note + 12), 0.7, 0.045); // 高八度钟琴点缀
    if (i === 0) chord.forEach((m) => tone(t, hz(m + 12), STEP * 15, { type: 'sine', gain: 0.035, attack: 0.12 })); // 柔和和弦垫
    if (S.hats && i % 4 === 2) chord.forEach((m) => tone(t, hz(m + 12), STEP * 0.8, { type: 'triangle', gain: 0.022, cutoff: 2400 })); // 反拍拨弦
    if (!S.hats && i % 4 === 0) bell(t, hz(chord[(i / 4) % 3] + 24), 1.6, 0.05); // 夜晚：音乐盒分解和弦
    if (i === 0 || i === 8) tone(t, hz(chord[0] - 12), STEP * 3, { type: 'sine', gain: 0.2 }); // 圆润低音
    if (i === 0 || i === 8) tone(t, hz(chord[0]), STEP * 3, { type: 'triangle', gain: 0.05, cutoff: 900 }); // 低音高八度泛音：小音箱 / 手机外放也听得见低音
    if (i === 6 || i === 14) tone(t, hz(chord[2] - 12), STEP * 1.5, { type: 'sine', gain: 0.1 });
    if (S.hats && i % 8 === 0) kick(t);
    if (S.hats && (i === 4 || i === 12)) clap(t); // 二、四拍轻拍手：节奏更明显、更有精神
    if (S.hats && i % 2 === 0) hat(t, i % 4 === 2 ? 0.03 : 0.014); // 轻沙锤
  }

  function tick() {
    while (nextT < ctx.currentTime + 0.25) {
      schedule(nextT, step++);
      nextT += STEP;
    }
  }

  function start() {
    if (!enabled || timer) return;
    try {
      ensure();
      if (ctx.state === 'suspended') ctx.resume();
      if (ctx.state !== 'running') return; // 还没有用户手势，等下一次
      nextT = startT = ctx.currentTime + 0.1;
      step = 0;
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(level(), ctx.currentTime, 0.8); // 淡入
      timer = setInterval(tick, 60);
      tick();
    } catch {
      /* 无音频设备等，忽略 */
    }
  }

  function stop() {
    if (!timer) return;
    clearInterval(timer);
    timer = null;
    master.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
  }

  const applyLevel = (tc = 0.25) => timer && master.gain.setTargetAtTime(level(), ctx.currentTime, tc);

  return {
    start,
    stop,
    song,
    get volume() { return volume; },
    /** 音量 0~1（推荐 0.1~0.35） */
    setVolume(v) {
      volume = v;
      applyLevel(0.1);
    },
    /** 礼物特效 / 语音播报期间把配乐压低，结束后自动恢复 */
    duck(seconds) {
      duckUntil = Math.max(duckUntil, performance.now() + seconds * 1000);
      applyLevel(0.15);
      clearTimeout(this._duckT);
      this._duckT = setTimeout(() => applyLevel(0.8), duckUntil - performance.now() + 20);
    },
    get playing() { return !!timer; },
    /** 配乐的频谱分析节点（声波线用）；还没开始播放时为 null */
    get analyser() { return analyser; },
    /** 灯光跟拍子：返回当前拍内的位置 0~1（0 = 底鼓刚响），以及第几拍；没在放返回 null */
    beat() {
      if (!timer || !ctx) return null;
      const b = (ctx.currentTime - (ctx.outputLatency || 0) - startT) / (60 / S.bpm);
      return b < 0 ? null : { phase: b - Math.floor(b), n: Math.floor(b), bpm: S.bpm };
    },
    setEnabled(on) {
      enabled = on;
      on ? start() : stop();
    },
    /** 页面加载即尝试；被浏览器拦下就在第一次点击 / 按键时开始 */
    autoStart() {
      start();
      const kick = () => {
        start();
        if (timer || !enabled) {
          removeEventListener('pointerdown', kick);
          removeEventListener('keydown', kick);
        }
      };
      addEventListener('pointerdown', kick);
      addEventListener('keydown', kick);
      // AudioContext 可能稍后才变成 running（OBS 等环境），轮询几次
      let n = 0;
      const poll = setInterval(() => {
        start();
        if (timer || ++n > 20) clearInterval(poll);
      }, 500);
    },
  };
}
