// 场景 + 导演：从队列取单 → 打印动画 → 传送带 / 机械臂 → 镜头 / 特效
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { createGradePass } from './grade.js';
import { PrintQueue, makeJob, durationMs, printCount } from './queue.js';
import { TIERS, COMMENT_STYLES, GIFTS, COMBO_LOOKS, COMBO_STREAK_GAP_MS, isMilestone } from './gifts.js';
import { buildBadge } from './badge.js';
import { buildRoom, buildPrinter, createSunlight, ARM_FINGER_REACH, BELT_TILE } from './scene-art.js';
import { CameraDirector, HOME_YAW_DEG, FIT, FIT_PC, scaleFit } from './camera.js';
const FACE_YAW = 0; // 徽章跟传送带方向端正摆放（斜着摆近看像没放好）
import { Fx } from './fx.js';
import { Hud, Simulator, connectFeed, playSfx, printHum, audioCtx, settings } from './ui.js';
import { Voice } from './voice.js';
import { createBgm } from './bgm.js';
import { PartyLights } from './party.js';
import { SoundWave } from './wave.js';
import { Podium, GiftRanking } from './podium.js';
import { ChallengeState, ChallengeCard } from './challenge.js';
import { WarmUp, WARM_PROMPT_MS, FILLER_GAP_MS } from './warmup.js';

const stageEl = document.getElementById('stage');
// 直播输出默认高清；仅显式指定 quality=low 时使用轻量模式。
const params = new URLSearchParams(location.search);
const liveLite = params.get('live') === '1' && params.get('quality') === 'low';
// 直播输出限帧：推流 / 直播伴侣采集都是 30 帧，多画的帧观众看不到，只会白白抢显卡；?fps=60 可改
const FPS_CAP = params.get('live') === '1' ? Number(params.get('fps')) || 30 : 0;
// 白天 / 夜晚：18:00–6:00 用夜晚背景、灯光和配乐；?time=day|night 可强制
const hour = new Date().getHours();
const NIGHT = params.get('time') ? params.get('time') === 'night' : hour >= 18 || hour < 6;
// powerPreference：双显卡的 Mac 上 Chrome 默认用省电的核显（如 Intel UHD 630），要明确要独显（如 Radeon Pro 5500M）
const renderer = new THREE.WebGLRenderer({ antialias: !liveLite, powerPreference: 'high-performance' });
// 直播输出按屏幕实际像素渲染（Retina 上 540×960 窗口 = 1080×1920），之前封顶 1.5 只有 810×1440，被直播伴侣放大后发糊；
// 预览页仍封顶 1.5 省显卡。?pr=1.5 可手动指定
const PR_CAP = Number(params.get('pr')) || (params.get('live') === '1' ? 2 : 1.5);
renderer.setPixelRatio(Math.min(devicePixelRatio, liveLite ? 1 : PR_CAP));
renderer.localClippingEnabled = true;
renderer.shadowMap.enabled = !liveLite;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
stageEl.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#d9c7ad');
scene.fog = new THREE.Fog('#d9c7ad', 30, 60);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(40, 9 / 16, 0.1, 120);
// ?layout=pc 电脑横屏 16:9（默认手机竖屏 9:16）：取景、背景板宽度跟着变，HUD 布局见 style.css html.layout-pc
const LAYOUT_PC = params.get('layout') === 'pc';
// ?safe=N：四边各留 N% 留白，取景范围同比例往中间收（和 style.css html.has-safe 的 HUD 收缩一致）
const SAFE = Math.min(15, Math.max(0, Number(params.get('safe')) || 0)) / 100;
const director = new CameraDirector(camera, { fit: scaleFit(LAYOUT_PC ? FIT_PC : FIT, 1 - 2 * SAFE) });
// 后期：泛光让发光边框、灯带、喷头有光晕
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
// 环境光遮蔽（GTAO）：缝隙、接触面、徽章底座和传送带之间的柔和暗部，画面立刻有「游戏引擎」的体积感。
// 半分辨率计算 + 降噪，再叠回全分辨率画面；?ao=0 或轻量模式关闭
const useAO = !liveLite && params.get('ao') !== '0';
const gtao = useAO ? new GTAOPass(scene, camera, 2, 2, undefined, { radius: 0.8, distanceExponent: 1.3, thickness: 1.4, scale: 1.35, samples: 12, distanceFallOff: 1, screenSpaceRadius: false }, { lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 }) : null;
if (gtao) {
  gtao.blendIntensity = 1;
  // 法线 / 深度那一遍只画实心物体：透明件（玻璃台面、光柱、光点）和镂空贴图（小熊等 png 面片）不参与，
  // 否则 png 的整块矩形会被当成实心挡板，周围算出一大片黑影、前面的东西像半透明（2026-11-21 实测）
  const skipAO = (m) => m && (m.transparent || m.alphaTest > 0);
  gtao.overrideVisibility = function () {
    const cache = this._visibilityCache;
    this.scene.traverse((o) => {
      cache.set(o, o.visible);
      // 镜面（黑玻璃倒影）也不画：它的 onBeforeRender 会顺带更新倒影，在这一遍里抓到的是法线图（台面变成一片紫色，2026-11-21 实测）
      if (o.isReflector || o.isPoints || o.isLine || o.isSprite || (o.isMesh && (Array.isArray(o.material) ? o.material.some(skipAO) : skipAO(o.material)))) o.visible = false;
    });
  };
  const fullSize = gtao.setSize.bind(gtao);
  gtao.setSize = (w, h) => fullSize(Math.max(2, Math.round(w * 0.5)), Math.max(2, Math.round(h * 0.5)));
  // 每 3 帧才重算一次遮蔽：大头是把整个场景再画一遍法线 / 深度（2026-11-21 实测 1080×1968 下约 +10ms/帧，
  // 降分辨率几乎不省）。场景大部分是静止的，中间两帧只把上一次的遮蔽结果叠上去，平均每帧约 +3.5ms
  const fullRender = gtao.render.bind(gtao);
  let aoTick = 0;
  gtao.render = function (renderer, writeBuffer, readBuffer, deltaTime, maskActive) {
    if (aoTick++ % 3 === 0) return fullRender(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
    const out = this.renderToScreen ? null : writeBuffer;
    this.copyMaterial.uniforms.tDiffuse.value = readBuffer.texture;
    this.copyMaterial.blending = THREE.NoBlending;
    this.renderPass(renderer, this.copyMaterial, out);
    this.blendMaterial.uniforms.intensity.value = this.blendIntensity;
    this.blendMaterial.uniforms.tDiffuse.value = this.pdRenderTarget.texture;
    this.renderPass(renderer, this.blendMaterial, out);
  };
  composer.addPass(gtao);
}
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.45, 1.6); // 阈值高于 1：只有 HDR 发光件（热熔层、灯带、喷头）会晕开，被照亮的白色铭牌不会
if (!liveLite) composer.addPass(bloom);
composer.addPass(new OutputPass());
// 电影感调色（对比 / 饱和 / 冷暖分离 / 暗角 / 颗粒 / 边缘色差）；?grade=0 关闭
const grade = liveLite || params.get('grade') === '0' ? null : createGradePass();
if (grade) composer.addPass(grade);
function resize() {
  const w = stageEl.clientWidth, h = stageEl.clientHeight;
  renderer.setSize(w, h, false);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(w, h);
  if (!liveLite) bloom.setSize(w * 0.5, h * 0.5); // 泛光用半分辨率
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stageEl);
// 校准标记中间显示画面实际像素和比例：直播伴侣的画布应该和它一致（手机 1080×1920，电脑 1920×1080）
if (params.get('guides') === '1') {
  const info = document.querySelector('#guides .info');
  const showInfo = () => {
    const dpr = window.devicePixelRatio || 1, w = Math.round(stageEl.clientWidth * dpr), h = Math.round(stageEl.clientHeight * dpr);
    info.textContent = `画面 ${w}×${h}\n${LAYOUT_PC ? '电脑横屏 16:9' : '手机竖屏 9:16'}${SAFE ? ` · 留白 ${SAFE * 100}%` : ''}\n四个角标都看得见 = 没被裁`;
  };
  new ResizeObserver(showInfo).observe(stageEl);
  showInfo();
}
resize();

