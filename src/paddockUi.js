/**
 * Paddock Link Spatial UI & Motorsport Telemetry Engine (src/paddockUi.js)
 *
 * Authentic F1 Broadcast × Race Control Pitwall interactive layer:
 * 1. High-DPI Canvas2D Technical P2P Mesh Topology Grid (monochrome carbon + F1 Red hub + Sector Teal pulses)
 * 2. Real-time 3D-to-2D Projected F1 Broadcast AR Chyrons (tracks live Three.js cars with 1px leader lines)
 * 3. Motorsport Timing-Board Text Scramble Decoder
 * 4. Procedural Tactile Pitwall Switch Micro-SFX (Web Audio API, zero asset files)
 */
import * as THREE from 'three';

const SCRAMBLE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789';

// --- 1. Procedural Tactile Pitwall Micro-SFX ---
let _sfxCtx = null;
function getSfxCtx() {
  if (_sfxCtx) {
    if (_sfxCtx.state === 'suspended') _sfxCtx.resume().catch(() => {});
    return _sfxCtx;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    _sfxCtx = new AC();
  } catch {
    return null;
  }
  return _sfxCtx;
}

export function playTactileClick(kind = 'tick') {
  const ctx = getSfxCtx();
  if (!ctx || ctx.state !== 'running') return;
  const now = ctx.currentTime;
  try {
    if (kind === 'tick') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1600, now);
      osc.frequency.exponentialRampToValueAtTime(360, now + 0.018);
      gain.gain.setValueAtTime(0.038, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.024);
    } else if (kind === 'lock') {
      [580, 870].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const t0 = now + idx * 0.04;
        osc.frequency.setValueAtTime(freq, t0);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.08, t0 + 0.075);
        gain.gain.setValueAtTime(0.046, t0);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.09);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.10);
      });
    } else if (kind === 'launch') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(1100, now);
      filt.frequency.exponentialRampToValueAtTime(260, now + 0.20);
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(440, now + 0.14);
      gain.gain.setValueAtTime(0.052, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      osc.connect(filt).connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.24);
    }
  } catch {}
}

// --- 2. Motorsport Timing-Board Text Scramble Decoder ---
export function scrambleDecode(el, targetText, durationMs = 280) {
  if (!el) return;
  const finalStr = String(targetText || '');
  if (el._scrambleRaf) cancelAnimationFrame(el._scrambleRaf);
  const start = performance.now();
  const step = (now) => {
    const p = Math.min(1, (now - start) / durationMs);
    const revealed = Math.floor(p * finalStr.length);
    let out = '';
    for (let i = 0; i < finalStr.length; i++) {
      const ch = finalStr[i];
      if (ch === ' ' || ch === '·' || ch === '/' || i < revealed) {
        out += ch;
      } else {
        out += SCRAMBLE_CHARS[(Math.floor(now * 0.045 + i * 7)) % SCRAMBLE_CHARS.length];
      }
    }
    el.textContent = out;
    if (p < 1) {
      el._scrambleRaf = requestAnimationFrame(step);
    } else {
      el.textContent = finalStr;
      el._scrambleRaf = 0;
    }
  };
  el._scrambleRaf = requestAnimationFrame(step);
}

// Architectural surfaces stay rock-solid and machined (no gimmicky 3D tilt or radial glow)
export function attachSpatialInteractions() {}

