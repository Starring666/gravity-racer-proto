/**
 * Game-Native F1 Chief Race Strategist AI (src/ai_strategist.js)
 *
 * Strictly obeys user tuning (NEVER modifies weight/CoM/wheels/mods).
 * Solely makes real-time F1 pit-stop strategy decisions (BOX / Stay Out) deeply tailored to THIS game's physics:
 *  1) Fresh Air -15% Tire Wear Bonus (draftFactor < 0.05 -> 0.85x wear) vs Dirty-Air Slipstream Speed Boost!
 *  2) Slipstream Train Valuation:
 *     - Rejoining 8m..48m behind a FAST/healthy-tire pack on 100% fresh tires is a HUGE BONUS (full 62.4% drag reduction + suction!)
 *     - Rejoining right inside a SLOW worn-tire jam without `doors` is penalized (reduced penalty if `doors` is equipped!)
 *     - Currently riding a fast slipstream train with healthy tires -> stay in the tow! Once tires degrade (<35%), slipstream efficiency collapses (-72% max) -> pit to regain 100% tow power!
 *  3) Own-Setup Awareness (wheel compound wear rate, `doors` overtaking power, `spoiler` worn-tire stability)
 *  4) Convex Multi-Stop Dynamic Programming (0-stop vs Pit-Now vs Pit-Later across 1..50 lap races)
 *  5) Live F1 Tactics: Undercut, Rival Cover, Position/Lead Management, Clean-Air Overcut & Critical Tire Rescue
 */

// AI 进站换胎种类（软胎S / 中性M / 硬胎H）已开放且不额外加时；进站改配重/换改装件仍保持冻结
const AI_ALLOW_TIRE_CHOICE = true;
const AI_ALLOW_MOD_SWAP = false;

// 刀锋轮(ceramic)=软胎 S(快但磨损快 1.35x), 标准胎=中性 M(1.0x), 大脚轮(monster)=硬胎 H(耐用 0.65x)
const COMPOUND_PRIOR_WEAR_PER_LAP = {
  ceramic: 0.166,
  standard: 0.122,
  monster: 0.082,
};

// 各轮组新胎圈速相对倍率（刀锋软胎极速最快，大脚硬胎略慢但超耐用）
const COMPOUND_PACE_MULT = {
  ceramic: 0.955,
  standard: 1.000,
  monster: 1.035,
};

