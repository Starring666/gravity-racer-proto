import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { GroundedSkybox } from 'three/addons/objects/GroundedSkybox.js';

/**
 * Photorealistic GroundedSkybox Sunlit Room Environment (src/environment.js)
 *
 * Uses authentic CC0 Poly Haven `lebombo` (empty sunlit modern oak-floor room):
 *  - assets/env/lebombo_1k.hdr  -> 32-bit HDR PMREM reflections (scene.environment)
 *  - assets/env/lebombo_sky.jpg -> 3K (3072x1536, 251 KB) GroundedSkybox with flattened oak floor at y = floorY
 *  - Transparent ShadowMaterial plane at y = floorY + 0.03 -> catches real static sun shadows directly on the photo floor!
 *
 * Total environment render cost: 2 Draw Calls — ultra-light, rock-solid 60fps on iOS Safari!
 */

export function createSunlitGalleryEnvironment(scene, renderer, isMobileDevice = false) {
  const envGroup = new THREE.Group();
  envGroup.name = 'GroundedSkyboxEnvironment';
  scene.add(envGroup);

  // Exact sun direction matched to the bright sheer-curtain sunlit window in lebombo.jpg!
  const sunDir = new THREE.Vector3(0.647, 0.569, 0.507).normalize();

  // Disable flat distance fog so the real photographed room stays crystal-clear
  scene.fog = null;

  // 1. Instant warm fallback PMREM on frame 0 while HDR streams in
  let activeEnvRT = null;
  function buildFallbackEnv() {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0xc8c0b4);
    const winMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(42, 22),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(7.5, 7.2, 6.6) })
    );
    winMesh.position.copy(sunDir).multiplyScalar(28);
    winMesh.lookAt(0, 0, 0);
    envScene.add(winMesh);

    const floorBounce = new THREE.Mesh(
      new THREE.PlaneGeometry(120, 120),
      new THREE.MeshBasicMaterial({ color: 0xa28158 })
    );
    floorBounce.position.y = -12;
    floorBounce.rotation.x = -Math.PI / 2;
    envScene.add(floorBounce);

    activeEnvRT = pmrem.fromScene(envScene, 0.04);
    scene.environment = activeEnvRT.texture;
    if ('environmentIntensity' in scene) scene.environmentIntensity = 0.86;
    pmrem.dispose();
  }
  buildFallbackEnv();

  // 2. Load 32-bit HDRI (lebombo_1k.hdr) for exact window & oak reflections on crystal cars!
  const rgbeLoader = new RGBELoader();
  rgbeLoader.load(
    './assets/env/lebombo_1k.hdr',
    (hdrTex) => {
      const pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      const rt = pmrem.fromEquirectangular(hdrTex);
      if (activeEnvRT) activeEnvRT.dispose();
      activeEnvRT = rt;
      scene.environment = rt.texture;
      if ('environmentIntensity' in scene) scene.environmentIntensity = 0.88;
      hdrTex.dispose();
      pmrem.dispose();
    },
    undefined,
    (err) => {
      console.warn('[env] HDRI load failed, keeping fallback PMREM:', err);
    }
  );

  // 3. Load crisp 3K tone-mapped lebombo panorama for GroundedSkybox
  const texLoader = new THREE.TextureLoader();
  const skyTex = texLoader.load('./assets/env/lebombo_sky.jpg');
  skyTex.colorSpace = THREE.SRGBColorSpace;
  skyTex.mapping = THREE.EquirectangularReflectionMapping;
  skyTex.anisotropy = Math.min(isMobileDevice ? 4 : 8, renderer.capabilities.getMaxAnisotropy());

  // Transparent shadow-catcher material laid right over the flattened photographed oak floor
  const shadowFloorMat = new THREE.ShadowMaterial({
    color: new THREE.Color(0x1e150c),
    opacity: 0.36,
  });

  const stageGroup = new THREE.Group();
  envGroup.add(stageGroup);

  function clearStage() {
    while (stageGroup.children.length > 0) {
      const ch = stageGroup.children[0];
      stageGroup.remove(ch);
      if (ch.geometry) ch.geometry.dispose();
      if (ch.material && ch.material !== shadowFloorMat) ch.material.dispose();
    }
  }

  /**
   * Fits GroundedSkybox + transparent ShadowMaterial floor seamlessly around the active track
   * and returns world-space bounds for 100% static sun shadows.
   */
  function fitToTrack(spline, floorY) {
    clearStage();

    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;
    const nSamples = 140;
    for (let i = 0; i <= nSamples; i++) {
      const s = (i / nSamples) * spline.length;
      const fr = spline.sample(s);
      if (fr.pos.x < minX) minX = fr.pos.x;
      if (fr.pos.x > maxX) maxX = fr.pos.x;
      if (fr.pos.y < minY) minY = fr.pos.y;
      if (fr.pos.y > maxY) maxY = fr.pos.y;
      if (fr.pos.z < minZ) minZ = fr.pos.z;
      if (fr.pos.z > maxZ) maxZ = fr.pos.z;
    }

    const cx = 0.5 * (minX + maxX);
    const cy = 0.5 * (minY + maxY);
    const cz = 0.5 * (minZ + maxZ);
    const trackSpanX = maxX - minX;
    const trackSpanZ = maxZ - minZ;
    const maxSpan = Math.max(trackSpanX, trackSpanZ);
    const trackH = maxY - floorY;

    // GroundedSkybox dimensions:
    // - Flattened oak floor sits at exactly world y = floorY (skybox.position.y = floorY + height)
    // - Generous radius ensures camera never clips the walls even on 800m Silverstone!
    const height = Math.max(92, trackH * 1.45 + 34);
    const radius = Math.max(460, maxSpan * 1.85);
    const res = isMobileDevice ? 48 : 64;

    const skybox = new GroundedSkybox(skyTex, height, radius, res);
    skybox.position.set(cx, floorY + height, cz);
    // Keep original photograph brightness natural under ACESFilmicToneMapping
    if (skybox.material) {
      skybox.material.toneMapped = true;
    }
    stageGroup.add(skybox);

    // Transparent shadow-catcher floor flush with the photographed oak floor at y = floorY + 0.03
    const floorSize = Math.max(400, maxSpan * 2.2);
    const shadowFloor = new THREE.Mesh(new THREE.PlaneGeometry(floorSize, floorSize), shadowFloorMat);
    shadowFloor.rotation.x = -Math.PI / 2;
    shadowFloor.position.set(cx, floorY + 0.03, cz);
    shadowFloor.receiveShadow = true;
    stageGroup.add(shadowFloor);

    const halfRadius = maxSpan * 0.55 + 16;
    return { cx, cy, cz, halfRadius };
  }

  return {
    sunDir,
    fitToTrack,
  };
}
