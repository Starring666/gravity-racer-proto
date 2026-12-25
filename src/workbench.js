import * as THREE from 'three';
import { createFerrariF40Visual, createSupercarVisual } from './car.js?v=200';
import { WHEELS } from './parts.js?v=180';
import { buildExternalPartMesh } from './workbenchExternalsMesh.js?v=200';
import {
  BAY_GRID,
  WORKBENCH_PARTS,
  WORKBENCH_PRESETS,
  WHEEL_SLOTS,
  LUBE_TYPES,
  EXTERNAL_HARDPOINTS,
  EXTERNAL_MATERIALS,
  REGULATION_MAX_GRAMS,
  isBayCellValid,
  cellToLocalCenter,
  partToLocalBox,
  canPlacePart,
  canMountExternal,
  createDefaultExternalForMount,
  getMirroredPart,
  getReservedBayCellsFromExternals,
  computeWheelCraftPhysics,
  computeBuildPhysics,
  cloneWorkbenchBuild,
  nextPartId,
  encodeBlueprint,
  decodeBlueprint,
} from './workbenchData.js?v=200';

/**
 * Tactile Web Audio synthesizer for workshop tools, polishing, lube puff, spin & impacts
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
      if (kind === 'polish' || kind === 'puff') {
        // Short filtered noise burst for sandpaper polish or dry graphite puff
        const dur = kind === 'polish' ? 0.14 : 0.11;
        const buf = ac.createBuffer(1, Math.floor(ac.sampleRate * dur), ac.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
        const src = ac.createBufferSource();
        src.buffer = buf;
        const flt = ac.createBiquadFilter();
        flt.type = 'bandpass';
        flt.frequency.setValueAtTime(kind === 'polish' ? 3200 : 1800, t);
        flt.Q.setValueAtTime(kind === 'polish' ? 2.4 : 1.2, t);
        const g = ac.createGain();
        g.gain.setValueAtTime(kind === 'polish' ? 0.08 : 0.06, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        src.connect(flt);
        flt.connect(g);
        g.connect(ac.destination);
        src.start(t);
        return;
      }

      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.connect(gain);
      gain.connect(ac.destination);

      if (kind === 'place') {
        const freqMap = { tungsten: 145, lead: 180, brass: 420, dry_ice: 680, damper: 320, ext: 370 };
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
      } else if (kind === 'spin') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(220, t);
        osc.frequency.exponentialRampToValueAtTime(880, t + 0.14);
        gain.gain.setValueAtTime(0.06, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        osc.start(t);
        osc.stop(t + 0.19);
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

  ctx.fillStyle = isDark ? '#181c22' : '#e6e8ec';
  ctx.fillRect(0, 0, 1024, 1024);

  ctx.fillStyle = isDark ? 'rgba(255,255,255,0.015)' : 'rgba(20,25,35,0.016)';
  for (let i = 0; i < 4200; i++) {
    ctx.fillRect((i * 7919) % 1024, (i * 4637) % 1024, 2, 2);
  }

  const pad = 72;
  const stepMinor = 16;
  const stepMajor = 80;

  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.045)' : 'rgba(18,22,30,0.055)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = pad; x <= 1024 - pad; x += stepMinor) { ctx.moveTo(x, pad); ctx.lineTo(x, 1024 - pad); }
  for (let y = pad; y <= 1024 - pad; y += stepMinor) { ctx.moveTo(pad, y); ctx.lineTo(1024 - pad, y); }
  ctx.stroke();

  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.11)' : 'rgba(18,22,30,0.13)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let x = pad; x <= 1024 - pad; x += stepMajor) { ctx.moveTo(x, pad); ctx.lineTo(x, 1024 - pad); }
  for (let y = pad; y <= 1024 - pad; y += stepMajor) { ctx.moveTo(pad, y); ctx.lineTo(1024 - pad, y); }
  ctx.stroke();

  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.22)' : 'rgba(18,22,30,0.28)';
  ctx.lineWidth = 2;
  ctx.strokeRect(pad, pad, 1024 - pad * 2, 1024 - pad * 2);

  ctx.strokeStyle = isDark ? 'rgba(220, 10, 10, 0.32)' : 'rgba(205, 22, 22, 0.24)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(pad, 512); ctx.lineTo(1024 - pad, 512);
  ctx.moveTo(512, pad); ctx.lineTo(512, 1024 - pad);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = isDark ? 'rgba(255,255,255,0.34)' : 'rgba(20,24,32,0.44)';
  ctx.font = '600 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  for (let i = -5; i <= 5; i++) {
    ctx.fillText(`${i * 10}mm`, 512 + i * stepMajor, 1024 - pad + 26);
  }
  ctx.textAlign = 'left';
  ctx.fillText('1:64 PRECISION ENGINEERING MAT  ·  GRAVITY LAB v2.0', pad, pad - 18);
  ctx.textAlign = 'right';
  ctx.fillText('FRONT →', 1024 - pad, pad - 18);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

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
    group.add(new THREE.Mesh(geo, mat));
    group.add(new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({ color: ghostValid ? 0x059669 : 0xdc2626, transparent: true, opacity: 0.9 })
    ));
    return group;
  }

  if (part.type === 'damper') {
    const pinMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, metalness: 0.92, roughness: 0.18 });
    const brassMat = new THREE.MeshPhysicalMaterial({ color: 0xd9a841, metalness: 0.88, roughness: 0.20, clearcoat: 0.4 });
    const stopMat = new THREE.MeshStandardMaterial({ color: 0x1f242d, metalness: 0.15, roughness: 0.78 });

    const botPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.092, 0.018, 18), stopMat);
    botPlate.position.y = -box.wy * 0.46;
    const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.018, 14), stopMat);
    topCap.position.y = box.wy * 0.46;
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, box.wy * 0.92, 12), pinMat);

    const slider = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, box.wy * 0.44, 22), brassMat);
    slider.castShadow = true;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.082, 0.006, 8, 22),
      new THREE.MeshStandardMaterial({ color: 0x8a641b, metalness: 0.9, roughness: 0.3 })
    );
    ring.rotation.x = Math.PI * 0.5;
    slider.add(ring);

    group.add(botPlate, topCap, pin, slider);
    group.userData.sliderMesh = slider;
  } else if (part.type === 'dry_ice') {
    const geo = new THREE.BoxGeometry(box.wx, box.wy, box.wz);
    const mesh = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({
      color: 0xb9ecff, emissive: 0x1d7ea8, emissiveIntensity: 0.22,
      roughness: 0.18, metalness: 0.04, transmission: 0.35, transparent: true, opacity: 0.88, clearcoat: 0.8,
    }));
    mesh.castShadow = true;
    group.add(mesh, new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({ color: 0xe0f7ff, transparent: true, opacity: 0.65 })
    ));
  } else {
    const geo = new THREE.BoxGeometry(box.wx, box.wy, box.wz);
    const mesh = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({
      color: spec.colorHex, metalness: spec.metalness, roughness: spec.roughness,
      clearcoat: part.type === 'tungsten' ? 0.35 : 0.2,
    }));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const edgeColor = part.type === 'brass' ? 0xf6d58e : part.type === 'tungsten' ? 0x6f778a : 0x9ca3af;
    group.add(mesh, new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({ color: edgeColor, transparent: true, opacity: 0.32 })
    ));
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
 * Full-Screen 3D Architectural Engineering Workbench Controller (Phases 1 + 2 + 3 Complete)
 */
