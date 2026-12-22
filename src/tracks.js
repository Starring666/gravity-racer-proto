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

  const roughTex = new THREE.CanvasTexture(roughC);
  roughTex.wrapS = THREE.RepeatWrapping;
  roughTex.wrapT = THREE.RepeatWrapping;
  roughTex.anisotropy = 8;

  const bumpTex = new THREE.CanvasTexture(bumpC);
  bumpTex.wrapS = THREE.RepeatWrapping;
  bumpTex.wrapT = THREE.RepeatWrapping;
  bumpTex.anisotropy = 8;

  _cachedTrackMicroTex = { colorTex, roughTex, bumpTex };
  return _cachedTrackMicroTex;
}

export const TRACK_META = {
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
  f1gravity: {
    name: 'F1重力五圈环道',
    desc: '600m 重力主导 5 圈闭环（无断崖！60m 垂直落差）：全段平缓坡顶重力俯冲 → 360° 大回环 → 宽窄渐变重力发夹与 S 弯 → 上坡加速带平顺爬升回山顶，跑满 5 圈自动刹停！',
  },
  silverstone: {
    name: '银石大奖赛赛道 (Silverstone GP)',
    desc: '800m 经典 F1 英国银石赛道立体复刻（62m 高低落差）：汉密尔顿直道 → Abbey/Farm/Village/The Loop → 惠灵顿直道 → Brooklands/Luffield → Copse → 传奇 Maggotts-Becketts-Chapel 连续高速 S 弯 → 机库直道单段爬坡加速 → Stowe/Vale/Club，70% 赛段纯重力奔跑！',
  },
};

