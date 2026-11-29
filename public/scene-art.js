// 美术：房间、打印机、显示屏、机械臂。全部程序化，不依赖外部素材。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const rand = (a, b) => a + Math.random() * (b - a);

function canvasTex(w, h, draw, { repeat, srgb = true } = {}) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}

// ---------- 程序化贴图 ----------
function woodFloor() {
  return canvasTex(1024, 1024, (c, W, H) => {
    const rows = 8, rh = H / rows;
    for (let r = 0; r < rows; r++) {
      let x = -rand(0, 400);
      while (x < W) {
        const len = rand(380, 620);
        const l = rand(46, 56), hue = rand(26, 32);
        c.fillStyle = `hsl(${hue},${rand(42, 52)}%,${l}%)`;
        c.fillRect(x, r * rh, len, rh);
        // 木纹
        for (let g = 0; g < 26; g++) {
          c.strokeStyle = `hsla(${hue - 4},45%,${l - rand(6, 14)}%,${rand(0.08, 0.25)})`;
          c.lineWidth = rand(0.6, 2);
          c.beginPath();
          const y0 = r * rh + rand(4, rh - 4);
          c.moveTo(x, y0);
          for (let s = 0; s <= 8; s++) c.lineTo(x + (len * s) / 8, y0 + Math.sin(s * rand(0.5, 1.4)) * rand(1, 4));
          c.stroke();
        }
        c.fillStyle = 'rgba(40,20,5,.55)';
        c.fillRect(x, r * rh, 2, rh); // 接缝
        x += len;
      }
      c.fillStyle = 'rgba(40,20,5,.6)';
      c.fillRect(0, r * rh, W, 2);
    }
  }, { repeat: [10, 10] });
}

function plaster() {
  return canvasTex(512, 512, (c, W, H) => {
    c.fillStyle = '#ebdfcd';
    c.fillRect(0, 0, W, H);
    for (let i = 0; i < 9000; i++) {
      c.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '150,120,90'},${rand(0.02, 0.06)})`;
      c.fillRect(rand(0, W), rand(0, H), rand(1, 3), rand(1, 3));
    }
  }, { repeat: [8, 4] });
}

function outdoor() {
  return canvasTex(512, 640, (c, W, H) => {
    const sky = c.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#f6fbff');
    sky.addColorStop(0.55, '#e3f1e2');
    sky.addColorStop(1, '#9cc47e');
    c.fillStyle = sky;
    c.fillRect(0, 0, W, H);
    c.filter = 'blur(10px)';
    for (let i = 0; i < 40; i++) {
      c.fillStyle = `hsla(${rand(85, 125)},${rand(35, 55)}%,${rand(38, 62)}%,.8)`;
      c.beginPath();
      c.arc(rand(-40, W + 40), rand(H * 0.35, H), rand(40, 110), 0, Math.PI * 2);
      c.fill();
    }
  });
}

/** 传送带一个重复单位的长度（世界单位）：一段皮带印一组「虚位以待」 */
export const BELT_TILE = 5.6;
/** 传送带表面：浅色皮带 + 深色横条纹，每段印一组「虚位以待 · 点赞就打印你的头像」，跟着皮带走。
 *  画布宽高比 = 一段皮带的长宽比（5.6 × 2.5），字不变形；画布上方 = 皮带后侧，字正对镜头。 */
/** 深色抛光水泥（2×2 块地坪，切缝分隔）。bump=true 时出灰度凹凸图（切缝凹下去、颗粒有起伏） */
function concreteTex(bump = false) {
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  return canvasTex(1024, 1024, (c, W, H) => {
    c.fillStyle = bump ? '#808080' : '#3b3c40';
    c.fillRect(0, 0, W, H);
    // 大块斑驳：深浅不一的柔和圆斑（水泥浇筑、打磨留下的云纹）
    for (let i = 0; i < 70; i++) {
      const x = rand() * W, y = rand() * H, rr = 60 + rand() * 220, light = rand() < 0.5;
      const g = c.createRadialGradient(x, y, 0, x, y, rr);
      const a = bump ? 0.05 : 0.07 + rand() * 0.08;
      g.addColorStop(0, light ? `rgba(120,122,128,${a})` : `rgba(10,10,12,${a})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    }
    // 细颗粒 + 偶尔的骨料亮点
    for (let i = 0; i < 26000; i++) {
      const x = rand() * W, y = rand() * H, v = rand();
      c.fillStyle = v < 0.5 ? `rgba(0,0,0,${bump ? 0.12 : 0.18})` : `rgba(200,200,205,${bump ? 0.1 : 0.08})`;
      c.fillRect(x, y, 1.4, 1.4);
    }
    for (let i = 0; i < 260; i++) {
      c.fillStyle = `rgba(170,168,160,${bump ? 0.25 : 0.22})`;
      const x = rand() * W, y = rand() * H, rr = 1 + rand() * 2.5;
      c.beginPath(); c.arc(x, y, rr, 0, Math.PI * 2); c.fill();
    }
    // 切缝：每块地坪之间一道细深缝 + 一侧亮边
    for (const t of [0, W / 2]) {
      c.fillStyle = bump ? '#202020' : 'rgba(8,8,10,.85)';
      c.fillRect(t, 0, 4, H); c.fillRect(0, t, W, 4);
      if (!bump) { c.fillStyle = 'rgba(150,150,155,.18)'; c.fillRect(t + 4, 0, 2, H); c.fillRect(0, t + 4, W, 2); }
    }
  }, { repeat: [4, 4], srgb: !bump });
}

function beltTex() {
  return canvasTex(1024, 456, (c, W, H) => {
    // 红金机甲风：深炭黑橡胶带 + 暗红横纹（每条带一道细高光），两侧各一道金色边线
    c.fillStyle = '#18181b';
    c.fillRect(0, 0, W, H);
    for (let x = 0; x < W; x += 16) {
      c.fillStyle = '#5a0d12';
      c.fillRect(x, 0, 3, H);
      c.fillStyle = 'rgba(255, 120, 90, .22)';
      c.fillRect(x + 3, 0, 1, H);
    }
    c.fillStyle = 'rgba(224, 173, 69, .85)';
    c.fillRect(0, 10, W, 5);
    c.fillRect(0, H - 15, W, 5);
    // 印字：金色丝印，条纹从字里透出来；小字红色
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = 'rgba(232, 182, 76, .92)';
    c.font = '900 150px "PingFang SC","Microsoft YaHei",sans-serif';
    c.fillText('虚位以待', W / 2, H * 0.43);
    c.fillStyle = 'rgba(235, 50, 40, .95)';
    c.font = '900 66px "PingFang SC","Microsoft YaHei",sans-serif';
    c.fillText('点赞就打印你的头像', W / 2, H * 0.76);
  }, { repeat: [1, 1] }); // 平铺；实际重复次数在 buildPrinter 里按皮带长度设
}

function labelTex(text) {
  return canvasTex(512, 64, (c, W, H) => {
    c.fillStyle = '#1f2023';
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#d9d9d9';
    c.font = '600 34px "PingFang SC","Microsoft YaHei",sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, W / 2, H / 2 + 2);
  });
}

// ---------- 房间 ----------
export function buildRoom(scene, { backdropUrl = 'assets/backdrop.jpg', onWindow, night = false, onBackdrop, wide = false } = {}) {
  const wallGroup = new THREE.Group();
  scene.add(wallGroup);
  // 地板：深色抛光水泥（红金机甲工作室配套；原来的橡木地板贴图 assets/floor.jpg 保留未删）。
  // 程序生成：深灰底 + 大块明暗斑驳 + 细颗粒 + 切缝；清漆高光反出灯带和窗光
  const concrete = concreteTex();
  const concreteBump = concreteTex(true);
  const floorMat = new THREE.MeshPhysicalMaterial({ map: concrete, bumpMap: concreteBump, bumpScale: 0.35, color: '#ffffff', roughness: 0.32, metalness: 0.05, clearcoat: 0.7, clearcoatRoughness: 0.14, envMapIntensity: 0.9 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const wallMat = new THREE.MeshStandardMaterial({ map: plaster(), roughness: 0.95 });
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(60, 30), wallMat);
  wall.position.set(0, 15, -7);
  wall.receiveShadow = true;
  wallGroup.add(wall);
  const base = new THREE.Mesh(new THREE.BoxGeometry(60, 0.45, 0.12), new THREE.MeshStandardMaterial({ color: '#f4efe6', roughness: 0.6 }));
  base.position.set(0, 0.225, -6.94);
  wallGroup.add(base);

  // 窗户
  const win = new THREE.Group();
  win.position.set(-6.2, 6.3, -6.92);
  wallGroup.add(win);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 5.6), new THREE.MeshBasicMaterial({ map: outdoor() }));
  win.add(glass);
  const frameMat = new THREE.MeshStandardMaterial({ color: '#f7f3ec', roughness: 0.5 });
  const bar = (w, h, x, y) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.2), frameMat);
    m.position.set(x, y, 0.08);
    m.castShadow = true;
    win.add(m);
  };
  bar(4.6, 0.22, 0, 2.9); bar(4.6, 0.3, 0, -2.9); bar(0.22, 6, -2.2, 0); bar(0.22, 6, 2.2, 0);
  bar(0.12, 5.6, 0, 0); bar(4.2, 0.12, 0, 0.6);
  const sill = new THREE.Mesh(new THREE.BoxGeometry(5, 0.14, 0.7), frameMat);
  sill.position.set(-6.2, 3.4, -6.65);
  sill.castShadow = sill.receiveShadow = true;
  wallGroup.add(sill);

  // 窗帘：带褶皱的平面
  const curtainMat = new THREE.MeshStandardMaterial({ color: '#f1e8d8', roughness: 0.9, side: THREE.DoubleSide });
  for (const x of [-9.1, -3.3]) {
    const g = new THREE.PlaneGeometry(1.7, 7.4, 48, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 11) * 0.12);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, curtainMat);
    m.position.set(x, 5.9, -6.6);
    m.castShadow = true;
    wallGroup.add(m);
  }

  // 窗下木柜
  const woodMat = new THREE.MeshStandardMaterial({ map: woodFloor(), color: '#c9a07a', roughness: 0.55 });
  const cab = new THREE.Mesh(new RoundedBoxGeometry(3.4, 3.0, 1.4, 2, 0.06), woodMat);
  cab.position.set(-7.4, 1.5, -6.2);
  cab.castShadow = cab.receiveShadow = true;
  wallGroup.add(cab);
  for (const y of [1.0, 2.1]) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.03, 0.02), new THREE.MeshStandardMaterial({ color: '#5a3b22' }));
    line.position.set(-7.4, y, -5.49);
    wallGroup.add(line);
  }

  // 绿植
  scene.add(plant(-5.6, 0, 2.6, 1.15));
  const bear = teddy(4.4, 0, 5.7, 2.1); // 吉祥物往里挪一点：机甲小机器人是站姿，比原来坐着的小熊高，原位置下半身会出画 // 右前方地上的小熊（codex 出的毛绒图，assets/teddy.png），会对礼物 / 五彩灯 / 满能量做反应
  scene.add(bear.group);
  wallGroup.add(plant(-8.2, 3.0, -6.2, 0.5)); // 柜子上的小盆栽
  // 程序化房间的窗户（窗洞 4.2×5.6，中心 (-6.2, 6.3)）
  onWindow?.({ x0: -8.3, x1: -4.1, y0: 3.5, y1: 9.1 }, [
    { x: -6.2, y: 6.3, w: 0.12, h: 5.6 },
    { x: -6.2, y: 6.9, w: 4.2, h: 0.12 },
  ]);
  loadBackdrop(scene, wallGroup, backdropUrl, onWindow, night, onBackdrop, wide);
  return { floor, wall, bear };
}

