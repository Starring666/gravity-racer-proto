import * as THREE from 'three';

/**
 * Smart Real-Time AI Dynamic Center-of-Mass (Active Ballast) Controller (src/dynamicCom.js)
 *
 * Zero-allocation per-frame physics strategist that dynamically glides the car's 3D ballast
 * (comX: -1.0..+1.0, comY: -0.10..+0.55, comZ: -0.55..+0.55) based on live 3D track lookahead,
 * banking, vertical loops, jump crests, airborne pitch/roll attitude, wall-rub pressure,
 * tire wear, and side-by-side opponent proximity.
 */

const _fr0 = { s: 0, pos: new THREE.Vector3(), yaw: 0, slope: 0, curvature: 0, bank: 0, isGap: false, widthMult: 1, T: new THREE.Vector3(), R: new THREE.Vector3(), U: new THREE.Vector3() };
const _fr1 = { s: 0, pos: new THREE.Vector3(), yaw: 0, slope: 0, curvature: 0, bank: 0, isGap: false, widthMult: 1, T: new THREE.Vector3(), R: new THREE.Vector3(), U: new THREE.Vector3() };
const _fr2 = { s: 0, pos: new THREE.Vector3(), yaw: 0, slope: 0, curvature: 0, bank: 0, isGap: false, widthMult: 1, T: new THREE.Vector3(), R: new THREE.Vector3(), U: new THREE.Vector3() };
const _fr3 = { s: 0, pos: new THREE.Vector3(), yaw: 0, slope: 0, curvature: 0, bank: 0, isGap: false, widthMult: 1, T: new THREE.Vector3(), R: new THREE.Vector3(), U: new THREE.Vector3() };
const _rel = new THREE.Vector3();

function sampleAt(spline, sVal, out) {
  let s = sVal;
  if (spline.isLoop) {
    s = ((s % spline.length) + spline.length) % spline.length;
  } else {
    s = Math.max(0, Math.min(spline.length - 0.1, s));
  }
  if (spline.sampleInto) return spline.sampleInto(s, out);
  const f = spline.sample(s);
  out.s = f.s;
  out.pos.copy(f.pos);
  out.yaw = f.yaw;
  out.slope = f.slope;
  out.curvature = f.curvature;
  out.bank = f.bank;
  out.isGap = f.isGap;
  out.widthMult = f.widthMult || 1;
  out.T.copy(f.T);
  out.R.copy(f.R);
  out.U.copy(f.U);
  return out;
}

function slew(cur, target, maxStep) {
  const diff = target - cur;
  if (Math.abs(diff) <= maxStep) return target;
  return cur + Math.sign(diff) * maxStep;
}

