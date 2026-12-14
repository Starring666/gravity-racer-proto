import * as THREE from 'three';

export const CAR_WIDTH = 1.50;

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
    desc: '极致紧凑 2000m 立体巨塔（占地缩减 90% 至 155m×64m）：4 座 360° 垂直大回环 + 360°/540°/720° 三重螺旋下潜塔 + 10 连 180° 发夹弯 + 2 处新阻尼标定 12m 上坡断崖！',
  },
};

export function buildTrackSpline(id) {
  const length = id === 'mega2k' ? 2020 : id === 'coaster' ? 440 : 290;
  const ds = 0.25; // 高精度 25cm 连续样条，彻底消除多边形折角与悬架法线跳变
  const n = Math.floor(length / ds) + 1;
  const pts = [];

  let x = 0, y = id === 'mega2k' ? 505 : id === 'coaster' ? 96 : 74, z = 0;
  let yaw = 0;

  for (let i = 0; i <= n; i++) {
    const s = i * ds;
    let curvature = 0;
    let slope = 0;
    let pitch = null; // 仅在 360° 垂直大回环启用完整 0~2π 俯仰角（无万向锁！）
    let loopLatStep = 0;
    let bank = 0;
    let isGap = false;

    if (id === 'mega2k') {
      // 极致紧凑 2000m 垂直折叠过山车巨塔（占地仅 155m×63.5m，较旧版缩减 10 倍，全程零自交 >=12.8m 净空）：
      // 4×360°水滴回环 + 360°/540°/720°三重螺旋下潜塔 + 10×180°发夹弯 + 2×按 v0.81 渐进滞空风阻标定的 12m 上坡起跳断崖！
      const loopRanges = [
        { start: 72,   len: 70, shift: 5.2 },  // 360° 大回环 #1 (+X)
        { start: 542,  len: 70, shift: 5.2 },  // 360° 大回环 #2 (+X)
        { start: 990,  len: 70, shift: 5.2 },  // 360° 大回环 #3 (-X)
        { start: 1884, len: 70, shift: 5.2 },  // 360° 终极回环 #4 (-X)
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
        slope = -0.24;

        // 回环 #1 72m 极速俯冲入环
        if (s < 58) slope = -0.68;
        else if (s < 72) slope = -0.68 * Math.cos(((s - 58) / 14) * Math.PI * 0.5);
        else if (s >= 142 && s < 154) slope = -0.24 * ((s - 142) / 12);
        // 360° 螺旋下潜塔 #1
        else if (s >= 216 && s < 352) slope = -0.28;
        // 断崖 #1（按 v0.81 渐进滞空风阻标定：+15°上坡起跳 -> 12m 断缝(-1.68m落差) -> 36m 直线承接坡）
        else if (s >= 352 && s < 368) slope = -0.32;
        else if (s >= 368 && s < 386) {
          const u = (s - 368) / 18;
          slope = -0.32 + 0.58 * Math.sin(u * Math.PI * 0.5);
        }
        else if (s >= 386 && s <= 398) { isGap = true; slope = -0.14; }
        else if (s > 398 && s < 434) {
          const u = (s - 398) / 36;
          slope = -0.22 - 0.08 * u;
        }
        // 回环 #2 蓄速段
        else if (s >= 492 && s < 528) slope = -0.64;
        else if (s >= 528 && s < 542) slope = -0.64 * Math.cos(((s - 528) / 14) * Math.PI * 0.5);
        else if (s >= 612 && s < 624) slope = -0.24 * ((s - 612) / 12);
        // 540°（1.5 圈）螺旋下潜塔 #2
        else if (s >= 688 && s < 886) slope = -0.28;
        // 回环 #3 蓄速段
        else if (s >= 950 && s < 976) slope = -0.64;
        else if (s >= 976 && s < 990) slope = -0.64 * Math.cos(((s - 976) / 14) * Math.PI * 0.5);
        else if (s >= 1060 && s < 1072) slope = -0.24 * ((s - 1060) / 12);
        // 断崖 #2（同样按 v0.81 渐进滞空风阻标定：+15°上坡起跳 -> 12m 断缝 -> 36m 直线承接坡）
        else if (s >= 1130 && s < 1156) slope = -0.34;
        else if (s >= 1156 && s < 1174) {
          const u = (s - 1156) / 18;
          slope = -0.34 + 0.60 * Math.sin(u * Math.PI * 0.5);
        }
        else if (s >= 1174 && s <= 1186) { isGap = true; slope = -0.14; }
        else if (s > 1186 && s < 1222) {
          const u = (s - 1186) / 36;
          slope = -0.22 - 0.08 * u;
        }
        // 720°（整整 2 圈！）超级双层螺旋下潜巨塔 #3
        else if (s >= 1286 && s < 1546) slope = -0.29;
        // 回环 #4 终极蓄速段
        else if (s >= 1836 && s < 1870) slope = -0.64;
        else if (s >= 1870 && s < 1884) slope = -0.64 * Math.cos(((s - 1870) / 14) * Math.PI * 0.5);
        else if (s >= 1954 && s < 1968) slope = -0.18 * ((s - 1954) / 14);
        else if (s >= 1968) slope = -0.16;

        // 紧贴塔心往返折叠：10 座 180° 发夹 U 弯 + 3 座多层垂直螺旋下潜塔（360° / 540° / 720°）
        const turns = [
          { a: 152,  b: 210,  ang:  1.0 * Math.PI },   // 180° 右 U 弯
          { a: 216,  b: 352,  ang:  2.0 * Math.PI },   // 360° 右螺旋下潜塔
          { a: 434,  b: 492,  ang:  1.0 * Math.PI },   // 180° 右 U 弯（折回塔心）
          { a: 624,  b: 682,  ang: -1.0 * Math.PI },   // 180° 左 U 弯
          { a: 688,  b: 886,  ang: -3.0 * Math.PI },   // 540°（1.5 圈）左螺旋下潜塔
          { a: 892,  b: 950,  ang:  1.0 * Math.PI },   // 180° 右 U 弯
          { a: 1072, b: 1130, ang:  1.0 * Math.PI },   // 180° 右 U 弯（折回塔心）
          { a: 1222, b: 1280, ang: -1.0 * Math.PI },   // 180° 左 U 弯
          { a: 1286, b: 1546, ang: -4.0 * Math.PI },   // 720°（2 整圈！）左螺旋下潜巨塔
          { a: 1552, b: 1610, ang: -1.0 * Math.PI },   // 180° 左 U 弯
          { a: 1616, b: 1674, ang:  1.0 * Math.PI },   // 180° 右 U 弯
          { a: 1680, b: 1738, ang:  1.0 * Math.PI },   // 180° 右 U 弯
          { a: 1778, b: 1836, ang: -1.0 * Math.PI },   // 180° 左 U 弯（对准终极回环 #4）
        ];
        for (const t of turns) {
          if (s >= t.a && s <= t.b) {
            const len = t.b - t.a;
            const u = (s - t.a) / len;
            // 多圈垂直螺旋采用平顶正弦缓和曲率（前 15% 缓入、中段 70% 等半径紧盘、后 15% 缓出），更紧凑且无拐点急刹！
            if (Math.abs(t.ang) >= 1.9 * Math.PI) {
              const ramp = 0.15;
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
        bank = isGap ? 0 : -curvature * 7.0;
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
      T,
      R,
      U,
    });

    x += T.x * ds;
    y += T.y * ds;
    z += T.z * ds;
    yaw += curvature * ds;
  }

  let minY = Infinity;
  for (const p of pts) if (p.pos.y < minY) minY = p.pos.y;

  function sample(s) {
    const clamped = Math.max(0, Math.min(length - 0.001, s));
    const idx = Math.floor(clamped / ds);
    const u = (clamped - idx * ds) / ds;
    const a = pts[idx];
    const b = pts[Math.min(n, idx + 1)];
    return {
      s: clamped,
      pos: a.pos.clone().lerp(b.pos, u),
      yaw: a.yaw + (b.yaw - a.yaw) * u,
      slope: a.slope + (b.slope - a.slope) * u,
      curvature: a.curvature + (b.curvature - a.curvature) * u,
      bank: a.bank + (b.bank - a.bank) * u,
      isGap: a.isGap || b.isGap,
      T: a.T.clone().lerp(b.T, u).normalize(),
      R: a.R.clone().lerp(b.R, u).normalize(),
      U: a.U.clone().lerp(b.U, u).normalize(),
    };
  }

  // Project any 3D world point onto EXACT continuous spline s (eliminates 1m discrete stair-stepping jitter!)
  const _ab = new THREE.Vector3();
  const _ap = new THREE.Vector3();
  const _proj = new THREE.Vector3();
  function findNearestS(worldPos, hintS) {
    const startIdx = Math.max(0, Math.floor((hintS - 12) / ds));
    const endIdx = Math.min(n, Math.ceil((hintS + 20) / ds));
    let bestIdx = Math.max(startIdx, Math.min(endIdx, Math.round(hintS / ds)));
    let bestD2 = Infinity;
    for (let i = startIdx; i <= endIdx; i++) {
      const d2 = pts[i].pos.distanceToSquared(worldPos);
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIdx = i;
      }
    }

    // Refine to exact continuous sub-segment projection on [bestIdx-1, bestIdx] and [bestIdx, bestIdx+1]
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
      }
    };
    if (bestIdx > 0) checkSeg(bestIdx - 1, bestIdx);
    if (bestIdx < n) checkSeg(bestIdx, bestIdx + 1);
    return bestS;
  }

  return { id, length, startS: 5, finishS: id === 'mega2k' ? 2000 : length - 16, pts, ds, sample, findNearestS, minY };
}