// --- 3. High-DPI Canvas2D F1 Race Control P2P Telemetry Topology ---
export function createMeshTopologyRadar(canvasEl, carColors) {
  if (!canvasEl) {
    return { render() {} };
  }
  const ctx = canvasEl.getContext('2d');
  let lastW = 0;
  let lastH = 0;

  function ensureSize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvasEl.getBoundingClientRect();
    const w = Math.max(120, Math.round(rect.width * dpr));
    const h = Math.max(70, Math.round(rect.height * dpr));
    if (w !== lastW || h !== lastH) {
      lastW = w;
      lastH = h;
      canvasEl.width = w;
      canvasEl.height = h;
    }
    return { w, h, dpr };
  }

  function render(timeSec, mpState, focusedSlot = 0) {
    if (!ctx) return;
    const { w, h, dpr } = ensureSize();
    ctx.clearRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.52;
    const rx = Math.min(w * 0.38, h * 0.96);
    const ry = h * 0.34;
    const online = mpState && mpState.role !== 'solo';
    const slots = mpState?.slots || [];

    ctx.save();
    // Crisp technical crosshair grid (F1 Telemetry Oscilloscope aesthetic)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1 * dpr;
    ctx.beginPath();
    ctx.moveTo(8 * dpr, cy); ctx.lineTo(w - 8 * dpr, cy);
    ctx.moveTo(cx, 6 * dpr); ctx.lineTo(cx, h - 6 * dpr);
    ctx.stroke();

    // Precision concentric ellipses
    for (let r = 1; r <= 2; r++) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx * (r / 2), ry * (r / 2), 0, 0, Math.PI * 2);
      ctx.strokeStyle = r === 2 ? 'rgba(255, 255, 255, 0.11)' : 'rgba(255, 255, 255, 0.055)';
      ctx.lineWidth = 1 * dpr;
      ctx.stroke();
    }

    // Subtle red/teal timing scan needle
    const sweepAng = (timeSec * 0.9) % (Math.PI * 2);
    const sx = cx + Math.cos(sweepAng) * rx;
    const sy = cy + Math.sin(sweepAng) * ry;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(sx, sy);
    ctx.strokeStyle = online ? 'rgba(0, 210, 190, 0.34)' : 'rgba(225, 6, 0, 0.36)';
    ctx.lineWidth = 1.2 * dpr;
    ctx.stroke();

    // 5 orbital car nodes
    const nodes = [];
    for (let i = 0; i < 5; i++) {
      const ang = -Math.PI * 0.5 + (i / 5) * Math.PI * 2;
      const x = cx + Math.cos(ang) * rx;
      const y = cy + Math.sin(ang) * ry;
      const sl = slots[i];
      const isHuman = !!(online && sl && sl.peerId);
      const isHost = !!(online && sl && sl.isHost);
      nodes.push({ idx: i, x, y, isHuman, isHost, color: carColors[i] || '#e2e8f0' });
    }

    // Straight crisp telemetry vectors from Host hub to each car node
    const hostNode = nodes.find((n) => n.isHost) || { x: cx, y: cy };
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (online && n.isHost) continue;

      ctx.beginPath();
      ctx.moveTo(hostNode.x, hostNode.y);
      ctx.lineTo(n.x, n.y);
      if (n.isHuman) {
        ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(0, 210, 190, 0.55)';
        ctx.lineWidth = 1.3 * dpr;
      } else {
        ctx.setLineDash([2.5 * dpr, 3.5 * dpr]);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 1 * dpr;
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // Sharp square data packet travelling on active links
      if (n.isHuman || !online) {
        const t = (timeSec * (n.isHuman ? 0.85 : 0.36) + i * 0.2) % 1;
        const px = hostNode.x + (n.x - hostNode.x) * t;
        const py = hostNode.y + (n.y - hostNode.y) * t;
        const sz = (n.isHuman ? 3.2 : 2.0) * dpr;
        ctx.fillStyle = n.isHuman ? '#00d2be' : 'rgba(225, 6, 0, 0.65)';
        ctx.fillRect(px - sz * 0.5, py - sz * 0.5, sz, sz);
      }
    }

    // Center telemetry hub diamond
    const hsz = 3.2 * dpr;
    ctx.fillStyle = online ? '#00d2be' : '#e10600';
    ctx.fillRect(cx - hsz, cy - hsz, hsz * 2, hsz * 2);

    // Draw the 5 car nodes (machined square technical markers)
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const isFocused = i === focusedSlot;
      const s = (n.isHost ? 4.4 : n.isHuman ? 3.8 : 2.8) * dpr;

      if (isFocused) {
        const os = s + 4.5 * dpr;
        ctx.strokeStyle = '#e10600';
        ctx.lineWidth = 1.2 * dpr;
        ctx.strokeRect(n.x - os, n.y - os, os * 2, os * 2);
      }

      ctx.fillStyle = n.isHuman ? n.color : 'rgba(148, 163, 184, 0.42)';
      ctx.fillRect(n.x - s, n.y - s, s * 2, s * 2);
      ctx.strokeStyle = isFocused ? '#ffffff' : 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1 * dpr;
      ctx.strokeRect(n.x - s, n.y - s, s * 2, s * 2);
    }
    ctx.restore();
  }

  return { render };
}

