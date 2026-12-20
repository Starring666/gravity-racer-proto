import * as THREE from 'three';

/**
 * Mobile-Optimized Visual Polish Module (src/fx.js)
 *
 * 1) Photorealistic Blue/Violet Faceted Crystal Shard Billboard System (1 single Draw Call, 0 per-frame GC!)
 *    - Procedural 512x512 2x2 Crystal Shard Sprite Atlas (4 sharp cut-gem prism silhouettes with internal refraction & white specular ridges)
 *    - Custom ShaderMaterial supporting per-shard 2D rotation, tile index, sapphire/cyan/amethyst color tint & smooth fade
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

  // Outer soft ambient penumbra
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

  // Inner dense underbody chassis core AO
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
 * Generates a high-craft 512x512 2x2 texture atlas of 4 distinct photorealistic sharp crystal shards:
 * Each tile renders multi-faceted internal sapphire/cyan/amethyst refraction, crisp diamond edges,
 * and brilliant specular white ridges (billboard sprite — NO heavy 3D particle geometry!).
 */
function buildCrystalShardAtlas() {
  const size = 512;
  const half = size / 2;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  // 4 sharp asymmetric crystal splinter silhouettes (normalized in [-1, 1])
  const shapes = [
    // Tile 0: Long razor sapphire needle prism
    {
      outer: [[0, -0.92], [0.28, -0.25], [0.18, 0.65], [-0.04, 0.94], [-0.26, 0.32], [-0.22, -0.42]],
      ridge: [[0, -0.92], [0.06, -0.10], [-0.04, 0.94]],
      glint: [0.05, -0.28],
    },
    // Tile 1: Sharp asymmetric diamond crystal shard
    {
      outer: [[0.06, -0.90], [0.46, -0.10], [0.22, 0.72], [-0.14, 0.88], [-0.42, 0.08], [-0.20, -0.52]],
      ridge: [[0.06, -0.90], [-0.04, 0.02], [-0.14, 0.88]],
      glint: [0.12, -0.14],
    },
    // Tile 2: Jagged triangular dagger splinter
    {
      outer: [[-0.05, -0.94], [0.36, 0.12], [0.08, 0.86], [-0.34, 0.42], [-0.28, -0.35]],
      ridge: [[-0.05, -0.94], [0.04, 0.18], [0.08, 0.86]],
      glint: [-0.02, -0.18],
    },
    // Tile 3: Twin-bevel hexagonal quartz shard
    {
      outer: [[0.0, -0.88], [0.38, -0.36], [0.32, 0.44], [-0.02, 0.90], [-0.36, 0.38], [-0.32, -0.38]],
      ridge: [[0.0, -0.88], [0.08, 0.0], [-0.02, 0.90]],
      glint: [0.08, -0.20],
    },
  ];

  for (let t = 0; t < 4; t++) {
    const ox = (t % 2) * half + half * 0.5;
    const oy = Math.floor(t / 2) * half + half * 0.5;
    const sc = half * 0.44;
    const sh = shapes[t];
    const P = (pt) => [ox + pt[0] * sc, oy + pt[1] * sc];

    // 1) Subtle crisp luminous outer aura
    const glow = ctx.createRadialGradient(ox, oy, sc * 0.08, ox, oy, sc * 0.95);
    glow.addColorStop(0.0, 'rgba(180, 235, 255, 0.42)');
    glow.addColorStop(0.45, 'rgba(120, 160, 255, 0.16)');
    glow.addColorStop(1.0, 'rgba(90, 60, 255, 0.0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(ox, oy, sc * 0.95, 0, Math.PI * 2);
    ctx.fill();

    // 2) Base refractive crystal body (clipped to sharp polygon)
    ctx.save();
    ctx.beginPath();
    sh.outer.forEach((pt, idx) => {
      const [px, py] = P(pt);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.clip();

    // Base rich crystal gradient (deep shadow side -> luminous cyan/white refraction side)
    const bodyGrad = ctx.createLinearGradient(ox - sc * 0.5, oy - sc * 0.8, ox + sc * 0.5, oy + sc * 0.8);
    bodyGrad.addColorStop(0.0, '#ffffff');
    bodyGrad.addColorStop(0.28, '#bae6fd');
    bodyGrad.addColorStop(0.62, '#60a5fa');
    bodyGrad.addColorStop(1.0, '#312e81');
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(ox - half * 0.5, oy - half * 0.5, half, half);

    // 3) Left dark-refraction facet & Right bright specular facet along internal crystal ridge!
    const [r0x, r0y] = P(sh.ridge[0]);
    const [r1x, r1y] = P(sh.ridge[1]);
    const [r2x, r2y] = P(sh.ridge[2]);

    // Bright right facet
    ctx.beginPath();
    ctx.moveTo(r0x, r0y);
    ctx.lineTo(ox + sc, oy - sc * 0.2);
    ctx.lineTo(ox + sc, oy + sc);
    ctx.lineTo(r2x, r2y);
    ctx.lineTo(r1x, r1y);
    ctx.closePath();
    const rightFacet = ctx.createLinearGradient(r1x, r0y, ox + sc * 0.5, r2y);
    rightFacet.addColorStop(0.0, 'rgba(255, 255, 255, 0.92)');
    rightFacet.addColorStop(0.45, 'rgba(196, 240, 255, 0.65)');
    rightFacet.addColorStop(1.0, 'rgba(167, 139, 250, 0.35)');
    ctx.fillStyle = rightFacet;
    ctx.fill();

    // Deep gem-shadow left facet
    ctx.beginPath();
    ctx.moveTo(r0x, r0y);
    ctx.lineTo(r1x, r1y);
    ctx.lineTo(r2x, r2y);
    ctx.lineTo(ox - sc, oy + sc);
    ctx.lineTo(ox - sc, oy - sc);
    ctx.closePath();
    const leftFacet = ctx.createLinearGradient(ox - sc * 0.5, r0y, r1x, r2y);
    leftFacet.addColorStop(0.0, 'rgba(56, 189, 248, 0.35)');
    leftFacet.addColorStop(0.55, 'rgba(30, 58, 138, 0.72)');
    leftFacet.addColorStop(1.0, 'rgba(126, 34, 206, 0.65)');
    ctx.fillStyle = leftFacet;
    ctx.fill();

    // Crisp internal specular ridge lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(r0x, r0y);
    ctx.lineTo(r1x, r1y);
    ctx.lineTo(r2x, r2y);
    ctx.stroke();

    // Diagonal secondary facet cut
    const [pSideX, pSideY] = P(sh.outer[1]);
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.80)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(r1x, r1y);
    ctx.lineTo(pSideX, pSideY);
    ctx.stroke();

    ctx.restore();

    // 4) Razor-bright outer bevel rim stroke
    ctx.strokeStyle = 'rgba(240, 249, 255, 0.92)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    sh.outer.forEach((pt, idx) => {
      const [px, py] = P(pt);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();

    // 5) Micro diamond star-glint highlight on the sharpest facet
    const [gx, gy] = P(sh.glint);
    const star = ctx.createRadialGradient(gx, gy, 0, gx, gy, sc * 0.28);
    star.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    star.addColorStop(0.35, 'rgba(224, 247, 255, 0.72)');
    star.addColorStop(1.0, 'rgba(224, 247, 255, 0.0)');
    ctx.fillStyle = star;
    ctx.beginPath();
    ctx.arc(gx, gy, sc * 0.28, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a single-draw-call, zero-GC-allocation Crystal Wall-Shard Billboard FX system.
 */
export function createCrystalShardFX(scene, maxShards = 180) {
  const atlasTex = buildCrystalShardAtlas();

  const positions = new Float32Array(maxShards * 3);
  const colors = new Float32Array(maxShards * 3);
  const sizes = new Float32Array(maxShards);
  const alphas = new Float32Array(maxShards);
  const rots = new Float32Array(maxShards);
  const tiles = new Float32Array(maxShards);

  // Pure-JS simulation arrays (zero per-frame allocations!)
  const vx = new Float32Array(maxShards);
  const vy = new Float32Array(maxShards);
  const vz = new Float32Array(maxShards);
  const vRot = new Float32Array(maxShards);
  const age = new Float32Array(maxShards);
  const maxAge = new Float32Array(maxShards);
  const baseSize = new Float32Array(maxShards);

  for (let i = 0; i < maxShards; i++) {
    age[i] = 999;
    maxAge[i] = 1;
    alphas[i] = 0;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
  geo.setAttribute('aRot', new THREE.BufferAttribute(rots, 1));
  geo.setAttribute('aTile', new THREE.BufferAttribute(tiles, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uAtlas: { value: atlasTex },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    vertexShader: `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aAlpha;
      attribute float aRot;
      attribute float aTile;
      uniform float uPixelRatio;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vRot;
      varying float vTile;
      void main() {
        vColor = aColor;
        vAlpha = aAlpha;
        vRot = aRot;
        vTile = aTile;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float dist = max(1.5, -mvPosition.z);
        gl_PointSize = clamp((aSize * 310.0 * uPixelRatio) / dist, 0.0, 96.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform sampler2D uAtlas;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vRot;
      varying float vTile;
      void main() {
        if (vAlpha <= 0.01) discard;
        vec2 p = gl_PointCoord - 0.5;
        float c = cos(vRot);
        float s = sin(vRot);
        vec2 rp = vec2(p.x * c - p.y * s, p.x * s + p.y * c) + 0.5;
        if (rp.x < 0.0 || rp.x > 1.0 || rp.y < 0.0 || rp.y > 1.0) discard;
        float tx = mod(floor(vTile + 0.5), 2.0);
        float ty = floor((vTile + 0.5) * 0.5);
        vec2 uv = (vec2(tx, ty) + rp) * 0.5;
        vec4 tex = texture2D(uAtlas, uv);
        if (tex.a < 0.06) discard;
        // High-specular sapphire/violet crystal tint preserving crisp pure-white core glints!
        vec3 tinted = mix(tex.rgb * vColor * 1.35, tex.rgb, smoothstep(0.72, 0.98, tex.r));
        gl_FragColor = vec4(tinted, tex.a * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 10;
  scene.add(points);

  // Photorealistic sapphire / electric-cyan / royal-violet / ice-diamond crystal palette
  const PALETTE = [
    [0.24, 0.68, 1.00], // electric sapphire blue
    [0.45, 0.88, 1.00], // ice cyan crystal
    [0.64, 0.42, 1.00], // royal amethyst violet
    [0.80, 0.52, 1.00], // bright orchid-violet prism
    [0.86, 0.95, 1.00], // pure diamond white-blue glint
  ];

  let cursor = 0;

  function emitWallBurst(pos, fwd, right, up, wallSide, speedMs, intensity = 1.0) {
    // Emit dense crystal splinters scaled by speed & wall pressure (2..6 shards per frame)
    const count = Math.min(6, Math.max(2, Math.round((1.8 + speedMs * 0.08) * intensity)));
    for (let k = 0; k < count; k++) {
      const idx = cursor;
      cursor = (cursor + 1) % maxShards;

      // Spawn along the scraping wall edge of the car body (front-to-rear spread)
      const along = (Math.random() - 0.35) * 2.4;
      const sideOff = wallSide * (0.76 + (Math.random() - 0.5) * 0.08);
      const upOff = 0.06 + Math.random() * 0.24;

      positions[idx * 3]     = pos.x + fwd.x * along + right.x * sideOff + up.x * upOff;
      positions[idx * 3 + 1] = pos.y + fwd.y * along + right.y * sideOff + up.y * upOff;
      positions[idx * 3 + 2] = pos.z + fwd.z * along + right.z * sideOff + up.z * upOff;

      // Spray backward along car motion + bounce inward away from wall + crisp upward burst
      const backSpd = speedMs * (0.18 + Math.random() * 0.32);
      const outWall = -wallSide * (2.2 + Math.random() * 5.2);
      const upBurst = 3.2 + Math.random() * 6.5;

      vx[idx] = -fwd.x * backSpd + right.x * outWall + up.x * upBurst;
      vy[idx] = -fwd.y * backSpd + right.y * outWall + up.y * upBurst;
      vz[idx] = -fwd.z * backSpd + right.z * outWall + up.z * upBurst;

      age[idx] = 0;
      maxAge[idx] = 0.26 + Math.random() * 0.30;
      baseSize[idx] = 0.22 + Math.random() * 0.32;
      sizes[idx] = baseSize[idx];
      alphas[idx] = 1.0;
      rots[idx] = Math.random() * Math.PI * 2;
      vRot[idx] = (Math.random() - 0.5) * 16.0;
      tiles[idx] = Math.floor(Math.random() * 4);

      const pal = PALETTE[Math.floor(Math.random() * PALETTE.length)];
      colors[idx * 3]     = pal[0];
      colors[idx * 3 + 1] = pal[1];
      colors[idx * 3 + 2] = pal[2];
    }
  }

  function update(dt) {
    let anyActive = false;
    const grav = 24.0;
    for (let i = 0; i < maxShards; i++) {
      if (age[i] >= maxAge[i]) continue;
      anyActive = true;
      age[i] += dt;
      const t = age[i] / maxAge[i];
      if (t >= 1.0) {
        alphas[i] = 0;
        sizes[i] = 0;
        continue;
      }
      vy[i] -= grav * dt;
      positions[i * 3]     += vx[i] * dt;
      positions[i * 3 + 1] += vy[i] * dt;
      positions[i * 3 + 2] += vz[i] * dt;
      rots[i] += vRot[i] * dt;
      // Crisp gem pop-in and sharp crystalline sparkle-out
      alphas[i] = t < 0.12 ? (t / 0.12) : Math.pow(1.0 - (t - 0.12) / 0.88, 1.35);
      sizes[i] = baseSize[i] * (1.0 - 0.35 * t);
    }
    if (anyActive) {
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aColor.needsUpdate = true;
      geo.attributes.aSize.needsUpdate = true;
      geo.attributes.aAlpha.needsUpdate = true;
      geo.attributes.aRot.needsUpdate = true;
      geo.attributes.aTile.needsUpdate = true;
    }
  }

  function clear() {
    for (let i = 0; i < maxShards; i++) {
      age[i] = 999;
      alphas[i] = 0;
      sizes[i] = 0;
    }
    geo.attributes.aAlpha.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;
  }

  return { emitWallBurst, update, clear };
}
