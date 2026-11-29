// 徽章：头像圆牌 + 边框 + 皇冠 + 带昵称的底座。用一个裁切平面做"逐层打印长出来"。
import * as THREE from 'three';
import { drawCuteAvatar } from './cute-avatar.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { jobLabel } from './queue.js';
import { COMMENT_STYLES, comboLooks } from './gifts.js';

const BADGE_SCALE = 1.4; // 画面里要同时放下 4 个位置（打印位 + 传送带 3 张）

function hashHue(str) {
  let h = 2166136261; // FNV-1a，相近的 id 也能散开颜色
  for (const ch of str) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0;
  return h % 360;
}

/** 从头像像素里取主色调：按色相分桶，饱和度高、亮度适中的像素权重大 */
function extractColors(ctx, S) {
  let data;
  try {
    data = ctx.getImageData(0, 0, S, S).data;
  } catch {
    return null; // 跨域头像没开 CORS，读不了像素
  }
  const BINS = 24, bins = new Array(BINS).fill(0).map(() => ({ w: 0, h: 0, s: 0 }));
  let total = 0, n = 0;
  const c = new THREE.Color(), hsl = {};
  for (let y = 4; y < S; y += 8) {
    for (let x = 4; x < S; x += 8) {
      const dx = x - S / 2, dy = y - S / 2;
      if (dx * dx + dy * dy > (S / 2) * (S / 2)) continue; // 只看圆牌里露出来的部分
      const i = (y * S + x) * 4;
      c.setRGB(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255);
      c.getHSL(hsl);
      n++;
      if (hsl.l < 0.08 || hsl.l > 0.95) continue;
      const w = hsl.s * (1 - Math.abs(2 * hsl.l - 1));
      const b = bins[Math.floor(hsl.h * BINS) % BINS];
      b.w += w;
      b.h += hsl.h * w;
      b.s += hsl.s * w;
      total += w;
    }
  }
  if (!n || total / n < 0.08) return { base: '#f6f4ef', frame: '#1d1d1f' }; // 黑白头像：白底黑边
  const top = bins.reduce((a, b) => (b.w > a.w ? b : a));
  const h = top.h / top.w, sat = top.s / top.w;
  return {
    base: '#' + new THREE.Color().setHSL(h, 0.45 + sat * 0.35, 0.8).getHexString(), // 底座：同色系浅色
    frame: '#' + new THREE.Color().setHSL(h, Math.min(0.85, 0.45 + sat * 0.4), 0.4).getHexString(), // 边框：同色系深色
  };
}

export function avatarTexture(user, onColors) {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d', { willReadFrequently: true }) /* CPU 画布：上传显存不用从 GPU 回读，打印新徽章那一帧不卡 */;
  drawCuteAvatar(ctx, S, user.id || user.name); // 没真头像：按昵称固定的卡通小动物（真头像加载好后盖上去）

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (!user.avatar) onColors?.(extractColors(ctx, S));
  if (user.avatar) {
    // 真实头像：平台推送的 avatar_url。加载失败就保留占位。
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const s = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, S, S);
      tex.needsUpdate = true;
      onColors?.(extractColors(ctx, S));
    };
    img.onerror = () => onColors?.(extractColors(ctx, S)); // 加载失败保留卡通头像，按它配色
    img.src = user.avatar;
  }
  return tex;
}

