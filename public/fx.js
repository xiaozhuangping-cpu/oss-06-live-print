// 分档特效：filament 喷丝火花 / rain 礼物图标雨 / lights 灯带变色 / darken 暗场聚光 / fireworks 烟花
import * as THREE from 'three';

const MAX_P = 4000;

function dotTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,.8)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
}

const emojiCache = new Map();
function emojiTexture(emoji) {
  if (emojiCache.has(emoji)) return emojiCache.get(emoji);
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const ctx = cv.getContext('2d');
  ctx.font = '100px "Apple Color Emoji","Segoe UI Emoji",sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(emoji, 64, 70);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  emojiCache.set(emoji, tex);
  return tex;
}

export class Fx {
  /** ctx: { scene, renderer, hemi, dir, spot, led } */
  constructor(ctx) {
    Object.assign(this, ctx);
    this.active = null;
    this.exposure = 1;

    // 通用粒子池
    this.pos = new Float32Array(MAX_P * 3);
    this.col = new Float32Array(MAX_P * 3);
    this.vel = new Float32Array(MAX_P * 3);
    this.life = new Float32Array(MAX_P);
    this.grav = new Float32Array(MAX_P);
    this.cursor = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ size: 0.16, map: dotTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    this.points.frustumCulled = false;
    this.scene.add(this.points);
    for (let i = 0; i < MAX_P; i++) this.pos[i * 3 + 1] = -999;

    this.rain = [];
    this.tmpColor = new THREE.Color();
  }

