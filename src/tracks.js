import {offsetVertices,solveWidth,widthSolver} from './roadWidth.js?v=250';
import {roadGroups} from './undertray.js?v=233';
import { cityPoints } from './cityCircuit.js?v=211';
import { ENERGY_FINISH, ENERGY_MERGE, ENERGY_SPLIT, energyPoints } from './energyTrack.js?v=189';
import { createServiceRig } from './pitService.js?v=182';
import { baySign, buildPitSuite, createPitSuiteKit } from './pitSuite.js?v=180';
import { buildLasVegasMetropolis } from './vegasCity.js?v=249';
import { buildTokyoMetropolis } from './tokyoCity.js?v=257';
import * as THREE from 'three';

export const CAR_WIDTH = 1.50;

// Cached high-craft procedural 1024x512 Injection-Molded Hot Wheels Plastic (Color + Roughness + Bump, 0 extra draw calls!)
let _cachedTrackMicroTex = null;
function getTrackMicroSurfaceTextures() {
  if (_cachedTrackMicroTex) return _cachedTrackMicroTex;
  const W = 1024; // 10m along track (1 molded Hot Wheels snap-together segment!)
  const H = 512;  // 4m across track

  const colC = document.createElement('canvas');
  colC.width = W; colC.height = H;
  const cCtx = colC.getContext('2d');

  const roughC = document.createElement('canvas');
  roughC.width = W; roughC.height = H;
  const rCtx = roughC.getContext('2d');

  const bumpC = document.createElement('canvas');
  bumpC.width = W; bumpC.height = H;
  const bCtx = bumpC.getContext('2d');

  const cImg = cCtx.createImageData(W, H);
  const rImg = rCtx.createImageData(W, H);
  const bImg = bCtx.createImageData(W, H);
  const cData = cImg.data;
  const rData = rImg.data;
  const bData = bImg.data;

  // Deterministic fast hash for fine injection-mold micro-pebble & longitudinal extrusion grain
  let seed = 4207;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Authentic molded plastic longitudinal extrusion lines & subtle wheel-polished sheen bands along travel direction (X)
  const rowExtrude = new Float32Array(H);
  const rowRib = new Float32Array(H);
  for (let y = 0; y < H; y++) {
    const yn = y / H;
    rowExtrude[y] = (rand() - 0.5) * 14.0 + Math.sin(yn * Math.PI * 24) * 5.0 + Math.sin(yn * Math.PI * 6) * 8.0;
    // Signature Hot Wheels fine extruded longitudinal guide micro-ribs
    const ribWave = Math.sin(yn * Math.PI * 48);
    rowRib[y] = ribWave > 0.72 ? (ribWave - 0.72) * 45.0 : 0.0;
  }

  for (let y = 0; y < H; y++) {
    const ext = rowExtrude[y];
    const rib = rowRib[y];
    for (let x = 0; x < W; x++) {
      const idx = (y * W + x) * 4;
      const xn = x / W;
      const fine = (rand() - 0.5) * 20.0;

      // 1) Molded Hot Wheels snap-together segment joint seam at x = 0 (every 10m!)
      const distSeam = Math.min(x, W - x);
      let seamAO = 0.0;
      let seamBump = 0.0;
      let seamRough = 0.0;
      if (distSeam <= 2) {
        // Crisp recessed dark hairline mold joint
        seamAO = -52.0 * (1.0 - distSeam * 0.25);
        seamBump = -95.0;
        seamRough = 65.0;
      } else if (distSeam <= 6) {
        // Molded plastic beveled lip edge catching a bright specular highlight!
        const lip = 1.0 - (distSeam - 2) / 4.0;
        seamAO = 16.0 * lip;
        seamBump = 36.0 * lip;
        seamRough = -22.0 * lip;
      }

      // Subtle injection-molded pigment & flow-line modulation across each 10m plastic strip
      const moldFlow = Math.sin(xn * Math.PI * 4 + (y / H) * Math.PI * 2) * 3.5;

      // Base vibrant Hot Wheels injection-molded orange plastic (#f45218)
      const rCol = Math.max(0, Math.min(255, Math.round(244 + moldFlow + seamAO * 0.95 + rib * 0.12 + fine * 0.18)));
      const gCol = Math.max(0, Math.min(255, Math.round(82  + moldFlow * 0.5 + seamAO * 0.55 + rib * 0.08 + fine * 0.12)));
      const bCol = Math.max(0, Math.min(255, Math.round(24  + seamAO * 0.25 + fine * 0.08)));
      cData[idx] = rCol;
      cData[idx + 1] = gCol;
      cData[idx + 2] = bCol;
      cData[idx + 3] = 255;

      // Roughness map (72..155 -> multiplied by roughness:0.72 gives crisp 0.20..0.44 glossy-satin ABS plastic!)
      const rVal = Math.max(58, Math.min(185, Math.round(108 + fine * 0.9 + ext * 0.95 - rib * 0.5 + seamRough)));
      rData[idx] = rVal;
      rData[idx + 1] = rVal;
      rData[idx + 2] = rVal;
      rData[idx + 3] = 255;

      // Bump heightfield: fine mold micro-pebble + subtle extruded ribs + crisp segment snap seam
      const bVal = Math.max(12, Math.min(245, Math.round(128 + fine * 0.55 + ext * 0.35 + rib * 0.9 + seamBump)));
      bData[idx] = bVal;
      bData[idx + 1] = bVal;
      bData[idx + 2] = bVal;
      bData[idx + 3] = 255;
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  // Add subtle crosswise molded plastic stress/scuff micro-scratches on roughness for tactile realism
  rCtx.strokeStyle = 'rgba(165, 165, 165, 0.22)';
  rCtx.lineWidth = 1;
  for (let i = 0; i < 65; i++) {
    const sx = rand() * W;
    const sy = rand() * H;
    const len = 18 + rand() * 75;
    rCtx.beginPath();
    rCtx.moveTo(sx, sy);
    rCtx.lineTo(sx + len, sy + (rand() - 0.5) * 4);
    rCtx.stroke();
  }

  const colorTex = new THREE.CanvasTexture(colC);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.wrapS = THREE.RepeatWrapping;
  colorTex.wrapT = THREE.RepeatWrapping;
  colorTex.anisotropy = 8;
  colorTex._sharedCached = true;

  const roughTex = new THREE.CanvasTexture(roughC);
  roughTex.wrapS = THREE.RepeatWrapping;
  roughTex.wrapT = THREE.RepeatWrapping;
  roughTex.anisotropy = 8;
  roughTex._sharedCached = true;

  const bumpTex = new THREE.CanvasTexture(bumpC);
  bumpTex.wrapS = THREE.RepeatWrapping;
  bumpTex.wrapT = THREE.RepeatWrapping;
  bumpTex.anisotropy = 8;
  bumpTex._sharedCached = true;

  _cachedTrackMicroTex = { colorTex, roughTex, bumpTex };
  return _cachedTrackMicroTex;
}

// Cached photorealistic procedural PBR textures for the Pit Complex, P-Room Garages, Tires & Night Light Pools
let _cachedPitTex = null;
function getPitComplexTextures() {
  if (_cachedPitTex) return _cachedPitTex;

  let seed = 9187;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // 1) Brushed Anodized Titanium / Aluminum (eliminates flat milky-white metal look!)
  const aluC = document.createElement('canvas');
  aluC.width = 256; aluC.height = 256;
  const aCtx = aluC.getContext('2d');
  const aImg = aCtx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    const rowTone = 178 + (rand() - 0.5) * 26 + Math.sin(y * 0.35) * 6;
    for (let x = 0; x < 256; x++) {
      const i = (y * 256 + x) * 4;
      const v = Math.max(120, Math.min(235, Math.round(rowTone + (rand() - 0.5) * 14)));
      aImg.data[i] = v;
      aImg.data[i + 1] = Math.min(240, v + 3);
      aImg.data[i + 2] = Math.min(245, v + 8);
      aImg.data[i + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  const aluTex = new THREE.CanvasTexture(aluC);
  aluTex.colorSpace = THREE.SRGBColorSpace;
  aluTex.wrapS = THREE.RepeatWrapping;
  aluTex.wrapT = THREE.RepeatWrapping;
  aluTex.anisotropy = 4;
  aluTex._sharedCached = true;

  // 2) Architectural Woven Carbon / Dark Slate Pit Wall Texture (eliminates flat black CAD blocks!)
  const carbC = document.createElement('canvas');
  carbC.width = 256; carbC.height = 256;
  const cbCtx = carbC.getContext('2d');
  const cbImg = cbCtx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const i = (y * 256 + x) * 4;
      const twill = ((x >> 2) + (y >> 2)) & 1;
      const fine = (rand() - 0.5) * 10;
      const seam = (x % 64 === 0 || y % 64 === 0) ? -12 : 0;
      const v = Math.max(18, Math.min(82, Math.round((twill ? 44 : 32) + fine + seam)));
      cbImg.data[i] = v;
      cbImg.data[i + 1] = v + 2;
      cbImg.data[i + 2] = v + 6;
      cbImg.data[i + 3] = 255;
    }
  }
  cbCtx.putImageData(cbImg, 0, 0);
  const carbonTex = new THREE.CanvasTexture(carbC);
  carbonTex.colorSpace = THREE.SRGBColorSpace;
  carbonTex.wrapS = THREE.RepeatWrapping;
  carbonTex.wrapT = THREE.RepeatWrapping;
  carbonTex.repeat.set(3, 3);
  carbonTex.anisotropy = 4;
  carbonTex._sharedCached = true;

  // 3) Realistic Matte Rubber Spare Tire Tread & Sidewall Texture
  const tireC = document.createElement('canvas');
  tireC.width = 256; tireC.height = 256;
  const tCtx = tireC.getContext('2d');
  const tImg = tCtx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    const band = Math.abs(y - 128) < 14 ? 8 : 0;
    const groove = (y === 88 || y === 168 || y === 112 || y === 144) ? -14 : 0;
    for (let x = 0; x < 256; x++) {
      const i = (y * 256 + x) * 4;
      const micro = (rand() - 0.5) * 18;
      const rib = ((x % 16) < 2 && Math.abs(y - 128) > 42) ? 10 : 0;
      const v = Math.max(16, Math.min(72, Math.round(36 + band + groove + rib + micro)));
      tImg.data[i] = v;
      tImg.data[i + 1] = v;
      tImg.data[i + 2] = v + 2;
      tImg.data[i + 3] = 255;
    }
  }
  tCtx.putImageData(tImg, 0, 0);
  // Subtle motorsport sidewall compound stripe
  tCtx.strokeStyle = 'rgba(225, 228, 235, 0.42)';
  tCtx.lineWidth = 3;
  tCtx.beginPath(); tCtx.moveTo(0, 44); tCtx.lineTo(256, 44); tCtx.stroke();
  tCtx.beginPath(); tCtx.moveTo(0, 212); tCtx.lineTo(256, 212); tCtx.stroke();
  const tireTex = new THREE.CanvasTexture(tireC);
  tireTex.colorSpace = THREE.SRGBColorSpace;
  tireTex.wrapS = THREE.RepeatWrapping;
  tireTex.wrapT = THREE.RepeatWrapping;
  tireTex._sharedCached = true;

  // 4) Soft localized warm-white miniature light pool decal (for Night Mode streetlights & pit work bays!)
  const poolC = document.createElement('canvas');
  poolC.width = 256; poolC.height = 256;
  const pCtx = poolC.getContext('2d');
  pCtx.clearRect(0, 0, 256, 256);
  const pGrad = pCtx.createRadialGradient(128, 128, 8, 128, 128, 124);
  pGrad.addColorStop(0.00, 'rgba(255, 245, 222, 0.84)');
  pGrad.addColorStop(0.30, 'rgba(255, 236, 200, 0.54)');
  pGrad.addColorStop(0.64, 'rgba(255, 224, 178, 0.18)');
  pGrad.addColorStop(1.00, 'rgba(255, 214, 160, 0.00)');
  pCtx.fillStyle = pGrad;
  pCtx.fillRect(0, 0, 256, 256);
  const lightPoolTex = new THREE.CanvasTexture(poolC);
  lightPoolTex.colorSpace = THREE.SRGBColorSpace;
  lightPoolTex._sharedCached = true;

  // 5) Scheme B: Embedded Brushed Titanium Magnetic Rail + Ultra-Slim Fiber-Optic Strips (512x256)
  const bC = document.createElement('canvas');
  bC.width = 512; bC.height = 256;
  const bCtx = bC.getContext('2d');
  bCtx.clearRect(0, 0, 512, 256);
  // Subtle recessed dark-titanium magnetic channel in center (y = 74..182)
  const railGrad = bCtx.createLinearGradient(0, 70, 0, 186);
  railGrad.addColorStop(0.00, 'rgba(18, 22, 30, 0.00)');
  railGrad.addColorStop(0.08, 'rgba(22, 26, 34, 0.88)');
  railGrad.addColorStop(0.20, 'rgba(56, 62, 74, 0.94)');
  railGrad.addColorStop(0.50, 'rgba(78, 86, 100, 0.96)');
  railGrad.addColorStop(0.80, 'rgba(56, 62, 74, 0.94)');
  railGrad.addColorStop(0.92, 'rgba(22, 26, 34, 0.88)');
  railGrad.addColorStop(1.00, 'rgba(18, 22, 30, 0.00)');
  bCtx.fillStyle = railGrad;
  bCtx.fillRect(0, 72, 512, 112);
  // Fine brushed titanium longitudinal lines & precision magnetic induction coils
  for (let y = 80; y < 176; y += 3) {
    bCtx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.12)';
    bCtx.fillRect(0, y, 512, 1);
  }
  for (let x = 0; x < 512; x += 64) {
    bCtx.fillStyle = 'rgba(16, 20, 28, 0.45)';
    bCtx.fillRect(x, 82, 3, 92);
    bCtx.fillStyle = 'rgba(215, 224, 238, 0.22)';
    bCtx.fillRect(x + 3, 82, 2, 92);
  }
  // Ultra-slim crisp brushed-silver chamfer rails framing the titanium slot
  bCtx.fillStyle = 'rgba(226, 232, 240, 0.72)';
  bCtx.fillRect(0, 76, 512, 3);
  bCtx.fillRect(0, 177, 512, 3);

  const boostRailTex = new THREE.CanvasTexture(bC);
  boostRailTex.colorSpace = THREE.SRGBColorSpace;
  boostRailTex.wrapS = THREE.RepeatWrapping;
  boostRailTex.wrapT = THREE.ClampToEdgeWrapping;
  boostRailTex.anisotropy = 8;
  boostRailTex._sharedCached = true;

  // Separate animated ultra-slim ice-white fiber-optic pulse texture (flows smoothly along the two slim edges!)
  const fC = document.createElement('canvas');
  fC.width = 512; fC.height = 256;
  const fCtx = fC.getContext('2d');
  fCtx.clearRect(0, 0, 512, 256);
  // Continuous hairline base fiber glow along both sides of the titanium rail (y=62 & y=194)
  for (const fy of [62, 194]) {
    fCtx.fillStyle = 'rgba(224, 242, 254, 0.38)';
    fCtx.fillRect(0, fy - 2, 512, 4);
    // Sleek traveling light pulses along the ultra-slim fiber-optic strip
    for (const px of [40, 296]) {
      const pG = fCtx.createLinearGradient(px, 0, px + 145, 0);
      pG.addColorStop(0.00, 'rgba(224, 242, 254, 0.0)');
      pG.addColorStop(0.55, 'rgba(224, 242, 254, 0.85)');
      pG.addColorStop(0.88, 'rgba(255, 255, 255, 1.0)');
      pG.addColorStop(1.00, 'rgba(255, 255, 255, 0.0)');
      fCtx.fillStyle = pG;
      fCtx.fillRect(px, fy - 3, 145, 6);
    }
  }
  const boostFiberTex = new THREE.CanvasTexture(fC);
  boostFiberTex.colorSpace = THREE.SRGBColorSpace;
  boostFiberTex.wrapS = THREE.RepeatWrapping;
  boostFiberTex.wrapT = THREE.ClampToEdgeWrapping;
  boostFiberTex.anisotropy = 8;
  boostFiberTex._sharedCached = true;

  _cachedPitTex = { aluTex, carbonTex, tireTex, lightPoolTex, boostRailTex, boostFiberTex };
  return _cachedPitTex;
}

