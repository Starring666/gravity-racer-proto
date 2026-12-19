/**
 * F1 Chief Race Strategist AI (src/ai_strategist.js)
 *
 * Strictly obeys user tuning (NEVER modifies weight/CoM/wheels/mods).
 * Solely makes real-time F1 pit-stop strategy decisions (BOX / Stay Out) based on:
 *  1) Empirical per-car tire wear rate & baseline lap-time calibration
 *  2) Convex Multi-Stop Dynamic Programming (0-stop vs Pit-Now vs Pit-Later for 1..50 lap races)
 *  3) Live race tactics: Undercut, Rival Cover, Pit-Exit Traffic Avoidance, Clean-Air Overcut & Critical Tire Rescue
 */

const COMPOUND_PRIOR_WEAR_PER_LAP = {
  ceramic: 0.085,
  standard: 0.128,
  monster: 0.172,
};

export function createF1Strategist() {
  // Per-car persistent telemetry & strategy state (5 cars max, pre-allocated, zero GC churn!)
  const carMem = Array.from({ length: 5 }, () => ({
    stintStartWear: 1.0,
    stintStartDist: 0,
    estWearPerLap: 0.128,
    baseLapSec: 18.0,
    pitStopsDone: 0,
    wasInPit: false,
    pitEnterTime: 0,
    lastDecisionTime: -10,
    lastDecisionLap: -1,
    manualOverrideLap: -1,
    decision: 'STAY_OUT',
    reason: '赛道监控中',
    plannedPitLap: 0, // 0 = no more stops planned
    projectedFinishWear: 1.0,
    savedSec: 0,
  }));

  let calibratedPitLossSec = 4.6; // Auto-calibrated from real pit stops in this race

  function reset(carConfigs) {
    calibratedPitLossSec = 4.6;
    for (let i = 0; i < 5; i++) {
      const m = carMem[i];
      const wheel = (carConfigs && carConfigs[i] && carConfigs[i].wheel) || 'standard';
      m.stintStartWear = 1.0;
      m.stintStartDist = 0;
      m.estWearPerLap = COMPOUND_PRIOR_WEAR_PER_LAP[wheel] || 0.128;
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
   * Physics-matched nonlinear lap time multiplier as a function of remaining tire wear (0..1).
   * Mirrors car.js: rollDrag (1 + 4.5w + 4w²), wearScrubF (4.2w²), latGrip (-76%w), draft (-72%w).
   */
  function lapTimeAtWear(baseLap, wear) {
    const w = Math.max(0, Math.min(1, 1.0 - wear));
    return baseLap * (1.0 + 0.045 * w + 0.24 * w * w + 0.14 * w * w * w);
  }

  /** Total time to run `nLaps` consecutive laps starting at `startWear` without pitting. */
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

  /**
   * Minimum total time to complete `nLaps` starting on FRESH tires (wear = 1.0),
   * allowing 0..maxStops additional pit stops (by convexity, equal-length stints are optimal!).
   */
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

  /** Notify strategist when a car completes a clean lap (used to calibrate real pace). */
  function onLapCompleted(idx, lapTimeSec, avgWear) {
    const m = carMem[idx];
    if (!m || !Number.isFinite(lapTimeSec) || lapTimeSec < 6 || lapTimeSec > 65) return;
    // Normalize out tire wear penalty to estimate true fresh-tire baseline lap time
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

  /**
   * Main real-time evaluation tick (called ~4Hz from main.js during F1 loop racing).
   * Returns an array of radio announcements if any AI car just changed its pit call.
   */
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

    // 1) Update empirical wear rate & pit-stop calibration for ALL active cars
    for (let i = 0; i < activeIndices.length; i++) {
      const idx = activeIndices[i];
      const ent = carEntities[idx];
      const rs = carRaceStates[idx];
      const m = carMem[idx];
      if (!ent || !rs || rs.status !== 'racing') continue;

      const wear = ent.getTireWear ? ent.getTireWear() : 1.0;
      const pState = ent.getPitState ? ent.getPitState() : 'none';
      const totalDist = getCarTotalDist(idx);

      // Track pit stop completion & reset stint baseline
      if (pState !== 'none' && !m.wasInPit) {
        m.wasInPit = true;
        m.pitEnterTime = raceTime;
      } else if (pState === 'none' && m.wasInPit) {
        m.wasInPit = false;
        m.pitStopsDone++;
        m.stintStartWear = wear;
        m.stintStartDist = totalDist;
        // Calibrate pit loss roughly from actual time spent inside pit zone vs normal straight transit
        const pitDuration = raceTime - m.pitEnterTime;
        if (pitDuration > 2.0 && pitDuration < 16.0) {
          const normalTransit = (pz.exitEnd - pz.entryStart) / Math.max(22, (carSpeeds[idx] || 110) / 3.6);
          const obsLoss = Math.max(3.2, Math.min(8.5, pitDuration - normalTransit + 0.8));
          calibratedPitLossSec = calibratedPitLossSec * 0.65 + obsLoss * 0.35;
        }
      }

      // Live empirical wear-per-lap estimation
      const stintLaps = (totalDist - m.stintStartDist) / lapLen;
      if (stintLaps >= 0.35 && wear < m.stintStartWear - 0.01) {
        const wheel = (carConfigs[idx] && carConfigs[idx].wheel) || 'standard';
        const prior = COMPOUND_PRIOR_WEAR_PER_LAP[wheel] || 0.128;
        const emp = (m.stintStartWear - wear) / stintLaps;
        const blend = Math.min(0.82, stintLaps * 0.45);
        m.estWearPerLap = Math.max(0.05, Math.min(0.38, emp * blend + prior * (1.0 - blend)));
      }

      // Fallback baseline lap time during Lap 1 before a full lap is recorded
      if (rs.lap <= 1 && raceTime > 4.0) {
        const spdMs = Math.max(18, (carSpeeds[idx] || 95) / 3.6);
        m.baseLapSec = Math.max(11, Math.min(35, lapLen / spdMs));
      }
    }

    // 2) Run F1 Race Strategy Engine for each AI-enabled car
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
      const sCur = carS[idx] || 0;
      const curLap = rs.lap || 1;
      const lapsAfterThis = Math.max(0, totalLaps - curLap); // full laps remaining AFTER crossing finish line
      const fracLapLeft = Math.max(0, (lapLen - sCur) / lapLen);
      const totalLapsLeft = lapsAfterThis + fracLapLeft;

      // Update projected finish wear for live UI readout
      m.projectedFinishWear = Math.max(0, wear - totalLapsLeft * m.estWearPerLap);

      if (pState !== 'none') {
        m.decision = 'IN_PIT';
        m.reason = '正在维修区换胎';
        continue;
      }

      // Respect manual user override for the remainder of the current lap
      if (m.manualOverrideLap === curLap) {
        m.decision = pReq ? 'MANUAL_BOX' : 'MANUAL_STAY';
        m.reason = pReq ? '人工接管：本圈进站' : '人工接管：继续留在赛道';
        continue;
      }

      // Throttle re-evaluation to ~4Hz (0.25s)
      if (raceTime - m.lastDecisionTime < 0.25) continue;
      m.lastDecisionTime = raceTime;

      // Final lap guard: NEVER pit on the final lap (pit entry is 74m before checkered flag!)
      if (lapsAfterThis <= 0) {
        m.decision = 'FINAL_SPRINT';
        m.plannedPitLap = 0;
        m.reason = '最后一圈全力冲刺';
        if (pReq) ent.requestPit(false);
        continue;
      }

      // If we already passed the pit entry commit line this lap, wait until next lap's window
      const pastPitEntry = sCur > pz.entryStart + 1.5;

      // --- A. Convex Dynamic Programming: Pit THIS Lap vs Optimal Stay-Out ---
      const wearAtPitEntry = Math.max(0, wear - Math.max(0, (pz.entryStart - sCur) / lapLen) * m.estWearPerLap);
      const pitNowTotal = calibratedPitLossSec + optimalFreshFinishTime(m.baseLapSec, m.estWearPerLap, lapsAfterThis, calibratedPitLossSec);

      // Option 0: 0 more stops (stay out all the way to finish)
      let bestStayOutTotal = stintTime(m.baseLapSec, wearAtPitEntry, m.estWearPerLap, lapsAfterThis);
      let bestPlannedPitLap = 0; // 0 = no stop needed

      // Option k: stay out `waitLaps` (1..lapsAfterThis-1) more laps, then pit and finish optimally
      for (let waitLaps = 1; waitLaps < lapsAfterThis; waitLaps++) {
        const wearBeforeFuturePit = Math.max(0, wearAtPitEntry - waitLaps * m.estWearPerLap);
        const tStay =
          stintTime(m.baseLapSec, wearAtPitEntry, m.estWearPerLap, waitLaps) +
          calibratedPitLossSec +
          optimalFreshFinishTime(m.baseLapSec, m.estWearPerLap, lapsAfterThis - waitLaps, calibratedPitLossSec);
        if (tStay < bestStayOutTotal) {
          bestStayOutTotal = tStay;
          bestPlannedPitLap = curLap + waitLaps;
        }
      }

      const pitAdvantageSec = bestStayOutTotal - pitNowTotal; // >0 means pitting NOW is mathematically faster!
      m.savedSec = pitAdvantageSec;
      m.plannedPitLap = pitAdvantageSec > 0 ? curLap : bestPlannedPitLap;

      // --- B. Real-Time Tactical Situation Analysis (Gaps, Undercut, Cover, Traffic) ---
      const myDist = getCarTotalDist(idx);
      const mySpdMs = Math.max(16, (carSpeeds[idx] || 100) / 3.6);
      const pitLossDist = calibratedPitLossSec * mySpdMs;
      const rejoinDist = myDist - pitLossDist;

      let closestAheadGap = Infinity;
      let closestAheadWear = 1.0;
      let closestAheadPitting = false;
      let closeRivalPitting = false;
      let rejoinTrafficCount = 0;

      for (let j = 0; j < activeIndices.length; j++) {
        const oIdx = activeIndices[j];
        if (oIdx === idx) continue;
        const oRs = carRaceStates[oIdx];
        const oEnt = carEntities[oIdx];
        if (!oRs || oRs.status !== 'racing' || !oEnt) continue;

        const oDist = getCarTotalDist(oIdx);
        const oWear = oEnt.getTireWear ? oEnt.getTireWear() : 1.0;
        const oPitState = oEnt.getPitState ? oEnt.getPitState() : 'none';
        const oPitReq = oEnt.isPitRequested ? oEnt.isPitRequested() : false;
        const oPitting = oPitState !== 'none' || oPitReq;

        const dAhead = oDist - myDist;
        if (dAhead > 0 && dAhead < closestAheadGap) {
          closestAheadGap = dAhead;
          closestAheadWear = oWear;
          closestAheadPitting = oPitting;
        }
        // Close rival (within ±85m ≈ ±2.6s) committing to pit
        if (Math.abs(dAhead) < 85 && oPitting) {
          closeRivalPitting = true;
        }
        // Traffic cluster near predicted pit-exit rejoin point
        const dRejoin = oDist - rejoinDist;
        if (dRejoin > -12 && dRejoin < 40 && oWear < 0.55 && !oPitting) {
          rejoinTrafficCount++;
        }
      }

      // --- C. Final Strategic Call ---
      let wantBox = false;
      let reason = bestPlannedPitLap > 0
        ? `计划第 ${bestPlannedPitLap} 圈进站`
        : '一停到底 / 无需进站';

      if (wearAtPitEntry < 0.16 && lapsAfterThis >= 1) {
        // 1) Emergency critical tire rescue
        wantBox = true;
        reason = '轮胎濒临报废 · 紧急进站';
      } else if (pitAdvantageSec >= 0.35) {
        // 2) Mathematically optimal pit window
        if (rejoinTrafficCount >= 2 && wearAtPitEntry > 0.25 && pitAdvantageSec < 1.35) {
          // Delay 1 lap to avoid emerging into a slow traffic cluster!
          wantBox = false;
          m.plannedPitLap = curLap + 1;
          reason = '避开出站慢车阵 · 延后1圈';
        } else {
          wantBox = true;
          reason = `最优进站窗口 (省 ${pitAdvantageSec.toFixed(1)}s)`;
        }
      } else if (
        closestAheadGap < 55 &&
        !closestAheadPitting &&
        closestAheadWear < 0.62 &&
        wearAtPitEntry < 0.68 &&
        pitAdvantageSec > -0.85 &&
        lapsAfterThis >= 2
      ) {
        // 3) F1 Undercut! Stuck behind worn-tire rival -> pit early for clean air!
        wantBox = true;
        reason = 'Undercut 提前进站反超';
      } else if (
        closeRivalPitting &&
        wearAtPitEntry < 0.70 &&
        pitAdvantageSec > -1.05 &&
        lapsAfterThis >= 1
      ) {
        // 4) Cover close rival's pit stop!
        wantBox = true;
        reason = '防守响应对手进站';
      } else if (closestAheadGap > 75 && wearAtPitEntry > 0.44 && bestPlannedPitLap === curLap + 1) {
        // 5) Clean-air Overcut extension
        wantBox = false;
        reason = '干净空气推进 · Overcut 晚进站';
      }

      m.decision = wantBox ? 'BOX' : 'STAY_OUT';
      m.reason = reason;

      // Only toggle the car's pit request BEFORE the pit entry commit line (s <= entryStart + 1.5),
      // and specifically once the car is in the second half of the lap (s >= 240m) so decisions reflect latest race state!
      if (!pastPitEntry && sCur >= 240) {
        if (wantBox && !pReq) {
          ent.requestPit(true);
          if (m.lastDecisionLap !== curLap) {
            m.lastDecisionLap = curLap;
            announcements.push({
              carIdx: idx,
              action: 'BOX',
              reason,
              wearPct: Math.round(wear * 100),
            });
          }
        } else if (!wantBox && pReq && sCur < pz.guideStart - 12) {
          // Cancel early if race situation changed before committing to pit lane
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
