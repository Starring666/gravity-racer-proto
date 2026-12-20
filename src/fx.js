import * as THREE from 'three';

/**
 * Mobile-Optimized Visual Polish Module (src/fx.js)
 *
 * 1) Authentic Gundam Unicorn NT-D Psycho-Frame UI Wing FX (1 single Draw Call, 0 per-frame GC!)
 *    - Procedural 512x512 2x2 Stepped Angular Unicorn HUD Feather Atlas (luminous emerald-cyan + white-hot core)
 *    - Single InstancedMesh of crossed 2-plane X-blades (4 tris/instance) -> 100% visible from Chase Cam & Side Cam!
 *    - Pure THREE.AdditiveBlending -> blazing luminous energy (NEVER dark/muddy like trash!)
 *    - Unified 4-tier swept-back fan with 82% car velocity carry -> tight living regenerating Unicorn wing (~1.2m span)
 * 2) Shared Soft Underbody Contact AO Shadow Texture (1 quad per car, zero overhead)
 */

let _cachedContactShadowTex = null;

export function getContactShadowTexture() {
  if (_cachedContactShadowTex) return _cachedContactShadowTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 128);

  ctx.save();
  ctx.translate(128, 64);
  ctx.scale(1.0, 0.5);
  const gOuter = ctx.createRadialGradient(0, 0, 26, 0, 0, 122);
  gOuter.addColorStop(0.0, 'rgba(6, 8, 14, 0.72)');
  gOuter.addColorStop(0.48, 'rgba(8, 10, 18, 0.48)');
  gOuter.addColorStop(0.76, 'rgba(10, 12, 20, 0.18)');
  gOuter.addColorStop(1.0, 'rgba(10, 12, 20, 0.0)');
  ctx.fillStyle = gOuter;
  ctx.beginPath();
  ctx.arc(0, 0, 122, 0, Math.PI * 2);
  ctx.fill();

  const gCore = ctx.createRadialGradient(0, 0, 10, 0, 0, 82);
  gCore.addColorStop(0.0, 'rgba(3, 5, 10, 0.58)');
  gCore.addColorStop(0.65, 'rgba(5, 7, 14, 0.28)');
  gCore.addColorStop(1.0, 'rgba(5, 7, 14, 0.0)');
  ctx.fillStyle = gCore;
  ctx.beginPath();
  ctx.arc(0, 0, 82, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  _cachedContactShadowTex = tex;
  return tex;
}

/**
 * Generates a 512x512 2x2 glowing Gundam Unicorn NT-D Psycho-Frame UI Wing Feather Atlas.
 * Designed for pure AdditiveBlending: pure black background, blazing emerald-cyan neon bloom,
 * hollow 45-degree stepped HUD frames, segmented energy blocks, reticle & incandescent white cores!
 */