function plateTexture(name, label, base) {
  // 铭牌：比例和底座正面一致（约 2.9:1），不拉伸。字尽量撑满铭牌、全粗体、纯黑，远景缩小后也清楚。
  // 贴图做到 2048 宽：传送带上徽章离镜头近，字放大时也不糊。
  // 按 2048×700 的坐标画，实际画布 1536×525：屏幕上铭牌最多一两百像素宽，清晰度不变，上传显存和生成 mipmap 的卡顿少 44%
  const W = 2048, H = 700, K = 0.75;
  const cv = document.createElement('canvas');
  cv.width = W * K;
  cv.height = H * K;
  const ctx = cv.getContext('2d', { willReadFrequently: true }) /* CPU 画布：上传显存不用从 GPU 回读，打印新徽章那一帧不卡 */;
  ctx.scale(K, K);
  // 红金机甲风铭牌：金色外框 + 深色底，名字浅金、第二行金橙（固定配色，不随头像变，不用重画）
  ctx.fillStyle = '#c99332';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#17161a';
  ctx.beginPath();
  ctx.roundRect(22, 22, W - 44, H - 44, 30);
  ctx.fill();
  ctx.fillStyle = '#b3141c'; // 左右两道红色细条
  ctx.fillRect(22, 60, 16, H - 120);
  ctx.fillRect(W - 38, 60, 16, H - 120);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // 描边加粗：系统字体没有 900 字重时也够粗，缩小后不发虚
  ctx.lineJoin = 'round';
  const bold = (text, maxW, y, maxPx, minPx, color, stroke) => {
    fitText(ctx, text, maxW, maxPx, minPx, '900');
    const t = clip(ctx, text, maxW);
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineWidth = stroke;
    ctx.strokeText(t, W / 2, y);
    ctx.fillText(t, W / 2, y);
  };
  bold(name, W - 140, 205, 250, 170, '#ffe9b8', 10);
  bold(label, W - 100, 495, 300, 190, '#ffb52e', 14);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  return tex;
}

function fitText(ctx, text, maxW, maxPx, minPx, weight) {
  let px = maxPx;
  do {
    ctx.font = `${weight} ${px}px "PingFang SC","Microsoft YaHei",sans-serif`;
    px -= 4;
  } while (px >= minPx && ctx.measureText(text).width > maxW);
}

function clip(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  const chars = [...text];
  while (chars.length && ctx.measureText(chars.join('') + '…').width > maxW) chars.pop();
  return chars.join('') + '…';
}