// ---------- 物理阳光：太阳在窗外，房间里只有穿过窗洞的光 ----------
// 墙面位置放一面「看不见但挡光」的遮光墙，按窗户位置开洞（带窗格），
// 阳光被墙挡住，只有穿过窗洞的部分照进来，在地板 / 打印机 / 徽章上投出带窗格阴影的光斑。
const WALL_Z = -6.95;
const LIGHT_TARGET = new THREE.Vector3(1.0, 2.0, 1.0); // 希望光斑落在打印机前方台面和地板上
export function createSunlight(scene) {
  const sun = new THREE.DirectionalLight('#ffe2b0', 5.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); // 4096 太重，推流掉帧
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  const occluderMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
  let occluder = null;

  /** rect: 窗洞 {x0,x1,y0,y1}；bars: 窗格 [{x,y,w,h}] */
  function setWindow(rect, bars = []) {
    if (occluder) {
      occluder.traverse((o) => o.geometry?.dispose());
      occluder.removeFromParent();
    }
    occluder = new THREE.Group();
    const wall = new THREE.Shape();
    wall.moveTo(-40, -2); wall.lineTo(40, -2); wall.lineTo(40, 45); wall.lineTo(-40, 45); wall.closePath();
    const hole = new THREE.Path();
    hole.moveTo(rect.x0, rect.y0); hole.lineTo(rect.x0, rect.y1); hole.lineTo(rect.x1, rect.y1); hole.lineTo(rect.x1, rect.y0); hole.closePath();
    wall.holes.push(hole);
    occluder.add(new THREE.Mesh(new THREE.ShapeGeometry(wall), occluderMat));
    for (const b of bars) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, 0.1), occluderMat);
      m.position.set(b.x, b.y, 0);
      occluder.add(m);
    }
    occluder.position.z = WALL_Z;
    occluder.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = false;
      }
    });
    scene.add(occluder);

    // 太阳放在窗外、沿「目标 → 窗洞中心」方向的延长线上
    const winC = new THREE.Vector3((rect.x0 + rect.x1) / 2, (rect.y0 + rect.y1) / 2, WALL_Z);
    const dir = winC.clone().sub(LIGHT_TARGET).normalize();
    sun.target.position.copy(LIGHT_TARGET);
    sun.position.copy(winC).addScaledVector(dir, 18);
    const span = Math.max(rect.x1 - rect.x0, rect.y1 - rect.y0);
    const d = LIGHT_TARGET.distanceTo(sun.position);
    Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: d + 20 + span });
    sun.shadow.camera.updateProjectionMatrix();
  }
  return { sun, setWindow };
}

// ---------- AI 出图背景（可选）----------
// public/assets/backdrop.jpg 存在就用它替换程序化墙面；不存在就保持程序化房间。
// 背景板立在墙的位置，宽 18 × 高 24（3:4），底边贴地面。出图要求见 README「背景出图」。
export const BACKDROP = { width: 23, height: 24, z: -6.9, cx: -2.5 }; // 加宽：全景镜头左右慢摆时不露出背景板边缘
// 背景图里窗户的位置（按图片宽高的比例）。换了背景图要按新图改这几个数
/** 背景图里「墙和地面交界线」在图片高度的哪个位置（从上往下 0~1）：这一行对齐到 3D 地面，图里画的地板那一截藏到地面以下，
 *  不然图里的地板会竖着立在墙上、和 3D 地板错位。白天 / 夜晚两张图各量一次 */
export const BACKDROP_FLOOR = { day: 0.84, night: 0.8 };
export const BACKDROP_WINDOW = { x0: 0.0, x1: 0.135, y0: 0.04, y1: 0.68, mullionX: [], mullionY: [0.22] }; // 即梦出图「红金机甲工作室」2026-11-21（原房间图存为 backdrop-room*.jpg，换回时用 { x0: 0.132, x1: 0.33, y0: 0.062, y1: 0.436, mullionX: [0.228], mullionY: [0.236] }）
/** 横屏（电脑 16:9）时背景板加宽到原图的几倍：竖版背景图盖不满左右，两边用镜像平铺补齐（中间那张原图位置不变） */
const BACKDROP_WIDE = 2.6;
async function loadBackdrop(scene, wallGroup, url, onWindow, night, onBackdrop, wide = false) {
  // 先问服务端有没有背景图，避免直接请求不存在的文件在控制台报 404；夜晚时段优先要夜晚那张
  const info = await fetch(`/api/backdrop${night ? '?night=1' : ''}`).then((r) => r.json()).catch(() => ({ url, night: false }));
  if (!info.url) return console.info('[backdrop] 没有背景图，使用程序化房间');
  url = info.url;
  onBackdrop?.(info);
  new THREE.TextureLoader().load(
    url,
    (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      const aspect = tex.image.width / tex.image.height;
      const h = BACKDROP.height, w = Math.max(BACKDROP.width, h * aspect);
      const k = wide ? BACKDROP_WIDE : 1;
      if (wide) {
        tex.wrapS = THREE.MirroredRepeatWrapping;
        tex.repeat.x = k;
        tex.offset.x = (1 - k) / 2; // 原图居中，左右各补半张镜像
      }
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w * k, w / aspect), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, fog: false }));
      const floorF = info.night ? BACKDROP_FLOOR.night : BACKDROP_FLOOR.day;
      const cy = (w / aspect) * (floorF - 0.5); // 交界线那一行落在 y = 0
      m.position.set(BACKDROP.cx, cy, BACKDROP.z);
      scene.add(m);
      scene.userData.backdrop = m; // 五彩灯开时用来压暗背景墙
      // 图片坐标 → 世界坐标，告诉阳光窗洞在哪
      const H = w / aspect, X = (f) => BACKDROP.cx + (f - 0.5) * w, Y = (f) => cy + H / 2 - f * H;
      const W = BACKDROP_WINDOW;
      onWindow?.(
        { x0: X(W.x0), x1: X(W.x1), y0: Y(W.y1), y1: Y(W.y0) },
        [
          ...W.mullionX.map((f) => ({ x: X(f), y: (Y(W.y0) + Y(W.y1)) / 2, w: 0.22, h: Y(W.y0) - Y(W.y1) })),
          ...W.mullionY.map((f) => ({ x: (X(W.x0) + X(W.x1)) / 2, y: Y(f), w: X(W.x1) - X(W.x0), h: 0.22 })),
        ],
      );
      wallGroup.visible = false;
      console.info('[backdrop] 使用背景图', url);
    },
    undefined,
    () => console.info('[backdrop] 没有背景图，使用程序化房间'),
  );
}

