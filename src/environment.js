import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

/**
 * Rich Sunlit Modern Architectural Collector's Pavilion (src/environment.js)
 *
 * Authentic CC0 Poly Haven assets stored locally in assets/env/:
 *  - lebombo_1k.hdr: 32-bit HDR sunlit modern interior IBL (real window speculars + oak bounce)
 *  - wood_floor_{diff,rough,nor}.jpg (laminate_floor_02): Crisp satin oak plank floor PBR
 *  - concrete_wall_{diff,rough,nor}.jpg (concrete_wall_003): Architectural board-formed concrete PBR
 *  - walnut_slat_{diff,rough,nor}.jpg (oak_veneer_01): Warm architectural walnut/oak acoustic timber PBR
 *
 * Architectural features (heavily instanced so mobile stays rock-solid 60fps):
 *  - Satin oak floor + bronze-inlaid exhibition zone border + diagonal sunlit window pools
 *  - Two-tier cantilevered concrete mezzanine observation gallery with glass balustrades & warm LED cove lighting
 *  - Architectural concrete columns & recessed walnut vertical timber acoustic slat walls (InstancedMesh)
 *  - Exposed dark-bronze steel roof trusses + overhead walnut skylight louvres (InstancedMesh)
 *  - Panoramic floor-to-ceiling glass wall opening onto an outdoor terrace, layered distant mountain ridges & sunlit clouds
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
  varying vec3 vWorldDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise2(p);
      p = p * 2.04 + vec2(17.1, 9.2);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, -0.18, 1.0);

    // Sunlit alpine/coastal daylight gradient
    vec3 colHorizon = vec3(0.96, 0.93, 0.87);
    vec3 colMid     = vec3(0.62, 0.80, 0.95);
    vec3 colZenith  = vec3(0.28, 0.56, 0.86);

    vec3 sky = mix(colHorizon, colMid, smoothstep(-0.02, 0.22, h));
    sky = mix(sky, colZenith, smoothstep(0.20, 0.80, h));

    // Soft sunlit clouds projected onto upper sky hemisphere
    if (h > 0.03) {
      vec2 cloudUV = dir.xz / (h + 0.16) * 0.72 + vec2(1.4, -0.8);
      float c = fbm(cloudUV);
      float cloudMask = smoothstep(0.48, 0.78, c) * smoothstep(0.03, 0.18, h) * (1.0 - smoothstep(0.55, 0.95, h));
      vec3 cloudCol = mix(vec3(0.92, 0.94, 0.97), vec3(1.0, 0.97, 0.91), max(0.0, dot(dir, normalize(uSunDir))));
      sky = mix(sky, cloudCol, cloudMask * 0.68);
    }

    // Warm atmospheric scattering around the sun
    float sunDot = max(0.0, dot(dir, normalize(uSunDir)));
    float haloWide = pow(sunDot, 5.0) * 0.30;
    float haloTight = pow(sunDot, 44.0) * 0.52;
    float sunCore = smoothstep(0.9965, 0.9992, sunDot) * 1.35;
    sky += vec3(1.0, 0.93, 0.78) * (haloWide + haloTight) + vec3(1.0, 0.98, 0.92) * sunCore;

    // Layered distant hillside / mountain silhouettes along the horizon (seen through panoramic glass!)
    float az = atan(dir.z, dir.x);
    float ridgeFar = 0.045 + 0.042 * sin(az * 3.0 + 0.7) + 0.022 * sin(az * 7.0 - 1.2) + 0.012 * cos(az * 13.0);
    float ridgeMid = 0.018 + 0.030 * sin(az * 4.0 + 2.4) + 0.018 * cos(az * 9.0 + 0.4) + 0.008 * sin(az * 19.0);

    vec3 farMtnCol = vec3(0.62, 0.70, 0.79);
    vec3 midMtnCol = vec3(0.44, 0.54, 0.56);
    if (h < ridgeFar) {
      float edgeF = smoothstep(ridgeFar, ridgeFar - 0.004, h);
      sky = mix(sky, farMtnCol, edgeF * 0.85);
    }
    if (h < ridgeMid) {
      float edgeM = smoothstep(ridgeMid, ridgeMid - 0.003, h);
      sky = mix(sky, midMtnCol, edgeM * 0.92);
    }

    vec3 belowCol = vec3(0.66, 0.63, 0.58);
    sky = mix(belowCol, sky, smoothstep(-0.10, 0.0, h));

    gl_FragColor = vec4(sky, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createSunlitGalleryEnvironment(scene, renderer, isMobileDevice = false) {
  const envGroup = new THREE.Group();
  envGroup.name = 'SunlitGalleryEnvironment';
  scene.add(envGroup);

  // Sun shining diagonally through the panoramic -Z / +X window wall
  const sunDir = new THREE.Vector3(0.42, 0.56, -0.71).normalize();

  // 1. Instant warm architectural fallback PMREM on frame 0
  let activeEnvRT = null;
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

    activeEnvRT = pmrem.fromScene(envScene, 0.04);
    scene.environment = activeEnvRT.texture;
    if ('environmentIntensity' in scene) scene.environmentIntensity = 0.74;
    pmrem.dispose();
  }
  buildFallbackEnv();

  // 2. Load authentic Poly Haven CC0 32-bit HDRI (lebombo_1k.hdr)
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
      if ('environmentIntensity' in scene) scene.environmentIntensity = 0.76;
      hdrTex.dispose();
      pmrem.dispose();
    },
    undefined,
    (err) => {
      console.warn('[env] HDRI load failed, keeping fallback PMREM:', err);
    }
  );

  // 3. Outdoor Atmospheric Sky Dome with Clouds & Layered Mountain Horizon
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(1400, 36, 24),
    new THREE.ShaderMaterial({
      uniforms: { uSunDir: { value: sunDir.clone() } },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
    })
  );
  skyDome.renderOrder = -10;
  envGroup.add(skyDome);

  // 4. Load CC0 Poly Haven PBR Textures (Oak Floor, Board-Formed Concrete, Warm Walnut Wood)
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

  const concDiff = loadTiledTex('./assets/env/concrete_wall_diff.jpg', true);
  const concRough = loadTiledTex('./assets/env/concrete_wall_rough.jpg', false);
  const concNor = loadTiledTex('./assets/env/concrete_wall_nor.jpg', false);

  const walnutDiff = loadTiledTex('./assets/env/walnut_slat_diff.jpg', true);
  const walnutRough = loadTiledTex('./assets/env/walnut_slat_rough.jpg', false);
  const walnutNor = loadTiledTex('./assets/env/walnut_slat_nor.jpg', false);

  // Crisp satin oak plank floor
  const floorMat = new THREE.MeshStandardMaterial({
    map: woodDiff,
    roughnessMap: woodRough,
    normalMap: woodNor,
    normalScale: new THREE.Vector2(0.85, 0.85),
    color: new THREE.Color(0xf4e8d6),
    roughness: 0.72,
    metalness: 0.05,
    envMapIntensity: 1.05,
  });

  // Rich board-formed architectural concrete (real tactile depth instead of flat beige!)
  const concreteMat = new THREE.MeshStandardMaterial({
    map: concDiff,
    roughnessMap: concRough,
    normalMap: concNor,
    normalScale: new THREE.Vector2(0.95, 0.95),
    color: new THREE.Color(0xe6e1d8),
    roughness: 0.88,
    metalness: 0.03,
    envMapIntensity: 0.72,
  });

  // Darker architectural slate concrete for outdoor terrace & floor border accents
  const terraceMat = new THREE.MeshStandardMaterial({
    map: concDiff,
    roughnessMap: concRough,
    normalMap: concNor,
    normalScale: new THREE.Vector2(0.8, 0.8),
    color: new THREE.Color(0xb8b2a8),
    roughness: 0.84,
    metalness: 0.04,
    envMapIntensity: 0.8,
  });

  // Warm walnut timber acoustic slats & skylight louvres
  const walnutMat = new THREE.MeshStandardMaterial({
    map: walnutDiff,
    roughnessMap: walnutRough,
    normalMap: walnutNor,
    normalScale: new THREE.Vector2(0.75, 0.75),
    color: new THREE.Color(0x9c6e47),
    roughness: 0.62,
    metalness: 0.06,
    envMapIntensity: 1.0,
  });

  // Dark architectural bronze / blackened steel (mullions, roof trusses, handrails, floor inlays)
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x262422),
    roughness: 0.34,
    metalness: 0.76,
    envMapIntensity: 1.25,
  });

  // Warm recessed architectural LED cove lighting
  const coveLedMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0xfff1d2),
    toneMapped: false,
  });

  // Minimalist framed gallery artwork accent panels (warm graphic prints)
  function createGalleryArtMat(accentHex, accentHex2) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 160;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#f3efe7';
    ctx.fillRect(0, 0, 256, 160);
    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.moveTo(22, 134);
    ctx.lineTo(148, 26);
    ctx.lineTo(232, 26);
    ctx.lineTo(106, 134);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = accentHex2;
    ctx.fillRect(156, 98, 76, 36);
    ctx.fillStyle = '#1f2329';
    ctx.fillRect(24, 26, 68, 8);
    ctx.fillRect(24, 42, 42, 5);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.45, metalness: 0.04 });
  }
  const artMats = [
    createGalleryArtMat('#d93829', '#252932'),
    createGalleryArtMat('#1f7a8c', '#d8a648'),
    createGalleryArtMat('#2f6f4e', '#c95d36'),
  ];

  // Ultra-clear architectural gallery glass
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xe6f3ff),
    roughness: 0.05,
    metalness: 0.0,
    transparent: true,
    opacity: 0.14,
    envMapIntensity: 1.5,
    depthWrite: false,
  });

  // Soft sunlit window light pools projected diagonally onto the oak floor
  function createSunbeamPoolTex() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0.0, 'rgba(255, 245, 220, 0.0)');
    g.addColorStop(0.16, 'rgba(255, 245, 220, 0.22)');
    g.addColorStop(0.76, 'rgba(255, 240, 206, 0.14)');
    g.addColorStop(1.0, 'rgba(255, 236, 198, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(16, 8, 224, 240);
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
   * Auto-fits the rich sunlit modern architectural pavilion around any track's real bounds
   * and returns the exact world-space track bounding box for 100% STATIC sun shadows!
   */
  function fitToTrack(spline, floorY) {
    clearHall();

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

    const margin = 58;
    const spanX = Math.max(195, trackSpanX + margin * 2);
    const spanZ = Math.max(175, trackSpanZ + margin * 2);
    const hallH = Math.max(96, (maxY - floorY) + 64);

    skyDome.position.set(cx, floorY, cz);

    // 1) Crisp Satin Oak Wood Floor (tighter 10.5m repeat so wood grain & plank seams look sharp!)
    const tileMeters = 10.5;
    const repX = Math.max(12, Math.round(spanX / tileMeters));
    const repZ = Math.max(12, Math.round(spanZ / tileMeters));
    for (const t of [woodDiff, woodRough, woodNor]) {
      t.repeat.set(repX, repZ);
      t.needsUpdate = true;
    }

    const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(spanX + 16, spanZ + 16), floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.set(cx, floorY, cz);
    floorMesh.receiveShadow = true;
    hallGroup.add(floorMesh);

    // Architectural bronze-inlaid exhibition floor border framing the track footprint
    const padX = trackSpanX + 26;
    const padZ = trackSpanZ + 26;
    const borderThick = 0.75;
    const bNorth = new THREE.Mesh(new THREE.BoxGeometry(padX, 0.08, borderThick), bronzeMat);
    bNorth.position.set(cx, floorY + 0.04, cz - padZ * 0.5);
    const bSouth = new THREE.Mesh(new THREE.BoxGeometry(padX, 0.08, borderThick), bronzeMat);
    bSouth.position.set(cx, floorY + 0.04, cz + padZ * 0.5);
    const bWest = new THREE.Mesh(new THREE.BoxGeometry(borderThick, 0.08, padZ), bronzeMat);
    bWest.position.set(cx - padX * 0.5, floorY + 0.04, cz);
    const bEast = new THREE.Mesh(new THREE.BoxGeometry(borderThick, 0.08, padZ), bronzeMat);
    bEast.position.set(cx + padX * 0.5, floorY + 0.04, cz);
    hallGroup.add(bNorth, bSouth, bWest, bEast);

    // Concrete wall texture repeat
    for (const t of [concDiff, concRough, concNor]) {
      t.repeat.set(Math.max(8, Math.round(spanX / 22)), Math.max(4, Math.round(hallH / 22)));
      t.needsUpdate = true;
    }

    const halfX = spanX * 0.5;
    const halfZ = spanZ * 0.5;
    const midY = floorY + hallH * 0.5;
    const wallThick = 2.6;

    // 2) Architectural Board-Formed Concrete Perimeter Walls (+Z, -X, +X)
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(spanX + wallThick, hallH, wallThick), concreteMat);
    backWall.position.set(cx, midY, cz + halfZ);
    backWall.receiveShadow = true;
    hallGroup.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(wallThick, hallH, spanZ), concreteMat);
    leftWall.position.set(cx - halfX, midY, cz);
    leftWall.receiveShadow = true;
    hallGroup.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(wallThick, hallH, spanZ), concreteMat);
    rightWall.position.set(cx + halfX, midY, cz);
    rightWall.receiveShadow = true;
    hallGroup.add(rightWall);

    // Dark bronze architectural baseboards
    const baseH = 2.4;
    const baseBack = new THREE.Mesh(new THREE.BoxGeometry(spanX, baseH, 0.7), bronzeMat);
    baseBack.position.set(cx, floorY + baseH * 0.5, cz + halfZ - wallThick * 0.5 - 0.25);
    const baseLeft = new THREE.Mesh(new THREE.BoxGeometry(0.7, baseH, spanZ), bronzeMat);
    baseLeft.position.set(cx - halfX + wallThick * 0.5 + 0.25, floorY + baseH * 0.5, cz);
    const baseRight = new THREE.Mesh(new THREE.BoxGeometry(0.7, baseH, spanZ), bronzeMat);
    baseRight.position.set(cx + halfX - wallThick * 0.5 - 0.25, floorY + baseH * 0.5, cz);
    hallGroup.add(baseBack, baseLeft, baseRight);

    // 3) Two-Tier Cantilevered Concrete Mezzanine Observation Gallery along Back Wall (+Z)!
    const mezzY = floorY + hallH * 0.44;
    const mezzDepth = 18.0;
    const mezzZ = cz + halfZ - mezzDepth * 0.5 - 1.0;

    const mezzSlab = new THREE.Mesh(new THREE.BoxGeometry(spanX - 4, 2.6, mezzDepth), concreteMat);
    mezzSlab.position.set(cx, mezzY, mezzZ);
    mezzSlab.receiveShadow = true;
    hallGroup.add(mezzSlab);

    // Dark bronze edge fascia & warm recessed LED cove light strip under mezzanine!
    const mezzFascia = new THREE.Mesh(new THREE.BoxGeometry(spanX - 4, 0.9, 0.6), bronzeMat);
    mezzFascia.position.set(cx, mezzY + 0.9, mezzZ - mezzDepth * 0.5 - 0.1);
    const mezzLed = new THREE.Mesh(new THREE.BoxGeometry(spanX - 10, 0.42, 0.35), coveLedMat);
    mezzLed.position.set(cx, mezzY - 1.35, mezzZ - mezzDepth * 0.5 + 1.2);
    hallGroup.add(mezzFascia, mezzLed);

    // Continuous frameless glass balustrade + bronze handrail on mezzanine balcony
    const railH = 4.2;
    const mezzGlass = new THREE.Mesh(new THREE.PlaneGeometry(spanX - 6, railH), glassMat);
    mezzGlass.position.set(cx, mezzY + 1.3 + railH * 0.5, mezzZ - mezzDepth * 0.5 + 0.4);
    const mezzHandrail = new THREE.Mesh(new THREE.BoxGeometry(spanX - 6, 0.38, 0.55), bronzeMat);
    mezzHandrail.position.set(cx, mezzY + 1.3 + railH, mezzZ - mezzDepth * 0.5 + 0.4);
    hallGroup.add(mezzGlass, mezzHandrail);

    // Massive structural architectural columns supporting the mezzanine & roof (with bronze base collars)
    const bayCount = Math.max(4, Math.min(8, Math.round(spanX / 48)));
    const colH = mezzY - floorY;
    for (let i = 1; i < bayCount; i++) {
      const colX = (cx - halfX) + (spanX * i) / bayCount;
      const col = new THREE.Mesh(new THREE.BoxGeometry(3.4, hallH, 3.8), concreteMat);
      col.position.set(colX, midY, cz + halfZ - 2.6);
      hallGroup.add(col);

      // Front mezzanine support column
      const frontCol = new THREE.Mesh(new THREE.BoxGeometry(2.6, colH, 2.6), concreteMat);
      frontCol.position.set(colX, floorY + colH * 0.5, mezzZ - mezzDepth * 0.5 + 1.8);
      hallGroup.add(frontCol);

      const collar = new THREE.Mesh(new THREE.BoxGeometry(3.1, 1.4, 3.1), bronzeMat);
      collar.position.set(colX, floorY + 0.7, mezzZ - mezzDepth * 0.5 + 1.8);
      hallGroup.add(collar);
    }

    // 4) Instanced Warm Walnut Vertical Timber Acoustic Slats on Back Wall Lower Level (1 Draw Call!)
    const slatH = colH - 4.0;
    const slatGeo = new THREE.BoxGeometry(1.15, slatH, 0.9);
    const slatSpacing = 3.2;
    const slatMatrices = [];
    const dummy = new THREE.Object3D();
    for (let i = 0; i < bayCount; i++) {
      const x0 = (cx - halfX) + (spanX * i) / bayCount + 4.5;
      const x1 = (cx - halfX) + (spanX * (i + 1)) / bayCount - 4.5;
      for (let sx = x0; sx <= x1; sx += slatSpacing) {
        dummy.position.set(sx, floorY + 2.4 + slatH * 0.5, cz + halfZ - 1.8);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        slatMatrices.push(dummy.matrix.clone());
      }
    }
    if (slatMatrices.length > 0) {
      const slatInst = new THREE.InstancedMesh(slatGeo, walnutMat, slatMatrices.length);
      for (let i = 0; i < slatMatrices.length; i++) slatInst.setMatrixAt(i, slatMatrices[i]);
      slatInst.instanceMatrix.needsUpdate = true;
      hallGroup.add(slatInst);
    }

    // Minimalist framed gallery artwork panels along the upper mezzanine gallery wall
    for (let i = 0; i < bayCount; i++) {
      const artX = (cx - halfX) + (spanX * (i + 0.5)) / bayCount;
      const artY = mezzY + (hallH * 0.25);
      const artW = Math.min(24, (spanX / bayCount) * 0.54);
      const artH = artW * 0.62;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(artW + 1.2, artH + 1.2, 0.8), bronzeMat);
      frame.position.set(artX, artY, cz + halfZ - 1.6);
      const canvasMesh = new THREE.Mesh(new THREE.PlaneGeometry(artW, artH), artMats[i % artMats.length]);
      canvasMesh.position.set(artX, artY, cz + halfZ - 2.05);
      canvasMesh.rotation.y = Math.PI;
      hallGroup.add(frame, canvasMesh);
    }

    // Side wall architectural acoustic walnut panels & vertical bronze reveal strips
    for (const side of [-1, 1]) {
      const wx = cx + side * (halfX - 1.7);
      const sideBays = Math.max(3, Math.min(6, Math.round(spanZ / 48)));
      for (let i = 1; i < sideBays; i++) {
        const pz = (cz - halfZ) + (spanZ * i) / sideBays;
        const pil = new THREE.Mesh(new THREE.BoxGeometry(3.2, hallH, 2.8), concreteMat);
        pil.position.set(wx, midY, pz);
        hallGroup.add(pil);
      }
      // Horizontal warm walnut wainscot band along side walls
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.9, hallH * 0.34, spanZ - 12), walnutMat);
      band.position.set(cx + side * (halfX - 1.65), floorY + hallH * 0.20, cz);
      hallGroup.add(band);
      // Warm cove LED strip above wainscot band
      const sideLed = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.38, spanZ - 16), coveLedMat);
      sideLed.position.set(cx + side * (halfX - 2.15), floorY + hallH * 0.375, cz);
      hallGroup.add(sideLed);
    }

    // 5) Panoramic Floor-to-Ceiling Sunlit Window Wall (-Z) + Outdoor Stone Terrace!
    const winZ = cz - halfZ;
    const sillH = 3.0;
    const headerH = 9.0;
    const sill = new THREE.Mesh(new THREE.BoxGeometry(spanX, sillH, 2.6), concreteMat);
    sill.position.set(cx, floorY + sillH * 0.5, winZ);
    const header = new THREE.Mesh(new THREE.BoxGeometry(spanX, headerH, 3.2), concreteMat);
    header.position.set(cx, floorY + hallH - headerH * 0.5, winZ);
    hallGroup.add(sill, header);

    const mullionBays = Math.max(6, Math.min(12, Math.round(spanX / 34)));
    const glassH = hallH - sillH - headerH;
    const glassMidY = floorY + sillH + glassH * 0.5;

    for (let i = 0; i <= mullionBays; i++) {
      const mx = (cx - halfX) + (spanX * i) / mullionBays;
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(1.25, glassH + 0.5, 1.8), bronzeMat);
      mullion.position.set(mx, glassMidY, winZ);
      hallGroup.add(mullion);
    }
    for (const frac of [0.32, 0.66]) {
      const transom = new THREE.Mesh(new THREE.BoxGeometry(spanX, 0.9, 1.4), bronzeMat);
      transom.position.set(cx, floorY + sillH + glassH * frac, winZ);
      hallGroup.add(transom);
    }

    const glassPane = new THREE.Mesh(new THREE.PlaneGeometry(spanX - 2, glassH), glassMat);
    glassPane.position.set(cx, glassMidY, winZ);
    hallGroup.add(glassPane);

    // Outdoor architectural stone terrace deck & frameless balcony railing beyond the glass!
    const terraceDepth = 42;
    const terrace = new THREE.Mesh(new THREE.BoxGeometry(spanX + 40, 2.0, terraceDepth), terraceMat);
    terrace.position.set(cx, floorY - 1.0, winZ - terraceDepth * 0.5 - 1.2);
    hallGroup.add(terrace);

    const terraceRail = new THREE.Mesh(new THREE.BoxGeometry(spanX + 36, 0.5, 0.6), bronzeMat);
    terraceRail.position.set(cx, floorY + 4.4, winZ - terraceDepth + 0.5);
    hallGroup.add(terraceRail);

    // Soft diagonal sunlight pools across the oak floor
    const poolCount = Math.min(5, Math.max(3, Math.floor(mullionBays * 0.55)));
    const poolW = (spanX / poolCount) * 0.58;
    const poolLen = Math.min(spanZ * 0.56, 118);
    for (let i = 0; i < poolCount; i++) {
      const px = (cx - halfX * 0.72) + (spanX * 0.72 * (i + 0.5)) / poolCount;
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(poolW, poolLen), sunbeamMat);
      pool.rotation.x = -Math.PI / 2;
      pool.rotation.z = -0.32;
      pool.position.set(px - 10, floorY + 0.05, winZ + poolLen * 0.58);
      hallGroup.add(pool);
    }

    // 6) Exposed Dark-Bronze Architectural Roof Trusses + Instanced Walnut Skylight Louvres!
    const ceilY = floorY + hallH;
    const trussCount = Math.max(4, Math.min(8, Math.round(spanX / 52)));
    for (let i = 0; i <= trussCount; i++) {
      const bx = (cx - halfX) + (spanX * i) / trussCount;
      const truss = new THREE.Mesh(new THREE.BoxGeometry(2.0, 4.6, spanZ), bronzeMat);
      truss.position.set(bx, ceilY - 2.3, cz);
      hallGroup.add(truss);
    }

    // Perimeter walnut ceiling soffits
    const soffitW = 24;
    const soffitBack = new THREE.Mesh(new THREE.BoxGeometry(spanX, 2.2, soffitW), walnutMat);
    soffitBack.position.set(cx, ceilY - 1.1, cz + halfZ - soffitW * 0.5);
    const soffitFront = new THREE.Mesh(new THREE.BoxGeometry(spanX, 2.2, soffitW), walnutMat);
    soffitFront.position.set(cx, ceilY - 1.1, winZ + soffitW * 0.5);
    hallGroup.add(soffitBack, soffitFront);

    // Instanced angled walnut skylight sun-louvres spanning the open central skylight (1 Draw Call!)
    const louvreSpanZ = spanZ - soffitW * 2 - 4;
    const louvreCount = Math.max(8, Math.min(18, Math.round(louvreSpanZ / 11)));
    const louvreGeo = new THREE.BoxGeometry(spanX - 8, 2.4, 0.75);
    const louvreInst = new THREE.InstancedMesh(louvreGeo, walnutMat, louvreCount);
    for (let i = 0; i < louvreCount; i++) {
      const lz = (winZ + soffitW + 4) + (louvreSpanZ * (i + 0.5)) / louvreCount;
      dummy.position.set(cx, ceilY - 1.4, lz);
      dummy.rotation.set(0.32, 0, 0); // Angled architectural daylight baffles!
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      louvreInst.setMatrixAt(i, dummy.matrix);
    }
    louvreInst.instanceMatrix.needsUpdate = true;
    hallGroup.add(louvreInst);

    // Return exact world-space track bounds so dirLight shadow frustum locks 100% STATICALLY to the full track!
    const halfRadius = Math.max(trackSpanX, trackSpanZ) * 0.55 + 16;
    return { cx, cy, cz, halfRadius };
  }

  return {
    sunDir,
    fitToTrack,
  };
}