let _ao = null;
function aoTexture() {
  if (_ao) return _ao;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(64, 64, 8, 64, 64, 64);
  g.addColorStop(0, 'rgba(0,0,0,0.75)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  _ao = new THREE.CanvasTexture(cv);
  return _ao;
}

// 免费徽章配色：底座色 + 圆牌边框色（对照直播间：白底黑边最常见，其他是各种撞色）
const PALETTES = [
  { base: '#f6f4ef', frame: '#1d1d1f' },
  { base: '#f6f4ef', frame: '#1d1d1f' },
  { base: '#fbf0d9', frame: '#d4a537' },
  { base: '#fde3ea', frame: '#e5799b' },
  { base: '#dcf2e8', frame: '#2f9e82' },
  { base: '#e0edfb', frame: '#3b7fd1' },
  { base: '#ebe2fb', frame: '#8e6bd8' },
  { base: '#ffe7d3', frame: '#f08a3c' },
  { base: '#eceef1', frame: '#c9ced6', material: 'metal' },
  { base: '#fff6c9', frame: '#e0b400' },
];
function paletteFor(id) {
  return PALETTES[hashHue(String(id)) % PALETTES.length];
}

function frameMaterialOpts(g) {
  if (g.material === 'metal') return { color: g.frame || '#cfd8e3', metalness: 1, roughness: 0.18 };
  if (g.material === 'glow')
    return { color: g.frame || '#ffcf4a', metalness: 0.8, roughness: 0.2, emissive: g.frame || '#ffcf4a', emissiveIntensity: 0.35 };
  if (g.frame) return { color: g.frame, metalness: 0.85, roughness: 0.3 };
  return { color: '#2a2a2c', metalness: 0.4, roughness: 0.5 };
}

/** opts.milestone：今天第 N 张纪念款（金色 + 皇冠 + 光环 + 红色「限定」绶带，铭牌写「第 N 张纪念款」） */
export function buildBadge(job, opts = {}) {
  const milestone = opts.milestone || 0;
  // 免费徽章每位观众一套配色（同一人每次一样）；礼物徽章保留各档标志配色
  const base0 = job.gift.tier === 0 ? { ...job.gift, ...paletteFor(job.user.id) } : job.gift;
  // 评论口令选的款式覆盖外观（颜色 / 皇冠 / 猫耳）
  const look = COMMENT_STYLES[job.style]?.look;
  // 连击升级：翅膀 / 光环 / 金色金属 / 彩虹流光，按连击个数逐级叠加
  const combo = comboLooks(job.combo);
  if (milestone) combo.add('gold').add('halo');
  const goldLook = combo.has('gold') ? { frame: '#e6b422', base: '#fff0c2', material: 'metal' } : null;
  const g = { ...base0, ...(look || {}), ...(goldLook || {}), ...(milestone ? { crown: true } : {}) };
  const styledColor = !!((look && (look.frame || look.base)) || goldLook);
  const s = g.size * BADGE_SCALE;
  const plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
  const mats = [];
  const M = (opts) => {
    // 环境反射压低：非金属件只要一点点，不然白底座和头像在暗处也发亮
    const m = new THREE.MeshStandardMaterial({ envMapIntensity: opts.metalness > 0.5 ? 0.8 : 0.25, ...opts, clippingPlanes: [plane], clipShadows: true });
    mats.push(m);
    return m;
  };
  const group = new THREE.Group();

  // 底座：圆角块 + 前面嵌一块昵称牌（录屏里底座矮、圆牌大）
  const baseW = 1.6 * s, baseH = 0.56 * s, baseD = 0.62 * s; // 矮底座，圆框头像更突出；加厚 + 大圆角，侧面能看出体积
  // 红金机甲风：底座一律深色枪灰金属；圆牌糖果红（评论选了款式颜色的用所选颜色）；免费徽章头像框金色
  const THEME = { base: '#26272c', disc: '#c8161f', bezel: '#e0ad45' };
  const baseMat = M({ color: THEME.base, metalness: 0.6, roughness: 0.34 });
  const base = new THREE.Mesh(new RoundedBoxGeometry(baseW, baseH, baseD, 4, 0.09 * s), baseMat);
  base.position.y = baseH / 2;
  group.add(base);
  const plateTex = plateTexture(job.user.name, milestone ? `第${milestone}张纪念款` : jobLabel(job), g.base);
  // 铭牌带一点自发光：暗处 / 背光时字也不会糊成一片
  const plateMat = M({ map: plateTex, emissive: '#ffffff', emissiveMap: plateTex, emissiveIntensity: 0.22, roughness: 0.8 });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(baseW * 0.98, baseH * 0.94), plateMat);
  plate.position.set(0, baseH / 2, baseD / 2 + 0.003);
  group.add(plate);

  // 圆牌：底部压进底座一点，像插在座上
  const R = 0.8 * s;
  const cy = baseH + R - 0.1 * s;
  // 圆框头像（参考图）：外圈浅色相框 + 内圈凸起的深色圆边框 + 头像
  const ringMat = M(styledColor ? { color: g.base, roughness: 0.4 } : { color: THEME.disc, metalness: 0.45, roughness: 0.3 });
  const frameMat = M(job.gift.tier > 0 || styledColor ? frameMaterialOpts(g) : { color: THEME.bezel, metalness: 1, roughness: 0.24 });
  // 圆牌加厚到 0.3s，正面在 z = 0.01s，侧面有高光，看起来是一块厚实的牌子而不是贴纸
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.3 * s, 64), ringMat);
  disc.rotation.x = Math.PI / 2;
  disc.position.set(0, cy, -0.14 * s);
  group.add(disc);
  // （外沿原来套了前后两道圆环做倒角，凸出来一圈不好看，已去掉：圆牌就是一块干净的厚圆片）
  // 头像外圈：一圈扁平的金属边框，贴在圆牌正面
  const bezel = new THREE.Mesh(new THREE.RingGeometry(R * 0.78, R * 0.88, 96), frameMat); // 扁平金边，和圆牌正面齐平（不再用凸起的圆管）
  bezel.position.set(0, cy, 0.014 * s);
  group.add(bezel);

  // 免费徽章按头像主色配色：底座浅色、边框深色（礼物徽章保留各档标志配色）
  const footHooks = [];
  let lastColors = null;
  footHooks.push = function (f) { if (lastColors) f(lastColors); return Array.prototype.push.call(this, f); };
  const applyAvatarColors = (colors) => {
    lastColors = colors;
    footHooks.forEach((f) => f(colors));
    // 主题配色固定，不再按头像主色改底座 / 圆牌（头像取色只给脚下的装饰用）
    if (!colors) return;
    // 铭牌和配色无关，不重画
  };
  // 平边：头像直接嵌在圆牌正面，外圈露出一圈和正面齐平的厚边框（不再套凸起的圆环）
  const face = new THREE.Mesh(new THREE.CircleGeometry(R * 0.78, 64), M({ map: avatarTexture(job.user, applyAvatarColors), roughness: 0.45 }));
  // 与圆牌表面留出足够间距，避免深度精度导致头像被遮住。
  face.position.set(0, cy, 0.025 * s);
  face.castShadow = false;
  face.receiveShadow = false;
  group.add(face);

  let top = cy + R;
  if (g.ears) {
    // 猫耳：圆牌顶上两只立体三角耳朵，外圈边框色 + 内耳粉色
    const earMat = M({ color: styledColor || job.gift.tier > 0 ? g.frame || '#2a2a2c' : '#2a2a2c', roughness: 0.4 });
    const innerMat = M({ color: '#f7a8c0', roughness: 0.6 });
    for (const sx of [-1, 1]) {
      const ear = new THREE.Group();
      ear.position.set(sx * R * 0.55, cy + R * 0.78, -0.09 * s);
      ear.rotation.z = -sx * 0.32;
      group.add(ear);
      const tri = (w, h) => {
        const sh = new THREE.Shape();
        sh.moveTo(-w, 0); sh.lineTo(0, h); sh.lineTo(w, 0); sh.closePath();
        return sh;
      };
      const outer = new THREE.Mesh(new THREE.ExtrudeGeometry(tri(0.3 * s, 0.46 * s), { depth: 0.16 * s, bevelEnabled: true, bevelSize: 0.03 * s, bevelThickness: 0.03 * s, bevelSegments: 2 }), earMat);
      outer.position.z = -0.08 * s;
      ear.add(outer);
      const inner = new THREE.Mesh(new THREE.ShapeGeometry(tri(0.17 * s, 0.28 * s)), innerMat);
      inner.position.set(0, 0.06 * s, 0.115 * s);
      ear.add(inner);
    }
    top = Math.max(top, cy + R * 0.78 + 0.46 * s);
  }
  if (g.crown) {
    // 扁平皇冠剪影，插在圆牌后上方（同录屏）
    const crownMat = M({ color: g.material === 'glow' ? g.frame : '#1b1b1d', metalness: 0.6, roughness: 0.35, emissive: g.material === 'glow' ? g.frame : '#000', emissiveIntensity: 0.7 });
    const w = 0.62 * s, h = 0.42 * s;
    const sh = new THREE.Shape();
    sh.moveTo(-w, 0);
    sh.lineTo(-w, h * 0.55); sh.lineTo(-w * 0.55, h * 0.25); sh.lineTo(-w * 0.28, h); sh.lineTo(0, h * 0.35);
    sh.lineTo(w * 0.28, h); sh.lineTo(w * 0.55, h * 0.25); sh.lineTo(w, h * 0.55); sh.lineTo(w, 0);
    sh.closePath();
    const crown = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.06 * s, bevelEnabled: true, bevelSize: 0.015 * s, bevelThickness: 0.015 * s, bevelSegments: 2 }), crownMat);
    crown.position.set(0, top - 0.22 * s, -0.2 * s);
    group.add(crown);
    for (const x of [-w * 0.28, w * 0.28, -w, w]) {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.045 * s, 12, 8), M({ color: g.frame || '#d4a537', metalness: 1, roughness: 0.2 }));
      ball.position.set(x, top - 0.22 * s + (Math.abs(x) < w * 0.5 ? h : h * 0.55), -0.17 * s);
      group.add(ball);
    }
    top += 0.22 * s;
  }

  // 连击 Lv1：一对翅膀，从圆牌两侧后方展开（金色款时翅膀也是金的）
  let wingSpan = 0;
  if (combo.has('wings')) {
    const wingMat = M(goldLook ? { color: '#f2c94c', metalness: 0.9, roughness: 0.25 } : { color: '#fffaf2', roughness: 0.35, metalness: 0.05 });
    const wing = new THREE.Shape();
    // 羽翼轮廓：根部在原点，向外上方展开，下沿三道羽毛弧
    wing.moveTo(0, 0);
    wing.bezierCurveTo(0.25, 0.55, 0.75, 0.85, 1.0, 0.8);
    wing.bezierCurveTo(0.95, 0.6, 0.9, 0.5, 0.82, 0.42);
    wing.quadraticCurveTo(0.72, 0.28, 0.6, 0.3);
    wing.quadraticCurveTo(0.5, 0.12, 0.36, 0.16);
    wing.quadraticCurveTo(0.24, -0.04, 0.08, -0.06);
    wing.closePath();
    const wingGeo = new THREE.ExtrudeGeometry(wing, { depth: 0.08, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 16 });
    const W = 0.78 * s;
    for (const sx of [-1, 1]) {
      const m = new THREE.Mesh(wingGeo, wingMat);
      m.scale.set(sx * W, W, s);
      m.position.set(sx * R * 0.72, cy - 0.05 * s, -0.16 * s);
      m.rotation.z = sx * 0.08;
      group.add(m);
    }
    wingSpan = R * 0.72 + W;
  }
  // 连击 Lv2：头顶悬浮光环（发光、慢慢转）
  let halo = null;
  const haloMat = combo.has('halo') ? M({ color: '#ffe9a8', emissive: '#ffcf4a', emissiveIntensity: 1.6, metalness: 0.6, roughness: 0.25 }) : null;
  if (haloMat) {
    halo = new THREE.Mesh(new THREE.TorusGeometry(R * 0.5, 0.045 * s, 12, 64), haloMat);
    halo.position.set(0, top + 0.22 * s, -0.05 * s);
    halo.rotation.x = Math.PI / 2 - 0.35;
    group.add(halo);
    top += 0.3 * s;
  }
  const rainbow = combo.has('rainbow');
  // 纪念款：圆牌下半部横一条红色「限定 · 第 N 张」绶带
  if (milestone) {
    const rcv = document.createElement('canvas');
    rcv.width = 640;
    rcv.height = 140;
    const rc = rcv.getContext('2d', { willReadFrequently: true });
    rc.fillStyle = '#c8102e';
    rc.beginPath();
    rc.moveTo(0, 10); rc.lineTo(640, 10); rc.lineTo(610, 70); rc.lineTo(640, 130); rc.lineTo(0, 130); rc.lineTo(30, 70); rc.closePath();
    rc.fill();
    rc.strokeStyle = '#ffd66b';
    rc.lineWidth = 6;
    rc.stroke();
    rc.fillStyle = '#ffe28a';
    rc.font = '900 64px "PingFang SC","Microsoft YaHei",sans-serif';
    rc.textAlign = 'center';
    rc.textBaseline = 'middle';
    rc.fillText(`限定 · 第${milestone}张`, 320, 72);
    const rtex = new THREE.CanvasTexture(rcv);
    rtex.colorSpace = THREE.SRGBColorSpace;
    rtex.anisotropy = 8;
    const ribbon = new THREE.Mesh(new THREE.PlaneGeometry(R * 2.15, R * 0.47), M({ map: rtex, transparent: true, alphaTest: 0.1, roughness: 0.5, emissive: '#ffffff', emissiveMap: rtex, emissiveIntensity: 0.25 }));
    ribbon.position.set(0, cy - R * 0.55, 0.04 * s);
    group.add(ribbon);
  }

  // 打印支撑：圆牌下半圈和底座顶面之间是悬空的，真实 FDM 打印要先打一列细竖条顶住，打完再掰掉
  const supports = new THREE.Group();
  group.add(supports);
  const supportMat = M({ color: '#7a1218', roughness: 0.85 }); // 打印支撑：和徽章同色系的暗红耗材
  const slatW = 0.035 * s, slatD = 0.2 * s, zC = -0.035 * s, step = 0.075 * s;
  const raftH = 0.025 * s;
  for (const side of [-1, 1]) {
    const xs = [];
    for (let x = 0.36 * s; x < R * 0.97; x += step) {
      const underside = cy - Math.sqrt(R * R - x * x); // 圆牌底边高度
      const h = underside - baseH - 0.012 * s; // 留一点间隙，像真支撑那样好掰
      if (h < 0.03 * s) continue;
      xs.push(x);
      const slat = new THREE.Mesh(new THREE.BoxGeometry(slatW, h, slatD), supportMat);
      slat.position.set(side * x, baseH + h / 2, zC);
      supports.add(slat);
    }
    if (xs.length) {
      // 底垫：铺在底座顶面上，把一排竖条连起来
      const x0 = xs[0], x1 = xs[xs.length - 1];
      const raft = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + slatW * 3, raftH, slatD * 1.3), supportMat);
      raft.position.set(side * (x0 + x1) / 2, baseH + raftH / 2, zC);
      supports.add(raft);
    }
  }

  // 底部收边与昵称座使用同一配色，小幅加宽并互相咬合，形成一体式底座。
  const footH = 0.10 * s, footW = baseW + 0.08 * s, footD = baseD + 0.08 * s;
  for (const c of group.children) c.position.y += footH;
  const footMat = M({ color: THEME.bezel, metalness: 1, roughness: 0.26 }); // 底部收边：金色金属（红金机甲风）
  const foot = new THREE.Mesh(new RoundedBoxGeometry(footW, footH + 0.04 * s, footD, 3, 0.025 * s), footMat);
  foot.position.y = footH / 2 + 0.02 * s;
  group.add(foot);
  // （原来按头像主色给底部收边上色；主题化后固定金色）
  top += footH;
  const cyF = cy + footH, baseTop = baseH + footH;

  group.traverse((o) => {
    if (o.isMesh && o !== face) o.castShadow = o.receiveShadow = true;
  });

  // 接触阴影：底座下一圈柔和的暗影，让徽章"坐"在传送带上
  const ao = new THREE.Mesh(
    new THREE.PlaneGeometry(baseW * 1.35, baseD * 2.4),
    new THREE.MeshBasicMaterial({ map: aoTexture(), transparent: true, depthWrite: false, opacity: 0.55 }),
  );
  ao.rotation.x = -Math.PI / 2;
  ao.position.y = 0.006;
  group.add(ao);

  // 热熔层：当前正在打的那一层发橙红光（HDR 颜色，配合泛光像刚挤出来的热料）
  const below = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hotMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 1.6, 0.45), clippingPlanes: [plane, below], side: THREE.DoubleSide, toneMapped: false });
  const solids = [];
  group.traverse((o) => o.isMesh && o !== ao && solids.push(o));
  for (const o of solids) {
    const hot = new THREE.Mesh(o.geometry, hotMat);
    hot.position.copy(o.position);
    hot.rotation.copy(o.rotation);
    hot.scale.copy(o.scale).multiplyScalar(1.006);
    (o.parent === group ? group : o.parent).add(hot);
  }
  const HOT_BAND = 0.07;

  // 头像表面只在打印完成后扫光一次，圆形几何体限制光带范围。
  const shineTier = Math.max(0, Math.min(4, job.tier ?? g.tier));
  const shineStrength = [0.4, 0.5, 0.6, 0.72, 0.82][shineTier];
  const shineDuration = [800, 900, 1000, 1100, 1200][shineTier];
  const shineMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { progress: { value: 0 }, strength: { value: shineStrength }, tier: { value: shineTier } },
    vertexShader: `varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 vUv;
      uniform float progress;
      uniform float strength;
      uniform float tier;
      void main() {
        float position = mix(-0.45, 1.8, progress);
        float distanceToBand = abs(vUv.x + vUv.y * 0.35 - position);
        float band = 1.0 - smoothstep(0.02, 0.16, distanceToBand);
        float fade = sin(progress * 3.14159265);
        float flash = (1.0 - smoothstep(0.0, 0.18, progress)) * 0.10;
        vec2 starPos = abs(vUv - vec2(0.73, 0.73));
        float star = (1.0 - smoothstep(0.0, 0.015, min(starPos.x, starPos.y)))
          * (1.0 - smoothstep(0.015, 0.12, max(starPos.x, starPos.y)));
        star *= smoothstep(2.0, 4.0, tier) * sin(progress * 3.14159265);
        vec3 tint = mix(vec3(1.0), vec3(1.0, 0.90, 0.67), min(tier / 3.0, 1.0));
        gl_FragColor = vec4(tint, min(0.9, band * fade * strength + flash + star * 0.65));
      }`,
  });
  const shine = new THREE.Mesh(new THREE.CircleGeometry(R * 0.78, 64), shineMat);
  shine.position.set(0, cyF, 0.03 * s);
  shine.visible = false;
  group.add(shine);
  let shineStarted = null;
  let glint = null;

  return {
    group,
    width: Math.max(footW, 2 * R + 0.14 * s, 2 * wingSpan),
    height: top,
    centerY: cyF,
    gripY: cyF + R, // 圆牌顶边（机械臂夹这里）
    /** 当前打印高度（世界坐标 y）那一层的截面半宽，打印头按这个范围走线 */
    layerHalfWidth(yWorld) {
      const y = yWorld - group.position.y;
      if (y <= footH) return footW / 2; // 底板
      if (y <= baseTop) return baseW / 2; // 铭牌底座
      const dy = y - cyF;
      if (dy < 0) return R * 0.97; // 圆牌下半圈：两侧有支撑，走到支撑最外沿
      const chord = dy < R ? Math.sqrt(R * R - dy * dy) : 0;
      if (wingSpan && dy > -0.1 * s && dy < 0.7 * s) return Math.max(chord, wingSpan * (1 - Math.max(0, dy) / (0.9 * s))); // 翅膀
      if (g.crown && y > cyF + R - 0.22 * s) return Math.max(chord, 0.62 * s); // 皇冠
      return Math.max(chord, 0.08 * s);
    },
    carried: false,
    clipY: 0,
    targetX: 0,
    setProgress(p) {
      plane.constant = group.position.y + top * p;
      below.constant = -(plane.constant - HOT_BAND);
      this.clipY = plane.constant;
    },
    finish() {
      plane.constant = 1e4;
      hotMat.visible = false;
      shineStarted = performance.now();
      shine.visible = true;
      glint = { color: frameMat.emissive.clone(), k: frameMat.emissiveIntensity };
    },
    /** 再扫一道光（机械臂巡检碰到时） */
    polish() {
      shineStarted = performance.now();
      shine.visible = true;
      glint ||= { color: frameMat.emissive.clone(), k: frameMat.emissiveIntensity };
    },
    updateShine(now) {
      // 连击外观的动画：光环自转、彩虹款圆框和光环换色
      if (halo) halo.rotation.z = now * 0.0012;
      if (rainbow && !glint) {
        const h = (now * 0.00025) % 1;
        frameMat.emissive.setHSL(h, 1, 0.5);
        frameMat.emissiveIntensity = 0.7;
        if (haloMat) haloMat.emissive.setHSL((h + 0.5) % 1, 1, 0.55);
      }
      if (shineStarted === null) return;
      const progress = (now - shineStarted) / shineDuration;
      if (progress >= 1) {
        shine.visible = false;
        shineStarted = null;
        if (glint) {
          frameMat.emissive.copy(glint.color);
          frameMat.emissiveIntensity = glint.k;
          glint = null;
        }
      } else {
        shineMat.uniforms.progress.value = Math.max(0, progress);
        // 出炉闪一下：圆框边框亮起再暗下去
        if (glint) {
          frameMat.emissive.setRGB(1, 0.92, 0.75);
          frameMat.emissiveIntensity = glint.k + Math.sin(Math.max(0, progress) * Math.PI) * 0.9;
        }
      }
    },
    /** 掰掉支撑：把支撑件移交到世界坐标，返回它们，由 main 做弹开下落 */
    popSupports(scene) {
      const parts = [...supports.children];
      for (const o of parts) scene.attach(o);
      supports.removeFromParent();
      supportMat.transparent = true;
      return { parts, material: supportMat };
    },
    dispose() {
      group.traverse((o) => o.geometry?.dispose());
      for (const m of mats) {
        m.map?.dispose();
        m.dispose();
      }
      ao.material.dispose();
      hotMat.dispose();
      shineMat.dispose();
    },
  };
}
