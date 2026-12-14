import * as THREE from 'three';
import RAPIER from 'rapier3d';
import { buildTrackEntities, TRACK_META } from './tracks.js?v=101';
import { buildRapierCar, resolveCarPairSeparation } from './car.js?v=101';
import { GhostSystem } from './ghost.js?v=101';
import { drawAttitudeHUD } from './hud.js?v=101';
import { LATEST_BUILD } from './changelog.js?v=101';

function makeDefaultCarConfig() {
  return {
    weightMass: 3.0,
    comX: 0.0,  // -1.0 (车尾) .. +1.0 (车头)
    comY: 0.05, // -0.10 (超低重心) .. +0.55 (高重心)
    comZ: 0.0,  // -0.55 (偏左) .. +0.55 (偏右)
    wheel: 'standard',
    mods: ['doors'], // 默认装配弹射超车门（最多同时安装 3 个配件）
  };
}

// --- App State ---
const state = {
  mode: 'garage', // garage | racing | finished
  trackId: 'hotwheels',
  camMode: 0, // 0: 3D追尾, 1: 贴地追尾, 2: 高空俯瞰, 3: 车头前上, 4: 自由视角
  car2Enabled: false,
  car3Enabled: false,
  focusCar: 0, // 0: 红车 (1号), 1: 抹茶绿 (2号), 2: 珍珠白 (3号)
  tuneCar: 0,  // 当前右侧面板正在调校的车辆索引 (0/1/2)
  prevTrackWidthMult: 1.32,
  config: {
    trackWidthMult: 1.32,
    railHeight: 0.58,
  },
  carConfigs: [makeDefaultCarConfig(), makeDefaultCarConfig(), makeDefaultCarConfig()],
  raceTime: 0,
  topSpeedKmh: 0,
  lastSpeedKmh: 0,
  springRef: { fired: false },
  wasFlipped: false,
  stallTimer: 0,
  currentS: 5,
  freeCam: { x: 0, y: 48, z: 25, yaw: 0, pitch: -0.35, dragging: false, lastX: 0, lastY: 0 },
  keys: {},
};

// --- Three.js Scene & Renderer ---
const container = document.getElementById('canvas-container');
const hudCanvas = document.getElementById('hud-canvas');

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xedf0f5);
scene.fog = new THREE.Fog(0xedf0f5, 160, 560);

const camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.2, 850);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.86; // 整体亮度压低至原来的 75%
container.appendChild(renderer.domElement);

function resizeHud() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  hudCanvas.width = Math.floor(window.innerWidth * dpr);
  hudCanvas.height = Math.floor(window.innerHeight * dpr);
}
resizeHud();

// --- Restore High-Contrast Showroom HDRI Environment (authentic mirror clearcoat!) ---
function buildStudioEnvironment() {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x161c26);

  const stripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(10.0, 10.4, 11.2) });
  for (let x = -30; x <= 30; x += 10) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 38.0), stripMat);
    strip.position.set(x, 14, 0);
    strip.rotation.x = Math.PI / 2;
    envScene.add(strip);
  }

  const sideStripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(6.5, 7.0, 8.0) });
  for (const side of [-1, 1]) {
    const sLight = new THREE.Mesh(new THREE.PlaneGeometry(42, 3.2), sideStripMat);
    sLight.position.set(0, 6.5, side * 20);
    sLight.lookAt(0, 6.5, 0);
    envScene.add(sLight);
  }

  const groundBounce = new THREE.Mesh(
    new THREE.PlaneGeometry(140, 140),
    new THREE.MeshBasicMaterial({ color: 0x0c0f14 })
  );
  groundBounce.position.y = -10;
  groundBounce.rotation.x = -Math.PI / 2;
  envScene.add(groundBounce);

  const envRT = pmrem.fromScene(envScene, 0.0);
  scene.environment = envRT.texture;
  pmrem.dispose();
}
buildStudioEnvironment();

// --- Lighting ---
const hemiLight = new THREE.HemisphereLight(0xf6f9ff, 0x8e867c, 0.72);
scene.add(hemiLight);

const dirLight = new THREE.DirectionalLight(0xfffaf0, 1.85);
dirLight.position.set(65, 130, -25);
dirLight.target.position.set(30, 35, 5);
dirLight.castShadow = true;
dirLight.shadow.mapSize.width = 2048;
dirLight.shadow.mapSize.height = 2048;
dirLight.shadow.camera.near = 10;
dirLight.shadow.camera.far = 300;
const shadowD = 95;
dirLight.shadow.camera.left = -shadowD;
dirLight.shadow.camera.right = shadowD;
dirLight.shadow.camera.top = shadowD;
dirLight.shadow.camera.bottom = -shadowD;
dirLight.shadow.bias = -0.0004;
scene.add(dirLight);
scene.add(dirLight.target);

// --- Visible 3D Overhead Studio Softbox Lights & 100% Static World-Space PointLights (NEVER move with car!) ---
const studioLightsGroup = new THREE.Group();
const lampFrameMat = new THREE.MeshStandardMaterial({ color: 0x22262e, roughness: 0.5, metalness: 0.5 });
const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
for (let x = -40; x <= 140; x += 28) {
  for (let z = -84; z <= 84; z += 36) {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.5, 11.5), lampFrameMat);
    housing.position.set(x, 92.25, z);
    const diffuser = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 11.0), lampGlowMat);
    diffuser.position.set(x, 91.98, z);
    diffuser.rotation.x = Math.PI / 2;
    studioLightsGroup.add(housing, diffuser);
  }
}

// 6 盏完全固定在世界坐标的天顶灯箱点光源（覆盖全部紧凑 3D 赛道，绝不随车移动！）
const fixedCeilingCoords = [
  [-12, 90.0, -48],
  [ 44, 90.0, -48],
  [100, 90.0, -48],
  [-12, 90.0,  24],
  [ 44, 90.0,  24],
  [100, 90.0,  24],
];
for (const [lx, ly, lz] of fixedCeilingCoords) {
  const pl = new THREE.PointLight(0xf6f9ff, 1800, 220, 1.6);
  pl.position.set(lx, ly, lz);
  scene.add(pl);
}

const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(14, 24), new THREE.MeshBasicMaterial({ color: 0xfff8e6, side: THREE.DoubleSide }));
const sunVec = new THREE.Vector3(0.42, 0.82, -0.38).normalize();
sunDisc.position.copy(sunVec).multiplyScalar(280);
sunDisc.lookAt(0, 0, 0);
studioLightsGroup.add(sunDisc);
scene.add(studioLightsGroup);

// --- Minimalist Architectural Grid Floor ---
function createGridFloor() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e5e2da';
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = 'rgba(30, 34, 42, 0.10)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 102.4) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(30, 34, 42, 0.22)';
  ctx.lineWidth = 4;
  ctx.strokeRect(0, 0, 512, 512);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(24, 24);
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(1200, 1200),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88, metalness: 0.05 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  return floor;
}
const floorMesh = createGridFloor();

// --- Physics & Entities (populated after RAPIER.init) ---
let world = null;
let currentTrack = null;
let currentCar = null;
let secondCar = null;
let secondCarS = 9.5;
let secondCarSpeedKmh = 0;
const secondSpringRef = { fired: false };
let thirdCar = null;
let thirdCarS = 9.5;
let thirdCarSpeedKmh = 0;
const thirdSpringRef = { fired: false };
const MATCHA_GREEN = 0x7c9473; // 低饱和度抹茶绿
const PEARL_WHITE = 0xf0f2f5;  // 极简珍珠白
const CAR_META = [
  { idx: 0, code: 'RED', name: '红车', colorCss: '#e10600' },
  { idx: 1, code: 'MTC', name: '抹茶绿', colorCss: '#7c9473' },
  { idx: 2, code: 'WHT', name: '珍珠白', colorCss: '#f0f2f5' },
];
const carRaceStates = [
  { status: 'ready', lap: 1, prevS: 5, finishTime: null, stallTimer: 0, telemetry: null, prevRank: 0 },
  { status: 'ready', lap: 1, prevS: 5, finishTime: null, stallTimer: 0, telemetry: null, prevRank: 1 },
  { status: 'ready', lap: 1, prevS: 5, finishTime: null, stallTimer: 0, telemetry: null, prevRank: 2 },
];
const f1RowNodes = new Map();
let raceComplete = false;
const ghost = new GhostSystem(scene);