// ---------- 灯光：左上窗户进来的暖光 ----------
// 室内漫反射（天光 + 地板反弹），不投影，只托底
const hemi = new THREE.HemisphereLight('#fff1dc', '#7a5a3c', 0.55);
scene.add(hemi);
// 夜晚落地灯：只在夜晚场景里在场（白天不放进来：强度为 0 的灯照样让每个像素多算一遍）
const nightLamp = new THREE.PointLight('#ffb766', 0, 22, 1.6);
nightLamp.visible = NIGHT;
nightLamp.position.set(7, 6.5, 3);
scene.add(nightLamp);
// 主光：窗外的太阳，只有穿过窗洞的光照进来（见 scene-art.js createSunlight）
const sunlight = createSunlight(scene);
const fill = new THREE.DirectionalLight('#dfe8ff', 0.35); // 正面补光（窗光的墙面反射），不投影
// 背光：从后上方勾出打印机和徽章的轮廓
const rim = new THREE.DirectionalLight('#fff1dc', 0.9);
rim.position.set(6, 9, -10);
scene.add(rim);
// 喷头灯：打印时亮起，照亮正在长出来的徽章
const nozzleLight = new THREE.PointLight('#ffb45a', 0, 4.5, 1.6);
scene.add(nozzleLight);
fill.position.set(8, 6, 12);
scene.add(fill);
const spot = new THREE.SpotLight('#fff3d1', 0, 30, 0.3, 0.6, 1.2);
// 暗场聚光一直在场（平时强度 0）：灯的数量不变，大礼物暗场时不会因为重新编译着色器卡一下
spot.position.set(-0.5, 11, 6);
scene.add(spot, spot.target);

// ---------- 美术 ----------
const P = new THREE.Vector3(0, 0.55, -0.25); // 徽章底部与玻璃打印台面齐平
const BELT_Y = 0.45, BELT_Z = 3.25; // 传送带：在打印机前方单独一条，徽章站在带面上
const { bear } = buildRoom(scene, { onWindow: sunlight.setWindow, night: NIGHT, wide: LAYOUT_PC, onBackdrop: (info) => info.night && applyNightLights() });
// 夜晚：窗外换成冷色月光，屋里靠一盏暖色落地灯
function applyNightLights() {
  sunlight.sun.color.set('#a9bfff');
  lightBase.sun = 1.4;
  hemi.color.set('#ffd9a8');
  hemi.groundColor.set('#3a2a20');
  lightBase.hemi = 0.45;
  rim.color.set('#ffcf8f');
  applyPartyDim(0);
  nightLamp.visible = true;
  nightLamp.intensity = 30;
  scene.background.set('#2a2230');
}
const printer = buildPrinter(scene, P, { reflect: !liveLite && params.get('mirror') !== '0' }); // ?mirror=0 关掉黑玻璃台面的实时倒影（约省 4ms/帧）
// 酒吧五彩灯：礼物触发（档位见 gifts.js TIERS.party）。开灯时屋里其它灯压暗，彩光才显得出来
const party = new PartyLights(scene, { center: new THREE.Vector3(P.x, 1.5, P.z) });
// 常驻氛围灯：平时也有彩灯跟着音乐拍子扫（酒吧氛围）；?lights=0 关掉，配乐关掉时也不开
party.ambient = params.get('lights') === '0' || params.get('bgm') === '0' ? 0 : 0.6;
const lightBase = { hemi: hemi.intensity, sun: sunlight.sun.intensity, fill: fill.intensity, rim: rim.intensity };
function applyPartyDim(d) {
  hemi.intensity = lightBase.hemi * (1 - d);
  sunlight.sun.intensity = lightBase.sun * Math.max(0, 1 - d * 1.2);
  fill.intensity = lightBase.fill * (1 - d);
  rim.intensity = lightBase.rim * (1 - d * 0.5);
  scene.userData.backdrop?.material.color.setScalar(1 - d * 0.9);
}
const { gantry, carriage, fan, led, TIP_OFFSET, beltMap, arm } = printer;
// 画面最底部平铺的声波线：跟着背景音乐跳。?wave=0 关掉
const wave = params.get('wave') === '0' ? null : new SoundWave(document.getElementById('stage')); // 挂在 #stage 上：边缘留白时声波线仍铺满整个画面宽度

// ---------- 状态 ----------
// ?cooldown=秒：同一位观众两次免费打印的最短间隔（默认 15 秒：互动后很快又能打印，观众才觉得「有反应」；60 秒时再点赞只飘 +1）；单人测试时可设 0
const cooldownSec = params.has('cooldown') ? Math.max(0, Number(params.get('cooldown')) || 0) : 15;
const queue = new PrintQueue({ freeCooldownMs: cooldownSec * 1000 });
const hud = new Hud(document.getElementById('hud'));
const fx = new Fx({ scene, renderer, spot, led });
const shelf = []; // 传送带上的徽章（0 号是最新放上去的）
let printed = 0;
let cur = null;
let lastBusy = performance.now();

// ---------- 今天给观众打了多少张（不算主播示范牌、系统纪念牌）：小屏「已经打印」和里程碑纪念款都用它 ----------
const COUNT_KEY = `live-print-count-${new Date().toISOString().slice(0, 10)}`;
let viewerPrints = 0;
try {
  viewerPrints = Number(localStorage.getItem(COUNT_KEY)) || 0;
} catch {
  /* 无痕模式等：从 0 开始 */
}
const isViewerJob = (job) => job.giftId !== 'idle' && !job.gift.system && !job.warmCrowd && !job.user.sim; // 暖场观众、模拟器 / 控制台测试观众都不算（不计入「已经打印」和纪念款）
/** 这单的第几张（从 0 起）会是里程碑；没有返回 -1 */
function milestoneIndexIn(job, n) {
  if (!isViewerJob(job)) return -1;
  for (let k = 1; k <= n; k++) if (isMilestone(viewerPrints + k)) return k - 1;
  return -1;
}

// ---------- 暖场：没人互动时小熊和 LED 播报实时数据、镜头巡游、机械臂巡检 ----------
const warm = new WarmUp();
/** 队列空了不再打填充牌：传送带表面印着「虚位以待」，空着的皮带慢慢转，字跟着走（scene-art.js beltTex） */
const isFiller = (job) => job.giftId === 'idle' || job.warmCrowd;
function makeIdleJob() {
  return null;
}
/** 下一张纪念款是第几张 */
function nextMilestone() {
  for (let n = viewerPrints + 1; n < viewerPrints + 2000; n++) if (isMilestone(n)) return n;
  return null;
}
const warmStats = () => ({ printed: viewerPrints, energy: hud.energy, energyMax: hud.energyMax, nextMilestone: nextMilestone(), top: ranking.top(1)[0]?.user.name || null });

