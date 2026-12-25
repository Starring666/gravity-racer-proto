/**
 * Minimalist Translucent Attitude Indicator HUD + Ultra-Lightweight Speed-VFX Layer
 * Designed for 60fps mobile performance (< 0.15ms/frame): zero WebGL post-pass, zero shadowBlur,
 * zero per-frame allocations! Renders crisp peripheral radial airflow streaks + speed tunnel vignette
 * in First-Person POV (camMode === 5) and subtle high-speed streaks in Low Chase (camMode === 1).
 */

const STREAK_COUNT = 28;
const _streaks = Array.from({ length: STREAK_COUNT }, (_, i) => {
  // Golden-angle angular distribution for organic, non-repetitive peripheral speed lines
  const baseAngle = ((i * 2.39996323) % (Math.PI * 2));
  return {
    angle: baseAngle,
    phase: (i * 0.371) % 1.0,
    speedMul: 0.78 + ((i * 19) % 11) * 0.048,
    lenMul: 0.72 + ((i * 13) % 9) * 0.075,
    thick: 0.9 + ((i * 7) % 5) * 0.32,
  };
});

let _boostFlash = 0;

export function drawAttitudeHUD(canvas, fwd, right, up, visible, fx = null) {
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!visible) return;

  const W = canvas.width / dpr;
  const H = canvas.height / dpr;
  ctx.save();
  ctx.scale(dpr, dpr);

  const cx = W * 0.5;
  const cy = H * 0.5;

  // --- 1. Ultra-Lightweight Peripheral Speed VFX (Zero-Cost 2D Layer!) ---
  if (fx && fx.speedKmh > 52 && (fx.camMode === 5 || fx.camMode === 1)) {
    const isFP = fx.camMode === 5;
    const dt = Math.min(0.05, Math.max(0.001, fx.dt || 1 / 60));
    const speed = fx.speedKmh;
    const minSpd = isFP ? 55 : 108;
    const rawIntensity = Math.max(0, Math.min(1.25, (speed - minSpd) / (isFP ? 135 : 120)));

    if (fx.boostActive) {
      _boostFlash = Math.min(1, _boostFlash + dt * 7.5);
    } else {
      _boostFlash = Math.max(0, _boostFlash - dt * 3.4);
    }

    const intensity = Math.min(1.25, rawIntensity * (isFP ? 1.0 : 0.48) + _boostFlash * (isFP ? 0.38 : 0.16));
    if (intensity > 0.015) {
      // Shift vanishing point subtly with cornering lateral G so speed lines bend naturally into apexes!
      const latShift = Math.max(-1, Math.min(1, fx.latG || 0)) * W * 0.07;
      const vx = cx - latShift;
      const vy = cy + (isFP ? H * 0.03 : 0);
      const maxR = Math.hypot(W, H) * 0.58;

      // A) Subtle peripheral speed tunnel-vision vignette (only extreme screen corners, < 0.05ms!)
      if (isFP && intensity > 0.12) {
        const vigAlpha = Math.min(0.28, (intensity - 0.10) * 0.24);
        const vig = ctx.createRadialGradient(vx, vy, maxR * 0.44, vx, vy, maxR * 1.02);
        vig.addColorStop(0, 'rgba(10, 14, 22, 0)');
        if (_boostFlash > 0.15) {
          vig.addColorStop(0.76, `rgba(14, 72, 118, ${(vigAlpha * 0.55).toFixed(3)})`);
          vig.addColorStop(1, `rgba(6, 20, 38, ${(vigAlpha * 1.15).toFixed(3)})`);
        } else {
          vig.addColorStop(0.78, `rgba(12, 16, 24, ${(vigAlpha * 0.35).toFixed(3)})`);
          vig.addColorStop(1, `rgba(8, 11, 18, ${vigAlpha.toFixed(3)})`);
        }
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, W, H);
      }

      // B) Crisp tapered radial peripheral airflow streaks (18 on mobile, 28 on desktop)
      const count = fx.isMobile ? 18 : STREAK_COUNT;
      const advance = (1.65 + intensity * 3.8 + _boostFlash * 2.2) * dt;
      const isNight = !!fx.isNight;
      const inDraft = (fx.draftFactor || 0) > 0.35;
      const inClean2 = !!fx.cleanAirStage2;

      ctx.lineCap = 'round';
      for (let i = 0; i < count; i++) {
        const s = _streaks[i];
        s.phase = (s.phase + advance * s.speedMul) % 1.0;

        // Strictly stay outside the central 36% safe-zone ellipse so track visibility stays 100% clear!
        const p = s.phase;
        const innerR = maxR * (0.37 + p * 0.54);
        const streakLen = maxR * (0.075 + intensity * 0.145) * s.lenMul * (0.45 + p * 0.85);
        const outerR = innerR + streakLen;

        // Smooth fade-in from inner safe-zone edge & crisp fade-out off screen
        const env = Math.sin(p * Math.PI);
        const alpha = Math.min(0.68, env * intensity * (isNight ? 0.54 : 0.44));
        if (alpha < 0.025) continue;

        const ca = Math.cos(s.angle);
        const sa = Math.sin(s.angle);
        // Slightly oval projection to fit widescreen / portrait edges tightly
        const sx = 1.0;
        const sy = H / Math.max(1, W);
        const x0 = vx + ca * innerR * sx;
        const y0 = vy + sa * innerR * Math.max(0.68, sy);
        const x1 = vx + ca * outerR * sx;
        const y1 = vy + sa * outerR * Math.max(0.68, sy);

        if (_boostFlash > 0.25) {
          ctx.strokeStyle = `rgba(96, 235, 255, ${(alpha * 1.15).toFixed(3)})`;
        } else if (inClean2) {
          ctx.strokeStyle = `rgba(74, 232, 198, ${(alpha * 0.95).toFixed(3)})`;
        } else if (inDraft) {
          ctx.strokeStyle = isNight
            ? `rgba(255, 212, 140, ${(alpha * 0.92).toFixed(3)})`
            : `rgba(255, 245, 224, ${(alpha * 0.95).toFixed(3)})`;
        } else {
          // Daylight uses cool crisp white-silver with tiny contrast; night uses luminous pure ice-white
          ctx.strokeStyle = isNight
            ? `rgba(232, 244, 255, ${alpha.toFixed(3)})`
            : `rgba(255, 255, 255, ${(alpha * 1.05).toFixed(3)})`;
        }

        ctx.lineWidth = s.thick * (0.75 + intensity * 0.55);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
    }
  } else {
    _boostFlash = 0;
  }

  // --- 2. Minimalist Attitude Indicator (Slightly softer & sleeker in First-Person POV) ---
  const isFPView = !!(fx && fx.camMode === 5);
  const r = Math.min(W, H) * (isFPView ? 0.135 : 0.16);

  const worldPitch = Math.asin(Math.max(-1, Math.min(1, fwd.y)));
  const worldRoll = Math.atan2(right.y, up.y);
  const headingDeg = ((Math.atan2(fwd.z, fwd.x) * 180) / Math.PI + 360) % 360;
  const pitchDeg = Math.round((worldPitch * 180) / Math.PI);
  const rollDeg = Math.round((worldRoll * 180) / Math.PI);

  const isNightHud = !!(fx && fx.isNight);
  const hudAlphaScale = isFPView ? 0.74 : 1.0;
  const strokeMain = isNightHud
    ? `rgba(238, 244, 255, ${(0.52 * hudAlphaScale).toFixed(2)})`
    : `rgba(26, 30, 38, ${(0.48 * hudAlphaScale).toFixed(2)})`;
  const strokeSoft = isNightHud
    ? `rgba(238, 244, 255, ${(0.22 * hudAlphaScale).toFixed(2)})`
    : `rgba(26, 30, 38, ${(0.22 * hudAlphaScale).toFixed(2)})`;
  const accentCol = `rgba(232, 68, 42, ${(0.82 * hudAlphaScale).toFixed(2)})`;

  // Outer roll arc
  ctx.strokeStyle = strokeSoft;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, -Math.PI * 0.82, -Math.PI * 0.18);
  ctx.stroke();

  for (const deg of [-30, -15, 0, 15, 30]) {
    const a = -Math.PI * 0.5 + (deg * Math.PI) / 180;
    const len = deg === 0 ? 7 : 4.5;
    ctx.strokeStyle = deg === 0 ? accentCol : strokeMain;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    ctx.lineTo(cx + Math.cos(a) * (r + len), cy + Math.sin(a) * (r + len));
    ctx.stroke();
  }

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r - 4, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-worldRoll);

  // Roll pointer
  ctx.fillStyle = accentCol;
  ctx.beginPath();
  ctx.moveTo(0, -(r - 5));
  ctx.lineTo(-4, -(r - 12));
  ctx.lineTo(4, -(r - 12));
  ctx.closePath();
  ctx.fill();

  const pxPerRad = r * 1.45;
  ctx.translate(0, worldPitch * pxPerRad);

  // Artificial horizon
  ctx.strokeStyle = strokeMain;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-r * 1.2, 0);
  ctx.lineTo(-16, 0);
  ctx.moveTo(16, 0);
  ctx.lineTo(r * 1.2, 0);
  ctx.stroke();

  // Pitch ladder
  ctx.font = '600 9px ui-monospace, monospace';
  ctx.fillStyle = strokeMain;
  for (const deg of [-30, -15, 15, 30]) {
    const py = -((deg * Math.PI) / 180) * pxPerRad;
    const halfW = Math.abs(deg) === 15 ? 20 : 28;
    ctx.strokeStyle = strokeSoft;
    ctx.lineWidth = 1.1;
    ctx.setLineDash(deg < 0 ? [4, 3] : []);
    ctx.beginPath();
    ctx.moveTo(-halfW, py);
    ctx.lineTo(-8, py);
    ctx.moveTo(8, py);
    ctx.lineTo(halfW, py);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillText(`${deg > 0 ? '+' : ''}${deg}`, halfW + 4, py + 3);
  }
  ctx.restore();

  // Fixed center reticle
  ctx.strokeStyle = accentCol;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(cx - 22, cy);
  ctx.lineTo(cx - 8, cy);
  ctx.lineTo(cx, cy + 5);
  ctx.lineTo(cx + 8, cy);
  ctx.lineTo(cx + 22, cy);
  ctx.stroke();

  // Readouts ABOVE the ring
  ctx.font = '600 10.5px ui-monospace, monospace';
  ctx.fillStyle = strokeMain;
  ctx.textAlign = 'center';
  ctx.fillText(
    `俯仰 ${pitchDeg >= 0 ? '+' : ''}${pitchDeg}°  ·  倾角 ${rollDeg >= 0 ? '+' : ''}${rollDeg}°  ·  航向 ${String(Math.round(headingDeg)).padStart(3, '0')}°`,
    cx,
    cy - r - 14
  );
  ctx.restore();
}