// --- DOM Elements ---
const loadingOverlay = document.getElementById('loading-overlay');
const hudTime = document.getElementById('hud-time');
const hudSpeed = document.getElementById('hud-speed');
const hudBest = document.getElementById('hud-best');
const hudDist = document.getElementById('hud-dist');
const hudProgressCar = document.getElementById('hud-progress-car');
const hudProgressPct = document.getElementById('hud-progress-pct');
const progressFill = document.getElementById('progress-fill');
const progressGhost = document.getElementById('progress-ghost');
const statusBadges = document.getElementById('status-badges');
const raceBanner = document.getElementById('race-banner');
const f1RowsEl = document.getElementById('f1-rows');
const f1TitleEl = document.getElementById('f1-title');
const f1LiveDotEl = document.getElementById('f1-live-dot');
const freeHintEl = document.getElementById('free-cam-hint');
const trackDesc = document.getElementById('track-desc');
const btnLaunch = document.getElementById('btn-launch');
const btnReset = document.getElementById('btn-reset');
const btnCam = document.getElementById('btn-cam');
const btnGhost = document.getElementById('btn-ghost');
const btnCar2 = document.getElementById('btn-car2');
const btnCar3 = document.getElementById('btn-car3');
const btnFocusCar = document.getElementById('btn-focus-car');
const btnLights = document.getElementById('btn-lights');
const btnToggleToolbar = document.getElementById('btn-toggle-toolbar');
const toolbarButtons = document.getElementById('toolbar-buttons');

const slWidth = document.getElementById('slider-width');
const valWidth = document.getElementById('val-width');
const slWeight = document.getElementById('slider-weight');
const valWeight = document.getElementById('val-weight');
const slComX = document.getElementById('slider-com-x');
const valComX = document.getElementById('val-com-x');
const slComY = document.getElementById('slider-com-y');
const valComY = document.getElementById('val-com-y');
const slComZ = document.getElementById('slider-com-z');
const valComZ = document.getElementById('val-com-z');

// --- Track & Car Lifecycle ---
function loadTrack(trackId) {
  state.trackId = trackId;
  if (currentTrack) currentTrack.dispose();
  currentTrack = buildTrackEntities(trackId, state.config.trackWidthMult, state.config.railHeight, scene, world, RAPIER);
  floorMesh.position.set(120, currentTrack.floorY, 0);
  trackDesc.textContent = TRACK_META[trackId].desc;

  const best = ghost.loadBest(trackId);
  hudBest.innerHTML = best ? `${best.time.toFixed(2)}<small>s</small>` : `--.--<small>s</small>`;
  resetToGarage();
}

function rebuildCar() {
  if (!currentTrack) return;
  if (currentCar) currentCar.dispose();
  if (secondCar) {
    secondCar.dispose();
    secondCar = null;
  }
  if (thirdCar) {
    thirdCar.dispose();
    thirdCar = null;
  }
  const startS = currentTrack.spline.startS;
  const startFrame = currentTrack.spline.sample(startS);
  const multiActive = state.car2Enabled || state.car3Enabled;
  const sideLaneOff = multiActive ? Math.max(0.92, Math.min(currentTrack.hw - 0.86, 1.05)) : 0;

  currentCar = buildRapierCar(
    { ...state.config, ...state.carConfigs[0] },
    startFrame,
    scene,
    world,
    RAPIER,
    currentTrack.trackCollider.handle,
    { lateralOffset: -sideLaneOff }
  );
  state.currentS = startS;

  if (state.car2Enabled) {
    secondCarS = startS;
    secondSpringRef.fired = false;
    secondCar = buildRapierCar(
      { ...state.config, ...state.carConfigs[1] },
      startFrame,
      scene,
      world,
      RAPIER,
      currentTrack.trackCollider.handle,
      { paintColor: MATCHA_GREEN, lateralOffset: sideLaneOff }
    );
  }

  if (state.car3Enabled) {
    // 若三车同时存在，白车领跑排在最前方（startS + 4.8m 居中杆位）；若仅红白两车，则并排发车
    const allThree = state.car2Enabled && state.car3Enabled;
    const car3S = allThree ? startS + 4.8 : startS;
    const car3Lat = allThree ? 0 : sideLaneOff;
    const car3Frame = currentTrack.spline.sample(car3S);
    thirdCarS = car3S;
    thirdSpringRef.fired = false;
    thirdCar = buildRapierCar(
      { ...state.config, ...state.carConfigs[2] },
      car3Frame,
      scene,
      world,
      RAPIER,
      currentTrack.trackCollider.handle,
      { paintColor: PEARL_WHITE, lateralOffset: car3Lat }
    );
  }

  // Snap camera behind car on rebuild
  const pos = currentCar.rootGroup.position;
  camDirT.copy(startFrame.T);
  camDirU.copy(startFrame.U);
  camDirR.copy(startFrame.R);
  camSmoothLat = 0;
  camSmoothUp = 0;
  camOffTrackBlend = 0;
  camSmoothFov = (window.innerHeight > window.innerWidth ? 69 : 54);
  camera.position.copy(pos).addScaledVector(startFrame.T, -5.8).addScaledVector(startFrame.U, 2.5).addScaledVector(startFrame.R, 1.2);
  camLookSmooth.copy(pos).addScaledVector(startFrame.T, 10.0);
  camUpSmooth.copy(startFrame.U);
}

function getCarSByIdx(idx) {
  return idx === 2 ? thirdCarS : idx === 1 ? secondCarS : state.currentS;
}
function getCarSpeedByIdx(idx) {
  return idx === 2 ? thirdCarSpeedKmh : idx === 1 ? secondCarSpeedKmh : state.lastSpeedKmh;
}
function getCarEntityByIdx(idx) {
  return idx === 2 ? thirdCar : idx === 1 ? secondCar : currentCar;
}

function getCarTotalDist(idx) {
  const s = getCarSByIdx(idx);
  if (!currentTrack || !currentTrack.spline.isLoop) return s;
  const rs = carRaceStates[idx];
  const lapLen = currentTrack.spline.length;
  if (rs.status === 'finished') return currentTrack.spline.totalLaps * lapLen;
  return (rs.lap - 1) * lapLen + s;
}

function ensureF1RowNode(idx) {
  if (f1RowNodes.has(idx)) return f1RowNodes.get(idx);
  const meta = CAR_META[idx];
  const row = document.createElement('div');
  row.className = 'f1-row';
  row.dataset.focusCar = String(idx);
  row.innerHTML = `
    <span class="f1-pos">1</span>
    <span class="f1-bar" style="background:${meta.colorCss}"></span>
    <span class="f1-code">${meta.code}</span>
    <span class="f1-name">${meta.name}</span>
    <span class="f1-gap">P1</span>
  `;
  f1RowsEl.appendChild(row);
  f1RowNodes.set(idx, row);
  return row;
}