// 毛绒小熊：用 AI 出图（透明 PNG）做始终朝向镜头的精灵，毛茸茸质感比几何体真实得多
function teddy(x, y, z, size) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  // 动作图：原创红金 Q 版机甲小机器人（即梦出图 2026-11-21，同一张设定图切出 5 个姿势、抠成透明 PNG）
  // idle 站立 / wave 挥手 / heart 比心 / cheer 举手欢呼 / dance 跳舞。换回小熊：把 mech- 改成 teddy 系列文件名
  const loader = new THREE.TextureLoader();
  const poses = {};
  for (const [k, f] of [['idle', 'mech-idle.png'], ['wave', 'mech-wave.png'], ['heart', 'mech-heart.png'], ['cheer', 'mech-cheer.png'], ['dance', 'mech-dance.png']]) {
    const t = loader.load(`assets/${f}`);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    poses[k] = t;
  }
  const tex = poses.idle;
  const mat = new THREE.SpriteMaterial({ map: tex, alphaTest: 0.35, toneMapped: false, color: new THREE.Color(0.93, 0.91, 0.89) });
  const sprite = new THREE.Sprite(mat);
  sprite.center.set(0.5, 0.03); // 底边贴地
  sprite.scale.set(size, size, 1);
  g.add(sprite);
  // 接触阴影
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const c = cv.getContext('2d');
  const grd = c.createRadialGradient(64, 64, 6, 64, 64, 64);
  grd.addColorStop(0, 'rgba(40,22,8,.55)');
  grd.addColorStop(1, 'rgba(40,22,8,0)');
  c.fillStyle = grd;
  c.fillRect(0, 0, 128, 128);
  const shadowMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(size * 0.95, size * 0.55), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.01;
  g.add(shadow);

  // 头顶冒出来的对话气泡
  const bcv = document.createElement('canvas');
  bcv.width = 512;
  bcv.height = 220;
  const bctx = bcv.getContext('2d');
  const btex = new THREE.CanvasTexture(bcv);
  btex.colorSpace = THREE.SRGBColorSpace;
  const bubbleMat = new THREE.SpriteMaterial({ map: btex, transparent: true, opacity: 0, depthTest: false, toneMapped: false });
  const bubble = new THREE.Sprite(bubbleMat);
  bubble.center.set(0.5, 0);
  bubble.scale.set(size * 0.75, size * 0.32, 1);
  bubble.position.y = size * 0.92;
  bubble.renderOrder = 10;
  g.add(bubble);
  function drawBubble(text) {
    bctx.clearRect(0, 0, 512, 220);
    bctx.fillStyle = '#1a1416';
    bctx.strokeStyle = '#e0ad45'; // 气泡：深色底 + 金边 + 金字（红金机甲风）
    bctx.lineWidth = 10;
    bctx.beginPath();
    bctx.roundRect(12, 12, 488, 150, 70);
    bctx.moveTo(220, 160); bctx.lineTo(256, 205); bctx.lineTo(292, 160);
    bctx.fill();
    bctx.stroke();
    bctx.fillStyle = '#ffd77a';
    let px = 84;
    do bctx.font = `900 ${px}px "PingFang SC","Microsoft YaHei",sans-serif`;
    while ((px -= 4) > 40 && bctx.measureText(text).width > 440);
    bctx.textAlign = 'center';
    bctx.textBaseline = 'middle';
    bctx.fillText(text, 256, 90);
    btex.needsUpdate = true;
  }

  // 反应：hop 跳几下（礼物）/ cheer 大跳 + 放大（满能量）；dancing 五彩灯时左右摇摆
  let act = null, bubbleUntil = 0;
  let pose = 'idle', poseUntil = 0; // 当前动作图，到点回到坐姿
  const setPose = (k, ms) => {
    pose = k;
    poseUntil = performance.now() + ms;
  };
  const LINES = { gift: ['谢谢老板!', '好喜欢!', '比心~'], cheer: ['冲鸭!!', '太棒啦!', '全场666!'] };
  return {
    group: g,
    react(kind) {
      act = { kind, t0: performance.now(), dur: kind === 'cheer' ? 2200 : 1100 };
      setPose(kind === 'cheer' ? 'cheer' : 'heart', kind === 'cheer' ? 3200 : 2400); // 欢呼举手 / 礼物比心
      const pool = LINES[kind] || LINES.gift;
      drawBubble(pool[Math.floor(Math.random() * pool.length)]);
      bubbleUntil = performance.now() + (kind === 'cheer' ? 3200 : 2200);
    },
    /** 暖场提示：点一下头、冒一个气泡 */
    say(text, ms = 6000) {
      act = { kind: 'nod', t0: performance.now(), dur: 700 };
      setPose('wave', 2600); // 暖场提示：挥手
      drawBubble(text);
      bubbleUntil = performance.now() + ms;
    },
    update(dt, t, { dancing = false } = {}) {
      const now = performance.now();
      let y = 0, rot = 0, sc = 1 + Math.sin(t * 1.6) * 0.012; // 平时轻轻"呼吸"
      if (dancing) {
        rot = Math.sin(t * 6.2) * 0.13;
        y = Math.abs(Math.sin(t * 6.2)) * size * 0.05;
      }
      if (act) {
        const p = (now - act.t0) / act.dur;
        if (p >= 1) act = null;
        else {
          const hops = act.kind === 'cheer' ? 3 : act.kind === 'nod' ? 1 : 2;
          const amp = act.kind === 'cheer' ? 0.22 : act.kind === 'nod' ? 0.05 : 0.12;
          y = Math.abs(Math.sin(p * Math.PI * hops)) * size * amp * (1 - p * 0.4);
          rot = Math.sin(p * Math.PI * hops * 2) * 0.1;
          if (act.kind === 'cheer') sc *= 1 + Math.sin(p * Math.PI) * 0.12;
        }
      }
      // 选动作图：有动作就用动作图；五彩灯亮着跳舞（每拍左右镜像一次）；否则坐着
      let want = now < poseUntil ? pose : dancing ? 'dance' : 'idle';
      const flip = want === 'dance' && Math.floor(t * 1.8) % 2 ? -1 : 1;
      if (mat.map !== poses[want]) mat.map = poses[want]; // 同一个材质只换贴图，不触发着色器重编译
      sprite.position.y = y;
      mat.rotation = rot;
      sprite.scale.set(size * sc * flip, size * sc, 1);
      shadow.scale.setScalar(1 - (y / size) * 1.5);
      shadowMat.opacity = 1 - (y / size) * 2;
      const showB = now < bubbleUntil;
      bubbleMat.opacity += ((showB ? 1 : 0) - bubbleMat.opacity) * (1 - Math.exp(-dt * 8));
      bubble.position.y = size * 0.92 + y + (showB ? Math.sin(t * 3) * 0.03 : 0);
    },
  };
}

function plant(x, y, z, s) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(s);
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.42, 0.9, 32), new THREE.MeshStandardMaterial({ color: '#c8734a', roughness: 0.8 }));
  pot.position.y = 0.45;
  const soil = new THREE.Mesh(new THREE.CircleGeometry(0.5, 24), new THREE.MeshStandardMaterial({ color: '#3b2a1e' }));
  soil.rotation.x = -Math.PI / 2;
  soil.position.y = 0.86;
  g.add(pot, soil);
  for (let i = 0; i < 14; i++) {
    const leaf = new THREE.Mesh(
      new THREE.SphereGeometry(1, 16, 8),
      new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(rand(0.27, 0.33), rand(0.45, 0.6), rand(0.26, 0.38)), roughness: 0.55 }),
    );
    leaf.scale.set(0.2, rand(0.7, 1.1), 0.05);
    const a = (i / 14) * Math.PI * 2 + rand(-0.2, 0.2);
    const tilt = rand(0.25, 0.75);
    leaf.position.set(Math.cos(a) * 0.35 * tilt, 0.9 + Math.cos(tilt) * 0.75, Math.sin(a) * 0.35 * tilt);
    leaf.rotation.set(0, -a + Math.PI / 2, 0);
    leaf.rotateX(tilt * (Math.random() < 0.5 ? 1 : -1));
    leaf.rotateZ(tilt);
    g.add(leaf);
  }
  g.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true));
  return g;
}