// Stenciled painted-asphalt Pit Box decal (blends directly into tarmac — zero floating plastic rectangle!)
function createPitBoxDecalTex(carCode) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 256);

  // Subtle worn paint alpha
  ctx.globalAlpha = 0.86;

  // Fine corner marks sit inside the service slots when the rig is parked.
  ctx.strokeStyle = 'rgba(232,234,232,0.48)';
  ctx.lineWidth = 2;
  for (const x of [22,490]) {
    for (const y of [51,205]) {
      ctx.beginPath();
      ctx.moveTo(x+(x<256?32:-32),y);
      ctx.lineTo(x,y);
      ctx.lineTo(x,y+(y<128?20:-20));
      ctx.stroke();
    }
  }

  // Stenciled motorsport car code painted cleanly on the tarmac
  ctx.fillStyle = 'rgba(238, 242, 248, 0.55)';
  ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(carCode || 'BOX', 100, 128, 150);

  // Micro tarmac speckle wear so paint looks genuinely sprayed on rough asphalt!
  ctx.globalCompositeOperation = 'destination-out';
  let s = 31337;
  for (let i = 0; i < 650; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const x = (s & 511);
    const y = ((s >>> 10) & 255);
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export const TRACK_META = {
  energy: {
    name: '双层超车试验',
    desc: '琥珀低线先俯冲再过弯，冰蓝高线留到后段俯冲。在发车前换线，或加一辆车同时对比。',
  },
  hotwheels: {
    name: '立体U弯盘山',
    desc: '经典风火轮紧凑立体布局：高速俯冲 + 两个 180° 大倾角 U 形回转弯，占地集中但弯道极长极爽！',
  },
  coaster: {
    name: '过山车360°环',
    desc: '无断崖极限风火轮立体过山车：43° 极速俯冲 → 360° 垂直大回环 → 270° 螺旋下潜 → 三连 180° U 形弯！',
  },
  spiral: {
    name: '螺旋双层断桥',
    desc: '270° 左倾大螺旋俯冲起跳飞跃断谷，落地后紧接 180° 右倾 U 形弯冲刺！',
  },
  serpent: {
    name: '折叠搓衣板',
    desc: '立体折叠 U 形弯 + 连续波浪搓衣板，考验低趴悬架与 3D 重心稳定！',
  },
  mega2k: {
    name: '2km终极过山车',
    desc: '8 大不重复风火轮立体过山车（2000m 无断桥，全段 C¹ 缓坡防起飞 + 平滑压弯，2.5 倍宽零重叠）：4 座 360° 回环 + 270° 全景弯 + 非对称 S 弯 + 8 字立体交叉环 + 双 540° 螺旋塔！',
  },
  f1circuit: {
    name: 'F1五圈正赛环道',
    desc: '600m 首尾相连 F1 立体大奖赛环道（5 圈正赛制！）：起点加速带 → 360° 大回环 → 宽窄渐变发夹弯与 S 弯 → 11m 上坡断崖飞跃 → 爬坡加速回环，跑满 5 圈自动减速停稳！',
  },
  wallgp: {name:'穹壁大奖赛',desc:'600m 闭环。短带弹射入弯，经渐变倾角的高速碗壁切回主直道。'},
  f1gravity: {
    name: 'F1重力五圈环道',
    desc: '600m 重力主导 5 圈闭环（无断崖！60m 垂直落差）：全段平缓坡顶重力俯冲 → 360° 大回环 → 宽窄渐变重力发夹与 S 弯 → 上坡加速带平顺爬升回山顶，跑满 5 圈自动刹停！',
  },
  vegas: {
    name: '拉斯维加斯 · 星幕大道',
    desc: '600m × 5 圈。穿过酒店天廊，沿球幕剧场俯冲，经音乐喷泉旁的低位连弯，穿过灯廊重返主直道。',
  },
  tokyo: {
    name: '东京 · 赤塔回旋',
    desc: '1416m × 5 圈。空中大回环、东京塔螺旋下坡、彩虹桥、新干线交汇与东京站隧道。',
  },
  silverstone: {
    name: '银石大奖赛赛道 (Silverstone GP)',
    desc: '800m 经典 F1 英国银石赛道立体复刻（62m 高低落差）：汉密尔顿直道 → Abbey/Farm/Village/The Loop → 惠灵顿直道 → Brooklands/Luffield → Copse → 传奇 Maggotts-Becketts-Chapel 连续高速 S 弯 → 机库直道单段爬坡加速 → Stowe/Vale/Club，70% 赛段纯重力奔跑！',
  },
};

export function buildTrackSpline(id, pitCars = null, energyLane = null, energyHalfWidth = 0, exitSpline = null) {
  const isLoop = id === 'wallgp' || id === 'f1circuit' || id === 'f1gravity' || id === 'vegas' || id === 'tokyo' || id === 'silverstone';
  const totalLaps = isLoop ? 5 : 1;
  const finishS = id === 'energy' ? ENERGY_FINISH : id === 'tokyo' ? 1416 : id === 'silverstone' ? 800 : isLoop ? 600 : id === 'mega2k' ? 2000 : id === 'coaster' ? 424 : 274;
  const parkLen = isLoop ? 0 : 34; // 非环道终点线后 34m 平直缓冲停车区
  const length = finishS + parkLen;
  const ds = 0.25; // 高精度 25cm 连续样条，彻底消除多边形折角与悬架法线跳变
  const n = Math.floor(length / ds);
  const city = id === 'tokyo' || id === 'vegas';
  const pts = city ? cityPoints(id, n, ds) : id === 'energy' ? energyPoints(n, ds, energyLane, energyHalfWidth) : [];

  let x = 0, y = id === 'f1gravity' ? 68 : id === 'silverstone' ? 62 : id === 'f1circuit' ? 20 : id === 'mega2k' ? 315 : id === 'coaster' ? 96 : 74, z = 0;
  let yaw = 0;

  const smoothC = (e0, e1, v) => {
    const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
    return 0.5 * (1 - Math.cos(Math.PI * t));
  };

  // F1 环道动态宽度变化函数（0.82× 狭窄技术 S 弯 ~ 1.42× 宽阔超车发夹区）
  const getF1WidthMult = (s) => {
    let w = 1.18;
    // 360° 大回环段保持标准 1.00×
    w -= 0.18 * (smoothC(66, 82, s) - smoothC(142, 154, s));
    // Turn 1 180° 大发夹超车区拓宽至 1.42×
    w += 0.24 * (smoothC(150, 174, s) - smoothC(216, 232, s));
    // 技术 S 弯收窄至 0.82× 考验贴身走线
    w -= 0.36 * (smoothC(228, 246, s) - smoothC(296, 314, s));
    // 后直道拓宽至 1.35×
    w += 0.17 * (smoothC(314, 330, s) - smoothC(384, 404, s));
    return w;
  };

  for (let i = 0; !city && id !== 'energy' && i <= n; i++) {
    const s = i * ds;
    let curvature = 0;
    let slope = 0;
    let pitch = null; // 仅在 360° 垂直大回环启用完整 0~2π 俯仰角（无万向锁！）
    let loopLatStep = 0;
    let bank = 0;
    let isGap = false;
    let widthMult = 1.0;

    if (id === 'wallgp') {
      // Two matching plan-view hairpins close the oval. Ease curvature to zero
      // at both ends, and keep the pit straight flat.
      const phase=s%300;
      const arc=THREE.MathUtils.clamp((phase-55)/160,0,1);
      curvature=Math.PI/160*(1-Math.cos(2*Math.PI*arc));
      const onWall=s<300;
      // Let the turn carry cars outward before lifting the outside edge.
      const tilt=onWall
        ? smoothC(51,118,phase)*(1-smoothC(150,222,phase))
        : smoothC(45,115,phase)*(1-smoothC(148,225,phase));
      bank=-(onWall?82:32)*Math.PI/180*tilt;
      widthMult=1.28+(onWall?2.8:.25)*tilt;
      slope=-.16*(smoothC(12,30,s)-smoothC(75,95,s))
        +.16*(smoothC(240,258,s)-smoothC(303,323,s));
    } else if (id === 'silverstone') {
      // 800m 经典 F1 英国银石赛道复刻（顺时针 360° 精准闭环，62m 高低落差，70% 赛段纯重力奔跑！）
      const deg = Math.PI / 180.0;
      // 宽阔超车直道 (1.30x) 与技术 S 弯 (1.02x) 动态宽度变化
      widthMult = 1.24;
      widthMult -= 0.16 * (smoothC(108, 124, s) - smoothC(176, 192, s)); // Village / The Loop 略收紧
      widthMult += 0.14 * (smoothC(186, 206, s) - smoothC(252, 268, s)); // 惠灵顿直道拓宽超车
      widthMult -= 0.18 * (smoothC(462, 478, s) - smoothC(564, 580, s)); // Maggotts-Becketts-Chapel 高速 S 弯
      widthMult += 0.14 * (smoothC(582, 602, s) - smoothC(644, 660, s)); // 机库直道拓宽超车

      if (s < 540) {
        slope = -0.105 * (1.0 - 0.30 * smoothC(440, 540, s)); // 连续重力下坡（从汉密尔顿直道一路顺畅滑行至 Chapel！）
      } else if (s < 584) {
        const u = smoothC(540, 584, s);
        slope = -0.0735 * (1 - u) + 0.31 * u; // 44m 平缓谷底过渡入机库直道爬坡
      } else if (s < 744) {
        slope = 0.31; // 机库直道至 Club 单段稳健爬坡回山顶
      } else {
        slope = 0.31 * (1.0 - smoothC(744, 796, s)); // 52m 平缓拉平回汉密尔顿直道起点
      }

      const silvTurns = [
        { a: 24,  b: 50,  ang:   52 * deg }, // Abbey (高速右弯)
        { a: 54,  b: 76,  ang:  -30 * deg }, // Farm (左弯)
        { a: 80,  b: 110, ang:   92 * deg }, // Village (右弯)
        { a: 114, b: 152, ang: -136 * deg }, // The Loop (经典左发夹弯)
        { a: 156, b: 180, ang:  -40 * deg }, // Aintree (左弯入惠灵顿直道)
        { a: 256, b: 288, ang:  -65 * deg }, // Brooklands (左弯)
        { a: 292, b: 348, ang:  165 * deg }, // Luffield (长 165° 右回转)
        { a: 352, b: 380, ang:   48 * deg }, // Woodcote (高速右弯)
        { a: 428, b: 460, ang:   88 * deg }, // Copse (传奇高速右弯)
        { a: 468, b: 492, ang:  -42 * deg }, // Maggotts (高速左)
        { a: 492, b: 518, ang:   68 * deg }, // Becketts 1 (高速右)
        { a: 518, b: 544, ang:  -54 * deg }, // Becketts 2 (高速左)
        { a: 544, b: 568, ang:   34 * deg }, // Chapel (高速右入机库直道)
        { a: 640, b: 672, ang:   82 * deg }, // Stowe (高速右弯)
        { a: 676, b: 694, ang:  -32 * deg }, // Vale (左切弯)
        { a: 694, b: 722, ang:  130 * deg }, // Club (右弯回汉密尔顿直道 & 维修区)
      ];
      for (const t of silvTurns) {
        if (s >= t.a && s <= t.b) {
          const len = t.b - t.a;
          const u = (s - t.a) / len;
          curvature = (t.ang / len) * (Math.PI * 0.5) * Math.sin(Math.PI * u);
          break;
        }
      }
      bank = 0.62 * Math.tanh(-curvature * 7.8);
    } else if (id === 'f1gravity') {
      // 600m 重力主导 5 圈闭环（无断崖！60m 落差，70% 赛段纯重力下坡 + 46m C¹ 平缓谷底/山顶过渡 + 上坡加速带）
      widthMult = getF1WidthMult(s);
      if (s >= 84 && s <= 144) {
        const u = (s - 84) / 60;
        pitch = u * Math.PI * 2.0 - 0.35 * Math.sin(u * Math.PI * 2.0);
        loopLatStep = (6.6 / 60) * (1 - Math.cos(u * Math.PI * 2.0)) * ds;
        bank = 0;
      } else {
        if (s < 84) {
          // 48m 长缓和坡顶入俯冲（坡度绝不骤增，140+ km/h 牢牢贴地！）-> 平滑拉平入环
          const up = smoothC(0, 48, s);
          const dn = 1 - smoothC(62, 84, s);
          slope = (-0.54 * up) * dn;
        } else if (s < 174) {
          slope = -0.15 * smoothC(144, 174, s);
        } else if (s < 368) {
          slope = -0.15; // 持续重力下坡段（过 180° 大发夹与 S 弯）
        } else if (s < 414) {
          // 46m 平缓谷底过渡（-0.15 下坡 -> +0.34 上坡）
          const u = smoothC(368, 414, s);
          slope = -0.15 * (1 - u) + 0.34 * u;
        } else if (s < 554) {
          slope = 0.34; // 稳健上坡回程段（配加速带）
        } else {
          // 44m 平缓山顶拉平回起点
          slope = 0.34 * (1 - smoothC(554, 598, s));
        }

        const fgTurns = [
          { a: 152, b: 224, ang:  1.00 * Math.PI }, // 180° 右大发夹弯
          { a: 230, b: 266, ang: -0.35 * Math.PI }, // -63° 左技术 S 弯
          { a: 270, b: 306, ang:  0.35 * Math.PI }, // +63° 右技术 S 弯
          { a: 398, b: 456, ang:  0.55 * Math.PI }, // +99° 右谷底急弯
          { a: 468, b: 526, ang:  0.45 * Math.PI }, // +81° 右爬坡回直道弯
        ];
        for (const t of fgTurns) {
          if (s >= t.a && s <= t.b) {
            const len = t.b - t.a;
            const u = (s - t.a) / len;
            curvature = (t.ang / len) * (Math.PI * 0.5) * Math.sin(Math.PI * u);
            break;
          }
        }
        bank = 0.68 * Math.tanh(-curvature * 8.2);
      }
    } else if (id === 'f1circuit') {
      widthMult = getF1WidthMult(s);
      if (s >= 82 && s <= 142) {
        const u = (s - 82) / 60;
        pitch = u * Math.PI * 2.0 - 0.35 * Math.sin(u * Math.PI * 2.0);
        loopLatStep = (5.6 / 60) * (1 - Math.cos(u * Math.PI * 2.0)) * ds;
        bank = 0;
      } else {
        if (s < 142) slope = 0.0;
        else if (s < 224) slope = -0.05 * Math.sin((Math.PI * (s - 142)) / 82);
        else if (s < 312) slope = -0.03;
        else if (s < 332) slope = -0.03 + 0.27 * smoothC(312, 332, s); // +14° 上坡起跳台
        else if (s <= 343) { isGap = true; slope = -0.14; }             // 11m 断崖飞跃
        else if (s < 382) slope = -0.14 * (1 - smoothC(343, 376, s));
        else if (s < 456) slope = 0.0;
        else if (s < 556) slope = 0.06 * Math.sin((Math.PI * (s - 456)) / 100);
        else slope = 0.0;

        // 5 组弯道总偏航角严格 = 2π（360° 闭环！）
        const f1Turns = [
          { a: 152, b: 224, ang:  1.00 * Math.PI }, // 180° 右大发夹弯
          { a: 230, b: 266, ang: -0.35 * Math.PI }, // -63° 左技术 S 弯
          { a: 270, b: 306, ang:  0.35 * Math.PI }, // +63° 右技术 S 弯
          { a: 398, b: 456, ang:  0.55 * Math.PI }, // +99° 右急发夹弯
          { a: 468, b: 526, ang:  0.45 * Math.PI }, // +81° 右最终高速弯入直道
        ];
        for (const t of f1Turns) {
          if (s >= t.a && s <= t.b) {
            const len = t.b - t.a;
            const u = (s - t.a) / len;
            curvature = (t.ang / len) * (Math.PI * 0.5) * Math.sin(Math.PI * u);
            break;
          }
        }
        bank = isGap ? 0 : 0.68 * Math.tanh(-curvature * 8.2);
      }
    } else if (s >= finishS) {
      // 终点线后平直缓冲停车区：水平直道、零倾角，稳稳接住所有完赛车辆
      slope = 0;
      curvature = 0;
      bank = 0;
    } else if (id === 'mega2k') {
      // 8 大不重复立体过山车（100% 连续无断桥，217m×120m×308m 紧凑交织，2.5 倍宽零重叠最小净空 8.74m）：
      // 1) 所有下坡坡顶均采用 46m 余弦缓和曲线（全段最高坡顶离心 G ≤ 0.80G < 1.0G，高速绝不飞起！）
      // 2) 所有弯道最小半径 ≥ 13.0m + C∞ tanh 平滑倾角（|d(bank)/ds| ≤ 0.022 rad/m，彻底杜绝 U 弯倾度突变颠飞！）
      // 3) 8 大不重复赛段：大俯冲回环 -> 270° 全景弯 -> 非对称 S 蛇形弯 -> 540° 螺旋塔 -> 压弯俯冲回环 -> 立体 8 字交叉环 -> 540° 旋风螺旋 -> 终极回环冲线！
      const loopRanges = [
        { start: 72,   len: 60, shift: 5.8 },  // 360° 大回环 #1
        { start: 780,  len: 60, shift: 5.8 },  // 360° 大回环 #2
        { start: 1360, len: 60, shift: 5.8 },  // 360° 大回环 #3
        { start: 1870, len: 60, shift: 5.8 },  // 360° 终极回环 #4
      ];
      let inLoop = false;
      for (const lp of loopRanges) {
        if (s >= lp.start && s <= lp.start + lp.len) {
          const u = (s - lp.start) / lp.len;
          pitch = u * Math.PI * 2.0 - 0.35 * Math.sin(u * Math.PI * 2.0);
          loopLatStep = (lp.shift / lp.len) * (1 - Math.cos(u * Math.PI * 2.0)) * ds;
          bank = 0;
          inLoop = true;
          break;
        }
      }

      if (!inLoop) {
        const smooth = (e0, e1, v) => {
          const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
          return 0.5 * (1 - Math.cos(Math.PI * t));
        };

        // C¹ 连续缓坡与 46m 长缓和下坡坡顶：高速通过每个俯冲入口都牢牢贴地！
        slope = -0.095;
        if (s < 72) {
          slope = -0.68 * (1 - smooth(50, 72, s));
        } else if (s < 156) {
          slope = -0.095 * smooth(132, 156, s);
        } else if (s >= 482 && s <= 656) {
          slope = -0.095 - 0.020 * Math.sin((Math.PI * (s - 482)) / 174);
        } else if (s >= 672 && s < 780) {
          const up = smooth(672, 718, s);
          const dn = 1 - smooth(758, 780, s);
          slope = (-0.095 * (1 - up) - 0.58 * up) * dn;
        } else if (s >= 840 && s < 866) {
          slope = -0.095 * smooth(840, 866, s);
        } else if (s >= 1252 && s < 1360) {
          const up = smooth(1252, 1298, s);
          const dn = 1 - smooth(1338, 1360, s);
          slope = (-0.095 * (1 - up) - 0.58 * up) * dn;
        } else if (s >= 1420 && s < 1446) {
          slope = -0.095 * smooth(1420, 1446, s);
        } else if (s >= 1446 && s <= 1620) {
          slope = -0.095 - 0.020 * Math.sin((Math.PI * (s - 1446)) / 174);
        } else if (s >= 1762 && s < 1870) {
          const up = smooth(1762, 1808, s);
          const dn = 1 - smooth(1848, 1870, s);
          slope = (-0.095 * (1 - up) - 0.58 * up) * dn;
        } else if (s >= 1930 && s < 1956) {
          slope = -0.09 * smooth(1930, 1956, s);
        } else if (s >= 1956) {
          slope = -0.09;
        }

        // 8 大不重复赛段弯道组合（大弯、非对称 S 弯、双 540° 螺旋、立体 8 字交叉环、压弯俯冲）
        const turns = [
          { a: 142,  b: 262,  ang:  1.50 * Math.PI },  // S2: 270° 全景大外环弯
          { a: 270,  b: 330,  ang: -0.75 * Math.PI },  // S3: 非对称蛇形 S 弯 A (-135°)
          { a: 336,  b: 412,  ang:  1.00 * Math.PI },  // S3: 非对称蛇形 S 弯 B (+180°)
          { a: 418,  b: 474,  ang: -0.75 * Math.PI },  // S3: 非对称蛇形 S 弯 C (-135°)
          { a: 482,  b: 656,  ang: -3.00 * Math.PI },  // S4: 540°（1.5 圈）左旋螺旋下潜塔
          { a: 664,  b: 732,  ang:  1.00 * Math.PI },  // S5: 180° 压弯俯冲对准回环 #2
          { a: 850,  b: 976,  ang: -1.25 * Math.PI },  // S6: 立体 8 字交叉环 A (-225°)
          { a: 984,  b: 1110, ang:  1.25 * Math.PI },  // S6: 立体 8 字交叉环 B (+225°)
          { a: 1118, b: 1182, ang:  1.00 * Math.PI },  // S6: 180° 高速大半径回转弯
          { a: 1240, b: 1310, ang: -1.00 * Math.PI },  // S7: 180° 压弯俯冲对准回环 #3
          { a: 1446, b: 1620, ang:  3.00 * Math.PI },  // S8: 540°（1.5 圈）右旋旋风螺旋塔
          { a: 1628, b: 1688, ang:  0.75 * Math.PI },  // S8: 135° 流畅高速切弯
          { a: 1750, b: 1820, ang:  1.00 * Math.PI },  // S8: 180° 压弯俯冲对准终极回环 #4
          { a: 1940, b: 2000, ang:  0.75 * Math.PI },  // S8: 135° 回旋冲线弯
        ];
        for (const t of turns) {
          if (s >= t.a && s <= t.b) {
            const len = t.b - t.a;
            const u = (s - t.a) / len;
            if (Math.abs(t.ang) >= 1.9 * Math.PI) {
              const ramp = 0.22;
              const env = u < ramp
                ? 0.5 * (1 - Math.cos((Math.PI * u) / ramp))
                : u > 1.0 - ramp
                  ? 0.5 * (1 - Math.cos((Math.PI * (1.0 - u)) / ramp))
                  : 1.0;
              curvature = (t.ang / (len * (1.0 - ramp))) * env;
            } else {
              curvature = (t.ang / len) * (Math.PI * 0.5) * Math.sin(Math.PI * u);
            }
            break;
          }
        }
        // C∞ 平滑双曲正切压弯倾角（最大约 40°，无任何硬截断拐点与倾度突变！）
        bank = 0.70 * Math.tanh(-curvature * 8.5);
      }
    } else if (id === 'coaster') {
      // 无断崖极限过山车：72m 大俯冲 -> 真实水滴形克洛索缓和 360° 垂直大回环(入环半径17.1m防铲底、顶环8.2m 2.6G稳吸) -> 180°右U弯 -> 270°左螺旋 -> 双U弯！
      const loopStart = 72;
      const loopLen = 70; // 真实过山车水滴形缓和回环（高 ~19.2m，侧移 8.5m 绝不相交）
      const loopEnd = loopStart + loopLen;

      if (s < loopStart) {
        // 末端 14m 平滑拉平入环
        if (s < 58) slope = -0.68;
        else {
          const u = (s - 58) / 14;
          slope = -0.68 * Math.cos(u * Math.PI * 0.5);
        }
      } else if (s <= loopEnd) {
        // 真实过山车水滴形克洛索环 (Clothoid Teardrop Loop)：
        // pitch(u) = 2πu - 0.35*sin(2πu) -> 入环/出环半径 17.1m 平缓不铲车头，环顶收紧至 8.2m 保持 2.6G 倒立稳贴！
        const u = (s - loopStart) / loopLen;
        pitch = u * Math.PI * 2.0 - 0.35 * Math.sin(u * Math.PI * 2.0);
        // 5.2m 柔和侧移防自交（并直接计入真实 3D 切线 T 与正交护栏法线 R，杜绝斜向剪切穿进边缘墙！）
        loopLatStep = (5.2 / loopLen) * (1 - Math.cos(u * Math.PI * 2.0)) * ds;
        bank = 0;
      } else {
        // 出环后连续下坡 + 多重 U 弯 + 270° 螺旋下潜
        if (s < 156) slope = -0.22 * ((s - loopEnd) / 14);
        else if (s < 216) slope = -0.22;
        else if (s < 296) slope = -0.24; // 270° 螺旋下潜
        else if (s < 358) slope = -0.20;
        else if (s < 416) slope = -0.18;
        else slope = -0.12;

        if (s >= 152 && s <= 216) {
          const u = (s - 152) / 64;
          curvature = (Math.PI / 64) * (Math.PI * 0.5) * Math.sin(Math.PI * u); // 180° 右 U 弯
        } else if (s >= 220 && s <= 296) {
          const u = (s - 220) / 76;
          curvature = -(1.5 * Math.PI / 76) * (Math.PI * 0.5) * Math.sin(Math.PI * u); // 270° 左螺旋弯！
        } else if (s >= 300 && s <= 358) {
          const u = (s - 300) / 58;
          curvature = (Math.PI / 58) * (Math.PI * 0.5) * Math.sin(Math.PI * u); // 180° 右 U 弯
        } else if (s >= 362 && s <= 418) {
          const u = (s - 362) / 56;
          curvature = -(Math.PI / 56) * (Math.PI * 0.5) * Math.sin(Math.PI * u); // 180° 左 U 弯
        }
        bank = -curvature * 7.2;
      }
    } else if (id === 'hotwheels') {
      // Compact 3D tabletop switchback: Steep Hot Wheels Drop -> 180° Right U-Turn -> Mid Drop -> 180° Left U-Turn -> Final Sprint!
      if (s < 46) slope = -0.68 * (1 - 0.35 * (s / 46)); // 43° 经典风火轮大俯冲发车台，松手瞬间爆发提速！
      else if (s < 118) slope = -0.22; // Descending through 180° Right U-turn (drops ~16m cleanly underneath!)
      else if (s < 162) slope = -0.20;
      else if (s < 234) slope = -0.18; // Descending through 180° Left U-turn (drops another ~13m!)
      else slope = -0.10;

      // Exact 180° U-turn integral: integral_0^L (pi/L * (pi/2) * sin(pi*u)) du = pi!
      if (s >= 46 && s <= 118) {
        const u = (s - 46) / 72;
        curvature = (Math.PI / 72) * (Math.PI * 0.5) * Math.sin(Math.PI * u); // 180° Right U-Turn!
      } else if (s >= 162 && s <= 234) {
        const u = (s - 162) / 72;
        curvature = -(Math.PI / 72) * (Math.PI * 0.5) * Math.sin(Math.PI * u); // 180° Left U-Turn!
      }
      // 负号 = 真实风火轮外高内低向心倾斜（外侧挡板抬高、内侧压低，把离心力压进路面而不是甩飞！）
      bank = -curvature * 7.2;
    } else if (id === 'spiral') {
      // Compact 270° Spiral Left Descent -> Launch Ramp -> Gap Jump -> 180° Right U-Turn -> Finish!
      if (s < 24) slope = -0.62; // 陡坡急冲发车，瞬间进入高速螺旋！
      else if (s < 88) slope = -0.38;
      else if (s < 108) slope = 0.25 * Math.sin((Math.PI * (s - 88)) / 20);
      else if (s >= 108 && s <= 128) {
        isGap = true;
        slope = -0.34; // 落地坡低于起跳台，高速可顺滑飞跃，低速则会撞上实体断崖端面坠落
      } else if (s < 162) slope = -0.32;
      else slope = -0.14;

      if (s >= 12 && s <= 86) {
        const u = (s - 12) / 74;
        curvature = -(1.35 * Math.PI / 74) * (Math.PI * 0.5) * Math.sin(Math.PI * u); // Tight 243° Left Spiral!
      } else if (s >= 158 && s <= 230) {
        const u = (s - 158) / 72;
        curvature = (Math.PI / 72) * (Math.PI * 0.5) * Math.sin(Math.PI * u); // 180° Right U-Turn!
      }
      bank = isGap ? 0 : -curvature * 7.0;
    } else {
      // Compact Folded Washboards: Steep Start -> 180° Right U-Turn -> Washboard Straight -> 180° Left U-Turn -> Finish!
      if (s < 42) slope = -0.68 * (1 - 0.35 * (s / 42));
      else {
        slope = -0.18;
        if ((s >= 112 && s <= 168) || (s >= 232 && s <= 276)) {
          slope += 0.19 * Math.cos(s * 0.55);
        }
      }
      if (s >= 42 && s <= 110) {
        const u = (s - 42) / 68;
        curvature = (Math.PI / 68) * (Math.PI * 0.5) * Math.sin(Math.PI * u); // 180° Right U-Turn
      } else if (s >= 168 && s <= 232) {
        const u = (s - 168) / 64;
        curvature = -(Math.PI / 64) * (Math.PI * 0.5) * Math.sin(Math.PI * u); // 180° Left U-Turn
      }
      bank = -curvature * 7.2;
    }

    let r0 = new THREE.Vector3(-Math.sin(yaw), 0, Math.cos(yaw)).normalize();
    let T, u0;
    if (pitch !== null) {
      // 360° 垂直大回环精确正交标架：把螺旋侧移速度直接计入真实切线 T，并正交化 R = T × u0，护栏法线 100% 垂直于真实轨道边缘！
      const cp = Math.cos(pitch);
      const sp = Math.sin(pitch);
      const fwdH = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw));
      const latSlope = loopLatStep / ds;
      T = new THREE.Vector3(fwdH.x * cp + r0.x * latSlope, sp, fwdH.z * cp + r0.z * latSlope).normalize();
      u0 = new THREE.Vector3(-fwdH.x * sp, cp, -fwdH.z * sp).normalize();
      r0 = new THREE.Vector3().crossVectors(T, u0).normalize();
      u0 = new THREE.Vector3().crossVectors(r0, T).normalize();
    } else {
      const horiz = Math.sqrt(Math.max(0.1, 1 - slope * slope));
      T = new THREE.Vector3(Math.cos(yaw) * horiz, slope, Math.sin(yaw) * horiz).normalize();
      u0 = new THREE.Vector3().crossVectors(r0, T).normalize();
    }

    const cb = Math.cos(bank);
    const sb = Math.sin(bank);
    const R = r0.clone().multiplyScalar(cb).addScaledVector(u0, sb).normalize();
    const U = r0.clone().multiplyScalar(-sb).addScaledVector(u0, cb).normalize();

    pts.push({
      s,
      pos: new THREE.Vector3(x, y, z),
      yaw,
      slope: T.y,
      curvature,
      bank,
      isGap,
      widthMult,
      T,
      R,
      U,
    });

    x += T.x * ds;
    y += T.y * ds;
    z += T.z * ds;
    yaw += curvature * ds;
  }

  // Exact C² 3D Closed-Loop Closure (0.000m seam error across all closed circuits!)
  if (isLoop && !city) {
    const dxErr = pts[n].pos.x - pts[0].pos.x;
    const dyErr = pts[n].pos.y - pts[0].pos.y;
    const dzErr = pts[n].pos.z - pts[0].pos.z;
    const loopMinS = 82;
    const loopMaxS = 144;
    const hasVertLoop = id === 'f1circuit' || id === 'f1gravity';
    const wArr = new Float64Array(n + 1);
    let acc = 0;
    const sCloseStart = 148;
    const sCloseEnd = 592;
    for (let i = 1; i <= n; i++) {
      const s = i * ds;
      const inWindow = ((s >= 148 && s <= 308) || (s >= 350 && s <= 592));
      if (inWindow) {
        const u = (s - sCloseStart) / (sCloseEnd - sCloseStart);
        const sw = Math.sin(Math.PI * u);
        acc += sw * sw;
      }
      wArr[i] = acc;
    }
    const totW = Math.max(1e-6, wArr[n]);
    for (let i = 0; i <= n; i++) {
      const f = wArr[i] / totW;
      pts[i].pos.x -= dxErr * f;
      pts[i].pos.y -= dyErr * f;
      pts[i].pos.z -= dzErr * f;
    }
    // Recompute exact orthonormal (T, R, U) outside any 360° vertical loop so seam is 100% C¹ continuous!
    for (let i = 0; i <= n; i++) {
      const s = i * ds;
      if (hasVertLoop && s >= loopMinS && s <= loopMaxS) continue;
      const iPrev = (i - 1 + n) % n;
      const iNext = (i + 1) % n;
      const Tnew = pts[iNext].pos.clone().sub(pts[iPrev].pos).normalize();
      const upRef = new THREE.Vector3(0, 1, 0);
      const r0 = new THREE.Vector3().crossVectors(Tnew, upRef).normalize();
      const u0 = new THREE.Vector3().crossVectors(r0, Tnew).normalize();
      const cb = Math.cos(pts[i].bank);
      const sb = Math.sin(pts[i].bank);
      pts[i].T = Tnew;
      pts[i].R = r0.clone().multiplyScalar(cb).addScaledVector(u0, sb).normalize();
      pts[i].U = r0.clone().multiplyScalar(-sb).addScaledVector(u0, cb).normalize();
      pts[i].slope = Tnew.y;
    }
    pts[n].pos.copy(pts[0].pos);
    pts[n].T.copy(pts[0].T);
    pts[n].R.copy(pts[0].R);
    pts[n].U.copy(pts[0].U);
  }

  let minY = Infinity;
  for (const p of pts) if (p.pos.y < minY) minY = p.pos.y;

  function sampleInto(s, out) {
    const clamped = isLoop
      ? (((s % length) + length) % length)
      : Math.max(0, Math.min(length - 0.001, s));
    if (exitSpline && clamped >= ENERGY_MERGE) return exitSpline.sampleInto(clamped, out);
    const idx = Math.floor(clamped / ds) % n;
    const u = (clamped - idx * ds) / ds;
    const a = pts[idx];
    const b = pts[idx + 1];
    out.s = clamped;
    out.pos.lerpVectors(a.pos, b.pos, u);
    const deltaYaw = b.yaw - a.yaw;
    out.yaw = a.yaw + (city && Math.abs(deltaYaw)>Math.PI ? deltaYaw-Math.sign(deltaYaw)*2*Math.PI : deltaYaw)*u;
    out.slope = a.slope + (b.slope - a.slope) * u;
    out.curvature = a.curvature + (b.curvature - a.curvature) * u;
    out.bank = a.bank + (b.bank - a.bank) * u;
    out.isGap = a.isGap || b.isGap;
    out.widthMult = a.widthMult + (b.widthMult - a.widthMult) * u;
    out.T.lerpVectors(a.T, b.T, u).normalize();
    out.R.lerpVectors(a.R, b.R, u).normalize();
    out.U.lerpVectors(a.U, b.U, u).normalize();
    return out;
  }

  function sample(s) {
    return sampleInto(s, {
      s: 0,
      pos: new THREE.Vector3(),
      yaw: 0,
      slope: 0,
      curvature: 0,
      bank: 0,
      isGap: false,
      widthMult: 1,
      T: new THREE.Vector3(),
      R: new THREE.Vector3(),
      U: new THREE.Vector3(),
    });
  }

  // Project any 3D world point onto EXACT continuous spline s (with seamless modulo wrap on closed loops!)
  const _ab = new THREE.Vector3();
  const _ap = new THREE.Vector3();
  const _proj = new THREE.Vector3();
  function findNearestS(worldPos, hintS) {
    if (id === 'energy') return THREE.MathUtils.clamp(worldPos.x, 0, length - .001);
    const hS = isLoop ? (((hintS % length) + length) % length) : hintS;
    const startOff = -Math.ceil(14 / ds);
    const endOff = Math.ceil(22 / ds);
    const centerIdx = Math.round(hS / ds);
    let bestIdx = isLoop ? ((centerIdx % n) + n) % n : Math.max(0, Math.min(n, centerIdx));
    let bestD2 = Infinity;

    for (let off = startOff; off <= endOff; off++) {
      let i = centerIdx + off;
      if (isLoop) {
        i = ((i % n) + n) % n;
      } else {
        if (i < 0 || i > n) continue;
      }
      const d2 = pts[i].pos.distanceToSquared(worldPos);
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIdx = i;
      }
    }

    let bestS = pts[bestIdx].s;
    let minSegD2 = bestD2;
    const checkSeg = (i0, i1) => {
      const a = pts[i0].pos;
      const b = pts[i1].pos;
      _ab.subVectors(b, a);
      const lenSq = _ab.lengthSq();
      if (lenSq < 1e-8) return;
      _ap.subVectors(worldPos, a);
      const t = Math.max(0, Math.min(1, _ap.dot(_ab) / lenSq));
      _proj.copy(a).addScaledVector(_ab, t);
      const d2 = _proj.distanceToSquared(worldPos);
      if (d2 < minSegD2) {
        minSegD2 = d2;
        bestS = pts[i0].s + t * ds;
        if (isLoop) bestS = ((bestS % length) + length) % length;
      }
    };
    if (isLoop) {
      checkSeg((bestIdx - 1 + n) % n, bestIdx);
      checkSeg(bestIdx, (bestIdx + 1) % n);
    } else {
      if (bestIdx > 0) checkSeg(bestIdx - 1, bestIdx);
      if (bestIdx < n) checkSeg(bestIdx, bestIdx + 1);
    }
    return bestS;
  }

  const boostZones = id === 'wallgp' ? [
      {a:3,b:24,targetSpeed:36,accel:190},
      {a:46,b:58,targetSpeed:62,accel:320},
      {a:285,b:297,targetSpeed:51,accel:240},
    ] : id === 'f1circuit'
    ? [
        { a: 2,   b: 54,  targetSpeed: 58.0, accel: 58.0 }, // 起点发车 & 冲环强力加速带 (~208 km/h)
        { a: 274, b: 314, targetSpeed: 48.0, accel: 46.0 }, // 断崖起跳前助跑加速带 (~173 km/h)
        { a: 444, b: 488, targetSpeed: 48.0, accel: 46.0 }, // 回程爬坡加速带 (~173 km/h)
      ]
    : id === 'tokyo' ? [
        { a: 2, b: 90, targetSpeed: 58, accel: 64 },
        { a: 948, b: length - 30, targetSpeed: 38, accel: 55 },
      ]
    : city ? [
        { a: 2, b: 32, targetSpeed: 34, accel: 46 },
        { a: length * .61, b: length - 30, targetSpeed: 38, accel: 55 },
      ]
    : id === 'f1gravity'
      ? [
          { a: 2,   b: 24,  targetSpeed: 28.0, accel: 42.0 }, // 起步轻推入俯冲（首圈发车加速，后续圈高速路过不干预）
          { a: 396, b: 576, targetSpeed: 36.0, accel: 56.0 }, // 上坡回程全程平滑加速带（稳健爬升 60m 回山顶！）
        ]
      : id === 'silverstone'
        ? [
            { a: 2,   b: 18,  targetSpeed: 28.0, accel: 40.0 }, // 发车格轻推起步（仅首圈静止发车生效，后续圈不干预）
            { a: 580, b: 744, targetSpeed: 35.0, accel: 54.0 }, // 仅机库直道爬坡段单条加速带，其余 70% 银石赛段纯重力飞驰！
          ]
        : [];

  const pitZone = isLoop ? pitLayout(length,pitCars) : null;

  function getPitExtraWidth(sVal) {
    if (!pitZone) return 0;
    const maxW = pitZone.totalWidth; // 5.75m (2 full lanes!)
    if (sVal < pitZone.entryStart || sVal > pitZone.exitEnd) return 0;
    if (sVal < pitZone.laneStart) {
      const u = (sVal - pitZone.entryStart) / (pitZone.laneStart - pitZone.entryStart);
      return maxW * 0.5 * (1 - Math.cos(Math.PI * u));
    }
    if (sVal <= pitZone.laneEnd) return maxW;
    const u = (sVal - pitZone.laneEnd) / (pitZone.exitEnd - pitZone.laneEnd);
    return maxW * 0.5 * (1 + Math.cos(Math.PI * u));
  }

  return { id, length, startS: isLoop ? 6 : 5, finishS, isLoop, totalLaps, boostZones, pitZone, getPitExtraWidth, pts, ds, sample, sampleInto, findNearestS, minY };
}

