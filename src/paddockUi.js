/**
 * Paddock Link Spatial UI & Kinetic Telemetry Engine (src/paddockUi.js)
 *
 * Avant-garde interactive layer:
 * 1. High-DPI Canvas2D Live P2P Mesh Topology Radar (5-node orbital constellation + Bezier data pulses)
 * 2. Real-time 3D-to-2D Projected AR Car Callout Pins (tracks live Three.js cars with leader lines)
 * 3. Physical 3D Perspective Specular Tilt Cards + Cursor-Tracked Rim Refraction + Magnetic CTA Pull
 * 4. Hardware Split-Flap Room Code Decoder & Motorsport Telemetry Text Scramble
 * 5. Procedural Tactile Mechanical Micro-SFX (Web Audio API, zero asset files)
 */
import * as THREE from 'three';

const SCRAMBLE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789/#*';

// --- 1. Procedural Tactile Hardware Micro-SFX (Teenage Engineering × Motorsport Pitwall) ---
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
      // Crisp micro-detent mechanical tick
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1450, now);
      osc.frequency.exponentialRampToValueAtTime(320, now + 0.022);
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.028);
    } else if (kind === 'lock') {
      // Dual-tone pneumatic seat lock chime
      [520, 780].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const t0 = now + idx * 0.045;
        osc.frequency.setValueAtTime(freq, t0);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.12, t0 + 0.09);
        gain.gain.setValueAtTime(0.055, t0);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.11);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.12);
      });
    } else if (kind === 'launch') {
      // Deep F1 telemetry confirmation pulse
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(1200, now);
      filt.frequency.exponentialRampToValueAtTime(240, now + 0.22);
      osc.frequency.setValueAtTime(196, now);
      osc.frequency.exponentialRampToValueAtTime(392, now + 0.16);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
      osc.connect(filt).connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.25);
    }
  } catch {}
}

// --- 2. Motorsport Telemetry Text Scramble Decoder ---
export function scrambleDecode(el, targetText, durationMs = 340) {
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
        out += SCRAMBLE_CHARS[(Math.floor(now * 0.04 + i * 7)) % SCRAMBLE_CHARS.length];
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

// --- 3. 3D Perspective Specular Tilt + Cursor-Tracked Sheen + Magnetic Buttons ---
export function attachSpatialInteractions(rootEl) {
  if (!rootEl) return;

  // Specular cursor-tracked sheen + subtle physical 3D tilt on cards
  const tiltTargets = rootEl.querySelectorAll('[data-spatial-tilt]');
  tiltTargets.forEach((card) => {
    const strength = parseFloat(card.dataset.spatialTilt) || 5.5;
    card.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      const r = card.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      const nx = (e.clientX - r.left) / r.width;  // 0..1
      const ny = (e.clientY - r.top) / r.height;  // 0..1
      const rx = (0.5 - ny) * strength;
      const ry = (nx - 0.5) * strength;
      card.style.setProperty('--mx', `${(nx * 100).toFixed(1)}%`);
      card.style.setProperty('--my', `${(ny * 100).toFixed(1)}%`);
      card.style.transform = `perspective(1100px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateZ(0)`;
    });
    card.addEventListener('pointerleave', () => {
      card.style.transform = 'perspective(1100px) rotateX(0deg) rotateY(0deg) translateZ(0)';
    });
  });

  // Magnetic cursor pull on primary CTA buttons
  const magTargets = rootEl.querySelectorAll('[data-magnetic]');
  magTargets.forEach((btn) => {
    btn.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      const r = btn.getBoundingClientRect();
      const dx = (e.clientX - (r.left + r.width * 0.5)) * 0.16;
      const dy = (e.clientY - (r.top + r.height * 0.5)) * 0.22;
      btn.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
    });
    btn.addEventListener('pointerleave', () => {
      btn.style.transform = 'translate3d(0, 0, 0)';
    });
  });
}