// ---------- 打印机 ----------
export function buildPrinter(scene, P, { reflect = true } = {}) {
  const alu = new THREE.MeshStandardMaterial({ color: '#1e1f22', metalness: 0.75, roughness: 0.34 });
  const aluLight = new THREE.MeshStandardMaterial({ color: '#3b3d42', metalness: 0.8, roughness: 0.3 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#d7d9dc', metalness: 1, roughness: 0.15 });
  // 红金机甲风（原来的紫色件）：糖果红金属漆 + 清漆、金色金属件、冰蓝色发光能量核心（亮度高于泛光阈值，会晕开）
  const purple = new THREE.MeshPhysicalMaterial({ color: '#c8161f', metalness: 0.45, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.4 });
  const gold = new THREE.MeshStandardMaterial({ color: '#d8a23a', metalness: 1, roughness: 0.24, envMapIntensity: 1.3 });
  const core = new THREE.MeshStandardMaterial({ color: '#d8fbff', emissive: '#59d6ff', emissiveIntensity: 3.2, roughness: 0.3 });
  const add = (parent, geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const root = new THREE.Group();
  scene.add(root);

  // 底座：黑色钢化玻璃质感（高光清漆 + 低粗糙度，反射窗光和灯带），圆角加大让边缘有一条亮高光
  // 2026-11-21 改：原来整块实心黑色，看着像黑塑料。现在是「烟熏玻璃外壳 + 里面内缩的暗芯 + 夹层里一道红色灯带」：
  // 透过外壳能看到里面的灯带和暗芯（有纵深 = 透明感），外壳高 ior + 清漆 + 强环境反射，边缘再加一圈亮线模拟玻璃边的菲涅尔高光。
  // 不用 transmission（要多渲染一遍场景，直播机吃不消），用半透明叠层假装。
  const smokedGlass = new THREE.MeshPhysicalMaterial({
    color: '#10131a', transparent: true, opacity: 0.5, metalness: 0, roughness: 0.03, ior: 1.7, specularIntensity: 1,
    clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 3.2, depthWrite: false,
  });
  const shell = add(root, new RoundedBoxGeometry(9.4, 0.45, 4.0, 4, 0.1), smokedGlass, 0, 0.27, 0);
  shell.renderOrder = 1;
  shell.receiveShadow = false;
  add(root, new RoundedBoxGeometry(8.9, 0.28, 3.5, 2, 0.04), new THREE.MeshStandardMaterial({ color: '#040506', metalness: 0.4, roughness: 0.45 }), 0, 0.26, 0); // 暗芯
  const innerGlow = new THREE.MeshStandardMaterial({ color: '#300', emissive: '#ff3324', emissiveIntensity: 2.2 });
  add(root, new THREE.BoxGeometry(8.9, 0.022, 0.02), innerGlow, 0, 0.27, 1.8).castShadow = false; // 夹层灯带（前）
  for (const sx of [-1, 1]) add(root, new THREE.BoxGeometry(0.02, 0.022, 3.4), innerGlow, sx * 4.5, 0.27, 0).castShadow = false; // 夹层灯带（两侧）
  const edgeHi = new THREE.MeshBasicMaterial({ color: '#cfd8e6', transparent: true, opacity: 0.55, depthWrite: false });
  add(root, new THREE.BoxGeometry(9.15, 0.01, 0.01), edgeHi, 0, 0.488, 1.985).castShadow = false; // 顶面前沿亮线
  for (const sx of [-1, 1]) add(root, new THREE.BoxGeometry(0.01, 0.01, 3.75), edgeHi, sx * 4.685, 0.488, 0).castShadow = false; // 两侧顶边亮线
  add(root, new THREE.BoxGeometry(9.0, 0.03, 3.6), new THREE.MeshStandardMaterial({ color: '#0d0e10', metalness: 0.3, roughness: 0.12 }), 0, 0.5, 0);
  add(root, new THREE.BoxGeometry(9.42, 0.04, 0.02), new THREE.MeshStandardMaterial({ color: '#d9c7ff', emissive: '#f4e6c8', emissiveIntensity: 0.9 }), 0, 0.2, 2.01);
  for (const [fx, fz] of [[-4.4, -1.7], [4.4, -1.7], [-4.4, 1.7], [4.4, 1.7]]) add(root, new THREE.CylinderGeometry(0.16, 0.2, 0.06, 16), aluLight, fx, 0.03, fz);

  // 黑玻璃打印台面：底下一层半分辨率实时镜面反射（徽章、喷头倒影），上面盖一块透明玻璃板（高光 + 青色玻璃边）。
  // 轻量模式（quality=low）不做实时反射，只保留玻璃板。
  const GLASS = { w: 8.8, d: 3.5, top: 0.55 };
  add(root, new THREE.BoxGeometry(GLASS.w - 0.1, 0.04, GLASS.d - 0.1), new THREE.MeshStandardMaterial({ color: '#08090a', roughness: 0.5 }), P.x, GLASS.top - 0.07, P.z);
  // 黑玻璃的倒影：实时镜面（半分辨率、每 3 帧更新一次）+ 上面一层深色烟熏玻璃压暗，
  // 只映出一层淡淡的徽章 / 喷头 / 灯光倒影，台面整体仍是黑的（只靠环境反射时几乎看不出反光，像一块黑塑料）
  const MIRROR = true;
  if (reflect && MIRROR) {
    const mirror = new Reflector(new THREE.PlaneGeometry(GLASS.w - 0.12, GLASS.d - 0.12), {
      textureWidth: 512, textureHeight: 256, color: new THREE.Color('#8e939c'), clipBias: 0.003, // 镜面倒影约五成亮度（原来三成，几乎看不出反光）
    });
    mirror.rotation.x = -Math.PI / 2;
    mirror.position.set(P.x, GLASS.top - 0.012, P.z);
    // 倒影那一遍渲染复用本帧已经算好的阴影贴图，不再重算一遍阴影（画面完全一样，省一整遍阴影渲染）
    // 倒影每隔一帧更新一次：倒影要把整个场景再画一遍（绘制次数翻倍），而玻璃上的倒影很淡，30 帧画面里 15 帧更新看不出区别
    const drawMirror = mirror.onBeforeRender;
    let mirrorTick = 0;
    mirror.onBeforeRender = function (renderer, ...rest) {
      if (mirrorTick++ % 3) return; // 每 3 帧更新一次，其余帧沿用上一次的倒影贴图
      const au = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      drawMirror.call(this, renderer, ...rest);
      renderer.shadowMap.autoUpdate = au;
    };
    root.add(mirror);
  }
  // 黑色钢化玻璃台面：深色烟熏玻璃盖在暗镜面上，有倒影、有高光，看不透到底下（原来是带青色的透明玻璃）
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#06080c', transparent: true, opacity: reflect ? 0.3 : 0.85, roughness: 0.03, metalness: 0, ior: 1.7,
    clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 3, specularIntensity: 1, depthWrite: false,
  });
  const glass = add(root, new RoundedBoxGeometry(GLASS.w, 0.07, GLASS.d, 2, 0.025), glassMat, P.x, GLASS.top - 0.035, P.z);
  glass.castShadow = false;
  glass.renderOrder = 2;
  // 玻璃上的斜向高光条（叠加混合）：真实玻璃最显眼的特征就是一两道斜着的亮反光，环境反射在黑玻璃上太弱，单独画出来
  const streak = new THREE.Mesh(new THREE.PlaneGeometry(GLASS.w - 0.1, GLASS.d - 0.1), new THREE.MeshBasicMaterial({
    map: glassStreakTex(), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  streak.rotation.x = -Math.PI / 2;
  streak.position.set(P.x, GLASS.top + 0.002, P.z);
  streak.renderOrder = 3;
  root.add(streak);
  // 玻璃侧边：厚玻璃的青绿色边
  const edgeMat = new THREE.MeshPhysicalMaterial({ color: '#23262c', transparent: true, opacity: 0.9, roughness: 0.05, clearcoat: 1, envMapIntensity: 2 }); // 黑玻璃侧边
  for (const dz of [-1, 1]) add(root, new THREE.BoxGeometry(GLASS.w, 0.068, 0.012), edgeMat, P.x, GLASS.top - 0.035, P.z + dz * (GLASS.d / 2 + 0.002)).castShadow = false;
  for (const dx of [-1, 1]) add(root, new THREE.BoxGeometry(0.012, 0.068, GLASS.d), edgeMat, P.x + dx * (GLASS.w / 2 + 0.002), GLASS.top - 0.035, P.z).castShadow = false;
  add(root, new THREE.BoxGeometry(0.16, 0.02, 0.06), new THREE.MeshStandardMaterial({ color: '#300', emissive: '#ff3b1f', emissiveIntensity: 2.5 }), P.x + 2.2, 0.56, P.z + 1.4); // 热床指示灯

  // 传送带：加宽加长，往前探出台面（录屏里传送带是画面里最显眼的长平台）
  const BELT = { x0: -4.7, x1: 24, z: 3.25, depth: 2.5, top: 0.45 }; // 在打印机前方单独一条（加宽）
  const bl = BELT.x1 - BELT.x0, bx = (BELT.x0 + BELT.x1) / 2;
  const beltMap = beltTex();
  beltMap.repeat.set(bl / BELT_TILE, 1);
  add(root, new THREE.BoxGeometry(bl, 0.32, BELT.depth + 0.2), alu, bx, BELT.top - 0.22, BELT.z); // 机身
  add(root, new THREE.BoxGeometry(bl, 0.06, BELT.depth), new THREE.MeshStandardMaterial({ map: beltMap, roughness: 0.85 }), bx, BELT.top - 0.03, BELT.z);
  for (const dz of [-1, 1]) {
    // 护栏：红漆 + 金色顶边；机身下沿一道红色发光灯带
    add(root, new THREE.BoxGeometry(bl, 0.16, 0.1), purple, bx, BELT.top + 0.05, BELT.z + dz * (BELT.depth / 2 + 0.05));
    add(root, new THREE.BoxGeometry(bl, 0.03, 0.11), gold, bx, BELT.top + 0.145, BELT.z + dz * (BELT.depth / 2 + 0.05));
    add(root, new THREE.BoxGeometry(bl, 0.03, 0.02), new THREE.MeshStandardMaterial({ color: '#3a0a0c', emissive: '#ff3b1f', emissiveIntensity: 1.4 }), bx, BELT.top - 0.2, BELT.z + dz * (BELT.depth / 2 + 0.11));
    for (let x = 5.2; x < BELT.x1; x += 2.6) add(root, new THREE.BoxGeometry(0.16, BELT.top - 0.35, 0.16), aluLight, x, (BELT.top - 0.35) / 2, BELT.z + dz * (BELT.depth / 2 - 0.1));
  }
  const roller = add(root, new THREE.CylinderGeometry(0.17, 0.17, BELT.depth + 0.1, 20), gold, BELT.x0, BELT.top - 0.17, BELT.z); // 端头滚筒：金色
  roller.rotation.x = Math.PI / 2;

  // 立柱（铝型材）+ 丝杆 + 顶梁 + 铭牌 + 灯带
  // 框架放大：立柱间距 8.6、高 7（徽章尺寸不变，打印机显得更有分量）。
  // 型材加粗到 FW（原来 0.38 显得细、像劣质支架），用磨砂阳极氧化黑铝：金属感更强、边缘倒角有高光
  const FW = 0.62, HW = FW / 2, FZ = -0.9; // 型材边长、半边长、立柱所在 z
  const frameMat = new THREE.MeshPhysicalMaterial({ color: '#25272c', metalness: 0.85, roughness: 0.3, clearcoat: 0.35, clearcoatRoughness: 0.4, envMapIntensity: 1.2 });
  const SCREW_X = 4.3 - HW - 0.16; // 丝杆 / Z 电机离立柱内侧面 0.16
  for (const x of [-4.3, 4.3]) {
    add(root, new RoundedBoxGeometry(FW, 7.0, FW, 3, 0.05), frameMat, x, 3.95, FZ);
    add(root, new THREE.CylinderGeometry(0.06, 0.06, 6.8, 12), chrome, Math.sign(x) * SCREW_X, 3.9, FZ + 0.15);
    for (const y of [0.8, 7.25]) { // 红色装甲角件 + 上下两道金色箍边
      add(root, new RoundedBoxGeometry(FW + 0.22, 0.62, FW + 0.22, 3, 0.06), purple, x, y, FZ);
      for (const dy of [-0.24, 0.24]) add(root, new RoundedBoxGeometry(FW + 0.26, 0.06, FW + 0.26, 2, 0.02), gold, x, y + dy, FZ);
    }
    // 下角件正面：发光能量核心（金色外圈 + 冰蓝光芯）
    const cz = FZ + (FW + 0.22) / 2;
    add(root, new THREE.CylinderGeometry(0.17, 0.17, 0.04, 32), gold, x, 0.8, cz + 0.01).rotation.x = Math.PI / 2;
    add(root, new THREE.CylinderGeometry(0.11, 0.11, 0.05, 32), core, x, 0.8, cz + 0.02).rotation.x = Math.PI / 2;
  }
  add(root, new RoundedBoxGeometry(9.0, FW, FW, 3, 0.05), frameMat, 0, 7.45, FZ);
  const label = add(root, new THREE.PlaneGeometry(2.6, 0.36), new THREE.MeshBasicMaterial({ map: labelTex('天天开心 · 互动打印') }), 0, 7.45, FZ + HW + 0.005);
  label.castShadow = false;
  const led = add(root, new THREE.BoxGeometry(8.9, 0.06, 0.06), new THREE.MeshStandardMaterial({ color: '#111', emissive: '#8fe8ff', emissiveIntensity: 1.6 }), 0, 7.45 - HW - 0.03, FZ + HW - 0.02);

  // 龙门 + 打印头
  const gantry = new THREE.Group();
  root.add(gantry);
  add(gantry, new RoundedBoxGeometry(8.6, 0.4, 0.42, 3, 0.05), frameMat, 0, 0, 0.12); // 龙门横梁也加粗（正面 z ≈ 0.33）
  add(gantry, new THREE.CylinderGeometry(0.03, 0.03, 8.4, 8), chrome, 0, 0.16, 0.28).rotation.z = Math.PI / 2;
  for (const x of [-4.3, 4.3]) add(gantry, new RoundedBoxGeometry(FW + 0.12, 0.5, 1.4, 3, 0.05), frameMat, x, 0, -0.38); // 两端滑块包住立柱
  const carriage = new THREE.Group();
  gantry.add(carriage);
  add(carriage, new RoundedBoxGeometry(0.86, 0.8, 0.8, 3, 0.07), purple, 0, -0.1, 0.6);
  add(carriage, new RoundedBoxGeometry(0.9, 0.07, 0.84, 2, 0.02), gold, 0, 0.27, 0.6); // 金色顶板
  add(carriage, new THREE.BoxGeometry(0.7, 0.12, 0.7), alu, 0, 0.36, 0.6);
  for (let i = 0; i < 7; i++) add(carriage, new THREE.BoxGeometry(0.72, 0.42, 0.04), alu, 0, 0.62, 0.3 + i * 0.1); // 散热片
  add(carriage, new THREE.BoxGeometry(0.6, 0.06, 0.02), new THREE.MeshStandardMaterial({ color: '#111', emissive: '#59d6ff', emissiveIntensity: 2.6 }), 0, 0.22, 1.01);
  const fan = add(carriage, new THREE.CylinderGeometry(0.24, 0.24, 0.04, 6), new THREE.MeshStandardMaterial({ color: '#9a9ea4', metalness: 0.9, roughness: 0.25 }), 0, -0.12, 1.0);
  fan.rotation.x = Math.PI / 2;
  add(carriage, new THREE.TorusGeometry(0.27, 0.045, 10, 32), core, 0, -0.12, 1.0); // 风扇外圈：发光能量环
  add(carriage, new THREE.CylinderGeometry(0.08, 0.08, 0.16, 12), aluLight, 0, -0.56, 0.6);
  add(carriage, new THREE.ConeGeometry(0.1, 0.2, 16), new THREE.MeshStandardMaterial({ color: '#c99436', metalness: 1, roughness: 0.25 }), 0, -0.72, 0.6).rotation.x = Math.PI;
  const TIP_OFFSET = -0.82;

  // ---------- 真机细节：电机 / 皮带 / 滚轮 / 型材槽 / 平台夹子（让它看起来像台真打印机，而不是几根黑棍子）----------
  const black = new THREE.MeshStandardMaterial({ color: '#141518', metalness: 0.35, roughness: 0.5 });
  const steel = new THREE.MeshStandardMaterial({ color: '#c9ccd1', metalness: 0.95, roughness: 0.28 });
  const rubber = new THREE.MeshStandardMaterial({ color: '#0b0b0c', roughness: 0.85 });
  /** 42 步进电机：黑色机身 + 上下两片银色端盖 + 出轴 */
  const stepper = (parent, x, y, z, axis = 'y') => {
    const m = new THREE.Group();
    m.position.set(x, y, z);
    if (axis === 'x') m.rotation.z = Math.PI / 2;
    if (axis === 'z') m.rotation.x = Math.PI / 2;
    parent.add(m);
    add(m, new RoundedBoxGeometry(0.46, 0.34, 0.46, 2, 0.03), black, 0, 0, 0);
    add(m, new RoundedBoxGeometry(0.47, 0.06, 0.47, 2, 0.02), steel, 0, 0.2, 0);
    add(m, new RoundedBoxGeometry(0.47, 0.06, 0.47, 2, 0.02), steel, 0, -0.2, 0);
    add(m, new THREE.CylinderGeometry(0.11, 0.11, 0.04, 20), steel, 0, 0.25, 0);
    add(m, new THREE.CylinderGeometry(0.03, 0.03, 0.16, 10), steel, 0, 0.33, 0);
    for (const [dx, dz] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) add(m, new THREE.CylinderGeometry(0.025, 0.025, 0.02, 8), steel, dx, 0.24, dz); // 螺丝
    return m;
  };
  for (const sx of [-1, 1]) {
    const lx = sx * SCREW_X;
    // Z 轴：丝杆下面的电机 + 联轴器
    stepper(root, lx, 1.35, FZ + 0.15);
    add(root, new THREE.CylinderGeometry(0.09, 0.09, 0.24, 16), steel, lx, 1.7, FZ + 0.15);
    // 铝型材的 V 型槽：立柱正面 / 外侧面各两道深色细槽
    for (const off of [-0.13, 0, 0.13]) { // 型材四面各三道槽（中间一道是 T 型槽口，宽一点）
      const gw = off ? 0.03 : 0.07;
      add(root, new THREE.BoxGeometry(gw, 6.9, 0.012), black, sx * 4.3 + off, 3.95, FZ + HW + 0.004);
      add(root, new THREE.BoxGeometry(0.012, 6.9, gw), black, sx * (4.3 + HW + 0.004), 3.95, FZ + off);
    }
    // 龙门两端的滑轮：外侧两只黑色 V 轮压在立柱上
    for (const dy of [-0.13, 0.13]) {
      const w = add(gantry, new THREE.CylinderGeometry(0.13, 0.13, 0.08, 20), rubber, sx * (4.3 + HW + 0.1), dy * 1.3, FZ);
      w.rotation.z = Math.PI / 2;
      add(gantry, new THREE.CylinderGeometry(0.04, 0.04, 0.1, 8), steel, sx * (4.3 + HW + 0.12), dy * 1.3, FZ).rotation.z = Math.PI / 2;
    }
  }
  // X 轴：左端电机 + 右端惰轮，中间一条同步皮带（上下两股）贴着龙门横梁正面
  stepper(gantry, -3.7, 0.02, 0.56, 'z');
  const idler = add(gantry, new THREE.CylinderGeometry(0.12, 0.12, 0.12, 20), steel, 3.7, 0.02, 0.4);
  idler.rotation.x = Math.PI / 2;
  for (const dy of [-0.11, 0.13]) add(gantry, new THREE.BoxGeometry(7.4, 0.045, 0.014), rubber, 0, dy, 0.345);
  // 平台前沿两个长尾夹，夹住玻璃（真机常见）
  for (const dx of [-2.9, 2.9]) {
    const cx = P.x + dx, cz = P.z + GLASS.d / 2;
    add(root, new THREE.BoxGeometry(0.42, 0.13, 0.2), black, cx, GLASS.top - 0.03, cz + 0.02);
    const handle = add(root, new THREE.TorusGeometry(0.16, 0.014, 6, 16, Math.PI), steel, cx, GLASS.top + 0.04, cz + 0.13);
    handle.rotation.x = -0.5;
  }

  // 料盘 + 导丝管：挂在左立柱外侧中部，黑色盘边 + 彩色耗材
  const spoolColors = ['#e94b4b', '#f4c430', '#3a7bd5', '#f2f2f2'];
  const SPOOL = { x: -5.0, y: 4.3, z: -0.9, gap: 0.2 }; // 立柱加粗后往外挪一点，别插进型材
  const flangeMat = new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.35, metalness: 0.2 });
  spoolColors.forEach((c, i) => {
    const x = SPOOL.x - i * SPOOL.gap;
    add(root, new THREE.CylinderGeometry(0.5, 0.5, 0.14, 40), new THREE.MeshStandardMaterial({ color: c, roughness: 0.45 }), x, SPOOL.y, SPOOL.z).rotation.z = Math.PI / 2;
    for (const d of [-0.075, 0.075]) add(root, new THREE.CylinderGeometry(0.64, 0.64, 0.025, 40), flangeMat, x + d, SPOOL.y, SPOOL.z).rotation.z = Math.PI / 2;
    add(root, new THREE.CylinderGeometry(0.2, 0.2, 0.17, 20), new THREE.MeshStandardMaterial({ color: '#4fb6e6', roughness: 0.4 }), x, SPOOL.y, SPOOL.z).rotation.z = Math.PI / 2;
  });
  add(root, new THREE.CylinderGeometry(0.05, 0.05, 1.1, 8), chrome, SPOOL.x - 0.35, SPOOL.y, SPOOL.z).rotation.z = Math.PI / 2;
  // 导丝管：几何体只建一次，每帧原地改顶点（以前每两帧重建 4 根 TubeGeometry，频繁分配内存会触发 GC 卡顿）
  const SEG = 28, RAD = 6, TUBE_R = 0.03;
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(), new THREE.Vector3(1, 0, 0), new THREE.Vector3(2, 0, 0), new THREE.Vector3(3, 0, 0)]);
  const tubes = spoolColors.map((c) => {
    const geo = new THREE.TubeGeometry(curve, SEG, TUBE_R, RAD);
    geo.attributes.position.setUsage(THREE.DynamicDrawUsage);
    geo.attributes.normal.setUsage(THREE.DynamicDrawUsage);
    const tube = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: c, roughness: 0.4, transparent: true, opacity: 0.85 }));
    tube.frustumCulled = false;
    root.add(tube);
    return tube;
  });
  const tipW = new THREE.Vector3();
  const _p = new THREE.Vector3(), _q = new THREE.Vector3(), _t = new THREE.Vector3(), _n = new THREE.Vector3(), _b = new THREE.Vector3(), _ref = new THREE.Vector3(0, 0, 1);
  function sweepTube(geo) {
    const pos = geo.attributes.position.array, nor = geo.attributes.normal.array;
    for (let i = 0; i <= SEG; i++) {
      const u = i / SEG;
      curve.getPoint(u, _p);
      curve.getPoint(Math.min(1, u + 0.01), _q);
      if (u >= 0.99) curve.getPoint(u - 0.01, _t), _q.copy(_p).add(_p).sub(_t); // 末端用反向差分
      _t.subVectors(_q, _p).normalize();
      _n.crossVectors(_t, _ref).normalize();
      _b.crossVectors(_t, _n);
      for (let j = 0; j <= RAD; j++) {
        const v = (j / RAD) * Math.PI * 2, cs = -Math.cos(v), sn = Math.sin(v); // 与 TubeGeometry 相同的环向公式，三角形朝向不变
        const k = (i * (RAD + 1) + j) * 3;
        const nx = cs * _n.x + sn * _b.x, ny = cs * _n.y + sn * _b.y, nz = cs * _n.z + sn * _b.z;
        nor[k] = nx; nor[k + 1] = ny; nor[k + 2] = nz;
        pos[k] = _p.x + TUBE_R * nx; pos[k + 1] = _p.y + TUBE_R * ny; pos[k + 2] = _p.z + TUBE_R * nz;
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.normal.needsUpdate = true;
  }
  function updateTubes() {
    carriage.getWorldPosition(tipW);
    tubes.forEach((tube, i) => {
      const off = (i - 1.5) * 0.07;
      curve.points[0].set(SPOOL.x - i * SPOOL.gap, SPOOL.y + 0.6, SPOOL.z);
      curve.points[1].set(-4.3 + off, Math.max(tipW.y, 6) + 2.0, -0.6);
      curve.points[2].set((tipW.x - 3.6) / 2, Math.max(tipW.y, 6) + 1.9, 0.2);
      curve.points[3].set(tipW.x + off, tipW.y + 0.9, 0.55);
      sweepTube(tube.geometry);
    });
  }

  // 顶梁上方（时钟右边）的两块 LED 点阵屏：等待人数 / 正在打印（名字太长时滚动）
  const LED_COLS = 76, LED_ROWS = 28, DOT = 8;
  const src = document.createElement('canvas');
  src.width = LED_COLS;
  src.height = LED_ROWS;
  const sctxLed = src.getContext('2d', { willReadFrequently: true });
  const ledCv = document.createElement('canvas');
  ledCv.width = LED_COLS * DOT;
  ledCv.height = LED_ROWS * DOT;
  const lctx = ledCv.getContext('2d');
  const ledTex = new THREE.CanvasTexture(ledCv);
  ledTex.colorSpace = THREE.SRGBColorSpace;
  ledTex.anisotropy = 8;
  const board = new THREE.Group();
  board.position.set(1.15, 8.75, -0.9);
  root.add(board);
  const ledMat = new THREE.MeshBasicMaterial({ map: ledTex, toneMapped: false });
  ledMat.color.setScalar(1.55);
  const glowMat = new THREE.MeshStandardMaterial({ color: '#3a0a0c', emissive: '#ff3b1f', emissiveIntensity: 1.9, roughness: 0.4 }); // LED 屏外框：红色发光
  add(board, new THREE.BoxGeometry(0.1, 0.6, 0.1), aluLight, -1.4, -1.0, -0.05);
  add(board, new THREE.BoxGeometry(0.1, 0.6, 0.1), aluLight, 1.4, -1.0, -0.05);
  for (const [row, y] of [[0, 0.5], [1, -0.5]]) {
    add(board, new RoundedBoxGeometry(4.12, 0.92, 0.12, 2, 0.06), glowMat, 0, y, -0.06).castShadow = false; // 发光边框
    add(board, new RoundedBoxGeometry(3.96, 0.78, 0.2, 2, 0.05), alu, 0, y, 0);
    const geo = new THREE.PlaneGeometry(3.8, 0.7);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 0.5 + (row === 0 ? 0.5 : 0));
    const face = add(board, geo, ledMat, 0, y, 0.105);
    face.castShadow = false;
  }
  let ledKey = '', ledScroll = 0, ledLast = 0;
  const FONT = '"PingFang SC","Microsoft YaHei",sans-serif';
  /** banner：临时横幅（如「全场助力成功！」），有值时第二行显示它 */
  function drawLed(queue, name, now, banner = null) {
    const line2 = banner || (name ? `打印：${name}` : '打印：--');
    sctxLed.font = `bold 12px ${FONT}`;
    const w2 = sctxLed.measureText(line2).width;
    const scroll = w2 > LED_COLS - 4;
    const key = queue + '|' + line2;
    if (key === ledKey && !scroll) return;
    if (scroll && now - ledLast < 50 && key === ledKey) return; // 滚动约 20fps
    if (key !== ledKey) ledScroll = 0;
    ledKey = key;
    ledLast = now;
    sctxLed.clearRect(0, 0, LED_COLS, LED_ROWS);
    sctxLed.fillStyle = '#fff';
    sctxLed.textBaseline = 'top';
    sctxLed.font = `bold 12px ${FONT}`;
    sctxLed.fillText(`等待：${queue}`, 2, 1);
    if (scroll) {
      ledScroll = (ledScroll + 1) % (w2 + 24);
      sctxLed.fillText(line2, 2 - ledScroll, 15);
      sctxLed.fillText(line2, 2 - ledScroll + w2 + 24, 15);
    } else sctxLed.fillText(line2, 2, 15);
    // 采样成点阵：亮点橙色、暗点深褐
    const px = sctxLed.getImageData(0, 0, LED_COLS, LED_ROWS).data;
    lctx.fillStyle = '#080806';
    lctx.fillRect(0, 0, ledCv.width, ledCv.height);
    for (let y = 0; y < LED_ROWS; y++) {
      for (let x = 0; x < LED_COLS; x++) {
        const on = px[(y * LED_COLS + x) * 4 + 3] > 90;
        // 暗灯珠保留网格，亮灯珠以外圈和亮芯形成清晰的电子点阵。
        const dx = x * DOT, dy = y * DOT;
        lctx.fillStyle = on ? (y < 14 ? '#a8761c' : '#b0281a') : '#1c100c';
        lctx.fillRect(dx + 1, dy + 1, DOT - 2, DOT - 2);
        if (on) {
          lctx.fillStyle = y < 14 ? '#ffd36a' : '#ff5a3a'; // 第一行金色、第二行红橙
          lctx.fillRect(dx + 2, dy + 2, DOT - 4, DOT - 4);
        }
      }
    }
    ledTex.needsUpdate = true;
  }
  drawLed(0, null, 0);

  // 小显示屏：剩余 / 已打印。贴图 4 倍分辨率、大字号，屏幕转向全景机位，远处也看得清
  const SW = 1024, SH = 640;
  const scv = document.createElement('canvas');
  scv.width = SW;
  scv.height = SH;
  const sctx = scv.getContext('2d');
  const stex = new THREE.CanvasTexture(scv);
  stex.colorSpace = THREE.SRGBColorSpace;
  stex.anisotropy = 16;
  const monitor = new THREE.Group();
  monitor.position.set(-3.0, 1.15, 1.6); // 与参考画面一样，位于打印台左前方
  monitor.rotation.y = 0.38; // 朝向右前方的全景机位
  monitor.scale.setScalar(1.75);
  root.add(monitor);
  add(monitor, new THREE.BoxGeometry(0.7, 0.08, 0.08), aluLight, -0.55, 0.75, -0.12); // 支架接到立柱
  const scrBody = add(monitor, new RoundedBoxGeometry(1.35, 0.88, 0.1, 2, 0.03), alu, 0, 0.75, 0);
  scrBody.rotation.x = -0.12;
  const scr = add(monitor, new THREE.PlaneGeometry(1.26, 0.79), new THREE.MeshBasicMaterial({ map: stex, toneMapped: false }), 0, 0.756, 0.056);
  scr.rotation.x = -0.12;
  scr.castShadow = false;
  let last = '';
  function setScreen(remain, done) {
    const key = remain + '/' + done;
    if (key === last) return;
    last = key;
    const FONT = '"PingFang SC","Microsoft YaHei",sans-serif';
    sctx.fillStyle = '#04070a';
    sctx.fillRect(0, 0, SW, SH);
    sctx.textBaseline = 'middle';
    sctx.fillStyle = '#3f6';
    sctx.beginPath();
    sctx.arc(78, 110, 26, 0, Math.PI * 2);
    sctx.fill();
    sctx.font = `800 92px ${FONT}`;
    sctx.fillStyle = '#b6ffc8';
    sctx.textAlign = 'left';
    sctx.fillText('打印中', 130, 112);
    sctx.fillStyle = 'rgba(255,255,255,.18)';
    sctx.fillRect(50, 200, SW - 100, 4);
    sctx.font = `700 96px ${FONT}`;
    sctx.fillStyle = '#e3ffe9';
    sctx.fillText('剩余打印', 60, 318);
    sctx.fillText('已经打印', 60, 498);
    sctx.font = `bold 128px Menlo,"SF Mono",monospace`;
    sctx.fillStyle = '#fff';
    sctx.textAlign = 'right';
    sctx.fillText(String(remain), SW - 60, 322);
    sctx.fillText(String(done), SW - 60, 502);
    stex.needsUpdate = true;
  }
  setScreen(0, 0);

  // 小仙人掌
  const cac = new THREE.Group();
  cac.position.set(-3.8, 0.5, -1.6); // 放到台面左后角
  root.add(cac);
  add(cac, new THREE.CylinderGeometry(0.17, 0.13, 0.26, 16), new THREE.MeshStandardMaterial({ color: '#e9e2d6' }), 0, 0.13, 0);
  add(cac, new THREE.CapsuleGeometry(0.1, 0.32, 6, 12), new THREE.MeshStandardMaterial({ color: '#4f8a4b', roughness: 0.7 }), 0, 0.5, 0);
  add(cac, new THREE.CapsuleGeometry(0.055, 0.14, 4, 8), new THREE.MeshStandardMaterial({ color: '#4f8a4b', roughness: 0.7 }), 0.13, 0.5, 0).rotation.z = -0.6;

  const arm = buildArm(root, alu, aluLight, chrome, purple, gold, core);
  const clock = buildGauge(root, add, purple, gold, core);
  const hangers = buildHangers(root);
  function updateDecor(now, printing = false) {
    clock.update(now, printing);
    const t = now / 1000;
    hangers.forEach((h, i) => {
      h.rotation.z = Math.sin(t * 0.7 + i * 1.7) * 0.025;
      const m = h.userData.deco;
      m.rotation.y = t * 0.6 + i * 1.3; // 宝石慢慢自转，切面轮流反光
      m.material.emissiveIntensity = 0.25 + 0.55 * Math.pow((Math.sin(t * 1.6 + i * 2.4) + 1) / 2, 3); // 一闪一闪
    });
  }

  return { gantry, carriage, fan, led, TIP_OFFSET, beltMap, updateTubes, setScreen, setLed: drawLed, arm, updateDecor };
}