  emit(x, y, z, vx, vy, vz, color, life, grav) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % MAX_P;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.col.set([color.r, color.g, color.b], i * 3);
    this.life[i] = life;
    this.grav[i] = grav;
  }

  /** 掰支撑时冒的一小团粉尘 */
  dust(pos, n = 30) {
    for (let k = 0; k < n; k++) {
      this.tmpColor.setRGB(0.55, 0.53, 0.5);
      const a = Math.random() * Math.PI * 2, sp = 0.3 + Math.random() * 0.9;
      this.emit(pos.x + (Math.random() - 0.5) * 0.6, pos.y + Math.random() * 0.3, pos.z, Math.cos(a) * sp, 0.4 + Math.random() * 0.8, Math.sin(a) * sp * 0.6 + 0.3, this.tmpColor, 0.5 + Math.random() * 0.5, 1.6);
    }
  }

  /** 挤出火花（所有档位都有，礼物档另有更密的 filament 特效） */
  hotSpark(tip) {
    for (let k = 0; k < 2; k++) {
      this.tmpColor.setHSL(0.07 + Math.random() * 0.05, 1, 0.6);
      const a = Math.random() * Math.PI * 2, sp = 0.4 + Math.random() * 0.9;
      this.emit(tip.x, tip.y, tip.z, Math.cos(a) * sp, 0.3 + Math.random() * 0.8, Math.sin(a) * sp, this.tmpColor, 0.25 + Math.random() * 0.25, 6);
    }
  }

  begin(job, tier, durSec, center) {
    this.end();
    this.active = { job, set: new Set(tier.fx), t: 0, dur: durSec, center: center.clone(), rainLeft: tier.fx.includes('rain') ? 140 : 0, fwTimer: 0 };
  }

  end() {
    for (const s of this.rain) {
      this.scene.remove(s);
      s.material.dispose();
    }
    this.rain = [];
    this.active = null;
  }

  update(dt, state) {
    const a = this.active;
    if (a) {
      a.t += dt;
      if (a.t > a.dur) this.end();
    }
    const has = (k) => this.active?.set.has(k);

    // 喷丝火花
    if (has('filament') && state.printing) {
      for (let k = 0; k < 6; k++) {
        this.tmpColor.setHSL(Math.random(), 0.9, 0.6);
        const ang = Math.random() * Math.PI * 2;
        const sp = 0.8 + Math.random() * 1.6;
        this.emit(state.tip.x, state.tip.y, state.tip.z, Math.cos(ang) * sp, 0.5 + Math.random() * 1.5, Math.sin(ang) * sp, this.tmpColor, 0.5 + Math.random() * 0.4, 7);
      }
    }

    // 图标雨
    if (has('rain') && a.rainLeft > 0) {
      const n = Math.min(a.rainLeft, Math.ceil(dt * 30));
      const icon = a.job.gift.icon;
      for (let k = 0; k < n; k++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTexture(icon), transparent: true, depthWrite: false }));
        const sz = 0.35 + Math.random() * 0.35;
        s.scale.set(sz, sz, 1);
        s.position.set(a.center.x + (Math.random() - 0.5) * 7, 8 + Math.random() * 3, a.center.z + (Math.random() - 0.3) * 4);
        s.userData.v = 1.4 + Math.random() * 1.6;
        s.userData.spin = (Math.random() - 0.5) * 3;
        this.scene.add(s);
        this.rain.push(s);
      }
      a.rainLeft -= n;
    }
    for (let i = this.rain.length - 1; i >= 0; i--) {
      const s = this.rain[i];
      s.position.y -= s.userData.v * dt;
      s.material.rotation += s.userData.spin * dt;
      if (s.position.y < 0.3) {
        this.scene.remove(s);
        s.material.dispose();
        this.rain.splice(i, 1);
      }
    }

    // 灯带
    if (has('lights')) {
      this.tmpColor.setHSL((a.t * 0.6) % 1, 1, 0.55);
      this.led.material.emissive.copy(this.tmpColor);
      this.led.material.emissiveIntensity = 3;
    } else {
      this.led.material.emissive.lerp(new THREE.Color('#fff6e0'), 1 - Math.exp(-dt * 3));
      this.led.material.emissiveIntensity += (1.2 - this.led.material.emissiveIntensity) * (1 - Math.exp(-dt * 3));
    }

    // 暗场聚光
    const dark = has('darken') && a.t < a.dur - 1.2;
    const k = 1 - Math.exp(-dt * 2.5);
    this.exposure += ((dark ? 0.32 : 1) - this.exposure) * k;
    this.renderer.toneMappingExposure = this.exposure;
    this.spot.intensity += ((dark ? 120 : 0) - this.spot.intensity) * k; // 太强会把浅色铭牌照白
    if (state.focus) this.spot.target.position.copy(state.focus);

    // 烟花
    if (has('fireworks') && a.t > 2) {
      a.fwTimer -= dt;
      if (a.fwTimer <= 0) {
        a.fwTimer = 0.45 + Math.random() * 0.35;
        const cx = a.center.x + (Math.random() - 0.5) * 6;
        const cy = 5.5 + Math.random() * 2.5;
        const cz = a.center.z - 0.5 + Math.random();
        const hue = Math.random();
        for (let p = 0; p < 110; p++) {
          const th = Math.random() * Math.PI * 2;
          const ph = Math.acos(2 * Math.random() - 1);
          const sp = 2.6 + Math.random() * 1.2;
          this.tmpColor.setHSL((hue + Math.random() * 0.08) % 1, 1, 0.6);
          this.emit(cx, cy, cz, Math.sin(ph) * Math.cos(th) * sp, Math.cos(ph) * sp, Math.sin(ph) * Math.sin(th) * sp, this.tmpColor, 1.2 + Math.random() * 0.6, 2.2);
        }
      }
    }

    // 粒子积分
    for (let i = 0; i < MAX_P; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const j = i * 3;
      if (this.life[i] <= 0) {
        this.pos[j + 1] = -999;
        continue;
      }
      this.vel[j + 1] -= this.grav[i] * dt;
      this.vel[j] *= 0.985;
      this.vel[j + 2] *= 0.985;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      const fade = Math.min(1, this.life[i] * 2);
      this.col[j] *= 0.995 + 0.005 * fade;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}