function buildUnicornUIWingAtlas() {
  const size = 512;
  const half = size / 2;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);

  const drawGlowPath = (pts, glowColor, glowW, coreW) => {
    ctx.save();
    ctx.lineJoin = 'miter';
    ctx.lineCap = 'square';
    // Outer blazing neon bloom stroke
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 12;
    ctx.strokeStyle = glowColor;
    ctx.lineWidth = glowW;
    ctx.beginPath();
    pts.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p[0], p[1]);
      else ctx.lineTo(p[0], p[1]);
    });
    ctx.stroke();

    // Inner incandescent white-hot core stroke
    ctx.shadowBlur = 4;
    ctx.strokeStyle = '#f0fffc';
    ctx.lineWidth = coreW;
    ctx.stroke();
    ctx.restore();
  };

  for (let t = 0; t < 4; t++) {
    const ox = (t % 2) * half;
    const oy = Math.floor(t / 2) * half;
    const cy = oy + half * 0.5;
    const P = (x, y) => [ox + x * half, cy + y * (half * 0.44)];

    if (t === 0) {
      // Tile 0: Primary Unicorn NT-D Stepped Wing Frame + Segmented Energy Blocks
      const outerTop = [P(0.03, 0.0), P(0.14, -0.55), P(0.38, -0.55), P(0.48, -0.82), P(0.76, -0.82), P(0.96, -0.15)];
      const outerBot = [P(0.03, 0.0), P(0.16,  0.42), P(0.44,  0.42), P(0.54,  0.68), P(0.78,  0.52), P(0.96, -0.15)];
      const spine    = [P(0.05, 0.0), P(0.28,  0.0),  P(0.38, -0.28), P(0.66, -0.28), P(0.76, -0.08), P(0.93, -0.12)];
      const subLine  = [P(0.22, 0.18), P(0.52, 0.18), P(0.60, 0.34), P(0.76, 0.22)];

      // Translucent luminous psycho-frame inner fill
      ctx.fillStyle = 'rgba(0, 255, 195, 0.24)';
      ctx.beginPath();
      const loopPts = outerTop.concat(outerBot.slice().reverse());
      loopPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
      ctx.closePath();
      ctx.fill();

      // Glowing segmented HUD energy blocks
      ctx.save();
      ctx.shadowColor = '#00ffbf';
      ctx.shadowBlur = 8;
      ctx.fillStyle = '#c8fff3';
      for (const bx of [0.18, 0.26, 0.52, 0.60, 0.68]) {
        const bp = [P(bx, -0.46), P(bx + 0.05, -0.46), P(bx + 0.08, -0.34), P(bx + 0.03, -0.34)];
        ctx.beginPath();
        bp.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      drawGlowPath(outerTop, '#00ffbb', 5.0, 2.4);
      drawGlowPath(outerBot, '#00e8c8', 4.5, 2.0);
      drawGlowPath(spine,    '#22ffaa', 5.5, 2.6);
      drawGlowPath(subLine,  '#00f0ff', 3.5, 1.6);
    } else if (t === 1) {
      // Tile 1: Dual Parallel Stepped Psycho-Frame Feathers + Diagonal Tech Struts
      const topBar = [P(0.04, -0.12), P(0.18, -0.68), P(0.54, -0.68), P(0.66, -0.42), P(0.96, -0.18)];
      const midBar = [P(0.03,  0.02), P(0.32,  0.02), P(0.44, -0.22), P(0.74, -0.22), P(0.96, -0.18)];
      const botBar = [P(0.08,  0.22), P(0.26,  0.62), P(0.58,  0.62), P(0.72,  0.26), P(0.92, -0.06)];

      ctx.fillStyle = 'rgba(0, 240, 255, 0.22)';
      ctx.beginPath();
      topBar.concat(midBar.slice().reverse()).forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
      ctx.closePath();
      ctx.fill();

      for (const sx of [0.24, 0.36, 0.48, 0.62]) {
        drawGlowPath([P(sx, -0.64), P(sx + 0.08, -0.22)], '#00f5e8', 3.2, 1.5);
      }
      drawGlowPath(topBar, '#00f0ff', 5.0, 2.4);
      drawGlowPath(midBar, '#00ffba', 5.5, 2.6);
      drawGlowPath(botBar, '#00e6aa', 4.2, 1.8);
    } else if (t === 2) {
      // Tile 2: Jagged Lightning-Circuit Unicorn Telemetry Vane + Holographic Reticle
      const arc1 = [P(0.02, 0.0), P(0.14, -0.48), P(0.26, -0.48), P(0.34, -0.78), P(0.58, -0.78), P(0.68, -0.38), P(0.97, -0.08)];
      const arc2 = [P(0.04, 0.06), P(0.20, 0.44), P(0.38, 0.44), P(0.48, 0.74), P(0.68, 0.50), P(0.84, 0.16), P(0.97, -0.08)];
      const core = [P(0.04, 0.02), P(0.22, -0.16), P(0.38, -0.16), P(0.46, 0.18), P(0.64, 0.18), P(0.76, -0.08), P(0.94, -0.08)];

      ctx.fillStyle = 'rgba(0, 255, 175, 0.22)';
      ctx.beginPath();
      arc1.concat(arc2.slice().reverse()).forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
      ctx.closePath();
      ctx.fill();

      // Iconic circular Unicorn cockpit reticle node
      const [rx, ry] = P(0.24, -0.02);
      ctx.save();
      ctx.shadowColor = '#00f5ff';
      ctx.shadowBlur = 10;
      ctx.strokeStyle = '#00f5ff';
      ctx.lineWidth = 4.0;
      ctx.beginPath();
      ctx.arc(rx, ry, 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.restore();

      drawGlowPath(arc1, '#10ffaa', 5.0, 2.4);
      drawGlowPath(arc2, '#00e8d0', 4.5, 2.0);
      drawGlowPath(core, '#40ffbb', 5.5, 2.6);
    } else {
      // Tile 3: High-Speed Razor Psycho-Frame Accent Feather with Micro-Ticks
      const topE = [P(0.02, 0.0), P(0.16, -0.38), P(0.62, -0.42), P(0.98, 0.0)];
      const botE = [P(0.02, 0.0), P(0.18,  0.34), P(0.58,  0.32), P(0.98, 0.0)];
      const midE = [P(0.04, 0.0), P(0.46,  0.0),  P(0.56, -0.16), P(0.94, 0.0)];

      ctx.fillStyle = 'rgba(0, 245, 220, 0.25)';
      ctx.beginPath();
      topE.concat(botE.slice().reverse()).forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
      ctx.closePath();
      ctx.fill();

      for (const tx of [0.24, 0.32, 0.40, 0.64, 0.72]) {
        drawGlowPath([P(tx, -0.32), P(tx + 0.04, -0.12)], '#80fff0', 2.4, 1.2);
      }
      drawGlowPath(topE, '#00ffd5', 4.8, 2.4);
      drawGlowPath(botE, '#00e5ff', 4.2, 2.0);
      drawGlowPath(midE, '#38ffc8', 5.5, 2.8);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a lightweight 4-triangle Crossed X-Blade geometry (2 orthogonal planes along the feather axis).
 * Guarantees 100% razor-sharp 3D visibility from BOTH Chase Cam (behind car) AND Side/Overhead Cam!
 */
function buildCrossedFeatherGeo() {
  const geo = new THREE.BufferGeometry();
  // Plane 1 (XY, visible from side) + Plane 2 (XZ, visible from top & rear chase cam!)
  const positions = new Float32Array([
    // Plane 1 (vertical)
    0, -0.5, 0,   1, -0.5, 0,   1,  0.5, 0,
    0, -0.5, 0,   1,  0.5, 0,   0,  0.5, 0,
    // Plane 2 (horizontal/angled cross so chase cam ALWAYS sees full feather face!)
    0, 0, -0.45,  1, 0, -0.45,  1, 0,  0.45,
    0, 0, -0.45,  1, 0,  0.45,  0, 0,  0.45,
  ]);
  const uvs = new Float32Array([
    0, 0,  1, 0,  1, 1,
    0, 0,  1, 1,  0, 1,
    0, 0,  1, 0,  1, 1,
    0, 0,  1, 1,  0, 1,
  ]);
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

/**
 * Single-draw-call, zero-GC InstancedMesh of glowing Gundam Unicorn Psycho-Frame UI Wing Feathers.
 */
export function createCrystalShardFX(scene, maxShards = 120) {
  const atlasTex = buildUnicornUIWingAtlas();
  const baseGeo = buildCrossedFeatherGeo();

  const aColor = new Float32Array(maxShards * 3);
  const aAlpha = new Float32Array(maxShards);
  const aTile = new Float32Array(maxShards);

  baseGeo.setAttribute('aColor', new THREE.InstancedBufferAttribute(aColor, 3));
  baseGeo.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(aAlpha, 1));
  baseGeo.setAttribute('aTile', new THREE.InstancedBufferAttribute(aTile, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uAtlas: { value: atlasTex },
    },
    vertexShader: `
      attribute vec3 aColor;
      attribute float aAlpha;
      attribute float aTile;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vColor = aColor;
        vAlpha = aAlpha;
        float tx = mod(floor(aTile + 0.5), 2.0);
        float ty = floor((aTile + 0.5) * 0.5);
        vUv = (vec2(tx, ty) + uv) * 0.5;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uAtlas;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        if (vAlpha <= 0.01) discard;
        vec3 tex = texture2D(uAtlas, vUv).rgb;
        float lum = max(tex.r, max(tex.g, tex.b));
        if (lum < 0.04) discard;
        // High-energy luminous Additive glow (1.65x boost -> blazing bright, NEVER dark or muddy!)
        vec3 col = tex * vColor * 1.65 * vAlpha;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.InstancedMesh(baseGeo, mat, maxShards);
  mesh.frustumCulled = false;
  mesh.renderOrder = 12;
  scene.add(mesh);

  const px = new Float32Array(maxShards);
  const py = new Float32Array(maxShards);
  const pz = new Float32Array(maxShards);
  const dx = new Float32Array(maxShards);
  const dy = new Float32Array(maxShards);
  const dz = new Float32Array(maxShards);
  const ux = new Float32Array(maxShards);
  const uy = new Float32Array(maxShards);
  const uz = new Float32Array(maxShards);
  const vx = new Float32Array(maxShards);
  const vy = new Float32Array(maxShards);
  const vz = new Float32Array(maxShards);
  const baseLen = new Float32Array(maxShards);
  const baseWid = new Float32Array(maxShards);
  const age = new Float32Array(maxShards);
  const maxAge = new Float32Array(maxShards);

  const _m = new THREE.Matrix4();
  const _xAxis = new THREE.Vector3();
  const _yAxis = new THREE.Vector3();
  const _zAxis = new THREE.Vector3();
  const _zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);

  for (let i = 0; i < maxShards; i++) {
    age[i] = 999;
    maxAge[i] = 1;
    aAlpha[i] = 0;
    mesh.setMatrixAt(i, _zeroMat);
  }
  mesh.instanceMatrix.needsUpdate = true;

  // Authentic Awakened Gundam Unicorn Psycho-Frame luminous emerald / electric cyan-green palette
  const PALETTE = [
    [0.25, 1.00, 0.78], // awakened psycho-emerald
    [0.18, 0.96, 1.00], // bright holographic cyan
    [0.45, 1.00, 0.68], // luminous unicorn mint-green
    [0.65, 1.00, 0.95], // incandescent ice-white-cyan
  ];

  // 4 ordered Unicorn wing-fan tiers rising cleanly ABOVE the 0.58m guardrail!
  const FAN_TIERS = [
    { elev: 0.22, inward: 0.22, len: 0.92, wid: 0.24, along:  0.40, upBase: 0.28 },
    { elev: 0.36, inward: 0.32, len: 1.15, wid: 0.28, along:  0.05, upBase: 0.38 },
    { elev: 0.52, inward: 0.40, len: 1.24, wid: 0.30, along: -0.30, upBase: 0.48 },
    { elev: 0.68, inward: 0.48, len: 0.96, wid: 0.24, along: -0.62, upBase: 0.58 },
  ];

  let cursor = 0;
  let tierStep = 0;

  function emitWallBurst(pos, fwd, right, up, wallSide, speedMs, intensity = 1.0) {
    const count = Math.min(3, Math.max(2, Math.round(1.8 + intensity * 0.6)));
    for (let k = 0; k < count; k++) {
      const idx = cursor;
      cursor = (cursor + 1) % maxShards;
      const tier = FAN_TIERS[tierStep % FAN_TIERS.length];
      tierStep++;

      // Emerge cleanly from upper side waist & top edge of guardrail so NEVER occluded by the wall!
      const alongOff = tier.along + (Math.random() - 0.5) * 0.22;
      const sideOff = wallSide * (0.72 + (Math.random() - 0.5) * 0.04);
      const upOff = tier.upBase + (Math.random() - 0.5) * 0.05;

      px[idx] = pos.x + fwd.x * alongOff + right.x * sideOff + up.x * upOff;
      py[idx] = pos.y + fwd.y * alongOff + right.y * sideOff + up.y * upOff;
      pz[idx] = pos.z + fwd.z * alongOff + right.z * sideOff + up.z * upOff;

      // Unified swept-back Unicorn wing fan direction (backward + upward + slight inward flare)
      const elev = tier.elev + (Math.random() - 0.5) * 0.04;
      const inw = tier.inward;
      _xAxis.set(
        -fwd.x + up.x * elev - right.x * (wallSide * inw),
        -fwd.y + up.y * elev - right.y * (wallSide * inw),
        -fwd.z + up.z * elev - right.z * (wallSide * inw)
      ).normalize();

      dx[idx] = _xAxis.x;
      dy[idx] = _xAxis.y;
      dz[idx] = _xAxis.z;

      _yAxis.set(
        up.x * 0.85 - right.x * (wallSide * 0.52),
        up.y * 0.85 - right.y * (wallSide * 0.52),
        up.z * 0.85 - right.z * (wallSide * 0.52)
      ).normalize();
      ux[idx] = _yAxis.x;
      uy[idx] = _yAxis.y;
      uz[idx] = _yAxis.z;

      // Crisp regenerating metabolism (0.14s..0.22s) + 84% car velocity carry -> tight compact blazing Unicorn wing!
      age[idx] = 0;
      maxAge[idx] = 0.14 + Math.random() * 0.08;
      const carry = speedMs * 0.84;
      const fanSpd = 4.2 + tier.elev * 2.4;
      vx[idx] = fwd.x * carry + dx[idx] * fanSpd;
      vy[idx] = fwd.y * carry + dy[idx] * fanSpd;
      vz[idx] = fwd.z * carry + dz[idx] * fanSpd;

      const sc = 0.90 + Math.random() * 0.22;
      baseLen[idx] = tier.len * sc;
      baseWid[idx] = tier.wid * sc;
      aTile[idx] = tierStep % 4;
      aAlpha[idx] = 0.0;

      const pal = PALETTE[(tierStep + k) % PALETTE.length];
      aColor[idx * 3]     = pal[0];
      aColor[idx * 3 + 1] = pal[1];
      aColor[idx * 3 + 2] = pal[2];
    }
  }

  function update(dt) {
    let anyActive = false;
    for (let i = 0; i < maxShards; i++) {
      if (age[i] >= maxAge[i]) continue;
      anyActive = true;
      age[i] += dt;
      const t = age[i] / maxAge[i];
      if (t >= 1.0) {
        aAlpha[i] = 0;
        mesh.setMatrixAt(i, _zeroMat);
        continue;
      }

      px[i] += vx[i] * dt;
      py[i] += vy[i] * dt;
      pz[i] += vz[i] * dt;

      const grow = t < 0.18 ? (0.40 + 0.60 * (t / 0.18)) : (1.0 + 0.15 * (t - 0.18));
      const lenNow = baseLen[i] * grow;
      const widNow = baseWid[i] * (1.0 - 0.22 * t);
      aAlpha[i] = t < 0.14 ? (t / 0.14) : Math.pow(1.0 - (t - 0.14) / 0.86, 1.35);

      _xAxis.set(dx[i], dy[i], dz[i]);
      _zAxis.crossVectors(_xAxis, _yAxis.set(ux[i], uy[i], uz[i])).normalize();
      _yAxis.crossVectors(_zAxis, _xAxis).normalize();

      const te = _m.elements;
      te[0] = _xAxis.x * lenNow; te[4] = _yAxis.x * widNow; te[8]  = _zAxis.x * widNow; te[12] = px[i];
      te[1] = _xAxis.y * lenNow; te[5] = _yAxis.y * widNow; te[9]  = _zAxis.y * widNow; te[13] = py[i];
      te[2] = _xAxis.z * lenNow; te[6] = _yAxis.z * widNow; te[10] = _zAxis.z * widNow; te[14] = pz[i];
      te[3] = 0;                 te[7] = 0;                 te[11] = 0;                 te[15] = 1;
      mesh.setMatrixAt(i, _m);
    }

    if (anyActive) {
      mesh.instanceMatrix.needsUpdate = true;
      baseGeo.attributes.aColor.needsUpdate = true;
      baseGeo.attributes.aAlpha.needsUpdate = true;
      baseGeo.attributes.aTile.needsUpdate = true;
    }
  }

  function clear() {
    for (let i = 0; i < maxShards; i++) {
      age[i] = 999;
      aAlpha[i] = 0;
      mesh.setMatrixAt(i, _zeroMat);
    }
    mesh.instanceMatrix.needsUpdate = true;
    baseGeo.attributes.aAlpha.needsUpdate = true;
  }

  return { emitWallBurst, update, clear };
}
