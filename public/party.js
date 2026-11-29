// 酒吧五彩灯：礼物触发。迪斯科球从上方降下来转，彩色摇头灯（带可见光柱）扫过打印机和地板，满屋彩色光点。
// 档位在 gifts.js 的 TIERS[x].party = { seconds, level } 配置；连续来礼物会续时、取较高的档。
import * as THREE from 'three';

const COLORS = ['#ff2d6f', '#2dd4ff', '#7cff4f', '#ffd23f', '#b14bff', '#ff7a1a'];
const BALL = { x: -0.9, yOn: 10.2, yOff: 15 };

function dotTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.5, 'rgba(255,255,255,.5)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
}

export class PartyLights {
  constructor(scene, { center = new THREE.Vector3(0, 1.5, 0) } = {}) {
    this.scene = scene;
    this.center = center;
    this.k = 0; // 0 关 ~ 1 全开（淡入淡出）
    this.until = 0;
    this.level = 0;
    this.spin = 0;
    this.beamK = 1;
    this.ambient = 0; // 常驻氛围灯 0~1：没有礼物时也有 3 盏彩灯跟着音乐拍子慢扫（酒吧氛围），礼物来了再全开
    this.amb = 0;

    // 迪斯科球 + 吊链
    this.ball = new THREE.Group();
    this.ball.position.set(BALL.x, BALL.yOff, 0.3);
    scene.add(this.ball);
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 6, 6), new THREE.MeshStandardMaterial({ color: '#bbb', metalness: 1, roughness: 0.3 }));
    chain.position.y = 3.4;
    this.ball.add(chain);
    this.ballMat = new THREE.MeshStandardMaterial({ color: '#e8e8f0', metalness: 1, roughness: 0.12, flatShading: true, envMapIntensity: 2.2, emissive: '#ffffff', emissiveIntensity: 0 });
    this.sphere = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 3), this.ballMat);
    this.ball.add(this.sphere);
    // 收在画面上方时不参与视锥裁剪：每帧照常画（就一个小球），着色器启动时就编好，第一次开灯不卡
    this.sphere.frustumCulled = chain.frustumCulled = false;
    // 球一直在场（关灯时收在画面上方），不切 visible：切换会让 three.js 重新整理渲染状态，开灯瞬间卡一下

    // 摇头灯：SpotLight 照出彩色光斑 + 一根半透明光柱
    this.lamps = COLORS.map((c, i) => {
      const a = (i / COLORS.length) * Math.PI * 2;
      const light = new THREE.SpotLight(c, 0, 40, 0.28, 0.55, 1);
      light.position.set(Math.cos(a) * 7, 11.5, 3 + Math.sin(a) * 4);
      light.target.position.copy(center);
      scene.add(light, light.target);
      const beamMat = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
      const geo = new THREE.ConeGeometry(1, 1, 24, 1, true);
      geo.translate(0, -0.5, 0); // 锥尖在原点，朝 -y 伸出
      const beam = new THREE.Mesh(geo, beamMat);
      beam.frustumCulled = false;
      scene.add(beam);
      return { light, beam, beamMat, phase: i * 1.37, a };
    });

    // 满屋彩色光点（迪斯科球的反光），绕着球转
    const N = 160;
    const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
    const tmp = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, r = 7 + Math.random() * 4;
      const s = Math.sqrt(1 - u * u);
      pos.set([Math.cos(th) * s * r, u * r * 0.6 - 3, Math.sin(th) * s * r], i * 3);
      tmp.set(COLORS[i % COLORS.length]);
      col.set([tmp.r, tmp.g, tmp.b], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.dotsMat = new THREE.PointsMaterial({ size: 0.22, map: dotTexture(), vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    this.dots = new THREE.Points(g, this.dotsMat);
    this.dots.position.set(BALL.x, BALL.yOn, 0.3);
    this.dots.frustumCulled = false;
    this.dots.visible = false;
    scene.add(this.dots);
    this._dir = new THREE.Vector3();
    this._up = new THREE.Vector3(0, -1, 0);
  }

  /**
   * 预编译着色器：灯的数量一变，three.js 会给场景里所有材质重新编译着色器，开灯 / 关灯那一下会卡 100~300ms。
   * 启动时把「开灯」「关灯」两种状态都编译一遍，之后切换只查缓存，不卡。
   */
  /** render：按正式渲染流程画一帧（经过后期的离屏缓冲，着色器版本才和直播时一致） */
  prewarm(render) {
    this.setLit(true);
    render();
    this.setLit(false);
  }

  /** 预热用：把光柱、光点摆成开 / 关状态（灯本身一直在场，见 update 里的说明） */
  setLit(v) {
    for (const L of this.lamps) L.beam.visible = v;
    this.dots.visible = v;
  }

  /** 开灯 seconds 秒；level 1 = 3 盏慢扫，2 = 6 盏快扫，3 = 6 盏 + 爆闪 */
  on(seconds, level = 1) {
    const now = performance.now();
    this.level = this.until > now ? Math.max(this.level, level) : level;
    this.until = Math.max(this.until, now + seconds * 1000);
  }

  get active() {
    return this.k > 0.001;
  }

  /** 是否需要每帧 update（礼物灯或常驻氛围灯在亮） */
  get running() {
    return this.k > 0.001 || this.amb > 0.001 || this.ambient > 0 || performance.now() < this.until;
  }

  /** closeup：礼物特写时镜头离得近，光柱和光点会糊满画面，只保留彩色光斑 */
  /** pulse：音乐拍子 0~1（1 = 底鼓刚响），氛围灯按它一闪一闪 */
  update(dt, t, { closeup = false, pulse = 0 } = {}) {
    this.amb += (this.ambient - this.amb) * (1 - Math.exp(-dt * 1.5));
    const amb = this.amb * (1 - this.k); // 礼物灯亮起时氛围灯让位
    const ambPulse = amb * (0.55 + 0.45 * pulse);
    this.beamK += ((closeup ? 0 : 1) - this.beamK) * (1 - Math.exp(-dt * 4));
    const on = performance.now() < this.until;
    this.k += ((on ? 1 : 0) - this.k) * (1 - Math.exp(-dt * (on ? 3 : 1.6)));
    if (!on && this.k < 0.003) this.k = 0;
    const k = this.k;
    const vis = k > 0;
    this.dots.visible = vis || amb > 0.01; // 氛围灯时也有满屋彩色光点（迪斯科球反光），球本身不降下来
    // 球降下来 / 收上去
    this.ball.position.y = THREE.MathUtils.lerp(BALL.yOff, BALL.yOn, Math.min(1, k * 1.25));
    const speed = this.level >= 2 ? 1.6 : 0.9;
    this.spin += dt * speed * k;
    this.sphere.rotation.y = this.spin * 1.4;
    this.dots.rotation.y = this.spin * 1.4;
    this.dots.position.y = k > 0.05 ? this.ball.position.y : BALL.yOn;
    if (k <= 0.05) this.dots.rotation.y = t * 0.35; // 氛围光点慢慢转
    const strobe = this.level >= 3 ? (Math.sin(t * 22) > 0.6 ? 1 : 0) : 0;
    this.ballMat.emissiveIntensity = k * (0.15 + strobe * 0.9);
    this.dotsMat.opacity = Math.max(k * 0.9, ambPulse * 0.6) * this.beamK;
    this.dotsMat.size = 0.18 + strobe * 0.08;

    const count = this.level >= 2 ? this.lamps.length : 3;
    this.lamps.forEach((L, i) => {
      const lit = vis && i < count * 2 && (i % (this.level >= 2 ? 1 : 2) === 0);
      const ambLit = i % 2 === (Math.floor(t * 0.25) % 2); // 氛围灯：每 4 秒换另一组颜色
      const amp = Math.max(lit ? k : 0, ambLit ? ambPulse * 1.1 : 0);
      L.light.intensity = amp * (this.level >= 2 ? 160 : 120) * (1 + strobe * 0.6);
      // 6 盏灯始终在场、关灯时强度为 0：灯的数量一变，three.js 要给场上所有材质换一版着色器，传送带上的徽章材质变体多，
      // 预热很难覆盖全，第一次开灯会卡 100~300ms（2026-11 实测：让灯进出场景省 6ms/帧，但首个礼物卡 130ms，不划算）
      // 光点在打印机、传送带、地板之间来回扫
      const w = t * (k > 0.05 ? speed : 0.55) * 0.9 + L.phase;
      L.light.target.position.set(this.center.x + Math.sin(w) * 5.5, 0.2 + Math.abs(Math.sin(w * 0.7)) * 3, this.center.z + 1.2 + Math.cos(w * 1.3) * 3);
      L.light.target.updateMatrixWorld();
      // 光柱：从灯头指向光斑
      L.beam.visible = amp > 0.01 && this.beamK > 0.02;
      if (!L.beam.visible) return;
      const from = L.light.position, to = L.light.target.position;
      this._dir.subVectors(to, from);
      const len = this._dir.length();
      L.beam.position.copy(from);
      L.beam.quaternion.setFromUnitVectors(this._up, this._dir.normalize());
      const r = Math.tan(L.light.angle) * len * 0.75;
      L.beam.scale.set(r, len, r);
      L.beamMat.opacity = amp * (k > 0.05 ? 0.1 : 0.16) * this.beamK; // 氛围灯光柱亮一点，看得出酒吧的光束
    });
    /** 返回压暗系数：开灯时屋里其它灯压低，彩光才显得出来 */
    return Math.max(k * (this.level >= 3 ? 0.72 : 0.58), amb * 0.45); // 氛围灯时屋里压暗一些，彩光更显
  }
}