/** 玻璃高光条贴图：两道平行的斜向柔光带，两端渐隐 */
function glassStreakTex() {
  const W = 512, H = 256;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  const band = (x, w, a) => {
    ctx.save();
    ctx.translate(x, H / 2);
    ctx.rotate(-0.5);
    const g = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, `rgba(235,242,255,${a})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-w / 2, -H, w, H * 2);
    ctx.restore();
  };
  band(W * 0.3, 70, 0.32);
  band(W * 0.41, 22, 0.42);
  // 左右两端渐隐，免得高光条在台面边缘被硬切
  ctx.globalCompositeOperation = 'destination-in';
  const fade = ctx.createLinearGradient(0, 0, W, 0);
  fade.addColorStop(0, 'rgba(0,0,0,0)');
  fade.addColorStop(0.12, 'rgba(0,0,0,1)');
  fade.addColorStop(0.88, 'rgba(0,0,0,1)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, W, H);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------- 顶梁左上方的喷头温度表（原来是座钟，和打印机主题不搭）----------
// 金色齿轮外圈 + 糖果红内圈 + 深色表盘：0~300°C 刻度、250 以上红区，指针 + 数字读数。
// 打印时升到约 215°C 并轻微抖动，空闲时回落到 190°C 保温；指针缓动，看着像真机在加热。
export const GAUGE = { idle: 190, hot: 215, min: 0, max: 300, sweep: Math.PI * 1.5 };
function buildGauge(root, add, red, gold, core) {
  const g = new THREE.Group();
  g.position.set(-2.55, 8.95, -0.95);
  root.add(g);
  const R = 1.15;
  // 齿轮外圈：16 个齿，挤出带倒角
  const teeth = 16, rIn = R + 0.06, rOut = R + 0.22;
  const sh = new THREE.Shape();
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2, step = (Math.PI * 2) / teeth;
    const pts = [[a0, rIn], [a0 + step * 0.18, rOut], [a0 + step * 0.5, rOut], [a0 + step * 0.68, rIn]];
    pts.forEach(([a, r], k) => (i === 0 && k === 0 ? sh.moveTo : sh.lineTo).call(sh, Math.cos(a) * r, Math.sin(a) * r));
  }
  sh.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, R - 0.02, 0, Math.PI * 2, true);
  sh.holes.push(hole);
  const gear = add(g, new THREE.ExtrudeGeometry(sh, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.025, bevelSegments: 2, curveSegments: 48 }), gold, 0, 0, -0.12);
  add(g, new THREE.CylinderGeometry(R, R, 0.2, 64), red, 0, 0, -0.08).rotation.x = Math.PI / 2; // 红色表壳
  add(g, new THREE.TorusGeometry(R - 0.03, 0.06, 16, 64), gold, 0, 0, 0.04); // 金色表圈

  const cv = document.createElement('canvas');
  cv.width = cv.height = 512;
  const ctx = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const faceMat = new THREE.MeshStandardMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.35, roughness: 0.4 });
  add(g, new THREE.CircleGeometry(R - 0.08, 64), faceMat, 0, 0, 0.03).castShadow = false;
  // 表面玻璃罩：一点清漆反光
  const cover = add(g, new THREE.CircleGeometry(R - 0.08, 64), new THREE.MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: 0.08, roughness: 0.02, clearcoat: 1, envMapIntensity: 2.5, depthWrite: false }), 0, 0, 0.07);
  cover.castShadow = false;
  add(g, new THREE.SphereGeometry(0.11, 16, 12), core, 0, 0, 0.08); // 中心发光轴
  // 支架：两根金色斜撑立在顶梁上（沿用座钟的位置）
  for (const sgn of [-1, 1]) add(g, new THREE.CylinderGeometry(0.05, 0.05, 1.3, 10), gold, sgn * 0.55, -R - 0.15, -0.02).rotation.z = sgn * 0.45;

  const C = 256, A0 = Math.PI * 0.75; // 刻度从左下 135° 开始顺时针扫 270°
  const ang = (v) => A0 + ((v - GAUGE.min) / (GAUGE.max - GAUGE.min)) * GAUGE.sweep;
  function draw(v, printing) {
    ctx.fillStyle = '#121419';
    ctx.fillRect(0, 0, 512, 512);
    const rg = ctx.createRadialGradient(C, C * 0.8, 20, C, C, 250);
    rg.addColorStop(0, 'rgba(90,110,140,0.25)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, 512, 512);
    // 红区 250~300
    ctx.lineWidth = 18;
    ctx.strokeStyle = '#e0261b';
    ctx.beginPath();
    ctx.arc(C, C, 206, ang(250), ang(300));
    ctx.stroke();
    // 工作区 180~230 冰蓝
    ctx.strokeStyle = '#3fc8ff';
    ctx.beginPath();
    ctx.arc(C, C, 206, ang(180), ang(230));
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let t = 0; t <= 300; t += 10) {
      const a = ang(t), major = t % 50 === 0;
      ctx.strokeStyle = major ? '#f2d38a' : '#8a8f99';
      ctx.lineWidth = major ? 6 : 2.5;
      const r0 = major ? 214 : 222;
      ctx.beginPath();
      ctx.moveTo(C + Math.cos(a) * r0, C + Math.sin(a) * r0);
      ctx.lineTo(C + Math.cos(a) * 240, C + Math.sin(a) * 240);
      ctx.stroke();
      if (major) {
        ctx.fillStyle = '#f2d38a';
        ctx.font = '700 34px "Helvetica Neue",Arial,sans-serif';
        ctx.fillText(String(t), C + Math.cos(a) * 172, C + Math.sin(a) * 172);
      }
    }
    ctx.fillStyle = '#c9ced8';
    ctx.font = '700 30px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('喷头温度 °C', C, C - 78);
    // 数字读数
    ctx.fillStyle = '#05070a';
    ctx.fillRect(C - 92, C + 70, 184, 66);
    ctx.fillStyle = printing ? '#ffb24a' : '#59d6ff';
    ctx.font = '800 52px "SF Mono",Menlo,Consolas,monospace';
    ctx.fillText(`${Math.round(v)}°`, C, C + 104);
    ctx.font = '700 24px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText(printing ? '● 打印中' : '○ 保温', C, C + 160);
    // 指针
    const a = ang(v);
    ctx.save();
    ctx.translate(C, C);
    ctx.rotate(a);
    ctx.fillStyle = '#ff3b2f';
    ctx.shadowColor = 'rgba(255,60,40,0.8)';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(-28, -7);
    ctx.lineTo(196, -2);
    ctx.lineTo(196, 2);
    ctx.lineTo(-28, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    tex.needsUpdate = true;
  }
  let temp = GAUGE.idle, shown = null, shownPrinting = null, lastT = 0, lastDraw = 0;
  return {
    update(now, printing) {
      const dt = Math.min(0.1, (now - lastT) / 1000 || 0);
      lastT = now;
      const target = printing ? GAUGE.hot + Math.sin(now / 700) * 1.5 + Math.sin(now / 263) * 0.8 : GAUGE.idle;
      temp += (target - temp) * Math.min(1, dt * (printing ? 0.9 : 0.35)); // 升温快、降温慢
      gear.rotation.z = Math.sin(now / 4000) * 0.03; // 齿轮外圈轻轻晃一下，静止画面也有生气
      // 指针变化明显或状态切换才重画贴图，且最多 15 次/秒
      if ((shown === null || Math.abs(temp - shown) > 0.15 || printing !== shownPrinting) && now - lastDraw > 66) {
        shown = temp;
        shownPrinting = printing;
        lastDraw = now;
        draw(temp, printing);
      }
    },
  };
}

// ---------- 吊挂装饰：五色发光宝石一排挂在打印机最上面的挂杆下 + 一串小彩灯，轻轻摆动、慢慢自转 ----------
function buildHangers(root) {
  const mat = new THREE.MeshStandardMaterial({ color: '#f0d27a', roughness: 0.45, metalness: 0.1, emissive: '#6b5410', emissiveIntensity: 0.25 });
  const strMat = new THREE.MeshBasicMaterial({ color: '#f4f1ea' });
  const extrude = (shape, depth) => {
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 3, curveSegments: 24 });
    geo.center();
    return geo;
  };
  const star = (R) => {
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? R * 0.45 : R;
      i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    return extrude(s, 0.12);
  };
  const moon = (R) => {
    const c = R * 0.5, ri = Math.hypot(c, R), a = Math.atan2(R, -c);
    const s = new THREE.Shape();
    s.absarc(0, 0, R, Math.PI / 2, (Math.PI * 3) / 2, false);
    s.absarc(c, 0, ri, -a, a, true);
    return extrude(s, 0.14);
  };
  // 挂杆：两根短臂从立柱顶端往前伸，横杆在打印头前方，吊线不再穿出画面
  const TOP = 7.15, ROD_Z = 0.6;
  const rodMat = new THREE.MeshStandardMaterial({ color: '#1e1f22', metalness: 0.75, roughness: 0.34 });
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 8.6, 10), rodMat);
  rod.rotation.z = Math.PI / 2;
  rod.position.set(0, TOP, ROD_Z);
  root.add(rod);
  for (const x of [-4.3, 4.3]) {
    const armM = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, ROD_Z + 0.9), rodMat);
    armM.position.set(x, TOP, (ROD_Z - 0.9) / 2);
    root.add(armM);
  }
  const heart = (R) => {
    const s = new THREE.Shape();
    s.moveTo(0, -R);
    s.bezierCurveTo(R * 1.3, -R * 0.1, R * 0.9, R * 0.95, 0, R * 0.4);
    s.bezierCurveTo(-R * 0.9, R * 0.95, -R * 1.3, -R * 0.1, 0, -R);
    return extrude(s, 0.12);
  };
  // 原创多面体发光宝石（红 / 蓝 / 紫 / 绿 / 黄五色，两种切工：八面体、长条水晶），全挂在最上面一排，高低错落
  const gemCut = (kind, R) => {
    if (kind === 'oct') { const g = new THREE.OctahedronGeometry(R, 0); g.scale(0.8, 1.25, 0.8); return g; }
    const g = new THREE.CylinderGeometry(R * 0.55, R * 0.55, R * 1.3, 6, 1); // 长条水晶：六棱柱 + 上下尖顶
    const top = new THREE.ConeGeometry(R * 0.55, R * 0.7, 6); top.translate(0, R * 1.0, 0);
    const bot = new THREE.ConeGeometry(R * 0.55, R * 0.7, 6); bot.rotateX(Math.PI); bot.translate(0, -R * 1.0, 0);
    return mergeGeometries([g.toNonIndexed(), top.toNonIndexed(), bot.toNonIndexed()]);
  };
  const GEM_COLORS = ['#ff2a3a', '#2f7bff', '#a63dff', '#2bd46a', '#ffd23a'];
  const items = [-3.7, -2.85, -2.0, -1.2, -0.35, 0.5, 1.35, 2.2, 3.05, 3.8].map((x, i) => ({
    geo: gemCut(i % 2 ? 'oct' : 'crystal', i % 3 ? 0.24 : 0.3),
    x, y: [6.55, 6.25, 6.6, 6.35, 6.7, 6.3, 6.6, 6.25, 6.65, 6.35][i], rz: 0, color: GEM_COLORS[i % 5],
  }));
  // 彩灯串：沿挂杆垂两段弧线，一串小灯泡（金 / 冰蓝 / 粉交替），亮度高于泛光阈值会晕开
  const bulbGeo = new THREE.SphereGeometry(0.055, 10, 8);
  const bulbMats = ['#ffd27a', '#7fe8ff', '#ff4a3a'].map((c) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 2.4, roughness: 0.4 }));
  const wire = [];
  for (const [x0, x1] of [[-4.2, 0], [0, 4.2]]) {
    const n = 14;
    for (let i = 0; i <= n; i++) {
      const u = i / n, x = x0 + (x1 - x0) * u, y = TOP - 0.05 - Math.sin(u * Math.PI) * 0.55;
      wire.push(new THREE.Vector3(x, y, ROD_Z + 0.04));
      if (i % 2 === 1) {
        const b = new THREE.Mesh(bulbGeo, bulbMats[(wire.length >> 1) % 3]);
        b.position.set(x, y - 0.07, ROD_Z + 0.04);
        root.add(b);
      }
    }
  }
  const wireMesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wire), 120, 0.008, 4, false), strMat);
  root.add(wireMesh);
  return items.map((it) => {
    const pivot = new THREE.Group(); // 绕顶端吊点摆动
    pivot.position.set(it.x, TOP, ROD_Z);
    root.add(pivot);
    const len = TOP - it.y;
    const str = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, len, 4), strMat);
    str.position.y = -len / 2;
    pivot.add(str);
    const m = new THREE.Mesh(it.geo, it.color
      ? new THREE.MeshPhysicalMaterial({ color: it.color, emissive: it.color, emissiveIntensity: 0.5, metalness: 0.1, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.02, flatShading: true, envMapIntensity: 2.2 })
      : mat.clone()); // 每颗独立材质，各自闪烁（宝石：切面平光 + 清漆高光 + 自发光，会被泛光晕开）
    m.position.y = -len - 0.3;
    m.rotation.z = it.rz;
    m.castShadow = true;
    pivot.add(m);
    pivot.userData.deco = m;
    return pivot;
  });
}

// ---------- 机械臂：两段式 IK + 平行夹爪，负责把打好的徽章夹起来放上传送带 ----------
// main.js 用关键帧驱动：arm.pose(手腕位置, 夹爪开合 0~1)；空闲时 arm.idle() 回待机位轻微晃动。
const SHOULDER_Y = 3.2;
export const ARM_FINGER_REACH = 0.47; // 手腕中心到指尖的垂直距离，夹取点 = 手腕位置 - 这个值
// 机械臂：红金机甲风——红色臂身 + 金色关节 / 夹爪 + 关节两侧冰蓝色发光核心
function buildArm(root, alu, aluLight, chrome, purple, gold, core) {
  const accent = purple; // 臂身：糖果红金属漆
  const pad = purple;
  const base = new THREE.Group();
  base.position.set(-5.5, 0, 1.9); // 立在打印机左前方，够得着后方平台和前方（加宽后的）传送带
  root.add(base);
  const mk = (parent, geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  mk(base, new THREE.CylinderGeometry(0.55, 0.65, 0.3, 32), alu, 0, 0.15, 0);
  mk(base, new THREE.CylinderGeometry(0.26, 0.32, 2.95, 24), accent, 0, 1.68, 0);
  mk(base, new THREE.TorusGeometry(0.29, 0.04, 8, 24), core, 0, 3.0, 0).rotation.x = Math.PI / 2; // 发光环
  mk(base, new THREE.TorusGeometry(0.62, 0.05, 8, 40), gold, 0, 0.3, 0).rotation.x = Math.PI / 2; // 底座金边
  for (const y of [0.9, 2.3]) mk(base, new THREE.CylinderGeometry(0.335, 0.335, 0.07, 24), gold, 0, y, 0); // 立柱金箍
  const yaw = new THREE.Group();
  yaw.position.y = SHOULDER_Y;
  base.add(yaw);
  mk(yaw, new THREE.SphereGeometry(0.34, 24, 16), gold, 0, 0, 0);
  for (const z of [-0.33, 0.33]) mk(yaw, new THREE.CylinderGeometry(0.15, 0.15, 0.05, 24), core, 0, 0, z).rotation.x = Math.PI / 2; // 肩部能量核心
  const L1 = 3.9, L2 = 3.7;
  const shoulder = new THREE.Group();
  yaw.add(shoulder);
  mk(shoulder, new RoundedBoxGeometry(L1, 0.28, 0.28, 2, 0.09), accent, L1 / 2, 0, 0);
  for (const z of [-0.145, 0.145]) mk(shoulder, new THREE.BoxGeometry(L1 * 0.7, 0.05, 0.012), gold, L1 / 2, 0, z); // 两侧金色饰条
  const elbow = new THREE.Group();
  elbow.position.x = L1;
  shoulder.add(elbow);
  mk(elbow, new THREE.CylinderGeometry(0.3, 0.3, 0.42, 24), gold, 0, 0, 0).rotation.x = Math.PI / 2;
  for (const z of [-0.215, 0.215]) mk(elbow, new THREE.CylinderGeometry(0.16, 0.16, 0.03, 24), core, 0, 0, z).rotation.x = Math.PI / 2; // 肘部能量核心
  mk(elbow, new RoundedBoxGeometry(L2, 0.22, 0.22, 2, 0.08), accent, L2 / 2, 0, 0);
  for (const z of [-0.115, 0.115]) mk(elbow, new THREE.BoxGeometry(L2 * 0.65, 0.04, 0.012), gold, L2 / 2, 0, z);
  const wrist = new THREE.Group();
  wrist.position.x = L2;
  elbow.add(wrist);
  mk(wrist, new THREE.SphereGeometry(0.2, 16, 12), gold, 0, 0, 0);
  // hand 抵消底座偏航，让夹爪始终沿世界 z 方向夹（夹住圆牌的前后两面）
  const hand = new THREE.Group();
  wrist.add(hand);
  mk(hand, new THREE.CylinderGeometry(0.1, 0.1, 0.18, 16), alu, 0, -0.12, 0);
  mk(hand, new RoundedBoxGeometry(0.34, 0.08, 0.9, 2, 0.03), aluLight, 0, -0.24, 0);
  const fingers = [-1, 1].map((sgn) => {
    const f = new THREE.Group();
    hand.add(f);
    mk(f, new THREE.BoxGeometry(0.22, 0.34, 0.06), gold, 0, -0.42, 0); // 金色夹爪
    mk(f, new THREE.BoxGeometry(0.2, 0.14, 0.03), pad, 0, -0.52, -sgn * 0.04);
    f.userData.sgn = sgn;
    return f;
  });
  const OPEN = 0.4, CLOSED = 0.17;

  const home = new THREE.Vector3(-4.3, 5.2, 1.7);
  const cur = home.clone();
  const local = new THREE.Vector3();
  const idleTarget = new THREE.Vector3();
  let grip = 0;

  function solve(p) {
    local.copy(p).sub(base.position);
    local.y -= SHOULDER_Y;
    const yawA = Math.atan2(-local.z, local.x);
    yaw.rotation.y = yawA;
    const horiz = Math.hypot(local.x, local.z);
    const d = THREE.MathUtils.clamp(Math.hypot(horiz, local.y), 0.3, L1 + L2 - 0.01);
    const a = Math.atan2(local.y, horiz);
    const b = Math.acos(THREE.MathUtils.clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
    shoulder.rotation.z = a + b; // 肘朝上
    const c = Math.acos(THREE.MathUtils.clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1));
    elbow.rotation.z = -(Math.PI - c);
    wrist.rotation.z = -(shoulder.rotation.z + elbow.rotation.z); // 夹爪始终朝下
    hand.rotation.y = -yawA;
  }
  function setGrip(g) {
    grip = g;
    const z = OPEN + (CLOSED - OPEN) * g;
    for (const f of fingers) f.position.z = f.userData.sgn * z;
  }

  return {
    cur,
    home,
    /** 直接摆到指定手腕位置（关键帧驱动时用），grip 0 张开 / 1 夹紧 */
    pose(p, g) {
      cur.copy(p);
      solve(cur);
      setGrip(g);
    },
    /** 空闲：回待机位并轻微晃动 */
    idle(dt, t) {
      idleTarget.set(home.x + Math.sin(t * 0.6) * 0.15, home.y + Math.sin(t * 0.9) * 0.1, home.z);
      cur.lerp(idleTarget, 1 - Math.exp(-dt * 2.5));
      solve(cur);
      setGrip(grip + (0 - grip) * (1 - Math.exp(-dt * 6)));
    },
  };
}
