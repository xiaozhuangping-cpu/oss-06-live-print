// 镜头导演：全景按画面比例自动取景，保证整台打印机（含料盘）永远完整入画；
// 礼物单按档位推近 / 环绕 / 电影运镜，结束后回全景。用临界阻尼弹簧过渡，没有生硬的线性插值。
import * as THREE from 'three';

// 全景必须完整入画的关键点：料盘、顶梁两端、右立柱底、台面左前角、传送带前沿
const HOME_POINTS = [
  [-4.2, 7.65, -0.9], [4.2, 7.65, -0.9], // 顶梁
  [-3.6, 10.3, -0.9], [3.3, 9.3, -0.9], // 座钟 / LED 屏
  [-4.1, 0.0, 2.1], [4.1, 0.0, 2.1], // 打印平台
  [-4.1, 0.45, 3.95], [4.1, 0.45, 3.95], // 传送带（加宽后前沿可以略出画，取景不变，徽章和字不会变小）
].map((p) => new THREE.Vector3(...p));
// 关键点在画面里允许占的范围（NDC）。上方留给排队字幕，下方留出地板
export const FIT = { x: 1.32, yMin: -0.72, yMax: 0.86 };
/** 取景范围整体按 k 往画面中心收（边缘留白用） */
export const scaleFit = (f, k) => ({ x: f.x * k, yMin: f.yMin * k, yMax: f.yMax * k });
// 电脑横屏 16:9：左右两侧留给规则面板（打印机只占中间），底部往上抬，礼物榜不被声波线压住
export const FIT_PC = { x: 0.72, yMin: -0.6, yMax: 0.86 };
export const HOME_YAW_DEG = 28;

function smoothDamp(cur, target, vel, smoothTime, dt) {
  const omega = 2 / smoothTime;
  const x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = cur - target;
  const temp = (vel + omega * change) * dt;
  const v = (vel - omega * temp) * exp;
  return [target + (change + temp) * exp, v];
}

class DampedVec {
  constructor(v) {
    this.v = v.clone();
    this.vel = new THREE.Vector3();
  }
  step(target, smoothTime, dt) {
    for (const c of ['x', 'y', 'z']) [this.v[c], this.vel[c]] = smoothDamp(this.v[c], target[c], this.vel[c], smoothTime, dt);
    return this.v;
  }
}

export class CameraDirector {
  constructor(camera, { fit = FIT } = {}) {
    this.camera = camera;
    this.fit = fit;
    this.home = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
    this.yaw = THREE.MathUtils.degToRad(HOME_YAW_DEG); // 右前方斜角：传送带斜着朝镜头延伸，越靠前的徽章越大、铭牌越清楚，也填满下半屏
    this.pitch = THREE.MathUtils.degToRad(19);
    this._computeHome();
    this.pos = new DampedVec(this.home.pos);
    this.look = new DampedVec(this.home.look);
    this.shakeAmt = 0;
    this.tPos = new THREE.Vector3();
    this.tLook = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
    this._aspect = camera.aspect;
  }

  /** 距离 = 同时放得下宽和高所需的较大值 */
  _distanceToFit(w, h) {
    const tanV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const tanH = tanV * this.camera.aspect;
    return Math.max(w / 2 / tanH, h / 2 / tanV);
  }

  /** 全景机位角度：yaw 正值 = 机位在右前方斜着拍（传送带朝镜头延伸，能看到更多徽章和打印机侧面） */
  setHomeAngles(yawDeg, pitchDeg) {
    this.yaw = THREE.MathUtils.degToRad(yawDeg);
    this.pitch = THREE.MathUtils.degToRad(pitchDeg);
    this._computeHome();
  }

  _dir(yaw, pitch) {
    return new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  }

