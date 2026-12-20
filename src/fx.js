import * as THREE from 'three';

/**
 * Mobile-Optimized Visual Polish Module (src/fx.js)
 *
 * 1) Gundam Unicorn Psycho-Frame Inspired Swept Crystal-Wing Wall FX (1 single Draw Call, 0 per-frame GC!)
 *    - Procedural 512x512 2x2 Stepped Angular Crystal-Feather Atlas (Unicorn NT-D circuit-cut crystal vanes)
 *    - Single InstancedMesh of oriented 2-triangle crystal-feather blades aligned in true 3D along a unified swept-back fan
 *    - Zero gravity droop, zero random bug-like spinning, compact living regenerating wing metabolism (0.14..0.24s)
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
 * Generates a 512x512 2x2 texture atlas of 4 sleek, stepped-angular Unicorn Psycho-Frame crystal feather vanes.
 * Oriented horizontally: root at left (u=0.05) -> needle-sharp swept crystal tip at right (u=0.96).
 * Features authentic 45-degree stepped notches, internal luminous circuit-crystal veins, and faceted gem highlights.
 */
function buildPsychoCrystalWingAtlas() {
  const size = 512;
  const half = size / 2;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  // 4 distinct stepped Unicorn Psycho-Frame crystal-feather silhouettes (x in [0..1], y in [-1..1])
  const vanes = [
    // Tile 0: Primary stepped wing-feather blade (classic Unicorn notched silhouette)
    {
      poly: [
        [0.03, 0.00], [0.16, -0.34], [0.42, -0.34], [0.50, -0.52], [0.76, -0.44], [0.97, -0.06],
        [0.84, 0.28], [0.56, 0.34], [0.46, 0.20], [0.20, 0.24],
      ],
      circuits: [
        [[0.08, 0.00], [0.34, 0.00], [0.44, -0.18], [0.74, -0.18], [0.90, -0.04]],
        [[0.26, 0.00], [0.36, 0.14], [0.64, 0.14], [0.78, 0.04]],
      ],
    },
    // Tile 1: Slim needle-cut double-notch crystal vane
    {
      poly: [
        [0.04, 0.02], [0.22, -0.26], [0.48, -0.26], [0.56, -0.42], [0.96, -0.02],
        [0.72, 0.26], [0.42, 0.22], [0.34, 0.34], [0.14, 0.22],
      ],
      circuits: [
        [[0.10, 0.02], [0.42, 0.02], [0.52, -0.14], [0.88, -0.02]],
        [[0.22, -0.12], [0.40, -0.12], [0.48, 0.08], [0.68, 0.08]],
      ],
    },
    // Tile 2: Stepped chevron sub-feather (inner wing layer)
    {
      poly: [
        [0.04, 0.06], [0.20, -0.42], [0.54, -0.42], [0.66, -0.24], [0.95, -0.08],
        [0.78, 0.32], [0.44, 0.32], [0.34, 0.18], [0.16, 0.26],
      ],
      circuits: [
        [[0.12, 0.04], [0.28, -0.18], [0.58, -0.18], [0.84, -0.06]],
        [[0.28, 0.06], [0.48, 0.06], [0.56, 0.18], [0.72, 0.18]],
      ],
    },
    // Tile 3: Razor-thin precision crystal filament (accent outer feather)
    {
      poly: [
        [0.02, 0.00], [0.18, -0.22], [0.60, -0.24], [0.98, 0.00],
        [0.64, 0.22], [0.24, 0.20],
      ],
      circuits: [
        [[0.06, 0.00], [0.50, 0.00], [0.60, -0.08], [0.92, 0.00]],
      ],
    },
  ];

  for (let t = 0; t < 4; t++) {
    const ox = (t % 2) * half;
    const oy = Math.floor(t / 2) * half;
    const cy = oy + half * 0.5;
    const v = vanes[t];
    const P = (pt) => [ox + pt[0] * half, cy + pt[1] * (half * 0.34)];

    // 1) Crisp clipped faceted crystal-feather body
    ctx.save();
    ctx.beginPath();
    v.poly.forEach((pt, idx) => {
      const [px, py] = P(pt);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.clip();

    // High-contrast translucent crystal gradient: luminous ice-cyan top -> sapphire/violet core -> deep gem shadow bottom
    const bodyGrad = ctx.createLinearGradient(ox, cy - half * 0.28, ox + half * 0.9, cy + half * 0.28);
    bodyGrad.addColorStop(0.0, 'rgba(235, 250, 255, 0.96)');
    bodyGrad.addColorStop(0.28, 'rgba(110, 215, 255, 0.88)');
    bodyGrad.addColorStop(0.62, 'rgba(72, 118, 255, 0.84)');
    bodyGrad.addColorStop(1.0, 'rgba(98, 42, 214, 0.90)');
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(ox, oy, half, half);

    // Upper bevel specular highlight facet (gives true carved crystal thickness!)
    const bevelGrad = ctx.createLinearGradient(ox, cy - half * 0.26, ox, cy + half * 0.04);
    bevelGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.82)');
    bevelGrad.addColorStop(0.55, 'rgba(186, 240, 255, 0.25)');
    bevelGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = bevelGrad;
    ctx.fillRect(ox, cy - half * 0.28, half, half * 0.32);

    // Stepped 45° Unicorn Psycho-Frame internal circuit-crystal energy lines!
    for (let ci = 0; ci < v.circuits.length; ci++) {
      const line = v.circuits[ci];
      // Soft luminous glow under the circuit groove
      ctx.strokeStyle = 'rgba(165, 243, 252, 0.55)';
      ctx.lineWidth = ci === 0 ? 5.5 : 3.5;
      ctx.lineJoin = 'miter';
      ctx.beginPath();
      line.forEach((pt, idx) => {
        const [px, py] = P(pt);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      // Razor-sharp pure-white specular crystal ridge core
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
      ctx.lineWidth = ci === 0 ? 2.0 : 1.3;
      ctx.stroke();
    }

    // Fine stepped geometric micro-cut accents across the blade
    ctx.strokeStyle = 'rgba(224, 247, 255, 0.45)';
    ctx.lineWidth = 1.2;
    for (let k = 0; k < 3; k++) {
      const x0 = ox + (0.24 + k * 0.20) * half;
      ctx.beginPath();
      ctx.moveTo(x0, cy - half * 0.20);
      ctx.lineTo(x0 + half * 0.06, cy + half * 0.16);
      ctx.stroke();
    }

    ctx.restore();

    // 2) Crisp luminous outer crystal contour
    ctx.strokeStyle = 'rgba(232, 248, 255, 0.94)';
    ctx.lineWidth = 2.0;
    ctx.lineJoin = 'miter';
    ctx.beginPath();
    v.poly.forEach((pt, idx) => {
      const [px, py] = P(pt);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Single-draw-call, zero-GC InstancedMesh of oriented Psycho-Frame Crystal Wing Feathers.
 * All vanes share a unified swept-back fan direction forming a sleek, compact, regenerating crystal wing!
 */
export function createCrystalShardFX(scene, maxShards = 120) {
  const atlasTex = buildPsychoCrystalWingAtlas();

  // Unit oriented blade quad: extends from x = 0 (root) to x = 1 (sharp swept tip), y in [-0.5, 0.5]
  const baseGeo = new THREE.PlaneGeometry(1.0, 1.0);
  baseGeo.translate(0.5, 0, 0);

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
        vec4 tex = texture2D(uAtlas, vUv);
        if (tex.a < 0.08) discard;
        vec3 col = mix(tex.rgb * vColor * 1.25, tex.rgb, smoothstep(0.76, 0.98, tex.r));
        gl_FragColor = vec4(col, tex.a * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.InstancedMesh(baseGeo, mat, maxShards);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  scene.add(mesh);

  // Zero-allocation simulation state arrays
  const px = new Float32Array(maxShards);
  const py = new Float32Array(maxShards);
  const pz = new Float32Array(maxShards);
  const dx = new Float32Array(maxShards); // unified swept-back axis (unit vector)
  const dy = new Float32Array(maxShards);
  const dz = new Float32Array(maxShards);
  const ux = new Float32Array(maxShards); // wing plane up-normal
  const uy = new Float32Array(maxShards);
  const uz = new Float32Array(maxShards);
  const vx = new Float32Array(maxShards); // world-space velocity (car-carried + swept fan glide -> tight compact wing at ANY speed!)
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

  // Cohesive high-specular sapphire -> electric cyan -> royal amethyst crystal palette
  const PALETTE = [
    [0.26, 0.72, 1.00], // sapphire cyan-blue
    [0.45, 0.90, 1.00], // ice cyan Psycho-Frame
    [0.58, 0.44, 1.00], // royal indigo-violet
    [0.76, 0.48, 1.00], // bright amethyst crystal
  ];

  // Layered wing-fan pitch angles (4 ordered tiers creating an unmistakable Unicorn swept wing!)
  const FAN_TIERS = [
    { elev: 0.14, inward: 0.10, len: 0.44, wid: 0.085, along:  0.45 }, // lower front feather
    { elev: 0.28, inward: 0.18, len: 0.52, wid: 0.095, along:  0.10 }, // mid-lower primary feather
    { elev: 0.44, inward: 0.25, len: 0.56, wid: 0.100, along: -0.25 }, // mid-upper primary feather
    { elev: 0.60, inward: 0.32, len: 0.42, wid: 0.075, along: -0.58 }, // top swept wingtip accent
  ];

  let cursor = 0;
  let tierStep = 0;

  function emitWallBurst(pos, fwd, right, up, wallSide, speedMs, intensity = 1.0) {
    // Emit 2..3 ordered wing-feathers per frame cycling cleanly through the 4 swept fan tiers
    const count = Math.min(3, Math.max(2, Math.round(1.6 + intensity * 0.7)));
    for (let k = 0; k < count; k++) {
      const idx = cursor;
      cursor = (cursor + 1) % maxShards;
      const tier = FAN_TIERS[tierStep % FAN_TIERS.length];
      tierStep++;

      // Tight, compact origin right along the scraping wall edge (NO long scattered trail!)
      const alongOff = tier.along + (Math.random() - 0.5) * 0.28;
      const sideOff = wallSide * (0.77 + (Math.random() - 0.5) * 0.03);
      const upOff = 0.08 + tier.elev * 0.34;

      px[idx] = pos.x + fwd.x * alongOff + right.x * sideOff + up.x * upOff;
      py[idx] = pos.y + fwd.y * alongOff + right.y * sideOff + up.y * upOff;
      pz[idx] = pos.z + fwd.z * alongOff + right.z * sideOff + up.z * upOff;

      // UNIFIED swept-back fan direction: backward (-fwd) + upward fan elevation + slight inward flare (-wallSide * right)
      const jitterE = (Math.random() - 0.5) * 0.04;
      const elev = tier.elev + jitterE;
      const inw = tier.inward;
      _xAxis.set(
        -fwd.x + up.x * elev - right.x * (wallSide * inw),
        -fwd.y + up.y * elev - right.y * (wallSide * inw),
        -fwd.z + up.z * elev - right.z * (wallSide * inw)
      ).normalize();

      dx[idx] = _xAxis.x;
      dy[idx] = _xAxis.y;
      dz[idx] = _xAxis.z;

      // Blade plane sits gracefully angled outward-upward like an actual 3D wing feather
      _yAxis.set(
        up.x * 0.85 - right.x * (wallSide * 0.52),
        up.y * 0.85 - right.y * (wallSide * 0.52),
        up.z * 0.85 - right.z * (wallSide * 0.52)
      ).normalize();
      ux[idx] = _yAxis.x;
      uy[idx] = _yAxis.y;
      uz[idx] = _yAxis.z;

      // Short, snappy metabolism (0.14s..0.22s) + 82% car velocity carry -> ALWAYS a tight ~1.0..1.4m living swept wing at ANY speed!
      age[idx] = 0;
      maxAge[idx] = 0.14 + Math.random() * 0.08;
      const carry = speedMs * 0.82;
      const fanSpd = 3.8 + tier.elev * 2.2;
      vx[idx] = fwd.x * carry + dx[idx] * fanSpd;
      vy[idx] = fwd.y * carry + dy[idx] * fanSpd;
      vz[idx] = fwd.z * carry + dz[idx] * fanSpd;
      const sc = 0.88 + Math.random() * 0.24;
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

      // Smooth linear extension along the unified swept-wing fan (ZERO gravity drop, ZERO bug spinning!)
      px[i] += vx[i] * dt;
      py[i] += vy[i] * dt;
      pz[i] += vz[i] * dt;

      // Sleek Unicorn Psycho-Frame growth & clean crystalline dissolve
      const grow = t < 0.20 ? (0.35 + 0.65 * (t / 0.20)) : (1.0 + 0.18 * (t - 0.20));
      const lenNow = baseLen[i] * grow;
      const widNow = baseWid[i] * (1.0 - 0.25 * t);
      aAlpha[i] = t < 0.16 ? (t / 0.16) * 0.92 : Math.pow(1.0 - (t - 0.16) / 0.84, 1.4) * 0.92;

      // Build orthonormal oriented feather basis (X = swept length, Y = feather width, Z = normal)
      _xAxis.set(dx[i], dy[i], dz[i]);
      _zAxis.crossVectors(_xAxis, _yAxis.set(ux[i], uy[i], uz[i])).normalize();
      _yAxis.crossVectors(_zAxis, _xAxis).normalize();

      const te = _m.elements;
      te[0] = _xAxis.x * lenNow; te[4] = _yAxis.x * widNow; te[8]  = _zAxis.x; te[12] = px[i];
      te[1] = _xAxis.y * lenNow; te[5] = _yAxis.y * widNow; te[9]  = _zAxis.y; te[13] = py[i];
      te[2] = _xAxis.z * lenNow; te[6] = _yAxis.z * widNow; te[10] = _zAxis.z; te[14] = pz[i];
      te[3] = 0;                 te[7] = 0;                 te[11] = 0;        te[15] = 1;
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