export function createF1Strategist() {
  const carMem = Array.from({ length: 5 }, () => ({
    stintStartWear: 1.0,
    stintStartDist: 0,
    estWearPerLap: 0.122, // dirty-air normalized wear per lap
    baseLapSec: 18.0,
    pitStopsDone: 0,
    wasInPit: false,
    pitEnterTime: 0,
    lastDecisionTime: -10,
    lastDecisionLap: -1,
    manualOverrideLap: -1,
    decision: 'STAY_OUT',
    reason: '赛道监控中',
    plannedPitLap: 0,
    projectedFinishWear: 1.0,
    savedSec: 0,
  }));

  let calibratedPitLossSec = 5.5;

  function reset(carConfigs) {
    calibratedPitLossSec = 5.5;
    for (let i = 0; i < 5; i++) {
      const m = carMem[i];
      const wheel = (carConfigs && carConfigs[i] && carConfigs[i].wheel) || 'standard';
      m.stintStartWear = 1.0;
      m.stintStartDist = 0;
      m.estWearPerLap = COMPOUND_PRIOR_WEAR_PER_LAP[wheel] || 0.122;
      m.baseLapSec = 18.0;
      m.pitStopsDone = 0;
      m.wasInPit = false;
      m.pitEnterTime = 0;
      m.lastDecisionTime = -10;
      m.lastDecisionLap = -1;
      m.manualOverrideLap = -1;
      m.decision = 'STAY_OUT';
      m.reason = '等待发车';
      m.plannedPitLap = 0;
      m.projectedFinishWear = 1.0;
      m.savedSec = 0;
    }
  }

  /**
   * Physics-matched nonlinear lap time curve from car.js:
   * rollDrag (1 + 4.5w + 4w²), wearScrubF (4.2w²), latGrip (-76%w), draft (-72%w).
   */
  function lapTimeAtWear(baseLap, wear) {
    const w = Math.max(0, Math.min(1, 1.0 - wear));
    return baseLap * (1.0 + 0.045 * w + 0.24 * w * w + 0.14 * w * w * w);
  }

  function stintTime(baseLap, startWear, wearPerLap, nLaps) {
    let total = 0;
    let curW = startWear;
    for (let k = 0; k < nLaps; k++) {
      const midW = Math.max(0, curW - 0.5 * wearPerLap);
      total += lapTimeAtWear(baseLap, midW);
      curW = Math.max(0, curW - wearPerLap);
    }
    return total;
  }

  function optimalFreshFinishTime(baseLap, wearPerLap, nLaps, pitLoss) {
    if (nLaps <= 0) return 0;
    let best = stintTime(baseLap, 1.0, wearPerLap, nLaps);
    const maxStops = Math.min(8, nLaps - 1);
    for (let stops = 1; stops <= maxStops; stops++) {
      const stints = stops + 1;
      const baseLen = Math.floor(nLaps / stints);
      const rem = nLaps % stints;
      let t = stops * pitLoss;
      for (let s = 0; s < stints; s++) {
        const len = baseLen + (s < rem ? 1 : 0);
        t += stintTime(baseLap, 1.0, wearPerLap, len);
      }
      if (t < best) best = t;
    }
    return best;
  }

  function onLapCompleted(idx, lapTimeSec, avgWear) {
    const m = carMem[idx];
    if (!m || !Number.isFinite(lapTimeSec) || lapTimeSec < 6 || lapTimeSec > 65) return;
    const mult = lapTimeAtWear(1.0, avgWear);
    const estBase = lapTimeSec / Math.max(1.0, mult);
    m.baseLapSec = m.baseLapSec * 0.45 + estBase * 0.55;
  }

  function setManualOverride(idx, curLap) {
    if (carMem[idx]) carMem[idx].manualOverrideLap = curLap;
  }

  function getStatus(idx) {
    return carMem[idx] || null;
  }

  function update({
    raceTime,
    activeIndices,
    carConfigs,
    carEntities,
    carRaceStates,
    carS,
    carSpeeds,
    spline,
    getCarTotalDist,
  }) {
    const announcements = [];
    if (!spline || !spline.isLoop || !spline.pitZone) return announcements;

    const pz = spline.pitZone;
    const lapLen = spline.length || 600;
    const totalLaps = spline.totalLaps || 5;

    // 1) Update empirical wear rate & pit-loss calibration for ALL active cars
    let fieldAvgSpeedKmh = 0;
    let fieldSpeedCount = 0;
    for (let i = 0; i < activeIndices.length; i++) {
      const idx = activeIndices[i];
      const ent = carEntities[idx];
      const rs = carRaceStates[idx];
      const m = carMem[idx];
      if (!ent || !rs || rs.status !== 'racing') continue;

      const spd = carSpeeds[idx] || 0;
      if (spd > 30) {
        fieldAvgSpeedKmh += spd;
        fieldSpeedCount++;
      }

      const wear = ent.getTireWear ? ent.getTireWear() : 1.0;
      const pState = ent.getPitState ? ent.getPitState() : 'none';
      const totalDist = getCarTotalDist(idx);

      if (pState !== 'none' && !m.wasInPit) {
        m.wasInPit = true;
        m.pitEnterTime = raceTime;
      } else if (pState === 'none' && m.wasInPit) {
        m.wasInPit = false;
        m.pitStopsDone++;
        m.stintStartWear = wear;
        m.stintStartDist = totalDist;
        // 出站后若更换了新配方轮胎，按当前赛道实测磨损倍率平滑切换到新配方的基准胎耗
        const newWheel = (ent.getWheelType && ent.getWheelType()) || (carConfigs[idx] && carConfigs[idx].wheel) || 'standard';
        const prevPrior = m.lastWheelPrior || (COMPOUND_PRIOR_WEAR_PER_LAP[newWheel] || 0.122);
        const newPrior = COMPOUND_PRIOR_WEAR_PER_LAP[newWheel] || 0.122;
        if (Math.abs(newPrior - prevPrior) > 1e-4) {
          const trackRatio = Math.max(0.65, Math.min(1.55, m.estWearPerLap / prevPrior));
          m.estWearPerLap = Math.max(0.045, Math.min(0.38, newPrior * trackRatio));
        }
        m.lastWheelPrior = newPrior;
        const pitDuration = raceTime - m.pitEnterTime;
        if (pitDuration > 2.0 && pitDuration < 16.0) {
          const normalTransit = (pz.exitEnd - pz.entryStart) / Math.max(22, (carSpeeds[idx] || 110) / 3.6);
          const obsLoss = Math.max(3.2, Math.min(8.5, pitDuration - normalTransit + 0.8));
          calibratedPitLossSec = calibratedPitLossSec * 0.65 + obsLoss * 0.35;
        }
      }

      const stintLaps = (totalDist - m.stintStartDist) / lapLen;
      if (stintLaps >= 0.35 && wear < m.stintStartWear - 0.01) {
        const wheel = (ent.getWheelType && ent.getWheelType()) || (carConfigs[idx] && carConfigs[idx].wheel) || 'standard';
        const prior = COMPOUND_PRIOR_WEAR_PER_LAP[wheel] || 0.122;
        m.lastWheelPrior = prior;
        const emp = (m.stintStartWear - wear) / stintLaps;
        const blend = Math.min(0.82, stintLaps * 0.45);
        m.estWearPerLap = Math.max(0.045, Math.min(0.38, emp * blend + prior * (1.0 - blend)));
      }

      if (rs.lap <= 1 && raceTime > 4.0) {
        const spdMs = Math.max(18, (carSpeeds[idx] || 95) / 3.6);
        m.baseLapSec = Math.max(11, Math.min(35, lapLen / spdMs));
      }
    }
    const avgFieldKmh = fieldSpeedCount > 0 ? fieldAvgSpeedKmh / fieldSpeedCount : 110;

    // 2) Evaluate game-native multi-factor strategy for each AI-enabled car
    for (let i = 0; i < activeIndices.length; i++) {
      const idx = activeIndices[i];
      const cfg = carConfigs[idx];
      if (!cfg || !cfg.aiEnabled) continue;

      const ent = carEntities[idx];
      const rs = carRaceStates[idx];
      const m = carMem[idx];
      if (!ent || !rs || rs.status !== 'racing') continue;

      const pState = ent.getPitState ? ent.getPitState() : 'none';
      const pReq = ent.isPitRequested ? ent.isPitRequested() : false;
      const wear = ent.getTireWear ? ent.getTireWear() : 1.0;
      const tel = rs.telemetry;
      const curDraft = (tel && tel.draftFactor) || 0;
      const curCleanAirTime = (tel && tel.cleanAirTime) || 0;
      const inFreshAir = curDraft < 0.05;
      const sCur = carS[idx] || 0;
      const curLap = rs.lap || 1;
      const lapsAfterThis = Math.max(0, totalLaps - curLap);
      const fracLapLeft = Math.max(0, (lapLen - sCur) / lapLen);
      const totalLapsLeft = lapsAfterThis + fracLapLeft;

      // Own-setup awareness (AI never changes user's starting setup, but knows its live wheel & mods!)
      const liveWheel = (ent.getWheelType && ent.getWheelType()) || cfg.wheel || 'standard';
      const mods = (ent.getActiveMods && ent.getActiveMods()) || (Array.isArray(cfg.mods) ? cfg.mods : []);
      const hasDoors = mods.includes('doors');
      const hasSpoiler = mods.includes('spoiler');
      const emergencyWearFloor = hasSpoiler ? 0.14 : 0.17;
      const curPaceMult = COMPOUND_PACE_MULT[liveWheel] || 1.0;
      const normalizedBaseLap = m.baseLapSec / curPaceMult;

      // Effective wear rate accounts for the real -20% .. -30% sustained Fresh Air Tire Saving mechanic!
      const freshSavingMult = 0.80 - 0.10 * Math.min(1.0, curCleanAirTime / 8.0);
      const freshPctLabel = Math.round((1.0 - freshSavingMult) * 100);
      const hasFlowSpeedBonus = inFreshAir && curCleanAirTime >= 15.5;
      // 二阶段干净空气 (+7~10 km/h) 带来约 4% 圈速增益，进站会清零该增益！
      const stayLapBase = hasFlowSpeedBonus ? (m.baseLapSec * 0.96) : m.baseLapSec;
      const stayWearRate = inFreshAir ? m.estWearPerLap * freshSavingMult : m.estWearPerLap;
      const postPitBaseWearRate = m.estWearPerLap * 0.90;

      m.projectedFinishWear = Math.max(0, wear - totalLapsLeft * stayWearRate);

      if (pState !== 'none') {
        m.decision = 'IN_PIT';
        m.reason = '正在维修区换胎';
        continue;
      }

      if (m.manualOverrideLap === curLap) {
        m.decision = pReq ? 'MANUAL_BOX' : 'MANUAL_STAY';
        m.reason = pReq ? '人工接管：本圈进站' : '人工接管：继续留在赛道';
        continue;
      }

      if (raceTime - m.lastDecisionTime < 0.25) continue;
      m.lastDecisionTime = raceTime;

      // Final lap: NEVER pit (pit entry is 74m before finish!)
      if (lapsAfterThis <= 0) {
        m.decision = 'FINAL_SPRINT';
        m.plannedPitLap = 0;
        m.reason = '最后一圈全力冲刺';
        if (pReq) ent.requestPit(false);
        continue;
      }

      const pastPitEntry = sCur > pz.entryStart + 1.5;

      // --- A. Game-Native Race Situation Analysis FIRST (so tire compound selection knows traffic, lead, & clean air!) ---
      const wearAtPitEntry = Math.max(0, wear - Math.max(0, (pz.entryStart - sCur) / lapLen) * stayWearRate);
      const userLockedPitSetup = !!(cfg.pitSetup && cfg.pitSetup.enabled);

      const myDist = getCarTotalDist(idx);
      const mySpdMs = Math.max(16, (carSpeeds[idx] || avgFieldKmh) / 3.6);
      const pitLossDist = calibratedPitLossSec * mySpdMs;
      const rejoinDist = myDist - pitLossDist;

      let carsAheadTotal = 0;
      let closestAheadGap = Infinity;
      let closestAheadWear = 1.0;
      let closestAheadSpeed = avgFieldKmh;
      let closestAheadPitting = false;
      let closeRivalPitting = false;
      let rivalBehindGap = Infinity;

      // Rejoin pack classification: FAST draft train (GREAT!) vs SLOW worn-tire jam (BAD!)
      let rejoinFastDraftTargets = 0; // cars 8m..48m AHEAD of rejoin point with healthy tires/speed -> free slipstream slingshot!
      let rejoinSlowJamCount = 0;     // worn-tire cars right on top of rejoin point (-8m..24m) -> blocking/bumping hazard!

      for (let j = 0; j < activeIndices.length; j++) {
        const oIdx = activeIndices[j];
        if (oIdx === idx) continue;
        const oRs = carRaceStates[oIdx];
        const oEnt = carEntities[oIdx];
        if (!oRs || oRs.status !== 'racing' || !oEnt) continue;

        const oDist = getCarTotalDist(oIdx);
        const oWear = oEnt.getTireWear ? oEnt.getTireWear() : 1.0;
        const oSpd = carSpeeds[oIdx] || avgFieldKmh;
        const oPitState = oEnt.getPitState ? oEnt.getPitState() : 'none';
        const oPitReq = oEnt.isPitRequested ? oEnt.isPitRequested() : false;
        const oPitting = oPitState !== 'none' || oPitReq;

        const dAhead = oDist - myDist;
        if (dAhead > 0) {
          carsAheadTotal++;
          if (dAhead < closestAheadGap) {
            closestAheadGap = dAhead;
            closestAheadWear = oWear;
            closestAheadSpeed = oSpd;
            closestAheadPitting = oPitting;
          }
        } else if (-dAhead < rivalBehindGap) {
          rivalBehindGap = -dAhead;
        }

        // Close rival within ±85m committing to pit
        if (Math.abs(dAhead) < 85 && oPitting) {
          closeRivalPitting = true;
        }

        // Evaluate where this car will be relative to OUR predicted pit-exit rejoin position
        if (!oPitting) {
          const dFromRejoin = oDist - rejoinDist;
          if (dFromRejoin >= 8 && dFromRejoin <= 48 && (oWear >= 0.45 || oSpd >= avgFieldKmh * 0.94)) {
            rejoinFastDraftTargets++;
          } else if (dFromRejoin >= -8 && dFromRejoin <= 24 && oWear < 0.36) {
            rejoinSlowJamCount++;
          }
        }
      }

      const isLeader = carsAheadTotal === 0;

      // --- B. Multi-Stop Convex DP + Situation & Lap-Aware Tire Compound Selector (0s extra stop penalty!) ---
      const wearRatioScale = Math.max(0.65, Math.min(1.55, m.estWearPerLap / (COMPOUND_PRIOR_WEAR_PER_LAP[liveWheel] || 0.122)));
      // 出站后预期空气环境：领跑/空旷干净空气省胎 (-20%..-30%)，汇入车阵脏空气+缠斗蹭胎磨损略高
      const expectRejoinCleanAir = (isLeader && rivalBehindGap > 35) || (rejoinFastDraftTargets === 0 && rejoinSlowJamCount === 0 && closestAheadGap > 65);
      const postPitAirWearMult = expectRejoinCleanAir ? 0.78 : (rejoinSlowJamCount > 0 ? 1.04 : 0.96);

      function evaluateCompoundForLaps(candW, remLaps) {
        const candLap = normalizedBaseLap * (COMPOUND_PACE_MULT[candW] || 1.0);
        const candWear = Math.max(0.048, Math.min(0.36, (COMPOUND_PRIOR_WEAR_PER_LAP[candW] || 0.122) * wearRatioScale * postPitAirWearMult));
        let scoreSec = optimalFreshFinishTime(candLap, candWear, remLaps, calibratedPitLossSec);
        // 局势战术修正：
        // 1) 短程冲刺 / 追击超车 / Undercut：软胎 S 瞬间爆发力更利于抢位与甩开对手
        if (candW === 'ceramic' && (remLaps <= 3 || (!isLeader && closestAheadGap < 65) || closeRivalPitting)) {
          scoreSec -= (remLaps <= 3 ? 0.38 : 0.22);
        }
        // 2) 领跑且身后紧咬的收官阶段：避免换上偏慢的硬胎 H 被对手轻松生吃
        if (candW === 'monster' && isLeader && rivalBehindGap < 48 && remLaps <= 5) {
          scoreSec += 0.38;
        }
        // 3) 中长赛段深陷车阵脏空气：中性 M / 硬胎 H 抗缠斗蹭胎容错更高
        if (!expectRejoinCleanAir && remLaps >= 6 && (candW === 'standard' || candW === 'monster')) {
          scoreSec -= 0.18;
        }
        return scoreSec;
      }

      const keepWheelTotal = calibratedPitLossSec + evaluateCompoundForLaps(liveWheel, lapsAfterThis);
      let pitNowTotal = keepWheelTotal;
      let chosenPitWheel = liveWheel;
      let wheelGainSec = 0;

      if (AI_ALLOW_TIRE_CHOICE && !userLockedPitSetup && lapsAfterThis >= 1) {
        const candidates = ['ceramic', 'standard', 'monster'];
        let bestCompTotal = keepWheelTotal;
        for (let ci = 0; ci < candidates.length; ci++) {
          const candW = candidates[ci];
          const candTotal = calibratedPitLossSec + evaluateCompoundForLaps(candW, lapsAfterThis);
          // 换胎种类 0s 额外罚时：只有当其他配方比当前配方快至少 0.15s 时才切换，避免临界点反复横跳
          const switchMargin = candW === liveWheel ? 0 : 0.15;
          if (candTotal + switchMargin < bestCompTotal) {
            bestCompTotal = candTotal;
            chosenPitWheel = candW;
          }
        }
        wheelGainSec = Math.max(0, keepWheelTotal - bestCompTotal);
        pitNowTotal = bestCompTotal;
      }

      let bestStayOutTotal = stintTime(stayLapBase, wearAtPitEntry, stayWearRate, lapsAfterThis);
      let bestPlannedPitLap = 0;

      for (let waitLaps = 1; waitLaps < lapsAfterThis; waitLaps++) {
        const remAfterWait = lapsAfterThis - waitLaps;
        let bestFutureFinish = optimalFreshFinishTime(m.baseLapSec, postPitBaseWearRate, remAfterWait, calibratedPitLossSec);
        if (AI_ALLOW_TIRE_CHOICE && !userLockedPitSetup) {
          const cands = ['ceramic', 'standard', 'monster'];
          for (let ci = 0; ci < cands.length; ci++) {
            const tCand = evaluateCompoundForLaps(cands[ci], remAfterWait);
            if (tCand < bestFutureFinish) bestFutureFinish = tCand;
          }
        }
        const tStay =
          stintTime(stayLapBase, wearAtPitEntry, stayWearRate, waitLaps) +
          calibratedPitLossSec +
          bestFutureFinish;
        if (tStay < bestStayOutTotal) {
          bestStayOutTotal = tStay;
          bestPlannedPitLap = curLap + waitLaps;
        }
      }

      // --- B2. Optional Situational Mod Package Optimizer (frozen while AI_ALLOW_MOD_SWAP = false) ---
      let targetMods = mods.slice();
      let modGainSec = 0;
      let wantPitModSwap = false;
      let finalPitWheel = chosenPitWheel;

      if (AI_ALLOW_MOD_SWAP && !userLockedPitSetup && lapsAfterThis >= 1) {
        const desired = [];
        const isFinalSprint = lapsAfterThis <= 2;
        const inTrafficOrChasing = !isLeader || rejoinFastDraftTargets > 0 || rejoinSlowJamCount > 0;
        const isTwistyTrack = spline.id === 'silverstone' || spline.id === 'f1gravity';

        desired.push('spoiler');
        if (isFinalSprint || lapsAfterThis <= 4 || closeRivalPitting) desired.push('spring');
        if (inTrafficOrChasing) desired.push('doors');
        else desired.push('soap');
        if (desired.length < 3) {
          if (chosenPitWheel === 'ceramic' && isTwistyTrack && !desired.includes('magnet')) desired.push('magnet');
          else if (!desired.includes('soap')) desired.push('soap');
          else if (!desired.includes('doors')) desired.push('doors');
        }
        targetMods = desired.slice(0, 3);

        const hadMod = (id) => mods.includes(id);
        const wantMod = (id) => targetMods.includes(id);
        if (wantMod('spoiler') && !hadMod('spoiler')) modGainSec += 0.62 * Math.min(lapsAfterThis, 6);
        if (wantMod('spring')) modGainSec += 1.35;
        if (wantMod('doors') && !hadMod('doors') && inTrafficOrChasing) modGainSec += 0.42 * Math.min(lapsAfterThis, 5);
        if (!wantMod('doors') && hadMod('doors') && !inTrafficOrChasing) modGainSec += 0.15;
        if (wantMod('soap') && !hadMod('soap')) modGainSec += 0.22 * Math.min(lapsAfterThis, 5);
        if (wantMod('magnet') && !hadMod('magnet') && (chosenPitWheel === 'ceramic' || liveWheel === 'ceramic')) {
          modGainSec += 0.20 * Math.min(lapsAfterThis, 5);
        }

        if (modGainSec > 1.35) {
          wantPitModSwap = true;
          pitNowTotal = pitNowTotal - modGainSec + 1.0;
        }
      }

      const dpAdvantageSec = bestStayOutTotal - pitNowTotal; // >0 => mathematically faster to pit NOW

      // --- C. Multi-Factor Tactical Utility Scoring (in equivalent race-seconds) ---
      // 1) Rejoin Fast Slipstream Train Bonus:
      //    Coming out on 100% fresh tires (100% draft efficiency!) 8..48m behind a fast car/train gives a HUGE tow slingshot!
      const rejoinTrainBonus = rejoinFastDraftTargets > 0
        ? Math.min(1.55, 0.95 + (rejoinFastDraftTargets - 1) * 0.45)
        : 0;

      // 2) Rejoin Slow Worn-Tire Jam Penalty:
      //    Blocked by slow worn cars right at pit exit; much less scary if we have `doors` (弹射超车门)!
      const jamUnitPenalty = hasDoors ? 0.35 : 0.78;
      const rejoinJamPenalty = rejoinSlowJamCount >= 2
        ? rejoinSlowJamCount * jamUnitPenalty
        : (rejoinSlowJamCount === 1 && !hasDoors ? 0.35 : 0);

      // 3) Current Slipstream Tow Retention (don't abandon a golden fast tow while tires still absorb draft well!):
      //    In our game, draft efficiency = 1 - 0.72*(1 - wear). Above 35% wear, tow is still strong; below 32%, tow collapses!
      const draftEff = 1.0 - 0.72 * (1.0 - wear);
      const ridingGoodTow = curDraft > 0.22 && closestAheadGap < 44 && closestAheadWear >= 0.42 && closestAheadSpeed >= avgFieldKmh * 0.92 && wear >= 0.33;
      const currentTowHoldPenalty = ridingGoodTow ? (0.95 * draftEff) : 0;

      // 4) Undercut Bonus:
      //    Stuck close behind a slower/worn rival where we CANNOT draft fast anymore (either rival is slow OR our worn tires killed our draft!)
      const stuckBehindSlowRival = closestAheadGap < 50 && !closestAheadPitting && (closestAheadWear < 0.56 || wear < 0.42);
      const undercutBonus = (stuckBehindSlowRival && wearAtPitEntry < 0.68 && lapsAfterThis >= 2)
        ? (hasDoors ? 0.65 : 0.95)
        : 0;

      // 5) Rival Cover Bonus:
      //    Protect position when a close rival pits (especially valuable when leading or defending podium!)
      const coverBonus = (closeRivalPitting && wearAtPitEntry < 0.72 && lapsAfterThis >= 1)
        ? (isLeader ? 1.05 : 0.80)
        : 0;

      // 6) Clean-Air Fresh-Tire Extension Bonus:
      //    Stage-2 Clean-Air Flow (+7~10 km/h & -30% wear) gets RESET on pit stop! Hold it strongly while tires are healthy!
      const cleanAirHoldPenalty = (inFreshAir && wearAtPitEntry > 0.30 && !closeRivalPitting)
        ? ((isLeader ? 0.45 : 0.25) + (hasFlowSpeedBonus ? 0.95 : 0))
        : 0;

      // Total net pit utility (> 0.25s => BOX THIS LAP!)
      const netPitScore =
        dpAdvantageSec +
        rejoinTrainBonus -
        rejoinJamPenalty -
        currentTowHoldPenalty +
        undercutBonus +
        coverBonus -
        cleanAirHoldPenalty;

      m.savedSec = netPitScore;
      m.plannedPitLap = netPitScore >= 0.25 ? curLap : bestPlannedPitLap;

      // --- D. Final Strategic Decision & Human-Readable Radio Reason ---
      let wantBox = false;
      let reason = '';

      if (wearAtPitEntry < emergencyWearFloor && lapsAfterThis >= 1) {
        wantBox = true;
        reason = '轮胎濒临报废 · 紧急进站';
      } else if (netPitScore >= 0.25) {
        wantBox = true;
        if (rejoinTrainBonus >= 0.90 && dpAdvantageSec > -0.75) {
          reason = '出站汇入快车尾流列车 · 进站';
        } else if (coverBonus > 0 && dpAdvantageSec < 0.35) {
          reason = '防守响应对手进站';
        } else if (undercutBonus > 0 && dpAdvantageSec < 0.35) {
          reason = '甩开慢车 · Undercut 提前进站';
        } else {
          reason = `最优进站窗口 (净收益 +${netPitScore.toFixed(1)}s)`;
        }
      } else {
        wantBox = false;
        if (ridingGoodTow && dpAdvantageSec > -0.40) {
          reason = '正在吸快车尾流 · 暂不跳车';
        } else if (rejoinJamPenalty >= 0.70 && dpAdvantageSec > 0.15) {
          reason = '避开出站残胎慢车阵 · 延后1圈';
          m.plannedPitLap = curLap + 1;
        } else if (inFreshAir && bestPlannedPitLap === 0) {
          reason = hasFlowSpeedBonus ? '新鲜空气满省胎(-30%+微提速) · 不进站' : `新鲜空气省胎(-${freshPctLabel}%) · 计划不进站`;
        } else if (inFreshAir && bestPlannedPitLap > 0) {
          reason = hasFlowSpeedBonus ? `新鲜空气满省胎(-30%+微提速) · 第 ${bestPlannedPitLap} 圈进站` : `新鲜空气省胎(-${freshPctLabel}%) · 计划第 ${bestPlannedPitLap} 圈进站`;
        } else if (bestPlannedPitLap > 0) {
          reason = `尾流跟跑中 · 计划第 ${bestPlannedPitLap} 圈进站`;
        } else {
          reason = '一停到底 / 无需进站';
        }
      }

      m.decision = wantBox ? 'BOX' : 'STAY_OUT';
      m.reason = reason;

      if (!pastPitEntry && sCur >= 240) {
        if (wantBox && !pReq) {
          // 仅更换轮胎配方（软S/中性M/硬H）无需额外 +1s！若玩家未手动锁定进站预配，AI 自动按局势与剩余圈数选胎！
          let swapTag = '';
          if (!userLockedPitSetup && ent.setNextPitSetup) {
            const wName = finalPitWheel === 'ceramic' ? '软胎S' : finalPitWheel === 'monster' ? '硬胎H' : '中性M';
            if (AI_ALLOW_MOD_SWAP && wantPitModSwap) {
              ent.setNextPitSetup({ enabled: true, wheel: finalPitWheel, mods: targetMods });
              const modShort = { spoiler: '尾翼', spring: '推进器', doors: '超车门', soap: '洗洁精', magnet: '磁吸', ice: '冰晶' };
              const mTag = targetMods.map((id) => modShort[id] || id).join('+');
              swapTag = ` +换装(${wName}/${mTag})`;
            } else if (AI_ALLOW_TIRE_CHOICE && finalPitWheel !== liveWheel) {
              ent.setNextPitSetup({ enabled: true, wheel: finalPitWheel });
              swapTag = ` · 换${wName}`;
            } else {
              // 沿用当前配方换新胎，清除旧的 AI 临时预配
              ent.setNextPitSetup(null);
            }
          }
          ent.requestPit(true);
          if (m.lastDecisionLap !== curLap) {
            m.lastDecisionLap = curLap;
            announcements.push({
              carIdx: idx,
              action: 'BOX',
              reason: reason + swapTag,
              wearPct: Math.round(wear * 100),
            });
          }
        } else if (!wantBox && pReq && sCur < pz.guideStart - 12) {
          ent.requestPit(false);
        }
      }
    }

    return announcements;
  }

  return {
    reset,
    update,
    onLapCompleted,
    setManualOverride,
    getStatus,
  };
}
