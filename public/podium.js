// 榜一展示台：今天送礼积分前三名站在领奖台上（1 中间最高、2 左、3 右），头像圆牌 + 昵称积分牌，榜一戴皇冠、圆框发光。
// 积分 = 礼物 value × 数量（gifts.js），按自然日累计，存浏览器 localStorage，刷新页面不丢；第二天自动清零。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { avatarTexture } from './badge.js';

const MEDAL = ['#e9b93a', '#c9ced6', '#d08a52']; // 金 / 银 / 铜
const STEP = [
  { x: 0, h: 0.95 }, // 第 1 名
  { x: -1.32, h: 0.68 }, // 第 2 名
  { x: 1.32, h: 0.48 }, // 第 3 名
];
const FONT = '"PingFang SC","Microsoft YaHei",sans-serif';

function canvasTex(w, h, draw) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d', { willReadFrequently: true }), w, h); // CPU 画布，上传显存快
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function fit(ctx, text, maxW, px, weight = 900) {
  do ctx.font = `${weight} ${px}px ${FONT}`;
  while ((px -= 4) > 30 && ctx.measureText(text).width > maxW);
}

/** 今日礼物积分榜（纯数据） */
export class GiftRanking {
  constructor(storage = globalThis.localStorage) {
    this.storage = storage;
    this.key = `live-print-rank-${new Date().toISOString().slice(0, 10)}`;
    this.map = new Map();
    try {
      for (const r of JSON.parse(this.storage?.getItem(this.key) || '[]')) this.map.set(r.user.id, r);
    } catch {
      /* 隐私模式 / 数据损坏：从零开始 */
    }
  }
  add(user, points) {
    if (!user?.id || !(points > 0)) return;
    const r = this.map.get(user.id) || { user: { id: user.id, name: user.name, avatar: user.avatar }, score: 0 };
    r.score += points;
    r.user.name = user.name || r.user.name;
    r.user.avatar = user.avatar || r.user.avatar;
    this.map.set(user.id, r);
    try {
      this.storage?.setItem(this.key, JSON.stringify(this.top(50)));
    } catch {
      /* 存不了就只保留本次页面 */
    }
  }
  top(n = 3) {
    return [...this.map.values()].sort((a, b) => b.score - a.score).slice(0, n);
  }
}