export function createDynamicComController() {
  const carStatus = Array.from({ length: 5 }, () => ({
    mode: '稳态巡航',
    tx: 0,
    ty: 0.05,
    tz: 0,
  }));

  function reset() {
    for (let i = 0; i < carStatus.length; i++) {
      carStatus[i].mode = '待命';
      carStatus[i].tx = 0;
      carStatus[i].ty = 0.05;
      carStatus[i].tz = 0;
    }
  }

  /**
   * Computes and smoothly applies the optimal live 3D CoM for one AI-controlled car.
   */
  function updateCar({
    idx,
    dt,
    ent,
    tel,
    sCur,
    spline,
    trackId,
    activeIndices,
    carEntities,
  }) {
    const st = carStatus[idx];
    if (!ent || !ent.setLiveCom || !ent.getLiveCom || !tel || !spline) return st;

    const cur = ent.getLiveCom();
    if (cur.mass <= 0.05) {
      st.mode = '无配重块';
      return st;
    }

    // During pit service / pit lane, return cleanly to low neutral
    if (tel.pitState && tel.pitState !== 'none') {
      const nx = slew(cur.x, 0.0, dt * 3.0);
      const ny = slew(cur.y, -0.05, dt * 1.8);
      const nz = slew(cur.z, 0.0, dt * 2.5);
      ent.setLiveCom(nx, ny, nz);
      st.mode = '维修区居中';
      st.tx = 0; st.ty = -0.05; st.tz = 0;
      return st;
    }

    const speedMs = Math.max(0, (tel.speedKmh || 0) / 3.6);
    const speedFactor = Math.min(1.0, speedMs / 28.0);
    const tireWear = tel.tireWear !== undefined ? tel.tireWear : 1.0;
    const wornAmp = 1.0 + Math.max(0, 0.55 - tireWear) * 0.65;

    // 4-point dynamic lookahead scaled by speed so AI anticipates corners/jumps/crests early!
    const d1 = Math.max(8, Math.min(16, speedMs * 0.34));
    const d2 = d1 * 2.1;
    const d3 = d1 * 3.3;
    sampleAt(spline, sCur, _fr0);
    sampleAt(spline, sCur + d1, _fr1);
    sampleAt(spline, sCur + d2, _fr2);
    sampleAt(spline, sCur + d3, _fr3);

    // Exact world-space lateral turn signs: >0 => RIGHT turn (+Z inside), <0 => LEFT turn (-Z inside)
    const turnNow = _fr1.T.dot(_fr0.R);
    const turnMid = _fr2.T.dot(_fr1.R);
    const turnFar = _fr3.T.dot(_fr2.R);
    const turnBlended = turnNow * 0.58 + turnMid * 0.30 + turnFar * 0.12;

    // Vertical curvature: >0 => climbing/looping up, <0 => cresting into steep plunge
    const upBendNow = _fr1.T.dot(_fr0.U);
    const slopeDrop = _fr1.T.y - _fr0.T.y;

    let tx = 0.14;
    let ty = -0.10; // Ultra-low CoM is physically superior for cornering stability & anti-roll
    let tz = 0.0;
    let mode = '极速贴地';

    const groundedCount = tel.groundedCount !== undefined ? tel.groundedCount : (tel.grounded ? 4 : 0);
    const inLoop = _fr0.U.y < 0.74 || _fr1.U.y < 0.74 || upBendNow > 0.16;
    const gapAhead = _fr1.isGap || _fr2.isGap;

    if (groundedCount === 0 && speedMs > 8.0) {
      // 1) MID-AIR GYRO ATTITUDE CONTROL: align nose cleanly with flight slope & level roll for 4-wheel touchdown!
      const lv = ent.body.linvel();
      const vNorm = Math.max(1.0, Math.hypot(lv.x, lv.y, lv.z));
      const velPitch = lv.y / vNorm;
      const carPitch = tel.fwd ? tel.fwd.y : 0;
      const pitchErr = carPitch - velPitch; // >0 nose too high -> push weight forward (+X); <0 nose diving -> pull weight back (-X)
      const rollErr = tel.right ? tel.right.y : 0; // >0 right side high (rolling left) -> shift weight right (+Z)

      tx = THREE.MathUtils.clamp(pitchErr * 3.8, -0.98, 0.98);
      tz = THREE.MathUtils.clamp(rollErr * 2.2, -0.52, 0.52);
      ty = Math.abs(rollErr) > 0.15 ? 0.16 : -0.04;
      mode = '空中主动调姿';
    } else if (gapAhead) {
      // 2) GAP JUMP PRE-TAKEOFF: shift ballast rearward so nose stays buoyed & level off the lip!
      tx = -0.62;
      ty = -0.06;
      tz = 0.0;
      mode = '飞跃起跳配平';
    } else if (inLoop) {
      // 3) 360° VERTICAL LOOP: lock dead-center laterally, ultra-low vertically, subtle nose weight to hug radius!
      tx = 0.28;
      ty = -0.10;
      tz = 0.0;
      mode = '360°回环压轨';
    } else {
      // 4) CORNERING + CRESTS + WASHBOARD + WALL ESCAPE + SIDE-BY-SIDE DEFENSE
      const absTurn = Math.abs(turnBlended);
      // Bank relief: if track is banked into the turn, slightly less lateral counter-lean is needed
      const bankComp = Math.sin(_fr0.bank || 0) * 0.22;
      const latDemand = Math.max(0, absTurn * (1.55 + speedFactor * 1.45) * wornAmp - Math.abs(bankComp));

      if (absTurn > 0.025) {
        // Lean inside the corner (+Z for right turn, -Z for left turn)
        tz = Math.sign(turnBlended) * Math.min(0.52, latDemand * 0.95);
        ty = -0.10;

        // Trail-In (front bite) vs Corner Exit (rear stability)
        if (Math.abs(turnMid) > Math.abs(turnNow) + 0.015) {
          tx = 0.48; // Entering corner: plant front tires
          mode = turnBlended > 0 ? '入右弯压头内倾' : '入左弯压头内倾';
        } else if (Math.abs(turnNow) > Math.abs(turnFar) + 0.015) {
          tx = -0.26; // Exiting corner: stabilize rear drive
          mode = turnBlended > 0 ? '出右弯稳尾加速' : '出左弯稳尾加速';
        } else {
          tx = 0.20;
          mode = turnBlended > 0 ? '右弯弯心内压' : '左弯弯心内压';
        }
      } else if (slopeDrop < -0.09) {
        // Steep crest into downhill plunge: weight nose forward to prevent airborne hop!
        tx = 0.68;
        ty = -0.10;
        tz = 0.0;
        mode = '下坡压头贴轨';
      } else if (trackId === 'serpent') {
        // Washboard ripples: slightly rear-biased low CoM skims crests smoothly
        tx = -0.30;
        ty = -0.10;
        tz = 0.0;
        mode = '搓衣板稳姿';
      } else if (tel.draftFactor > 0.25) {
        // High-speed slipstream tow: razor-straight ultra-low aero stance
        tx = 0.18;
        ty = -0.10;
        tz = 0.0;
        mode = '尾流极速压低';
      }

      // 5) WALL-RUB ESCAPE OVERRIDE: peel weight AWAY from scraping guardrail to cut scrub & wall-pinch wear!
      if (tel.rubbingWall && tel.rubbingWall !== 0) {
        const awayWall = -tel.rubbingWall; // rubbingWall = +1 (right wall) -> shift -Z (left)
        const pressBoost = Math.min(0.55, 0.36 + (tel.wallPressNorm || 0.5) * 0.14);
        tz = THREE.MathUtils.clamp(tz * 0.35 + awayWall * pressBoost, -0.55, 0.55);
        tx = Math.min(tx, 0.10);
        ty = -0.10;
        mode = '贴墙脱困省胎';
      }

      // 6) SIDE-BY-SIDE PACK PINCH DEFENSE: gently counter-lean away from close adjacent opponent
      if (activeIndices && activeIndices.length > 1 && carEntities && tel.pos && tel.fwd && tel.right) {
        let sidePush = 0;
        for (let j = 0; j < activeIndices.length; j++) {
          const oIdx = activeIndices[j];
          if (oIdx === idx || !carEntities[oIdx]) continue;
          const oPos = carEntities[oIdx].rootGroup.position;
          _rel.subVectors(oPos, tel.pos);
          const dLong = _rel.dot(tel.fwd);
          if (Math.abs(dLong) < 4.8) {
            const dLat = _rel.dot(tel.right);
            if (Math.abs(dLat) > 0.3 && Math.abs(dLat) < 2.35) {
              // Opponent on our right (+dLat) -> nudge slightly left (-Z) if not rubbing left wall
              if (Math.sign(dLat) !== -(tel.rubbingWall || 0)) {
                sidePush -= Math.sign(dLat) * (1.0 - Math.abs(dLat) / 2.35) * 0.24;
              }
            }
          }
        }
        if (Math.abs(sidePush) > 0.04) {
          tz = THREE.MathUtils.clamp(tz + sidePush, -0.55, 0.55);
          if (mode === '极速贴地') mode = '并排避让稳线';
        }
      }
    }

    // Smooth actuator carriage slew so ballast glides realistically instead of teleporting
    const nx = slew(cur.x, tx, dt * 3.6);
    const ny = slew(cur.y, ty, dt * 1.9);
    const nz = slew(cur.z, tz, dt * 2.8);
    ent.setLiveCom(nx, ny, nz);

    st.mode = mode;
    st.tx = tx;
    st.ty = ty;
    st.tz = tz;
    return st;
  }

  function getStatus(idx) {
    return carStatus[idx] || null;
  }

  return {
    reset,
    updateCar,
    getStatus,
  };
}