// ---------- 传送带：按需步进。每放一张就往前送「徽章宽 + 小缝」，送到位即停，徽章紧挨着排 ----------
const BELT_SLOW = 0.08; // 平时一直缓慢运转的速度（单位/秒）
const BELT_IDLE = 0.3; // 没人排队时的速度：「虚位以待」字样缓缓流过（约 19 秒走完一个字样的长度）
const GAP = 0.1; // 徽章之间的缝
const BELT_END = 20; // 走到这里就移除
const dropXFor = (w) => P.x + 1.0 + w / 2; // 放料位：靠传送带起点，紧挨打印位前方
let beltSpeed = 0.08;
function nearestOnBelt() {
  let n = null;
  for (const b of shelf) if (!b.carried && (!n || b.group.position.x < n.group.position.x)) n = b;
  return n;
}
/** 还要往前送多少，才能在放料位放下宽 w 的徽章 */
function beltDeficit(w) {
  const n = nearestOnBelt();
  if (!n) return 0;
  return Math.max(0, dropXFor(w) + w / 2 + GAP - (n.group.position.x - n.width / 2));
}
/** 放料位还差多少才让得开（可为负，表示已经让开了） */
function beltNeed(w) {
  const n = nearestOnBelt();
  if (!n) return -1;
  return dropXFor(w) + w / 2 + GAP - (n.group.position.x - n.width / 2);
}
/** 距离机械臂到达放料位上方还有多少秒，以及要放的那张有多宽 */
function nextDrop(now) {
  if (armTask && !armTask.dropped) {
    return { t: Math.max(0.05, ((PICK_DROP_U - (armTask.u ?? 0)) * armTask.ms) / 1000), w: armTask.b.width, ms: armTask.ms };
  }
  if (cur?.badge && !cur.badge.carried) {
    const el = now - cur.phaseT0;
    let t = PICK_DROP_U * cur.pickMs;
    if (cur.phase === 'print') t += Math.max(0, cur.printMs - el) + (cur.i === cur.n - 1 ? cur.holdMs : 0);
    else if (cur.phase === 'hold') t += Math.max(0, cur.holdMs - el);
    return { t: Math.max(0.05, t / 1000), w: cur.badge.width, ms: cur.pickMs };
  }
  return null;
}
function stepBelt(dt, now) {
  // 打印和传送接上：按「机械臂还有多久到放料位上方」和「放料位还差多少才让得开」实时算速度，
  // 机械臂到的那一刻刚好让开，不悬停、不突然加速。有任务时缓慢运转，没有打印就平滑停下。
  const idle = !cur && !armTask && queue.size() === 0;
  let target = idle ? BELT_IDLE : BELT_SLOW; // 没有打印任务也慢慢转：皮带上印的「虚位以待」跟着走，空皮带不显得是停机了
  const lowering = armTask && armTask.dropped && !armTask.released; // 正在往下放：保持速度不变，和提前量一致
  const d = lowering ? null : nextDrop(now);
  if (lowering) target = beltSpeed;
  else if (d) {
    const lead = (0.86 - PICK_DROP_U) * d.ms / 1000; // 悬停到松手这段时间皮带也在走
    const need = beltNeed(d.w);
    if (need > 0) target = THREE.MathUtils.clamp(need / (d.t + lead), BELT_SLOW, 1.4);
  }
  beltSpeed += (target - beltSpeed) * (1 - Math.exp(-dt * 2.5)); // 平滑变速
  const move = beltSpeed * dt;
  for (let i = shelf.length - 1; i >= 0; i--) {
    const b = shelf[i];
    if (b.carried) continue;
    b.group.position.x += move;
    if (b.group.position.x > BELT_END) {
      scene.remove(b.group);
      b.dispose();
      shelf.splice(i, 1);
    }
  }
  beltMap.offset.x -= move / BELT_TILE; // 皮带纹理跟着走（一个重复单位 BELT_TILE 长，印一组「虚位以待」）
}

function startJob(job, now) {
  job.style ||= styleMemory.get(job.user.id); // 评论口令选过的款式，之后的徽章都用它
  const tier = TIERS[job.tier];
  const n = printCount(job);
  // 打印等待时间（收到互动 → 开始打印）记进场次记录，复盘「打印慢」用；模拟器 / 测试观众不记
  if (isViewerJob(job)) {
    fetch('/api/printed', { method: 'POST', headers: { 'content-type': 'application/json' }, keepalive: true, body: JSON.stringify({ name: job.user.name, giftId: job.giftId, waitMs: Date.now() - job.createdAt, queue: queue.size() }) }).catch(() => {});
  }
  const busy = queue.size() >= 3; // 排队的人多：免费单机械臂也加快，让后面的人少等
  const pickMs = job.tier === 0 ? (busy ? 720 : 950) : n > 1 ? 1100 : 1500; // 机械臂夹取一张的时长（多张连打时加快，免得打印干等）
  const liftMs = pickMs * PICK_RELEASE_U; // 夹离打印位就能开始下一张
  let total = durationMs(job, queue.size());
  const msIdx = milestoneIndexIn(job, n);
  if (msIdx >= 0 && job.tier === 0) total = Math.max(total, 6500); // 纪念款放慢一点，给特写和全场提示留时间
  let avail = total - n * liftMs;
  if (avail < n * 550) {
    avail = n * 550;
    total = avail + n * liftMs;
  }
  const printMs = (avail * (job.tier === 0 ? 0.88 : 0.65)) / n;
  const holdMs = Math.max(0, avail - n * printMs);
  cur = { job, tier, total, n, i: 0, printMs, pickMs, holdMs, t0: now, phase: 'print', phaseT0: now, badge: null, shotBadge: null, msIdx };
  spawnBadge();
  fx.begin(job, tier, total / 1000, P);
  hud.setPrinting(job.user.name);
  if (tier.sfx) playSfx(tier.sfx);
  if (job.tier >= 1) bgm.duck(tier.seconds + 1); // 礼物特效期间压低配乐，音效更突出
  if (tier.party) party.on(tier.party.seconds, tier.party.level);
  if (job.tier >= 1 && job.giftId !== 'energy') bear.react('gift');
  if (tier.thanks && !job.gift.system) hud.thanks(job);
  if (job.paid && !job.gift.system) say(job.tier >= 4 ? 'gift_big' : job.tier >= 3 ? 'gift_mid' : 'gift_small'); // 甜美道谢（不念名字）
}

function spawnBadge() {
  let milestone = 0;
  if (isViewerJob(cur.job)) {
    viewerPrints++;
    try {
      localStorage.setItem(COUNT_KEY, String(viewerPrints));
    } catch {
      /* 存不了就只记本页 */
    }
    if (isMilestone(viewerPrints)) milestone = viewerPrints;
  }
  const b = buildBadge(cur.job, { milestone });
  b.milestone = milestone;
  if (milestone) celebrateMilestone(milestone, cur.job.user);
  b.group.position.copy(P);
  b.group.rotation.y = 0; // 打印时正对前方（礼物特写从左前方拍）；夹去传送带的途中再转向全景镜头
  b.setProgress(0);
  scene.add(b.group);
  cur.badge = cur.shotBadge = b;
}