export function createWorkbench({ renderer, cars, configs, getModel, getNightMode, onApplyAndClose }) {
  const overlay = document.getElementById('wb-overlay');
  const audio = createBenchAudio();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.05, 60);
  const envTex = createStudioEnvTexture();
  scene.environment = envTex;
  scene.environmentIntensity = 1.45;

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

  const matTexDay = createCuttingMatTexture(false);
  const matTexNight = createCuttingMatTexture(true);
  const tableMat = new THREE.MeshStandardMaterial({ map: matTexDay, roughness: 0.86, metalness: 0.04 });
  const tableMesh = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 9.6), tableMat);
  tableMesh.rotation.x = -Math.PI * 0.5;
  tableMesh.receiveShadow = true;
  scene.add(tableMesh);

  const cradleGroup = new THREE.Group();
  const cradleBase = new THREE.Mesh(
    new THREE.BoxGeometry(1.75, 0.14, 1.15),
    new THREE.MeshStandardMaterial({ color: 0x2a2e38, roughness: 0.92, metalness: 0.04 })
  );
  cradleBase.position.y = 0.07;
  cradleBase.receiveShadow = true;
  cradleGroup.add(cradleBase);
  cradleGroup.visible = false;
  scene.add(cradleGroup);

  const carPivot = new THREE.Group();
  scene.add(carPivot);

  const shellHolder = new THREE.Group();
  const chassisHolder = new THREE.Group();
  const wheelsHolder = new THREE.Group();
  const bayGridHolder = new THREE.Group();
  const placedPartsHolder = new THREE.Group();
  const externalsHolder = new THREE.Group();
  const hardpointNodesHolder = new THREE.Group();
  const ghostHolder = new THREE.Group();
  const physicsVizHolder = new THREE.Group();
  carPivot.add(
    chassisHolder,
    wheelsHolder,
    bayGridHolder,
    placedPartsHolder,
    externalsHolder,
    hardpointNodesHolder,
    ghostHolder,
    physicsVizHolder,
    shellHolder
  );

  // Live 3D Center-of-Mass Golden Sphere + Drop-lines + Inertia Ellipsoid
  const comOrb = new THREE.Mesh(
    new THREE.SphereGeometry(0.085, 24, 24),
    new THREE.MeshPhysicalMaterial({ color: 0xf5b942, emissive: 0xd97706, emissiveIntensity: 0.55, metalness: 0.85, roughness: 0.14 })
  );
  const comRing = new THREE.Mesh(
    new THREE.RingGeometry(0.11, 0.132, 32),
    new THREE.MeshBasicMaterial({ color: 0xf5b942, side: THREE.DoubleSide, transparent: true, opacity: 0.78 })
  );
  comRing.rotation.x = -Math.PI * 0.5;
  const comDropLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.5, 0)]),
    new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.75 })
  );
  const inertiaEllipsoid = new THREE.Mesh(
    new THREE.SphereGeometry(1, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0x3b82f6, wireframe: true, transparent: true, opacity: 0.26 })
  );
  physicsVizHolder.add(comOrb, comRing, comDropLine, inertiaEllipsoid);

  // Selection ring for Phase 2 Wheel Editing
  const wheelSelectRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.24, 0.012, 10, 32),
    new THREE.MeshBasicMaterial({ color: 0xdc0a0a })
  );
  wheelSelectRing.visible = false;
  wheelsHolder.add(wheelSelectRing);

  let bayPickTargets = [];
  let bayCellOutlines = [];
  let hardpointPickMeshes = [];
  let wheelRootGroups = []; // 4 wheel assemblies [FL, FR, RL, RR]
  let wheelSpinGroups = []; // inner rotating mesh for spin-down test
  let axleMeshes = [];      // front & rear steel axles (visually polish from dull gray -> mirror chrome!)
  let shellOriginalMats = new Map();

  function buildChassisTubAndBay() {
    chassisHolder.clear();
    bayGridHolder.clear();
    hardpointNodesHolder.clear();
    bayPickTargets = [];
    bayCellOutlines = [];
    hardpointPickMeshes = [];
    axleMeshes = [];

    const tubMat = new THREE.MeshPhysicalMaterial({ color: 0x20242c, metalness: 0.72, roughness: 0.34, clearcoat: 0.25 });
    const basePlate = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.045, 1.32), tubMat);
    basePlate.position.set(0, -0.015, 0);
    basePlate.castShadow = true;
    basePlate.receiveShadow = true;
    chassisHolder.add(basePlate);

    const railGeo = new THREE.BoxGeometry(1.45, 0.11, 0.045);
    const railL = new THREE.Mesh(railGeo, tubMat);
    railL.position.set(0, 0.045, -0.65);
    const railR = railL.clone();
    railR.position.z = 0.65;
    chassisHolder.add(railL, railR);

    // Front & rear steel axles (material roughness/color updates dynamically with Polish %!)
    const axleMat = new THREE.MeshPhysicalMaterial({ color: 0x6f7682, metalness: 0.65, roughness: 0.68, clearcoat: 0.1 });
    const axleGeo = new THREE.CylinderGeometry(0.022, 0.022, 1.48, 14);
    axleGeo.rotateX(Math.PI * 0.5);
    const axleF = new THREE.Mesh(axleGeo, axleMat);
    axleF.position.set(1.00, 0.01, 0);
    const axleR = new THREE.Mesh(axleGeo, axleMat);
    axleR.position.set(-1.00, 0.01, 0);
    chassisHolder.add(axleF, axleR);
    axleMeshes.push(axleF, axleR);

    // 4 machined wheel-well shrouds
    const wellMat = new THREE.MeshStandardMaterial({ color: 0x15181f, metalness: 0.4, roughness: 0.65 });
    const wellGeo = new THREE.BoxGeometry(0.56, 0.22, 0.26);
    for (const wx of [-0.96, 0.96]) {
      for (const wz of [-0.52, 0.52]) {
        const wMesh = new THREE.Mesh(wellGeo, wellMat);
        wMesh.position.set(wx, 0.095, wz);
        chassisHolder.add(wMesh);
      }
    }

    // Internal bay cells (Deck 0 & Deck 1)
    const cellBoxGeo = new THREE.BoxGeometry(BAY_GRID.cellX * 0.94, BAY_GRID.cellY * 0.94, BAY_GRID.cellZ * 0.94);
    const cellFloorGeo = new THREE.PlaneGeometry(BAY_GRID.cellX * 0.88, BAY_GRID.cellZ * 0.88);
    cellFloorGeo.rotateX(-Math.PI * 0.5);
    const cellEdgeGeo = new THREE.EdgesGeometry(cellBoxGeo);

    for (let iy = 0; iy < BAY_GRID.ny; iy++) {
      for (let ix = 0; ix < BAY_GRID.nx; ix++) {
        for (let iz = 0; iz < BAY_GRID.nz; iz++) {
          if (!isBayCellValid(ix, iy, iz)) continue;
          const pos = cellToLocalCenter(ix, iy, iz);
          if (iy === 0) {
            const pad = new THREE.Mesh(cellFloorGeo, new THREE.MeshBasicMaterial({ color: 0x3b4252, transparent: true, opacity: 0.42 }));
            pad.position.set(pos.x, pos.y - BAY_GRID.cellY * 0.46, pos.z);
            bayGridHolder.add(pad);
          }
          const outline = new THREE.LineSegments(
            cellEdgeGeo,
            new THREE.LineBasicMaterial({ color: iy === 0 ? 0x64748b : 0x38bdf8, transparent: true, opacity: iy === 0 ? 0.34 : 0.14 })
          );
          outline.position.set(pos.x, pos.y, pos.z);
          outline.userData.iy = iy;
          bayGridHolder.add(outline);
          bayCellOutlines.push(outline);

          const hit = new THREE.Mesh(cellBoxGeo, new THREE.MeshBasicMaterial({ visible: false }));
          hit.position.set(pos.x, pos.y, pos.z);
          hit.userData.cell = { ix, iy, iz };
          bayGridHolder.add(hit);
          bayPickTargets.push(hit);
        }
      }
    }

    // Phase 3 clickable 3D Hardpoint Nodes on the car body
    const nodeGeo = new THREE.SphereGeometry(0.062, 16, 16);
    const ringGeo = new THREE.RingGeometry(0.082, 0.106, 24);
    for (const [mountId, hp] of Object.entries(EXTERNAL_HARDPOINTS)) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.82 });
      const node = new THREE.Mesh(nodeGeo, mat);
      node.position.set(hp.pos[0], hp.pos[1], hp.pos[2]);
      node.userData.mountId = mountId;

      const halo = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.65 })
      );
      halo.rotation.x = -Math.PI * 0.5;
      node.add(halo);

      hardpointNodesHolder.add(node);
      hardpointPickMeshes.push(node);
    }
    hardpointNodesHolder.visible = false;
  }
  buildChassisTubAndBay();

  // --- Workbench State ---
  const wb = {
    open: false,
    slot: 0,
    onlySlot: null,
    readOnly: false,
    build: null,
    dirty: false,
    undoStack: [],
    studioTab: 'bay',       // 'bay' | 'axles' | 'externals'
    selectedPart: 'tungsten',
    selectedWheel: 1,       // default FR (dominant rail-rider wheel)
    selectedMount: 'side_l',
    partRot: 0,
    symmetry: true,
    layerMode: 'auto',
    viewMode: 'open',
    hoverCell: null,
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
    // Unified Bench Test Rig State ('drop' | 'spin' | 'rail')
    benchTestMode: 'drop',
    dropTest: {
      active: false, phase: 'idle', time: 0, y: 0, vy: 0, pitch: 0, vpitch: 0, roll: 0, vroll: 0,
      peakReboundMm: 0, settleMs: 0, firstHitTime: -1, dampers: [], samples: [], prevSamples: [], prevPeakMm: null,
    },
    spinTest: {
      active: false, wheelIdx: 1, time: 0, rpm: 0, omega: 0, decayRate: 0.15, predictedSec: 8,
      samples: [], prevSamples: [], prevSec: null,
    },
    railTest: {
      active: false, time: 0, zPos: 0, vz: 0, bounces: 0, speedLossPct: 0,
      samples: [], prevSamples: [],
    },
    placedMeshMap: new Map(),
  };

  // --- Load Car Shell & Phase 2 Adjustable 4-Wheel Assemblies ---
  function loadCarVisual(slotIdx) {
    shellHolder.clear();
    shellOriginalMats.clear();
    // Keep wheelSelectRing while clearing old wheels
    wheelsHolder.clear();
    wheelsHolder.add(wheelSelectRing);
    wheelRootGroups = [];
    wheelSpinGroups = [];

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

    bodyGroup.traverse((n) => {
      if (n.isMesh && n.material) {
        n.castShadow = true;
        n.receiveShadow = true;
        const orig = Array.isArray(n.material) ? n.material.map((m) => m.clone()) : n.material.clone();
        shellOriginalMats.set(n, orig);
      }
    });
    shellHolder.add(bodyGroup);

    const wSpec = WHEELS[cfg?.wheel] || WHEELS.standard;
    const wR = wSpec.radius * 1.15;
    const wW = Math.min(0.24, wSpec.width * 1.65);
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.72, metalness: 0.08 });
    const rimMat = new THREE.MeshPhysicalMaterial({ color: wSpec.rimColor || 0xd7dce4, metalness: 0.85, roughness: 0.22 });
    const spokeMat = new THREE.MeshStandardMaterial({ color: 0xdc0a0a, metalness: 0.3, roughness: 0.4 });
    const tireGeo = new THREE.CylinderGeometry(wR, wR, wW, 24);
    tireGeo.rotateX(Math.PI * 0.5);
    const rimGeo = new THREE.CylinderGeometry(wR * 0.62, wR * 0.62, wW * 1.03, 18);
    rimGeo.rotateX(Math.PI * 0.5);
    // Crisp radial index stripe so you can literally SEE wheel rotation speed during the Spin-Down Test!
    const stripeGeo = new THREE.BoxGeometry(wR * 1.45, 0.022, wW * 1.06);

    const wCoords = [
      [ 1.00, 0.01, -0.66], // 0: FL
      [ 1.00, 0.01,  0.66], // 1: FR
      [-1.00, 0.01, -0.66], // 2: RL
      [-1.00, 0.01,  0.66], // 3: RR
    ];
    wCoords.forEach(([wx, wy, wz], idx) => {
      const root = new THREE.Group();
      root.position.set(wx, wy, wz);
      root.userData.basePos = new THREE.Vector3(wx, wy, wz);
      root.userData.wheelIdx = idx;

      const spin = new THREE.Group();
      const tMesh = new THREE.Mesh(tireGeo, tireMat);
      tMesh.castShadow = true;
      tMesh.userData.wheelIdx = idx;
      const rMesh = new THREE.Mesh(rimGeo, rimMat);
      rMesh.userData.wheelIdx = idx;
      const stripe = new THREE.Mesh(stripeGeo, spokeMat);
      stripe.userData.wheelIdx = idx;
      spin.add(tMesh, rMesh, stripe);
      root.add(spin);

      wheelsHolder.add(root);
      wheelRootGroups.push(root);
      wheelSpinGroups.push(spin);
    });

    carPivot.userData.restY = wR - 0.01;
    carPivot.position.y = carPivot.userData.restY;
    syncUndercarriage3DVisuals();
  }

  /**
   * Applies live Phase 2 3D transformations: Toe steer, Camber cant, 3-Wheel Lift,
   * Lathe Tread Width & Diameter scaling, and Mirror-Chrome Axle Polish!
   */
  function syncUndercarriage3DVisuals() {
    if (!wb.build || wheelRootGroups.length < 4) return;
    const uc = wb.build.undercarriage;

    // Update steel axle mirror polish visually!
    const pFrac = (uc.polish || 0) / 100;
    const axleColor = new THREE.Color().lerpColors(new THREE.Color(0x636a75), new THREE.Color(0xf8fafc), pFrac);
    for (const ax of axleMeshes) {
      ax.material.color.copy(axleColor);
      ax.material.roughness = 0.68 - pFrac * 0.60;
      ax.material.metalness = 0.62 + pFrac * 0.36;
      ax.material.clearcoat = pFrac * 0.9;
    }

    for (let i = 0; i < 4; i++) {
      const wg = wheelRootGroups[i];
      const w = uc.wheels[i];
      const base = wg.userData.basePos;
      // 3-Wheel Lift visually raises wheel into chassis (+Y)
      const liftY = (w.liftMm / 22.1) * 1.45;
      wg.position.set(base.x, base.y + liftY, base.z);
      // Exaggerate toe/camber slightly (1.8x) on workbench so 1.5° rail-riding & 3° cant are visually crisp!
      const side = i % 2 === 0 ? -1 : 1;
      wg.rotation.set(
        side * ((w.camberDeg * Math.PI) / 180) * 1.8,
        -((w.toeDeg * Math.PI) / 180) * 2.2,
        0
      );
      // Lathe diameter & tread width scaling
      const ds = w.diameterScale || 1.0;
      const tw = w.treadWidth || 1.0;
      wg.scale.set(ds, ds, tw);
    }

    // Position red selection ring on selected wheel when in Axles tab
    if (wb.studioTab === 'axles' && wheelRootGroups[wb.selectedWheel]) {
      const sel = wheelRootGroups[wb.selectedWheel];
      wheelSelectRing.visible = true;
      wheelSelectRing.position.copy(sel.position);
      wheelSelectRing.position.z += (wb.selectedWheel % 2 === 0 ? -0.15 : 0.15);
    } else {
      wheelSelectRing.visible = false;
    }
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

  function rebuildPlacedPartsAndExternals() {
    placedPartsHolder.clear();
    wb.placedMeshMap.clear();
    for (const part of wb.build.parts) {
      const mesh = createPartMesh(part, false, true);
      placedPartsHolder.add(mesh);
      wb.placedMeshMap.set(part.id, mesh);
    }

    externalsHolder.clear();
    const installedMounts = new Set();
    for (const ext of wb.build.externals || []) {
      installedMounts.add(ext.mountId);
      const m = buildExternalPartMesh(ext, { showSpringHousing: true, previewOpen: true });
      if (m) externalsHolder.add(m);
    }

    // Update Phase 3 hardpoint node indicator colors (green = installed, red = selected, blue = available)
    for (const node of hardpointPickMeshes) {
      const mid = node.userData.mountId;
      const isSel = mid === wb.selectedMount;
      const isInst = installedMounts.has(mid);
      node.material.color.setHex(isSel ? 0xdc0a0a : isInst ? 0x10b981 : 0x38bdf8);
      const scNode = isSel ? 1.38 : 1.0;
      node.scale.set(scNode, scNode, scNode);
    }

    syncUndercarriage3DVisuals();
    updateTelemetryAndViz();
  }

  function updateGhostPreview() {
    ghostHolder.clear();
    if (!wb.open || wb.readOnly || wb.dropTest.active || wb.studioTab !== 'bay') return;
    if (wb.selectedPart === 'erase' || !wb.hoverCell) return;

    const { ix, iy, iz } = wb.hoverCell;
    const primary = { id: '__g1', type: wb.selectedPart, ix, iy, iz, rot: wb.partRot };
    const check1 = canPlacePart(wb.build.parts, primary, null, wb.build.externals);
    ghostHolder.add(createPartMesh(primary, true, check1.ok));

    if (wb.symmetry) {
      const mir = getMirroredPart(primary);
      if (mir) {
        const tempList = check1.ok ? [...wb.build.parts, primary] : wb.build.parts;
        const check2 = canPlacePart(tempList, mir, null, wb.build.externals);
        ghostHolder.add(createPartMesh(mir, true, check1.ok && check2.ok));
      }
    }
  }

  function updateBayOutlineVisibility() {
    const showBay = wb.studioTab === 'bay' && (wb.viewMode === 'open' || wb.viewMode === 'xray');
    bayGridHolder.visible = showBay && !wb.dropTest.active;
    hardpointNodesHolder.visible = wb.studioTab === 'externals' && !wb.dropTest.active;
    const isDamper = wb.selectedPart === 'damper';
    for (const o of bayCellOutlines) {
      const iy = o.userData.iy;
      if (iy === 0) o.material.opacity = wb.layerMode === '1' ? 0.14 : 0.34;
      else o.material.opacity = (wb.layerMode === '1' || isDamper) ? 0.42 : 0.14;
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
  const elCraftStat = $('wb-craft-stat');
  const elToast = $('wb-toast');
  const elScopeCanvas = $('wb-scope-canvas');
  const elDropStat = $('wb-drop-stat');
  const elCarTabs = $('wb-car-tabs');
  const elBenchTestBtn = $('wb-btn-drop');

  let toastTimer = null;
  function showToast(msg, tone = '') {
    if (!elToast) return;
    elToast.textContent = msg;
    elToast.className = 'wb-toast show' + (tone ? ' ' + tone : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => elToast.classList.remove('show'), 2400);
  }

  function updateTelemetryAndViz() {
    if (!wb.build) return;
    const phys = computeBuildPhysics(wb.build);

    comOrb.position.set(phys.com.x, phys.com.y, phys.com.z);
    comRing.position.set(phys.com.x, 0.006 - (carPivot.userData.restY || 0.17), phys.com.z);
    comDropLine.geometry.setFromPoints([
      new THREE.Vector3(phys.com.x, phys.com.y, phys.com.z),
      new THREE.Vector3(phys.com.x, 0.006 - (carPivot.userData.restY || 0.17), phys.com.z),
    ]);

    const sx = THREE.MathUtils.clamp(Math.sqrt(phys.inertia.iy / Math.max(1, phys.totalGrams)) * 1.15, 0.55, 1.35);
    const sz = THREE.MathUtils.clamp(Math.sqrt(phys.inertia.ix / Math.max(1, phys.totalGrams)) * 1.45, 0.35, 0.80);
    const sy = THREE.MathUtils.clamp(Math.sqrt(phys.inertia.iz / Math.max(1, phys.totalGrams)) * 0.46, 0.24, 0.52);
    inertiaEllipsoid.position.set(phys.com.x, phys.com.y, phys.com.z);
    inertiaEllipsoid.scale.set(sx, sy, sz);
    physicsVizHolder.visible = wb.viewMode === 'xray' || (wb.viewMode === 'open' && wb.studioTab === 'bay');
    inertiaEllipsoid.visible = wb.viewMode === 'xray';

    if (elWeightVal) elWeightVal.textContent = phys.totalGrams.toFixed(1);
    if (elWeightCap) elWeightCap.textContent = phys.rulesMode === 'sandbox' ? 'g · 沙盒不限重' : `/ ${REGULATION_MAX_GRAMS.toFixed(0)} g`;
    if (elWeightBar) {
      elWeightBar.style.width = `${Math.min(100, (phys.totalGrams / REGULATION_MAX_GRAMS) * 100).toFixed(1)}%`;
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
      const tags = [];
      if (phys.damperCount > 0) tags.push(`制震×${phys.damperCount}`);
      if (phys.totalRollerCount > 0) tags.push(`导轮×${phys.totalRollerCount}`);
      if (phys.paddleCount > 0) tags.push(`弹簧门×${phys.paddleCount}`);
      if (phys.magnetStrength > 0) tags.push('钕磁');
      if (phys.slopeBrakeSpec) tags.push('刹车');
      if (phys.dryIceCount > 0) tags.push('干冰');
      elDamperStat.textContent = tags.length ? tags.join(' · ') : '纯静态底盘';
    }
    if (elCraftStat) {
      const wMode = phys.groundedWheelCount <= 3 ? '三轮减阻' : '四轮着地';
      const steerTxt = Math.abs(phys.railSteerDeg) >= 0.4
        ? (phys.railSteerDeg > 0 ? `右贴轨 ${phys.railSteerDeg.toFixed(1)}°` : `左贴轨 ${Math.abs(phys.railSteerDeg).toFixed(1)}°`)
        : '直行';
      elCraftStat.textContent = `${wMode} · ${steerTxt} · 滚阻 ${(phys.avgRollDragMult * 100).toFixed(0)}%`;
    }
  }

  // --- Studio Tab Switching (Bay / Axles / Externals) ---
  function setStudioTab(tab) {
    wb.studioTab = tab;
    document.querySelectorAll('#wb-studio-tabs button').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tab);
    });
    $('wb-pane-bay')?.classList.toggle('hidden', tab !== 'bay');
    $('wb-pane-axles')?.classList.toggle('hidden', tab !== 'axles');
    $('wb-pane-externals')?.classList.toggle('hidden', tab !== 'externals');

    if (tab === 'bay') {
      setViewMode('open');
      setBenchTestMode('drop');
    } else if (tab === 'axles') {
      setViewMode('flipped');
      setBenchTestMode('spin');
      syncAxlesPanelUI();
    } else if (tab === 'externals') {
      const isUnder = wb.selectedMount.startsWith('under_');
      setViewMode(isUnder ? 'flipped' : 'assembled');
      syncExternalInspectorUI();
    }
    syncUndercarriage3DVisuals();
    updateBayOutlineVisibility();
    ghostHolder.clear();
  }

  function setViewMode(mode) {
    wb.viewMode = mode;
    if (wb.dropTest.active) stopAllTests();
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
      wb.targetCamPitch = 0.62;
      wb.targetCamDist = 4.45;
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
  }

  // --- Phase 2: Axles & Wheel Lathe Panel UI Sync ---
  function syncAxlesPanelUI() {
    if (!wb.build) return;
    const uc = wb.build.undercarriage;
    const idx = wb.selectedWheel;
    const w = uc.wheels[idx];
    const isFront = idx < 2;
    const wPhys = computeWheelCraftPhysics(uc, idx);

    document.querySelectorAll('#wb-wheel-pills button').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.widx) === idx);
    });

    const slToe = $('wb-sl-toe');
    const slCamber = $('wb-sl-camber');
    const slLift = $('wb-sl-lift');
    const slTread = $('wb-sl-tread');
    const slDiam = $('wb-sl-diam');

    if (slToe) { slToe.value = w.toeDeg; slToe.disabled = !isFront; }
    if ($('wb-val-toe')) $('wb-val-toe').textContent = isFront ? `${w.toeDeg >= 0 ? '+' : ''}${w.toeDeg.toFixed(1)}°` : '仅前轮';
    if (slCamber) slCamber.value = w.camberDeg;
    if ($('wb-val-camber')) $('wb-val-camber').textContent = `${w.camberDeg >= 0 ? '+' : ''}${w.camberDeg.toFixed(1)}°`;
    if (slLift) { slLift.value = w.liftMm; slLift.disabled = !isFront; }
    if ($('wb-val-lift')) $('wb-val-lift').textContent = isFront ? (w.liftMm >= 0.85 ? `${w.liftMm.toFixed(1)}mm (悬空)` : `${w.liftMm.toFixed(1)}mm`) : '仅前轮';
    if (slTread) slTread.value = Math.round(w.treadWidth * 100);
    if ($('wb-val-tread')) $('wb-val-tread').textContent = `${Math.round(w.treadWidth * 100)}%`;
    if (slDiam) slDiam.value = Math.round(w.diameterScale * 100);
    if ($('wb-val-diam')) $('wb-val-diam').textContent = `${Math.round(w.diameterScale * 100)}%`;

    if ($('wb-polish-val')) $('wb-polish-val').textContent = `${uc.polish}%`;
    if ($('wb-wheel-spin-est')) $('wb-wheel-spin-est').textContent = `预估空转 ${wPhys.freeSpinSec.toFixed(1)}s`;
    document.querySelectorAll('#wb-lube-seg button').forEach((b) => {
      b.classList.toggle('active', b.dataset.lube === uc.lube);
    });
    syncUndercarriage3DVisuals();
  }

  function mutateWheel(updater) {
    if (!wb.build || wb.readOnly) return;
    const uc = wb.build.undercarriage;
    const idx = wb.selectedWheel;
    updater(uc.wheels[idx], idx, false);
    // Optional mirror symmetry for camber / tread / diameter (NEVER mirror 3-wheel lift or rail-riding toe!)
    if (wb.symmetry) {
      const peer = idx % 2 === 0 ? idx + 1 : idx - 1;
      updater(uc.wheels[peer], peer, true);
    }
    wb.dirty = true;
    syncAxlesPanelUI();
    updateTelemetryAndViz();
  }

  // --- Phase 3: External Fabrication Inspector UI ---
  function getInstalledExternal(mountId) {
    return (wb.build?.externals || []).find((e) => e.mountId === mountId) || null;
  }

  function syncExternalInspectorUI() {
    if (!wb.build) return;
    const mountId = wb.selectedMount;
    const hp = EXTERNAL_HARDPOINTS[mountId];
    const ext = getInstalledExternal(mountId);

    document.querySelectorAll('#wb-mount-chips button').forEach((b) => {
      const mid = b.dataset.mount;
      b.classList.toggle('active', mid === mountId);
      b.classList.toggle('installed', !!getInstalledExternal(mid));
    });

    const titleEl = $('wb-ext-title');
    const descEl = $('wb-ext-desc');
    const toggleBtn = $('wb-ext-toggle');
    const fieldsEl = $('wb-ext-fields');
    if (!titleEl || !fieldsEl) return;

    titleEl.textContent = hp ? hp.name : mountId;
    if (descEl) descEl.textContent = hp ? hp.desc : '';
    if (toggleBtn) {
      toggleBtn.textContent = ext ? '拆除该件' : '安装结构件';
      toggleBtn.classList.toggle('remove', !!ext);
    }

    if (!ext) {
      fieldsEl.innerHTML = '<div class="wb-ext-empty">点击「安装结构件」即可在此硬点现场手工打磨成形</div>';
      return;
    }

    // Build clean contextual fabrication controls for the exact part type!
    let html = '';
    if (ext.type === 'spring_paddle') {
      html = `
        <div class="wb-ext-group">
          <span>叶片材质</span>
          <div class="wb-mini-seg" data-ef="material">
            <button type="button" data-v="pc" class="${ext.material === 'pc' ? 'active' : ''}">PC塑料片</button>
            <button type="button" data-v="carbon" class="${ext.material === 'carbon' ? 'active' : ''}">干碳纤</button>
            <button type="button" data-v="ptfe" class="${ext.material === 'ptfe' ? 'active' : ''}">PTFE滑片</button>
          </div>
        </div>
        <div class="wb-ext-group">
          <span>触发机构</span>
          <div class="wb-mini-seg" data-ef="trigger">
            <button type="button" data-v="draft" class="${ext.trigger === 'draft' ? 'active' : ''}">尾流弹开</button>
            <button type="button" data-v="contact" class="${ext.trigger === 'contact' ? 'active' : ''}">碰撞反推</button>
            <button type="button" data-v="timed" class="${ext.trigger === 'timed' ? 'active' : ''}">2.5s弹射</button>
          </div>
        </div>
        <div class="wb-ext-group">
          <span>弹簧规格</span>
          <div class="wb-mini-seg" data-ef="preload">
            <button type="button" data-v="1" class="${ext.preload === 1 ? 'active' : ''}">轻弹(1格)</button>
            <button type="button" data-v="2" class="${ext.preload === 2 ? 'active' : ''}">标准(1格)</button>
            <button type="button" data-v="3" class="${ext.preload === 3 ? 'active' : ''}">重弹(占2格)</button>
          </div>
        </div>
        <label class="wb-ext-sl"><span>叶片长度 <b>${Math.round(ext.length * 100)}mm</b></span><input type="range" data-er="length" min="0.35" max="0.85" step="0.02" value="${ext.length}" /></label>
        <label class="wb-ext-sl"><span>展开角度 <b>${ext.angleDeg}°</b></span><input type="range" data-er="angleDeg" min="18" max="52" step="2" value="${ext.angleDeg}" /></label>
      `;
    } else if (ext.type === 'guide_roller') {
      html = `
        <div class="wb-ext-group">
          <span>导轮材质</span>
          <div class="wb-mini-seg" data-ef="material">
            <button type="button" data-v="alu13" class="${ext.material === 'alu13' ? 'active' : ''}">13mm铝轴承</button>
            <button type="button" data-v="ring19" class="${ext.material === 'ring19' ? 'active' : ''}">19mm轻塑环</button>
            <button type="button" data-v="ptfe" class="${ext.material === 'ptfe' ? 'active' : ''}">PTFE侧滑片</button>
          </div>
        </div>
        <label class="wb-ext-sl"><span>下倾角 Downthrust <b>${ext.downthrustDeg.toFixed(1)}°</b></span><input type="range" data-er="downthrustDeg" min="-2" max="10" step="0.5" value="${ext.downthrustDeg}" /></label>
        <label class="wb-ext-sl"><span>外伸距离 <b>${ext.offsetMm.toFixed(1)}mm</b></span><input type="range" data-er="offsetMm" min="0.5" max="3.0" step="0.1" value="${ext.offsetMm}" /></label>
      `;
    } else if (ext.type === 'aero_blade') {
      html = `
        <div class="wb-ext-group">
          <span>板材</span>
          <div class="wb-mini-seg" data-ef="material">
            <button type="button" data-v="pc" class="${ext.material === 'pc' ? 'active' : ''}">透明PC片</button>
            <button type="button" data-v="carbon" class="${ext.material === 'carbon' ? 'active' : ''}">干碳纤维板</button>
          </div>
        </div>
        <label class="wb-ext-sl"><span>弯折攻角 <b>${ext.aoaDeg}°</b></span><input type="range" data-er="aoaDeg" min="0" max="35" step="1" value="${ext.aoaDeg}" /></label>
        <label class="wb-ext-sl"><span>翼展 <b>${Math.round(ext.span * 100)}%</b></span><input type="range" data-er="span" min="0.55" max="1.18" step="0.03" value="${ext.span}" /></label>
        <label class="wb-ext-sl"><span>弦长 <b>${Math.round(ext.chord * 100)}%</b></span><input type="range" data-er="chord" min="0.18" max="0.48" step="0.02" value="${ext.chord}" /></label>
      `;
    } else if (ext.type === 'under_magnet') {
      html = `
        <div class="wb-ext-group">
          <span>钕磁数量</span>
          <div class="wb-mini-seg" data-ef="count">
            <button type="button" data-v="1" class="${ext.count === 1 ? 'active' : ''}">1 枚</button>
            <button type="button" data-v="2" class="${ext.count === 2 ? 'active' : ''}">2 枚</button>
            <button type="button" data-v="3" class="${ext.count === 3 ? 'active' : ''}">3 枚</button>
          </div>
        </div>
        <label class="wb-ext-sl"><span>离地磁隙 <b>${ext.gapMm.toFixed(1)}mm</b></span><input type="range" data-er="gapMm" min="1.0" max="4.0" step="0.2" value="${ext.gapMm}" /></label>
      `;
    } else if (ext.type === 'slope_brake') {
      html = `
        <div class="wb-ext-group">
          <span>海绵硬度</span>
          <div class="wb-mini-seg" data-ef="material">
            <button type="button" data-v="mild" class="${ext.material === 'mild' ? 'active' : ''}">蓝软海绵</button>
            <button type="button" data-v="hard" class="${ext.material === 'hard' ? 'active' : ''}">深灰硬海绵</button>
          </div>
        </div>
        <label class="wb-ext-sl"><span>离地高度 <b>${ext.gapMm.toFixed(1)}mm</b></span><input type="range" data-er="gapMm" min="1.0" max="3.5" step="0.1" value="${ext.gapMm}" /></label>
        <label class="wb-ext-sl"><span>条宽 <b>${Math.round(ext.width * 100)}%</b></span><input type="range" data-er="width" min="0.50" max="1.10" step="0.05" value="${ext.width}" /></label>
      `;
    }
    fieldsEl.innerHTML = html;

    // Bind dynamic button groups & range sliders
    fieldsEl.querySelectorAll('[data-ef]').forEach((grp) => {
      const field = grp.dataset.ef;
      grp.querySelectorAll('button').forEach((btn) => {
        btn.onclick = () => {
          const raw = btn.dataset.v;
          const val = (field === 'preload' || field === 'count') ? Number(raw) : raw;
          updateExternalProp(mountId, field, val);
        };
      });
    });
    fieldsEl.querySelectorAll('input[data-er]').forEach((inp) => {
      const field = inp.dataset.er;
      inp.oninput = () => updateExternalProp(mountId, field, Number(inp.value), false);
    });
  }

  function updateExternalProp(mountId, field, val, playSound = true) {
    if (wb.readOnly) return;
    const ext = getInstalledExternal(mountId);
    if (!ext) return;

    // If increasing Spring Paddle preload to 3 (occupies 2 internal bay cells!), validate real bay clearance!
    if (ext.type === 'spring_paddle' && field === 'preload') {
      const testExt = { ...ext, preload: val };
      const check = canMountExternal(wb.build, testExt);
      if (!check.ok) {
        audio.play('error');
        showToast(check.reason, 'warn');
        return;
      }
    }

    ext[field] = val;
    const hp = EXTERNAL_HARDPOINTS[mountId];
    if (wb.symmetry && hp?.mirror) {
      const mirExt = getInstalledExternal(hp.mirror);
      if (mirExt) {
        const testMir = { ...mirExt, [field]: val };
        if (field !== 'preload' || canMountExternal(wb.build, testMir).ok) {
          mirExt[field] = val;
        }
      }
    }
    wb.dirty = true;
    rebuildPlacedPartsAndExternals();
    syncExternalInspectorUI();
    if (playSound) audio.play('click');
  }

  function toggleExternalMount(mountId) {
    if (wb.readOnly) { showToast('联机比赛中不可改装', 'warn'); return; }
    const hp = EXTERNAL_HARDPOINTS[mountId];
    if (!hp) return;
    const existing = getInstalledExternal(mountId);

    if (existing) {
      commitBuildMutation(() => {
        wb.build.externals = (wb.build.externals || []).filter((e) => {
          if (e.mountId === mountId) return false;
          if (wb.symmetry && hp.mirror && e.mountId === hp.mirror) return false;
          return true;
        });
        return true;
      }, `已拆除 ${hp.name}`);
      audio.play('remove');
    } else {
      const cand = createDefaultExternalForMount(mountId);
      const check = canMountExternal(wb.build, cand);
      if (!check.ok) {
        audio.play('error');
        showToast(check.reason, 'warn');
        return;
      }
      const toAdd = [cand];
      if (wb.symmetry && hp.mirror && !getInstalledExternal(hp.mirror)) {
        const mir = createDefaultExternalForMount(hp.mirror);
        if (canMountExternal(wb.build, mir).ok) toAdd.push(mir);
      }
      commitBuildMutation(() => {
        wb.build.externals = [...(wb.build.externals || []), ...toAdd];
        return true;
      }, `已安装 ${hp.name}`);
      audio.play('place', 'ext');
    }
    syncExternalInspectorUI();
  }

  // --- UNIFIED BENCH TEST RIGS (Drop / Spin-Down / Rail-Alignment) ---
  function setBenchTestMode(mode) {
    wb.benchTestMode = mode;
    stopAllTests();
    document.querySelectorAll('#wb-test-seg button').forEach((b) => {
      b.classList.toggle('active', b.dataset.test === mode);
    });
    if (elBenchTestBtn) {
      elBenchTestBtn.textContent = mode === 'drop' ? '15cm 跌落' : mode === 'spin' ? '拨轮空转' : '微坡贴轨';
    }
    if (elDropStat) {
      elDropStat.textContent = mode === 'drop'
        ? '点击实测：直观对比制震块落地吸震曲线'
        : mode === 'spin'
          ? '点击实测：拨动所选车轮测试抛光与石墨空转时长'
          : '点击实测：观察微坡直道贴轨走线与撞墙次数';
    }
    drawOscilloscope();
  }

  function stopAllTests() {
    wb.dropTest.active = false;
    wb.dropTest.phase = 'idle';
    wb.spinTest.active = false;
    wb.railTest.active = false;
    carPivot.position.y = carPivot.userData.restY || 0.17;
    carPivot.rotation.set(0, 0, 0);
    for (const grp of wb.placedMeshMap.values()) {
      if (grp.userData.sliderMesh) grp.userData.sliderMesh.position.y = -0.04;
    }
    applyShellVisualMode(wb.viewMode);
    updateBayOutlineVisibility();
  }

  function startActiveBenchTest() {
    if (wb.benchTestMode === 'drop') startDropTest();
    else if (wb.benchTestMode === 'spin') startSpinTest();
    else startRailTest();
  }

  function startDropTest() {
    if (!wb.open || !wb.build) return;
    stopAllTests();
    const phys = computeBuildPhysics(wb.build);
    const d = wb.dropTest;
    if (d.samples.length > 10) {
      d.prevSamples = d.samples.slice();
      d.prevPeakMm = d.peakReboundMm;
    }
    d.active = true; d.phase = 'lift'; d.time = 0;
    d.y = 0; d.vy = 0; d.pitch = 0; d.vpitch = 0; d.roll = 0; d.vroll = 0;
    d.peakReboundMm = 0; d.settleMs = 0; d.firstHitTime = -1; d.samples = [];
    d.dampers = phys.resolvedParts.filter((p) => p.type === 'damper').map((p) => ({
      id: p.id, x: p.x - phys.com.x, z: p.z - phys.com.z,
      mass: p.sliderGrams, stroke: p.stroke, zRel: -p.stroke * 0.9, vRel: 0,
    }));
    d.totalGrams = phys.totalGrams; d.comX = phys.com.x; d.comZ = phys.com.z;
    d.inertiaIz = phys.inertia.iz; d.inertiaIx = phys.inertia.ix;

    wb.targetShellLift = 0; wb.targetFlipAngle = 0;
    wb.targetCamYaw = -0.22; wb.targetCamPitch = 0.20; wb.targetCamDist = 4.45;
    applyShellVisualMode('xray');
    updateBayOutlineVisibility();
    ghostHolder.clear();
    audio.play('click');
    if (elDropStat) elDropStat.textContent = '抬升至 15cm 释放中...';
  }

  function startSpinTest() {
    if (!wb.open || !wb.build) return;
    stopAllTests();
    const wIdx = wb.selectedWheel;
    const wPhys = computeWheelCraftPhysics(wb.build.undercarriage, wIdx);
    const st = wb.spinTest;
    if (st.samples.length > 8) {
      st.prevSamples = st.samples.slice();
      st.prevSec = st.predictedSec;
    }
    st.active = true;
    st.wheelIdx = wIdx;
    st.time = 0;
    st.rpm = 1800;
    st.omega = 42.0; // lively visual spin rad/s
    st.predictedSec = wPhys.freeSpinSec;
    // Compress 26s real spin-down smoothly onto a 3.0s bench oscilloscope sweep!
    st.decayRate = 1800 / Math.max(3.0, wPhys.freeSpinSec);
    st.samples = [{ t: 0, rpm: 1800 }];

    if (wb.viewMode !== 'flipped') setViewMode('flipped');
    audio.play('spin');
    if (elDropStat) elDropStat.textContent = `${WHEEL_SLOTS[wIdx].label} 拨轮测转中...`;
  }

  function startRailTest() {
    if (!wb.open || !wb.build) return;
    stopAllTests();
    const phys = computeBuildPhysics(wb.build);
    const rt = wb.railTest;
    if (rt.samples.length > 8) rt.prevSamples = rt.samples.slice();
    rt.active = true;
    rt.time = 0;
    rt.zPos = 0.0; // -1 (left wall) .. +1 (right wall)
    // Slight realistic starting perturbation; if railSteerDeg is tuned (~1.5..2.2°), it cleanly guides to one wall!
    rt.vz = Math.abs(phys.railSteerDeg) < 0.35 ? 1.15 : 0.15;
    rt.steerAccel = phys.railSteerDeg * 1.45;
    rt.hasRoller = phys.totalRollerCount > 0;
    rt.bounces = 0;
    rt.speedLossPct = 0;
    rt.samples = [{ t: 0, z: 0 }];
    audio.play('click');
    if (elDropStat) elDropStat.textContent = '微坡直道贴轨模拟中...';
  }

  function stepDropTest(dt) {
    const d = wb.dropTest;
    if (!d.active) return;
    const restY = carPivot.userData.restY || 0.17;
    const dropH = 1.25;

    if (d.phase === 'lift') {
      d.y = THREE.MathUtils.lerp(d.y, dropH, Math.min(1, dt * 11));
      carPivot.position.y = restY + d.y;
      carPivot.rotation.set(0, 0, 0);
      if (Math.abs(d.y - dropH) < 0.025) {
        d.y = dropH; d.vy = 0; d.phase = 'falling'; d.time = 0;
        d.vpitch = -d.comX * 0.45; d.vroll = d.comZ * 0.55;
      }
      return;
    }

    const subSteps = 4;
    const h = Math.min(0.025, dt) / subSteps;
    const g = 16.5;
    const chassisMass = Math.max(20, d.totalGrams - d.dampers.reduce((a, dm) => a + dm.mass, 0));

    for (let s = 0; s < subSteps; s++) {
      d.time += h;
      let fy = -chassisMass * g, tPitch = 0, tRoll = 0, anyHit = false;
      const wheelPts = [
        [ 1.00 - d.comX, -0.66 - d.comZ], [ 1.00 - d.comX,  0.66 - d.comZ],
        [-1.00 - d.comX, -0.66 - d.comZ], [-1.00 - d.comX,  0.66 - d.comZ],
      ];
      for (const [wx, wz] of wheelPts) {
        const wy = d.y - wx * d.pitch + wz * d.roll;
        const wvy = d.vy - wx * d.vpitch + wz * d.vroll;
        if (wy < 0) {
          anyHit = true;
          const k = 920 * (d.totalGrams / 70);
          const c = 14.5 * (d.totalGrams / 70);
          const fn = Math.max(0, k * (-wy) - c * wvy);
          fy += fn; tPitch += -wx * fn; tRoll += wz * fn;
        }
      }
      if (anyHit && d.firstHitTime < 0) {
        d.firstHitTime = d.time;
        audio.play('thud', Math.min(1, Math.abs(d.vy) / 6.5));
      }
      const ayChassis = fy / chassisMass;
      for (const dm of d.dampers) {
        const pinAy = ayChassis - dm.x * (tPitch / Math.max(10, d.inertiaIz)) + dm.z * (tRoll / Math.max(10, d.inertiaIx));
        dm.vRel += (-g - pinAy - dm.vRel * 1.4) * h;
        dm.zRel += dm.vRel * h;
        if (dm.zRel < -dm.stroke) {
          dm.zRel = -dm.stroke;
          if (dm.vRel < 0) {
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
      d.vy += (fy / chassisMass) * h; d.y += d.vy * h;
      d.vpitch += (tPitch / Math.max(18, d.inertiaIz * 1.6)) * h - d.vpitch * 1.8 * h; d.pitch += d.vpitch * h;
      d.vroll += (tRoll / Math.max(14, d.inertiaIx * 1.6)) * h - d.vroll * 1.8 * h; d.roll += d.vroll * h;
      if (d.firstHitTime > 0 && d.time > d.firstHitTime + 0.03) {
        const reboundMm = Math.max(0, d.y * 120);
        if (reboundMm > d.peakReboundMm) d.peakReboundMm = reboundMm;
      }
    }

    carPivot.position.y = restY + Math.max(-0.04, d.y);
    carPivot.rotation.set(d.roll, 0, -d.pitch);
    for (const dm of d.dampers) {
      const grp = wb.placedMeshMap.get(dm.id);
      if (grp && grp.userData.sliderMesh) grp.userData.sliderMesh.position.y = dm.zRel * 0.72;
    }

    d.samples.push({ t: d.time, yMm: Math.max(0, d.y * 120) });
    drawOscilloscope();

    const settled = d.firstHitTime > 0 && d.time > d.firstHitTime + 0.16 && Math.abs(d.y) < 0.018 && Math.abs(d.vy) < 0.14;
    if (settled && d.settleMs === 0) d.settleMs = Math.round((d.time - d.firstHitTime) * 1000);
    if (d.time >= 1.85 || (settled && d.time > d.firstHitTime + 0.45)) {
      if (d.settleMs === 0) d.settleMs = Math.round((d.time - Math.max(0, d.firstHitTime)) * 1000);
      stopAllTests();
      drawOscilloscope();
      if (elDropStat) {
        const deltaStr = d.prevPeakMm !== null
          ? ` (${(d.peakReboundMm - d.prevPeakMm) >= 0 ? '+' : ''}${(d.peakReboundMm - d.prevPeakMm).toFixed(1)}mm)`
          : '';
        elDropStat.textContent = `回弹峰值 ${d.peakReboundMm.toFixed(1)}mm · 稳定 ${d.settleMs}ms${deltaStr}`;
      }
    } else if (elDropStat && d.firstHitTime > 0) {
      elDropStat.textContent = `实测中 · 当前最大回弹 ${d.peakReboundMm.toFixed(1)} mm`;
    }
  }

  function stepSpinTest(dt) {
    const st = wb.spinTest;
    if (!st.active) return;
    // Time-compressed real spin-down: 1 real second = 8 simulated spin seconds so user sees full 26s curve in ~3.2s!
    const simDt = dt * 8.0;
    st.time += simDt;
    st.rpm = Math.max(0, st.rpm - st.decayRate * simDt * (0.72 + 0.56 * (st.rpm / 1800)));
    const spinGrp = wheelSpinGroups[st.wheelIdx];
    if (spinGrp) spinGrp.rotation.z -= (st.rpm / 1800) * 44 * dt;

    st.samples.push({ t: st.time, rpm: st.rpm });
    drawOscilloscope();

    if (st.rpm <= 8 || st.time >= 28.0) {
      st.active = false;
      const deltaStr = st.prevSec !== null
        ? ` (${(st.predictedSec - st.prevSec) >= 0 ? '+' : ''}${(st.predictedSec - st.prevSec).toFixed(1)}s)`
        : '';
      if (elDropStat) elDropStat.textContent = `空转停转 ${st.predictedSec.toFixed(1)}s${deltaStr}`;
    } else if (elDropStat) {
      elDropStat.textContent = `${WHEEL_SLOTS[st.wheelIdx].label} · ${Math.round(st.rpm)} RPM (${st.time.toFixed(1)}s)`;
    }
  }

  function stepRailTest(dt) {
    const rt = wb.railTest;
    if (!rt.active) return;
    rt.time += dt;
    const sub = 4;
    const h = dt / sub;
    for (let i = 0; i < sub; i++) {
      rt.vz += rt.steerAccel * h;
      rt.zPos += rt.vz * h;
      if (rt.zPos > 0.92) {
        rt.zPos = 0.92;
        if (Math.abs(rt.vz) > 0.48) {
          rt.bounces++;
          rt.speedLossPct += Math.abs(rt.vz) * (rt.hasRoller ? 0.55 : 1.35);
          rt.vz = -rt.vz * (rt.hasRoller ? 0.35 : 0.72);
          audio.play('clack');
        } else {
          rt.vz = 0;
          rt.speedLossPct += Math.abs(rt.steerAccel) * (rt.hasRoller ? 0.08 : 0.22) * h;
        }
      } else if (rt.zPos < -0.92) {
        rt.zPos = -0.92;
        if (Math.abs(rt.vz) > 0.48) {
          rt.bounces++;
          rt.speedLossPct += Math.abs(rt.vz) * (rt.hasRoller ? 0.55 : 1.35);
          rt.vz = -rt.vz * (rt.hasRoller ? 0.35 : 0.72);
          audio.play('clack');
        } else {
          rt.vz = 0;
          rt.speedLossPct += Math.abs(rt.steerAccel) * (rt.hasRoller ? 0.08 : 0.22) * h;
        }
      }
    }
    rt.samples.push({ t: rt.time, z: rt.zPos });
    drawOscilloscope();
    if (rt.time >= 2.2) {
      rt.active = false;
      const verdict = rt.bounces === 0 ? '丝滑贴轨零弹跳' : `打弹珠撞墙 ${rt.bounces} 次`;
      if (elDropStat) elDropStat.textContent = `${verdict} · 侧摩损速 ${rt.speedLossPct.toFixed(1)}%`;
    }
  }

  function drawOscilloscope() {
    if (!elScopeCanvas) return;
    const ctx = elScopeCanvas.getContext('2d');
    const w = elScopeCanvas.width;
    const h = elScopeCanvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(128,136,152,0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (wb.benchTestMode === 'rail') {
      // Draw left & right guardrail lines
      ctx.moveTo(0, 8); ctx.lineTo(w, 8);
      ctx.moveTo(0, h - 8); ctx.lineTo(w, h - 8);
      ctx.setLineDash([4, 4]);
      ctx.moveTo(0, h * 0.5); ctx.lineTo(w, h * 0.5);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.moveTo(0, h - 8); ctx.lineTo(w, h - 8);
      ctx.moveTo(0, h * 0.5); ctx.lineTo(w, h * 0.5);
      ctx.stroke();
    }

    const plotSeries = (arr, mapX, mapY, stroke, dashed = false) => {
      if (!arr || arr.length < 2) return;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = dashed ? 1.35 : 2.0;
      ctx.setLineDash(dashed ? [4, 3] : []);
      ctx.beginPath();
      arr.forEach((p, i) => {
        const x = mapX(p), y = mapY(p);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    };

    if (wb.benchTestMode === 'drop') {
      const mx = (p) => 6 + (p.t / 1.85) * (w - 12);
      const my = (p) => (h - 8) - (Math.min(155, p.yMm) / 155) * (h - 14);
      plotSeries(wb.dropTest.prevSamples, mx, my, 'rgba(130,140,158,0.48)', true);
      plotSeries(wb.dropTest.samples, mx, my, '#dc0a0a', false);
    } else if (wb.benchTestMode === 'spin') {
      const mx = (p) => 6 + (Math.min(28, p.t) / 28) * (w - 12);
      const my = (p) => (h - 8) - (Math.min(1850, p.rpm) / 1850) * (h - 14);
      plotSeries(wb.spinTest.prevSamples, mx, my, 'rgba(130,140,158,0.48)', true);
      plotSeries(wb.spinTest.samples, mx, my, '#0284c7', false);
    } else {
      const mx = (p) => 6 + (Math.min(2.2, p.t) / 2.2) * (w - 12);
      const my = (p) => h * 0.5 + (p.z / 1.0) * (h * 0.5 - 10);
      plotSeries(wb.railTest.prevSamples, mx, my, 'rgba(130,140,158,0.48)', true);
      plotSeries(wb.railTest.samples, mx, my, '#10b981', false);
    }
  }

  // --- Undo & Mutate ---
  function pushUndo() {
    wb.undoStack.push(cloneWorkbenchBuild(wb.build));
    if (wb.undoStack.length > 32) wb.undoStack.shift();
  }

  function commitBuildMutation(mutator, toastOk = '') {
    if (wb.readOnly) { showToast('联机比赛中不可改装', 'warn'); return false; }
    pushUndo();
    const ok = mutator();
    if (!ok) { wb.undoStack.pop(); return false; }
    wb.dirty = true;
    rebuildPlacedPartsAndExternals();
    updateGhostPreview();
    if (toastOk) showToast(toastOk);
    return true;
  }

  // --- Direct 3D Raycast Pointer Interaction across ALL 3 Studio Modes ---
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  let dragging = false, lastPtrX = 0, lastPtrY = 0, dragMoved = 0;

  function setPointerNdc(e) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  function pickCellUnderPointer(e) {
    setPointerNdc(e);
    raycaster.setFromCamera(pointerNdc, camera);

    const partMeshes = Array.from(wb.placedMeshMap.values());
    const partHits = raycaster.intersectObjects(partMeshes, true);
    let hitPartId = null;
    if (partHits.length > 0) {
      let cur = partHits[0].object;
      while (cur && !cur.userData.partId) cur = cur.parent;
      if (cur) hitPartId = cur.userData.partId;
    }
    if (wb.selectedPart === 'erase') return { cell: null, partId: hitPartId };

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
    for (const h of cellHits) {
      const c = h.object.userData.cell;
      const cand = { type: wb.selectedPart, ix: c.ix, iy: c.iy, iz: c.iz, rot: wb.partRot };
      if (canPlacePart(wb.build.parts, cand, null, wb.build.externals).ok) return { cell: c, partId: hitPartId };
    }
    return { cell: cellHits[0].object.userData.cell, partId: hitPartId };
  }

  function handle3DClick(e, isRightClick = false) {
    if (wb.dropTest.active) return;
    setPointerNdc(e);
    raycaster.setFromCamera(pointerNdc, camera);

    // Phase 2: Clicking directly on any of the 4 3D wheels selects that wheel!
    if (wb.studioTab === 'axles') {
      const wHits = raycaster.intersectObjects(wheelRootGroups, true);
      if (wHits.length > 0) {
        let cur = wHits[0].object;
        while (cur && cur.userData.wheelIdx === undefined) cur = cur.parent;
        if (cur && cur.userData.wheelIdx !== undefined) {
          wb.selectedWheel = cur.userData.wheelIdx;
          syncAxlesPanelUI();
          audio.play('click');
          showToast(`已选中 ${WHEEL_SLOTS[wb.selectedWheel].label}`);
        }
      }
      return;
    }

    // Phase 3: Clicking directly on any 3D hardpoint node selects (or right-click removes) it!
    if (wb.studioTab === 'externals') {
      const hpHits = raycaster.intersectObjects(hardpointPickMeshes, false);
      if (hpHits.length > 0) {
        const mid = hpHits[0].object.userData.mountId;
        if (mid) {
          wb.selectedMount = mid;
          if (isRightClick && getInstalledExternal(mid)) {
            toggleExternalMount(mid);
          } else {
            rebuildPlacedPartsAndExternals();
            syncExternalInspectorUI();
            audio.play('click');
            if (mid.startsWith('under_') && wb.viewMode !== 'flipped') setViewMode('flipped');
            else if (!mid.startsWith('under_') && wb.viewMode === 'flipped') setViewMode('assembled');
          }
        }
      }
      return;
    }

    // Phase 1: Bay placement / removal
    const { cell, partId } = pickCellUnderPointer(e);
    if (isRightClick || wb.selectedPart === 'erase') {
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
    const check1 = canPlacePart(wb.build.parts, primary, null, wb.build.externals);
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
        if (canPlacePart([...wb.build.parts, primary], mir, null, wb.build.externals).ok) toAdd.push(mir);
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

  const stageLayer = $('wb-stage');
  if (stageLayer) {
    stageLayer.addEventListener('pointerdown', (e) => {
      if (!wb.open) return;
      if (e.button === 2) { handle3DClick(e, true); return; }
      dragging = true;
      lastPtrX = e.clientX;
      lastPtrY = e.clientY;
      dragMoved = 0;
      stageLayer.setPointerCapture?.(e.pointerId);
    });
    stageLayer.addEventListener('pointermove', (e) => {
      if (!wb.open) return;
      if (dragging) {
        const dx = e.clientX - lastPtrX;
        const dy = e.clientY - lastPtrY;
        lastPtrX = e.clientX; lastPtrY = e.clientY;
        dragMoved += Math.hypot(dx, dy);
        if (dragMoved > 5) {
          wb.targetCamYaw -= dx * 0.0075;
          wb.targetCamPitch = THREE.MathUtils.clamp(wb.targetCamPitch + dy * 0.0065, 0.12, 1.38);
          wb.hoverCell = null;
          ghostHolder.clear();
        }
        return;
      }
      if (!wb.dropTest.active && wb.studioTab === 'bay' && (wb.viewMode === 'open' || wb.viewMode === 'xray')) {
        const { cell } = pickCellUnderPointer(e);
        wb.hoverCell = cell;
        updateGhostPreview();
      }
    });
    stageLayer.addEventListener('pointerup', (e) => {
      if (!wb.open) return;
      const wasClick = dragging && dragMoved < 7;
      dragging = false;
      if (wasClick && e.button === 0) handle3DClick(e, e.altKey);
    });
    stageLayer.addEventListener('contextmenu', (e) => { if (wb.open) e.preventDefault(); });
    stageLayer.addEventListener('wheel', (e) => {
      if (!wb.open) return;
      e.preventDefault();
      wb.targetCamDist = THREE.MathUtils.clamp(wb.targetCamDist + e.deltaY * 0.0025, 2.75, 6.8);
    }, { passive: false });
  }

  window.addEventListener('keydown', (e) => {
    if (!wb.open) return;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (e.code === 'KeyR' && wb.studioTab === 'bay') {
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
    rebuildPlacedPartsAndExternals();
    syncAxlesPanelUI();
    syncExternalInspectorUI();
    updateGhostPreview();
    audio.play('remove');
  }

  // --- Wire ALL HUD Controls ---
  document.querySelectorAll('#wb-studio-tabs button').forEach((btn) => {
    btn.addEventListener('click', () => {
      setStudioTab(btn.dataset.tab);
      audio.play('click');
    });
  });

  document.querySelectorAll('#wb-view-seg button').forEach((btn) => {
    btn.addEventListener('click', () => {
      setViewMode(btn.dataset.view);
      audio.play('click');
    });
  });

  document.querySelectorAll('#wb-test-seg button').forEach((btn) => {
    btn.addEventListener('click', () => {
      setBenchTestMode(btn.dataset.test);
      audio.play('click');
    });
  });

  document.querySelectorAll('#wb-parts-tray button[data-part]').forEach((btn) => {
    btn.addEventListener('click', () => {
      wb.selectedPart = btn.dataset.part;
      document.querySelectorAll('#wb-parts-tray button[data-part]').forEach((b) => b.classList.toggle('active', b === btn));
      if (wb.viewMode === 'assembled' && wb.selectedPart !== 'erase') setViewMode('open');
      else updateBayOutlineVisibility();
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

  // Phase 2 Axles & Wheel Lathe Controls
  document.querySelectorAll('#wb-wheel-pills button').forEach((btn) => {
    btn.addEventListener('click', () => {
      wb.selectedWheel = Number(btn.dataset.widx) || 0;
      syncAxlesPanelUI();
      audio.play('click');
    });
  });

  $('wb-sl-toe')?.addEventListener('input', (e) => {
    const v = Number(e.target.value);
    mutateWheel((w, _i, isMirror) => { if (!isMirror) w.toeDeg = v; });
  });
  $('wb-sl-camber')?.addEventListener('input', (e) => {
    const v = Number(e.target.value);
    mutateWheel((w, _i, isMirror) => { w.camberDeg = isMirror ? -v : v; });
  });
  $('wb-sl-lift')?.addEventListener('input', (e) => {
    const v = Number(e.target.value);
    mutateWheel((w, _i, isMirror) => { if (!isMirror) w.liftMm = v; });
  });
  $('wb-sl-tread')?.addEventListener('input', (e) => {
    const v = Number(e.target.value) / 100;
    mutateWheel((w) => { w.treadWidth = v; });
  });
  $('wb-sl-diam')?.addEventListener('input', (e) => {
    const v = Number(e.target.value) / 100;
    mutateWheel((w) => { w.diameterScale = v; });
  });

  $('wb-btn-polish')?.addEventListener('click', () => {
    if (!wb.build || wb.readOnly) return;
    const cur = wb.build.undercarriage.polish;
    wb.build.undercarriage.polish = cur >= 100 ? 100 : Math.min(100, cur + 25);
    wb.dirty = true;
    audio.play('polish');
    syncAxlesPanelUI();
    updateTelemetryAndViz();
    showToast(wb.build.undercarriage.polish >= 100 ? '2000目镜面抛光完成！滚阻降至最低' : `砂纸抛光进度 ${wb.build.undercarriage.polish}%`);
  });

  document.querySelectorAll('#wb-lube-seg button').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!wb.build || wb.readOnly) return;
      wb.build.undercarriage.lube = btn.dataset.lube;
      wb.dirty = true;
      audio.play('puff');
      syncAxlesPanelUI();
      updateTelemetryAndViz();
      showToast(`已涂覆：${LUBE_TYPES[btn.dataset.lube]?.name || ''}`);
    });
  });

  $('wb-btn-quick-rail')?.addEventListener('click', () => {
    if (!wb.build || wb.readOnly) return;
    pushUndo();
    wb.build.undercarriage = {
      polish: 100,
      lube: 'graphite',
      wheels: [
        { toeDeg: 0,   camberDeg: 0,    liftMm: 1.6, treadWidth: 0.62, diameterScale: 0.92 },
        { toeDeg: 1.8, camberDeg: 2.6,  liftMm: 0.0, treadWidth: 0.66, diameterScale: 0.92 },
        { toeDeg: 0,   camberDeg: -2.8, liftMm: 0.0, treadWidth: 0.66, diameterScale: 0.92 },
        { toeDeg: 0,   camberDeg: 2.8,  liftMm: 0.0, treadWidth: 0.66, diameterScale: 0.92 },
      ],
    };
    wb.dirty = true;
    audio.play('polish');
    syncAxlesPanelUI();
    updateTelemetryAndViz();
    showToast('已套用「冠军三轮右贴轨 + 镜面石墨」调校');
  });

  // Phase 3 External Mount Chips & Toggle
  document.querySelectorAll('#wb-mount-chips button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mid = btn.dataset.mount;
      wb.selectedMount = mid;
      if (mid.startsWith('under_') && wb.viewMode !== 'flipped') setViewMode('flipped');
      else if (!mid.startsWith('under_') && wb.viewMode === 'flipped') setViewMode('assembled');
      rebuildPlacedPartsAndExternals();
      syncExternalInspectorUI();
      audio.play('click');
    });
  });
  $('wb-ext-toggle')?.addEventListener('click', () => toggleExternalMount(wb.selectedMount));

  // Shared Topbar & Preset Controls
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
    commitBuildMutation(() => {
      wb.build.parts = [];
      wb.build.externals = [];
      return true;
    }, '已清空内舱与外挂件');
    syncExternalInspectorUI();
    audio.play('remove');
  });

  $('wb-btn-drop')?.addEventListener('click', () => {
    if (wb.dropTest.active || wb.spinTest.active || wb.railTest.active) stopAllTests();
    else startActiveBenchTest();
  });

  $('wb-preset-select')?.addEventListener('change', (e) => {
    const key = e.target.value;
    if (!key || !WORKBENCH_PRESETS[key]) return;
    const preset = WORKBENCH_PRESETS[key];
    commitBuildMutation(() => {
      wb.build = cloneWorkbenchBuild({
        ...preset,
        rulesMode: wb.build.rulesMode,
      });
      return true;
    }, `已载入：${preset.name}`);
    syncAxlesPanelUI();
    syncExternalInspectorUI();
    audio.play('place', 'brass');
    e.target.value = '';
  });

  $('wb-btn-share')?.addEventListener('click', () => {
    const code = encodeBlueprint(wb.build);
    if (!code) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(() => showToast('GL2 蓝图分享码已复制')).catch(() => window.prompt('复制蓝图码：', code));
    } else {
      window.prompt('复制蓝图码：', code);
    }
  });

  $('wb-btn-import')?.addEventListener('click', () => {
    const raw = window.prompt('粘贴 GL2- 或 GL1- 开头的改装蓝图分享码：');
    if (!raw) return;
    const decoded = decodeBlueprint(raw);
    if (!decoded) { audio.play('error'); showToast('分享码无效', 'warn'); return; }
    commitBuildMutation(() => { wb.build = decoded; return true; }, `成功导入蓝图`);
    syncRulesButton();
    syncAxlesPanelUI();
    syncExternalInspectorUI();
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
    if (wb.build.parts.length > 0 || (wb.build.externals && wb.build.externals.length > 0)) {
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
    stopAllTests();
    const cfg = configs[idx];
    wb.build = cfg?.workbenchBuild
      ? cloneWorkbenchBuild(cfg.workbenchBuild)
      : cloneWorkbenchBuild(WORKBENCH_PRESETS.stock_light);
    loadCarVisual(idx);
    applyShellVisualMode(wb.viewMode);
    rebuildPlacedPartsAndExternals();
    syncRulesButton();
    syncAxlesPanelUI();
    syncExternalInspectorUI();
    buildCarTabs();
    drawOscilloscope();
  }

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
    setStudioTab('bay');
  }

  function close(apply = true) {
    if (!wb.open) return;
    stopAllTests();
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

  function renderFrame(dt) {
    if (!wb.open) return;
    const clampedDt = Math.min(0.05, Math.max(0.001, dt || 1 / 60));

    wb.camYaw = THREE.MathUtils.lerp(wb.camYaw, wb.targetCamYaw, Math.min(1, clampedDt * 12));
    wb.camPitch = THREE.MathUtils.lerp(wb.camPitch, wb.targetCamPitch, Math.min(1, clampedDt * 12));
    wb.camDist = THREE.MathUtils.lerp(wb.camDist, wb.targetCamDist, Math.min(1, clampedDt * 12));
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
      if (wb.spinTest.active) stepSpinTest(clampedDt);
      if (wb.railTest.active) stepRailTest(clampedDt);
    }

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

  return { open, close, isOpen: () => wb.open, renderFrame, switchSlot };
}