export class Podium {
  constructor(scene, { position, rotationY = 0, scale = 1 }) {
    this.group = new THREE.Group();
    this.group.position.copy(position);
    this.group.rotation.y = rotationY;
    this.group.scale.setScalar(scale);
    scene.add(this.group);
    const body = new THREE.MeshStandardMaterial({ color: '#26272c', metalness: 0.6, roughness: 0.32 }); // 红金机甲风：深色金属台阶
    this.slots = STEP.map((st, i) => {
      const step = new THREE.Mesh(new RoundedBoxGeometry(1.26, st.h, 1.0, 3, 0.06), body);
      step.position.set(st.x, st.h / 2, 0);
      step.castShadow = step.receiveShadow = true;
      this.group.add(step);
      // 台阶正面：大号名次数字 + 金银铜色条
      const front = new THREE.Mesh(
        new THREE.PlaneGeometry(1.18, st.h * 0.9),
        new THREE.MeshStandardMaterial({
          map: canvasTex(256, Math.round(256 * st.h * 0.9 / 1.18), (c, W, H) => {
            c.fillStyle = '#1d1e22';
            c.fillRect(0, 0, W, H);
            c.fillStyle = MEDAL[i];
            c.fillRect(0, H - 14, W, 14);
            c.font = `900 ${Math.min(H * 0.8, 120)}px ${FONT}`;
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillText(String(i + 1), W / 2, H / 2 - 4);
          }),
          roughness: 0.6,
        }),
      );
      front.position.set(st.x, st.h * 0.48, 0.505);
      this.group.add(front);
      const slot = new THREE.Group();
      slot.position.set(st.x, st.h, 0);
      this.group.add(slot);
      return { slot, key: null, disposables: [] }; // null：第一次 set 时空位也要画「虚位以待」
    });
    // 后面立一块「今日礼物榜」小牌
    const sign = new THREE.Mesh(
      new RoundedBoxGeometry(2.6, 0.5, 0.08, 2, 0.04),
      new THREE.MeshStandardMaterial({ color: '#7a0c13', metalness: 0.4, roughness: 0.3 }),
    );
    sign.position.set(0, 2.85, -0.45);
    this.group.add(sign);
    const signFace = new THREE.Mesh(
      new THREE.PlaneGeometry(2.5, 0.42),
      new THREE.MeshBasicMaterial({
        toneMapped: false,
        map: canvasTex(640, 108, (c, W, H) => {
          const g = c.createLinearGradient(0, 0, W, 0); g.addColorStop(0, '#5e0910'); g.addColorStop(0.5, '#b3141c'); g.addColorStop(1, '#5e0910');
          c.fillStyle = g;
          c.fillRect(0, 0, W, H);
          c.strokeStyle = '#e0ad45'; c.lineWidth = 6; c.strokeRect(3, 3, W - 6, H - 6);
          c.fillStyle = '#ffd77a';
          c.font = `900 66px ${FONT}`;
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText('👑 今日礼物榜', W / 2, H / 2 + 3);
        }),
      }),
    );
    signFace.position.set(0, 2.85, -0.4);
    this.group.add(signFace);
    for (const x of [-1.1, 1.1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.4, 8), new THREE.MeshStandardMaterial({ color: '#2a2a2e', metalness: 0.6, roughness: 0.3 }));
      pole.position.set(x, 1.6, -0.47);
      this.group.add(pole);
    }
    this.glow = null;
  }

  /** list：[{user, score}]，最多 3 个；只重建变化的名次 */
  set(list) {
    this.slots.forEach((s, i) => {
      const r = list[i];
      const key = r ? `${r.user.id}|${r.user.name}` : '';
      if (key === s.key) {
        // 同一个人只是加了分：只重画积分牌，不重建头像 / 圆牌
        if (r && r.score !== s.score) {
          s.score = r.score;
          s.drawPlate(r);
          s.plateTex.needsUpdate = true;
        }
        return;
      }
      s.key = key;
      s.score = r?.score;
      for (const d of s.disposables) d.dispose();
      s.disposables = [];
      s.slot.clear();
      if (r) this._fill(s, r, i);
      else this._fillEmpty(s, i);
    });
  }

  _fill(s, r, i) {
    const keep = (x) => (s.disposables.push(x), x);
    const R = i === 0 ? 0.56 : 0.48;
    const cy = R + 0.66;
    const ringMat = keep(new THREE.MeshStandardMaterial({ color: MEDAL[i], metalness: 0.85, roughness: 0.25, emissive: MEDAL[i], emissiveIntensity: i === 0 ? 0.25 : 0 }));
    const disc = new THREE.Mesh(keep(new THREE.CylinderGeometry(R, R, 0.12, 48)), ringMat);
    disc.rotation.x = Math.PI / 2;
    disc.position.y = cy;
    disc.castShadow = true;
    s.slot.add(disc);
    const avatar = keep(avatarTexture(r.user));
    const face = new THREE.Mesh(keep(new THREE.CircleGeometry(R * 0.82, 48)), keep(new THREE.MeshStandardMaterial({ map: avatar, roughness: 0.5 })));
    face.position.set(0, cy, 0.065);
    s.slot.add(face);
    // 圆牌下面的小支架 + 昵称积分牌
    const stem = new THREE.Mesh(keep(new THREE.BoxGeometry(0.12, 0.62, 0.08)), ringMat);
    stem.position.y = 0.31;
    s.slot.add(stem);
    // 昵称积分牌：画布留着，之后只加分时原地重画（不重建网格和头像）
    const W = 600, H = 210;
    const pcv = document.createElement('canvas');
    pcv.width = W;
    pcv.height = H;
    const pc = pcv.getContext('2d', { willReadFrequently: true });
    s.drawPlate = (rr) => {
      pc.clearRect(0, 0, W, H);
      pc.fillStyle = 'rgba(22, 20, 24, .94)'; // 红金机甲风：深色底 + 奖牌色描边 + 浅金名字
      pc.beginPath();
      pc.roundRect(4, 4, W - 8, H - 8, 40);
      pc.fill();
      pc.strokeStyle = MEDAL[i];
      pc.lineWidth = 8;
      pc.stroke();
      pc.textAlign = 'center';
      pc.textBaseline = 'middle';
      pc.fillStyle = '#ffe9b8';
      fit(pc, rr.user.name, W - 50, 92);
      pc.fillText(rr.user.name, W / 2, 74);
      pc.fillStyle = '#ffb52e';
      fit(pc, `${rr.score} 分`, W - 50, 70, 900);
      pc.fillText(`${rr.score} 分`, W / 2, 152);
    };
    s.drawPlate(r);
    s.plateTex = keep(new THREE.CanvasTexture(pcv));
    s.plateTex.colorSpace = THREE.SRGBColorSpace;
    s.plateTex.anisotropy = 8;
    const plate = new THREE.Mesh(keep(new THREE.PlaneGeometry(1.24, 0.5)), keep(new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, map: s.plateTex })));
    plate.position.set(0, 0.27, 0.42); // 立在台面前沿，不挡台阶上的名次数字
    s.slot.add(plate);
    if (i === 0) {
      // 榜一皇冠
      const crownMat = keep(new THREE.MeshStandardMaterial({ color: '#ffcf4a', metalness: 0.9, roughness: 0.2, emissive: '#ffb300', emissiveIntensity: 0.4 }));
      const w = 0.42, h = 0.32;
      const sh = new THREE.Shape();
      sh.moveTo(-w, 0); sh.lineTo(-w, h * 0.6); sh.lineTo(-w * 0.5, h * 0.25); sh.lineTo(0, h); sh.lineTo(w * 0.5, h * 0.25); sh.lineTo(w, h * 0.6); sh.lineTo(w, 0); sh.closePath();
      const crown = new THREE.Mesh(keep(new THREE.ExtrudeGeometry(sh, { depth: 0.08, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 })), crownMat);
      crown.position.set(0, cy + R - 0.02, -0.04);
      crown.rotation.z = -0.12;
      s.slot.add(crown);
      this.glow = ringMat;
    }
  }

  /** 空位：金银铜色细圈 + 「虚位以待」牌，看起来是在等人上榜，而不是坏了 */
  _fillEmpty(s, i) {
    const keep = (x) => (s.disposables.push(x), x);
    const R = i === 0 ? 0.56 : 0.48;
    const cy = R + 0.66;
    // 空位：和有人上榜时同款的奖牌色圆牌 + 支架，牌面是深色底 + 问号（原来是悬空的细圆环，像铁圈，不好看）
    const medal = keep(new THREE.MeshStandardMaterial({ color: MEDAL[i], metalness: 0.85, roughness: 0.28 }));
    const disc = new THREE.Mesh(keep(new THREE.CylinderGeometry(R, R, 0.12, 48)), medal);
    disc.rotation.x = Math.PI / 2;
    disc.position.y = cy;
    s.slot.add(disc);
    const qc = document.createElement('canvas');
    qc.width = qc.height = 256;
    const q = qc.getContext('2d');
    q.fillStyle = '#1b1b20';
    q.fillRect(0, 0, 256, 256);
    q.fillStyle = MEDAL[i];
    q.globalAlpha = 0.85;
    q.font = `900 170px ${FONT}`;
    q.textAlign = 'center';
    q.textBaseline = 'middle';
    q.fillText('?', 128, 138);
    const qt = keep(new THREE.CanvasTexture(qc));
    qt.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(keep(new THREE.CircleGeometry(R * 0.82, 48)), keep(new THREE.MeshStandardMaterial({ map: qt, roughness: 0.6 })));
    face.position.set(0, cy, 0.065);
    s.slot.add(face);
    const stem = new THREE.Mesh(keep(new THREE.BoxGeometry(0.12, 0.62, 0.08)), medal);
    stem.position.y = 0.31;
    s.slot.add(stem);
    const W = 600, H = 210;
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const c = cv.getContext('2d', { willReadFrequently: true });
    c.fillStyle = 'rgba(22, 20, 24, .9)';
    c.beginPath();
    c.roundRect(4, 4, W - 8, H - 8, 40);
    c.fill();
    c.setLineDash([18, 12]);
    c.strokeStyle = MEDAL[i];
    c.lineWidth = 6;
    c.stroke();
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffd77a';
    c.font = `800 72px ${FONT}`;
    c.fillText('虚位以待', W / 2, 82);
    c.fillStyle = '#e0ad45';
    c.font = `700 46px ${FONT}`;
    c.fillText('等你上榜', W / 2, 156);
    const tex = keep(new THREE.CanvasTexture(cv));
    tex.colorSpace = THREE.SRGBColorSpace;
    const plate = new THREE.Mesh(keep(new THREE.PlaneGeometry(1.24, 0.5)), keep(new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, map: tex })));
    plate.position.set(0, 0.27, 0.42);
    s.slot.add(plate);
  }

  /** 榜一圆框呼吸发光；pulse() 换榜一时闪一下 */
  pulse() {
    this.flashT = performance.now();
  }
  update(t) {
    if (!this.glow) return;
    const f = this.flashT ? Math.max(0, 1 - (performance.now() - this.flashT) / 1500) : 0;
    this.glow.emissiveIntensity = 0.2 + Math.sin(t * 2.4) * 0.1 + f * 1.2;
  }
}