// ---------- 机械臂夹取（独立于打印任务，流水线并行） ----------
// 张开 → 下降 → 夹紧 → 抬起离开打印位（此刻下一张就开始打印）→ 平移 → 等皮带送到位 → 放下 → 松开 → 退回
const ease = (t) => t * t * (3 - 2 * t);
const PICK_RELEASE_U = 0.5; // 徽章已抬离打印位的进度点
const PICK_DROP_U = 0.66; // 到放料位上方、准备放下的进度点
let armTask = null;
function beginPick(b, ms, now) {
  armShow = null; // 巡检让位：从当前姿态直接去夹
  shelf.unshift(b);
  b.carried = true; // 皮带不再带它，位置跟着夹爪
  const dropX = dropXFor(b.width);
  const topP = P.y + b.gripY + ARM_FINGER_REACH; // 在打印平台上夹住圆牌顶边时的手腕高度
  const topD = BELT_Y + b.gripY + ARM_FINGER_REACH; // 放到传送带上时的手腕高度
  const lift = b.height > 3.2 ? 0.55 : 0.8; // 大徽章抬低一点，保证够得着
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  armTask = {
    b, ms, t0: now, dropX, dropped: false,
    frames: [
      { u: 0.0, p: arm.cur.clone(), g: 0 },
      { u: 0.16, p: V(P.x, topP + 0.8, P.z), g: 0 },
      { u: 0.27, p: V(P.x, topP, P.z), g: 0 },
      { u: 0.34, p: V(P.x, topP, P.z), g: 1 },
      { u: 0.5, p: V(P.x, topP + lift, P.z + 0.6), g: 1 }, // 抬离平台（此刻下一张开打）
      { u: 0.66, p: V(dropX, topD + lift, BELT_Z), g: 1 }, // 往前送到传送带上方
      { u: 0.8, p: V(dropX, topD, BELT_Z), g: 1 },
      { u: 0.88, p: V(dropX, topD, BELT_Z), g: 0 },
      { u: 1.0, p: V(dropX - 0.4, topD + 1.1, BELT_Z - 0.4), g: 0 },
    ],
    attach: [0.34, 0.86],
  };
}
// ---------- 机械臂巡检：空闲时去传送带上点一点最近的徽章（徽章闪一下），再抬手挥两下回待机位 ----------
// 每 20 秒在两张之间的空档做一次（填充牌会等它）；真实观众来了照常开打，要夹徽章（beginPick）时巡检立刻让位，从当前姿态接着去夹。
const ARM_SHOW_EVERY_MS = 20000;
const ARM_SHOW_MS = 7000;
let armShow = null;
let lastArmShow = performance.now();
function maybeArmShow(now) {
  if (cur || queue.size() || now - lastArmShow < ARM_SHOW_EVERY_MS) return; // 两张之间的空档开始，填充牌等它做完
  lastArmShow = now;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const H = arm.home;
  const b = nearestOnBelt();
  const frames = [{ u: 0, p: arm.cur.clone(), g: 0 }];
  let tapAt = [];
  if (b) {
    const bx = b.group.position.x;
    const topD = BELT_Y + b.gripY + ARM_FINGER_REACH; // 指尖碰到徽章顶边时的手腕高度
    frames.push(
      { u: 0.16, p: V(bx, topD + 0.9, BELT_Z), g: 0 },
      { u: 0.26, p: V(bx, topD + 0.18, BELT_Z), g: 0 },
      { u: 0.31, p: V(bx, topD + 0.18, BELT_Z), g: 0.55 },
      { u: 0.36, p: V(bx, topD + 0.18, BELT_Z), g: 0 },
      { u: 0.41, p: V(bx, topD + 0.18, BELT_Z), g: 0.55 },
      { u: 0.5, p: V(bx, topD + 1.0, BELT_Z), g: 0 },
    );
    tapAt = [0.31, 0.41];
  }
  const wx = H.x + 0.9, wy = H.y + 0.7, wz = H.z + 0.4; // 挥手位置：待机位稍高稍前，正对全景镜头
  frames.push(
    { u: 0.6, p: V(wx - 0.5, wy, wz), g: 0 },
    { u: 0.67, p: V(wx + 0.5, wy + 0.25, wz), g: 0.6 },
    { u: 0.74, p: V(wx - 0.5, wy, wz), g: 0 },
    { u: 0.81, p: V(wx + 0.5, wy + 0.25, wz), g: 0.6 },
    { u: 1, p: H.clone(), g: 0 },
  );
  armShow = { t0: now, frames, b, tapAt, tapped: 0 };
}
function stepArmShow(now) {
  const S = armShow;
  const u = Math.min(1, (now - S.t0) / ARM_SHOW_MS);
  let k = 1;
  while (k < S.frames.length - 1 && u > S.frames[k].u) k++;
  const f0 = S.frames[k - 1], f1 = S.frames[k];
  const e = ease(THREE.MathUtils.clamp((u - f0.u) / (f1.u - f0.u), 0, 1));
  tmpP.lerpVectors(f0.p, f1.p, e);
  arm.pose(tmpP, f0.g + (f1.g - f0.g) * e);
  // 碰到徽章的那一下：徽章扫一道光
  if (S.b && S.tapped < S.tapAt.length && u >= S.tapAt[S.tapped]) {
    S.tapped++;
    if (S.b.group.parent) S.b.polish();
  }
  if (u >= 1) armShow = null;
}

const tmpP = new THREE.Vector3();
function stepArmTask(now) {
  const T = armTask;
  let u = Math.min(1, (now - T.t0) / T.ms);
  // 放下前，皮带没送到位就悬停等待（和帧率无关）
  if (!T.dropped && u >= PICK_DROP_U) {
    // 提前量：从悬停到松手（u 0.66 → 0.88）这段时间皮带还会往前走，要算进去，松手那一刻缝才正好是 GAP
    const lead = beltSpeed * ((T.attach[1] - PICK_DROP_U) * T.ms) / 1000;
    if (beltDeficit(T.b.width) - lead <= 0.001) T.dropped = true;
    else {
      u = PICK_DROP_U;
      T.t0 = now - PICK_DROP_U * T.ms;
    }
  }
  const { b, frames, attach } = T;
  let k = 1;
  while (k < frames.length - 1 && u > frames[k].u) k++;
  const f0 = frames[k - 1], f1 = frames[k];
  const t = ease(THREE.MathUtils.clamp((u - f0.u) / (f1.u - f0.u), 0, 1));
  tmpP.lerpVectors(f0.p, f1.p, t);
  arm.pose(tmpP, f0.g + (f1.g - f0.g) * t);
  if (u >= attach[0] && u < attach[1]) {
    b.group.position.set(tmpP.x, tmpP.y - ARM_FINGER_REACH - b.gripY, tmpP.z); // 挂在指尖下
    b.group.rotation.y = FACE_YAW * ease(THREE.MathUtils.clamp((u - 0.4) / 0.35, 0, 1)); // 搬运途中转向全景镜头
    b.group.rotation.z = Math.sin(u * 40) * 0.015 * (u < 0.7 ? 1 : 0);
  }
  T.u = u;
  // 松手那一刻就交给皮带带走；按前一张的实际位置再校正一次，保证至少留出 GAP，绝不重叠
  if (!T.released && u >= attach[1]) {
    T.released = true;
    const n = nearestOnBelt();
    const maxX = n ? n.group.position.x - n.width / 2 - GAP - b.width / 2 : Infinity;
    b.group.rotation.z = 0;
    b.group.rotation.y = FACE_YAW;
    b.group.position.set(Math.min(T.dropX, maxX), BELT_Y, BELT_Z);
    b.carried = false;
  }
  if (u >= 1) armTask = null; // 机械臂退回完毕
}

