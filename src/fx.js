import * as THREE from 'three';

/**
 * Mobile-Optimized Visual Polish Module (src/fx.js)
 *
 * 1) Gundam Unicorn NT-D Awakened Psycho-Frame Side Wing (Attached to car body on wall rub!)
 *    - 4 curved 3D swept feather ribbons per side (exact Crop-A stepped silhouette + Crop-C scrolling 45° circuit veins!)
 *    - Zero particle loops, zero per-frame allocations, pure GPU Shader flowing energy metabolism
 *    - Scales wing span, fan angle & circuit flow speed dynamically with wall-pressing force!
 * 2) Shared Soft Underbody Contact AO Shadow Texture (1 quad per car, zero overhead)
 */

let _cachedContactShadowTex = null;
let _cachedUnicornWingTex = null;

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
 * Generates an RGB-packed 512x256 procedural texture for the Gundam Unicorn Psycho-Frame Wing Feather:
 *  - R channel: Sleek Crop-A stepped-notch feather ribbon silhouette (root u=0 -> sharp swept tip u=1)
 *  - G channel: Crisp outer & stepped-notch edge rim highlight + segmented HUD blocks
 *  - B channel: Seamless horizontal-scrolling Crop-C 45-degree jagged glowing energy circuit veins!
 */
function getUnicornWingTexture() {
  if (_cachedUnicornWingTex) return _cachedUnicornWingTex;
  const W = 512, H = 256;

  // 1) Draw R (silhouette), G (edge & HUD segments), B (tileable 45° circuit veins) on separate helper canvases
  const makeC = () => {
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    return cv;
  };
  const cR = makeC(), cG = makeC(), cB = makeC();
  const rCtx = cR.getContext('2d');
  const gCtx = cG.getContext('2d');
  const bCtx = cB.getContext('2d');

  // Exact Crop-A sleek tapered feather blade with signature Unicorn 45° stepped notches along the bottom trailing edge!
  const P = (u, v) => [u * W, (1.0 - v) * H];
  const featherPoly = [
    P(0.00, 0.56), // root top
    P(0.10, 0.78),
    P(0.42, 0.86),
    P(0.76, 0.82),
    P(0.99, 0.62), // needle-sharp swept tip
    P(0.84, 0.44),
    P(0.74, 0.44), // stepped notch 3
    P(0.68, 0.30),
    P(0.52, 0.30), // stepped notch 2
    P(0.46, 0.42),
    P(0.36, 0.42),
    P(0.30, 0.22), // stepped notch 1 (deep angular Unicorn cutout!)
    P(0.14, 0.22),
    P(0.06, 0.38),
    P(0.00, 0.42), // root bottom
  ];

  // R channel: solid sleek feather body (with subtle interior cutout slit near middle!)
  rCtx.fillStyle = '#000000';
  rCtx.fillRect(0, 0, W, H);
  rCtx.fillStyle = '#ffffff';
  rCtx.beginPath();
  featherPoly.forEach((pt, i) => (i === 0 ? rCtx.moveTo(pt[0], pt[1]) : rCtx.lineTo(pt[0], pt[1])));
  rCtx.closePath();
  rCtx.fill();

  // Carve 2 sleek Unicorn hollow tech slits inside the feather blade!
  rCtx.fillStyle = '#282828'; // semi-transparent hollow window
  const slit1 = [P(0.20, 0.62), P(0.44, 0.66), P(0.41, 0.56), P(0.18, 0.52)];
  const slit2 = [P(0.52, 0.66), P(0.72, 0.64), P(0.69, 0.54), P(0.50, 0.56)];
  for (const sl of [slit1, slit2]) {
    rCtx.beginPath();
    sl.forEach((pt, i) => (i === 0 ? rCtx.moveTo(pt[0], pt[1]) : rCtx.lineTo(pt[0], pt[1])));
    rCtx.closePath();
    rCtx.fill();
  }

  // G channel: crisp outer neon contour + leading edge glow + segmented HUD ticks
  gCtx.fillStyle = '#000000';
  gCtx.fillRect(0, 0, W, H);
  gCtx.save();
  gCtx.lineJoin = 'miter';
  gCtx.shadowColor = '#ffffff';
  gCtx.shadowBlur = 10;
  gCtx.strokeStyle = '#ffffff';
  gCtx.lineWidth = 5.5;
  gCtx.beginPath();
  featherPoly.forEach((pt, i) => (i === 0 ? gCtx.moveTo(pt[0], pt[1]) : gCtx.lineTo(pt[0], pt[1])));
  gCtx.closePath();
  gCtx.stroke();

  // Leading-edge blazing spine
  gCtx.lineWidth = 7.0;
  gCtx.beginPath();
  [P(0.01, 0.56), P(0.11, 0.76), P(0.42, 0.84), P(0.76, 0.80), P(0.98, 0.62)].forEach((pt, i) =>
    i === 0 ? gCtx.moveTo(pt[0], pt[1]) : gCtx.lineTo(pt[0], pt[1])
  );
  gCtx.stroke();

  // Small segmented tech bars along upper ridge
  gCtx.shadowBlur = 4;
  gCtx.fillStyle = '#ffffff';
  for (const bx of [0.16, 0.24, 0.32, 0.54, 0.62, 0.70]) {
    const bp = [P(bx, 0.77), P(bx + 0.045, 0.77), P(bx + 0.025, 0.68), P(bx - 0.02, 0.68)];
    gCtx.beginPath();
    bp.forEach((pt, i) => (i === 0 ? gCtx.moveTo(pt[0], pt[1]) : gCtx.lineTo(pt[0], pt[1])));
    gCtx.closePath();
    gCtx.fill();
  }
  gCtx.restore();

  // B channel: SEAMLESS horizontally-tiling Crop-C 45° jagged glowing circuit energy veins!
  bCtx.fillStyle = '#000000';
  bCtx.fillRect(0, 0, W, H);
  bCtx.save();
  bCtx.lineJoin = 'miter';
  bCtx.shadowColor = '#ffffff';
  bCtx.shadowBlur = 8;
  bCtx.strokeStyle = '#ffffff';

  const drawWrapPath = (pts, lw) => {
    bCtx.lineWidth = lw;
    for (const shift of [-W, 0, W]) {
      bCtx.beginPath();
      pts.forEach((pt, i) => {
        const x = pt[0] * W + shift;
        const y = (1.0 - pt[1]) * H;
        if (i === 0) bCtx.moveTo(x, y);
        else bCtx.lineTo(x, y);
      });
      bCtx.stroke();
    }
  };

  // Primary 45° jagged Psycho-Frame lightning-circuit vein (tiles seamlessly at u=0..1!)
  drawWrapPath([
    [0.00, 0.52], [0.14, 0.52], [0.22, 0.68], [0.38, 0.68],
    [0.46, 0.44], [0.64, 0.44], [0.72, 0.64], [0.88, 0.64], [1.00, 0.52],
  ], 5.5);

  // Secondary counter-stepped thin circuit branch
  drawWrapPath([
    [0.00, 0.38], [0.20, 0.38], [0.28, 0.54], [0.52, 0.54],
    [0.60, 0.72], [0.80, 0.72], [0.88, 0.38], [1.00, 0.38],
  ], 3.2);

  bCtx.restore();

  // Pack R, G, B into one single crisp RGBA CanvasTexture
  const outC = makeC();
  const outCtx = outC.getContext('2d');
  const outImg = outCtx.createImageData(W, H);
  const dR = rCtx.getImageData(0, 0, W, H).data;
  const dG = gCtx.getImageData(0, 0, W, H).data;
  const dB = bCtx.getImageData(0, 0, W, H).data;
  const dst = outImg.data;
  for (let i = 0; i < W * H * 4; i += 4) {
    dst[i]     = dR[i];
    dst[i + 1] = dG[i];
    dst[i + 2] = dB[i];
    dst[i + 3] = 255;
  }
  outCtx.putImageData(outImg, 0, 0);

  const tex = new THREE.CanvasTexture(outC);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  _cachedUnicornWingTex = tex;
  return tex;
}