/**
 * Builds the thick 3D solid Hot Wheels orange-red U-channel mesh (matte metal material, NO white stripes)
 * AND returns the exact matching Rapier3D Trimesh collider!
 */
export function buildTrackEntities(trackId, trackWidthMult, railHeight, scene, world, RAPIER) {
  const spline = buildTrackSpline(trackId);
  const group = new THREE.Group();

  const hw = (CAR_WIDTH * trackWidthMult) * 0.5;
  const railH = Math.max(0.15, railHeight || 0.58); // 可由滑块实时调节的护栏高度
  const railThick = 0.18;  // Solid guardrail wall thickness
  const deckThick = 0.30;  // Solid track deck thickness
  const outHW = hw + railThick;

  // Build welded visual track geometry with Face-Area² Weighted Normals so guardrail C-bevels are 100% smooth!
  const weldedPos = [];
  const weldedMap = new Map();
  const getWIdx = (p) => {
    const k = `${Math.round(p.x * 1000)}_${Math.round(p.y * 1000)}_${Math.round(p.z * 1000)}`;
    if (weldedMap.has(k)) return weldedMap.get(k);
    const id = weldedPos.length;
    weldedPos.push(p.clone());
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

  // 自适应细分：在 360° 垂直回环区段用 0.5m 高密细分保证圆环无折角，2km 长图常规段用 1.0m 兼顾高帧率！
  let s = 0;
  while (s < spline.length - 0.5) {
    const a = spline.sample(s);
    const segStep = (trackId === 'coaster' || a.U.y < 0.72) ? 0.5 : 1.0;
    const nextS = Math.min(spline.length - 0.001, s + segStep);
    const b = spline.sample(nextS);
    const prevS = Math.max(0, s - segStep);
    s = nextS;
    if (a.isGap || b.isGap) continue;

    const pt = (fr, rOff, uOff) =>
      fr.pos.clone().addScaledVector(fr.R, rOff).addScaledVector(fr.U, uOff);

    // 8 cross-section points of the thick U-channel at a and b
    const aInL = pt(a, -hw, 0),          bInL = pt(b, -hw, 0);
    const aInR = pt(a,  hw, 0),          bInR = pt(b,  hw, 0);
    const aInLT = pt(a, -hw, railH),     bInLT = pt(b, -hw, railH);
    const aInRT = pt(a,  hw, railH),     bInRT = pt(b,  hw, railH);
    const aOutLT = pt(a, -outHW, railH), bOutLT = pt(b, -outHW, railH);
    const aOutRT = pt(a,  outHW, railH), bOutRT = pt(b,  outHW, railH);
    const aBotL = pt(a, -outHW, -deckThick), bBotL = pt(b, -outHW, -deckThick);
    const aBotR = pt(a,  outHW, -deckThick), bBotR = pt(b,  outHW, -deckThick);

    // Visual Top Deck (100% crisp flat deck + tiny 2.5cm inner corner fillet to side walls, NO blurry half-pipe shading!)
    const fB = Math.min(0.025, railH * 0.16); // 极细 2.5cm 内角小圆角过渡
    const aInLF = pt(a, -hw + fB, 0), bInLF = pt(b, -hw + fB, 0);
    const aInRF = pt(a,  hw - fB, 0), bInRF = pt(b,  hw - fB, 0);
    const aInLW = pt(a, -hw, fB),     bInLW = pt(b, -hw, fB);
    const aInRW = pt(a,  hw, fB),     bInRW = pt(b,  hw, fB);

    pushQuad(aInLF, aInRF, bInRF, bInLF); // Crisp flat road deck
    pushQuad(aBotR, aBotL, bBotL, bBotR); // Bottom deck

    // Physics Trimesh: SOLID 3D thick road deck (top + bottom + sides + gap end-caps, NO side guardrails)!
    // Solid thickness prevents cars that fall short on jumps from clipping through a paper-thin sheet and getting skewered!
    const aDeckL = pt(a, -outHW, 0), bDeckL = pt(b, -outHW, 0);
    const aDeckR = pt(a,  outHW, 0), bDeckR = pt(b,  outHW, 0);
    pushPhysQuad(aDeckL, aDeckR, bDeckR, bDeckL); // Top surface
    pushPhysQuad(aBotR, aBotL, bBotL, bBotR);     // Bottom surface
    pushPhysQuad(aBotL, aDeckL, bDeckL, bBotL);   // Left deck edge
    pushPhysQuad(aDeckR, aBotR, bBotR, bDeckR);   // Right deck edge

    // Visual Left Rail with crisp vertical inner wall + tiny 2.5cm inner fillet + fine 2.8cm top C-bevel
    const cB = Math.min(0.028, railH * 0.22);
    const aInLT0 = pt(a, -hw, railH - cB),            bInLT0 = pt(b, -hw, railH - cB);
    const aInLT1 = pt(a, -hw - cB, railH),            bInLT1 = pt(b, -hw - cB, railH);
    const aOutLT1 = pt(a, -outHW + cB, railH),        bOutLT1 = pt(b, -outHW + cB, railH);
    const aOutLT0 = pt(a, -outHW, railH - cB),        bOutLT0 = pt(b, -outHW, railH - cB);
    pushQuad(aInLW, aInLF, bInLF, bInLW);   // 2.5cm inner corner fillet
    pushQuad(aInLT0, aInLW, bInLW, bInLT0); // Crisp vertical inner wall
    pushQuad(aInLT1, aInLT0, bInLT0, bInLT1);
    pushQuad(aOutLT1, aInLT1, bInLT1, bOutLT1);
    pushQuad(aOutLT0, aOutLT1, bOutLT1, bOutLT0);
    pushQuad(aBotL, aOutLT0, bOutLT0, bBotL);

    // Visual Right Rail with crisp vertical inner wall + tiny 2.5cm inner fillet + fine 2.8cm top C-bevel
    const aInRT0 = pt(a, hw, railH - cB),             bInRT0 = pt(b, hw, railH - cB);
    const aInRT1 = pt(a, hw + cB, railH),             bInRT1 = pt(b, hw + cB, railH);
    const aOutRT1 = pt(a, outHW - cB, railH),         bOutRT1 = pt(b, outHW - cB, railH);
    const aOutRT0 = pt(a, outHW, railH - cB),         bOutRT0 = pt(b, outHW, railH - cB);
    pushQuad(aInRF, aInRW, bInRW, bInRF);   // 2.5cm inner corner fillet
    pushQuad(aInRW, aInRT0, bInRT0, bInRW); // Crisp vertical inner wall
    pushQuad(aInRT0, aInRT1, bInRT1, bInRT0);
    pushQuad(aInRT1, aOutRT1, bOutRT1, bInRT1);
    pushQuad(aOutRT1, aOutRT0, bOutRT0, bOutRT1);
    pushQuad(aOutRT0, aBotR, bBotR, bOutRT0);

    // Solid end-caps at start, finish, and gap boundaries
    const prevGap = prevS === 0 || spline.sample(prevS).isGap;
    const nextGap = nextS >= spline.length - 0.6 || spline.sample(Math.min(spline.length - 0.1, nextS + segStep * 0.6)).isGap;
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

  // Three.js Solid Track Mesh (Hot Wheels Orange-Red Matte Brushed Metal with smooth welded C-bevels!)
  const trackGeo = new THREE.BufferGeometry();
  trackGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  trackGeo.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  trackGeo.setIndex(new THREE.BufferAttribute(idxArr, 1));

  const trackMat = new THREE.MeshStandardMaterial({
    color: 0xee4818, // 经典风火轮橙红色
    roughness: 0.78, // 哑光金属质感（压低环境反射，把镜面高光留给车身！）
    metalness: 0.22,
    envMapIntensity: 0.18,
    side: THREE.DoubleSide,
  });

  const trackMesh = new THREE.Mesh(trackGeo, trackMat);
  trackMesh.castShadow = true;
  trackMesh.receiveShadow = true;
  group.add(trackMesh);

  // Rapier3D Fixed Trimesh Collider (zero restitution so car hugs guardrails smoothly instead of bouncing out!)
  const fixedBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const trimeshDesc = RAPIER.ColliderDesc.trimesh(physPosArr, physIdxArr)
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
    const gateH = isFinish ? 4.4 : 3.6;
    const postR = isFinish ? 0.24 : 0.16;
    const gateGroup = new THREE.Group();
    gateGroup.position.copy(fr.pos);

    const basis = new THREE.Matrix4().makeBasis(fr.T, fr.U, fr.R);
    gateGroup.quaternion.setFromRotationMatrix(basis);

    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(postR * 2, gateH, postR * 2), archDarkMat);
      post.position.set(0, gateH * 0.5, side * (outHW + postR));
      post.castShadow = true;
      gateGroup.add(post);
    }
    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(isFinish ? 0.55 : 0.32, isFinish ? 0.72 : 0.32, (outHW + postR * 2) * 2),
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
  addGateArch(spline.finishS, true);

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
      world.removeRigidBody(fixedBody);
    },
  };
}