function updateF1Leaderboard() {
  if (!f1RowsEl || !currentTrack) return;
  const active = getActiveCarIndices();
  const isLoop = !!currentTrack.spline.isLoop;
  const totalLaps = currentTrack.spline.totalLaps || 1;
  const totalGoal = isLoop ? totalLaps * currentTrack.spline.length : currentTrack.spline.finishS;

  const entries = active.map((idx) => ({
    idx,
    name: CAR_META[idx].name,
    status: carRaceStates[idx].status,
    lap: carRaceStates[idx].lap,
    finishTime: carRaceStates[idx].finishTime,
    dist: getCarTotalDist(idx),
    speedKmh: getCarSpeedByIdx(idx),
  }));

  // F1 排序规则：已完赛（按完赛用时升序） > 比赛中（按总里程降序） > 退赛 OUT
  const rankOrder = { finished: 0, racing: 1, ready: 1, dnf: 2 };
  entries.sort((a, b) => {
    const oa = rankOrder[a.status] ?? 1;
    const ob = rankOrder[b.status] ?? 1;
    if (oa !== ob) return oa - ob;
    if (a.status === 'finished' && b.status === 'finished') return a.finishTime - b.finishTime;
    return b.dist - a.dist;
  });

  const leader = entries[0];
  const viewIdx = (state.focusCar === 2 && thirdCar) ? 2 : (state.focusCar === 1 && secondCar) ? 1 : 0;

  if (f1TitleEl) {
    if (raceComplete) {
      f1TitleEl.textContent = 'FINAL';
    } else if (isLoop && state.mode === 'racing') {
      f1TitleEl.textContent = `LAP ${Math.min(totalLaps, leader.lap)}/${totalLaps}`;
    } else if (state.mode === 'racing') {
      f1TitleEl.textContent = 'RACE LIVE';
    } else {
      f1TitleEl.textContent = isLoop ? `GRID · ${totalLaps} LAPS` : 'STARTING GRID';
    }
  }
  if (f1LiveDotEl) {
    f1LiveDotEl.classList.toggle('done', raceComplete);
  }

  // Hide inactive car rows; keep active rows persistent so CSS transform slides smoothly on overtakes!
  f1RowsEl.style.height = `${active.length * 32}px`;
  for (const [idx, node] of f1RowNodes.entries()) {
    if (!active.includes(idx)) node.style.display = 'none';
  }

  entries.forEach((e, rank) => {
    const row = ensureF1RowNode(e.idx);
    row.style.display = 'flex';
    row.style.setProperty('--rank', String(rank));
    row.classList.toggle('focused', e.idx === viewIdx);
    row.classList.toggle('dnf', e.status === 'dnf');
    row.classList.toggle('is-p1', rank === 0);

    // 超越瞬间触发绿色脉冲高亮动画！
    const rs = carRaceStates[e.idx];
    if (state.mode === 'racing' && rs.prevRank !== undefined && rank < rs.prevRank) {
      row.classList.add('overtake-flash');
      clearTimeout(row._flashTimer);
      row._flashTimer = setTimeout(() => row.classList.remove('overtake-flash'), 480);
    }
    rs.prevRank = rank;

    row.querySelector('.f1-pos').textContent = String(rank + 1);
    const gapEl = row.querySelector('.f1-gap');
    gapEl.className = 'f1-gap';
    if (e.status === 'dnf') {
      gapEl.classList.add('out');
      gapEl.textContent = 'OUT';
    } else if (e.status === 'finished') {
      gapEl.classList.add('finished');
      if (rank === 0) {
        gapEl.textContent = `${e.finishTime.toFixed(2)}s 🏁`;
      } else {
        const diff = Math.max(0, e.finishTime - leader.finishTime);
        gapEl.textContent = `+${diff.toFixed(2)}s 🏁`;
      }
    } else if (state.mode !== 'racing') {
      gapEl.textContent = `P${rank + 1}`;
    } else if (rank === 0) {
      gapEl.classList.add('leader');
      gapEl.textContent = 'INTERVAL';
    } else {
      const avgSpdMs = Math.max(12, ((leader.speedKmh + e.speedKmh) * 0.5) / 3.6);
      const distGap = Math.max(0, (leader.status === 'finished' ? totalGoal : leader.dist) - e.dist);
      const estSec = leader.status === 'finished'
        ? Math.max(0.01, state.raceTime - leader.finishTime + distGap / avgSpdMs)
        : distGap / avgSpdMs;
      gapEl.textContent = `+${estSec.toFixed(2)}s`;
    }
  });
}

if (f1RowsEl) {
  f1RowsEl.addEventListener('click', (e) => {
    const row = e.target.closest('.f1-row');
    if (!row) return;
    const idx = Number(row.dataset.focusCar);
    if (getActiveCarIndices().includes(idx)) {
      state.focusCar = idx;
      updateFocusCarBtn();
      updateF1Leaderboard();
    }
  });
}

function resetToGarage() {
  state.mode = 'garage';
  state.raceTime = 0;
  state.topSpeedKmh = 0;
  state.lastSpeedKmh = 0;
  secondCarSpeedKmh = 0;
  thirdCarSpeedKmh = 0;
  accumulator = 0;
  state.springRef.fired = false;
  secondSpringRef.fired = false;
  thirdSpringRef.fired = false;
  state.wasFlipped = false;
  state.stallTimer = 0;
  raceComplete = false;
  const startS0 = currentTrack ? currentTrack.spline.startS : 5;
  for (let i = 0; i < carRaceStates.length; i++) {
    const rs = carRaceStates[i];
    rs.status = 'ready';
    rs.lap = 1;
    rs.prevS = startS0;
    rs.finishTime = null;
    rs.stallTimer = 0;
    rs.telemetry = null;
    rs.prevRank = i;
  }

  if (raceBanner) raceBanner.classList.add('hidden');
  statusBadges.innerHTML = '';
  hudTime.innerHTML = `0.00<small>s</small>`;
  hudSpeed.innerHTML = `0<small>km/h</small>`;
  progressFill.style.width = '0%';
  progressGhost.style.opacity = '0';
  if (hudProgressCar) {
    const cName = CAR_META[state.focusCar]?.name || '红车';
    hudProgressCar.textContent = currentTrack.spline.isLoop ? `${cName} · LAP 1/${currentTrack.spline.totalLaps}` : cName;
  }
  if (hudProgressPct) hudProgressPct.textContent = '0%';
  const goalDist = currentTrack.spline.isLoop ? currentTrack.spline.totalLaps * currentTrack.spline.length : currentTrack.spline.finishS;
  hudDist.textContent = `0m / ${goalDist}m`;
  btnLaunch.textContent = '释放赛车 (Space)';

  ghost.hide();
  rebuildCar();
  updateF1Leaderboard();
}

function launchRace() {
  if (state.mode === 'racing') {
    resetToGarage();
    return;
  }
  resetToGarage();
  state.mode = 'racing';
  for (const idx of getActiveCarIndices()) {
    carRaceStates[idx].status = 'racing';
  }
  btnLaunch.textContent = '中止并重置 (Space)';
  ghost.startRecording();
  updateF1Leaderboard();
}

function onCarFinished(idx) {
  const rs = carRaceStates[idx];
  if (rs.status !== 'racing') return;
  rs.status = 'finished';
  rs.finishTime = state.raceTime;

  const { isNewBest } = ghost.saveIfBest(state.trackId, state.raceTime);
  if (isNewBest) {
    hudBest.innerHTML = `${state.raceTime.toFixed(2)}<small>s</small>`;
  }

  if (raceBanner) {
    raceBanner.textContent = `🏁 ${CAR_META[idx].name} 冲线! ${state.raceTime.toFixed(2)}s${isNewBest ? ' · 新纪录!' : ''}`;
    raceBanner.classList.remove('hidden');
  }
  checkAllCarsResolved();
}

function onCarDNF(idx) {
  const rs = carRaceStates[idx];
  if (rs.status !== 'racing') return;
  rs.status = 'dnf';
  if (raceBanner && !raceComplete) {
    raceBanner.textContent = `⚠️ ${CAR_META[idx].name} 冲出赛道 / 未完赛 (OUT)`;
    raceBanner.classList.remove('hidden');
  }
  checkAllCarsResolved();
}

