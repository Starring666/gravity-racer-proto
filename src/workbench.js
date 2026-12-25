import * as THREE from 'three';
import { createFerrariF40Visual, createSupercarVisual, normalizeCarMesh } from './car.js?v=198';
import { WHEELS } from './parts.js?v=180';
import {
  BAY_GRID,
  WORKBENCH_PARTS,
  WORKBENCH_PART_ORDER,
  WORKBENCH_PRESETS,
  REGULATION_MAX_GRAMS,
  isBayCellValid,
  getPartSpan,
  cellToLocalCenter,
  partToLocalBox,
  canPlacePart,
  getMirroredPart,
  computeBuildPhysics,
  cloneWorkbenchBuild,
  nextPartId,
  encodeBlueprint,
  decodeBlueprint,
} from './workbenchData.js?v=198';

/**
 * Tactile Web Audio synthesizer for physical workshop interactions
 */
function createBenchAudio() {
  let ctx = null;
  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    }
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function play(kind, sub = '') {
    const ac = ensure();
    if (!ac) return;
    try {
      const t = ac.currentTime;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.connect(gain);
      gain.connect(ac.destination);

      if (kind === 'place') {
        const freqMap = { tungsten: 145, lead: 180, brass: 420, dry_ice: 680, damper: 320 };
        const f0 = freqMap[sub] || 260;
        osc.type = sub === 'dry_ice' ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(f0 * 1.45, t);
        osc.frequency.exponentialRampToValueAtTime(f0 * 0.65, t + 0.085);
        gain.gain.setValueAtTime(0.09, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
        osc.start(t);
        osc.stop(t + 0.10);
      } else if (kind === 'remove') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(340, t);
        osc.frequency.exponentialRampToValueAtTime(160, t + 0.06);
        gain.gain.setValueAtTime(0.055, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
        osc.start(t);
        osc.stop(t + 0.07);
      } else if (kind === 'error') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(135, t);
        osc.frequency.linearRampToValueAtTime(95, t + 0.11);
        gain.gain.setValueAtTime(0.045, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
        osc.start(t);
        osc.stop(t + 0.13);
      } else if (kind === 'thud') {
        const strength = Math.min(1, Math.max(0.15, Number(sub) || 0.6));
        osc.type = 'sine';
        osc.frequency.setValueAtTime(115, t);
        osc.frequency.exponentialRampToValueAtTime(38, t + 0.12);
        gain.gain.setValueAtTime(0.14 * strength, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
        osc.start(t);
        osc.stop(t + 0.14);
      } else if (kind === 'clack') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(980, t);
        osc.frequency.exponentialRampToValueAtTime(420, t + 0.03);
        gain.gain.setValueAtTime(0.045, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
        osc.start(t);
        osc.stop(t + 0.04);
      } else {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(520, t);
        osc.frequency.exponentialRampToValueAtTime(360, t + 0.03);
        gain.gain.setValueAtTime(0.04, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
        osc.start(t);
        osc.stop(t + 0.04);
      }
    } catch {}
  }

  return { play };
}

/**
 * Procedural Architectural Cutting-Mat Texture (1:64 Precision Engineering Mat)
 */
function createCuttingMatTexture(isDark = false) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d');

  // Matte architectural cutting surface
  ctx.fillStyle = isDark ? '#181c22' : '#e6e8ec';
  ctx.fillRect(0, 0, 1024, 1024);

  // Subtle paper/mat grain
  ctx.fillStyle = isDark ? 'rgba(255,255,255,0.015)' : 'rgba(20,25,35,0.016)';
  for (let i = 0; i < 4200; i++) {
    const x = (i * 7919) % 1024;
    const y = (i * 4637) % 1024;
    ctx.fillRect(x, y, 2, 2);
  }

  // Fine millimeter & centimeter grid
  const pad = 72;
  const stepMinor = 16;
  const stepMajor = 80;

  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.045)' : 'rgba(18,22,30,0.055)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = pad; x <= 1024 - pad; x += stepMinor) {
    ctx.moveTo(x, pad);
    ctx.lineTo(x, 1024 - pad);
  }
  for (let y = pad; y <= 1024 - pad; y += stepMinor) {
    ctx.moveTo(pad, y);
    ctx.lineTo(1024 - pad, y);
  }
  ctx.stroke();

  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.11)' : 'rgba(18,22,30,0.13)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let x = pad; x <= 1024 - pad; x += stepMajor) {
    ctx.moveTo(x, pad);
    ctx.lineTo(x, 1024 - pad);
  }
  for (let y = pad; y <= 1024 - pad; y += stepMajor) {
    ctx.moveTo(pad, y);
    ctx.lineTo(1024 - pad, y);
  }
  ctx.stroke();

  // Outer precision border & centerline crosshair
  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.22)' : 'rgba(18,22,30,0.28)';
  ctx.lineWidth = 2;
  ctx.strokeRect(pad, pad, 1024 - pad * 2, 1024 - pad * 2);

  // Centerline & wheelbase alignment guides
  ctx.strokeStyle = isDark ? 'rgba(220, 10, 10, 0.32)' : 'rgba(205, 22, 22, 0.24)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(pad, 512);
  ctx.lineTo(1024 - pad, 512);
  ctx.moveTo(512, pad);
  ctx.lineTo(512, 1024 - pad);
  ctx.stroke();
  ctx.setLineDash([]);

  // Wheelbase ruler ticks along bottom edge
  ctx.fillStyle = isDark ? 'rgba(255,255,255,0.34)' : 'rgba(20,24,32,0.44)';
  ctx.font = '600 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  for (let i = -5; i <= 5; i++) {
    const x = 512 + i * stepMajor;
    ctx.fillText(`${i * 10}mm`, x, 1024 - pad + 26);
  }
  ctx.textAlign = 'left';
  ctx.fillText('1:64 PRECISION ENGINEERING MAT  ·  GRAVITY LAB', pad, pad - 18);
  ctx.textAlign = 'right';
  ctx.fillText('FRONT →', 1024 - pad, pad - 18);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Clean Architectural Studio Softbox Environment Reflection Map
 */
function createStudioEnvTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#eef2f7');
  grad.addColorStop(0.48, '#d4dbe4');
  grad.addColorStop(0.52, '#69727f');
  grad.addColorStop(1, '#2f343d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Overhead architectural lightboxes
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(36, 22, 180, 34);
  ctx.fillRect(280, 22, 185, 34);
  ctx.fillStyle = 'rgba(255,250,240,0.92)';
  ctx.fillRect(90, 74, 320, 14);

  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a single machined 3D mesh for a placed internal chassis component
 */
function createPartMesh(part, isGhost = false, ghostValid = true) {
  const spec = WORKBENCH_PARTS[part.type];
  const box = partToLocalBox(part);
  const group = new THREE.Group();
  group.position.set(box.x, box.y, box.z);

  if (isGhost) {
    const geo = new THREE.BoxGeometry(box.wx, box.wy, box.wz);
    const mat = new THREE.MeshPhysicalMaterial({
      color: ghostValid ? 0x10b981 : 0xef4444,
      transparent: true,
      opacity: ghostValid ? 0.44 : 0.48,
      roughness: 0.25,
      metalness: 0.1,
      depthWrite: false,
    });
    const m = new THREE.Mesh(geo, mat);
    group.add(m);
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({ color: ghostValid ? 0x059669 : 0xdc2626, transparent: true, opacity: 0.9 })
    );
    group.add(edges);
    return group;
  }

  if (part.type === 'damper') {
    // Authentic Mini 4WD Mass Damper: stainless steel guide pin + bottom/top rubber stoppers + sliding machined brass cylinder!
    const pinMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, metalness: 0.92, roughness: 0.18 });
    const brassMat = new THREE.MeshPhysicalMaterial({
      color: 0xd9a841,
      metalness: 0.88,
      roughness: 0.20,
      clearcoat: 0.4,
    });
    const stopMat = new THREE.MeshStandardMaterial({ color: 0x1f242d, metalness: 0.15, roughness: 0.78 });

    // Base plate & top cap
    const plateGeo = new THREE.CylinderGeometry(0.088, 0.092, 0.018, 18);
    const botPlate = new THREE.Mesh(plateGeo, stopMat);
    botPlate.position.y = -box.wy * 0.46;
    const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.018, 14), stopMat);
    topCap.position.y = box.wy * 0.46;
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, box.wy * 0.92, 12), pinMat);

    // Sliding brass cylinder (animated during Drop Test!)
    const slider = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, box.wy * 0.44, 22), brassMat);
    slider.castShadow = true;
    slider.name = 'damper-slider';

    // Machined groove ring on brass cylinder
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.082, 0.006, 8, 22),
      new THREE.MeshStandardMaterial({ color: 0x8a641b, metalness: 0.9, roughness: 0.3 })
    );
    ring.rotation.x = Math.PI * 0.5;
    slider.add(ring);

    group.add(botPlate, topCap, pin, slider);
    group.userData.sliderMesh = slider;
  } else if (part.type === 'dry_ice') {
    // Frosted translucent Dry Ice slab with icy core glow
    const geo = new THREE.BoxGeometry(box.wx, box.wy, box.wz);
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0xb9ecff,
      emissive: 0x1d7ea8,
      emissiveIntensity: 0.22,
      roughness: 0.18,
      metalness: 0.04,
      transmission: 0.35,
      transparent: true,
      opacity: 0.88,
      clearcoat: 0.8,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({ color: 0xe0f7ff, transparent: true, opacity: 0.65 })
    );
    group.add(mesh, edges);
  } else {
    // Machined Tungsten / Lead / Brass metal block with chamfer-like specular edge lines
    const geo = new THREE.BoxGeometry(box.wx, box.wy, box.wz);
    const mat = new THREE.MeshPhysicalMaterial({
      color: spec.colorHex,
      metalness: spec.metalness,
      roughness: spec.roughness,
      clearcoat: part.type === 'tungsten' ? 0.35 : 0.2,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const edgeColor = part.type === 'brass' ? 0xf6d58e : part.type === 'tungsten' ? 0x6f778a : 0x9ca3af;
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({ color: edgeColor, transparent: true, opacity: 0.32 })
    );
    group.add(mesh, edges);

    // Subtle laser-etched weight dot on top face for tungsten/brass
    if (part.type === 'tungsten' || part.type === 'brass') {
      const dimple = new THREE.Mesh(
        new THREE.CylinderGeometry(0.024, 0.024, 0.005, 12),
        new THREE.MeshStandardMaterial({ color: edgeColor, metalness: 0.9, roughness: 0.2 })
      );
      dimple.position.y = box.wy * 0.502;
      group.add(dimple);
    }
  }

  group.userData.partId = part.id;
  group.userData.partType = part.type;
  return group;
}

/**
 * Full-Screen 3D Architectural Engineering Workbench Controller
 */
