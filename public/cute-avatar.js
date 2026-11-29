// 卡通默认头像：抖音网页拿不到普通观众的真头像（在线观众列表只列贡献前几名），
// 没头像的观众按昵称固定分配一只小动物（猫 / 熊 / 兔 / 熊猫 / 狐狸 / 小鸡 / 青蛙 / 小猪）+ 底色，同一个人每次都一样。
// 欢迎条和 3D 徽章共用，画面里不再出现「首字母圆圈」。

export function seedOf(str) {
  let h = 2166136261; // FNV-1a
  for (const ch of String(str)) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0;
  return h;
}

const BG = [['#ffd6e7', '#ff8fb8'], ['#d6f0ff', '#6cc4ff'], ['#e6ffd6', '#86dd6a'], ['#fff1c9', '#ffc94a'], ['#eadcff', '#a985ff'], ['#ffe0cc', '#ff9a5c'], ['#d2fff4', '#3fd6b5'], ['#ffe2f4', '#e77bd8']];
const ANIMALS = ['cat', 'bear', 'bunny', 'panda', 'fox', 'chick', 'frog', 'pig'];
const FUR = {
  cat: ['#ffb057', '#ffe2bd', '#f5f0e8', '#8a8a96'],
  bear: ['#b07a4f', '#8f5d3a', '#d9a675'],
  bunny: ['#ffffff', '#f3e9ff', '#e9d6c4'],
  panda: ['#ffffff'],
  fox: ['#ff8a3d', '#f56a2a'],
  chick: ['#ffd84a', '#ffe36e'],
  frog: ['#7ed957', '#5cc56b'],
  pig: ['#ffb3c6', '#ffc2d1'],
};

const circle = (c, x, y, r, fill) => { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = fill; c.fill(); };
const ellipse = (c, x, y, rx, ry, rot, fill) => { c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); c.fillStyle = fill; c.fill(); };

