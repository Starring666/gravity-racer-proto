/**
 * Minimalist Translucent Centered Aircraft Attitude Indicator HUD (水平仪)
 * Shows Pitch, Roll/Bank, and Heading readouts ABOVE the ring.
 */
const _isMobileHud = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
export function drawAttitudeHUD(canvas, fwd, right, up, visible) {
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, _isMobileHud ? 1.5 : 2);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!visible) return;

  const W = canvas.width / dpr;
  const H = canvas.height / dpr;
  ctx.save();
  ctx.scale(dpr, dpr);

  const cx = W * 0.5;
  const cy = H * 0.5;
  const r = Math.min(W, H) * 0.16;

  const worldPitch = Math.asin(Math.max(-1, Math.min(1, fwd.y)));
  const worldRoll = Math.atan2(right.y, up.y);
  const headingDeg = ((Math.atan2(fwd.z, fwd.x) * 180) / Math.PI + 360) % 360;
  const pitchDeg = Math.round((worldPitch * 180) / Math.PI);
  const rollDeg = Math.round((worldRoll * 180) / Math.PI);

  const strokeMain = 'rgba(26, 30, 38, 0.48)';
  const strokeSoft = 'rgba(26, 30, 38, 0.22)';
  const accentCol = 'rgba(232, 68, 42, 0.82)';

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