export function createWorkbench({ renderer, cars, configs, getModel, getNightMode, onApplyAndClose }) {
  const overlay = document.getElementById('wb-overlay');
  const audio = createBenchAudio();

  // Workbench dedicated 3D scene (rendered directly via shared WebGLRenderer at 60fps!)
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.05, 60);
  const envTex = createStudioEnvTexture();
  scene.environment = envTex;
  scene.environmentIntensity = 1.45;

  // Crisp architectural studio lights
  const hemi = new THREE.HemisphereLight(0xffffff, 0x9aa3b2, 1.05);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfffaf2, 2.35);
  keyLight.position.set(4.5, 7.2, 4.2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 18;
  const sc = 3.2;
  keyLight.shadow.camera.left = -sc;
  keyLight.shadow.camera.right = sc;
  keyLight.shadow.camera.top = sc;
  keyLight.shadow.camera.bottom = -sc;
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xdbeafe, 1.15);
  rimLight.position.set(-4.8, 3.6, -3.5);
  scene.add(rimLight);

  // Cutting Mat Table Surface
  let matTexDay = createCuttingMatTexture(false);
  let matTexNight = createCuttingMatTexture(true);
  const tableMat = new THREE.MeshStandardMaterial({
    map: matTexDay,
    roughness: 0.86,
    metalness: 0.04,
  });
  const tableMesh = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 9.6), tableMat);
  tableMesh.rotation.x = -Math.PI * 0.5;
  tableMesh.receiveShadow = true;
  scene.add(tableMesh);

  // Soft rubber flip cradle (only appears in Flipped Undercarriage view)
  const cradleGroup = new THREE.Group();
  const foamMat = new THREE.MeshStandardMaterial({ color: 0x2a2e38, roughness: 0.92, metalness: 0.04 });
  const cradleBase = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.14, 1.15), foamMat);
  cradleBase.position.y = 0.07;
  cradleBase.receiveShadow = true;
  cradleGroup.add(cradleBase);
  cradleGroup.visible = false;
  scene.add(cradleGroup);

  // Root transform for the car on the workbench (supports smooth flip + drop-test physics!)
  const carPivot = new THREE.Group();
  scene.add(carPivot);

  // Sub-groups inside carPivot
  const shellHolder = new THREE.Group();
  const chassisHolder = new THREE.Group();
  const bayGridHolder = new THREE.Group();
  const placedPartsHolder = new THREE.Group();
  const ghostHolder = new THREE.Group();
  const physicsVizHolder = new THREE.Group();
  carPivot.add(chassisHolder, bayGridHolder, placedPartsHolder, ghostHolder, physicsVizHolder, shellHolder);

  // Live 3D Center-of-Mass Golden Sphere + Drop-lines + Inertia Ellipsoid
  const comOrbMat = new THREE.MeshPhysicalMaterial({
    color: 0xf5b942,
    emissive: 0xd97706,
    emissiveIntensity: 0.55,
    metalness: 0.85,
    roughness: 0.14,
  });
  const comOrb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 24, 24), comOrbMat);
  const comRing = new THREE.Mesh(
    new THREE.RingGeometry(0.11, 0.132, 32),
    new THREE.MeshBasicMaterial({ color: 0xf5b942, side: THREE.DoubleSide, transparent: true, opacity: 0.78 })
  );
  comRing.rotation.x = -Math.PI * 0.5;
  const comDropGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.5, 0)]);
  const comDropLine = new THREE.Line(
    comDropGeo,
    new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.75 })
  );
  const inertiaEllipsoid = new THREE.Mesh(
    new THREE.SphereGeometry(1, 24, 16),
    new THREE.MeshBasicMaterial({
      color: 0x3b82f6,
      wireframe: true,
      transparent: true,
      opacity: 0.26,
    })
  );
  physicsVizHolder.add(comOrb, comRing, comDropLine, inertiaEllipsoid);

  // Machined Chassis Tub + Bay Cell Click Targets
  let bayPickTargets = []; // Invisible/subtle planes per valid cell for surgical raycasting
  let bayCellOutlines = [];
  let activeWheelMeshes = [];
  let shellOriginalMats = new Map();

  function buildChassisTubAndBay() {
    chassisHolder.clear();
    bayGridHolder.clear();
    bayPickTargets = [];
    bayCellOutlines = [];

    // Machined anodized dark-aluminum baseplate
    const tubMat = new THREE.MeshPhysicalMaterial({
      color: 0x20242c,
      metalness: 0.72,
      roughness: 0.34,
      clearcoat: 0.25,
    });
    const basePlate = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.045, 1.32), tubMat);
    basePlate.position.set(0, -0.015, 0);
    basePlate.castShadow = true;
    basePlate.receiveShadow = true;
    chassisHolder.add(basePlate);

    // Side structural carbon rails
    const railGeo = new THREE.BoxGeometry(1.45, 0.11, 0.045);
    const railL = new THREE.Mesh(railGeo, tubMat);
    railL.position.set(0, 0.045, -0.65);
    const railR = railL.clone();
    railR.position.z = 0.65;
    chassisHolder.add(railL, railR);

    // Front & rear steel axles visible inside the tub!
    const axleMat = new THREE.MeshStandardMaterial({ color: 0xd4d8e0, metalness: 0.94, roughness: 0.15 });
    const axleGeo = new THREE.CylinderGeometry(0.022, 0.022, 1.48, 14);
    axleGeo.rotateX(Math.PI * 0.5);
    const axleF = new THREE.Mesh(axleGeo, axleMat);
    axleF.position.set(1.00, 0.01, 0);
    const axleR = axleF.clone();
    axleR.position.x = -1.00;
    chassisHolder.add(axleF, axleR);

    // 4 machined wheel-well inner shrouds (clearly showing WHY wheel-well cells are blocked!)
    const wellMat = new THREE.MeshStandardMaterial({ color: 0x15181f, metalness: 0.4, roughness: 0.65 });
    const wellGeo = new THREE.BoxGeometry(0.56, 0.22, 0.26);
    for (const wx of [-0.96, 0.96]) {
      for (const wz of [-0.52, 0.52]) {
        const wMesh = new THREE.Mesh(wellGeo, wellMat);
        wMesh.position.set(wx, 0.095, wz);
        chassisHolder.add(wMesh);
      }
    }

    // Build clickable cells for Deck 0 and Deck 1
    const cellBoxGeo = new THREE.BoxGeometry(BAY_GRID.cellX * 0.94, BAY_GRID.cellY * 0.94, BAY_GRID.cellZ * 0.94);
    const cellFloorGeo = new THREE.PlaneGeometry(BAY_GRID.cellX * 0.88, BAY_GRID.cellZ * 0.88);
    cellFloorGeo.rotateX(-Math.PI * 0.5);
    const cellEdgeGeo = new THREE.EdgesGeometry(cellBoxGeo);

    for (let iy = 0; iy < BAY_GRID.ny; iy++) {
      for (let ix = 0; ix < BAY_GRID.nx; ix++) {
        for (let iz = 0; iz < BAY_GRID.nz; iz++) {
          if (!isBayCellValid(ix, iy, iz)) continue;
          const pos = cellToLocalCenter(ix, iy, iz);

          // Floor deck subtle recessed pocket pad
          if (iy === 0) {
            const pad = new THREE.Mesh(
              cellFloorGeo,
              new THREE.MeshBasicMaterial({
                color: 0x3b4252,
                transparent: true,
                opacity: 0.42,
              })
            );
            pad.position.set(pos.x, pos.y - BAY_GRID.cellY * 0.46, pos.z);
            bayGridHolder.add(pad);
          }

          // Crisp subtle wireframe cell guide
          const outline = new THREE.LineSegments(
            cellEdgeGeo,
            new THREE.LineBasicMaterial({
              color: iy === 0 ? 0x64748b : 0x38bdf8,
              transparent: true,
              opacity: iy === 0 ? 0.34 : 0.14,
            })
          );
          outline.position.set(pos.x, pos.y, pos.z);
          outline.userData.iy = iy;
          bayGridHolder.add(outline);
          bayCellOutlines.push(outline);

          // Invisible raycast hit volume for crisp pointer picking
          const hit = new THREE.Mesh(
            cellBoxGeo,
            new THREE.MeshBasicMaterial({ visible: false })
          );
          hit.position.set(pos.x, pos.y, pos.z);
          hit.userData.cell = { ix, iy, iz };
          bayGridHolder.add(hit);
          bayPickTargets.push(hit);
        }
      }
    }
  }
  buildChassisTubAndBay();

  // Workbench interactive state
  const wb = {
    open: false,
    slot: 0,
    onlySlot: null,
    readOnly: false,
    build: null,
    dirty: false,
    undoStack: [],
    selectedPart: 'tungsten', // 'tungsten' | 'lead' | 'brass' | 'dry_ice' | 'damper' | 'erase'
    partRot: 0,
    symmetry: true,
    layerMode: 'auto', // 'auto' | '0' | '1'
    viewMode: 'open',  // 'assembled' | 'open' | 'flipped' | 'xray'
    hoverCell: null,
    hoverPartId: null,
    // Smooth orbital camera state
    camYaw: -0.62,
    camPitch: 0.62,
    camDist: 4.55,
    targetCamYaw: -0.62,
    targetCamPitch: 0.62,
    targetCamDist: 4.55,
    shellLift: 1.0,
    targetShellLift: 1.0,
    flipAngle: 0,
    targetFlipAngle: 0,
    // Drop-test live simulation state
    dropTest: {
      active: false,
      phase: 'idle', // 'idle' | 'lift' | 'falling' | 'done'
      time: 0,
      y: 0,
      vy: 0,
      pitch: 0,
      vpitch: 0,
      roll: 0,
      vroll: 0,
      peakReboundMm: 0,
      settleMs: 0,
      firstHitTime: -1,
      dampers: [],
      samples: [],
      prevSamples: [],
      prevPeakMm: null,
      prevSettleMs: null,
    },
    placedMeshMap: new Map(), // partId -> THREE.Group
  };

  // --- Load the exact player car shell & wheels into the workbench ---
  function loadCarVisual(slotIdx) {
    shellHolder.clear();
    shellOriginalMats.clear();
    activeWheelMeshes = [];

    const meta = cars[slotIdx] || cars[0];
    const cfg = configs[slotIdx] || configs[0];
    const facet = getModel ? getModel(slotIdx) : null;
    const paintColor = meta.paintColor !== undefined ? meta.paintColor : 0xd40e0e;

    let bodyGroup;
    if (facet) {
      bodyGroup = facet.instantiate().body;
    } else if (meta.model === 'f40') {
      bodyGroup = createFerrariF40Visual(false, paintColor, meta.livery || null).group;
    } else {
      bodyGroup = createSupercarVisual(false, paintColor, meta.livery || null).group;
    }

    // Store original materials for smooth glossy <-> X-ray ghost transitions
    bodyGroup.traverse((n) => {
      if (n.isMesh && n.material) {
        n.castShadow = true;
        n.receiveShadow = true;
        const orig = Array.isArray(n.material) ? n.material.map((m) => m.clone()) : n.material.clone();
        shellOriginalMats.set(n, orig);
      }
    });
    shellHolder.add(bodyGroup);

    // Attach 4 clean visual wheels directly to chassisHolder so lifting the shell leaves the rolling chassis intact!
    const wSpec = WHEELS[cfg?.wheel] || WHEELS.standard;
    const wR = wSpec.radius * 1.15;
    const wW = Math.min(0.24, wSpec.width * 1.65);
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.72, metalness: 0.08 });
    const rimMat = new THREE.MeshPhysicalMaterial({ color: wSpec.rimColor || 0xd7dce4, metalness: 0.85, roughness: 0.22 });
    const tireGeo = new THREE.CylinderGeometry(wR, wR, wW, 24);
    tireGeo.rotateX(Math.PI * 0.5);
    const rimGeo = new THREE.CylinderGeometry(wR * 0.62, wR * 0.62, wW * 1.03, 18);
    rimGeo.rotateX(Math.PI * 0.5);

    const wCoords = [
      [1.00, 0.01, -0.66],
      [1.00, 0.01,  0.66],
      [-1.00, 0.01, -0.66],
      [-1.00, 0.01,  0.66],
    ];
    for (const [wx, wy, wz] of wCoords) {
      const wg = new THREE.Group();
      wg.position.set(wx, wy, wz);
      const tMesh = new THREE.Mesh(tireGeo, tireMat);
      tMesh.castShadow = true;
      const rMesh = new THREE.Mesh(rimGeo, rimMat);
      wg.add(tMesh, rMesh);
      chassisHolder.add(wg);
      activeWheelMeshes.push(wg);
    }

    // Set resting chassis height above cutting mat so tires sit tangent to y = 0
    carPivot.userData.restY = wR - 0.01;
    carPivot.position.y = carPivot.userData.restY;
  }

  function applyShellVisualMode(mode) {
    const isGhost = mode === 'open' || mode === 'xray' || wb.dropTest.active;
    const opacity = mode === 'xray' || wb.dropTest.active ? 0.22 : 0.28;
    for (const [mesh, orig] of shellOriginalMats.entries()) {
      if (!isGhost) {
        mesh.material = orig;
      } else {
        const cloneMat = (m) => {
          const gm = m.clone();
          gm.transparent = true;
          gm.opacity = opacity;
          gm.depthWrite = false;
          gm.roughness = 0.15;
          return gm;
        };
        mesh.material = Array.isArray(orig) ? orig.map(cloneMat) : cloneMat(orig);
      }
    }
  }

  // --- Rebuild all 3D meshes for placed internal parts & update live physics visuals ---
  function rebuildPlacedParts() {
    placedPartsHolder.clear();
    wb.placedMeshMap.clear();
    for (const part of wb.build.parts) {
      const mesh = createPartMesh(part, false, true);
      placedPartsHolder.add(mesh);
      wb.placedMeshMap.set(part.id, mesh);
    }
    updateTelemetryAndViz();
  }

  function updateGhostPreview() {
    ghostHolder.clear();
    if (!wb.open || wb.readOnly || wb.dropTest.active) return;
    if (wb.selectedPart === 'erase') return;
    if (!wb.hoverCell) return;

    const { ix, iy, iz } = wb.hoverCell;
    const primary = { id: '__g1', type: wb.selectedPart, ix, iy, iz, rot: wb.partRot };
    const check1 = canPlacePart(wb.build.parts, primary);
    ghostHolder.add(createPartMesh(primary, true, check1.ok));

    if (wb.symmetry) {
      const mir = getMirroredPart(primary);
      if (mir) {
        const tempList = check1.ok ? [...wb.build.parts, primary] : wb.build.parts;
        const check2 = canPlacePart(tempList, mir);
        ghostHolder.add(createPartMesh(mir, true, check1.ok && check2.ok));
      }
    }
  }

  function updateBayOutlineVisibility() {
    const showBay = wb.viewMode === 'open' || wb.viewMode === 'xray' || wb.viewMode === 'flipped';
    bayGridHolder.visible = showBay && !wb.dropTest.active;
    const isDamper = wb.selectedPart === 'damper';
    for (const o of bayCellOutlines) {
      const iy = o.userData.iy;
      if (iy === 0) {
        o.material.opacity = wb.layerMode === '1' ? 0.14 : 0.34;
      } else {
        o.material.opacity = (wb.layerMode === '1' || isDamper) ? 0.42 : 0.14;
      }
    }
  }

  // --- UI DOM References ---
  const $ = (id) => document.getElementById(id);
  const elWeightVal = $('wb-weight-val');
  const elWeightCap = $('wb-weight-cap');
  const elWeightBar = $('wb-weight-bar');
  const elRegBadge = $('wb-reg-badge');
  const elComFr = $('wb-com-fr');
  const elComLr = $('wb-com-lr');
  const elComH = $('wb-com-h');
  const elInertiaVal = $('wb-inertia-val');
  const elInertiaBar = $('wb-inertia-bar');
  const elBayFill = $('wb-bay-fill');
  const elDamperStat = $('wb-damper-stat');
  const elToast = $('wb-toast');
  const elScopeCanvas = $('wb-scope-canvas');
  const elDropStat = $('wb-drop-stat');
  const elCarTabs = $('wb-car-tabs');

  let toastTimer = null;
  function showToast(msg, tone = '') {
    if (!elToast) return;
    elToast.textContent = msg;
    elToast.className = 'wb-toast show' + (tone ? ' ' + tone : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => elToast.classList.remove('show'), 2200);
  }

  function updateTelemetryAndViz() {
    if (!wb.build) return;
    const phys = computeBuildPhysics(wb.build);

    // Update 3D CoM Orb & Inertia Ellipsoid
    comOrb.position.set(phys.com.x, phys.com.y, phys.com.z);
    comRing.position.set(phys.com.x, 0.006 - (carPivot.userData.restY || 0.17), phys.com.z);
    const dropPts = [
      new THREE.Vector3(phys.com.x, phys.com.y, phys.com.z),
      new THREE.Vector3(phys.com.x, 0.006 - (carPivot.userData.restY || 0.17), phys.com.z),
    ];
    comDropLine.geometry.setFromPoints(dropPts);

    const sx = THREE.MathUtils.clamp(Math.sqrt(phys.inertia.iy / Math.max(1, phys.totalGrams)) * 1.15, 0.55, 1.35);
    const sz = THREE.MathUtils.clamp(Math.sqrt(phys.inertia.ix / Math.max(1, phys.totalGrams)) * 1.45, 0.35, 0.80);
    const sy = THREE.MathUtils.clamp(Math.sqrt(phys.inertia.iz / Math.max(1, phys.totalGrams)) * 0.46, 0.24, 0.52);
    inertiaEllipsoid.position.set(phys.com.x, phys.com.y, phys.com.z);
    inertiaEllipsoid.scale.set(sx, sy, sz);
    physicsVizHolder.visible = wb.viewMode === 'xray' || wb.viewMode === 'open';
    inertiaEllipsoid.visible = wb.viewMode === 'xray';

    // Update HUD Digital Scale & Telemetry
    if (elWeightVal) elWeightVal.textContent = phys.totalGrams.toFixed(1);
    if (elWeightCap) {
      elWeightCap.textContent = phys.rulesMode === 'sandbox' ? 'g · 沙盒不限重' : `/ ${REGULATION_MAX_GRAMS.toFixed(0)} g`;
    }
    if (elWeightBar) {
      const pct = Math.min(100, (phys.totalGrams / REGULATION_MAX_GRAMS) * 100);
      elWeightBar.style.width = `${pct.toFixed(1)}%`;
      elWeightBar.classList.toggle('over', !phys.regulationPass);
    }
    if (elRegBadge) {
      if (phys.rulesMode === 'sandbox') {
        elRegBadge.textContent = '自由沙盒';
        elRegBadge.className = 'wb-reg-badge sandbox';
      } else if (phys.regulationPass) {
        elRegBadge.textContent = '检录通过';
        elRegBadge.className = 'wb-reg-badge pass';
      } else {
        elRegBadge.textContent = `超重 +${phys.overweightGrams.toFixed(1)}g`;
        elRegBadge.className = 'wb-reg-badge fail';
      }
    }
    if (elComFr) elComFr.textContent = `前 ${phys.frontPct}% : 后 ${phys.rearPct}%`;
    if (elComLr) elComLr.textContent = `左 ${phys.leftPct}% : 右 ${phys.rightPct}%`;
    if (elComH) elComH.textContent = `${phys.comHeightMm.toFixed(1)} mm`;
    if (elInertiaVal) {
      const label = phys.inertia.yawStabilityPct < 38 ? '极速灵巧' : phys.inertia.yawStabilityPct > 65 ? '高速稳重' : '均衡响应';
      elInertiaVal.textContent = `${label} (${phys.inertia.yawStabilityPct})`;
    }
    if (elInertiaBar) elInertiaBar.style.width = `${phys.inertia.yawStabilityPct}%`;
    if (elBayFill) elBayFill.textContent = `${phys.occupiedCells} / ${phys.totalValidCells} 格`;
    if (elDamperStat) {
      const extras = [];
      if (phys.damperCount > 0) extras.push(`制震 ×${phys.damperCount}`);
      if (phys.dryIceCount > 0) extras.push(`干冰 ${phys.dryIceInitialGrams.toFixed(0)}g`);
      elDamperStat.textContent = extras.length ? extras.join(' · ') : '纯静态配重';
    }
  }

  // --- View Mode Setter ---
  function setViewMode(mode) {
    wb.viewMode = mode;
    if (wb.dropTest.active) stopDropTest();
    if (mode === 'assembled') {
      wb.targetShellLift = 0;
      wb.targetFlipAngle = 0;
      wb.targetCamYaw = -0.68;
      wb.targetCamPitch = 0.36;
      wb.targetCamDist = 4.35;
    } else if (mode === 'open') {
      wb.targetShellLift = 1.05;
      wb.targetFlipAngle = 0;
      wb.targetCamYaw = -0.58;
      wb.targetCamPitch = 0.72;
      wb.targetCamDist = 4.45;
    } else if (mode === 'flipped') {
      wb.targetShellLift = 0;
      wb.targetFlipAngle = Math.PI;
      wb.targetCamYaw = -0.62;
      wb.targetCamPitch = 0.58;
      wb.targetCamDist = 4.55;
    } else if (mode === 'xray') {
      wb.targetShellLift = 0;
      wb.targetFlipAngle = 0;
      wb.targetCamYaw = -0.75;
      wb.targetCamPitch = 0.44;
      wb.targetCamDist = 4.30;
    }
    cradleGroup.visible = mode === 'flipped';
    applyShellVisualMode(mode);
    updateBayOutlineVisibility();
    updateTelemetryAndViz();
    document.querySelectorAll('#wb-view-seg button').forEach((b) => {
      b.classList.toggle('active', b.dataset.view === mode);
    });
    audio.play('click');
  }

  // --- Real-Time 15cm Drop-Test Rig (True Anti-Phase Mass Damper Physics!) ---
  function startDropTest() {
    if (!wb.open || !wb.build) return;
    const phys = computeBuildPhysics(wb.build);
    const dtState = wb.dropTest;
    if (dtState.samples.length > 10) {
      dtState.prevSamples = dtState.samples.slice();
      dtState.prevPeakMm = dtState.peakReboundMm;
      dtState.prevSettleMs = dtState.settleMs;
    }
    dtState.active = true;
    dtState.phase = 'lift';
    dtState.time = 0;
    dtState.y = 0;
    dtState.vy = 0;
    dtState.pitch = 0;
    dtState.vpitch = 0;
    dtState.roll = 0;
    dtState.vroll = 0;
    dtState.peakReboundMm = 0;
    dtState.settleMs = 0;
    dtState.firstHitTime = -1;
    dtState.samples = [];
    dtState.dampers = phys.resolvedParts
      .filter((p) => p.type === 'damper')
      .map((p) => ({
        id: p.id,
        x: p.x - phys.com.x,
        z: p.z - phys.com.z,
        mass: p.sliderGrams,
        stroke: p.stroke,
        zRel: -p.stroke * 0.9, // rests at bottom stop
        vRel: 0,
      }));
    dtState.totalGrams = phys.totalGrams;
    dtState.comX = phys.com.x;
    dtState.comZ = phys.com.z;
    dtState.inertiaIz = phys.inertia.iz;
    dtState.inertiaIx = phys.inertia.ix;

    // Close shell into crisp X-ray & swing to low side-profile camera so bounce & dampers are crystal clear!
    wb.targetShellLift = 0;
    wb.targetFlipAngle = 0;
    wb.targetCamYaw = -0.22;
    wb.targetCamPitch = 0.20;
    wb.targetCamDist = 4.45;
    applyShellVisualMode('xray');
    updateBayOutlineVisibility();
    ghostHolder.clear();
    audio.play('click');
    if (elDropStat) elDropStat.textContent = '抬升至 15cm 释放中...';
  }

  function stopDropTest() {
    wb.dropTest.active = false;
    wb.dropTest.phase = 'idle';
    carPivot.position.y = carPivot.userData.restY || 0.17;
    carPivot.rotation.set(0, 0, 0);
    // Reset damper slider visuals to rest
    for (const grp of wb.placedMeshMap.values()) {
      if (grp.userData.sliderMesh) grp.userData.sliderMesh.position.y = -0.04;
    }
    applyShellVisualMode(wb.viewMode);
    updateBayOutlineVisibility();
  }

  function stepDropTest(dt) {
    const d = wb.dropTest;
    if (!d.active) return;

    const restY = carPivot.userData.restY || 0.17;
    const dropH = 1.25; // Visual 15cm scale drop height

    if (d.phase === 'lift') {
      d.y = THREE.MathUtils.lerp(d.y, dropH, Math.min(1, dt * 11));
      carPivot.position.y = restY + d.y;
      carPivot.rotation.set(0, 0, 0);
      if (Math.abs(d.y - dropH) < 0.025) {
        d.y = dropH;
        d.vy = 0;
        d.phase = 'falling';
        d.time = 0;
        // Slight realistic release perturbation proportional to CoM asymmetry
        d.vpitch = -d.comX * 0.45;
        d.vroll = d.comZ * 0.55;
      }
      return;
    }

    // 240Hz sub-stepped true rigid-body + out-of-phase Mass Damper physics!
    const subSteps = 4;
    const h = Math.min(0.025, dt) / subSteps;
    const g = 16.5; // Crisp tabletop scale gravity
    const chassisMass = Math.max(20, d.totalGrams - d.dampers.reduce((a, dm) => a + dm.mass, 0));

    for (let s = 0; s < subSteps; s++) {
      d.time += h;
      let fy = -chassisMass * g;
      let tPitch = 0;
      let tRoll = 0;

      // 4-wheel contact spring + low-damping lively rebound (so dampers make a HUGE real difference!)
      const wheelPts = [
        [ 1.00 - d.comX, -0.66 - d.comZ],
        [ 1.00 - d.comX,  0.66 - d.comZ],
        [-1.00 - d.comX, -0.66 - d.comZ],
        [-1.00 - d.comX,  0.66 - d.comZ],
      ];
      let anyHit = false;
      for (const [wx, wz] of wheelPts) {
        const wy = d.y - wx * d.pitch + wz * d.roll;
        const wvy = d.vy - wx * d.vpitch + wz * d.vroll;
        if (wy < 0) {
          anyHit = true;
          const pen = -wy;
          // Hard plastic Hot Wheels wheel contact: high stiffness, moderate-low structural damping -> bounces!
          const k = 920 * (d.totalGrams / 70);
          const c = 14.5 * (d.totalGrams / 70);
          const fn = Math.max(0, k * pen - c * wvy);
          fy += fn;
          tPitch += -wx * fn;
          tRoll += wz * fn;
        }
      }

      if (anyHit && d.firstHitTime < 0) {
        d.firstHitTime = d.time;
        audio.play('thud', Math.min(1, Math.abs(d.vy) / 6.5));
      }

      // Compute tentative chassis vertical acceleration before damper stop impulses
      const ayChassis = fy / chassisMass;

      // Step every single Mass Damper slider along its steel guide pin!
      for (const dm of d.dampers) {
        // Damper feels gravity + relative inertial acceleration of the chassis pin!
        const pinY = d.y - dm.x * d.pitch + dm.z * d.roll;
        const pinAy = ayChassis - dm.x * (tPitch / Math.max(10, d.inertiaIz)) + dm.z * (tRoll / Math.max(10, d.inertiaIx));
        // Free-fall equation in non-inertial chassis frame: a_rel = -g - pinAy - light pin friction
        const aRel = -g - pinAy - dm.vRel * 1.4;
        dm.vRel += aRel * h;
        dm.zRel += dm.vRel * h;

        // Inelastic anti-phase collision at top or bottom rubber stop!
        if (dm.zRel < -dm.stroke) {
          dm.zRel = -dm.stroke;
          if (dm.vRel < 0) {
            // Momentum transfer: downward-moving slug hits bottom stop -> pushes chassis DOWNWARD!
            // Exactly opposes chassis upward rebound!
            const jImp = dm.mass * (-dm.vRel) * 1.08;
            d.vy -= jImp / (chassisMass + dm.mass);
            d.vpitch += (dm.x * jImp) / Math.max(18, d.inertiaIz * 1.4);
            d.vroll -= (dm.z * jImp) / Math.max(14, d.inertiaIx * 1.4);
            if (Math.abs(dm.vRel) > 0.85) audio.play('clack');
            dm.vRel = -dm.vRel * 0.08;
          }
        } else if (dm.zRel > dm.stroke) {
          dm.zRel = dm.stroke;
          if (dm.vRel > 0) {
            const jImp = dm.mass * dm.vRel * 1.05;
            d.vy += jImp / (chassisMass + dm.mass);
            d.vpitch -= (dm.x * jImp) / Math.max(18, d.inertiaIz * 1.4);
            d.vroll += (dm.z * jImp) / Math.max(14, d.inertiaIx * 1.4);
            dm.vRel = -dm.vRel * 0.08;
          }
        }
      }

      d.vy += (fy / chassisMass) * h;
      d.y += d.vy * h;
      d.vpitch += (tPitch / Math.max(18, d.inertiaIz * 1.6)) * h - d.vpitch * 1.8 * h;
      d.pitch += d.vpitch * h;
      d.vroll += (tRoll / Math.max(14, d.inertiaIx * 1.6)) * h - d.vroll * 1.8 * h;
      d.roll += d.vroll * h;

      // Track peak rebound AFTER first touchdown
      if (d.firstHitTime > 0 && d.time > d.firstHitTime + 0.03) {
        const reboundMm = Math.max(0, d.y * 120); // visual 1.25 = 150mm (15cm)
        if (reboundMm > d.peakReboundMm) d.peakReboundMm = reboundMm;
      }
    }

    // Apply live visual pose to car & every internal brass Mass Damper slider!
    carPivot.position.y = restY + Math.max(-0.04, d.y);
    carPivot.rotation.set(d.roll, 0, -d.pitch);
    for (const dm of d.dampers) {
      const grp = wb.placedMeshMap.get(dm.id);
      if (grp && grp.userData.sliderMesh) {
        grp.userData.sliderMesh.position.y = dm.zRel * 0.72;
      }
    }

    // Record oscilloscope sample
    d.samples.push({ t: d.time, yMm: Math.max(0, d.y * 120) });
    drawOscilloscope();

    // Determine settling or auto-finish after 1.9s
    const settled = d.firstHitTime > 0 && d.time > d.firstHitTime + 0.16 && Math.abs(d.y) < 0.018 && Math.abs(d.vy) < 0.14;
    if ((settled && d.settleMs === 0)) {
      d.settleMs = Math.round((d.time - d.firstHitTime) * 1000);
    }
    if (d.time >= 1.85 || (settled && d.time > d.firstHitTime + 0.45)) {
      if (d.settleMs === 0) d.settleMs = Math.round((d.time - Math.max(0, d.firstHitTime)) * 1000);
      d.active = false;
      d.phase = 'done';
      carPivot.position.y = restY;
      carPivot.rotation.set(0, 0, 0);
      for (const grp of wb.placedMeshMap.values()) {
        if (grp.userData.sliderMesh) grp.userData.sliderMesh.position.y = -0.04;
      }
      applyShellVisualMode(wb.viewMode);
      updateBayOutlineVisibility();
      drawOscilloscope();
      if (elDropStat) {
        const deltaStr = d.prevPeakMm !== null
          ? ` (对比上次 ${(d.peakReboundMm - d.prevPeakMm) >= 0 ? '+' : ''}${(d.peakReboundMm - d.prevPeakMm).toFixed(1)}mm)`
          : '';
        elDropStat.textContent = `回弹峰值 ${d.peakReboundMm.toFixed(1)}mm · 稳定 ${d.settleMs}ms${deltaStr}`;
      }
    } else if (elDropStat && d.firstHitTime > 0) {
      elDropStat.textContent = `实测中 · 当前最大回弹 ${d.peakReboundMm.toFixed(1)} mm`;
    }
  }

  function drawOscilloscope() {
    if (!elScopeCanvas) return;
    const ctx = elScopeCanvas.getContext('2d');
    const w = elScopeCanvas.width;
    const h = elScopeCanvas.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle grid lines
    ctx.strokeStyle = 'rgba(128,136,152,0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h - 10);
    ctx.lineTo(w, h - 10);
    ctx.moveTo(0, h * 0.5);
    ctx.lineTo(w, h * 0.5);
    ctx.stroke();

    const maxT = 1.85;
    const maxMm = 155;
    const mapX = (t) => 6 + (t / maxT) * (w - 12);
    const mapY = (mm) => (h - 10) - (Math.min(maxMm, mm) / maxMm) * (h - 18);

    // Previous A/B comparison curve (dashed muted grey)
    const prev = wb.dropTest.prevSamples;
    if (prev.length > 1) {
      ctx.strokeStyle = 'rgba(130, 140, 158, 0.48)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      prev.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(mapX(p.t), mapY(p.yMm));
        else ctx.lineTo(mapX(p.t), mapY(p.yMm));
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Live curve
    const cur = wb.dropTest.samples;
    if (cur.length > 1) {
      ctx.strokeStyle = '#dc0a0a';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      cur.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(mapX(p.t), mapY(p.yMm));
        else ctx.lineTo(mapX(p.t), mapY(p.yMm));
      });
      ctx.stroke();
    }
  }

  // --- Undo & Mutate Helpers ---
  function pushUndo() {
    wb.undoStack.push(cloneWorkbenchBuild(wb.build));
    if (wb.undoStack.length > 32) wb.undoStack.shift();
  }

  function commitBuildMutation(mutator, toastOk = '') {
    if (wb.readOnly) {
      showToast('联机比赛中不可改装', 'warn');
      return false;
    }
    pushUndo();
    const ok = mutator();
    if (!ok) {
      wb.undoStack.pop();
      return false;
    }
    wb.dirty = true;
    rebuildPlacedParts();
    updateGhostPreview();
    if (toastOk) showToast(toastOk);
    return true;
  }

  // --- Direct 3D Pointer Interaction (Orbit + Click-to-Place / Right-Click-to-Remove) ---
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  let dragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let lastPtrX = 0;
  let lastPtrY = 0;
  let dragMoved = 0;

  function setPointerNdc(e) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  function pickCellUnderPointer(e) {
    setPointerNdc(e);
    raycaster.setFromCamera(pointerNdc, camera);

    // Check existing placed parts first (for erase or stacking on Deck 1!)
    const partMeshes = Array.from(wb.placedMeshMap.values());
    const partHits = raycaster.intersectObjects(partMeshes, true);
    let hitPartId = null;
    if (partHits.length > 0) {
      let cur = partHits[0].object;
      while (cur && !cur.userData.partId) cur = cur.parent;
      if (cur) hitPartId = cur.userData.partId;
    }

    if (wb.selectedPart === 'erase') {
      return { cell: null, partId: hitPartId };
    }

    // Filter target cells by layerMode
    const isDamper = wb.selectedPart === 'damper';
    const allowedTargets = bayPickTargets.filter((t) => {
      const iy = t.userData.cell.iy;
      if (isDamper) return iy === 0;
      if (wb.layerMode === '0') return iy === 0;
      if (wb.layerMode === '1') return iy === 1;
      return true;
    });

    const cellHits = raycaster.intersectObjects(allowedTargets, false);
    if (cellHits.length === 0) return { cell: null, partId: hitPartId };

    // Smart auto-layer: pick closest empty valid cell first; if Deck 0 occupied, prefer Deck 1 above it!
    for (const h of cellHits) {
      const c = h.object.userData.cell;
      const cand = { type: wb.selectedPart, ix: c.ix, iy: c.iy, iz: c.iz, rot: wb.partRot };
      if (canPlacePart(wb.build.parts, cand).ok) {
        return { cell: c, partId: hitPartId };
      }
    }
    return { cell: cellHits[0].object.userData.cell, partId: hitPartId };
  }

  function handlePlaceOrRemove(e, forceRemove = false) {
    if (wb.dropTest.active) return;
    const { cell, partId } = pickCellUnderPointer(e);

    if (forceRemove || wb.selectedPart === 'erase') {
      if (!partId) return;
      const target = wb.build.parts.find((p) => p.id === partId);
      if (!target) return;
      commitBuildMutation(() => {
        const mir = wb.symmetry ? getMirroredPart(target) : null;
        wb.build.parts = wb.build.parts.filter((p) => {
          if (p.id === partId) return false;
          if (mir && p.type === mir.type && p.ix === mir.ix && p.iy === mir.iy && p.iz === mir.iz) return false;
          return true;
        });
        return true;
      });
      audio.play('remove');
      return;
    }

    if (!cell) return;
    const primary = { id: nextPartId(), type: wb.selectedPart, ix: cell.ix, iy: cell.iy, iz: cell.iz, rot: wb.partRot };
    const check1 = canPlacePart(wb.build.parts, primary);
    if (!check1.ok) {
      audio.play('error');
      showToast(check1.reason, 'warn');
      return;
    }

    const toAdd = [primary];
    if (wb.symmetry) {
      const mir = getMirroredPart(primary);
      if (mir) {
        mir.id = nextPartId();
        const check2 = canPlacePart([...wb.build.parts, primary], mir);
        if (check2.ok) toAdd.push(mir);
      }
    }

    commitBuildMutation(() => {
      wb.build.parts.push(...toAdd);
      return true;
    });
    audio.play('place', wb.selectedPart);

    const phys = computeBuildPhysics(wb.build);
    if (phys.rulesMode === 'regulation' && !phys.regulationPass) {
      showToast(`超出 115g 赛事限重 (+${phys.overweightGrams.toFixed(1)}g)，可删减或切「自由沙盒」`, 'warn');
    }
  }

  // Bind pointer events onto the Workbench interactive stage layer
  const stageLayer = $('wb-stage');
  if (stageLayer) {
    stageLayer.addEventListener('pointerdown', (e) => {
      if (!wb.open) return;
      if (e.button === 2) {
        handlePlaceOrRemove(e, true);
        return;
      }
      dragging = true;
      dragStartX = lastPtrX = e.clientX;
      dragStartY = lastPtrY = e.clientY;
      dragMoved = 0;
      stageLayer.setPointerCapture?.(e.pointerId);
    });

    stageLayer.addEventListener('pointermove', (e) => {
      if (!wb.open) return;
      if (dragging) {
        const dx = e.clientX - lastPtrX;
        const dy = e.clientY - lastPtrY;
        lastPtrX = e.clientX;
        lastPtrY = e.clientY;
        dragMoved += Math.hypot(dx, dy);
        if (dragMoved > 5) {
          wb.targetCamYaw -= dx * 0.0075;
          wb.targetCamPitch = THREE.MathUtils.clamp(wb.targetCamPitch + dy * 0.0065, 0.12, 1.38);
          wb.hoverCell = null;
          ghostHolder.clear();
        }
        return;
      }
      if (!wb.dropTest.active && (wb.viewMode === 'open' || wb.viewMode === 'xray')) {
        const { cell, partId } = pickCellUnderPointer(e);
        wb.hoverCell = cell;
        wb.hoverPartId = partId;
        updateGhostPreview();
      }
    });

    stageLayer.addEventListener('pointerup', (e) => {
      if (!wb.open) return;
      const wasClick = dragging && dragMoved < 7;
      dragging = false;
      if (wasClick && e.button === 0) {
        handlePlaceOrRemove(e, e.altKey);
      }
    });

    stageLayer.addEventListener('contextmenu', (e) => {
      if (wb.open) e.preventDefault();
    });

    stageLayer.addEventListener('wheel', (e) => {
      if (!wb.open) return;
      e.preventDefault();
      wb.targetCamDist = THREE.MathUtils.clamp(wb.targetCamDist + e.deltaY * 0.0025, 2.75, 6.8);
    }, { passive: false });
  }

  // Keyboard shortcuts while Workbench is open
  window.addEventListener('keydown', (e) => {
    if (!wb.open) return;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (e.code === 'KeyR') {
      wb.partRot = (wb.partRot + 1) & 1;
      updateGhostPreview();
      audio.play('click');
      showToast(wb.partRot ? '方向：横向 (90°)' : '方向：纵向 (0°)');
    } else if (e.code === 'KeyZ' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      undo();
    } else if (e.code === 'Escape') {
      close(true);
    }
  });

  function undo() {
    if (!wb.undoStack.length) return;
    wb.build = wb.undoStack.pop();
    wb.dirty = true;
    rebuildPlacedParts();
    updateGhostPreview();
    audio.play('remove');
  }

  // --- Wire Workbench HUD Buttons ---
  document.querySelectorAll('#wb-view-seg button').forEach((btn) => {
    btn.addEventListener('click', () => setViewMode(btn.dataset.view));
  });

  document.querySelectorAll('#wb-parts-tray button[data-part]').forEach((btn) => {
    btn.addEventListener('click', () => {
      wb.selectedPart = btn.dataset.part;
      document.querySelectorAll('#wb-parts-tray button[data-part]').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      if (wb.viewMode === 'assembled' && wb.selectedPart !== 'erase') {
        setViewMode('open');
      } else {
        updateBayOutlineVisibility();
      }
      updateGhostPreview();
      audio.play('click');
    });
  });

  $('wb-btn-rotate')?.addEventListener('click', () => {
    wb.partRot = (wb.partRot + 1) & 1;
    updateGhostPreview();
    audio.play('click');
    showToast(wb.partRot ? '零件已旋转 90° (横向)' : '零件已旋转 0° (纵向)');
  });

  $('wb-btn-sym')?.addEventListener('click', (e) => {
    wb.symmetry = !wb.symmetry;
    e.currentTarget.classList.toggle('active', wb.symmetry);
    updateGhostPreview();
    audio.play('click');
  });

  document.querySelectorAll('#wb-layer-seg button').forEach((btn) => {
    btn.addEventListener('click', () => {
      wb.layerMode = btn.dataset.layer;
      document.querySelectorAll('#wb-layer-seg button').forEach((b) => b.classList.toggle('active', b === btn));
      updateBayOutlineVisibility();
      updateGhostPreview();
      audio.play('click');
    });
  });

  $('wb-btn-rules')?.addEventListener('click', () => {
    if (!wb.build) return;
    wb.build.rulesMode = wb.build.rulesMode === 'sandbox' ? 'regulation' : 'sandbox';
    wb.dirty = true;
    syncRulesButton();
    updateTelemetryAndViz();
    audio.play('click');
  });

  function syncRulesButton() {
    const btn = $('wb-btn-rules');
    if (!btn || !wb.build) return;
    const isSandbox = wb.build.rulesMode === 'sandbox';
    btn.textContent = isSandbox ? '自由沙盒' : '赛事 115g';
    btn.classList.toggle('sandbox', isSandbox);
  }

  $('wb-btn-undo')?.addEventListener('click', undo);

  $('wb-btn-clear')?.addEventListener('click', () => {
    if (!wb.build.parts.length) return;
    commitBuildMutation(() => {
      wb.build.parts = [];
      return true;
    }, '已清空内舱');
    audio.play('remove');
  });

  $('wb-btn-drop')?.addEventListener('click', () => {
    if (wb.dropTest.active) stopDropTest();
    else startDropTest();
  });

  $('wb-preset-select')?.addEventListener('change', (e) => {
    const key = e.target.value;
    if (!key || !WORKBENCH_PRESETS[key]) return;
    const preset = WORKBENCH_PRESETS[key];
    commitBuildMutation(() => {
      wb.build = cloneWorkbenchBuild({
        rulesMode: wb.build.rulesMode,
        presetName: preset.name,
        parts: preset.parts,
      });
      return true;
    }, `已载入：${preset.name}`);
    audio.play('place', 'brass');
    e.target.value = '';
  });

  $('wb-btn-share')?.addEventListener('click', () => {
    const code = encodeBlueprint(wb.build);
    if (!code) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(() => {
        showToast('蓝图分享码已复制到剪贴板');
      }).catch(() => {
        window.prompt('复制以下改装蓝图分享码：', code);
      });
    } else {
      window.prompt('复制以下改装蓝图分享码：', code);
    }
  });

  $('wb-btn-import')?.addEventListener('click', () => {
    const raw = window.prompt('粘贴 GL1- 开头的改装蓝图分享码：');
    if (!raw) return;
    const decoded = decodeBlueprint(raw);
    if (!decoded) {
      audio.play('error');
      showToast('分享码无效或已损坏', 'warn');
      return;
    }
    commitBuildMutation(() => {
      wb.build = decoded;
      return true;
    }, `成功导入蓝图（${decoded.parts.length} 个内舱件）`);
    syncRulesButton();
    audio.play('place', 'brass');
  });

  $('wb-btn-close')?.addEventListener('click', () => close(true));

  function buildCarTabs() {
    if (!elCarTabs) return;
    elCarTabs.innerHTML = '';
    cars.forEach((m, idx) => {
      if (wb.onlySlot !== null && idx !== wb.onlySlot) return;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'wb-car-tab' + (idx === wb.slot ? ' active' : '');
      b.innerHTML = `<i style="background:${m.colorCss}"></i><span>${m.driverCode || m.code}</span>`;
      b.onclick = () => switchSlot(idx);
      elCarTabs.appendChild(b);
    });
  }

  function saveCurrentSlotToConfig() {
    if (!wb.build) return;
    const cfg = configs[wb.slot];
    if (!cfg) return;
    const phys = computeBuildPhysics(wb.build);
    cfg.workbenchBuild = cloneWorkbenchBuild(wb.build);
    // Keep legacy scalar summary fields synced so Wind Tunnel / CoM indicator / telemetry stay consistent!
    if (wb.build.parts.length > 0) {
      cfg.weightMass = Number(phys.rapierBallastMass.toFixed(2));
      cfg.comX = Number(THREE.MathUtils.clamp(phys.com.x, -1.0, 1.0).toFixed(2));
      cfg.comY = Number(THREE.MathUtils.clamp(phys.com.y, -0.10, 0.55).toFixed(2));
      cfg.comZ = Number(THREE.MathUtils.clamp(phys.com.z, -0.55, 0.55).toFixed(2));
    }
  }

  function switchSlot(idx) {
    if (wb.open && wb.build) saveCurrentSlotToConfig();
    wb.slot = idx;
    wb.undoStack = [];
    stopDropTest();
    const cfg = configs[idx];
    wb.build = cfg?.workbenchBuild
      ? cloneWorkbenchBuild(cfg.workbenchBuild)
      : cloneWorkbenchBuild(WORKBENCH_PRESETS.stock_light);
    loadCarVisual(idx);
    applyShellVisualMode(wb.viewMode);
    rebuildPlacedParts();
    syncRulesButton();
    buildCarTabs();
    drawOscilloscope();
    if (elDropStat) elDropStat.textContent = '点击测试，直观对比制震块落地吸震效果';
  }

  // --- Public Lifecycle API ---
  function open(slotIdx, options = {}) {
    wb.onlySlot = options.onlySlot !== undefined ? options.onlySlot : null;
    wb.readOnly = !!options.readOnly;
    wb.dirty = false;
    wb.open = true;

    const isNight = !!(getNightMode && getNightMode());
    scene.background = new THREE.Color(isNight ? 0x101319 : 0xeff1f5);
    tableMat.map = isNight ? matTexNight : matTexDay;
    tableMat.needsUpdate = true;
    keyLight.intensity = isNight ? 1.85 : 2.35;

    overlay?.classList.remove('hidden');
    document.body.classList.add('workbench-open');
    switchSlot(slotIdx);
    setViewMode('open');
  }

  function close(apply = true) {
    if (!wb.open) return;
    stopDropTest();
    if (apply && wb.build) {
      const phys = computeBuildPhysics(wb.build);
      if (phys.rulesMode === 'regulation' && !phys.regulationPass) {
        audio.play('error');
        showToast('当前超重未通过 115g 检录：请删减配重或切换「自由沙盒」', 'warn');
        return;
      }
      saveCurrentSlotToConfig();
    }
    wb.open = false;
    ghostHolder.clear();
    overlay?.classList.add('hidden');
    document.body.classList.remove('workbench-open');
    if (onApplyAndClose) onApplyAndClose(wb.slot, wb.dirty);
  }

  /**
   * Called at 60fps by main.js animate() while Workbench is open — shares main WebGLRenderer directly!
   */
  function renderFrame(dt) {
    if (!wb.open) return;
    const clampedDt = Math.min(0.05, Math.max(0.001, dt || 1 / 60));

    // Smooth camera orbit interpolation
    wb.camYaw = THREE.MathUtils.lerp(wb.camYaw, wb.targetCamYaw, Math.min(1, clampedDt * 12));
    wb.camPitch = THREE.MathUtils.lerp(wb.camPitch, wb.targetCamPitch, Math.min(1, clampedDt * 12));
    wb.camDist = THREE.MathUtils.lerp(wb.camDist, wb.targetCamDist, Math.min(1, clampedDt * 12));

    // Smooth shell lift & chassis flip animation
    wb.shellLift = THREE.MathUtils.lerp(wb.shellLift, wb.targetShellLift, Math.min(1, clampedDt * 9));
    wb.flipAngle = THREE.MathUtils.lerp(wb.flipAngle, wb.targetFlipAngle, Math.min(1, clampedDt * 8));
    shellHolder.position.y = wb.shellLift;

    if (wb.dropTest.active) {
      stepDropTest(clampedDt);
    } else {
      const restY = carPivot.userData.restY || 0.17;
      const flipLift = Math.sin(wb.flipAngle * 0.5) * 0.42;
      carPivot.position.y = restY + flipLift;
      carPivot.rotation.set(wb.flipAngle, 0, 0);
    }

    // Update camera aspect to full window viewport
    const size = renderer.getSize(new THREE.Vector2());
    const aspect = Math.max(0.3, size.x / Math.max(1, size.y));
    if (Math.abs(camera.aspect - aspect) > 1e-4) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    }

    const lookY = wb.dropTest.active ? 0.32 : (wb.viewMode === 'open' ? 0.36 : 0.24);
    camera.position.set(
      Math.cos(wb.camPitch) * Math.sin(wb.camYaw) * wb.camDist,
      Math.sin(wb.camPitch) * wb.camDist + lookY,
      Math.cos(wb.camPitch) * Math.cos(wb.camYaw) * wb.camDist
    );
    camera.lookAt(0, lookY, 0);

    renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
  }

  return {
    open,
    close,
    isOpen: () => wb.open,
    renderFrame,
    switchSlot,
  };
}