export function buildTrackSpline(id, pitCars = null) {
  const isLoop = id === 'f1circuit' || id === 'f1gravity' || id === 'silverstone';
  const totalLaps = isLoop ? 5 : 1;
  const finishS = id === 'silverstone' ? 800 : isLoop ? 600 : id === 'mega2k' ? 2000 : id === 'coaster' ? 424 : 274;
  const parkLen = isLoop ? 0 : 34; // 非环道终点线后 34m 平直缓冲停车区
  const length = finishS + parkLen;
  const ds = 0.25; // 高精度 25cm 连续样条，彻底消除多边形折角与悬架法线跳变
  const n = Math.floor(length / ds);
  const pts = [];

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

  for (let i = 0; i <= n; i++) {
    const s = i * ds;
    let curvature = 0;
    let slope = 0;
    let pitch = null; // 仅在 360° 垂直大回环启用完整 0~2π 俯仰角（无万向锁！）
    let loopLatStep = 0;
    let bank = 0;
    let isGap = false;
    let widthMult = 1.0;

    if (id === 'silverstone') {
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

  // Exact C² 3D Closed-Loop Closure for f1circuit (0.000m seam error at s=600 -> s=0!)
  if (isLoop) {
    const dxErr = pts[n].pos.x - pts[0].pos.x;
    const dyErr = pts[n].pos.y - pts[0].pos.y;
    const dzErr = pts[n].pos.z - pts[0].pos.z;
    const wArr = new Float64Array(n + 1);
    let acc = 0;
    for (let i = 1; i <= n; i++) {
      const s = i * ds;
      if ((s >= 148 && s <= 308) || (s >= 350 && s <= 592)) {
        const u = (s - 148) / (592 - 148);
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
    // Recompute exact orthonormal (T, R, U) outside the 360° vertical loop so seam is 100% C¹ continuous!
    for (let i = 0; i <= n; i++) {
      const s = i * ds;
      if (s >= 82 && s <= 142) continue;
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
    const idx = Math.floor(clamped / ds) % n;
    const u = (clamped - idx * ds) / ds;
    const a = pts[idx];
    const b = pts[idx + 1];
    out.s = clamped;
    out.pos.lerpVectors(a.pos, b.pos, u);
    out.yaw = a.yaw + (b.yaw - a.yaw) * u;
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

  const boostZones = id === 'f1circuit'
    ? [
        { a: 2,   b: 54,  targetSpeed: 58.0, accel: 58.0 }, // 起点发车 & 冲环强力加速带 (~208 km/h)
        { a: 274, b: 314, targetSpeed: 48.0, accel: 46.0 }, // 断崖起跳前助跑加速带 (~173 km/h)
        { a: 444, b: 488, targetSpeed: 48.0, accel: 46.0 }, // 回程爬坡加速带 (~173 km/h)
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

  // Dynamic multi-box 2-lane F1 Pit Lane (Fast Lane + Working/Box Lane, auto-placed on final straight of ANY F1 loop!)
  const activePitCars = Array.isArray(pitCars) && pitCars.length > 0
    ? pitCars
    : [{ idx: 0, paintColor: 0xd40e0e }];
  let pitZone = null;
  if (isLoop) {
    const nBoxes = activePitCars.length;
    const boxPitch = 7.6;
    const boxLen = 5.2;
    const snapHalf = (v) => Math.round(v * 2) * 0.5;
    const midS = snapHalf(length - 37.0);
    const firstBoxS = midS - ((nBoxes - 1) * boxPitch) * 0.5;
    const lastBoxS = midS + ((nBoxes - 1) * boxPitch) * 0.5;
    const laneStart = snapHalf(Math.max(length - 62.0, firstBoxS - 8.5));
    const laneEnd = snapHalf(Math.min(length - 12.5, lastBoxS + 8.5));
    const entryStart = snapHalf(Math.max(length - 74.0, laneStart - 12.5));
    const exitEnd = snapHalf(Math.min(length - 1.0, laneEnd + 11.5));
    const boxes = activePitCars.map((c, slot) => ({
      carIdx: c.idx,
      paintColor: c.paintColor ?? 0xf59e0b,
      slot,
      centerS: firstBoxS + slot * boxPitch,
      boxLen,
    }));
    pitZone = {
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

/**
 * Builds the thick 3D solid Hot Wheels orange-red U-channel mesh (matte metal material, NO white stripes)
 * AND returns the exact matching Rapier3D Trimesh collider!
 */
export function buildTrackEntities(trackId, trackWidthMult, railHeight, scene, world, RAPIER, pitCars = null) {
  const spline = buildTrackSpline(trackId, pitCars);
  const group = new THREE.Group();

  const hw = (CAR_WIDTH * trackWidthMult) * 0.5;
  const railH = Math.max(0.15, railHeight || 0.58); // 可由滑块实时调节的护栏高度
  const railThick = 0.18;  // Solid guardrail wall thickness
  const deckThick = 0.30;  // Solid track deck thickness
  const outHW = hw + railThick;

  // Build welded visual track geometry with Face-Area² Weighted Normals + Seamless Track-Space UVs!
  const weldedPos = [];
  const weldedUV = [];
  const weldedMap = new Map();
  const getWIdx = (p) => {
    const k = `${Math.round(p.x * 1000)}_${Math.round(p.y * 1000)}_${Math.round(p.z * 1000)}`;
    if (weldedMap.has(k)) return weldedMap.get(k);
    const id = weldedPos.length;
    weldedPos.push(p.clone());
    weldedUV.push(p._u !== undefined ? p._u : 0, p._v !== undefined ? p._v : 0);
    weldedMap.set(k, id);
    return id;
  };
  const visTris = [];
  const physPositions = [];
  const physIndices = [];
  const physVertMap = new Map();
  const getPhysIdx = (p) => {
    const k = `${Math.round(p.x * 1000)}_${Math.round(p.y * 1000)}_${Math.round(p.z * 1000)}`;
    if (physVertMap.has(k)) return physVertMap.get(k);
    const id = physPositions.length / 3;
    physPositions.push(p.x, p.y, p.z);
    physVertMap.set(k, id);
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
  let s = 0;
  while (s < spline.length - (spline.isLoop ? 0.01 : 0.5)) {
    const a = spline.sample(s);
    const segStep = (trackId === 'coaster' || trackId === 'f1circuit' || trackId === 'f1gravity' || trackId === 'silverstone' || a.U.y < 0.72) ? 0.5 : 1.0;
    const rawNext = s + segStep;
    const isLastLoopSeg = spline.isLoop && rawNext >= spline.length - 0.01;
    const nextS = isLastLoopSeg ? 0 : Math.min(spline.length - 0.001, rawNext);
    const b = spline.sample(nextS);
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
    const aInLF = pt(a, -hwA + fB, 0), bInLF = pt(b, -hwB + fB, 0);
    const aInRF = pt(a,  hwA - fB, 0), bInRF = pt(b,  hwB - fB, 0);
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
    pushQuad(aInLW, aInLF, bInLF, bInLW);   // 2.5cm inner corner fillet
    pushQuad(aInLT0, aInLW, bInLW, bInLT0); // Crisp vertical inner wall
    pushQuad(aInLT1, aInLT0, bInLT0, bInLT1);
    pushQuad(aOutLT1, aInLT1, bInLT1, bOutLT1);
    pushQuad(aOutLT0, aOutLT1, bOutLT1, bOutLT0);
    pushQuad(aBotL, aOutLT0, bOutLT0, bBotL);

    // Visual Right Rail with crisp vertical inner wall + tiny 2.5cm inner fillet + fine 2.8cm top C-bevel
    // 严格按中点 sMidSeg 与 0.5m 对齐的维修区起止边界开合：进站墙零重叠、出站墙零缝隙！
    const sSegEnd = isLastLoopSeg ? spline.length : b.s;
    const sMidSeg = (a.s + sSegEnd) * 0.5;
    const inPitOpening = spline.pitZone && (
      (sMidSeg > spline.pitZone.entryStart && sMidSeg < spline.pitZone.laneStart) ||
      (sMidSeg > spline.pitZone.laneEnd && sMidSeg < spline.pitZone.exitEnd)
    );
    if (!inPitOpening) {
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

  // Compute Face-Area² Weighted Welded Normals for the visual Hot Wheels track (smooth C-bevel rails + crisp flat deck!)
  const wNormals = Array.from({ length: weldedPos.length }, () => new THREE.Vector3());
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), cr = new THREE.Vector3();
  for (let i = 0; i < visTris.length; i += 3) {
    const i0 = visTris[i], i1 = visTris[i + 1], i2 = visTris[i + 2];
    e1.subVectors(weldedPos[i1], weldedPos[i0]);
    e2.subVectors(weldedPos[i2], weldedPos[i0]);
    cr.crossVectors(e1, e2);
    const area2 = cr.length();
    if (area2 < 1e-8) continue;
    cr.multiplyScalar(area2); // unitNormal * area2^2
    wNormals[i0].add(cr);
    wNormals[i1].add(cr);
    wNormals[i2].add(cr);
  }
  for (const n of wNormals) {
    if (n.lengthSq() > 1e-8) n.normalize();
  }

  const posArr = new Float32Array(weldedPos.length * 3);
  const normArr = new Float32Array(weldedPos.length * 3);
  for (let i = 0; i < weldedPos.length; i++) {
    posArr[i * 3] = weldedPos[i].x;
    posArr[i * 3 + 1] = weldedPos[i].y;
    posArr[i * 3 + 2] = weldedPos[i].z;
    normArr[i * 3] = wNormals[i].x;
    normArr[i * 3 + 1] = wNormals[i].y;
    normArr[i * 3 + 2] = wNormals[i].z;
  }
  const idxArr = new Uint32Array(visTris);
  const physPosArr = new Float32Array(physPositions);
  const physIdxArr = new Uint32Array(physIndices);

  // Three.js Solid Track Mesh — Authentic Hot Wheels Injection-Molded ABS/PP Toy Plastic!
  const { colorTex, roughTex, bumpTex } = getTrackMicroSurfaceTextures();
  const trackGeo = new THREE.BufferGeometry();
  trackGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  trackGeo.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  trackGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(weldedUV), 2));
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

  const trackMesh = new THREE.Mesh(trackGeo, trackMat);
  trackMesh.castShadow = true;
  trackMesh.receiveShadow = true;
  group.add(trackMesh);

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
  const trackCollider = world.createCollider(trimeshDesc, fixedBody);

  // Support Pillars down to Studio Floor
  const floorY = spline.minY - 6;
  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0x9aa0aa,
    roughness: 0.65,
    metalness: 0.35,
  });
  const pillarStep = trackId === 'mega2k' ? 50 : 20;
  for (let s = 12; s < spline.length - 8; s += pillarStep) {
    const fr = spline.sample(s);
    if (fr.isGap || fr.U.y < 0.5) continue; // 不在 360° 回环内部插立柱
    const h = fr.pos.y - deckThick - floorY;
    if (h < 1.0) continue;
    const pGeo = new THREE.CylinderGeometry(0.24, 0.28, h, 12);
    const pMesh = new THREE.Mesh(pGeo, pillarMat);
    pMesh.position.set(fr.pos.x, floorY + h * 0.5, fr.pos.z);
    pMesh.castShadow = true;
    pMesh.receiveShadow = true;
    group.add(pMesh);
  }

  // Distance Arches every 50m + Finish Gate Arch
  const archDarkMat = new THREE.MeshStandardMaterial({ color: 0x22252c, roughness: 0.45, metalness: 0.5 });
  const archRedMat = new THREE.MeshStandardMaterial({ color: 0xe63b22, roughness: 0.35, metalness: 0.3 });

  function addGateArch(s, isFinish) {
    const fr = spline.sample(s);
    const locOutHW = hw * (fr.widthMult || 1.0) + railThick;
    const gateH = isFinish ? 4.4 : 3.6;
    const postR = isFinish ? 0.24 : 0.16;
    const gateGroup = new THREE.Group();
    gateGroup.position.copy(fr.pos);

    const basis = new THREE.Matrix4().makeBasis(fr.T, fr.U, fr.R);
    gateGroup.quaternion.setFromRotationMatrix(basis);

    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(postR * 2, gateH, postR * 2), archDarkMat);
      post.position.set(0, gateH * 0.5, side * (locOutHW + postR));
      post.castShadow = true;
      gateGroup.add(post);
    }
    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(isFinish ? 0.55 : 0.32, isFinish ? 0.72 : 0.32, (locOutHW + postR * 2) * 2),
      archRedMat
    );
    beam.position.set(0, gateH, 0);
    beam.castShadow = true;
    gateGroup.add(beam);
    group.add(gateGroup);
  }

  const archStep = trackId === 'mega2k' ? 100 : 50;
  for (let s = archStep; s < spline.finishS - 15; s += archStep) {
    const fr = spline.sample(s);
    if (!fr.isGap && fr.U.y > 0.5) addGateArch(s, false);
  }
  addGateArch(spline.isLoop ? 0 : spline.finishS, true);

  // --- Right-Side 2-Lane Parallel F1 Pit Lane (Fast Lane + Working Lane) & Exquisite Per-Car Pit Complex! ---
  if (spline.pitZone) {
    const pz = spline.pitZone;
    const pitAsphaltMat = new THREE.MeshStandardMaterial({
      color: 0x262a34,
      roughness: 0.86,
      roughnessMap: roughTex,
      bumpMap: bumpTex,
      bumpScale: 0.020,
      metalness: 0.06,
      envMapIntensity: 0.65,
    });
    const pitWorkMat = new THREE.MeshStandardMaterial({
      color: 0x1e222b,
      roughness: 0.82,
      roughnessMap: roughTex,
      bumpMap: bumpTex,
      bumpScale: 0.018,
      metalness: 0.08,
      envMapIntensity: 0.72,
    });
    const pitWallMat = new THREE.MeshStandardMaterial({
      color: 0x1a1e26,
      roughness: 0.36,
      metalness: 0.48,
      envMapIntensity: 1.15,
    });
    const brushedAluMat = new THREE.MeshStandardMaterial({
      color: 0xcbd2dc,
      roughness: 0.28,
      metalness: 0.86,
      envMapIntensity: 1.35,
    });
    const carbonFrameMat = new THREE.MeshStandardMaterial({
      color: 0x14171e,
      roughness: 0.40,
      metalness: 0.35,
      envMapIntensity: 0.95,
    });
    const spareTireMat = new THREE.MeshStandardMaterial({
      color: 0x15171c,
      roughness: 0.88,
      metalness: 0.04,
    });
    const whiteDashMat = new THREE.MeshBasicMaterial({ color: 0xedf0f5, transparent: true, opacity: 0.88 });
    const pitLineMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    const pitEntryGlowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.88, side: THREE.DoubleSide });
    const pitExitGlowMat = new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.88, side: THREE.DoubleSide });
    const ledRedMat = new THREE.MeshBasicMaterial({ color: 0xef4444, toneMapped: false });
    const ledAmberMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, toneMapped: false });
    const ledGreenMat = new THREE.MeshBasicMaterial({ color: 0x22c55e, toneMapped: false });
    const canopyLightMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, toneMapped: false });

    // Continuous seamless extruded Pit Lane deck + seamless outer safety wall + metallic top rail + continuous entry/exit guide ribbons!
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

      // Seamless Pit Lane asphalt deck (top + bottom)
      const dAL = ptAt(frA, hwA, 0.006),            dBL = ptAt(frB, hwB, 0.006);
      const dAR = ptAt(frA, hwA + wA, 0.006),       dBR = ptAt(frB, hwB + wB, 0.006);
      const bAL = ptAt(frA, hwA, -deckThick),       bBL = ptAt(frB, hwB, -deckThick);
      const bAR = ptAt(frA, hwA + wA, -deckThick),  bBR = ptAt(frB, hwB + wB, -deckThick);
      pushQuadFlat(pitDeckPos, dAL, dAR, dBR, dBL);
      pushQuadFlat(pitDeckPos, bAR, bAL, bBL, bBR);

      // Seamless continuous Outer Safety Wall + brushed aluminum top cap rail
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

      const fr = spline.sample(sMid);
      const mainHW = hw * (fr.widthMult || 1.0);
      const qSeg = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(fr.T, fr.U, fr.R));

      // Inside full-width 2-lane zone: distinct Working Lane surface + F1 white dashed Fast/Working Lane divider!
      if (sMid >= pz.laneStart && sMid <= pz.laneEnd) {
        const workW = pz.totalWidth - pz.dividerOffset;
        const workOverlay = new THREE.Mesh(new THREE.PlaneGeometry(segLen + 0.04, workW), pitWorkMat);
        workOverlay.position.copy(fr.pos)
          .addScaledVector(fr.R, mainHW + pz.dividerOffset + workW * 0.5)
          .addScaledVector(fr.U, 0.015);
        workOverlay.quaternion.copy(qSeg);
        workOverlay.rotateX(-Math.PI / 2);
        workOverlay.receiveShadow = true;
        group.add(workOverlay);

        if ((dashToggle++ % 3) < 2) {
          const dash = new THREE.Mesh(new THREE.PlaneGeometry(segLen * 0.85, 0.14), whiteDashMat);
          dash.position.copy(fr.pos)
            .addScaledVector(fr.R, mainHW + pz.dividerOffset)
            .addScaledVector(fr.U, 0.022);
          dash.quaternion.copy(qSeg);
          dash.rotateX(-Math.PI / 2);
          group.add(dash);
        }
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
    pitWallGeo.computeVertexNormals();
    const pitWallMesh = new THREE.Mesh(pitWallGeo, pitWallMat);
    pitWallMesh.castShadow = true;
    pitWallMesh.receiveShadow = true;
    group.add(pitWallMesh);

    const pitCapGeo = new THREE.BufferGeometry();
    pitCapGeo.setAttribute('position', new THREE.Float32BufferAttribute(pitWallCapPos, 3));
    pitCapGeo.computeVertexNormals();
    group.add(new THREE.Mesh(pitCapGeo, brushedAluMat));

    // Sleek PIT IN & PIT OUT architectural portal arches spanning the Pit Lane!
    for (const [portalS, glowMat] of [[pz.laneStart + 0.5, pitEntryGlowMat], [pz.laneEnd - 0.5, pitExitGlowMat]]) {
      const pFr = spline.sample(portalS);
      const pMainHW = hw * (pFr.widthMult || 1.0);
      const pQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(pFr.T, pFr.U, pFr.R));
      const portal = new THREE.Group();
      portal.position.copy(pFr.pos).addScaledVector(pFr.R, pMainHW + pz.totalWidth * 0.5);
      portal.quaternion.copy(pQ);
      const archH = 3.55;
      const halfSpan = pz.totalWidth * 0.5;
      const pL = new THREE.Mesh(new THREE.BoxGeometry(0.20, archH, 0.20), carbonFrameMat);
      pL.position.set(0, archH * 0.5, -halfSpan + 0.14);
      const pR = new THREE.Mesh(new THREE.BoxGeometry(0.20, archH, 0.20), carbonFrameMat);
      pR.position.set(0, archH * 0.5, halfSpan + 0.08);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, pz.totalWidth + 0.3), carbonFrameMat);
      beam.position.set(0, archH, 0);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.06, pz.totalWidth + 0.1), brushedAluMat);
      trim.position.set(0, archH + 0.14, 0);
      const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, pz.totalWidth - 0.4), glowMat);
      ledStrip.position.set(0, archH - 0.14, 0);
      portal.add(pL, pR, beam, trim, ledStrip);
      group.add(portal);
    }

    // Shared small geometries for exquisite pit-box details
    const wheelPadGeo = new THREE.PlaneGeometry(0.72, 0.34);
    const spareTireGeo = new THREE.TorusGeometry(0.22, 0.095, 10, 18);
    const hoseGeo = new THREE.CylinderGeometry(0.028, 0.028, 1.35, 8);
    const gunGeo = new THREE.CylinderGeometry(0.055, 0.042, 0.18, 8);
    const ledLensGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.03, 10);

    // Build ONE exquisite, collector-grade Pit Box per active car in the Working Lane!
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
        envMapIntensity: 2.3,
      });

      const bayGroup = new THREE.Group();
      bayGroup.position.copy(boxFr.pos).addScaledVector(boxFr.R, boxCenterR);
      bayGroup.quaternion.copy(boxQ);

      const boxW = 2.32;
      const boxL = bx.boxLen;

      // 1) Precision Pit Box Floor Markings (crisp corner L-brackets + 4 wheel-stop contact pads + center alignment bar!)
      const frameOuter = new THREE.Mesh(new THREE.PlaneGeometry(boxL, boxW), teamCrystalMat);
      frameOuter.position.set(0, 0.022, 0);
      frameOuter.rotation.x = -Math.PI / 2;
      bayGroup.add(frameOuter);

      const frameInner = new THREE.Mesh(new THREE.PlaneGeometry(boxL - 0.28, boxW - 0.28), pitWorkMat);
      frameInner.position.set(0, 0.025, 0);
      frameInner.rotation.x = -Math.PI / 2;
      frameInner.receiveShadow = true;
      bayGroup.add(frameInner);

      // Subtle white inner precision guide line + yellow center stop bar
      const stopBar = new THREE.Mesh(new THREE.PlaneGeometry(0.14, boxW - 0.44), pitLineMat);
      stopBar.position.set(0, 0.029, 0);
      stopBar.rotation.x = -Math.PI / 2;
      bayGroup.add(stopBar);

      // 4 crisp wheel-contact alignment pads (front-L/R, rear-L/R)
      for (const wx of [-1.22, 1.22]) {
        for (const wz of [-0.66, 0.66]) {
          const wPad = new THREE.Mesh(wheelPadGeo, whiteDashMat);
          wPad.position.set(wx, 0.028, wz);
          wPad.rotation.x = -Math.PI / 2;
          bayGroup.add(wPad);
        }
      }

      // 2) Exquisite Multi-Part Overhead Pit Gantry (anchored outside pit wall)
      const wallZ = boxW * 0.5 + 0.36;
      // Bolted brushed-aluminum baseplate + structural twin-column mast
      const basePlate = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.10, 0.52), brushedAluMat);
      basePlate.position.set(0, 0.05, wallZ);
      const mastMain = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.25, 0.28), carbonFrameMat);
      mastMain.position.set(0, 1.65, wallZ);
      mastMain.castShadow = true;
      // Sleek vertical crystal team-color accent inlay along the mast!
      const mastAccent = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.35, 0.10), teamCrystalMat);
      mastAccent.position.set(0, 1.72, wallZ - 0.12);

      // Diagonal gusset brace supporting cantilever arm
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 1.05), brushedAluMat);
      brace.position.set(0, 2.75, wallZ - 0.45);
      brace.rotation.x = -0.58;

      // Sculpted cantilever boom housing (carbon-black structural spine + brushed aluminum top cap)
      const boomLen = boxW + 0.68;
      const boomZ = wallZ - boomLen * 0.5 + 0.14;
      const boomCore = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.22, boomLen), carbonFrameMat);
      boomCore.position.set(0, 3.22, boomZ);
      boomCore.castShadow = true;
      const boomTopTrim = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, boomLen + 0.04), brushedAluMat);
      boomTopTrim.position.set(0, 3.35, boomZ);

      // Signature Team-Color Crystal Clearcoat Fascia Bar on BOTH sides of the overhead boom (exact car paint finish!)
      const boomTeamBar = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.16, boomLen - 0.12), teamCrystalMat);
      boomTeamBar.position.set(0, 3.22, boomZ);

      // Recessed overhead pit-bay work light strip underneath the boom
      const underLight = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, boomLen - 0.65), canopyLightMat);
      underLight.position.set(0, 3.10, boomZ);

      // Dual hanging pneumatic wheel-gun air hoses (front & rear wheel positions!)
      for (const hz of [-0.58, 0.58]) {
        const hose = new THREE.Mesh(hoseGeo, carbonFrameMat);
        hose.position.set(0, 2.44, hz);
        const gun = new THREE.Mesh(gunGeo, brushedAluMat);
        gun.position.set(0, 1.74, hz);
        bayGroup.add(hose, gun);
      }

      // Sleek Pit-Stop Traffic Light Pod mounted at the trackside tip of the gantry (visible to driver!)
      const podZ = -boxW * 0.5 + 0.08;
      const lightPod = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.48, 0.22), carbonFrameMat);
      lightPod.position.set(0.32, 2.95, podZ);
      for (const [ly, lMat] of [[3.09, ledRedMat], [2.95, ledAmberMat], [2.81, ledGreenMat]]) {
        const lens = new THREE.Mesh(ledLensGeo, lMat);
        lens.rotation.z = Math.PI / 2;
        lens.position.set(0.22, ly, podZ);
        bayGroup.add(lens);
      }

      // 3) Garage Back-Wall Module + Crystal Team Fascia + Stacked Miniature Spare Tires!
      const wallModule = new THREE.Mesh(new THREE.BoxGeometry(boxL - 0.7, 1.35, 0.24), carbonFrameMat);
      wallModule.position.set(0, 0.68, wallZ + 0.28);
      const wallTeamStrip = new THREE.Mesh(new THREE.BoxGeometry(boxL - 0.9, 0.24, 0.28), teamCrystalMat);
      wallTeamStrip.position.set(0, 1.16, wallZ + 0.26);
      const wallTrim = new THREE.Mesh(new THREE.BoxGeometry(boxL - 0.7, 0.06, 0.30), brushedAluMat);
      wallTrim.position.set(0, 1.37, wallZ + 0.28);

      // Miniature stacked spare tire rack tucked beside the gantry base
      for (let ti = 0; ti < 3; ti++) {
        const st = new THREE.Mesh(spareTireGeo, spareTireMat);
        st.rotation.x = Math.PI / 2;
        st.position.set(-1.35, 0.14 + ti * 0.20, wallZ + 0.02);
        bayGroup.add(st);
      }
      // Small pit-wall telemetry stand
      const consolePost = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.92, 0.10), brushedAluMat);
      consolePost.position.set(1.35, 0.46, wallZ + 0.05);
      const consoleHead = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.26, 0.12), carbonFrameMat);
      consoleHead.position.set(1.35, 0.98, wallZ + 0.02);
      consoleHead.rotation.x = -0.35;

      bayGroup.add(
        basePlate, mastMain, mastAccent, brace,
        boomCore, boomTopTrim, boomTeamBar, underLight,
        lightPod, wallModule, wallTeamStrip, wallTrim,
        consolePost, consoleHead
      );
      group.add(bayGroup);
    }
  }

  // --- Conformal Molded Speed Booster Strips (100% hugs banking/camber/crests with ZERO clipping!) ---
  if (spline.boostZones && spline.boostZones.length > 0) {
    const boostC = document.createElement('canvas');
    boostC.width = 512; boostC.height = 256;
    const bCtx = boostC.getContext('2d');
    bCtx.clearRect(0, 0, 512, 256);

    // Subtle semi-transparent smoked-amber recessed track inlay (blends harmoniously with orange plastic track!)
    const bgGrad = bCtx.createLinearGradient(0, 0, 0, 256);
    bgGrad.addColorStop(0.00, 'rgba(26, 14, 10, 0.00)');
    bgGrad.addColorStop(0.08, 'rgba(26, 14, 10, 0.52)');
    bgGrad.addColorStop(0.50, 'rgba(34, 18, 10, 0.42)');
    bgGrad.addColorStop(0.92, 'rgba(26, 14, 10, 0.52)');
    bgGrad.addColorStop(1.00, 'rgba(26, 14, 10, 0.00)');
    bCtx.fillStyle = bgGrad;
    bCtx.fillRect(0, 0, 512, 256);

    // Sleek metallic brushed-silver / warm-gold side guide rails along both edges of the booster strip
    bCtx.fillStyle = 'rgba(255, 226, 168, 0.85)';
    bCtx.fillRect(0, 20, 512, 6);
    bCtx.fillRect(0, 230, 512, 6);
    bCtx.fillStyle = 'rgba(255, 255, 255, 0.42)';
    bCtx.fillRect(0, 30, 512, 2);
    bCtx.fillRect(0, 224, 512, 2);

    // Crisp, refined aerodynamic warm-gold & pure-white chevron inlays (seamless 2-chevron tile per 4m)
    for (let cx = 36; cx < 512; cx += 256) {
      // Outer soft amber-gold energy chevron
      const chevGrad = bCtx.createLinearGradient(cx, 0, cx + 148, 0);
      chevGrad.addColorStop(0.0, 'rgba(255, 168, 38, 0.35)');
      chevGrad.addColorStop(0.55, 'rgba(255, 214, 102, 0.92)');
      chevGrad.addColorStop(1.0, 'rgba(255, 252, 236, 1.00)');
      bCtx.fillStyle = chevGrad;
      bCtx.beginPath();
      bCtx.moveTo(cx, 44);
      bCtx.lineTo(cx + 88, 128);
      bCtx.lineTo(cx, 212);
      bCtx.lineTo(cx + 46, 212);
      bCtx.lineTo(cx + 134, 128);
      bCtx.lineTo(cx + 46, 44);
      bCtx.closePath();
      bCtx.fill();

      // Secondary crisp thin leading accent chevron
      bCtx.fillStyle = 'rgba(255, 248, 224, 0.78)';
      bCtx.beginPath();
      bCtx.moveTo(cx + 76, 56);
      bCtx.lineTo(cx + 148, 128);
      bCtx.lineTo(cx + 76, 200);
      bCtx.lineTo(cx + 94, 200);
      bCtx.lineTo(cx + 166, 128);
      bCtx.lineTo(cx + 94, 56);
      bCtx.closePath();
      bCtx.fill();
    }

    const boostTex = new THREE.CanvasTexture(boostC);
    boostTex.colorSpace = THREE.SRGBColorSpace;
    boostTex.wrapS = THREE.RepeatWrapping;
    boostTex.wrapT = THREE.ClampToEdgeWrapping;
    boostTex.anisotropy = 8;

    const boostMat = new THREE.MeshPhysicalMaterial({
      map: boostTex,
      emissive: new THREE.Color(0xffb43a),
      emissiveMap: boostTex,
      emissiveIntensity: 0.45,
      roughness: 0.24,
      metalness: 0.08,
      clearcoat: 0.75,
      clearcoatRoughness: 0.14,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });

    // Build continuous 0.5m-stepped conformal ribbon geometry matching exact track banking & curvature!
    const bPos = [];
    const bUV = [];
    const bIdx = [];
    let vBase = 0;

    for (const bz of spline.boostZones) {
      const step = 0.5;
      const nSteps = Math.max(4, Math.ceil((bz.b - bz.a) / step));
      const dsPad = (bz.b - bz.a) / nSteps;
      for (let i = 0; i <= nSteps; i++) {
        const sCur = bz.a + i * dsPad;
        const fr = spline.sample(sCur);
        const halfPadW = hw * (fr.widthMult || 1.0) * 0.74;
        // Sample 3 cross-section vertices (left, center, right) lifted 0.036m along exact local surface normal fr.U
        const lift = 0.036;
        const pL = fr.pos.clone().addScaledVector(fr.R, -halfPadW).addScaledVector(fr.U, lift);
        const pC = fr.pos.clone().addScaledVector(fr.U, lift + 0.004);
        const pR = fr.pos.clone().addScaledVector(fr.R,  halfPadW).addScaledVector(fr.U, lift);
        const uCoord = (sCur - bz.a) / 4.2; // 1 full double-chevron cycle every 4.2m

        bPos.push(pL.x, pL.y, pL.z, pC.x, pC.y, pC.z, pR.x, pR.y, pR.z);
        bUV.push(uCoord, 0.0, uCoord, 0.5, uCoord, 1.0);

        if (i < nSteps) {
          const r0 = vBase + i * 3;
          const r1 = vBase + (i + 1) * 3;
          // Left half quad
          bIdx.push(r0, r0 + 1, r1 + 1, r0, r1 + 1, r1);
          // Right half quad
          bIdx.push(r0 + 1, r0 + 2, r1 + 2, r0 + 1, r1 + 2, r1 + 1);
        }
      }
      vBase += (nSteps + 1) * 3;
    }

    const boostGeo = new THREE.BufferGeometry();
    boostGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
    boostGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bUV, 2));
    boostGeo.setIndex(bIdx);
    boostGeo.computeVertexNormals();
    const boostMesh = new THREE.Mesh(boostGeo, boostMat);
    boostMesh.renderOrder = 3;
    group.add(boostMesh);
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

      world.createCollider(
        RAPIER.ColliderDesc.cuboid(wallThick * 0.5, wallH * 0.5, outHW)
          .setTranslation(endWallPos.x, endWallPos.y, endWallPos.z)
          .setRotation({ x: finQuat.x, y: finQuat.y, z: finQuat.z, w: finQuat.w })
          .setFriction(0.85)
          .setRestitution(0.0),
        fixedBody
      );
    }
  }

  scene.add(group);

  return {
    spline,
    hw,
    railH,
    floorY,
    group,
    fixedBody,
    trackCollider,
    dispose() {
      scene.remove(group);
      group.traverse((child) => {
        if (child.isMesh) {
          if (child.geometry) child.geometry.dispose();
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          for (const m of mats) {
            if (!m) continue;
            if (m.map) m.map.dispose();
            m.dispose();
          }
        }
      });
      try {
        world.removeRigidBody(fixedBody);
      } catch {
        // ignore if WASM world was already freed or poisoned
      }
    },
  };
}