// --- 4. Real-Time 3D-to-2D Projected F1 Broadcast AR Chyrons ---
const _projPos = new THREE.Vector3();

export function createArCarPins(containerEl, carMeta, onPinClick) {
  const pins = new Map();

  function ensurePin(idx) {
    if (pins.has(idx)) return pins.get(idx);
    const meta = carMeta[idx];
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'pdk-ar-pin hidden';
    el.dataset.slot = String(idx);
    el.innerHTML = `
      <span class="pdk-ar-card">
        <i class="pdk-ar-swatch" style="background:${meta.colorCss}"></i>
        <span class="pdk-ar-idx">0${idx + 1}</span>
        <strong class="pdk-ar-code">${meta.code}</strong>
        <span class="pdk-ar-role">AI</span>
      </span>
      <span class="pdk-ar-stem"></span>
      <span class="pdk-ar-anchor"></span>
    `;
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      playTactileClick('lock');
      onPinClick?.(idx);
    });
    containerEl.appendChild(el);
    const rec = {
      el,
      roleEl: el.querySelector('.pdk-ar-role'),
    };
    pins.set(idx, rec);
    return rec;
  }

  function update(camera, carEntities, activeIndices, mpState, focusedSlot, viewportRect = null) {
    if (!containerEl) return;
    const vw = viewportRect ? viewportRect.width : window.innerWidth;
    const vh = viewportRect ? viewportRect.height : window.innerHeight;
    const ox = viewportRect ? viewportRect.left : 0;
    const oy = viewportRect ? viewportRect.top : 0;
    const online = mpState && mpState.role !== 'solo';

    for (const [idx, rec] of pins.entries()) {
      if (!activeIndices.includes(idx) || !carEntities[idx]) {
        rec.el.classList.add('hidden');
      }
    }

    for (let i = 0; i < activeIndices.length; i++) {
      const idx = activeIndices[i];
      const ent = carEntities[idx];
      if (!ent || !ent.rootGroup || !ent.rootGroup.visible) continue;
      const rec = ensurePin(idx);

      _projPos.copy(ent.rootGroup.position);
      _projPos.y += 0.92;
      _projPos.project(camera);

      if (_projPos.z > 1 || _projPos.x < -0.95 || _projPos.x > 0.95 || _projPos.y < -0.92 || _projPos.y > 0.92) {
        rec.el.classList.add('hidden');
        continue;
      }

      const sx = ox + (_projPos.x * 0.5 + 0.5) * vw;
      const sy = oy + (-_projPos.y * 0.5 + 0.5) * vh;

      rec.el.classList.remove('hidden');
      rec.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0)`;

      const sl = online ? mpState.slots?.[idx] : null;
      const isHuman = !!(sl && sl.peerId);
      const isMe = !!(isHuman && idx === mpState.mySlot);
      const isFocused = idx === focusedSlot;

      rec.el.classList.toggle('is-human', isHuman);
      rec.el.classList.toggle('is-me', isMe);
      rec.el.classList.toggle('is-focused', isFocused);

      const label = isMe
        ? `YOU · ${sl.name}`
        : isHuman
          ? sl.name
          : (online ? 'AI' : 'GRID');
      if (rec.roleEl.textContent !== label) {
        rec.roleEl.textContent = label;
      }
    }
  }

  function hideAll() {
    for (const rec of pins.values()) rec.el.classList.add('hidden');
  }

  return { update, hideAll };
}