function checkAllCarsResolved() {
  const active = getActiveCarIndices();
  const allDone = active.every((idx) => carRaceStates[idx].status === 'finished' || carRaceStates[idx].status === 'dnf');
  if (!allDone || raceComplete) return;

  raceComplete = true;
  btnLaunch.textContent = '再跑一次 (Space)';
  const finishers = active
    .filter((idx) => carRaceStates[idx].status === 'finished')
    .sort((a, b) => carRaceStates[a].finishTime - carRaceStates[b].finishTime);

  if (raceBanner) {
    if (finishers.length > 0) {
      const winIdx = finishers[0];
      raceBanner.textContent = `🏁 全部完赛 · 冠军 ${CAR_META[winIdx].name} ${carRaceStates[winIdx].finishTime.toFixed(2)}s · Space / 双击重开`;
    } else {
      raceBanner.textContent = `⚠️ 全部车辆未完赛 (OUT) · Space / 双击重开`;
    }
    raceBanner.classList.remove('hidden');
  }
  updateF1Leaderboard();
}

// --- Camera System (5 Modes: 3D追尾 / 贴地追尾 / 高空俯瞰 / 车头前上 / 自由视角) ---
// 零滞后轨道锚点相机：沿赛道纵向紧锁插值进度（消除高速帧时间抖动拉扯），横向/垂向隔离 80% 车身蹭墙与悬架微振！
const camTargetPos = new THREE.Vector3();
const camTargetLook = new THREE.Vector3();
const camLookSmooth = new THREE.Vector3();
const camUpSmooth = new THREE.Vector3(0, 1, 0);
const camDirT = new THREE.Vector3(1, 0, 0);
const camDirU = new THREE.Vector3(0, 1, 0);
const camDirR = new THREE.Vector3(0, 0, 1);
const camAnchor = new THREE.Vector3();
const camRelCar = new THREE.Vector3();
let camSmoothLat = 0;
let camSmoothUp = 0;
let camSmoothFov = 54;
let camOffTrackBlend = 0;

function initFreeCamFromCurrent() {
  const fc = state.freeCam;
  fc.x = camera.position.x;
  fc.y = camera.position.y;
  fc.z = camera.position.z;
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
  fc.yaw = Math.atan2(dir.z, dir.x);
  fc.pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -0.98, 0.98));
}

function updateFreeCam(dt) {
  const fc = state.freeCam;
  const spd = 40 * dt;
  const cy = Math.cos(fc.yaw), sy = Math.sin(fc.yaw);
  const cp = Math.cos(fc.pitch), sp = Math.sin(fc.pitch);
  const fwd = new THREE.Vector3(cy * cp, sp, sy * cp);
  // WASD 严格控制水平面（XZ）前后左右，不受镜头俯仰角影响；Q 上升，E 下降
  const fwdH = new THREE.Vector3(cy, 0, sy);
  const rightH = new THREE.Vector3(-sy, 0, cy);

  if (state.keys['KeyW'] || state.keys['ArrowUp']) { fc.x += fwdH.x * spd; fc.z += fwdH.z * spd; }
  if (state.keys['KeyS'] || state.keys['ArrowDown']) { fc.x -= fwdH.x * spd; fc.z -= fwdH.z * spd; }
  if (state.keys['KeyD'] || state.keys['ArrowRight']) { fc.x += rightH.x * spd; fc.z += rightH.z * spd; }
  if (state.keys['KeyA'] || state.keys['ArrowLeft']) { fc.x -= rightH.x * spd; fc.z -= rightH.z * spd; }
  if (state.keys['KeyQ']) fc.y += spd;
  if (state.keys['KeyE']) fc.y -= spd;

  camera.position.set(fc.x, fc.y, fc.z);
  camera.up.set(0, 1, 0);
  camera.lookAt(fc.x + fwd.x * 10, fc.y + fwd.y * 10, fc.z + fwd.z * 10);
}

function updateCamera(dt, carPos, speedKmh, trackS = state.currentS) {
  sunDisc.position.copy(camera.position).addScaledVector(sunVec, 280);
  sunDisc.lookAt(camera.position);

  if (state.camMode === 4) {
    updateFreeCam(dt);
    return;
  }

  const fr = currentTrack.spline.sample(trackS);
  const smRot = 1 - Math.exp(-16.0 * dt);
  const smIso = 1 - Math.exp(-5.0 * dt);
  const smFov = 1 - Math.exp(-6.0 * dt);

  // 紧跟赛道切线方向且保持丝滑，绝不对高速纵向位置做一阶滞后插值（彻底消除高速随速度放大的镜头抽搐！）
  camDirT.lerp(fr.T, smRot).normalize();
  camDirU.lerp(fr.U, smRot).normalize();
  camDirR.lerp(fr.R, smRot).normalize();

  camRelCar.subVectors(carPos, fr.pos);
  const rawLat = camRelCar.dot(fr.R);
  const rawUp = camRelCar.dot(fr.U);
  const distToSpline = camRelCar.length();

  camSmoothLat += (rawLat - camSmoothLat) * smIso;
  camSmoothUp += (rawUp - camSmoothUp) * smIso;

  const targetOffTrack = distToSpline > 3.5 ? 1.0 : 0.0;
  camOffTrackBlend += (targetOffTrack - camOffTrackBlend) * smIso;

  // 在赛道上时：纵向严格锁定光滑样条 fr.pos，横向保留 35% 滤波偏移既隔绝蹭墙微振又让车稳稳居中
  camAnchor.copy(fr.pos)
    .addScaledVector(camDirR, camSmoothLat * 0.35)
    .addScaledVector(camDirU, camSmoothUp * 0.25);
  if (camOffTrackBlend > 0.001) {
    camAnchor.lerp(carPos, camOffTrackBlend);
  }

  const isPortrait = window.innerHeight > window.innerWidth;
  const portraitFovBoost = isPortrait ? 15 : 0;
  let targetFov = 54 + portraitFovBoost + Math.min(18, speedKmh * 0.075);

  if (state.camMode === 3) {
    // 车头前上方视角
    camTargetPos.copy(camAnchor).addScaledVector(camDirT, 6.0).addScaledVector(camDirU, 2.45).addScaledVector(camDirR, 0.85);
    camTargetLook.copy(camAnchor).addScaledVector(camDirU, 0.25);
    targetFov = 50 + portraitFovBoost + Math.min(14, speedKmh * 0.065);
  } else {
    let distBack = isPortrait ? 7.4 : 6.4;
    let distUp = isPortrait ? 2.9 : 2.55;
    let sideOff = 0;
    if (state.mode === 'garage') { distBack = isPortrait ? 6.4 : 5.4; distUp = 2.4; sideOff = 1.15; }
    else if (state.camMode === 1) { distBack = isPortrait ? 5.2 : 4.4; distUp = 1.70; sideOff = 0; }
    else if (state.camMode === 2) { distBack = isPortrait ? 10.5 : 9.0; distUp = 4.80; sideOff = 0; }

    camTargetPos.copy(camAnchor).addScaledVector(camDirT, -distBack).addScaledVector(camDirU, distUp).addScaledVector(camDirR, sideOff);
    // 视线直接穿过 camAnchor 沿切线向前看，无论 180° 急弯还是螺旋弯，赛车始终死死居中！
    camTargetLook.copy(camAnchor).addScaledVector(camDirT, 6.0).addScaledVector(camDirU, 0.45);
  }

  // FOV 平滑过渡，消除速度波动引起的整屏呼吸抖动
  camSmoothFov += (targetFov - camSmoothFov) * smFov;
  camera.fov = camSmoothFov;

  // 过 360° 垂直大回环时（camDirU.y <= 0.35），相机上方向完全跟随赛道向心法线，丝滑倒立翻环不鬼畜！
  const worldUpBlend = THREE.MathUtils.clamp((camDirU.y - 0.2) * 0.35, 0, 0.26);
  const targetUp = camDirU.clone().multiplyScalar(1 - worldUpBlend).add(new THREE.Vector3(0, worldUpBlend, 0)).normalize();
  camera.position.copy(camTargetPos);
  camLookSmooth.copy(camTargetLook);
  camUpSmooth.lerp(targetUp, smRot).normalize();

  camera.up.copy(camUpSmooth);
  camera.updateProjectionMatrix();
  camera.lookAt(camLookSmooth);
}