function pitLayout(length,pitCars) {
  // Dynamic multi-box 2-lane F1 Pit Lane + Full-Width P-Room Garages (wider 10.2m bay pitch!)
  const activePitCars = Array.isArray(pitCars) && pitCars.length > 0
    ? pitCars
    : [{ idx: 0, paintColor: 0xd40e0e, code: 'F40' }];

  const nBoxes = activePitCars.length;
  const boxPitch = 10.2; // 适当拉开各车维修区间距，给每台车独立完整的写实 P 房车库！
  const boxLen = 5.4;
  const snapHalf = (v) => Math.round(v * 2) * 0.5;
  const midS = snapHalf(length - 43.0);
  const firstBoxS = midS - ((nBoxes - 1) * boxPitch) * 0.5;
  const lastBoxS = midS + ((nBoxes - 1) * boxPitch) * 0.5;
  const laneStart = snapHalf(Math.max(length - 74.0, firstBoxS - 7.5));
  const laneEnd = snapHalf(Math.min(length - 12.5, lastBoxS + 7.5));
  const entryStart = snapHalf(Math.max(length - 86.0, laneStart - 12.0));
  const exitEnd = snapHalf(Math.min(length - 1.0, laneEnd + 11.5));
  const boxes = activePitCars.map((c, slot) => ({
    carIdx: c.idx,
    paintColor: c.paintColor ?? 0xf59e0b,
    name: c.name || c.code || 'F40',
    code: c.code || `C${c.idx + 1}`,
    slot,
    centerS: firstBoxS + slot * boxPitch,
    boxLen,
  }));
  return {
    guideStart: entryStart - 16.0,
    entryStart,
    laneStart,
    laneEnd,
    exitEnd,
    fastLaneOffset: 2.10, // 过车通道中心（加宽 30% -> 宽 3.51m，多车并行/进出站更宽敞！）
    boxLaneOffset:  5.16, // 换胎工位道中心（宽 2.70m）
    dividerOffset:  3.86, // Fast Lane 与 Working Lane 分界白虚线
    totalWidth:     6.56, // 维修区总宽（3.51m 过车道 + 2.70m 工位道）
    stopDur:        2.0,  // 基础进站换胎时长 2.0s（仅换胎不加时，改配重/改装件额外 +1.0s）
    boxes,
  };
}

