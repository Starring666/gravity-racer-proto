import * as THREE from 'three';

/**
 * Mobile-Optimized Visual Polish Module (src/fx.js)
 *
 * 1) Authentic Extracted 3-Blade Gundam Unicorn Side Wing (assets/unicorn_wing.png)
 *    - Directly extracted from the original Gundam Unicorn cockpit reference (exact 3-blade tight overlapping angle!)
 *    - Single clean static wing plane per side sweeping sleekly backward along the car's velocity direction
 *    - toneMapped: false so anime emerald-cyan stays crisp & vivid, 100% zero mobile overhead!
 * 2) Shared Soft Underbody Contact AO Shadow Texture (1 quad per car, zero overhead)
 */

// 暂存开关：独角兽蹭墙羽翼特效（v1.60 完整贴图与 Shader 已保留，日后改为 true 即可一键恢复）
export const ENABLE_WALL_RUB_WINGS = false;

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

function getUnicornWingTexture() {
  if (_cachedUnicornWingTex) return _cachedUnicornWingTex;
  const loader = new THREE.TextureLoader();
  const tex = loader.load('./assets/unicorn_wing.png?v=160');
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  _cachedUnicornWingTex = tex;
  return tex;
}

const WING_VERT = /* glsl */`
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const WING_FRAG = /* glsl */`
  precision highp float;
  uniform sampler2D uMap;
  uniform float uTime;
  uniform float uFlowPhase;
  uniform float uOpacity;
  uniform float uPress;
  uniform float uSideSeed;
  varying vec2 vUv;

  float hash11(float p) {
    p = fract(p * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return fract(p);
  }

  void main() {
    // 1. Per-blade independent subtle pivoting around the root (0.05, 0.14) in true metric space (aspect 768/224 = 3.4286)
    const float ASPECT = 3.4286;
    const vec2 ROOT = vec2(0.05, 0.14);
    vec2 dp = vUv - ROOT;
    vec2 pm = vec2(dp.x * ASPECT, dp.y);
    float r = length(pm);
    float ang = atan(pm.y, max(0.0001, pm.x)); // rad: bot ~0.02, mid ~0.15, top ~0.28

    // Smooth non-overlapping weights across the empty gaps between the 3 blades
    float wTop = smoothstep(0.20, 0.25, ang);
    float wBot = 1.0 - smoothstep(0.06, 0.11, ang);
    float wMid = clamp(1.0 - wTop - wBot, 0.0, 1.0);

    // Independent gentle aerodynamic flutter around root (±2.0° ~ ±2.5°), locked at root
    float pivotMask = smoothstep(0.04, 0.24, r);
    float oscTop = 0.044 * sin(uTime * 6.4 + uSideSeed);
    float oscMid = 0.036 * sin(uTime * 8.1 + 2.15 + uSideSeed * 1.3);
    float oscBot = 0.034 * sin(uTime * 9.8 + 4.25 + uSideSeed * 0.7);
    float dTheta = (wTop * oscTop + wMid * oscMid + wBot * oscBot) * pivotMask;

    float c = cos(dTheta);
    float s = sin(dTheta);
    vec2 pmRot = vec2(pm.x * c - pm.y * s, pm.x * s + pm.y * c);
    vec2 uv = ROOT + vec2(pmRot.x / ASPECT, pmRot.y);

    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;

    vec4 texel = texture2D(uMap, uv);
    if (texel.a < 0.04) discard;

    // 2. Intermittent fragmented streamwise flow: solid at root -> increasingly shattered toward wingtips
    float bladeId = wMid * 1.0 + wTop * 2.0;
    float bladePhase = bladeId * 1.43 + uSideSeed * 3.1;
    float bladeSpeed = 0.94 + wMid * 0.18 + wBot * 0.09;

    // Diagonal chamfered streamwise coordinate (matches Unicorn angular notches)
    float sCoord = uv.x - uv.y * 0.20;
    float tipT = smoothstep(0.14, 0.90, uv.x);

    // Primary energy packets flowing from root (0) -> tip (1)
    float flow1 = sCoord * 5.0 - uFlowPhase * bladeSpeed + bladePhase;
    float cell1 = floor(flow1);
    float frac1 = fract(flow1);
    float h1 = hash11(cell1 + bladeId * 17.7 + uSideSeed * 5.3);

    // Duty cycle shrinks toward wingtip so tip breaks into crisp detached shards
    float duty1 = mix(0.84, 0.44, tipT) * (0.86 + 0.18 * uPress);
    float active1 = step(mix(0.06, 0.34, tipT), h1);
    float seg1 = active1 * smoothstep(0.0, 0.07, frac1) * (1.0 - smoothstep(duty1 - 0.09, duty1, frac1));

    // Secondary fine mechanical slivers shedding in the wake gaps
    float flow2 = sCoord * 12.5 - uFlowPhase * 1.48 * bladeSpeed + bladePhase * 2.3;
    float cell2 = floor(flow2);
    float frac2 = fract(flow2);
    float h2 = hash11(cell2 * 1.37 + bladeId * 31.1 + uSideSeed * 9.7);
    float active2 = step(mix(0.35, 0.56, tipT), h2);
    float seg2 = active2 * smoothstep(0.0, 0.08, frac2) * (1.0 - smoothstep(0.36, 0.48, frac2));

    // Root stays solid & continuous; mid/tip become intermittent fragmented flow
    float rootSolid = 1.0 - smoothstep(0.08, 0.40, uv.x);
    float streamMask = max(rootSolid * 0.96, max(seg1, seg2 * 0.85));
    // Subtle translucent ghost continuity in mid-wing so silhouette still reads cleanly
    float midGhost = (1.0 - smoothstep(0.25, 0.78, uv.x)) * 0.18;
    float finalMask = clamp(max(streamMask, midGhost), 0.0, 1.0);

    // 3. Subtle crisp cyan-white leading-edge glint on flowing fragments
    float leadEdge = active1 * exp(-abs(frac1 - 0.06) * 24.0) * smoothstep(0.12, 0.55, uv.x);
    vec3 col = texel.rgb + vec3(0.26, 0.52, 0.48) * (leadEdge * 0.65 + seg2 * 0.18 * tipT);

    float alpha = texel.a * finalMask * uOpacity;
    if (alpha < 0.02) discard;

    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`;

/**
 * Attaches a pair of sleek, authentic 3-blade Gundam Unicorn side wings (one left, one right)
 * sweeping tightly backward along the car's velocity direction when rubbing the guardrail,
 * with solid-root -> fragmented-tip aerodynamic shedding and independent 3-blade root flutter.
 */
export function attachUnicornWallWings(rootGroup) {
  if (!ENABLE_WALL_RUB_WINGS) {
    return { update() {}, reset() {} };
  }
  const wingTex = getUnicornWingTexture();

  // Single clean aerodynamic wing plane: root anchored at (0, 0, 0), sweeping sleekly backward along -X!
  // Length 2.95m (along -X), Height 0.86m (exact 768:224 = 3.43:1 aerodynamic aspect ratio of assets/unicorn_wing.png!)
  const makeWingSide = (side) => {
    const geo = new THREE.PlaneGeometry(2.95, 0.86);
    // Shift so bottom-left (root u=0, v=0) sits at origin (0, 0, 0), then rotate 180° around Y so tip sweeps backward (-X)!
    geo.translate(1.475, 0.43, 0);
    geo.rotateY(Math.PI);

    const uniforms = {
      uMap: { value: wingTex },
      uTime: { value: 0 },
      uFlowPhase: { value: 0 },
      uOpacity: { value: 0 },
      uPress: { value: 1.0 },
      uSideSeed: { value: side > 0 ? 1.7 : 0.0 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: WING_VERT,
      fragmentShader: WING_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    const mesh = new THREE.Mesh(geo, mat);
    // Anchor low & sleek along the car's scraping flank, hugging the aerodynamic airflow vector:
    mesh.position.set(0.45, 0.08, side * 0.78);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.y = side * 0.16;  // 约 9° 紧贴气流的微张角，顺滑符合流体力学
    mesh.rotation.x = -side * 0.28; // 约 16° 轻盈外倾，追尾与侧面皆清晰可见紧凑三片叠层
    mesh.visible = false;
    mesh.renderOrder = 12;

    rootGroup.add(mesh);
    return { mesh, mat, uniforms, deploy: 0, side };
  };

  const leftWing = makeWingSide(-1);
  const rightWing = makeWingSide(1);
  let elapsed = 0;
  let flowPhase = 0;

  function update(dt, rubbingWall, speedKmh, wallPressNorm = 1.0) {
    const fastEnough = speedKmh > 20;
    const pressClamped = Math.max(0.0, Math.min(1.0, wallPressNorm));
    const pressScale = Math.min(1.0, 0.74 + pressClamped * 0.26);

    const targetR = (fastEnough && rubbingWall > 0) ? pressScale : 0.0;
    const targetL = (fastEnough && rubbingWall < 0) ? pressScale : 0.0;

    // Speed-coupled streamwise flow phase (faster car -> faster shedding fragments!)
    const speedFactor = Math.max(0.45, Math.min(2.6, speedKmh / 110));
    elapsed += dt;
    flowPhase += dt * (4.2 * speedFactor);

    for (const [w, tgt] of [[leftWing, targetL], [rightWing, targetR]]) {
      const rate = tgt > w.deploy ? 12.0 : 5.5;
      w.deploy += (tgt - w.deploy) * Math.min(1.0, dt * rate);
      if (w.deploy < 0.02) {
        w.deploy = 0;
        w.mesh.visible = false;
      } else {
        w.mesh.visible = true;
        w.uniforms.uTime.value = elapsed;
        w.uniforms.uFlowPhase.value = flowPhase;
        w.uniforms.uOpacity.value = Math.min(0.96, w.deploy * 0.98);
        w.uniforms.uPress.value = pressClamped;
        const sc = 0.78 + 0.22 * w.deploy;
        w.mesh.scale.set(sc, sc, sc);
      }
    }
  }

  function reset() {
    elapsed = 0;
    flowPhase = 0;
    leftWing.deploy = 0;
    leftWing.mesh.visible = false;
    rightWing.deploy = 0;
    rightWing.mesh.visible = false;
  }

  return { update, reset };
}

export function createCrystalShardFX() {
  return { emitWallBurst() {}, update() {}, clear() {} };
}