// --- Main Loop ---
let lastTime = performance.now();
const FIXED_DT = 1 / 120;
let accumulator = 0;

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (!currentCar || !currentTrack) return;

  let telemetry = null;
  if (state.mode === 'racing') {
    accumulator += dt;
    let steps = 0;
    while (accumulator >= FIXED_DT && steps < 6) {
      currentCar.capturePrevPose();
      if (secondCar) secondCar.capturePrevPose();
      if (thirdCar) thirdCar.capturePrevPose();

      const tPos = currentCar.body.translation();
      const car1Vec = new THREE.Vector3(tPos.x, tPos.y, tPos.z);
      const tPos2 = secondCar ? secondCar.body.translation() : null;
      const car2Vec = tPos2 ? new THREE.Vector3(tPos2.x, tPos2.y, tPos2.z) : null;
      const tPos3 = thirdCar ? thirdCar.body.translation() : null;
      const car3Vec = tPos3 ? new THREE.Vector3(tPos3.x, tPos3.y, tPos3.z) : null;

      const others1 = [];
      if (car2Vec) others1.push(car2Vec);
      if (car3Vec) others1.push(car3Vec);

      state.currentS = currentTrack.spline.findNearestS(car1Vec, state.currentS);
      const trackFr = currentTrack.spline.sample(state.currentS);
      telemetry = currentCar.applyForces(FIXED_DT, state.raceTime, state.springRef, trackFr, currentTrack.hw, currentTrack.railH, currentTrack.spline, others1, carRaceStates[0].status === 'finished');
      if (telemetry) {
        state.lastSpeedKmh = telemetry.speedKmh;
        carRaceStates[0].telemetry = telemetry;
      }

      if (secondCar && car2Vec) {
        const others2 = [car1Vec];
        if (car3Vec) others2.push(car3Vec);
        secondCarS = currentTrack.spline.findNearestS(car2Vec, secondCarS);
        const trackFr2 = currentTrack.spline.sample(secondCarS);
        const tel2 = secondCar.applyForces(FIXED_DT, state.raceTime, secondSpringRef, trackFr2, currentTrack.hw, currentTrack.railH, currentTrack.spline, others2, carRaceStates[1].status === 'finished');
        if (tel2) {
          secondCarSpeedKmh = tel2.speedKmh;
          carRaceStates[1].telemetry = tel2;
        }
      }

      if (thirdCar && car3Vec) {
        const others3 = [car1Vec];
        if (car2Vec) others3.push(car2Vec);
        thirdCarS = currentTrack.spline.findNearestS(car3Vec, thirdCarS);
        const trackFr3 = currentTrack.spline.sample(thirdCarS);
        const tel3 = thirdCar.applyForces(FIXED_DT, state.raceTime, thirdSpringRef, trackFr3, currentTrack.hw, currentTrack.railH, currentTrack.spline, others3, carRaceStates[2].status === 'finished');
        if (tel3) {
          thirdCarSpeedKmh = tel3.speedKmh;
          carRaceStates[2].telemetry = tel3;
        }
      }

      world.timestep = FIXED_DT;
      world.step();
      if (secondCar) {
        resolveCarPairSeparation(currentCar, secondCar, currentTrack.spline, currentTrack.hw, state.currentS);
      }
      if (thirdCar) {
        resolveCarPairSeparation(currentCar, thirdCar, currentTrack.spline, currentTrack.hw, state.currentS);
      }
      if (secondCar && thirdCar) {
        resolveCarPairSeparation(secondCar, thirdCar, currentTrack.spline, currentTrack.hw, secondCarS);
      }
      currentCar.captureCurrPose();
      if (secondCar) secondCar.captureCurrPose();
      if (thirdCar) thirdCar.captureCurrPose();
      if (!raceComplete) state.raceTime += FIXED_DT;
      accumulator -= FIXED_DT;
      steps++;
    }
    if (steps >= 6) accumulator = 0; // 防止偶发掉帧导致累加器滞留引起连续多帧一顿一顿

    // 亚帧平滑插值 + 视觉车身防抖解耦（所有车辆统一丝滑！）
    const interpAlpha = Math.min(1, Math.max(0, accumulator / FIXED_DT));
    currentCar.syncPose(interpAlpha, dt);
    if (secondCar) secondCar.syncPose(interpAlpha, dt);
    if (thirdCar) thirdCar.syncPose(interpAlpha, dt);

    // 所有活跃车辆平等判定圈数、冲线与出界/卡停（支持 F1 五圈闭环正赛制与单程赛道！）
    const isLoop = !!currentTrack.spline.isLoop;
    const totalLaps = currentTrack.spline.totalLaps || 1;
    const lapLen = currentTrack.spline.length;
    const finS = currentTrack.spline.finishS;
    const activeIndices = getActiveCarIndices();
    for (const idx of activeIndices) {
      const rs = carRaceStates[idx];
      const tel = rs.telemetry;
      if (!tel) continue;
      const carS = getCarSByIdx(idx);
      if (idx === 0) {
        ghost.recordFrame(state.raceTime, isLoop ? getCarTotalDist(0) : state.currentS, tel.pos, tel.quat);
      }
      if (rs.status !== 'racing') {
        rs.prevS = carS;
        continue;
      }
      const trackYHere = currentTrack.spline.sample(carS).pos.y;
      const fellIntoVoid = tel.pos.y < currentTrack.floorY + 0.8 || tel.pos.y < trackYHere - 14;
      if (fellIntoVoid) {
        onCarDNF(idx);
      } else if (isLoop) {
        // 检测正向跨越 s = 600m -> 0m 终点线（防止起步倒退误计圈）
        if (rs.prevS > lapLen * 0.72 && carS < lapLen * 0.28) {
          rs.lap++;
          if (rs.lap > totalLaps) {
            onCarFinished(idx);
          } else if (raceBanner && !raceComplete) {
            raceBanner.textContent = `⚡ ${CAR_META[idx].name} 进入第 ${rs.lap}/${totalLaps} 圈!`;
            raceBanner.classList.remove('hidden');
          }
        } else if (state.raceTime > 3.5 && tel.speedKmh < 1.8) {
          rs.stallTimer += dt;
          if (rs.stallTimer > 2.4) onCarDNF(idx);
        } else {
          rs.stallTimer = 0;
        }
      } else if (carS >= finS) {
        onCarFinished(idx);
      } else if (state.raceTime > 3.2 && tel.speedKmh < 1.8) {
        rs.stallTimer += dt;
        if (rs.stallTimer > 2.2) onCarDNF(idx);
      } else {
        rs.stallTimer = 0;
      }
      rs.prevS = carS;
    }

    const ghostS = ghost.updatePlayback(state.raceTime);

    // 每一帧（包括 120Hz 高刷屏的 0 物理步帧）统一跟随当前跟拍车辆更新 HUD、进度条、状态徽章与相机！
    const viewIdx = (state.focusCar === 2 && thirdCar) ? 2 : (state.focusCar === 1 && secondCar) ? 1 : 0;
    const viewCar = getCarEntityByIdx(viewIdx);
    const viewPos = viewCar.rootGroup.position;
    const viewQuat = viewCar.rootGroup.quaternion;
    const viewHintS = getCarSByIdx(viewIdx);
    const viewS = currentTrack.spline.findNearestS(viewPos, viewHintS);
    const viewSpeed = getCarSpeedByIdx(viewIdx);
    const viewTel = carRaceStates[viewIdx].telemetry;

    hudTime.innerHTML = `${state.raceTime.toFixed(2)}<small>s</small>`;
    hudSpeed.innerHTML = `${Math.round(viewSpeed)}<small>km/h</small>`;

    const goalTotal = isLoop ? totalLaps * lapLen : finS;
    const startOffset = isLoop ? 0 : currentTrack.spline.startS;
    const totalD = Math.max(1, goalTotal - startOffset);
    const viewDist = isLoop ? getCarTotalDist(viewIdx) : viewS;
    const pct = Math.min(100, Math.max(0, ((viewDist - startOffset) / totalD) * 100));
    progressFill.style.width = `${pct}%`;
    if (hudProgressCar) {
      const cName = CAR_META[viewIdx].name;
      const curLap = Math.min(totalLaps, carRaceStates[viewIdx].lap);
      hudProgressCar.textContent = isLoop ? `${cName} · LAP ${curLap}/${totalLaps}` : cName;
    }
    if (hudProgressPct) hudProgressPct.textContent = `${Math.round(pct)}%`;
    hudDist.textContent = `${Math.min(goalTotal, Math.max(0, Math.round(viewDist)))}m / ${goalTotal}m`;

    if (ghostS !== null) {
      const gPct = Math.min(100, Math.max(0, ((ghostS - startOffset) / totalD) * 100));
      progressGhost.style.left = `${gPct}%`;
      progressGhost.style.opacity = '1';
    } else {
      progressGhost.style.opacity = '0';
    }

    // Status Pills (严格跟随当前跟拍车辆的遥测与配件状态)
    if (viewTel) {
      const focusCfg = state.carConfigs[viewIdx];
      const focusMods = focusCfg.mods || [];
      const focusSpring = viewIdx === 2 ? thirdSpringRef : viewIdx === 1 ? secondSpringRef : state.springRef;
      const pills = [];
      if (viewTel.boostActive) pills.push('⚡ 赛道加速带冲刺!');
      if (focusMods.includes('ice')) pills.push(`冰晶剩余 ${Math.round(viewTel.iceRemain * 100)}%`);
      if (focusMods.includes('spring')) {
        pills.push(focusSpring.fired ? '定时推进器已弹射!' : `推进器倒计时 ${Math.max(0, 2.0 - state.raceTime).toFixed(1)}s`);
      }
      if (viewTel.magnetActive) pills.push('磁力吸轨激活');
      if (viewTel.doorActive) pills.push('弹射超车门展开 · 变道超车!');
      if (viewTel.draftFactor > 0.12) pills.push(`尾流加速 +${Math.round(viewTel.draftFactor * 100)}%`);
      if (viewTel.rubbingWall !== 0) pills.push(focusMods.includes('soap') ? '洗洁精零阻贴墙过弯!' : '贴护栏高速滑行过弯!');
      if (focusMods.includes('spoiler') && viewTel.groundedCount === 0) pills.push('晶体尾翼空中稳姿');
      if (focusMods.includes('soap') && viewTel.isFlipped) pills.push('洗洁精翻车丝滑冲刺!');
      else if (viewTel.isFlipped) pills.push('车辆翻覆!');
      statusBadges.innerHTML = pills.map((p) => `<div class="status-pill">${p}</div>`).join('');
    }

    updateF1Leaderboard();
    updateCamera(dt, viewPos, viewSpeed, viewS);
    const rFwd = new THREE.Vector3(1, 0, 0).applyQuaternion(viewQuat);
    const rUp = new THREE.Vector3(0, 1, 0).applyQuaternion(viewQuat);
    const rRight = new THREE.Vector3(0, 0, 1).applyQuaternion(viewQuat);
    drawAttitudeHUD(hudCanvas, rFwd, rRight, rUp, state.camMode !== 4);
  } else {
    const viewIdx = (state.focusCar === 2 && thirdCar) ? 2 : (state.focusCar === 1 && secondCar) ? 1 : 0;
    const viewCar = viewIdx === 2 ? thirdCar : viewIdx === 1 ? secondCar : currentCar;
    const pos = viewCar.rootGroup.position;
    const q = viewCar.rootGroup.quaternion;
    const fwd = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const right = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    const viewHintS = viewIdx === 2 ? thirdCarS : viewIdx === 1 ? secondCarS : state.currentS;
    const viewS = currentTrack.spline.findNearestS(pos, viewHintS);
    updateCamera(dt, pos, 0, viewS);
    drawAttitudeHUD(hudCanvas, fwd, right, up, state.camMode !== 4);
  }

  renderer.render(scene, camera);
}