// The road is welded and shaded as one surface. Give consecutive index
// ranges their own culling bounds while sharing the original GPU buffers.
// The Rapier collision mesh stays continuous and independent.
function addRoadSections(group, source, material) {
  const indices = source.index.array;
  const position = source.getAttribute('position');
  const point = new THREE.Vector3();
  const section = 2048 * 3;
  for (let first = 0; first < indices.length; first += section) {
    const count = Math.min(section, indices.length - first);
    const geo = new THREE.BufferGeometry();
    for (const [key, attribute] of Object.entries(source.attributes)) geo.setAttribute(key, attribute);
    geo.setIndex(source.index);
    geo.setDrawRange(first, count);
    const bounds = new THREE.Box3();
    for (let i = first; i < first + count; i++) {
      bounds.expandByPoint(point.fromBufferAttribute(position, indices[i]));
    }
    geo.boundingBox = bounds;
    geo.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
}

// Repeated fixed details share a primitive and material. Small local batches
// still let Three.js skip whole stretches of structures behind the camera.
function addInstances(group, geometry, material, transforms, cast, receive, batch = 16) {
  for (let first = 0; first < transforms.length; first += batch) {
    const count = Math.min(batch, transforms.length - first);
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    for (let i = 0; i < count; i++) mesh.setMatrixAt(i, transforms[first + i]);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    group.add(mesh);
  }
}

/**
 * Builds the thick 3D solid Hot Wheels orange-red U-channel mesh (matte metal material, NO white stripes)
 * AND returns the exact matching Rapier3D Trimesh collider!
 */
export function buildTrackEntities(trackId, trackWidthMult, railHeight, scene, world, RAPIER, pitCars = null, retainedCity = null, deferCity = false) {
  const group = new THREE.Group();

  const isEnergy = trackId === 'energy';
  let hw = isEnergy ? 1.65 : CAR_WIDTH * trackWidthMult * 0.5;
  const spline = buildTrackSpline(trackId, pitCars, null, hw + .18);
  const lanes = isEnergy ? {
    low: buildTrackSpline(trackId, null, 'low', hw + .18, spline),
    high: buildTrackSpline(trackId, null, 'high', hw + .18, spline),
  } : null;
  const railH = Math.max(0.15, railHeight || 0.58); // 可由滑块实时调节的护栏高度
  const railThick = 0.18;  // Solid guardrail wall thickness
  const deckThick = 0.30;  // Solid track deck thickness
  const originalHW=hw,outHW=hw+railThick;
  const offsets=[],deckOffsets=[],texShift=[];
  const attachments=[];

  // Build welded visual track geometry with Face-Area² Weighted Normals + Seamless Track-Space UVs!
  // Keep the welded road intact. Only the pit-side edge and the openings
  // of the right rail vary with the number of occupied garages.
  const pitEdge=new Map(), pitRail=[];
  const weldedPos = [];
  const weldedUV = [];
  // Preserve the millimetre weld tolerance without allocating a string
  // per face corner. Use a tuple string outside the exact integer range.
  function vertexKey(p){
    const x=Math.round(p.x*1000),y=Math.round(p.y*1000),z=Math.round(p.z*1000);
    if(Math.abs(x)<524288 && Math.abs(y)<65536 && Math.abs(z)<524288)
      return (x*131072+y)*1048576+z;
    return [x,y,z].join('_');
  }
  const weldedMap = new Map();
  const getWIdx = (p) => {
    if(p._visual!==undefined)return p._visual;
    const k=vertexKey(p);
    const existing=weldedMap.get(k);
    if(existing!==undefined)return p._visual=existing;
    const id = weldedPos.length/3;
    weldedPos.push(p.x,p.y,p.z);
    offsets.push(p._r.x*p._shift,p._r.y*p._shift,p._r.z*p._shift);
    texShift.push(p._shift*.25);
    weldedUV.push(p._u !== undefined ? p._u : 0, p._v !== undefined ? p._v : 0);
    weldedMap.set(k, id);
    p._visual=id;
    return id;
  };
  const visTris = [];
  const physPositions = [];
  const physIndices = [];
  const physVertMap = new Map();
  const getPhysIdx = (p) => {
    if(p._physical!==undefined)return p._physical;
    const k=vertexKey(p);
    const existing=physVertMap.get(k);
    if(existing!==undefined)return p._physical=existing;
    const id = physPositions.length / 3;
    physPositions.push(p.x, p.y, p.z);
    deckOffsets.push(p._r.x*p._shift,p._r.y*p._shift,p._r.z*p._shift);
    physVertMap.set(k, id);
    p._physical=id;
    return id;
  };

  function pushQuad(p0, p1, p2, p3) {
    const i0 = getWIdx(p0), i1 = getWIdx(p1), i2 = getWIdx(p2), i3 = getWIdx(p3);
    visTris.push(i0, i1, i2, i0, i2, i3);
  }
  function pushPhysQuad(p0, p1, p2, p3) {
    const i0 = getPhysIdx(p0), i1 = getPhysIdx(p1), i2 = getPhysIdx(p2), i3 = getPhysIdx(p3);
    physIndices.push(i0, i1, i2, i0, i2, i3);
  }

  // 自适应细分：在 360° 垂直回环区段用 0.5m 高密细分保证圆环无折角，常规段用 1.0m 兼顾高帧率；支持动态宽度 widthMult 与闭环无缝衔接！
  const spans = isEnergy ? [
    { path: lanes.low, start: 0, end: ENERGY_MERGE },
    { path: lanes.high, start: 0, end: ENERGY_MERGE },
    { path: spline, start: ENERGY_MERGE, end: spline.length },
  ] : [{ path: spline, start: 0, end: spline.length }];
  function buildRoadSpan(path, start, end) {
    let s = start,previous=null;
    while (s < end - (spline.isLoop ? 0.01 : 0.5)) {
      const a = previous || path.sample(s);
      const segStep = (trackId === 'coaster' || trackId === 'f1circuit' || trackId === 'f1gravity' || trackId === 'vegas' || trackId === 'tokyo' || trackId === 'silverstone' || a.U.y < 0.72) ? 0.5 : 1.0;
      const rawNext = s + segStep;
      const isLastLoopSeg = spline.isLoop && rawNext >= spline.length - 0.01;
      const nextS = isLastLoopSeg ? 0 : Math.min(spline.length - 0.001, rawNext);
      const b = path.sample(isEnergy ? Math.min(nextS, end - .001) : nextS);
      previous=b;
      if (isEnergy && path !== spline && nextS === end) {
        b.pos.set(end, spline.sample(end).pos.y, path === lanes.low ? -(hw + .18) : hw + .18);
        b.widthMult = 1;
      }
      const prevS = spline.isLoop ? ((s - segStep + spline.length) % spline.length) : Math.max(0, s - segStep);
      s = isLastLoopSeg ? spline.length : nextS;
      if (a.isGap || b.isGap) continue;

      const hwA = hw * (a.widthMult || 1.0);
      const hwB = hw * (b.widthMult || 1.0);
      const outHWA = hwA + railThick;
      const outHWB = hwB + railThick;

      const pt = (fr, rOff, uOff) => {
        const v = fr.pos.clone().addScaledVector(fr.R, rOff).addScaledVector(fr.U, uOff);
        // 10m × 4m 注塑风火轮轨道段 UV（每 10 米一段真实拼接卡扣缝，零拉伸适配 360° 回环！）
        v._visual=v._physical=undefined;
        v._r=fr.R;
        v._shift=Math.sign(rOff)*(fr.widthMult||1);
        v._u = (fr.s || 0) * 0.10;
        v._v = (rOff + uOff) * 0.25;
        return v;
      };

      // 8 cross-section points of the thick U-channel at a and b (with dynamic width!)
      const aInL = pt(a, -hwA, 0),          bInL = pt(b, -hwB, 0);
      const aInR = pt(a,  hwA, 0),          bInR = pt(b,  hwB, 0);
      const aInLT = pt(a, -hwA, railH),     bInLT = pt(b, -hwB, railH);
      const aInRT = pt(a,  hwA, railH),     bInRT = pt(b,  hwB, railH);
      const aOutLT = pt(a, -outHWA, railH), bOutLT = pt(b, -outHWB, railH);
      const aOutRT = pt(a,  outHWA, railH), bOutRT = pt(b,  outHWB, railH);
      const aBotL = pt(a, -outHWA, -deckThick), bBotL = pt(b, -outHWB, -deckThick);
      const aBotR = pt(a,  outHWA, -deckThick), bBotR = pt(b,  outHWB, -deckThick);

      // Visual Top Deck (100% crisp flat deck + tiny 2.5cm inner corner fillet to side walls, NO blurry half-pipe shading!)
      const fB = Math.min(0.025, railH * 0.16); // 极细 2.5cm 内角小圆角过渡
      const openLeft = path === lanes?.high && nextS > ENERGY_MERGE - 5;
      const openRight = path === lanes?.low && nextS > ENERGY_MERGE - 5;
      const aInLF = pt(a, -hwA + (openLeft ? -railThick : fB), 0), bInLF = pt(b, -hwB + (openLeft ? -railThick : fB), 0);
      const aInRF = pt(a, hwA + (openRight ? railThick : -fB), 0), bInRF = pt(b, hwB + (openRight ? railThick : -fB), 0);
      const aInLW = pt(a, -hwA, fB),     bInLW = pt(b, -hwB, fB);
      const aInRW = pt(a,  hwA, fB),     bInRW = pt(b,  hwB, fB);

      pushQuad(aInLF, aInRF, bInRF, bInLF); // Crisp flat road deck
      pushQuad(aBotR, aBotL, bBotL, bBotR); // Bottom deck

      // Physics Trimesh: SOLID 3D thick road deck (top + bottom + sides + gap end-caps, NO side guardrails)!
      // On F1 loop tracks, extend the right-side physical deck smoothly across the Parallel Pit Lane (s=530..598)!
      const pitWA = spline.getPitExtraWidth ? spline.getPitExtraWidth(a.s) : 0;
      const pitWB = spline.getPitExtraWidth ? spline.getPitExtraWidth(b.s) : 0;
      const aDeckL = pt(a, -outHWA, 0), bDeckL = pt(b, -outHWB, 0);
      const aDeckR = pt(a,  outHWA + pitWA, 0), bDeckR = pt(b,  outHWB + pitWB, 0);
      const aBotRP = pt(a,  outHWA + pitWA, -deckThick), bBotRP = pt(b,  outHWB + pitWB, -deckThick);
      pushPhysQuad(aDeckL, aDeckR, bDeckR, bDeckL); // Top surface (includes Pit Lane floor!)
      pushPhysQuad(aBotRP, aBotL, bBotL, bBotRP);   // Bottom surface
      pushPhysQuad(aBotL, aDeckL, bDeckL, bBotL);   // Left deck edge
      pushPhysQuad(aDeckR, aBotRP, bBotRP, bDeckR); // Right deck edge

      // Visual Left Rail with crisp vertical inner wall + tiny 2.5cm inner fillet + fine 2.8cm top C-bevel
      const cB = Math.min(0.028, railH * 0.22);
      const aInLT0 = pt(a, -hwA, railH - cB),            bInLT0 = pt(b, -hwB, railH - cB);
      const aInLT1 = pt(a, -hwA - cB, railH),            bInLT1 = pt(b, -hwB - cB, railH);
      const aOutLT1 = pt(a, -outHWA + cB, railH),        bOutLT1 = pt(b, -outHWB + cB, railH);
      const aOutLT0 = pt(a, -outHWA, railH - cB),        bOutLT0 = pt(b, -outHWB, railH - cB);
      if (!openLeft) {
        pushQuad(aInLW, aInLF, bInLF, bInLW);   // 2.5cm inner corner fillet
        pushQuad(aInLT0, aInLW, bInLW, bInLT0); // Crisp vertical inner wall
        pushQuad(aInLT1, aInLT0, bInLT0, bInLT1);
        pushQuad(aOutLT1, aInLT1, bInLT1, bOutLT1);
        pushQuad(aOutLT0, aOutLT1, bOutLT1, bOutLT0);
        pushQuad(aBotL, aOutLT0, bOutLT0, bBotL);
      }

      // Keep the right rail open at the pit entry and exit.
      const sSegEnd = isLastLoopSeg ? spline.length : b.s;
      const sMidSeg = (a.s + sSegEnd) * 0.5;
      const nearPit=spline.pitZone && sMidSeg>=spline.length-90;
      if(nearPit){
        for(const [fr,top,bottom,w] of [[a,aDeckR,aBotRP,pitWA],[b,bDeckR,bBotRP,pitWB]]){
          for(const vertex of [top,bottom]){
            const i=getPhysIdx(vertex)*3;
            pitEdge.set(i,{s:fr.s,R:fr.R,mult:fr.widthMult||1,base:vertex.clone().addScaledVector(fr.R,-w)});
          }
        }
      }
      if (!openRight) {
        const first=visTris.length;
        const aInRT0 = pt(a, hwA, railH - cB),             bInRT0 = pt(b, hwB, railH - cB);
        const aInRT1 = pt(a, hwA + cB, railH),             bInRT1 = pt(b, hwB + cB, railH);
        const aOutRT1 = pt(a, outHWA - cB, railH),         bOutRT1 = pt(b, outHWB - cB, railH);
        const aOutRT0 = pt(a, outHWA, railH - cB),         bOutRT0 = pt(b, outHWB, railH - cB);
        pushQuad(aInRF, aInRW, bInRW, bInRF);   // 2.5cm inner corner fillet
        pushQuad(aInRW, aInRT0, bInRT0, bInRW); // Crisp vertical inner wall
        pushQuad(aInRT0, aInRT1, bInRT1, bInRT0);
        pushQuad(aInRT1, aOutRT1, bOutRT1, bInRT1);
        pushQuad(aOutRT1, aOutRT0, bOutRT0, bOutRT1);
        pushQuad(aOutRT0, aBotR, bBotR, bOutRT0);
        if(nearPit)pitRail.push({s:sMidSeg,first,indices:visTris.slice(first)});
      }

      // Solid end-caps at start, finish, and gap boundaries
      const prevGap = (!spline.isLoop && prevS === 0) || spline.sample(prevS).isGap;
      const nextGap = (!spline.isLoop && nextS >= spline.length - 0.6) || spline.sample(spline.isLoop ? ((nextS + segStep * 0.6) % spline.length) : Math.min(spline.length - 0.1, nextS + segStep * 0.6)).isGap;
      if (prevGap) {
        pushQuad(aBotL, aBotR, aInR, aInL);
        pushQuad(aBotL, aInL, aInLT, aOutLT);
        pushQuad(aInR, aBotR, aOutRT, aInRT);
        pushPhysQuad(aBotL, aBotR, aDeckR, aDeckL); // Solid front physics end-cap at landing lip!
      }
      if (nextGap) {
        pushQuad(bInL, bInR, bBotR, bBotL);
        pushQuad(bOutLT, bInLT, bInL, bBotL);
        pushQuad(bInRT, bOutRT, bBotR, bInR);
        pushPhysQuad(bDeckL, bDeckR, bBotR, bBotL); // Solid back physics end-cap at takeoff lip!
      }
    }
  }
  for (const { path, start, end } of spans) buildRoadSpan(path, start, end);

  // The longitudinal spline never changes while resizing. Store the
  // lateral derivative at each unique vertex, including banked turns.
  const seed={positions:new Float64Array(weldedPos),offsets:new Float64Array(offsets),
    deck:new Float64Array(physPositions),deckOffsets:new Float64Array(deckOffsets),
    indices:new Uint32Array(visTris)};
  // Drop temporary build arrays and weld maps now that the compact
  // templates own the road data.
  weldedMap.clear();physVertMap.clear();
  weldedPos.length=offsets.length=physPositions.length=deckOffsets.length=visTris.length=0;
  const uvBase=new Float32Array(weldedUV),uvDelta=new Float32Array(texShift);
  const idxArr=spline.pitZone?seed.indices.slice():seed.indices;
  const posArr=new Float32Array(seed.positions);
  const {physics:physPosArr,normals:normArr}=solveWidth(seed,0);
  let solver=null;
  function prepareWidth(){
    if(!isEnergy)solver??=widthSolver(seed);
  }
  const physIdxArr = new Uint32Array(physIndices);

  // Three.js Solid Track Mesh — Authentic Hot Wheels Injection-Molded ABS/PP Toy Plastic!
  const { colorTex, roughTex, bumpTex } = getTrackMicroSurfaceTextures();
  const trackGeo = new THREE.BufferGeometry();
  trackGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  trackGeo.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  trackGeo.setAttribute('uv', new THREE.BufferAttribute(uvBase.slice(), 2));
  trackGeo.setIndex(new THREE.BufferAttribute(idxArr, 1));

  const trackMat = new THREE.MeshPhysicalMaterial({
    map: colorTex,
    roughnessMap: roughTex,
    bumpMap: bumpTex,
    bumpScale: 0.024,
    roughness: 0.72,          // 乘以 roughTex 后落在实际 0.20~0.44 柔光注塑塑料区间！
    metalness: 0.0,           // 纯非金属电介质，高光呈真实塑料清透白亮而非发脏橙色！
    ior: 1.49,                // 真实 ABS/PP 玩具塑料折射率
    clearcoat: 0.65,          // 注塑模具表面特有的润泽清漆反光层，弯道护栏与坡面拉出真实塑料高光！
    clearcoatRoughness: 0.20,
    envMapIntensity: 1.25,    // 承接真实室内 HDRI 落地窗与天光反射！
    side: THREE.DoubleSide,
  });

  addRoadSections(group, trackGeo, trackMat);
  // Conservative bounds cover the full slider range during motion.
  for(const section of group.children){
    const geo=section.geometry;
    geo.boundingSphere.radius+=3;
    geo.boundingBox.expandByScalar(3);
  }
  function updateOpenings(){
    const zone=spline.pitZone;
    if(!zone)return;
    // Degenerate triangles hide the openings without moving any other
    // section's draw range, bounding box or shared vertex attributes.
    const index=trackGeo.index;
    index.clearUpdateRanges();
    for(const {s,first,indices} of pitRail){
      const open=(s>zone.entryStart&&s<zone.laneStart)||(s>zone.laneEnd&&s<zone.exitEnd);
      if(open)idxArr.fill(indices[0],first,first+indices.length);
      else idxArr.set(indices,first);
    }
    if(pitRail.length){
      const last=pitRail.at(-1);
      index.addUpdateRange(pitRail[0].first,last.first+last.indices.length-pitRail[0].first);
      index.needsUpdate=true;
    }
  }
  updateOpenings();
  if (lanes) {
    const positions = [], colors = [], indices = [];
    for (const [lane, color] of [[lanes.low, new THREE.Color(0xffd284)], [lanes.high, new THREE.Color(0x99e4f2)]]) {
      const start = positions.length / 3;
      for (let s = ENERGY_SPLIT - 6; s <= ENERGY_MERGE - 4; s++) {
        const fr = lane.sample(s);
        for (const offset of [-.05, .05]) {
          const pos = fr.pos.clone().addScaledVector(fr.R, offset).addScaledVector(fr.U, .018);
          positions.push(pos.x, pos.y, pos.z);
          colors.push(color.r, color.g, color.b);
        }
        const i = positions.length / 3 - 2;
        if (i > start) indices.push(i - 2, i - 1, i, i - 1, i + 1, i);
      }
    }
    const paint = new THREE.BufferGeometry();
    paint.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    paint.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    paint.setIndex(indices);
    group.add(new THREE.Mesh(paint, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  }


  // Rapier3D Fixed Trimesh Collider:
  // 启用 ORIENTED（单面外法线，彻底杜绝跳桥落地车头穿入 30cm 空心桥面内部后被顶面反方向死锁夹住！）
  // + FIX_INTERNAL_EDGES（消除相邻三角形接缝幽灵碰撞）
  const fixedBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const triFlags = RAPIER.TriMeshFlags
    ? (RAPIER.TriMeshFlags.ORIENTED | RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES)
    : undefined;
  const trimeshDesc = (triFlags !== undefined
    ? RAPIER.ColliderDesc.trimesh(physPosArr, physIdxArr, triFlags)
    : RAPIER.ColliderDesc.trimesh(physPosArr, physIdxArr))
    .setFriction(0.05)
    .setRestitution(0.0);
  const trackCollider = world.createCollider(trimeshDesc.setCollisionGroups(roadGroups), fixedBody);

  // Support Pillars down to Studio Floor
  const floorY = spline.minY - 6;
  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0x9aa0aa,
    roughness: 0.65,
    metalness: 0.35,
  });
  const pillars = [];
  const cityTrack = trackId === 'tokyo' || trackId === 'vegas';
  const pillarStep = trackId === 'mega2k' ? 50 : 20;
  for (const { path, start, end } of spans) {
    for (let s = start + 12; !cityTrack && s < end - 8; s += pillarStep) {
      const fr = path.sample(s);
      if (fr.isGap || fr.U.y < 0.5) continue; // 不在 360° 回环内部插立柱
      const h = fr.pos.y - deckThick - floorY;
      if (h < 1.0) continue;
      pillars.push(new THREE.Matrix4().makeScale(1, h, 1)
        .setPosition(fr.pos.x, floorY + h * 0.5, fr.pos.z));
    }
  }
  addInstances(group, new THREE.CylinderGeometry(0.24, 0.28, 1, 12), pillarMat, pillars, true, true, 8);

  // Distance Arches every 50m + Finish Gate Arch
  const archDarkMat = new THREE.MeshStandardMaterial({ color: 0x22252c, roughness: 0.45, metalness: 0.5 });
  const archRedMat = new THREE.MeshStandardMaterial({ color: 0xe63b22, roughness: 0.35, metalness: 0.3 });

  const posts = [], beams = [], gates=[];
  function addGateArch(s, isFinish) {
    const fr = spline.sample(s);
    const locOutHW = hw * (fr.widthMult || 1.0) + railThick;
    const gateH = isFinish ? 4.4 : 3.6;
    const postR = isFinish ? 0.24 : 0.16;
    gates.push({axis:fr.R,mult:fr.widthMult||1});
    const basis = new THREE.Matrix4().makeBasis(fr.T, fr.U, fr.R).setPosition(fr.pos);
    for (const side of [-1, 1]) {
      posts.push(basis.clone()
        .multiply(new THREE.Matrix4().makeTranslation(0, gateH * 0.5, side * (locOutHW + postR)))
        .scale(new THREE.Vector3(postR * 2, gateH, postR * 2)));
    }
    beams.push(basis.multiply(new THREE.Matrix4().makeTranslation(0, gateH, 0))
      .scale(new THREE.Vector3(isFinish ? 0.55 : 0.32, isFinish ? 0.72 : 0.32, (locOutHW + postR * 2) * 2)));
  }

  const archStep = trackId === 'mega2k' ? 100 : 50;
  for (let s = archStep; !cityTrack && s < spline.finishS - 15; s += archStep) {
    const fr = spline.sample(s);
    if (!isEnergy && !fr.isGap && fr.U.y > 0.5) addGateArch(s, false);
  }
  addGateArch(spline.isLoop ? 0 : spline.finishS, true);
  const gateBox = new THREE.BoxGeometry();
  function gateInstances(source,material,columns,batch){
    const first=group.children.length;
    addInstances(group,gateBox,material,source,true,false,batch);
    const meshes=group.children.slice(first),matrix=new THREE.Matrix4();
    attachments.push(delta=>{
      let i=0;
      for(const mesh of meshes){
        for(let j=0;j<mesh.count;j++,i++){
          const {axis,mult}=gates[columns?i>>1:i];
          matrix.copy(source[i]);
          const e=matrix.elements,k=delta*mult;
          if(columns){
            const side=i%2?1:-1;
            e[12]+=side*k*axis.x;e[13]+=side*k*axis.y;e[14]+=side*k*axis.z;
          }else{
            e[8]+=2*k*axis.x;e[9]+=2*k*axis.y;e[10]+=2*k*axis.z;
          }
          mesh.setMatrixAt(j,matrix);
        }
        mesh.instanceMatrix.needsUpdate=true;
        mesh.computeBoundingSphere();
      }
    });
  }
  gateInstances(posts,archDarkMat,true,8);
  gateInstances(beams,archRedMat,false,4);

  // Dynamic controllers populated below for live Pit Traffic Lights, Automated Service & Fiber-Optic Boost Pulse!
  const pitBayControllers = [];
  const nightPitGlows = []; // { mat, dayIntensity, nightIntensity }
  const nightPitLights = []; // Real permanent soft Le Mans pit-apron PointLights (ON in Night Mode)
  let boostFiberTexRef = null;
  const pulseBounds = [];
  const frustum = new THREE.Frustum();
  const projectionView = new THREE.Matrix4();

  const pitTex = spline.pitZone || spline.boostZones.length ? getPitComplexTextures() : null;

  // --- Right-Side 2-Lane Parallel F1 Pit Lane + Textured 2-Story P-Room Pit Building + Live Dynamics! ---
  const pitGroup=new THREE.Group();
  group.add(pitGroup);
  function buildPit(group) {
    const pz = spline.pitZone;
    const pitAsphaltMat = new THREE.MeshStandardMaterial({
      color: 0x262a34,
      roughness: 0.88,
      roughnessMap: roughTex,
      bumpMap: bumpTex,
      bumpScale: 0.022,
      metalness: 0.05,
      envMapIntensity: 0.65,
    });
    const pitWorkMat = new THREE.MeshStandardMaterial({
      color: 0x1e222b,
      roughness: 0.84,
      roughnessMap: roughTex,
      bumpMap: bumpTex,
      bumpScale: 0.020,
      metalness: 0.06,
      envMapIntensity: 0.72,
    });
    // Real woven-carbon / dark architectural slate pit wall (NO flat black CAD blocks!)
    const pitWallMat = new THREE.MeshStandardMaterial({
      map: pitTex.carbonTex,
      bumpMap: pitTex.carbonTex,
      bumpScale: 0.014,
      roughness: 0.44,
      metalness: 0.28,
      envMapIntensity: 1.05,
    });
    // Real brushed anodized aluminum/titanium (NO milky-white plastic!)
    const brushedAluMat = new THREE.MeshStandardMaterial({
      map: pitTex.aluTex,
      bumpMap: pitTex.aluTex,
      bumpScale: 0.008,
      color: 0xd0d6e0,
      roughness: 0.34,
      metalness: 0.86,
      envMapIntensity: 1.35,
    });
    // Real dark textured woven carbon frame
    const carbonFrameMat = new THREE.MeshStandardMaterial({
      map: pitTex.carbonTex,
      bumpMap: pitTex.carbonTex,
      bumpScale: 0.012,
      color: 0x9aa2b0,
      roughness: 0.42,
      metalness: 0.36,
      envMapIntensity: 1.0,
    });
    // Real rubber spare tire material with tread & sidewall compound stripe!
    const spareTireMat = new THREE.MeshStandardMaterial({
      map: pitTex.tireTex,
      bumpMap: pitTex.tireTex,
      bumpScale: 0.018,
      roughness: 0.88,
      metalness: 0.04,
      envMapIntensity: 0.45,
    });
    // P-Room building architectural exterior concrete/cladding & dark VIP tinted glass
    const pRoomWallMat = new THREE.MeshStandardMaterial({
      map: pitTex.aluTex,
      bumpMap: pitTex.aluTex,
      bumpScale: 0.010,
      color: 0x3b414e,
      roughness: 0.56,
      metalness: 0.42,
      envMapIntensity: 0.95,
    });
    const pRoomGarageFloorMat = new THREE.MeshStandardMaterial({
      color: 0x363c48,
      roughness: 0.32,
      metalness: 0.08,
      envMapIntensity: 1.05,
    });
    const suiteKit = createPitSuiteKit(spline, nightPitGlows);

    // Garage overhead cool-white LED ceiling panel
    const garageCeilingLightMat = new THREE.MeshStandardMaterial({
      color: 0xeef6ff,
      emissive: new THREE.Color(0xeef6ff),
      emissiveIntensity: 0.35,
      roughness: 0.25,
    });
    nightPitGlows.push({ mat: garageCeilingLightMat, dayIntensity: 0.35, nightIntensity: 1.35 });

    // Pit-wall telemetry monitor glowing screen
    const screenGlowMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 0.35,
      roughness: 0.18,
    });
    nightPitGlows.push({ mat: screenGlowMat, dayIntensity: 0.35, nightIntensity: 1.1 });

    const whiteDashMat = new THREE.MeshBasicMaterial({ color: 0xe5e9f0, transparent: true, opacity: 0.85 });
    const pitEntryGlowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.84, side: THREE.DoubleSide });
    const pitExitGlowMat = new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.84, side: THREE.DoubleSide });

    // Continuous seamless extruded Pit Lane deck + seamless outer safety wall + brushed aluminum top cap + entry/exit guide ribbons
    const pitDeckPos = [];
    const pitWallPos = [];
    const pitWallCapPos = [];
    const pitEntryLinePos = [];
    const pitExitLinePos = [];
    const pushTri = (arr, a, b, c) => {
      arr.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    };
    const pushQuadFlat = (arr, p0, p1, p2, p3) => {
      pushTri(arr, p0, p1, p2);
      pushTri(arr, p0, p2, p3);
    };
    const ptAt = (fr, rOff, uOff) =>
      fr.pos.clone().addScaledVector(fr.R, rOff).addScaledVector(fr.U, uOff);

    const apron = [], dashes = [];
    const flatRotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
    const pitSegStep = 0.5;
    let dashToggle = 0;
    for (let ps = pz.entryStart; ps < pz.exitEnd - 0.05; ps += pitSegStep) {
      const sA = ps;
      const sB = Math.min(pz.exitEnd, ps + pitSegStep);
      const sMid = (sA + sB) * 0.5;
      const segLen = sB - sA;
      const wA = spline.getPitExtraWidth(sA);
      const wB = spline.getPitExtraWidth(sB);
      const frA = spline.sample(sA);
      const frB = spline.sample(sB);
      const hwA = hw * (frA.widthMult || 1.0);
      const hwB = hw * (frB.widthMult || 1.0);

      const dAL = ptAt(frA, hwA, 0.006),            dBL = ptAt(frB, hwB, 0.006);
      const dAR = ptAt(frA, hwA + wA, 0.006),       dBR = ptAt(frB, hwB + wB, 0.006);
      const bAL = ptAt(frA, hwA, -deckThick),       bBL = ptAt(frB, hwB, -deckThick);
      const bAR = ptAt(frA, hwA + wA, -deckThick),  bBR = ptAt(frB, hwB + wB, -deckThick);
      pushQuadFlat(pitDeckPos, dAL, dAR, dBR, dBL);
      pushQuadFlat(pitDeckPos, bAR, bAL, bBL, bBR);

      // Seamless outer safety wall ONLY on diagonal entry & exit tapers!
      // Inside [laneStart, laneEnd], pit lane opens 100% FLUSH & WALL-FREE straight into the P-Room garages (authentic F1 / Le Mans!)
      if (sMid < pz.laneStart || sMid > pz.laneEnd) {
        const wiA0 = ptAt(frA, hwA + wA, 0),                      wiB0 = ptAt(frB, hwB + wB, 0);
        const wiA1 = ptAt(frA, hwA + wA, railH),                  wiB1 = ptAt(frB, hwB + wB, railH);
        const woA1 = ptAt(frA, hwA + wA + railThick, railH),      woB1 = ptAt(frB, hwB + wB + railThick, railH);
        const woA0 = ptAt(frA, hwA + wA + railThick, -deckThick), woB0 = ptAt(frB, hwB + wB + railThick, -deckThick);
        pushQuadFlat(pitWallPos, wiA0, wiA1, wiB1, wiB0);
        pushQuadFlat(pitWallPos, woA1, woA0, woB0, woB1);

        const capA0 = ptAt(frA, hwA + wA - 0.02, railH + 0.03),             capB0 = ptAt(frB, hwB + wB - 0.02, railH + 0.03);
        const capA1 = ptAt(frA, hwA + wA + railThick + 0.02, railH + 0.03), capB1 = ptAt(frB, hwB + wB + railThick + 0.02, railH + 0.03);
        pushQuadFlat(pitWallCapPos, capA0, capA1, capB1, capB0);
        pushQuadFlat(pitWallCapPos, wiA1, capA0, capB0, wiB1);
        pushQuadFlat(pitWallCapPos, capA1, woA1, woB1, capB1);
      }

      const fr = spline.sample(sMid);
      const mainHW = hw * (fr.widthMult || 1.0);
      const qSeg = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(fr.T, fr.U, fr.R));

      if (sMid >= pz.laneStart && sMid <= pz.laneEnd) {
        // Extend Working Lane apron flush right up to the P-Room garage threshold (ZERO gap!)
        const workW = (pz.totalWidth - pz.dividerOffset) + 0.45;
        qSeg.multiply(flatRotation);
        const place = (offset, lift, length, width) => new THREE.Matrix4().compose(
          fr.pos.clone().addScaledVector(fr.R, mainHW + pz.dividerOffset + offset).addScaledVector(fr.U, lift),
          qSeg, new THREE.Vector3(length, width, 1));
        apron.push(place(workW * 0.5, 0.015, segLen + 0.04, workW));
        if ((dashToggle++ % 3) < 2) dashes.push(place(0, 0.022, segLen * 0.85, 0.13));
      } else if (sMid < pz.laneStart && (wA + wB) > 0.25) {
        const latA = hwA + Math.min(wA * 0.54, pz.fastLaneOffset);
        const latB = hwB + Math.min(wB * 0.54, pz.fastLaneOffset);
        const halfLW = 0.11;
        pushQuadFlat(pitEntryLinePos, ptAt(frA, latA - halfLW, 0.026), ptAt(frA, latA + halfLW, 0.026), ptAt(frB, latB + halfLW, 0.026), ptAt(frB, latB - halfLW, 0.026));
      } else if (sMid > pz.laneEnd && (wA + wB) > 0.25) {
        const latA = hwA + Math.min(wA * 0.54, pz.fastLaneOffset);
        const latB = hwB + Math.min(wB * 0.54, pz.fastLaneOffset);
        const halfLW = 0.11;
        pushQuadFlat(pitExitLinePos, ptAt(frA, latA - halfLW, 0.026), ptAt(frA, latA + halfLW, 0.026), ptAt(frB, latB + halfLW, 0.026), ptAt(frB, latB - halfLW, 0.026));
      }
    }

    const lanePlane = new THREE.PlaneGeometry();
    addInstances(group, lanePlane, pitWorkMat, apron, false, true, 32);
    addInstances(group, lanePlane, whiteDashMat, dashes, false, false, 32);
    if (pitEntryLinePos.length > 0) {
      const entryLineGeo = new THREE.BufferGeometry();
      entryLineGeo.setAttribute('position', new THREE.Float32BufferAttribute(pitEntryLinePos, 3));
      entryLineGeo.computeVertexNormals();
      group.add(new THREE.Mesh(entryLineGeo, pitEntryGlowMat));
    }
    if (pitExitLinePos.length > 0) {
      const exitLineGeo = new THREE.BufferGeometry();
      exitLineGeo.setAttribute('position', new THREE.Float32BufferAttribute(pitExitLinePos, 3));
      exitLineGeo.computeVertexNormals();
      group.add(new THREE.Mesh(exitLineGeo, pitExitGlowMat));
    }

    const pitDeckGeo = new THREE.BufferGeometry();
    pitDeckGeo.setAttribute('position', new THREE.Float32BufferAttribute(pitDeckPos, 3));
    const pitDeckUV = new Float32Array((pitDeckPos.length / 3) * 2);
    for (let i = 0; i < pitDeckPos.length; i += 3) {
      pitDeckUV[(i / 3) * 2] = pitDeckPos[i] * 0.25;
      pitDeckUV[(i / 3) * 2 + 1] = pitDeckPos[i + 2] * 0.25;
    }
    pitDeckGeo.setAttribute('uv', new THREE.BufferAttribute(pitDeckUV, 2));
    pitDeckGeo.computeVertexNormals();
    const pitDeckMesh = new THREE.Mesh(pitDeckGeo, pitAsphaltMat);
    pitDeckMesh.receiveShadow = true;
    group.add(pitDeckMesh);

    const pitWallGeo = new THREE.BufferGeometry();
    pitWallGeo.setAttribute('position', new THREE.Float32BufferAttribute(pitWallPos, 3));
    const pitWallUV = new Float32Array((pitWallPos.length / 3) * 2);
    for (let i = 0; i < pitWallPos.length; i += 3) {
      pitWallUV[(i / 3) * 2] = pitWallPos[i] * 0.45;
      pitWallUV[(i / 3) * 2 + 1] = pitWallPos[i + 1] * 0.45;
    }
    pitWallGeo.setAttribute('uv', new THREE.BufferAttribute(pitWallUV, 2));
    pitWallGeo.computeVertexNormals();
    const pitWallMesh = new THREE.Mesh(pitWallGeo, pitWallMat);
    pitWallMesh.castShadow = true;
    pitWallMesh.receiveShadow = true;
    group.add(pitWallMesh);

    const pitCapGeo = new THREE.BufferGeometry();
    pitCapGeo.setAttribute('position', new THREE.Float32BufferAttribute(pitWallCapPos, 3));
    pitCapGeo.computeVertexNormals();
    group.add(new THREE.Mesh(pitCapGeo, brushedAluMat));

    // Sleek PIT IN & PIT OUT architectural portal arches spanning the Pit Lane
    for (const [portalS, glowMat] of [[pz.laneStart + 0.5, pitEntryGlowMat], [pz.laneEnd - 0.5, pitExitGlowMat]]) {
      const pFr = spline.sample(portalS);
      const pMainHW = hw * (pFr.widthMult || 1.0);
      const pQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(pFr.T, pFr.U, pFr.R));
      const portal = new THREE.Group();
      portal.position.copy(pFr.pos).addScaledVector(pFr.R, pMainHW + pz.totalWidth * 0.5);
      portal.quaternion.copy(pQ);
      const archH = 3.65;
      const halfSpan = pz.totalWidth * 0.5;
      const pL = new THREE.Mesh(new THREE.BoxGeometry(0.22, archH, 0.22), carbonFrameMat);
      pL.position.set(0, archH * 0.5, -halfSpan + 0.14);
      const pR = new THREE.Mesh(new THREE.BoxGeometry(0.22, archH, 0.22), carbonFrameMat);
      pR.position.set(0, archH * 0.5, halfSpan + 0.08);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.28, pz.totalWidth + 0.3), carbonFrameMat);
      beam.position.set(0, archH, 0);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.06, pz.totalWidth + 0.1), brushedAluMat);
      trim.position.set(0, archH + 0.16, 0);
      const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, pz.totalWidth - 0.4), glowMat);
      ledStrip.position.set(0, archH - 0.15, 0);
      portal.add(pL, pR, beam, trim, ledStrip);
      group.add(portal);
    }

    // Shared small geometries for exquisite pit-box & P-room details
    const spareTireGeo = new THREE.TorusGeometry(0.22, 0.095, 10, 20);
    const ledLensGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.032, 12);
    // Build ONE exquisite Pit Box + Full-Width 2-Story P-Room Garage per active car!
    const pRoomPitch = 10.2;
    const pRoomDepth = 6.4;
    const gFloorH = 3.55;
    const vipFloorH = 2.65;

    for (const bx of pz.boxes) {
      const boxFr = spline.sample(bx.centerS);
      const boxMainHW = hw * (boxFr.widthMult || 1.0);
      const boxCenterR = boxMainHW + pz.boxLaneOffset;
      const boxQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(boxFr.T, boxFr.U, boxFr.R));

      // 车队专属晶体清漆材质 — 与车身表面 100% 统一的高光泽镜面清漆质感！
      const teamCrystalMat = new THREE.MeshPhysicalMaterial({
        color: bx.paintColor,
        metalness: 0.12,
        roughness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.015,
        reflectivity: 1.0,
        envMapIntensity: 2.35,
      });

      const bayGroup = new THREE.Group();
      bayGroup.name = 'PitBay-' + bx.carIdx;
      bayGroup.position.copy(boxFr.pos).addScaledVector(boxFr.R, boxCenterR);
      bayGroup.quaternion.copy(boxQ);

      const boxW = 2.38;
      const boxL = bx.boxLen;

      // 1) Painted-Asphalt Pit Box Stencil Decal (blends right onto tarmac — ZERO floating solid plastic slab!)
      const boxDecalTex = createPitBoxDecalTex(bx.name);
      const boxDecalMat = new THREE.MeshStandardMaterial({
        map: boxDecalTex,
        transparent: true,
        roughness: 0.88,
        metalness: 0.02,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const boxDecal = new THREE.Mesh(new THREE.PlaneGeometry(boxL, boxW), boxDecalMat);
      boxDecal.position.set(0, 0.024, 0);
      boxDecal.rotation.set(-Math.PI / 2, 0, Math.PI);
      bayGroup.add(boxDecal);

      // Night Mode subtle localized pit-bay floor light pool (illuminated by overhead gantry work light + garage door!)
      const pitPoolMat = new THREE.MeshBasicMaterial({
        map: pitTex.lightPoolTex,
        color: new THREE.Color(0xfff5e4),
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const pitPool = new THREE.Mesh(new THREE.PlaneGeometry(7.8, 5.4), pitPoolMat);
      pitPool.position.set(0, 0.032, 0.65);
      pitPool.rotation.x = -Math.PI / 2;
      bayGroup.add(pitPool);

      // 2) Exquisite Overhead Pit Gantry anchored cleanly right onto the P-Room front façade (zero wall blocking garage!)
      const pFrontZ = boxW * 0.5 + 0.24; // Flush with Working Lane outer edge — ZERO gap between Pit Lane & P-Room!
      const pCenterZ = pFrontZ + pRoomDepth * 0.5;
      const bayW = pRoomPitch - 0.08;
      const doorW = bayW - 1.9; // Wide-open F1 garage bay doorway!
      const pillarW = (bayW - doorW) * 0.5;
      const pierOffX = bayW * 0.5 - pillarW * 0.5;

      // Overhead cantilevered gantry mounted straight out from the P-Room fascia above the open garage!
      const boomLen = boxW + 0.58;
      const boomZ = pFrontZ - boomLen * 0.5 + 0.16;
      const boomCore = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.22, boomLen), carbonFrameMat);
      boomCore.position.set(0, 3.26, boomZ);
      boomCore.castShadow = true;
      const boomTopTrim = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, boomLen + 0.04), brushedAluMat);
      boomTopTrim.position.set(0, 3.39, boomZ);
      // Team-color crystal clearcoat fascia bar on overhead boom (matches car body!)
      const boomTeamBar = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.16, boomLen - 0.12), teamCrystalMat);
      boomTeamBar.position.set(0, 3.26, boomZ);

      // Le Mans / F1 3-puck recessed LED downlights + linear work strip underneath the gantry boom!
      const underLightMat = new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        emissive: new THREE.Color(0xfff6e5),
        emissiveIntensity: 0.25,
        roughness: 0.2,
      });
      const underLight = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.035, boomLen - 0.65), underLightMat);
      underLight.position.set(0, 3.14, boomZ);
      for (const lz of [-0.65, 0.0, 0.65]) {
        const puck = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.03, 10), underLightMat);
        puck.position.set(0, 3.13, lz);
        bayGroup.add(puck);
      }

      // LIVE Pit-Stop Traffic Light Pod (Red = servicing, Amber pulse = boxing, Green = release!)
      const podZ = -boxW * 0.5 + 0.06;
      const lightPod = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.54, 0.24), carbonFrameMat);
      lightPod.position.set(0.32, 2.96, podZ);
      const podRedMat = new THREE.MeshStandardMaterial({ color: 0x3b0a0a, emissive: new THREE.Color(0xff2222), emissiveIntensity: 0.06, roughness: 0.18 });
      const podAmberMat = new THREE.MeshStandardMaterial({ color: 0x3b2608, emissive: new THREE.Color(0xffaa00), emissiveIntensity: 0.06, roughness: 0.18 });
      const podGreenMat = new THREE.MeshStandardMaterial({ color: 0x0a3b18, emissive: new THREE.Color(0x22ff66), emissiveIntensity: 0.06, roughness: 0.18 });

      for (const [ly, lMat] of [[3.12, podRedMat], [2.96, podAmberMat], [2.80, podGreenMat]]) {
        const lens = new THREE.Mesh(ledLensGeo, lMat);
        lens.rotation.z = Math.PI / 2;
        lens.position.set(0.21, ly, podZ);
        bayGroup.add(lens);
      }

      // 3) Spare Tires + Telemetry Console tucked neatly beside the garage doorway piers (never blocking garage!)
      const rackPost = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.85, 8), brushedAluMat);
      rackPost.position.set(-pierOffX + 0.55, 0.42, pFrontZ + 0.45);
      for (let ti = 0; ti < 3; ti++) {
        const st = new THREE.Mesh(spareTireGeo, spareTireMat);
        st.rotation.x = Math.PI / 2;
        st.position.set(-pierOffX + 0.55, 0.14 + ti * 0.21, pFrontZ + 0.45);
        bayGroup.add(st);
      }
      const consolePost = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.94, 0.11), brushedAluMat);
      consolePost.position.set(pierOffX - 0.55, 0.47, pFrontZ + 0.35);
      const consoleHead = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.30, 0.10), carbonFrameMat);
      consoleHead.position.set(pierOffX - 0.55, 1.00, pFrontZ + 0.31);
      consoleHead.rotation.x = -0.35;
      const consoleScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.22), screenGlowMat);
      consoleScreen.position.set(pierOffX - 0.55, 1.01, pFrontZ + 0.255);
      consoleScreen.rotation.x = -0.35;
      consoleScreen.rotation.y = Math.PI;
      bayGroup.add(rackPost, consolePost, consoleHead, consoleScreen);

      // 4) FULL 2-STORY PHOTOREALISTIC P-ROOM PIT BUILDING (P房) SEAMLESSLY CONNECTED TO PIT LANE!
      // Continuous seamless epoxy floor overlapping slightly under the pit deck so there is ZERO crack/gap!
      const gFloor = new THREE.Mesh(new THREE.BoxGeometry(bayW + 0.12, 0.18, pRoomDepth + 0.4), pRoomGarageFloorMat);
      gFloor.position.set(0, -0.075, pCenterZ - 0.18);
      gFloor.receiveShadow = true;

      const roofY = gFloorH + 0.52 + vipFloorH;
      const gSolidBack = new THREE.Mesh(new THREE.BoxGeometry(bayW + 0.12, roofY, 0.26), pRoomWallMat);
      gSolidBack.position.set(0, roofY * 0.5, pFrontZ + pRoomDepth - 0.12);
      gSolidBack.castShadow = true;

      const gDivL = new THREE.Mesh(new THREE.BoxGeometry(0.28, gFloorH, pRoomDepth), pRoomWallMat);
      gDivL.position.set(-bayW * 0.5 + 0.14, gFloorH * 0.5, pCenterZ);
      const gDivR = new THREE.Mesh(new THREE.BoxGeometry(0.28, gFloorH, pRoomDepth), pRoomWallMat);
      gDivR.position.set(bayW * 0.5 - 0.14, gFloorH * 0.5, pCenterZ);

      // Front architectural piers + Le Mans miniature architectural wall-wash sconces!
      const pierL = new THREE.Mesh(new THREE.BoxGeometry(pillarW, gFloorH, 0.52), pRoomWallMat);
      pierL.position.set(-pierOffX, gFloorH * 0.5, pFrontZ + 0.18);
      pierL.castShadow = true;
      const pierR = new THREE.Mesh(new THREE.BoxGeometry(pillarW, gFloorH, 0.52), pRoomWallMat);
      pierR.position.set(pierOffX, gFloorH * 0.5, pFrontZ + 0.18);
      pierR.castShadow = true;

      // Miniature Le Mans pier wall-wash LED sconces (warm subtle down-wash on each pier at night!)
      const sconceMat = new THREE.MeshStandardMaterial({
        color: 0xffe4b5,
        emissive: new THREE.Color(0xffd28a),
        emissiveIntensity: 0.15,
        roughness: 0.25,
      });
      nightPitGlows.push({ mat: sconceMat, dayIntensity: 0.15, nightIntensity: 1.65 });
      for (const sx of [-pierOffX, pierOffX]) {
        const scBody = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.10), carbonFrameMat);
        scBody.position.set(sx, 1.85, pFrontZ - 0.11);
        const scLens = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.08), sconceMat);
        scLens.position.set(sx, 1.79, pFrontZ - 0.11);
        scLens.rotation.x = Math.PI / 2;
        bayGroup.add(scBody, scLens);
      }

      // Garage interior overhead cool-white LED ceiling panel (spills crisp Le Mans light straight out of the open garage!)
      const gCeilLight = new THREE.Mesh(new THREE.PlaneGeometry(doorW - 0.8, 1.6), garageCeilingLightMat);
      gCeilLight.position.set(0, gFloorH - 0.10, pFrontZ + pRoomDepth * 0.36);
      gCeilLight.rotation.x = Math.PI / 2;

      // Mid-level architectural slab + Team-Color Crystal Clearcoat Fascia Header + Team Signboard!
      const midSlab = new THREE.Mesh(new THREE.BoxGeometry(bayW + 0.14, 0.52, pRoomDepth + 1.1), pRoomWallMat);
      midSlab.position.set(0, gFloorH + 0.26, pCenterZ - 0.52);
      midSlab.castShadow = true;

      const fasciaTeam = new THREE.Mesh(new THREE.BoxGeometry(bayW - 0.16, 0.34, 0.12), teamCrystalMat);
      fasciaTeam.position.set(0, gFloorH + 0.26, pFrontZ - 1.08);
      const fasciaTrim = new THREE.Mesh(new THREE.BoxGeometry(bayW + 0.14, 0.07, 0.16), brushedAluMat);
      fasciaTrim.position.set(0, gFloorH + 0.52, pFrontZ - 1.06);

      // Replace only the identity maps when the driver fits a new car.
      const signTex = baySign(bx);
      const signMat = new THREE.MeshStandardMaterial({
        map: signTex,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: signTex,
        emissiveIntensity: 0.28,
        roughness: 0.84,
      });
      nightPitGlows.push({ mat: signMat, dayIntensity: 0.28, nightIntensity: 0.96 });
      const signBoard = new THREE.Mesh(new THREE.PlaneGeometry(4.68, 0.78), signMat);
      signBoard.position.set(0, gFloorH + 0.26, pFrontZ - 1.15);
      signBoard.rotation.y = Math.PI;

      const signFrame = new THREE.Mesh(new THREE.BoxGeometry(4.76, .86, .09), carbonFrameMat);
      signFrame.position.set(0, gFloorH + .26, pFrontZ - 1.10);
      bayGroup.add(signFrame);
      const updateScreen = buildPitSuite(bayGroup, suiteKit, {
        bay: bx,
        width: bayW, depth: pRoomDepth, front: pFrontZ, floor: gFloorH + .52, height: vipFloorH, garageHeight: gFloorH,
        first: bx.slot === 0, last: bx.slot === pz.boxes.length - 1,
      }, {
        metal: brushedAluMat, carbon: carbonFrameMat, team: teamCrystalMat,
        cool: garageCeilingLightMat, wall: pRoomWallMat,
      });

      const roofSlab = new THREE.Mesh(new THREE.BoxGeometry(bayW + 0.14, 0.36, pRoomDepth + 1.6), carbonFrameMat);
      roofSlab.position.set(0, roofY + 0.18, pCenterZ - 0.72);
      roofSlab.castShadow = true;
      const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(bayW + 0.16, 0.08, 0.14), brushedAluMat);
      roofTrim.position.set(0, roofY + 0.34, pFrontZ - 1.52);

      bayGroup.add(
        boomCore, boomTopTrim, boomTeamBar, underLight, lightPod,
        gFloor, gSolidBack, gDivL, gDivR, pierL, pierR, gCeilLight,
        midSlab, fasciaTeam, fasciaTrim, signBoard, roofSlab, roofTrim
      );
      group.add(bayGroup);

      pitBayControllers.push({
        carIdx: bx.carIdx,
        updateScreen,
        setIdentity(car) {
          Object.assign(bx, car);
          teamCrystalMat.color.setHex(bx.paintColor);
          signMat.map.dispose();
          signMat.map = signMat.emissiveMap = baySign(bx);
          boxDecalMat.map.dispose();
          boxDecalMat.map = createPitBoxDecalTex(bx.name);
        },
        podRedMat,
        podAmberMat,
        podGreenMat,
        rig: createServiceRig(bayGroup),
        underLightMat,
        pitPoolMat,
      });
    }

    // 2 permanent soft Le Mans Night Pit-Apron PointLights (always visible=true, intensity toggled 0/28 -> ZERO shader recompile hitch!)
    for (const frac of [0.28, 0.72]) {
      const lS = pz.laneStart + (pz.laneEnd - pz.laneStart) * frac;
      const lFr = spline.sample(lS);
      const lHW = hw * (lFr.widthMult || 1.0);
      const pl = new THREE.PointLight(0xf6f0e4, 0, 34, 1.8);
      pl.position.copy(lFr.pos)
        .addScaledVector(lFr.R, lHW + pz.boxLaneOffset)
        .addScaledVector(lFr.U, 3.6);
      group.add(pl);
      nightPitLights.push(pl);
    }
  }

  if(spline.pitZone)buildPit(pitGroup);

  function updateRoster(cars,isNight,replaceDeck=true){
    if(!spline.pitZone)return;
    if(replaceDeck) setFixed(false);
    for(const bay of pitBayControllers)bay.rig.restore();
    disposeMeshes(pitGroup);
    pitGroup.clear();
    nightPitLights.length=nightPitGlows.length=pitBayControllers.length=0;
    Object.assign(spline.pitZone,pitLayout(spline.length,cars));
    updateOpenings();
    if(replaceDeck)installDeck(physPosArr);
    buildPit(pitGroup);
    if(replaceDeck && !transition) setFixed(true);
    setNightMode(isNight);
  }
  function installDeck(vertices){
    const v=new THREE.Vector3();
    for(const [i,{s,R,base,mult}] of pitEdge){
      v.copy(base).addScaledVector(R,spline.getPitExtraWidth(s)+(hw-originalHW)*mult).toArray(vertices,i);
    }
    // Keep the original collider handle used by suspension raycasts.
    if(vertices!==physPosArr)physPosArr.set(vertices);
    trackCollider.setShape(new RAPIER.TriMesh(physPosArr,physIdxArr,triFlags));
  }

  // --- Scheme B (Upgraded): REAL 3D CNC Machined Brushed Titanium Rail + Real 3D Slim Fiber-Optic Pipes! ---
  if (spline.boostZones && spline.boostZones.length > 0) {
    boostFiberTexRef = pitTex.boostFiberTex;

    // 1) TRUE OPAQUE MACHINED BRUSHED TITANIUM METAL (metalness 0.96, real 45° 3D chamfer bevels catching sunlight & HDRI!)
    const titaniumMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(0xd2dae4),
      map: pitTex.aluTex,
      roughnessMap: pitTex.aluTex,
      bumpMap: pitTex.aluTex,
      bumpScale: 0.014,
      metalness: 0.96,          // 纯正拉丝钛金属光泽（绝不是贴图塑料感！）
      roughness: 0.28,
      clearcoat: 0.28,
      clearcoatRoughness: 0.14,
      envMapIntensity: 2.35,    // 在阳光与夜间路灯下呈现锐利的金属拉丝高光！
    });

    // 2) Flanking ultra-slim glowing ice-white fiber-optic light strips
    const boostFiberMat = new THREE.MeshBasicMaterial({
      map: pitTex.boostFiberTex,
      color: new THREE.Color(0xeef8ff),
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });

    // Build REAL 3D Beveled Billet Titanium Plate (5 vertices across: outer base -> 45° bevel -> flat machined crown -> 45° bevel -> outer base)
    const metalOffset=[],fiberOffset=[];
    const mPos = [];
    const mUV = [];
    const mIdx = [];
    let mBase = 0;

    // Build separate flanking 3D fiber-optic strip ribbon
    const fPos = [];
    const fUV = [];
    const fIdx = [];
    let fBase = 0;

    for (const bz of spline.boostZones) {
      const step = 0.5;
      const nSteps = Math.max(4, Math.ceil((bz.b - bz.a) / step));
      const dsPad = (bz.b - bz.a) / nSteps;
      let bounds = new THREE.Box3();
      for (let i = 0; i <= nSteps; i++) {
        const sCur = bz.a + i * dsPad;
        const fr = spline.sample(sCur);
        const locHW = hw * (fr.widthMult || 1.0);
        const scale=(fr.widthMult||1)*.34;
        for(const side of [-1,-1,0,1,1])metalOffset.push(side*scale*fr.R.x,side*scale*fr.R.y,side*scale*fr.R.z);
        for(const side of [-1,0,1])fiberOffset.push(side*scale*fr.R.x,side*scale*fr.R.y,side*scale*fr.R.z);
        const railHW = locHW * 0.34;   // Sleek central machined titanium plate
        const bevelW = 0.11;
        const hBase = 0.006;
        const hTop = 0.046;            // Real 4cm machined metallic bevel height catching grazing light!

        const p0 = fr.pos.clone().addScaledVector(fr.R, -railHW).addScaledVector(fr.U, hBase);
        const p1 = fr.pos.clone().addScaledVector(fr.R, -railHW + bevelW).addScaledVector(fr.U, hTop);
        const p2 = fr.pos.clone().addScaledVector(fr.U, hTop + 0.002);
        const p3 = fr.pos.clone().addScaledVector(fr.R,  railHW - bevelW).addScaledVector(fr.U, hTop);
        const p4 = fr.pos.clone().addScaledVector(fr.R,  railHW).addScaledVector(fr.U, hBase);
        const uM = (sCur - bz.a) * 0.45;

        mPos.push(
          p0.x, p0.y, p0.z,
          p1.x, p1.y, p1.z,
          p2.x, p2.y, p2.z,
          p3.x, p3.y, p3.z,
          p4.x, p4.y, p4.z
        );
        mUV.push(uM, 0.0, uM, 0.18, uM, 0.5, uM, 0.82, uM, 1.0);

        if (i < nSteps) {
          const r0 = mBase + i * 5;
          const r1 = mBase + (i + 1) * 5;
          for (let q = 0; q < 4; q++) {
            mIdx.push(r0 + q, r0 + q + 1, r1 + q + 1, r0 + q, r1 + q + 1, r1 + q);
          }
        }

        // Flanking ultra-slim fiber-optic strip ribbon just outside the titanium plate
        const fiberHW = railHW + 0.24;
        const liftF = 0.036;
        const fL = fr.pos.clone().addScaledVector(fr.R, -fiberHW).addScaledVector(fr.U, liftF);
        const fC = fr.pos.clone().addScaledVector(fr.U, liftF + 0.012);
        const fR = fr.pos.clone().addScaledVector(fr.R,  fiberHW).addScaledVector(fr.U, liftF);
        // Only keep an idle timer if a moving strip can be in view. Include
        // both ends of every section so a bend cannot lose its animation.
        bounds.expandByPoint(fL).expandByPoint(fC).expandByPoint(fR);
        if (i === nSteps || (i > 0 && i % 16 === 0)) {
          pulseBounds.push(bounds.expandByScalar(0.01));
          bounds = new THREE.Box3().expandByPoint(fL).expandByPoint(fC).expandByPoint(fR);
        }
        const uF = (sCur - bz.a) / 5.5;
        fPos.push(fL.x, fL.y, fL.z, fC.x, fC.y, fC.z, fR.x, fR.y, fR.z);
        fUV.push(uF, 0.0, uF, 0.5, uF, 1.0);

        if (i < nSteps) {
          const r0 = fBase + i * 3;
          const r1 = fBase + (i + 1) * 3;
          fIdx.push(r0, r0 + 1, r1 + 1, r0, r1 + 1, r1);
          fIdx.push(r0 + 1, r0 + 2, r1 + 2, r0 + 1, r1 + 2, r1 + 1);
        }
      }
      mBase += (nSteps + 1) * 5;
      fBase += (nSteps + 1) * 3;
    }

    const metalGeo = new THREE.BufferGeometry();
    metalGeo.setAttribute('position', new THREE.Float32BufferAttribute(mPos, 3));
    metalGeo.setAttribute('uv', new THREE.Float32BufferAttribute(mUV, 2));
    metalGeo.setIndex(mIdx);
    metalGeo.computeVertexNormals();
    const metalMesh = new THREE.Mesh(metalGeo, titaniumMat);
    metalMesh.receiveShadow = true;
    metalMesh.castShadow = true;
    group.add(metalMesh);

    const fiberGeo = new THREE.BufferGeometry();
    fiberGeo.setAttribute('position', new THREE.Float32BufferAttribute(fPos, 3));
    fiberGeo.setAttribute('uv', new THREE.Float32BufferAttribute(fUV, 2));
    fiberGeo.setIndex(fIdx);
    fiberGeo.computeVertexNormals();
    const fiberMesh = new THREE.Mesh(fiberGeo, boostFiberMat);
    fiberMesh.renderOrder = 4;
    group.add(fiberMesh);
    for(const bounds of pulseBounds)bounds.expandByScalar(1);
    for(const [geo,dir] of [[metalGeo,metalOffset],[fiberGeo,fiberOffset]]){
      const attr=geo.attributes.position,base=attr.array.slice();
      const offsets=new Float32Array(dir);
      geo.computeBoundingSphere();
      geo.boundingSphere.radius+=1;
      attachments.push((delta,done)=>{
        offsetVertices(attr.array,base,offsets,delta);
        attr.needsUpdate=true;
        if(done)geo.computeVertexNormals();
      });
    }
  }

  // --- Finish Line Checkered Strip (+ Rubberized Arrestor Parking Zone & End Wall for Point-to-Point Tracks) ---
  {
    const finFr = spline.sample(spline.isLoop ? 0 : spline.finishS);
    const finHW = hw * (finFr.widthMult || 1.0);
    const basis = new THREE.Matrix4().makeBasis(finFr.T, finFr.U, finFr.R);
    const finQuat = new THREE.Quaternion().setFromRotationMatrix(basis);

    // 1) Checkered start/finish line strip on road deck
    const chkC = document.createElement('canvas');
    chkC.width = 128; chkC.height = 256;
    const chkCtx = chkC.getContext('2d');
    const sq = 32;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 4; c++) {
        chkCtx.fillStyle = (r + c) % 2 === 0 ? '#181a20' : '#f6f7f9';
        chkCtx.fillRect(c * sq, r * sq, sq, sq);
      }
    }
    const chkTex = new THREE.CanvasTexture(chkC);
    chkTex.wrapS = THREE.RepeatWrapping;
    chkTex.wrapT = THREE.RepeatWrapping;
    chkTex.repeat.set(1, Math.max(2, Math.round((finHW * 2) / 1.2)));
    const chkMat = new THREE.MeshStandardMaterial({ map: chkTex, roughness: 0.72, metalness: 0.05 });
    const chkMesh = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.026, finHW * 1.96), chkMat);
    chkMesh.position.copy(finFr.pos).addScaledVector(finFr.U, 0.016);
    chkMesh.quaternion.copy(finQuat);
    chkMesh.receiveShadow = true;
    group.add(chkMesh);
    attachments.push(delta=>{
      chkMesh.scale.z=(originalHW+delta)/originalHW;
      chkTex.repeat.y=Math.max(2,Math.round(finHW*chkMesh.scale.z*2/1.2));
    });

    if (!spline.isLoop) {
      // 2) Dark rubberized arrestor parking bay floor (finishS + 1.0m -> finishS + 32.5m)
      const bayLen = 31.5;
      const bayMid = spline.sample(spline.finishS + 1.0 + bayLen * 0.5);
      const bayMat = new THREE.MeshStandardMaterial({ color: 0x2a2d35, roughness: 0.92, metalness: 0.05 });
      const bayMesh = new THREE.Mesh(new THREE.BoxGeometry(bayLen, 0.02, finHW * 1.94), bayMat);
      bayMesh.position.copy(bayMid.pos).addScaledVector(bayMid.U, 0.012);
      bayMesh.quaternion.copy(finQuat);
      bayMesh.receiveShadow = true;
      group.add(bayMesh);

      // 3) Padded hazard arrestor end-wall (visual + Rapier3D solid zero-bounce collider!)
      const endFr = spline.sample(spline.length - 1.2);
      const wallH = Math.max(1.5, railH + 0.95);
      const wallThick = 1.4;
      const hazC = document.createElement('canvas');
      hazC.width = 256; hazC.height = 128;
      const hazCtx = hazC.getContext('2d');
      hazCtx.fillStyle = '#f5b82e';
      hazCtx.fillRect(0, 0, 256, 128);
      hazCtx.fillStyle = '#1b1d24';
      for (let x = -128; x < 384; x += 48) {
        hazCtx.beginPath();
        hazCtx.moveTo(x, 128); hazCtx.lineTo(x + 24, 128);
        hazCtx.lineTo(x + 72, 0); hazCtx.lineTo(x + 48, 0);
        hazCtx.closePath(); hazCtx.fill();
      }
      const hazTex = new THREE.CanvasTexture(hazC);
      hazTex.wrapS = THREE.RepeatWrapping;
      const endWallMat = new THREE.MeshStandardMaterial({ map: hazTex, roughness: 0.78, metalness: 0.08 });
      const endWallMesh = new THREE.Mesh(new THREE.BoxGeometry(wallThick, wallH, outHW * 2), endWallMat);
      const endWallPos = endFr.pos.clone().addScaledVector(endFr.U, wallH * 0.5 - 0.05);
      endWallMesh.position.copy(endWallPos);
      endWallMesh.quaternion.copy(finQuat);
      endWallMesh.castShadow = true;
      endWallMesh.receiveShadow = true;
      group.add(endWallMesh);

      const endCollider=world.createCollider(
        RAPIER.ColliderDesc.cuboid(wallThick * 0.5, wallH * 0.5, outHW)
          .setTranslation(endWallPos.x, endWallPos.y, endWallPos.z)
          .setRotation({ x: finQuat.x, y: finQuat.y, z: finQuat.z, w: finQuat.w })
          .setFriction(0.85)
          .setRestitution(0.0),
        fixedBody
      );
      attachments.push((delta,done)=>{
        bayMesh.scale.z=(originalHW+delta)/originalHW;
        endWallMesh.scale.z=(outHW+delta)/outHW;
        if(done)endCollider.setShape(new RAPIER.Cuboid(wallThick*.5,wallH*.5,outHW+delta));
      });
    }
  }

  // Build Dense Architectural Metropolis around the `vegas` / `tokyo` circuits!
  let city=retainedCity;
  function mountCity(){
    if(!city){
      const root=new THREE.Group(),glows=[];
      const build=trackId==='vegas'?buildLasVegasMetropolis:buildTokyoMetropolis;
      city={root,glows,model:build(root,spline,hw,glows)};
    }
    city.model.resize(hw);
    group.add(city.root);
  }

  if(cityTrack && !deferCity)mountCity();

  // Track scenery stays in world space. Only the two trains change their
  // object transforms. Fountain/tooling animations update instance buffers.
  let shadowLayout, servicing = false;
  function setFixed(fixed) {
    if (fixed) group.updateMatrixWorld(true);
    const movers = [];
    function visit(node) {
      if (node.userData.moves) { movers.push(node); return; }
      node.matrixAutoUpdate = node.matrixWorldAutoUpdate = !fixed;
      for (const child of node.children) visit(child);
    }
    visit(group);
    shadowLayout = {movers};
  }

  // The garage has no running physics steps. While the preview is moving,
  // prepare the matching Rapier mesh once and commit before launch.
  let displayed=hw,transition=null;
  const pitAxis=spline.pitZone?spline.sample(spline.length-43).R:null;
  function resize(width,cars,night){
    const next=width*CAR_WIDTH*.5;
    if(isEnergy)return;
    setFixed(false);
    hw=next;
    const change=transition={from:displayed,start:null,normals:null,details:false};
    prepareWidth();
    updateRoster(cars,night,false);
    solver.request(hw-originalHW,({physics,normals})=>{
      // Rapier owns the live world on the main thread. Install between
      // frames while parked, without waiting for the last animation frame.
      installDeck(physics);
      change.normals=normals;
    });
    drawWidth(0);
  }
  function drawWidth(t){
    const job=transition;
    if(!job)return;
    const done=t>=1;
    displayed=job.from+(hw-job.from)*t;
    const delta=displayed-originalHW;
    offsetVertices(posArr,seed.positions,seed.offsets,delta);
    trackGeo.attributes.position.needsUpdate=true;
    for(const update of attachments)update(delta,done);
    if(pitAxis)pitGroup.position.copy(pitAxis).multiplyScalar(displayed-hw);
    if(t>=.5&&!job.details){
      city?.model.resize(hw);
      job.details=true;
    }
    if(done){
      solver.finish();
      normArr.set(job.normals);
      trackGeo.attributes.normal.needsUpdate=true;
      const uv=trackGeo.attributes.uv;
      for(let i=0;i<uvDelta.length;i++)uv.array[2*i+1]=uvBase[2*i+1]+uvDelta[i]*delta;
      uv.needsUpdate=true;
      transition=null;
      setFixed(true);
    }
  }
  scene.add(group);
  if(!deferCity)setFixed(true);

  let dynClock = 0;

  function setNightMode(isNight) {
    const on = !!isNight;
    if (cityTrack) trackMat.emissive.setHex(on ? 0x712800 : 0);
    for (const g of city ? nightPitGlows.concat(city.glows) : nightPitGlows) {
      if (g.isOpacity) g.mat.opacity = on ? g.nightIntensity : g.dayIntensity;
      else g.mat.emissiveIntensity = on ? g.nightIntensity : g.dayIntensity;
    }
    for (let i = 0; i < nightPitLights.length; i++) {
      nightPitLights[i].intensity = on ? 28.0 : 0.0;
    }
    for (let i = 0; i < pitBayControllers.length; i++) {
      const b = pitBayControllers[i];
      b.underLightMat.emissiveIntensity = on ? 1.15 : 0.25;
      b.pitPoolMat.opacity = on ? 0.52 : 0.0;
    }
  }

  function updateDynamics(dt, carEntities, isNight, director) {
    servicing = false;
    dynClock += dt;
    city?.model.updateDynamics(dt,isNight);
    // 1) Scheme B ultra-slim fiber-optic pulse flow along the embedded titanium boost rail
    if (boostFiberTexRef) {
      boostFiberTexRef.offset.x = (boostFiberTexRef.offset.x - dt * 0.72) % 1.0;
    }
    // 2) Live Pit-Stop Traffic Light Pods, Automated Service & Dynamic Pit-Bay Illumination!
    for (let i = 0; i < pitBayControllers.length; i++) {
      const b = pitBayControllers[i];
      const ent = carEntities && carEntities[b.carIdx];
      const preview = director?.previewCar === b.carIdx;
      const pState = preview ? 'stopping' : ent?.getPitState?.() || 'none';
      const inService = director && ent?.rootGroup?.visible && pState === 'stopping' && (preview || ent.pitRemaining > 0);
      if (inService) {
        servicing = true;
        const shot = director.service(b.carIdx, b.rig.bay, ent, preview);
        b.rig.draw(ent, shot);
      } else b.rig.park();
      const pReq = ent && ent.isPitRequested ? ent.isPitRequested() : false;

      let redI = 0.05;
      let ambI = 0.05;
      let grnI = 0.05;
      let bayBoost = 0.0;
      let screenState = 'READY';

      if (pState === 'stopping') {
        screenState = 'SERVICE';
        redI = 2.4;
        bayBoost = 1.0;
      } else if (pState === 'pulling_out' || pState === 'exiting') {
        screenState = 'RELEASE';
        grnI = 2.5;
        bayBoost = 0.75;
      } else if (pState === 'entering' || pState === 'in_pit' || pState === 'pulling_in') {
        screenState = 'INBOUND';
        ambI = 0.55 + 1.55 * (0.5 + 0.5 * Math.sin(dynClock * 10.5));
        bayBoost = 0.65;
      } else if (pReq) {
        screenState = 'INBOUND';
        ambI = 0.25 + 0.85 * (0.5 + 0.5 * Math.sin(dynClock * 5.2));
        bayBoost = 0.25;
      }

      b.updateScreen(ent, screenState);
      b.podRedMat.emissiveIntensity = redI;
      b.podAmberMat.emissiveIntensity = ambI;
      b.podGreenMat.emissiveIntensity = grnI;

      // Gently boost pit-bay work light & floor pool when this car is actively pitting
      const baseWork = isNight ? 1.10 : 0.25;
      b.underLightMat.emissiveIntensity = baseWork + bayBoost * (isNight ? 0.65 : 0.45);
      b.pitPoolMat.opacity = isNight ? (0.38 + bayBoost * 0.28) : (bayBoost * 0.14);
    }
  }

  return {
    spline,
    lanes,
    get hw(){return hw},
    prepareWidth,resize,
    finishCity(night){
      if(!deferCity)return;
      if(cityTrack)mountCity();
      deferCity=false;
      setNightMode(night);
      setFixed(true);
    },
    get shadowLayout(){return shadowLayout},
    get servicing(){return servicing},
    get resizing(){return !!transition},
    finishWidth(){drawWidth(1)},
    advanceWidth(now){
      transition.start??=now;
      const t=Math.min(1,Math.max(0,(now-transition.start)/300));
      const eased=t*t*(3-2*t);
      drawWidth(eased);
      return eased;
    },
    railH,
    floorY,
    group,
    fixedBody,
    trackCollider,
    setNightMode,updateRoster,
    takeCity(){
      if(city)setFixed(false);
      const retained=city;
      retained?.root.removeFromParent();
      city=null;
      return retained;
    },
    updatePitCar(car) {
      pitBayControllers.find(bay => bay.carIdx === car.idx)?.setIdentity(car);
    },
    updateDynamics,
    hasIdleAnimation(camera, cars) {
      if (city) return true;
      if (pitBayControllers.some(b => cars[b.carIdx]?.isPitRequested())) return true;
      if (!pulseBounds.length) return false;
      frustum.setFromProjectionMatrix(projectionView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      return pulseBounds.some(box => frustum.intersectsBox(box));
    },
    restoreServicePoses() {
      for (const b of pitBayControllers) b.rig.restore();
    },
    dispose() {
      solver?.dispose();
      scene.remove(group);
      disposeMeshes(group);
      try {
        world.removeRigidBody(fixedBody);
      } catch {
        // ignore if WASM world was already freed or poisoned
      }
    },
  };
}

function disposeMeshes(group){
  const resources = new Set();
  group.traverse(child => {
    if (!child.isMesh) return;
    if (child.isInstancedMesh) child.dispose();
    resources.add(child.geometry);
    for (const mat of Array.isArray(child.material) ? child.material : [child.material]) {
      if (!mat || resources.has(mat)) continue;
      resources.add(mat);
      for (const map of Object.values(mat)) {
        if (map?.isTexture && !map._sharedCached && !map.isRenderTargetTexture) resources.add(map);
      }
    }
  });
  for (const resource of resources) resource.dispose();
}
