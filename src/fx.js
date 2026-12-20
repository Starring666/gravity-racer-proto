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
  const tex = loader.load('./assets/unicorn_wing.png?v=158');
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  _cachedUnicornWingTex = tex;
  return tex;
}

/**
 * Attaches a pair of sleek, authentic 3-blade Gundam Unicorn side wings (one left, one right)
 * sweeping tightly backward along the car's velocity direction when rubbing the guardrail.
 */
export function attachUnicornWallWings(rootGroup) {
  const wingTex = getUnicornWingTexture();

  // Single clean static wing plane: root anchored at (0, 0, 0), sweeping backward along -X and upward along +Y!
  // Width 1.85m (along -X), Height 1.38m (exact 512:384 aspect ratio of assets/unicorn_wing.png!)
  const makeWingSide = (side) => {
    const geo = new THREE.PlaneGeometry(1.85, 1.38);
    // Shift so bottom-left (root u=0, v=0) sits at origin (0, 0, 0), then rotate 180° around Y so tip sweeps backward (-X)!
    geo.translate(0.925, 0.69, 0);
    geo.rotateY(Math.PI);

    const mat = new THREE.MeshBasicMaterial({
      map: wingTex,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false, // 保持原图清透高亮的青绿质感，不被色调映射压暗！
    });

    const mesh = new THREE.Mesh(geo, mat);
    // Anchor right at the scraping side waist of the car, sweeping tightly backward along velocity direction:
    // Only a sleek 15° outward yaw + gentle 22° tilt so it hugs the velocity vector cleanly while staying crisp from chase cam!
    mesh.position.set(0.32, 0.14, side * 0.76);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.y = side * 0.26;  // 约 15° 紧贴速度方向微张（绝不夸张乱张开！）
    mesh.rotation.x = -side * 0.36; // 约 20° 优雅外倾，追尾与侧面皆清晰可见完整三片叠层
    mesh.visible = false;
    mesh.renderOrder = 12;

    rootGroup.add(mesh);
    return { mesh, mat, deploy: 0, side };
  };

  const leftWing = makeWingSide(-1);
  const rightWing = makeWingSide(1);

  function update(dt, rubbingWall, speedKmh, wallPressNorm = 1.0) {
    const fastEnough = speedKmh > 20;
    const pressScale = Math.min(1.0, 0.72 + wallPressNorm * 0.22);

    const targetR = (fastEnough && rubbingWall > 0) ? pressScale : 0.0;
    const targetL = (fastEnough && rubbingWall < 0) ? pressScale : 0.0;

    for (const [w, tgt] of [[leftWing, targetL], [rightWing, targetR]]) {
      const rate = tgt > w.deploy ? 12.0 : 5.5;
      w.deploy += (tgt - w.deploy) * Math.min(1.0, dt * rate);
      if (w.deploy < 0.02) {
        w.deploy = 0;
        w.mesh.visible = false;
      } else {
        w.mesh.visible = true;
        w.mat.opacity = Math.min(0.95, w.deploy * 0.96);
        const sc = 0.76 + 0.24 * w.deploy;
        w.mesh.scale.set(sc, sc, sc);
      }
    }
  }

  function reset() {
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