// --- UI Bindings ---
document.querySelectorAll('#track-selector button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#track-selector button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    loadTrack(btn.dataset.track);
  });
});

function updateWidthLabel(v) {
  const tag = v <= 1.35 ? '贴身风火轮' : v <= 1.85 ? '标准窄道' : v <= 2.45 ? '宽体赛道' : '双车并排宽道';
  valWidth.textContent = `${v.toFixed(2)}× ${tag}`;
}

slWidth.addEventListener('input', () => {
  const v = parseFloat(slWidth.value);
  state.config.trackWidthMult = v;
  if (!state.car2Enabled) state.prevTrackWidthMult = v;
  updateWidthLabel(v);
  loadTrack(state.trackId);
});

const slRailH = document.getElementById('slider-rail-h');
const valRailH = document.getElementById('val-rail-h');
if (slRailH && valRailH) {
  slRailH.addEventListener('input', () => {
    const v = parseFloat(slRailH.value);
    state.config.railHeight = v;
    valRailH.textContent = `${v.toFixed(2)} m`;
    loadTrack(state.trackId);
  });
}

function getActiveCarIndices() {
  const list = [0];
  if (state.car2Enabled) list.push(1);
  if (state.car3Enabled) list.push(2);
  return list;
}

function getTuneCfg() {
  const active = getActiveCarIndices();
  const idx = active.includes(state.tuneCar) ? state.tuneCar : 0;
  return state.carConfigs[idx];
}

const modCountBadge = document.getElementById('mod-count-badge');

function syncTuningUIFromCar() {
  const cfg = getTuneCfg();
  const mods = cfg.mods || [];
  slWeight.value = String(cfg.weightMass);
  valWeight.textContent = `${cfg.weightMass.toFixed(1)} kg`;
  slComX.value = String(cfg.comX);
  valComX.textContent = cfg.comX < -0.05 ? `偏尾 (${cfg.comX.toFixed(2)})` : cfg.comX > 0.05 ? `偏头 (+${cfg.comX.toFixed(2)})` : '居中 (0.00)';
  slComY.value = String(cfg.comY);
  valComY.textContent = cfg.comY < 0 ? `超低 (${cfg.comY.toFixed(2)})` : cfg.comY > 0.25 ? `偏高 (+${cfg.comY.toFixed(2)})` : `标准 (+${cfg.comY.toFixed(2)})`;
  slComZ.value = String(cfg.comZ);
  valComZ.textContent = cfg.comZ < -0.05 ? `偏左 (${cfg.comZ.toFixed(2)})` : cfg.comZ > 0.05 ? `偏右 (+${cfg.comZ.toFixed(2)})` : '居中 (0.00)';
  document.querySelectorAll('#wheel-selector button').forEach((b) => {
    b.classList.toggle('active', b.dataset.wheel === cfg.wheel);
  });
  document.querySelectorAll('#mod-selector button').forEach((b) => {
    const isAct = b.dataset.mod === 'none' ? mods.length === 0 : mods.includes(b.dataset.mod);
    b.classList.toggle('active', isAct);
  });
  if (modCountBadge) modCountBadge.textContent = `${mods.length}/3`;
  const active = getActiveCarIndices();
  document.querySelectorAll('#car-tune-selector button').forEach((b) => {
    const cIdx = Number(b.dataset.car);
    b.classList.toggle('hidden', !active.includes(cIdx));
    b.classList.toggle('active', cIdx === state.tuneCar);
  });
}