/** 在 S×S 的画布上画一只小动物头像（满幅方形，调用方自己裁圆） */
export function drawCuteAvatar(c, S, key) {
  const h = seedOf(key);
  const kind = ANIMALS[h % ANIMALS.length];
  const [bg0, bg1] = BG[(h >>> 3) % BG.length];
  const furs = FUR[kind];
  const fur = furs[(h >>> 6) % furs.length];
  const u = S / 100; // 按 100×100 的坐标画
  c.save();
  const g = c.createLinearGradient(0, 0, S, S);
  g.addColorStop(0, bg0);
  g.addColorStop(1, bg1);
  c.fillStyle = g;
  c.fillRect(0, 0, S, S);
  // 背景小星星 / 圆点
  c.globalAlpha = 0.35;
  for (let i = 0; i < 6; i++) circle(c, (((h >>> (i * 3)) % 90) + 5) * u, (((h >>> (i * 2 + 1)) % 30) + 4 + (i % 2) * 62) * u, (2 + (i % 3)) * u, '#fff');
  c.globalAlpha = 1;
  c.scale(u, u);
  c.lineWidth = 2.2;
  c.strokeStyle = 'rgba(60,40,50,.18)';
  const dark = '#3a2a2e';
  const face = { x: 50, y: 58, r: 30 };

  // 耳朵（画在脸后面）
  if (kind === 'cat' || kind === 'fox') {
    for (const s of [-1, 1]) {
      c.beginPath();
      c.moveTo(50 + s * 30, 50); c.lineTo(50 + s * 24, 18); c.lineTo(50 + s * 8, 34); c.closePath();
      c.fillStyle = fur; c.fill(); c.stroke();
      c.beginPath();
      c.moveTo(50 + s * 25, 44); c.lineTo(50 + s * 22, 25); c.lineTo(50 + s * 13, 35); c.closePath();
      c.fillStyle = kind === 'fox' ? '#3a2a2e' : '#ffb3c6'; c.fill();
    }
  } else if (kind === 'bear' || kind === 'panda' || kind === 'pig') {
    for (const s of [-1, 1]) {
      const ec = kind === 'panda' ? dark : fur;
      if (kind === 'pig') {
        c.beginPath(); c.moveTo(50 + s * 28, 40); c.lineTo(50 + s * 30, 22); c.lineTo(50 + s * 14, 32); c.closePath(); c.fillStyle = ec; c.fill(); c.stroke();
      } else {
        circle(c, 50 + s * 24, 33, 11, ec);
        if (kind === 'bear') circle(c, 50 + s * 24, 33, 6, '#f2c9a0');
      }
    }
  } else if (kind === 'bunny') {
    for (const s of [-1, 1]) {
      ellipse(c, 50 + s * 13, 20, 8, 20, s * 0.12, fur); c.stroke();
      ellipse(c, 50 + s * 13, 22, 4, 14, s * 0.12, '#ffc2d6');
    }
  } else if (kind === 'frog') {
    for (const s of [-1, 1]) { circle(c, 50 + s * 16, 34, 13, fur); c.stroke(); }
  }

  // 脸
  ellipse(c, face.x, face.y, face.r + 2, face.r, 0, fur);
  c.stroke();
  if (kind === 'fox') { // 白脸颊
    c.beginPath(); c.moveTo(22, 60); c.quadraticCurveTo(50, 102, 78, 60); c.quadraticCurveTo(50, 72, 22, 60); c.fillStyle = '#fff6ec'; c.fill();
  }
  if (kind === 'panda') for (const s of [-1, 1]) ellipse(c, 50 + s * 13, 55, 8, 10, s * -0.5, dark);
  if (kind === 'bear') ellipse(c, 50, 68, 11, 8, 0, '#f2d3b0');
  if (kind === 'chick') { // 头顶小呆毛
    c.beginPath(); c.moveTo(48, 29); c.quadraticCurveTo(44, 18, 52, 16); c.quadraticCurveTo(50, 22, 54, 28); c.fillStyle = fur; c.fill(); c.stroke();
  }

  // 眼睛
  const eyeY = kind === 'frog' ? 34 : 55;
  for (const s of [-1, 1]) {
    const ex = 50 + s * (kind === 'frog' ? 16 : 13);
    if (kind === 'frog') circle(c, ex, eyeY, 7, '#fff');
    if ((h >>> 9) % 4 === 0 && kind !== 'frog') { // 眯眼笑
      c.beginPath(); c.arc(ex, eyeY + 1, 4.5, Math.PI * 1.1, Math.PI * 1.9); c.lineWidth = 2.6; c.strokeStyle = kind === 'panda' ? '#fff' : dark; c.stroke();
      c.lineWidth = 2.2; c.strokeStyle = 'rgba(60,40,50,.18)';
    } else {
      circle(c, ex, eyeY, 4.6, kind === 'panda' ? '#fff' : dark);
      circle(c, ex, eyeY, kind === 'panda' ? 3 : 0.01, dark);
      circle(c, ex + 1.5, eyeY - 1.7, 1.6, '#fff');
    }
  }
  // 腮红
  for (const s of [-1, 1]) ellipse(c, 50 + s * 21, 66, 5.5, 3.4, 0, 'rgba(255,110,140,.45)');
  // 鼻子 / 嘴
  if (kind === 'chick') {
    c.beginPath(); c.moveTo(44, 63); c.lineTo(56, 63); c.lineTo(50, 71); c.closePath(); c.fillStyle = '#ff9a2e'; c.fill();
  } else if (kind === 'pig') {
    ellipse(c, 50, 67, 9, 6.5, 0, '#ff8fb0'); circle(c, 47, 67, 1.8, '#c2557a'); circle(c, 53, 67, 1.8, '#c2557a');
  } else {
    const ny = kind === 'frog' ? 60 : 64;
    ellipse(c, 50, ny, 3.2, 2.4, 0, kind === 'bunny' || kind === 'cat' ? '#ff7d9c' : dark);
    c.beginPath();
    c.moveTo(50, ny + 2); c.quadraticCurveTo(46, ny + 7, 42.5, ny + 4);
    c.moveTo(50, ny + 2); c.quadraticCurveTo(54, ny + 7, 57.5, ny + 4);
    c.lineWidth = 2; c.strokeStyle = dark; c.stroke();
  }
  if (kind === 'cat') { // 胡须
    c.lineWidth = 1.2; c.strokeStyle = 'rgba(60,40,50,.45)';
    for (const s of [-1, 1]) for (const dy of [-2, 2]) { c.beginPath(); c.moveTo(50 + s * 12, 65 + dy); c.lineTo(50 + s * 27, 63 + dy * 2); c.stroke(); }
  }
  c.restore();
}

const urlCache = new Map();
/** 欢迎条等 DOM 用：返回 PNG dataURL（按 key 缓存） */
export function cuteAvatarUrl(key, S = 128) {
  if (urlCache.has(key)) return urlCache.get(key);
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  drawCuteAvatar(cv.getContext('2d'), S, key);
  const url = cv.toDataURL('image/png');
  urlCache.set(key, url);
  if (urlCache.size > 300) urlCache.delete(urlCache.keys().next().value);
  return url;
}