  /** 沿给定方向二分搜索最近距离，让所有关键点落在 FIT 范围内 */
  _computeHome() {
    const box = new THREE.Box3().setFromPoints(HOME_POINTS);
    const center = box.getCenter(new THREE.Vector3());
    const dir = this._dir(this.yaw, this.pitch);
    const cam = this.camera.clone();
    cam.updateProjectionMatrix();
    const v = new THREE.Vector3();
    const yMid = (this.fit.yMin + this.fit.yMax) / 2, yHalf = (this.fit.yMax - this.fit.yMin) / 2;
    const tanV = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const place = (d, out) => {
      // 让关键点整体落在 yMid 附近：视线目标往下挪
      out.look.copy(center).y -= yMid * d * tanV;
      out.pos.copy(out.look).addScaledVector(dir, d);
    };
    const fits = (d) => {
      const o = { look: new THREE.Vector3(), pos: new THREE.Vector3() };
      place(d, o);
      cam.position.copy(o.pos);
      cam.lookAt(o.look);
      cam.updateMatrixWorld();
      return HOME_POINTS.every((p) => {
        v.copy(p).project(cam);
        return Math.abs(v.x) <= this.fit.x && Math.abs(v.y - 0) <= 1 && v.y >= yMid - yHalf && v.y <= yMid + yHalf && v.z < 1;
      });
    };
    let lo = 4, hi = 150;
    for (let i = 0; i < 32; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    place(hi, this.home);
  }

  shake(a) {
    this.shakeAmt = Math.max(this.shakeAmt, a);
  }

  update(dt, t, shot) {
    if (this.camera.aspect !== this._aspect) {
      this._aspect = this.camera.aspect;
      this._computeHome();
    }
    const { tPos, tLook } = this;
    let smooth = 0.9;
    if (shot.mode === 'home') {
      // 全景轻微"呼吸"，画面不至于死板
      // 全景慢慢左右摆一个小角度（约 ±2.5°，40 秒一个来回）+ 轻微"呼吸"，空场时画面也有动感
      const pan = Math.sin(t * 0.157) * 0.045;
      tPos.copy(this.home.pos).sub(this.home.look).applyAxisAngle(this._up, pan).add(this.home.look);
      tPos.add(new THREE.Vector3(Math.sin(t * 0.21) * 0.25, Math.sin(t * 0.17) * 0.12, 0));
      tLook.copy(this.home.look);
      smooth = 1.1;
    } else if (shot.mode === 'tour') {
      // 暖场巡游：48 秒一圈，全景 → 慢慢推向领奖台 → 回全景 → 推向传送带上的徽章 → 回全景
      const cyc = ((shot.t % 48) / 48) * Math.PI * 2;
      const a = Math.max(0, Math.sin(cyc)) ** 2, b = Math.max(0, -Math.sin(cyc)) ** 2;
      tLook.copy(this.home.look).lerp(shot.a, a * 0.6).lerp(shot.b, b * 0.6);
      const pan = Math.sin(t * 0.157) * 0.045;
      tPos.copy(this.home.pos).sub(this.home.look).applyAxisAngle(this._up, pan).add(this.home.look);
      tPos.lerp(tLook, (a + b) * 0.32); // 推近
      smooth = 2.2; // 比平时更慢更柔
    } else {
      const d = this._distanceToFit(shot.frameW, shot.frameH);
      const f = shot.focus;
      const p = THREE.MathUtils.clamp(shot.progress, 0, 1);
      tLook.copy(f);
      // 特写机位放在左前方转动：传送带在打印机右前方，往右转会被前排徽章挡住镜头
      const side = -0.3;
      if (shot.mode === 'push_in') {
        // 贴近 + 低机位 + 缓慢绕着徽章转（对照直播间：底座铭牌占画面很大一块）
        const a = side - 0.3 + p * 0.5;
        tPos.set(f.x + Math.sin(a) * d, f.y + d * 0.04, f.z + Math.cos(a) * d);
        smooth = 0.8;
      } else if (shot.mode === 'orbit') {
        const a = side - 0.6 + p * 0.85;
        tPos.set(f.x + Math.sin(a) * d, f.y + d * 0.08, f.z + Math.cos(a) * d);
        smooth = 0.6;
      } else {
        // cinematic：高位俯冲 → 环绕 → 正面定格
        if (p < 0.16) tPos.set(f.x, f.y + d * 1.1, f.z + d * 0.9);
        else if (p < 0.72) {
          const a = side - 0.8 + ((p - 0.16) / 0.56) * 1.05;
          tPos.set(f.x + Math.sin(a) * d, f.y + d * 0.15, f.z + Math.cos(a) * d);
        } else tPos.set(f.x + Math.sin(side) * d * 0.92, f.y + d * 0.06, f.z + Math.cos(side) * d * 0.92);
        smooth = 0.75;
      }
    }
    const pos = this.pos.step(tPos, smooth, dt);
    const look = this.look.step(tLook, smooth * 0.8, dt);
    this.camera.position.copy(pos);
    if (this.shakeAmt > 0.001) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeAmt;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeAmt;
      this.shakeAmt *= Math.exp(-dt * 6);
    }
    this.camera.lookAt(look);
  }
}