const carTuneBar = document.getElementById('car-tune-bar');
document.querySelectorAll('#car-tune-selector button').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.tuneCar = Number(btn.dataset.car);
    syncTuningUIFromCar();
    if (getActiveCarIndices().includes(state.tuneCar)) {
      state.focusCar = state.tuneCar;
      updateFocusCarBtn();
    }
  });
});

slWeight.addEventListener('input', () => {
  const cfg = getTuneCfg();
  cfg.weightMass = parseFloat(slWeight.value);
  valWeight.textContent = `${cfg.weightMass.toFixed(1)} kg`;
  resetToGarage();
});

slComX.addEventListener('input', () => {
  const cfg = getTuneCfg();
  const v = parseFloat(slComX.value);
  cfg.comX = v;
  valComX.textContent = v < -0.05 ? `偏尾 (${v.toFixed(2)})` : v > 0.05 ? `偏头 (+${v.toFixed(2)})` : '居中 (0.00)';
  resetToGarage();
});

slComY.addEventListener('input', () => {
  const cfg = getTuneCfg();
  const v = parseFloat(slComY.value);
  cfg.comY = v;
  valComY.textContent = v < 0 ? `超低 (${v.toFixed(2)})` : v > 0.25 ? `偏高 (+${v.toFixed(2)})` : `标准 (+${v.toFixed(2)})`;
  resetToGarage();
});

slComZ.addEventListener('input', () => {
  const cfg = getTuneCfg();
  const v = parseFloat(slComZ.value);
  cfg.comZ = v;
  valComZ.textContent = v < -0.05 ? `偏左 (${v.toFixed(2)})` : v > 0.05 ? `偏右 (+${v.toFixed(2)})` : '居中 (0.00)';
  resetToGarage();
});

const slBrightness = document.getElementById('slider-brightness');
const valBrightness = document.getElementById('val-brightness');
if (slBrightness && valBrightness) {
  slBrightness.addEventListener('input', () => {
    const v = parseFloat(slBrightness.value);
    renderer.toneMappingExposure = v;
    valBrightness.textContent = `${Math.round((v / 1.15) * 100)}%`;
  });
}

document.querySelectorAll('#wheel-selector button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#wheel-selector button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    getTuneCfg().wheel = btn.dataset.wheel;
    resetToGarage();
  });
});

document.querySelectorAll('#mod-selector button').forEach((btn) => {
  btn.addEventListener('click', () => {
    const cfg = getTuneCfg();
    const id = btn.dataset.mod;
    if (id === 'none') {
      cfg.mods = [];
    } else {
      const idx = cfg.mods.indexOf(id);
      if (idx >= 0) {
        cfg.mods.splice(idx, 1);
      } else {
        if (cfg.mods.length >= 3) cfg.mods.shift(); // 满 3 个时自动替换最早装入的配件
        cfg.mods.push(id);
      }
    }
    syncTuningUIFromCar();
    resetToGarage();
  });
});

btnLaunch.addEventListener('click', launchRace);
btnReset.addEventListener('click', resetToGarage);

const camNames = ['3D追尾', '贴地追尾', '高空俯瞰', '车头前上', '自由视角'];
btnCam.addEventListener('click', () => {
  state.camMode = (state.camMode + 1) % camNames.length;
  btnCam.textContent = `视角: ${camNames[state.camMode]}`;
  if (state.camMode === 4) {
    initFreeCamFromCurrent();
    freeHintEl.classList.remove('hidden');
    renderer.domElement.style.cursor = 'grab';
  } else {
    freeHintEl.classList.add('hidden');
    renderer.domElement.style.cursor = 'default';
  }
});

btnGhost.addEventListener('click', () => {
  ghost.enabled = !ghost.enabled;
  btnGhost.textContent = `影子车: ${ghost.enabled ? '开' : '关'}`;
  btnGhost.classList.toggle('active', ghost.enabled);
  if (!ghost.enabled) ghost.hide();
});

const carLabels = ['红车', '抹茶绿', '珍珠白'];
function updateFocusCarBtn() {
  if (!btnFocusCar) return;
  const active = getActiveCarIndices();
  if (active.length <= 1) {
    state.focusCar = 0;
    state.tuneCar = 0;
    btnFocusCar.classList.add('hidden');
    if (carTuneBar) carTuneBar.classList.add('hidden');
    syncTuningUIFromCar();
  } else {
    if (!active.includes(state.focusCar)) state.focusCar = 0;
    if (!active.includes(state.tuneCar)) state.tuneCar = 0;
    btnFocusCar.classList.remove('hidden');
    if (carTuneBar) carTuneBar.classList.remove('hidden');
    btnFocusCar.textContent = `跟拍: ${carLabels[state.focusCar]}`;
    btnFocusCar.classList.toggle('active', state.focusCar !== 0);
    syncTuningUIFromCar();
  }
}

if (btnFocusCar) {
  btnFocusCar.addEventListener('click', () => {
    const active = getActiveCarIndices();
    if (active.length <= 1) return;
    const pos = active.indexOf(state.focusCar);
    state.focusCar = active[(pos + 1) % active.length];
    updateFocusCarBtn();
  });
}

function syncMultiCarTrackWidth(wasMulti) {
  const isMulti = state.car2Enabled || state.car3Enabled;
  if (!wasMulti && isMulti) {
    state.prevTrackWidthMult = state.config.trackWidthMult;
    const doubled = Math.min(3.6, +(state.prevTrackWidthMult * 2).toFixed(2));
    state.config.trackWidthMult = doubled;
    slWidth.value = String(doubled);
    updateWidthLabel(doubled);
  } else if (wasMulti && !isMulti) {
    const restored = state.prevTrackWidthMult || 1.32;
    state.config.trackWidthMult = restored;
    slWidth.value = String(restored);
    updateWidthLabel(restored);
  }
}

if (btnCar2) {
  btnCar2.addEventListener('click', () => {
    const wasMulti = state.car2Enabled || state.car3Enabled;
    state.car2Enabled = !state.car2Enabled;
    btnCar2.textContent = state.car2Enabled ? '第二辆车: 开' : '+ 第二辆车';
    btnCar2.classList.toggle('active', state.car2Enabled);
    syncMultiCarTrackWidth(wasMulti);
    updateFocusCarBtn();
    loadTrack(state.trackId);
  });
}

if (btnCar3) {
  btnCar3.addEventListener('click', () => {
    const wasMulti = state.car2Enabled || state.car3Enabled;
    state.car3Enabled = !state.car3Enabled;
    btnCar3.textContent = state.car3Enabled ? '第三辆车: 开' : '+ 第三辆车(白)';
    btnCar3.classList.toggle('active', state.car3Enabled);
    syncMultiCarTrackWidth(wasMulti);
    updateFocusCarBtn();
    loadTrack(state.trackId);
  });
}

if (btnLights) {
  btnLights.addEventListener('click', () => {
    studioLightsGroup.visible = !studioLightsGroup.visible;
    btnLights.textContent = `光源: ${studioLightsGroup.visible ? '显示' : '隐藏'}`;
    btnLights.classList.toggle('active', studioLightsGroup.visible);
  });
}