// --- 4. High-DPI Canvas2D Live P2P Mesh Topology Radar ---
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
    const rx = Math.min(w * 0.37, h * 0.92);
    const ry = h * 0.34;
    const online = mpState && mpState.role !== 'solo';
    const slots = mpState?.slots || [];

    // Subtle concentric isometric telemetry rings
    ctx.save();
    for (let r = 1; r <= 3; r++) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx * (r / 3), ry * (r / 3), 0, 0, Math.PI * 2);
      ctx.strokeStyle = r === 3 ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.055)';
      ctx.lineWidth = 1 * dpr;
      ctx.stroke();
    }

    // Rotating radar sweep beam
    const sweepAng = (timeSec * 0.85) % (Math.PI * 2);
    const sx = cx + Math.cos(sweepAng) * rx;
    const sy = cy + Math.sin(sweepAng) * ry;
    const sweepGrad = ctx.createLinearGradient(cx, cy, sx, sy);
    sweepGrad.addColorStop(0, online ? 'rgba(16, 185, 129, 0.28)' : 'rgba(229, 193, 113, 0.24)');
    sweepGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(sx, sy);
    ctx.strokeStyle = sweepGrad;
    ctx.lineWidth = 1.6 * dpr;
    ctx.stroke();

    // Compute 5 orbital node coordinates (isometric perspective ellipse)
    const nodes = [];
    for (let i = 0; i < 5; i++) {
      const ang = -Math.PI * 0.5 + (i / 5) * Math.PI * 2 + Math.sin(timeSec * 0.4 + i) * 0.04;
      const x = cx + Math.cos(ang) * rx;
      const y = cy + Math.sin(ang) * ry;
      const sl = slots[i];
      const isHuman = !!(online && sl && sl.peerId);
      const isHost = !!(online && sl && sl.isHost);
      nodes.push({ idx: i, x, y, isHuman, isHost, color: carColors[i] || '#e2e8f0' });
    }

    // Draw P2P Bezier links from Host hub (or center when solo) to every node
    const hostNode = nodes.find((n) => n.isHost) || { x: cx, y: cy };
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (online && n.isHost) continue;
      const mx = (hostNode.x + n.x) * 0.5;
      const my = (hostNode.y + n.y) * 0.5 - 12 * dpr;

      ctx.beginPath();
      ctx.moveTo(hostNode.x, hostNode.y);
      ctx.quadraticCurveTo(mx, my, n.x, n.y);
      if (n.isHuman) {
        ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.55)';
        ctx.lineWidth = 1.5 * dpr;
      } else {
        ctx.setLineDash([3 * dpr, 4 * dpr]);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
        ctx.lineWidth = 1 * dpr;
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // Animated data packet pulse travelling along active P2P link
      if (n.isHuman || !online) {
        const t = (timeSec * (n.isHuman ? 0.75 : 0.32) + i * 0.21) % 1;
        const omt = 1 - t;
        const px = omt * omt * hostNode.x + 2 * omt * t * mx + t * t * n.x;
        const py = omt * omt * hostNode.y + 2 * omt * t * my + t * t * n.y;
        ctx.beginPath();
        ctx.arc(px, py, (n.isHuman ? 2.4 : 1.5) * dpr, 0, Math.PI * 2);
        ctx.fillStyle = n.isHuman ? '#34d399' : 'rgba(229, 193, 113, 0.55)';
        ctx.fill();
      }
    }

    // Center hub core
    ctx.beginPath();
    ctx.arc(cx, cy, 3.2 * dpr, 0, Math.PI * 2);
    ctx.fillStyle = online ? '#10b981' : '#e5c171';
    ctx.fill();

    // Draw the 5 car nodes
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const isFocused = i === focusedSlot;
      const baseR = (n.isHost ? 5.2 : n.isHuman ? 4.4 : 3.4) * dpr;

      if (isFocused || n.isHuman) {
        const pulse = 1 + 0.28 * Math.sin(timeSec * 3.4 + i);
        ctx.beginPath();
        ctx.arc(n.x, n.y, baseR * (isFocused ? 2.2 : 1.7) * pulse, 0, Math.PI * 2);
        ctx.strokeStyle = isFocused
          ? 'rgba(246, 220, 155, 0.72)'
          : 'rgba(16, 185, 129, 0.35)';
        ctx.lineWidth = 1.1 * dpr;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(n.x, n.y, baseR, 0, Math.PI * 2);
      ctx.fillStyle = n.isHuman ? n.color : 'rgba(148, 163, 184, 0.45)';
      ctx.fill();
      ctx.strokeStyle = isFocused ? '#ffffff' : 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1.2 * dpr;
      ctx.stroke();
    }
    ctx.restore();
  }

  return { render };
}

// --- 5. Real-Time 3D-to-2D Projected AR Car Callout Pins ---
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

      // Hide if behind camera or outside viewport margins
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
          : (online ? 'AI · 点击入座' : 'GRID');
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