// ---------- 掰支撑：支撑件往两侧和镜头方向弹开、翻转、落到传送带下、渐隐 ----------
const debris = [];
function popSupports(b) {
  const { parts, material } = b.popSupports(scene);
  if (!parts.length) return;
  const center = new THREE.Vector3();
  for (const m of parts) {
    const side = Math.sign(m.position.x - b.group.position.x) || 1;
    debris.push({
      m, material, life: 1.1,
      v: new THREE.Vector3(side * (0.6 + Math.random() * 1.2), 1.2 + Math.random() * 1.4, 0.8 + Math.random() * 1.2),
      w: new THREE.Vector3((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 9),
    });
    center.add(m.position);
  }
  center.divideScalar(parts.length);
  fx.dust(center, 36);
  playSfx('snap');
}
function stepDebris(dt) {
  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i];
    d.life -= dt;
    d.v.y -= 9 * dt;
    d.m.position.addScaledVector(d.v, dt);
    d.m.rotation.x += d.w.x * dt;
    d.m.rotation.y += d.w.y * dt;
    d.m.rotation.z += d.w.z * dt;
    d.material.opacity = Math.min(1, Math.max(0, d.life / 0.5));
    if (d.life <= 0) {
      d.m.removeFromParent();
      d.m.geometry.dispose();
      debris.splice(i, 1);
    }
  }
}

function stepJob(now) {
  // 真实观众插队：填充牌打到一半来了真实观众，这张加速收尾（最多再 0.4 秒），马上轮到真实观众
  if (!cur.rushed && isFiller(cur.job) && queue.size() > 0) {
    cur.rushed = true;
    const el0 = now - cur.phaseT0;
    if (cur.phase === 'print') cur.printMs = Math.min(cur.printMs, el0 + 400);
    cur.holdMs = Math.min(cur.holdMs, cur.phase === 'hold' ? el0 : 0);
  }
  const el = now - cur.phaseT0;
  if (cur.phase === 'print') {
    cur.badge.setProgress(Math.min(1, el / cur.printMs));
    if (el >= cur.printMs) {
      cur.badge.finish();
      popSupports(cur.badge);
      printed++;
      if (cur.job.tier >= 3) director.shake(0.12);
      cur.phase = cur.i === cur.n - 1 ? 'hold' : 'pick';
      cur.phaseT0 = now;
    }
  } else if (cur.phase === 'hold' && el >= cur.holdMs) {
    cur.phase = 'pick';
    cur.phaseT0 = now;
  }
  if (cur.phase === 'pick') {
    if (cur.badge && !cur.badge.carried) {
      if (armTask) return; // 机械臂还在送上一张，等它空出来
      beginPick(cur.badge, cur.pickMs, now);
    }
    // 徽章一抬离打印位，就开始下一张（机械臂继续送它去传送带）
    if (armTask && armTask.b === cur.badge && (armTask.u ?? 0) < PICK_RELEASE_U) return;
    cur.badge = null;
    cur.i++;
    if (cur.i < cur.n) {
      cur.phase = 'print';
      cur.phaseT0 = now;
      spawnBadge();
    } else {
      cur = null;
      hud.setPrinting(null);
    }
  }
}

// ---------- 镜头：默认始终是打印机全貌；礼物单按档位推近 ----------
const shotFocus = new THREE.Vector3();
const TOUR_A = new THREE.Vector3(), TOUR_B = new THREE.Vector3(4.5, 1.6, 3.25);
function chooseShot(now) {
  const cam = cur?.shotBadge?.milestone ? 'push_in' : cur?.tier.camera; // 纪念款也给特写
  if (!cur || cam === 'none') {
    if (warm.active) return { mode: 'tour', t: warm.seconds(), a: TOUR_A.copy(podium.group.position).setY(1.4), b: TOUR_B };
    return { mode: 'home' };
  }
  const lastOut = cur.i === cur.n - 1 && cur.phase === 'pick';
  if (lastOut || now - cur.t0 > cur.total - 700) return { mode: 'home' };
  const b = cur.shotBadge;
  shotFocus.set(P.x, P.y + b.height * 0.5, P.z);
  return { mode: cam, focus: shotFocus, frameW: b.width * 1.2, frameH: b.height * 1.12, progress: (now - cur.t0) / cur.total };
}

// ---------- 事件入口 ----------
// ---------- 榜一展示台：今日送礼积分前三名站在领奖台上，换榜一时全场提示 ----------
const podium = new Podium(scene, { position: new THREE.Vector3(1.3, 0, 7.0), rotationY: 0.45, scale: 1.12 }); // 画面左下方的地板上
const ranking = new GiftRanking();
let topId = ranking.top(1)[0]?.user.id ?? null;
podium.set(ranking.top(3));
function addGiftScore(ev) {
  const g = GIFTS[ev.giftId];
  if (!g || !(g.tier > 0) || g.system) return;
  const unit = ev.value > 0 ? ev.value : g.value; // 插件 / 开放平台带了真实单价就用真实的，否则用 gifts.js 的默认分值
  if (!unit) return;
  ranking.add(ev.user, Math.round(unit * Math.max(1, ev.count | 0) * 10) / 10);
  const top = ranking.top(3);
  podium.set(top);
  if (top[0] && top[0].user.id !== topId) {
    topId = top[0].user.id;
    podium.pulse();
    ledBannerUntil = performance.now() + 4500;
    ledBannerText = `新榜一：${top[0].user.name}`;
    hud.floatText(`👑 新榜一 ${top[0].user.name}`);
    playSfx('chime');
    say('new_top');
  }
}

// ---------- 连击外观升级：同一人连续送礼越多，徽章越华丽（翅膀 → 光环 → 金色 → 彩虹） ----------
const streaks = new Map(); // userId → { n, last }
function addCombo(ev) {
  const g = GIFTS[ev.giftId];
  if (!g || !(g.tier > 0) || g.system) return 0;
  const now = Date.now();
  let st = streaks.get(ev.user.id);
  if (!st || now - st.last > COMBO_STREAK_GAP_MS) st = { n: 0, last: now };
  const before = st.n;
  st.n += Math.max(1, ev.count | 0);
  st.last = now;
  streaks.set(ev.user.id, st);
  // 跨过门槛就全场提示：飘字 + 提示音
  const up = COMBO_LOOKS.filter((l) => before < l.min && st.n >= l.min).pop();
  if (up) {
    hud.floatText(`🔥 ${ev.user.name} ${st.n}连击 · 解锁${up.name}`);
    playSfx('chime');
    say('combo');
  }
  if (streaks.size > 2000) for (const [k, v] of streaks) if (now - v.last > COMBO_STREAK_GAP_MS) streaks.delete(k);
  return st.n;
}