// Free Camera Mouse & Touch Controls
renderer.domElement.addEventListener('mousedown', (e) => {
  if (state.camMode !== 4) return;
  state.freeCam.dragging = true;
  state.freeCam.lastX = e.clientX;
  state.freeCam.lastY = e.clientY;
  renderer.domElement.style.cursor = 'grabbing';
});
window.addEventListener('mousemove', (e) => {
  if (state.camMode !== 4 || !state.freeCam.dragging) return;
  const dx = e.clientX - state.freeCam.lastX;
  const dy = e.clientY - state.freeCam.lastY;
  state.freeCam.lastX = e.clientX;
  state.freeCam.lastY = e.clientY;
  state.freeCam.yaw += dx * 0.005;
  state.freeCam.pitch = THREE.MathUtils.clamp(state.freeCam.pitch - dy * 0.005, -1.45, 1.45);
});
window.addEventListener('mouseup', () => {
  if (state.freeCam.dragging) {
    state.freeCam.dragging = false;
    if (state.camMode === 4) renderer.domElement.style.cursor = 'grab';
  }
});
renderer.domElement.addEventListener('wheel', (e) => {
  if (state.camMode !== 4) return;
  e.preventDefault();
  const fc = state.freeCam;
  const step = -Math.sign(e.deltaY) * 6.5;
  const cy = Math.cos(fc.yaw), sy = Math.sin(fc.yaw);
  const cp = Math.cos(fc.pitch), sp = Math.sin(fc.pitch);
  fc.x += cy * cp * step;
  fc.y += sp * step;
  fc.z += sy * cp * step;
}, { passive: false });

window.addEventListener('keydown', (e) => {
  state.keys[e.code] = true;
  if (noticeModal && !noticeModal.classList.contains('hidden')) {
    if (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      noticeModal.classList.add('hidden');
    }
    return;
  }
  if (e.code === 'Space') {
    e.preventDefault();
    if (raceComplete || state.mode === 'finished') resetToGarage();
    else launchRace();
  } else if (e.code === 'KeyR') resetToGarage();
  else if (e.code === 'KeyC') btnCam.click();
  else if ((e.code === 'Tab' || e.code === 'KeyV') && (state.car2Enabled || state.car3Enabled)) {
    e.preventDefault();
    btnFocusCar.click();
  }
});
window.addEventListener('keyup', (e) => { state.keys[e.code] = false; });

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  resizeHud();
});

// Collapsible Top Toolbar Buttons (视角 / 影子车 / 加车 / 跟拍 / 光源 一键收起)
if (btnToggleToolbar && toolbarButtons) {
  btnToggleToolbar.addEventListener('click', () => {
    const collapsed = toolbarButtons.classList.toggle('collapsed');
    btnToggleToolbar.textContent = collapsed ? '展开工具 ▾' : '收起工具 ▴';
  });
}

// Collapsible Right Tuning Panel (works on BOTH desktop and mobile!)
const btnTogglePanel = document.getElementById('btn-toggle-panel');
const btnClosePanel = document.getElementById('btn-close-panel');
const sidePanel = document.getElementById('side-panel');

function setPanelCollapsed(collapsed) {
  if (!sidePanel) return;
  sidePanel.classList.toggle('collapsed', collapsed);
  document.body.classList.toggle('panel-collapsed', collapsed);
  if (btnTogglePanel) {
    btnTogglePanel.textContent = collapsed ? '◂ 展开调校' : '收起调校 ▸';
  }
}

if (sidePanel && window.innerWidth <= 900) {
  setPanelCollapsed(true);
}
if (btnTogglePanel && sidePanel) {
  btnTogglePanel.addEventListener('click', () => {
    setPanelCollapsed(!sidePanel.classList.contains('collapsed'));
  });
}
if (btnClosePanel && sidePanel) {
  btnClosePanel.addEventListener('click', () => {
    setPanelCollapsed(true);
  });
}

// Double-tap (mobile) & Double-click (desktop) on 3D canvas to Launch / Reset!
function handleDoubleTapLaunch() {
  if (noticeModal && !noticeModal.classList.contains('hidden')) return;
  if (sidePanel && window.innerWidth <= 900 && !sidePanel.classList.contains('collapsed')) {
    setPanelCollapsed(true);
  }
  if (raceComplete || state.mode === 'finished') resetToGarage();
  else launchRace();
}

renderer.domElement.addEventListener('dblclick', (e) => {
  if (state.camMode === 4) return;
  e.preventDefault();
  handleDoubleTapLaunch();
});

let lastTapTime = 0;
let lastTapX = 0;
let lastTapY = 0;
let touchMoved = false;

renderer.domElement.addEventListener('touchstart', (e) => {
  if (e.touches.length !== 1) return;
  touchMoved = false;
  if (state.camMode === 4) {
    state.freeCam.dragging = true;
    state.freeCam.lastX = e.touches[0].clientX;
    state.freeCam.lastY = e.touches[0].clientY;
  }
}, { passive: true });

renderer.domElement.addEventListener('touchmove', (e) => {
  if (e.touches.length !== 1) return;
  const tx = e.touches[0].clientX;
  const ty = e.touches[0].clientY;
  if (state.camMode === 4 && state.freeCam.dragging) {
    const dx = tx - state.freeCam.lastX;
    const dy = ty - state.freeCam.lastY;
    if (Math.hypot(dx, dy) > 4) touchMoved = true;
    state.freeCam.lastX = tx;
    state.freeCam.lastY = ty;
    state.freeCam.yaw += dx * 0.006;
    state.freeCam.pitch = THREE.MathUtils.clamp(state.freeCam.pitch - dy * 0.006, -1.45, 1.45);
  } else {
    touchMoved = true;
  }
}, { passive: true });

renderer.domElement.addEventListener('touchend', (e) => {
  state.freeCam.dragging = false;
  if (touchMoved || e.changedTouches.length !== 1) return;
  const now = performance.now();
  const tx = e.changedTouches[0].clientX;
  const ty = e.changedTouches[0].clientY;
  if (now - lastTapTime < 340 && Math.hypot(tx - lastTapX, ty - lastTapY) < 40) {
    e.preventDefault();
    lastTapTime = 0;
    handleDoubleTapLaunch();
  } else {
    lastTapTime = now;
    lastTapX = tx;
    lastTapY = ty;
  }
}, { passive: false });

// --- Update Announcement Modal (always shown on page refresh) ---
const noticeModal = document.getElementById('notice-modal');
if (noticeModal) {
  document.getElementById('notice-ver').textContent = LATEST_BUILD.version;
  document.getElementById('notice-time').textContent = LATEST_BUILD.time;
  document.getElementById('notice-title').textContent = LATEST_BUILD.title;
  document.getElementById('notice-list').innerHTML = LATEST_BUILD.notes
    .map((n) => `<li>${n}</li>`)
    .join('');

  const closeNotice = () => noticeModal.classList.add('hidden');
  document.getElementById('btn-close-notice').addEventListener('click', closeNotice);
  noticeModal.addEventListener('click', (e) => {
    if (e.target === noticeModal) closeNotice();
  });
}

// --- Boot Rapier3D WASM ---
async function boot() {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: -42.0, z: 0 }); // 匹配风火轮微缩比例的高重力加速度，放手即弹射起飞！
  // 提高 Rapier 约束求解器迭代次数（默认仅 4 次），让双车贴身挤兑与弯道约束平滑收敛、彻底消除多体抽搐！
  if (world.integrationParameters) {
    world.integrationParameters.numSolverIterations = 12;
    world.integrationParameters.numAdditionalFrictionIterations = 4;
  }
  loadingOverlay.classList.add('hidden');
  loadTrack('hotwheels');
  requestAnimationFrame(animate);
}

boot().catch((err) => {
  console.error(err);
  loadingOverlay.textContent = `物理引擎加载失败: ${err.message}`;
});
