import {cityReflections} from './cityReflections.js?v=258';
import {createCitySky} from './citySky.js?v=256';
import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

/**
 * Sunlit Modern Architectural Collector's Hall (src/environment.js)
 *
 * Uses authentic CC0 Poly Haven assets stored locally in assets/env/:
 *  - lebombo_1k.hdr: Real 32-bit HDR sunlit modern oak-floor interior IBL (window reflections + warm wood bounce)
 *  - wood_floor_{diff,rough,nor}.jpg (laminate_floor_02): Satin oak plank floor PBR
 *  - plaster_wall_{diff,rough,nor}.jpg (beige_wall_001): Warm architectural plaster wall PBR
 *
 * Dynamically fits a grand, minimalist sunlit gallery around any track's real bounding box
 * with floor-to-ceiling panoramic windows, warm oak floor sunbeams, architectural pilasters,
 * and an outdoor atmospheric sky dome — ~18 static meshes total, 60fps on iOS Safari.
 */

const SKY_VERT = /* glsl */`
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAG = /* glsl */`
  precision highp float;
  uniform vec3 uSunDir;
  uniform float uNight;
  varying vec3 vWorldDir;

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, -0.15, 1.0);

    // Day: warm sunlit horizon -> crisp sky blue zenith
    vec3 dayHorizon = vec3(0.97, 0.94, 0.88);
    vec3 dayMid     = vec3(0.68, 0.83, 0.96);
    vec3 dayZenith  = vec3(0.36, 0.62, 0.88);
    vec3 daySky = mix(dayHorizon, dayMid, smoothstep(-0.02, 0.24, h));
    daySky = mix(daySky, dayZenith, smoothstep(0.22, 0.82, h));

    float sunDot = max(0.0, dot(dir, normalize(uSunDir)));
    float haloWide = pow(sunDot, 5.0) * 0.32;
    float haloTight = pow(sunDot, 48.0) * 0.55;
    float sunCore = smoothstep(0.9965, 0.9992, sunDot) * 1.4;
    daySky += vec3(1.0, 0.93, 0.78) * (haloWide + haloTight) + vec3(1.0, 0.98, 0.92) * sunCore;
    daySky = mix(vec3(0.86, 0.81, 0.74), daySky, smoothstep(-0.12, 0.02, h));

    // Night: deep architectural midnight sky -> soft cool moonlit horizon
    vec3 nightHorizon = vec3(0.08, 0.12, 0.20);
    vec3 nightMid     = vec3(0.04, 0.07, 0.14);
    vec3 nightZenith  = vec3(0.015, 0.025, 0.055);
    vec3 nightSky = mix(nightHorizon, nightMid, smoothstep(-0.02, 0.28, h));
    nightSky = mix(nightSky, nightZenith, smoothstep(0.25, 0.85, h));
    // Soft cool moon halo
    float moonHalo = pow(sunDot, 22.0) * 0.22 + smoothstep(0.9975, 0.9994, sunDot) * 0.75;
    nightSky += vec3(0.62, 0.78, 1.0) * moonHalo;
    nightSky = mix(vec3(0.04, 0.05, 0.08), nightSky, smoothstep(-0.12, 0.02, h));

    vec3 sky = mix(daySky, nightSky, uNight);

    gl_FragColor = vec4(sky, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createSunlitGalleryEnvironment(scene, renderer, isMobileDevice = false, redraw=()=>{}) {

  let outdoor=null;
  const envGroup = new THREE.Group();
  envGroup.name = 'SunlitGalleryEnvironment';
  scene.add(envGroup);

  // Sun direction: shining diagonally through the panoramic -Z / +X window wall!
  const sunDir = new THREE.Vector3(0.42, 0.56, -0.71).normalize();

  // 1. Instant warm architectural fallback PMREM + dedicated low-key Night PMREM
  let dayEnvRT = null;
  let nightEnvRT = null;
  let isNightState = false;

  // PMREM owns the filtered target only. Release the temporary light cards
  // once they have been captured, including their uploaded vertex buffers.
  function releaseCards(cards) {
    const materials = new Set();
    for (const card of cards.children) {
      card.geometry.dispose();
      materials.add(card.material);
    }
    for (const mat of materials) mat.dispose();
  }

  function buildNightEnv() {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const nScene = new THREE.Scene();
    nScene.background = new THREE.Color(0x0b101b);
    // Cool midnight moonlight window panel
    const moonWin = new THREE.Mesh(
      new THREE.PlaneGeometry(44, 20),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.8, 2.8) })
    );
    moonWin.position.set(16, 12, -26);
    moonWin.lookAt(0, 6, 0);
    nScene.add(moonWin);
    // Subtle warm pin-light reflections (so crystal cars catch crisp nighttime highlights!)
    const pinMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.2, 3.6, 2.6) });
    for (const [px, py, pz] of [[-14, 16, 12], [12, 18, 14], [0, 22, -4]]) {
      const pin = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), pinMat);
      pin.position.set(px, py, pz);
      pin.lookAt(0, 0, 0);
      nScene.add(pin);
    }
    nightEnvRT = pmrem.fromScene(nScene, 0.04);
    releaseCards(nScene);
    pmrem.dispose();
  }
  buildNightEnv();

  function buildFallbackEnv() {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0xc8c2b6);

    const winMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(7.5, 7.2, 6.6) });
    const winMesh = new THREE.Mesh(new THREE.PlaneGeometry(46, 22), winMat);
    winMesh.position.set(16, 12, -26);
    winMesh.lookAt(0, 6, 0);
    envScene.add(winMesh);

    const skyMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.6, 4.1, 4.8) });
    const skyPanel = new THREE.Mesh(new THREE.PlaneGeometry(36, 36), skyMat);
    skyPanel.position.set(0, 26, 0);
    skyPanel.rotation.x = Math.PI / 2;
    envScene.add(skyPanel);

    const woodBounce = new THREE.Mesh(
      new THREE.PlaneGeometry(120, 120),
      new THREE.MeshBasicMaterial({ color: 0x9b7a54 })
    );
    woodBounce.position.y = -12;
    woodBounce.rotation.x = -Math.PI / 2;
    envScene.add(woodBounce);

    dayEnvRT = pmrem.fromScene(envScene, 0.04);
    releaseCards(envScene);
    scene.environment = dayEnvRT.texture;
    if ('environmentIntensity' in scene) scene.environmentIntensity = 0.72;
    pmrem.dispose();
  }
  buildFallbackEnv();

  // 2. Load authentic Poly Haven CC0 32-bit HDRI (lebombo_1k.hdr) for photorealistic daytime window & oak reflections!
  let generation=0;
  function loadGalleryHDR() {
    const ticket=++generation;
    new RGBELoader().load('./assets/env/lebombo_1k.hdr', hdrTex=>{
      let pmrem;
      try {
        if(ticket!==generation || renderer.getContext().isContextLost())return;
        pmrem=new THREE.PMREMGenerator(renderer);
        const rt=pmrem.fromEquirectangular(hdrTex);
        dayEnvRT?.dispose();
        dayEnvRT=rt;
        if(!isNightState&&!outdoor){
          scene.environment=rt.texture;
          scene.environmentIntensity=.74;
          redraw();
        }
      } finally {
        hdrTex.dispose();
        pmrem?.dispose();
      }
    },undefined,err=>console.warn('[env] Using gallery lighting fallback',err));
  }
  loadGalleryHDR();

  // Render targets have no CPU backing. Rebuild them when the browser
  // returns a fresh context, even if the active track did not change.
  function restore() {
    city.reset();
    nightEnvRT?.dispose();
    dayEnvRT?.dispose();
    buildNightEnv();
    buildFallbackEnv();
    setNightMode(isNightState);
    loadGalleryHDR();
  }

  // 3. Outdoor Atmospheric Daylight / Night Sky Dome (seen through the panoramic floor-to-ceiling windows)
  const skyUniforms = {
    uSunDir: { value: sunDir.clone() },
    uNight: { value: 0.0 },
  };
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(1400, 32, 20),
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
    })
  );
  skyDome.renderOrder = -10;
  envGroup.add(skyDome);
  const sky=createCitySky(envGroup,renderer,isMobileDevice,redraw,skyDome);
  const city=cityReflections(scene,renderer,redraw,sky.uniforms);

  // 4. Load CC0 Poly Haven PBR Textures (Satin Oak Wood Floor + Warm Architectural Plaster Wall)
  const texLoader = new THREE.TextureLoader();
  const maxAniso = Math.min(isMobileDevice ? 4 : 8, renderer.capabilities.getMaxAnisotropy());

  function loadTiledTex(url, isColor = false) {
    const t = texLoader.load(url);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = maxAniso;
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  const woodDiff = loadTiledTex('./assets/env/wood_floor_diff.jpg', true);
  const woodRough = loadTiledTex('./assets/env/wood_floor_rough.jpg', false);
  const woodNor = loadTiledTex('./assets/env/wood_floor_nor.jpg', false);

  const wallDiff = loadTiledTex('./assets/env/plaster_wall_diff.jpg', true);
  const wallRough = loadTiledTex('./assets/env/plaster_wall_rough.jpg', false);
  const wallNor = loadTiledTex('./assets/env/plaster_wall_nor.jpg', false);

  // Warm satin oak floor material (collectible tabletop / architectural gallery floor)
  const floorMat = new THREE.MeshStandardMaterial({
    map: woodDiff,
    roughnessMap: woodRough,
    normalMap: woodNor,
    normalScale: new THREE.Vector2(0.45, 0.45),
    color: new THREE.Color(0xf6ede0),
    roughness: 0.78,
    metalness: 0.04,
    envMapIntensity: 0.95,
  });

  // Warm cream architectural plaster material
  const wallMat = new THREE.MeshStandardMaterial({
    map: wallDiff,
    roughnessMap: wallRough,
    normalMap: wallNor,
    normalScale: new THREE.Vector2(0.35, 0.35),
    color: new THREE.Color(0xf4efe6),
    roughness: 0.90,
    metalness: 0.02,
    envMapIntensity: 0.65,
  });

  // Architectural dark anodized bronze / charcoal metal for window mullions & baseboards
  const trimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x2b2927),
    roughness: 0.36,
    metalness: 0.68,
    envMapIntensity: 1.15,
  });

  // Subtle architectural glass tint (ultra-clear low-iron gallery glass)
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xeaf5ff),
    roughness: 0.06,
    metalness: 0.0,
    transparent: true,
    opacity: 0.11,
    envMapIntensity: 1.4,
    depthWrite: false,
  });

  // Soft sunlit window light pool decal on the oak floor (adds instant sunlit-room realism!)
  function createSunbeamPoolTex() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0.0, 'rgba(255, 246, 224, 0.0)');
    g.addColorStop(0.18, 'rgba(255, 246, 224, 0.24)');
    g.addColorStop(0.75, 'rgba(255, 242, 212, 0.16)');
    g.addColorStop(1.0, 'rgba(255, 238, 200, 0.0)');
    ctx.fillStyle = g;
    // Soft feathered window-pane light rectangle
    ctx.fillRect(18, 10, 220, 236);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  const sunbeamMat = new THREE.MeshBasicMaterial({
    map: createSunbeamPoolTex(),
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // Dynamic architectural hall group rebuilt cleanly when switching tracks
  const hallGroup = new THREE.Group();
  envGroup.add(hallGroup);

  function clearHall() {
    while (hallGroup.children.length > 0) {
      const ch = hallGroup.children[0];
      hallGroup.remove(ch);
      if (ch.geometry) ch.geometry.dispose();
    }
  }

  /**
   * Auto-fits the sunlit modern architectural gallery cleanly around the active track's bounds.
   */
  function fitToTrack(spline, floorY, options = {}) {
    clearHall();
    outdoor=options.outdoor?spline.id:null;
    setNightMode(isNightState);

    // Sample track bounding box
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;
    const nSamples = 120;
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
    const cz = 0.5 * (minZ + maxZ);
    // Keep sky dome centered on the scene
    skyDome.position.set(cx, floorY, cz);

    // Outdoor metropolis maps (e.g. Las Vegas Strip GP) use open sky dome + their own ground/cityscape!
    if (options && options.outdoor) {
      const halfRadius = Math.max(maxX - minX, maxZ - minZ) * 0.55 + 24;
      return { cx, cy: 0.5 * (minY + maxY), cz, halfRadius };
    }

    // Generous architectural hall margin so cameras & wide tracks never clip a wall
    const margin = 64;
    const spanX = Math.max(190, (maxX - minX) + margin * 2);
    const spanZ = Math.max(170, (maxZ - minZ) + margin * 2);
    const hallH = Math.max(96, (maxY - floorY) + 64);

    // 1) Satin Oak Wood Floor — large plank scale (~20m per tile) creates awesome miniature-toy scale cue!
    const tileMeters = 20.0;
    const repX = Math.max(6, Math.round(spanX / tileMeters));
    const repZ = Math.max(6, Math.round(spanZ / tileMeters));
    for (const t of [woodDiff, woodRough, woodNor]) {
      t.repeat.set(repX, repZ);
      t.needsUpdate = true;
    }

    const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(spanX + 20, spanZ + 20), floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.set(cx, floorY, cz);
    floorMesh.receiveShadow = true;
    hallGroup.add(floorMesh);

    // Wall plaster tiling
    for (const t of [wallDiff, wallRough, wallNor]) {
      t.repeat.set(Math.max(4, Math.round(spanX / 36)), Math.max(2, Math.round(hallH / 36)));
      t.needsUpdate = true;
    }

    const halfX = spanX * 0.5;
    const halfZ = spanZ * 0.5;
    const midY = floorY + hallH * 0.5;
    const wallThick = 2.4;

    // 2) 3 Warm Cream Architectural Plaster Walls (+Z back, -X left, +X right)
    // Back wall (+Z)
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(spanX + wallThick, hallH, wallThick), wallMat);
    backWall.position.set(cx, midY, cz + halfZ);
    backWall.receiveShadow = true;
    hallGroup.add(backWall);

    // Left wall (-X)
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(wallThick, hallH, spanZ), wallMat);
    leftWall.position.set(cx - halfX, midY, cz);
    leftWall.receiveShadow = true;
    hallGroup.add(leftWall);

    // Right wall (+X) — half-open architectural clerestory / colonnade feel
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(wallThick, hallH, spanZ), wallMat);
    rightWall.position.set(cx + halfX, midY, cz);
    rightWall.receiveShadow = true;
    hallGroup.add(rightWall);

    // Architectural dark bronze baseboards along the 3 solid walls
    const baseH = 2.2;
    const baseBack = new THREE.Mesh(new THREE.BoxGeometry(spanX, baseH, 0.6), trimMat);
    baseBack.position.set(cx, floorY + baseH * 0.5, cz + halfZ - wallThick * 0.5 - 0.2);
    hallGroup.add(baseBack);

    const baseLeft = new THREE.Mesh(new THREE.BoxGeometry(0.6, baseH, spanZ), trimMat);
    baseLeft.position.set(cx - halfX + wallThick * 0.5 + 0.2, floorY + baseH * 0.5, cz);
    hallGroup.add(baseLeft);

    const baseRight = new THREE.Mesh(new THREE.BoxGeometry(0.6, baseH, spanZ), trimMat);
    baseRight.position.set(cx + halfX - wallThick * 0.5 - 0.2, floorY + baseH * 0.5, cz);
    hallGroup.add(baseRight);

    // Clean vertical architectural pilasters along the back plaster wall for spatial rhythm & scale
    const pilasterCount = Math.max(4, Math.min(10, Math.round(spanX / 44)));
    for (let i = 1; i < pilasterCount; i++) {
      const px = (cx - halfX) + (spanX * i) / pilasterCount;
      const pil = new THREE.Mesh(new THREE.BoxGeometry(2.6, hallH, 3.2), wallMat);
      pil.position.set(px, midY, cz + halfZ - 1.8);
      hallGroup.add(pil);
    }

    // 3) Panoramic Floor-to-Ceiling Sunlit Window Wall on the sunward side (-Z)!
    const winZ = cz - halfZ;
    // Low architectural sill & top header beam framing the panoramic glass
    const sillH = 3.2;
    const headerH = 8.5;
    const sill = new THREE.Mesh(new THREE.BoxGeometry(spanX, sillH, 2.2), wallMat);
    sill.position.set(cx, floorY + sillH * 0.5, winZ);
    hallGroup.add(sill);

    const header = new THREE.Mesh(new THREE.BoxGeometry(spanX, headerH, 2.8), wallMat);
    header.position.set(cx, floorY + hallH - headerH * 0.5, winZ);
    hallGroup.add(header);

    // Slim dark-bronze vertical window mullions + 2 crisp horizontal transoms
    const mullionBays = Math.max(5, Math.min(12, Math.round(spanX / 36)));
    const glassH = hallH - sillH - headerH;
    const glassMidY = floorY + sillH + glassH * 0.5;

    for (let i = 0; i <= mullionBays; i++) {
      const mx = (cx - halfX) + (spanX * i) / mullionBays;
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(1.15, glassH + 0.4, 1.5), trimMat);
      mullion.position.set(mx, glassMidY, winZ);
      hallGroup.add(mullion);
    }
    for (const frac of [0.34, 0.68]) {
      const transom = new THREE.Mesh(new THREE.BoxGeometry(spanX, 0.85, 1.25), trimMat);
      transom.position.set(cx, floorY + sillH + glassH * frac, winZ);
      hallGroup.add(transom);
    }

    // Ultra-clear glass pane catching subtle architectural sheen
    const glassPane = new THREE.Mesh(new THREE.PlaneGeometry(spanX - 2, glassH), glassMat);
    glassPane.position.set(cx, glassMidY, winZ);
    hallGroup.add(glassPane);

    // 4) Soft diagonal sunlight pools projected onto the oak floor from the panoramic windows!
    const poolCount = Math.min(5, Math.max(3, Math.floor(mullionBays * 0.55)));
    const poolW = (spanX / poolCount) * 0.62;
    const poolLen = Math.min(spanZ * 0.55, 115);
    for (let i = 0; i < poolCount; i++) {
      const px = (cx - halfX * 0.72) + (spanX * 0.72 * (i + 0.5)) / poolCount;
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(poolW, poolLen), sunbeamMat);
      pool.rotation.x = -Math.PI / 2;
      pool.rotation.z = -0.32; // Matches diagonal sun angle!
      pool.position.set(px - 10, floorY + 0.04, winZ + poolLen * 0.58);
      hallGroup.add(pool);
    }

    // 5) Architectural Ceiling Beams framing a huge natural skylight opening (never feels claustrophobic!)
    const ceilY = floorY + hallH;
    const beamCount = Math.max(3, Math.min(7, Math.round(spanX / 62)));
    for (let i = 0; i <= beamCount; i++) {
      const bx = (cx - halfX) + (spanX * i) / beamCount;
      const beam = new THREE.Mesh(new THREE.BoxGeometry(2.4, 4.2, spanZ), wallMat);
      beam.position.set(bx, ceilY - 2.1, cz);
      hallGroup.add(beam);
    }
    // Perimeter ceiling soffit frames
    const soffitW = 24;
    const soffitBack = new THREE.Mesh(new THREE.BoxGeometry(spanX, 2.2, soffitW), wallMat);
    soffitBack.position.set(cx, ceilY - 1.1, cz + halfZ - soffitW * 0.5);
    hallGroup.add(soffitBack);
    const soffitFront = new THREE.Mesh(new THREE.BoxGeometry(spanX, 2.2, soffitW), wallMat);
    soffitFront.position.set(cx, ceilY - 1.1, winZ + soffitW * 0.5);
    hallGroup.add(soffitFront);
    hallGroup.updateMatrixWorld(true);
    for (const panel of hallGroup.children) {
      panel.matrixAutoUpdate = panel.matrixWorldAutoUpdate = false;
    }

    const halfRadius = Math.max(maxX - minX, maxZ - minZ) * 0.55 + 16;
    return { cx, cy: 0.5 * (minY + maxY), cz, halfRadius };
  }

  function setNightMode(isNight) {
    isNightState = !!isNight;
    skyUniforms.uNight.value = isNightState ? 1.0 : 0.0;
    sunbeamMat.visible = !isNightState;
    sky.select(outdoor,isNightState);
    city.select(outdoor,isNightState);
    if(!outdoor){
      scene.environment=(isNightState?nightEnvRT:dayEnvRT)?.texture??null;
      scene.environmentIntensity=isNightState ? .56 : .74;
    }
    if (isNightState) {
      scene.background = new THREE.Color(0x0b101b);
      scene.fog = new THREE.Fog(0x0c1220, 190, 780);
    } else {
      scene.background = new THREE.Color(0xede9e0);
      scene.fog = new THREE.Fog(0xede9e0, 210, 860);
    }
  }

  return {
    sunDir,city,sky,restore,
    fitToTrack,
    setNightMode,
  };
}