// 评论口令换款式：记住每位观众选的款（本场有效）
const styleMemory = new Map();
function onEvent(ev) {
  warm.touch(); // 有人互动，退出暖场
  // 进场欢迎：插件标了 entered 的真实进场（普通评论也走 enter 单，不弹），模拟器 / 测试按钮的「进场」也弹
  if (ev.giftId === 'enter' && (ev.entered || ev.user?.sim)) hud.welcome(ev.user);
  if (ev.giftId === 'commentStyle') {
    if (!COMMENT_STYLES[ev.style]) return { status: 'unknown' };
    styleMemory.set(ev.user.id, ev.style);
    hud.floatText(`${COMMENT_STYLES[ev.style].label} ✓`); // 只飘固定款式名，不显示评论原文
  }
  // 准入规则：评论原文未经平台书面认可不得上屏，所以只飘固定口令，不显示评论内容
  if (ev.giftId === 'comment666') hud.floatText('666');
  // 准入规则：点赞 / 评论 / 礼物都必须有对应效果。点赞全部计入能量条
  if (ev.giftId === 'like') hud.addLikes(Math.max(1, ev.count | 0));
  const r = queue.push(ev);
  if (r.status === 'new' || r.status === 'merged') {
    addGiftScore(ev);
    if (r.job?.paid) r.job.combo = addCombo(ev); // 连击个数跟着这张单走，打印时按它加料
  }
  const gdef = GIFTS[ev.giftId];
  if (r.status !== 'unknown') challenge.record({ ...ev, paid: !!gdef && gdef.tier > 0 && !gdef.system });
  // 免费单冷却期内的评论 / 互动也给即时反馈，不出现"互动了没反应"
  if (r.status === 'cooldown' && ev.giftId !== 'like') hud.floatText('+1');
  // 互动人声：进场 / 点赞 / 评论 / 粉丝团 / 关注 / 分享都有一句回应（不念名字；voice.js 按优先级和间隔去重）
  if (r.status !== 'unknown') {
    const line = ev.giftId === 'enter' ? (ev.entered || ev.user?.sim ? 'welcome' : null) : { like: 'like', comment666: 'comment666', commentStyle: 'style', follow: 'fansclub', guanzhu: 'guanzhu', share: 'share' }[ev.giftId];
    if (line) say(line);
  }
  sim.log(ev, r.status);
  hud.setQueue(queue.size());
  return r;
}
const sim = new Simulator(document.getElementById('sim'), onEvent);
// 在线演示（GitHub Pages 或网址带 ?demo）：没有服务端，自动模拟观众互动
const DEMO = params.has('demo') || /\.github\.io$/.test(location.hostname);
if (DEMO) sim.startDemo();
else connectFeed(onEvent, (s) => sim.setFeedStatus(s));
const launchToken = new URLSearchParams(location.search).get('token');
if (launchToken) {
  fetch('/api/session/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: launchToken }) })
    .then((r) => r.json())
    .then((s) => sim.setFeedStatus(s.roomId ? `直播间 ${s.roomId}` : `启动失败：${s.error}`))
    .catch((e) => sim.setFeedStatus(`启动失败：${e.message}`));
}
hud.renderRules();

// ---------- 开场预置：传送带上先摆好一排做好的徽章（各种款式 / 连击外观），开播时画面不空 ----------
// 只是摆在传送带上的展示件：不进排队、不算今日张数、不进礼物榜。网址加 ?preset=0 关闭。
const PRESET = [
  // 头像 6–13：6 橘猫 7 火锅 8 海边日落背影 9 男生自拍 10 卡通女孩 11 柯基 12 咖啡蛋糕 13 雪山大叔
  { name: '橘子汽水', av: 6, gift: 'like', count: 36 },
  { name: '晚风不及你', av: 8, gift: 'commentStyle', style: 'ears' },
  { name: '山海不渝', av: 13, gift: 'xiaoxinxin', count: 12, combo: 12 },
  { name: '奶茶三分糖', av: 12, gift: 'comment666' },
  { name: '月亮邮递员', av: 10, gift: 'coin5', count: 1, combo: 3 },
  { name: '今天也要加油鸭', av: 9, gift: 'commentStyle', style: 'gold' },
  { name: '芝士就是力量', gift: 'enter' }, // 不带头像：用卡通默认头像，和没拿到头像的真实观众一样
];
function seedBelt() {
  // 第一张从放料位开始排：真的打印来了，传送带会先往前送出一个空位再放，看起来就是流水线在走
  let x = dropXFor(2.4) - 1.2;
  for (const [i, p] of PRESET.entries()) {
    const job = makeJob({ id: `__preset${i}`, name: p.name, avatar: p.av == null ? undefined : `assets/demo-avatars/${p.av}.jpg`, level: 1 + (i % 4) }, p.gift, p.count || 1);
    if (p.style) job.style = p.style;
    if (p.combo) job.combo = p.combo;
    const b = buildBadge(job);
    b.finish();
    for (const m of b.popSupports(scene).parts) {
      m.removeFromParent();
      m.geometry.dispose();
    }
    b.updateShine(performance.now() + 1e5); // 跳过出炉扫光
    x += b.width / 2;
    b.group.position.set(x, BELT_Y, BELT_Z);
    b.group.rotation.y = FACE_YAW;
    x += b.width / 2 + GAP + 0.25;
    scene.add(b.group);
    shelf.push(b);
    if (x > BELT_END - 2) break;
  }
}

// ---------- 着色器预热：启动时把会出现的材质组合 × 五彩灯开 / 关都编译好，打印和开灯过程中不再卡顿 ----------
// 样品徽章放在地板下面（镜头和阴影都看不到），一直留着，让编译好的着色器不被回收。
// 在第 3 帧里做（不在启动时）：前两帧 three.js 还没整理好灯光状态，那时编出来的阴影着色器和之后对不上。
// 和那一帧的正常渲染在同一个回调里，样品不会闪现在画面上。
let prewarmed = false;
function prewarmShaders() {
  prewarmed = true;
  // [礼物, 款式, 连击数, 纪念款张数]：覆盖普通 / 礼物各档 / 评论款式 / 连击满级 / 暖场示例牌 / 里程碑纪念款
  const samples = [
    ['like'], ['xiaoxinxin'], ['coin5'], ['coin100'],
    ['commentStyle', 'gold'], ['commentStyle', 'ears'], ['xiaoxinxin', null, 70],
    ['idle'], ['idle', 'ears'], ['idle', 'gold'], ['idle', null, 10], ['idle', null, 66], // 暖场示例牌
    ['like', null, 0, 520], ['xiaoxinxin', null, 0, 1000], ['commentStyle', 'ears', 0, 100], // 纪念款（免费 / 礼物 / 带款式）
  ];
  const warm = samples.map(([id, style, combo, milestone], i) => {
    const job = makeJob({ id: `__warm${i}`, name: '预热', note: id === 'idle' && (style || combo) ? '示例' : undefined }, id);
    if (style) job.style = style;
    if (combo) job.combo = combo;
    const b = buildBadge(job, { milestone });
    // 预热时临时摆在打印台上（在阴影范围内，阴影 / 倒影用到的着色器也一起编好），预热完挪走
    b.group.position.set(P.x - 3 + (i % 7), P.y, P.z - 0.4 * Math.floor(i / 7));
    b.setProgress(0.5);
    // 预热时镜头还没就位（第一帧之前），关掉视锥裁剪，保证每个样品都真的画一遍
    b.group.traverse((o) => (o.frustumCulled = false));
    scene.add(b.group);
    return b;
  });
  // 必须走正式渲染流程（composer → 离屏缓冲），直接 renderer.compile 编的是「画到屏幕」的版本，直播时用不上
  // 每个状态画 3 帧：第一帧 three.js 先画阴影后才整理灯光，编出来的版本和之后的帧不一样
  // 预热期间整个场景都不做视锥裁剪：礼物特写 / 镜头巡游会拍到开场镜头外的东西（领奖台、窗台、绿植…），
  // 它们在「开着五彩灯 / 暗场聚光」时的着色器也要提前编好，否则第一次送礼镜头一转过去就卡 100~300ms
  const culled = [];
  scene.traverse((o) => {
    if (o.frustumCulled) {
      o.frustumCulled = false;
      culled.push(o);
    }
  });
  // 五彩灯的光柱 / 光点开、关各画一遍（灯本身一直在场，灯的数量不变）
  const render = () => {
    for (const lit of [true, false]) {
      party.setLit(lit);
      for (let k = 0; k < 3; k++) composer.render();
    }
  };
  render(); // 打印中（热熔层）+ 五彩灯光柱
  for (const b of warm) b.finish();
  render(); // 打印完成（扫光）
  // 掰支撑：支撑件变成半透明并挂到场景上，也是一种新材质组合
  const debrisParts = warm.flatMap((b) => b.popSupports(scene).parts);
  render();
  for (const o of culled) o.frustumCulled = true;
  // 样品隐藏起来（不画、不投影），但材质不销毁：编好的着色器留在缓存里，之后同样的组合直接用。
  // 原来是挪到地板下照样每帧画，15 张样品 + 支撑件多出约 300 次绘制
  for (const b of warm) b.group.visible = false;
  for (const m of debrisParts) m.visible = false;
}

// ---------- 限时挑战：每 4 分钟自动发起一个全场目标，倒计时内达成就庆祝 + 打印巨型纪念牌 ----------
// ?challenge=0 关闭自动发起；模拟器面板「⏱ 限时挑战」按钮可手动发起
const challenge = new ChallengeState();
const challengeCard = new ChallengeCard(document.getElementById('hud'));
challenge.endedAt = Date.now() - 3 * 60 * 1000; // 开播 1 分钟后发起第一个（先攒一点热度好定目标）
function startChallenge(kind) {
  if (challenge.active && !challenge.active.done) return;
  const a = challenge.start(kind);
  challengeCard.show(a);
  playSfx('chime');
  say('challenge_start');
  ledBannerUntil = performance.now() + 3500;
  ledBannerText = '限时挑战开始！';
}
function stepChallenge() {
  if (params.get('challenge') !== '0' && challenge.due()) startChallenge();
  const res = challenge.tick();
  challengeCard.update(challenge.active, challenge.remainingSec());
  if (!res) return;
  challengeCard.finish(res);
  if (res === 'success') {
    const a = challenge.active;
    queue.push({ giftId: 'challenge', user: { id: `__challenge_${a.startAt}`, name: '全场挑战', note: `${a.title} · 达成` }, count: 1 });
    hud.setQueue(queue.size());
    party.on(12, 2);
    bear.react('cheer');
    playSfx('fanfare');
    say('challenge_ok');
    ledBannerUntil = performance.now() + 6000;
    ledBannerText = '挑战成功！';
    hud.floatText('🏆 挑战成功!');
  } else {
    ledBannerUntil = performance.now() + 3500;
    ledBannerText = '差一点！下次再来'; // 失败不再播语音：只给画面提示，不强调「没完成」
  }
}
window.__startChallenge = startChallenge;

// 里程碑纪念款：全场提示 + 五彩灯 + 小熊欢呼（按张数固定触发，不随机）
function celebrateMilestone(n, user) {
  ledBannerUntil = performance.now() + 6500;
  ledBannerText = `第${n}张纪念款！`;
  hud.floatText(`🎉 第${n}张 · 纪念款送给 ${user.name}`);
  party.on(8, 2);
  bear.react('cheer');
  playSfx('fanfare');
  say('milestone');
}

// ---------- 点赞能量满 → 全场事件：五彩灯 + 小熊欢呼 + LED 横幅 + 插队打印一张全场纪念牌 ----------
let energyRounds = 0;
let ledBannerUntil = 0;
let ledBannerText = '';
hud.onEnergyFull = () => {
  energyRounds++;
  const hm = new Date().toTimeString().slice(0, 5);
  queue.push({ giftId: 'energy', user: { id: `__energy_${energyRounds}`, name: '全场助力', note: `第${energyRounds}次满能量 · ${hm}` }, count: 1 });
  party.on(10, 2);
  bear.react('cheer');
  playSfx('fanfare');
  say('energy');
  ledBannerUntil = performance.now() + 6000;
  ledBannerText = '全场助力成功！';
  hud.floatText('全场助力成功!');
  hud.setQueue(queue.size());
};

// 背景音乐：轻快的合成小循环。?bgm=0 关闭；模拟器面板里也能开关
// 甜美语音：预先生成的片段（scripts/gen_voice.py），说话时背景音乐压低
const voice = new Voice(audioCtx, { onSpeak: (sec) => bgm.duck(sec) });
function say(key) {
  if (settings.voice) voice.play(key);
}
const bgm = createBgm(audioCtx, { song: params.get('song') || (NIGHT ? 'deep' : 'club'), volume: Number(params.get('bgmvol')) || 0.2 });
if (params.get('bgm') !== '0') bgm.autoStart();
else document.getElementById('sim-bgm')?.removeAttribute('checked');
document.getElementById('sim-bgm')?.addEventListener('change', (e) => bgm.setEnabled(e.target.checked));
const volEl = document.getElementById('sim-bgm-vol');
if (volEl) {
  volEl.value = bgm.volume;
  volEl.addEventListener('input', (e) => bgm.setVolume(Number(e.target.value)));
}
window.__bgm = bgm; // 调试用

// ---------- 主循环 ----------
const clock = new THREE.Clock();
const tipWorld = new THREE.Vector3();
const focusTmp = new THREE.Vector3();
let lastRendered = 0;
let lastBeatN = -1;
let frameNo = 0;
function frame() {
  requestAnimationFrame(frame);
  if (!prewarmed && ++frameNo >= 3) {
    prewarmShaders();
    if (params.get('preset') !== '0') seedBelt();
  }
  const frameTime = performance.now();
  // 尽量限制到 30 帧，降低采集和编码同时运行时的负载。
  if (FPS_CAP && frameTime - lastRendered < 1000 / FPS_CAP - 1) return;
  lastRendered = frameTime;
  const rawDt = clock.getDelta();
  const dt = Math.min(0.05, rawDt); // 动画平滑用
  const beltDt = Math.min(0.5, rawDt); // 传送带按真实时间走，掉帧也不和打印节奏脱节
  const now = performance.now();
  const t = now / 1000;

  if (!cur) {
    const job = queue.next();
    if (job) startJob(job, now);
    else if (!armShow && now - lastBusy > FILLER_GAP_MS) {
      // 一直打印：队列空了就接一张填充牌（暖场观众）；机械臂巡检时先等它做完
      const idleJob = makeIdleJob();
      if (idleJob) startJob(idleJob, now);
      else lastBusy = now;
    }
  }
  if (cur) {
    lastBusy = now;
    stepJob(now);
  }

  // 喷头
  const printing = cur?.phase === 'print' && cur.badge;
  // 打印走线：慢速横移 + 高频短促往返（填充）+ 每隔一小段跳位，模仿真实打印头的高频抖动
  const sweep = Math.abs(((now * 0.0036) % 2) - 1) * 2 - 1; // 约 0.55 秒一个来回，每一层都从左走到右
  const zig = Math.abs(((now * 0.026) % 2) - 1) * 2 - 1; // 约 13Hz 短促往返
  const hop = Math.sin(Math.floor(now / 140) * 12.9898) * 0.5; // 每 140ms 换一个落点
  // 走线范围 = 当前层的真实截面宽度：底座最宽、圆牌越往上越窄
  const hw = printing ? cur.badge.layerHalfWidth(cur.badge.clipY) : 1;
  const tx = printing ? P.x + THREE.MathUtils.clamp(sweep * 0.82 + hop * 0.22 + zig * Math.min(0.14, 0.12 / hw), -1, 1) * hw : P.x;
  const ty = printing ? cur.badge.clipY + 0.05 - TIP_OFFSET : 4.8;
  if (printing) {
    // 打印中直接跟随轨迹，不做平滑，动作才"快"
    carriage.position.x = tx;
    gantry.position.y = ty + Math.abs(zig) * 0.012; // 抬落的细微抖动
  } else {
    const k = 1 - Math.exp(-dt * 3);
    carriage.position.x += (tx - carriage.position.x) * k;
    gantry.position.y += (ty - gantry.position.y) * k;
  }
  gantry.position.z = P.z - 0.6; // 喷头正对打印平台
  fan.rotation.y += dt * 20;
  carriage.getWorldPosition(tipWorld);
  tipWorld.y += TIP_OFFSET;
  printer.updateTubes();
  nozzleLight.position.copy(tipWorld).y -= 0.1;
  if (printing) fx.hotSpark(tipWorld); // 每张都有挤出火花
  printHum(!!printing, Math.floor(now / 140)); // 和喷头跳位同步：每走一段换一个电机音高
  nozzleLight.intensity += ((printing ? 6 + Math.sin(now * 0.03) * 1.5 : 0) - nozzleLight.intensity) * (1 - Math.exp(-dt * 8));

  if (armTask) stepArmTask(now);
  else if (armShow) stepArmShow(now);
  else {
    arm.idle(dt, t);
    maybeArmShow(now);
  }

  stepBelt(beltDt, now);
  stepDebris(dt);
  // 刚完成的徽章可能已经交给机械臂或传送带。
  cur?.shotBadge?.updateShine(now);
  for (const badge of shelf) badge.updateShine(now);

  const shot = chooseShot(now);
  // 只在礼物特写镜头时收起规则面板，避免挡住徽章；全景时规则一直可见
  const closeup = shot.mode === 'push_in' || shot.mode === 'orbit' || shot.mode === 'cinematic'; // 暖场巡游不算特写，规则面板照常显示
  stageEl.classList.toggle('is-closeup', closeup);
  director.update(dt, t, shot);
  printer.updateDecor(now, !!printing); // 喷头温度表：打印时升温
  const beatNow = bgm.beat();
  if (beatNow && beatNow.n !== lastBeatN) { // 每轮 16 小节的落拍（Drop）喊一句，3 分钟最多一次
    lastBeatN = beatNow.n;
    if (beatNow.n > 0 && beatNow.n % 64 === 0 && !warm.active) say('hype'); // 只在最近有人互动时喊，空房间不喊
  }
  if (party.running) {
    const bt = beatNow; // 氛围灯跟着底鼓闪：拍头最亮，随后快速回落
    const pulse = bt ? Math.exp(-bt.phase * 5) : 0.5;
    applyPartyDim(party.update(dt, t, { closeup, pulse }));
  }
  fx.update(dt, { printing: !!printing, tip: tipWorld, focus: cur ? focusTmp.set(P.x, P.y + 1.5, P.z) : null });
  hud.setStats(queue.size(), printed);
  printer.setScreen(queue.size(), viewerPrints);
  printer.setLed(queue.size(), cur ? cur.job.user.name : null, now, now < ledBannerUntil ? ledBannerText : null); // 顶梁上方的 LED 屏
  podium.update(t);
  stepChallenge();
  const tip = warm.nextPrompt(warmStats); // 到点换提示时才算统计（不用每帧排榜单）
  if (tip) {
    bear.say(tip.bear, WARM_PROMPT_MS - 800);
    say('warm'); // 暖场语音最多 75 秒一句（voice.js MIN_GAP_MS），其余时间只换小熊气泡和 LED
    if (now >= ledBannerUntil) {
      ledBannerText = tip.led;
      ledBannerUntil = now + WARM_PROMPT_MS - 300;
    }
  }
  bear.update(dt, t, { dancing: party.active });
  wave?.update(dt, t, bgm.playing ? bgm.analyser : null);
  if (grade) grade.uniforms.time.value = (t * 7.3) % 100;
  composer.render();
}
requestAnimationFrame(frame);

// ?perf=1：左上角显示帧率 / 最慢一帧 / 画布分辨率，用来在推流电脑上看实际流畅度（不进推流画面时可截掉）
if (params.get('perf') === '1') {
  const el = document.createElement('div');
  el.style.cssText = 'position:absolute;left:1cqw;top:1cqh;z-index:9;font:600 1.3cqh/1.4 Menlo,monospace;color:#7f7;background:rgba(0,0,0,.6);padding:.4cqh 1cqw;border-radius:.6cqh;pointer-events:none;white-space:pre';
  stageEl.appendChild(el);
  let n = 0, worst = 0, prev = performance.now(), t0 = prev;
  (function tick() {
    const now = performance.now();
    worst = Math.max(worst, now - prev);
    prev = now;
    n++;
    if (now - t0 >= 1000) {
      el.textContent = `${Math.round((n * 1000) / (now - t0))} fps  最慢 ${Math.round(worst)}ms\n绘制 ${renderer.info.render.calls}  ${renderer.domElement.width}×${renderer.domElement.height}`;
      n = 0;
      worst = 0;
      t0 = now;
    }
    requestAnimationFrame(tick);
  })();
}

// 调试用
window.__live = { scene, composer, bloom, gtao, grade, warm, get led() { return { ledBannerText, left: ledBannerUntil - performance.now() }; }, party, queue, onEvent, get current() { return cur; }, shelf, camera, renderer, fx, director, P, carriage, get beltSpeed() { return beltSpeed; }, nextDrop, beltNeed,
  setPixelRatio(pr) { renderer.setPixelRatio(pr); resize(); } };

// demo 录制：URL 带 ?record 时加载录制工具（window.__rec.start() / stop()）
if (/[?&](record|offline)\b/.test(location.search)) {
  import('./recorder.js').then(({ createRecorder }) => (window.__rec = createRecorder(stageEl)));
}