/**
 * Builds a gracefully curved 3D swept feather ribbon geometry (root at x=0 -> curved swept tip at x=-len).
 * Curving upward and slightly outward like Crop A's iconic Gundam Unicorn wing feathers!
 */
function buildCurvedFeatherGeo(len, wid, archUp, archOut, rollRad) {
  const segs = 10;
  const positions = [];
  const uvs = [];
  const indices = [];

  const cosR = Math.cos(rollRad);
  const sinR = Math.sin(rollRad);

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    // Sweep backward along -X, gracefully arching upward (+Y) and outward (archOut along Z)
    const cx = -u * len;
    const cy = archUp * Math.pow(u, 1.35);
    const cz = archOut * Math.pow(u, 1.25);

    const halfW = wid * 0.5;
    // Ribbon cross-section rolled by rollRad so it is 100% visible from BOTH chase cam & side cam!
    const dy = halfW * cosR;
    const dz = halfW * sinR;

    positions.push(cx, cy - dy, cz - dz); // v = 0 (bottom trailing edge)
    positions.push(cx, cy + dy, cz + dz); // v = 1 (top leading edge)
    uvs.push(u, 0, u, 1);

    if (i < segs) {
      const base = i * 2;
      indices.push(base, base + 2, base + 1);
      indices.push(base + 1, base + 2, base + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Creates a pair of left & right Gundam Unicorn Awakened Psycho-Frame Side Wings attached to a car's rootGroup.
 * Zero particle loops, zero per-frame allocations — pure GPU Shader flowing energy + dynamic deploy!
 */
export function attachUnicornWallWings(rootGroup) {
  const wingTex = getUnicornWingTexture();

  const makeWingSide = (side) => {
    // side = +1 (right wall) or -1 (left wall)
    const wingGroup = new THREE.Group();
    // Anchor at mid-front upper waist right above the guardrail lip so it's NEVER occluded!
    wingGroup.position.set(0.18, 0.30, side * 0.76);
    wingGroup.visible = false;

    const uniforms = {
      uTex: { value: wingTex },
      uTime: { value: 0 },
      uDeploy: { value: 0 },
      uIntensity: { value: 1.0 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uTex;
        uniform float uTime;
        uniform float uDeploy;
        uniform float uIntensity;
        varying vec2 vUv;
        void main() {
          if (uDeploy <= 0.01) discard;
          // Unfold smoothly from root (u=0) -> tip (u=1) as uDeploy rises 0..1
          float reach = smoothstep(uDeploy + 0.08, uDeploy - 0.16, vUv.x);
          if (reach <= 0.01) discard;

          vec4 shapeSample = texture2D(uTex, vUv);
          float bodyMask = shapeSample.r;
          float edgeMask = shapeSample.g;
          if (bodyMask < 0.05 && edgeMask < 0.05) discard;

          // Scrolling 45° Unicorn Psycho-Frame circuit energy flowing continuously root -> tip!
          float flowU = fract(vUv.x * 1.35 - uTime * (2.6 + uIntensity * 1.4));
          float circuit = texture2D(uTex, vec2(flowU, vUv.y)).b * bodyMask;

          // Traveling luminous pulse wave along feather length ("不断新陈代谢的能量羽翼"!)
          float pulse = 0.72 + 0.28 * sin(vUv.x * 9.0 - uTime * 11.0);

          // Authentic Gundam Unicorn Awakened Emerald-Green + Ice-Cyan + Blazing White Core (ZERO dark pixels!)
          vec3 emerald = vec3(0.02, 0.96, 0.62);
          vec3 neonCyan = vec3(0.28, 1.00, 0.86);
          vec3 hotWhite = vec3(0.96, 1.00, 0.99);

          vec3 col = emerald * (0.85 + 0.25 * pulse);
          col = mix(col, neonCyan, clamp(edgeMask * 0.85, 0.0, 1.0));
          col = mix(col, hotWhite, clamp(circuit * 0.95 + edgeMask * 0.45 * uIntensity, 0.0, 1.0));

          // Bright high-energy boost so it glows vividly against both orange track & bright sky!
          col *= (1.05 + 0.25 * uIntensity);

          // Crisp opacity: translucent emerald body + opaque blazing edges & circuit veins!
          float tipFade = smoothstep(1.0, 0.84, vUv.x);
          float alpha = clamp((bodyMask * 0.56 + edgeMask * 0.78 + circuit * 0.85) * reach * tipFade * min(1.0, uDeploy * 1.5), 0.0, 0.96);
          if (alpha < 0.03) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    // 4 layered sweeping feathers forming the iconic Gundam Unicorn single-side wing fan!
    // Roll angle (~38°..52°) tilts the ribbon face toward BOTH chase cam & side cam for full 3D presence!
    const tiers = [
      { len: 1.72, wid: 0.34, archUp: 0.78, archOut: side * 0.42, yOff: 0.14, xOff:  0.08, roll: side * 0.72 },
      { len: 1.52, wid: 0.30, archUp: 0.52, archOut: side * 0.52, yOff: 0.06, xOff: -0.06, roll: side * 0.82 },
      { len: 1.26, wid: 0.26, archUp: 0.28, archOut: side * 0.46, yOff: -0.02, xOff: -0.22, roll: side * 0.90 },
      { len: 0.96, wid: 0.21, archUp: 0.10, archOut: side * 0.34, yOff: -0.08, xOff: -0.36, roll: side * 0.78 },
    ];

    const featherMeshes = [];
    for (const tr of tiers) {
      const geo = buildCurvedFeatherGeo(tr.len, tr.wid, tr.archUp, tr.archOut, tr.roll);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(tr.xOff, tr.yOff, 0);
      m.renderOrder = 12;
      wingGroup.add(m);
      featherMeshes.push(m);
    }

    rootGroup.add(wingGroup);
    return { group: wingGroup, uniforms, deploy: 0, side };
  };

  const leftWing = makeWingSide(-1);
  const rightWing = makeWingSide(1);
  let clock = 0;

  function update(dt, rubbingWall, speedKmh, wallPressNorm = 1.0) {
    clock += dt;
    const fastEnough = speedKmh > 20;
    const pressScale = Math.min(1.35, 0.65 + wallPressNorm * 0.38);

    const targetR = (fastEnough && rubbingWall > 0) ? Math.min(1.0, pressScale) : 0.0;
    const targetL = (fastEnough && rubbingWall < 0) ? Math.min(1.0, pressScale) : 0.0;

    for (const [w, tgt] of [[leftWing, targetL], [rightWing, targetR]]) {
      const rate = tgt > w.deploy ? 13.0 : 4.8; // snappy unfold on contact, graceful fade-retract on release!
      w.deploy += (tgt - w.deploy) * Math.min(1.0, dt * rate);
      if (w.deploy < 0.015) {
        w.deploy = 0;
        w.group.visible = false;
      } else {
        w.group.visible = true;
        w.uniforms.uTime.value = clock;
        w.uniforms.uDeploy.value = w.deploy;
        w.uniforms.uIntensity.value = Math.min(1.5, 0.7 + wallPressNorm * 0.45);
        // Subtle dynamic wing flare outward as wall pressure increases!
        const flare = 0.78 + 0.32 * w.deploy;
        w.group.scale.set(flare, flare, flare);
      }
    }
  }

  function reset() {
    leftWing.deploy = 0;
    leftWing.group.visible = false;
    rightWing.deploy = 0;
    rightWing.group.visible = false;
  }

  return { update, reset };
}

// Keep lightweight no-op compatibility stub if anything imports createCrystalShardFX
export function createCrystalShardFX() {
  return { emitWallBurst() {}, update() {}, clear() {} };
}
