import { ENERGY_SPLIT, ENERGY_MERGE } from './energyTrack.js?v=189';
import { createPitDirector } from './pitDirector.js?v=186';
import { createRollingSound, distanceGain, sleepAudio } from './gameAudio.js?v=186';
import { loadGarage } from './garage.js?v=183';
import { createTunnel } from './tunnel.js?v=194';
import * as THREE from 'three';
import RAPIER from 'rapier3d';
import { buildTrackEntities, TRACK_META } from './tracks.js?v=189';
import { buildRapierCar, resolveCarPairSeparation } from './car.js?v=200';
import { GhostSystem } from './ghost.js?v=191';
import { drawAttitudeHUD } from './hud.js?v=180';
import { LATEST_BUILD } from './changelog.js?v=202';
import { createF1Strategist } from './ai_strategist.js?v=180';
import { createDynamicComController } from './dynamicCom.js?v=190';
import { createCrystalShardFX } from './fx.js?v=180';
import { createSunlitGalleryEnvironment } from './environment.js?v=180';
import { createSpeedBlurPass } from './speedBlur.js?v=202';
import { createMultiplayerManager } from './multiplayer.js?v=198';
import { createWorkbench } from './workbench.js?v=200';
import { cloneWorkbenchBuild } from './workbenchData.js?v=200';
import {
  attachSpatialInteractions,
  createMeshTopologyRadar,
  createArCarPins,
  scrambleDecode,
  playTactileClick,
} from './paddockUi.js?v=197';

const f1Strategist = createF1Strategist();
const dynamicCom = createDynamicComController();

function makeDefaultCarConfig() {
  return {
    weightMass: 3.0,
    comX: 0.0,  // -1.0 (车尾) .. +1.0 (车头)
    comY: 0.05, // -0.10 (超低重心) .. +0.55 (高重心)
    comZ: 0.0,  // -0.55 (偏左) .. +0.55 (偏右)
    wheel: 'standard',
    mods: ['doors'], // 默认装配弹射超车门（最多同时安装 3 个配件）
    aiEnabled: true, // 默认全部车辆开启 AI 托管进站策略（仅 F1 闭环赛制生效）
    pitSetup: {
      enabled: false, // 是否在下一次进站多花 +1.0s 应用预配改装与调校
      weightMass: 3.0,
      comX: 0.0,
      comY: 0.05,
      comZ: 0.0,
      wheel: 'standard',
      mods: ['doors'],
    },
  };
}

// --- App State ---
const state = {
  mode: 'garage', // garage | racing | finished
  trackId: 'hotwheels',
  camMode: 0, // 0: 3D追尾, 1: 贴地追尾, 2: 高空俯瞰, 3: 车头前上, 4: 自由视角
  car2Enabled: false,
  car3Enabled: false,
  car4Enabled: false,
  car5Enabled: false,
  focusCar: 0, // 0: 红车, 1: 抹茶绿, 2: 珍珠白, 3: 暗夜黑, 4: 银箭W17
  tuneCar: 0,
  tuneMode: 'garage', // 'garage' | 'pit' (预配下次进站改装调校，不重置比赛！)
  nightMode: false,   // 手动切换日间 / 夜间模式（夜间启用高空隐藏固定光源与 P 房夜灯）
  liveComMode: false, // 进入实时重心调整模式（WASD 控制前后左右，OL 控制上下，无需重置比赛）
  paddockOpen: false, // 3D 空间联机展厅是否打开
  prevTrackWidthMult: 1.32,
  config: {
    trackWidthMult: 1.32,
    railHeight: 0.58,
    f1Laps: 5,
  },
  carConfigs: [
    makeDefaultCarConfig(),
    makeDefaultCarConfig(),
    makeDefaultCarConfig(),
    makeDefaultCarConfig(),
    makeDefaultCarConfig(),
  ],
  raceTime: 0,
  topSpeedKmh: 0,
  lastSpeedKmh: 0,
  springRef: { fired: false },
  wasFlipped: false,
  stallTimer: 0,
  currentS: 5,
  freeCam: { x: 0, y: 48, z: 25, yaw: 0, pitch: -0.35, dragging: false, lastX: 0, lastY: 0, initialized: false, trackId: null },
  keys: {},
};

// --- Three.js Scene & Renderer ---
const container = document.getElementById('canvas-container');
const hudCanvas = document.getElementById('hud-canvas');

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xede9e0);
scene.fog = new THREE.Fog(0xede9e0, 210, 860);

const isMobileDevice = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
const camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.2, 2200);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.94;
const speedBlur = createSpeedBlurPass(renderer, isMobileDevice);
container.appendChild(renderer.domElement);

renderer.domElement.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  if (raceBanner) {
    raceBanner.textContent = '⚠️ 浏览器显存被系统回收，请刷新页面继续';
    raceBanner.classList.remove('hidden');
  }
});

// The attitude overlay & Three.js WebGL renderer dynamically track #canvas-container's real rect
// (fullscreen normally, OR crisp top 16:9 widescreen landscape stage when mobile portrait tuning/paddock is open!)
const hudOrientation = new THREE.Quaternion();
let hudVisible = false;
let _lastVpW = 0;
let _lastVpH = 0;
function getViewportRect() {
  const r = container.getBoundingClientRect();
  return {
    left: r.left,
    top: r.top,
    width: Math.max(1, Math.round(r.width || window.innerWidth)),
    height: Math.max(1, Math.round(r.height || window.innerHeight)),
  };
}
function resizeHud() {
  hudVisible = false;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const { width, height } = getViewportRect();
  hudCanvas.width = Math.floor(width * dpr);
  hudCanvas.height = Math.floor(height * dpr);
}
function syncViewportSize(force = false) {
  const { width, height } = getViewportRect();
  if (!force && width === _lastVpW && height === _lastVpH) return;
  _lastVpW = width;
  _lastVpH = height;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
  resizeHud();
  if (!force) requestFrame();
}
syncViewportSize(true);
if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(() => syncViewportSize(false)).observe(container);
}

// --- Photorealistic Sunlit Modern Architectural Collector's Hall (CC0 Poly Haven HDRI + PBR Oak/Plaster!) ---
const sunlitGallery = createSunlitGalleryEnvironment(scene, renderer, isMobileDevice);

// --- Warm Sun + Cool Sky + Warm Oak Floor Bounce Lighting ---
const hemiLight = new THREE.HemisphereLight(0xe4f1ff, 0xb8966e, 0.58);
scene.add(hemiLight);

const dirLight = new THREE.DirectionalLight(0xfff1d6, 2.25);
dirLight.position.set(72, 102, -95);
dirLight.target.position.set(30, 35, 5);
dirLight.castShadow = true;
dirLight.shadow.mapSize.width = isMobileDevice ? 1536 : 2048;
dirLight.shadow.mapSize.height = isMobileDevice ? 1536 : 2048;
dirLight.shadow.camera.near = 10;
dirLight.shadow.camera.far = 520;
// 100% 静态世界空间太阳阴影（覆盖整条赛道，绝不追着车跑！）
const shadowD = 135;
dirLight.shadow.camera.left = -shadowD;
dirLight.shadow.camera.right = shadowD;
dirLight.shadow.camera.top = shadowD;
dirLight.shadow.camera.bottom = -shadowD;
dirLight.shadow.bias = -0.0005;
dirLight.shadow.normalBias = 0.035;
scene.add(dirLight);
scene.add(dirLight.target);

// 夜间模式高空隐藏固定光源（3 盏无模型世界空间高空柔光点光源，零卡顿、全赛道均匀常亮且车壳高光通透！）
const nightSkyLights = [
  new THREE.PointLight(0xfff1dc, 0, 260, 1.35),
  new THREE.PointLight(0xe4f0ff, 0, 260, 1.35),
  new THREE.PointLight(0xfff1dc, 0, 260, 1.35),
];
for (const sl of nightSkyLights) {
  sl.position.set(0, 85, 0);
  scene.add(sl);
}

function applyDayNightMode() {
  invalidateShadows();
  const isNight = !!state.nightMode;
  document.body.classList.toggle('night-mode', isNight);
  sunlitGallery.setNightMode(isNight);
  if (currentTrack && currentTrack.setNightMode) {
    currentTrack.setNightMode(isNight);
  }
  if (isNight) {
    hemiLight.color.setHex(0x3a5480);
    hemiLight.groundColor.setHex(0x141720);
    hemiLight.intensity = 0.36;
    dirLight.color.setHex(0x88b0e6);
    dirLight.intensity = 0.55;
    renderer.toneMappingExposure = 1.02;
    for (let i = 0; i < nightSkyLights.length; i++) {
      nightSkyLights[i].intensity = i === 1 ? 260 : 220;
    }
  } else {
    hemiLight.color.setHex(0xe4f1ff);
    hemiLight.groundColor.setHex(0xb8966e);
    hemiLight.intensity = 0.58;
    dirLight.color.setHex(0xfff1d6);
    dirLight.intensity = 2.25;
    renderer.toneMappingExposure = 0.94;
    for (let i = 0; i < nightSkyLights.length; i++) {
      nightSkyLights[i].intensity = 0;
    }
  }
}

// 单 DrawCall 写实蓝紫高光水晶碎屑贴图特效系统（零 3D 粒子实体开销！）
const crystalFX = createCrystalShardFX(scene, isMobileDevice ? 130 : 200);

// --- Physics & Entities (populated after RAPIER.init) ---
let world = null;
let worldPoisoned = false;
let currentTrack = null;

function recreatePhysicsWorld() {
  for (let i = 0; i < carEntities.length; i++) {
    if (carEntities[i]) {
      carEntities[i].dispose();
      carEntities[i] = null;
    }
  }
  if (currentTrack) {
    currentTrack.dispose();
    currentTrack = null;
  }
  if (world) {
    try { world.free(); } catch {}
    world = null;
  }
  world = new RAPIER.World({ x: 0, y: -42.0, z: 0 });
  worldPoisoned = false;
}
const CAR_META = [
  { idx: 0, code: 'ROS', driverCode: 'ROS', driverName: 'M. Rossi',  name: '红车F40', colorCss: '#e10600', paintColor: 0xd40e0e, livery: null,  model: 'f40' },
  { idx: 1, code: 'SAT', driverCode: 'SAT', driverName: 'K. Sato',   name: '抹茶绿',  colorCss: '#7c9473', paintColor: 0x7c9473, livery: null,  model: 'f40' },
  { idx: 2, code: 'VAL', driverCode: 'VAL', driverName: 'L. Valen',  name: '珍珠白',  colorCss: '#f0f2f5', paintColor: 0xf0f2f5, livery: null,  model: 'f40' },
  { idx: 3, code: 'NOV', driverCode: 'NOV', driverName: 'A. Novak',  name: '暗夜黑',  colorCss: '#2c303a', paintColor: 0x16181e, livery: null,  model: 'f40' },
  { idx: 4, code: 'SIL', driverCode: 'SIL', driverName: 'M. Silver', name: '银箭W17', colorCss: 'linear-gradient(180deg,#9ba4ae 0%,#00d2be 50%,#9ba4ae 100%)', paintColor: 0x9ba4ae, livery: 'w17', model: 'f40' },
];
function getDriverDisplayName(idx, short = false) {
  const mpName = typeof mp !== 'undefined' && mp && mp.isOnline ? mp.getSlotPlayerName(idx) : null;
  if (mpName) return mpName;
  const m = CAR_META[idx];
  if (!m) return `P${idx + 1}`;
  return short ? m.driverCode : m.driverName;
}
const carEntities = [null, null, null, null, null];
const carS = [5, 5, 5, 5, 5];
const carSpeeds = [0, 0, 0, 0, 0];
const carSpringRefs = [
  { fired: false }, { fired: false }, { fired: false }, { fired: false }, { fired: false },
];
const carRaceStates = CAR_META.map((_, i) => ({
  status: 'ready', lap: 1, prevS: 5, finishTime: null, stallTimer: 0, maxDist: 5, noProgressTimer: 0, lapStartTime: 0, bestLapTime: Infinity, telemetry: null, prevRank: i,
}));
const f1RowNodes = new Map();
let raceComplete = false;
let fastestLap = { carIdx: -1, time: Infinity };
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
const btnCar4 = document.getElementById('btn-car4');
const btnCar5 = document.getElementById('btn-car5');
const btnFocusCar = document.getElementById('btn-focus-car');
const btnBox = document.getElementById('btn-box');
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

const comPad = document.getElementById('com-pad');
const comOrb = document.getElementById('com-orb');
const comLineX = document.getElementById('com-line-x');
const comLineZ = document.getElementById('com-line-z');
const comYPad = document.getElementById('com-y-pad');
const comYFill = document.getElementById('com-y-fill');
const comYKnob = document.getElementById('com-y-knob');
const comModePill = document.getElementById('com-mode-pill');
const comAiStatus = document.getElementById('com-ai-status');
const btnComReset = document.getElementById('btn-com-reset');
const btnLiveCom = document.getElementById('btn-live-com');
const btnLiveComLabel = document.getElementById('btn-live-com-label');
const liveComHud = document.getElementById('live-com-hud');
const btnLiveComExit = document.getElementById('btn-live-com-exit');
const hudComPad = document.getElementById('hud-com-pad');
const hudComOrb = document.getElementById('hud-com-orb');
const hudComLineX = document.getElementById('hud-com-line-x');
const hudComLineZ = document.getElementById('hud-com-line-z');
const hudComYPad = document.getElementById('hud-com-y-pad');
const hudComYFill = document.getElementById('hud-com-y-fill');
const hudComYKnob = document.getElementById('hud-com-y-knob');
const liveComKeyEls = Array.from(document.querySelectorAll('#live-com-hud [data-ckey]'));

const COM_X_MIN = -1.0, COM_X_MAX = 1.0;
const COM_Y_MIN = -0.10, COM_Y_MAX = 0.55;
const COM_Z_MIN = -0.55, COM_Z_MAX = 0.55;

function renderComInstrument(x, y, z, pillText = null, pillKind = '', statusText = null) {
  const cx = THREE.MathUtils.clamp(x, COM_X_MIN, COM_X_MAX);
  const cy = THREE.MathUtils.clamp(y, COM_Y_MIN, COM_Y_MAX);
  const cz = THREE.MathUtils.clamp(z, COM_Z_MIN, COM_Z_MAX);

  // Map Z (-0.55..+0.55) -> horizontal 16%..84% inside car silhouette, X (+1.0 front..-1.0 rear) -> vertical 14%..86%
  const uPct = 50 + (cz / COM_Z_MAX) * 34;
  const vPct = 50 - (cx / COM_X_MAX) * 36;
  const yNorm = THREE.MathUtils.clamp((cy - COM_Y_MIN) / (COM_Y_MAX - COM_Y_MIN), 0, 1);
  const yPct = yNorm * 100;
  const orbScale = (0.86 + yNorm * 0.34).toFixed(3);

  if (comOrb) {
    comOrb.style.left = `${uPct.toFixed(2)}%`;
    comOrb.style.top = `${vPct.toFixed(2)}%`;
    comOrb.style.transform = `translate(-50%, -50%) scale(${orbScale})`;
  }
  if (comLineX) comLineX.style.top = `${vPct.toFixed(2)}%`;
  if (comLineZ) comLineZ.style.left = `${uPct.toFixed(2)}%`;
  if (comYFill) comYFill.style.height = `${yPct.toFixed(1)}%`;
  if (comYKnob) comYKnob.style.bottom = `${yPct.toFixed(1)}%`;

  if (hudComOrb) {
    hudComOrb.style.left = `${uPct.toFixed(2)}%`;
    hudComOrb.style.top = `${vPct.toFixed(2)}%`;
    hudComOrb.style.transform = `translate(-50%, -50%) scale(${orbScale})`;
  }
  if (hudComLineX) hudComLineX.style.top = `${vPct.toFixed(2)}%`;
  if (hudComLineZ) hudComLineZ.style.left = `${uPct.toFixed(2)}%`;
  if (hudComYFill) hudComYFill.style.height = `${yPct.toFixed(1)}%`;
  if (hudComYKnob) hudComYKnob.style.bottom = `${yPct.toFixed(1)}%`;

  if (slComX) slComX.value = cx.toFixed(2);
  if (slComY) slComY.value = cy.toFixed(2);
  if (slComZ) slComZ.value = cz.toFixed(2);
  if (valComX) valComX.textContent = cx > 0.01 ? `+${cx.toFixed(2)}` : cx.toFixed(2);
  if (valComZ) valComZ.textContent = cz > 0.01 ? `+${cz.toFixed(2)}` : cz.toFixed(2);
  if (valComY) valComY.textContent = cy >= 0 ? `+${cy.toFixed(2)}` : cy.toFixed(2);

  if (comModePill && pillText !== null) {
    comModePill.textContent = pillText;
    comModePill.classList.toggle('live', pillKind === 'live');
    comModePill.classList.toggle('ai', pillKind === 'ai');
  }
  if (comAiStatus && statusText !== null) {
    comAiStatus.textContent = statusText;
  }
}

function setLiveComMode(enabled) {
  state.liveComMode = !!enabled;
  if (btnLiveCom) btnLiveCom.classList.toggle('active', state.liveComMode);
  if (btnLiveComLabel) {
    btnLiveComLabel.textContent = state.liveComMode
      ? '退出实时重心调整 (WASD / OL)'
      : '进入实时重心调整 (WASD / OL)';
  }
  if (comPad) comPad.classList.toggle('live-active', state.liveComMode);
  if (liveComHud) liveComHud.classList.toggle('hidden', !state.liveComMode);
  if (!state.liveComMode) {
    for (let i = 0; i < liveComKeyEls.length; i++) liveComKeyEls[i].classList.remove('pressed');
  }
  const focusIdx = carEntities[state.focusCar] ? state.focusCar : 0;
  const focusEnt = carEntities[focusIdx];
  const live = focusEnt && focusEnt.getLiveCom ? focusEnt.getLiveCom() : null;
  const cfg = getActiveTuneTarget();
  renderComInstrument(
    live ? live.x : cfg.comX,
    live ? live.y : cfg.comY,
    live ? live.z : cfg.comZ,
    state.liveComMode ? '⚡ 实时操控' : (state.mode === 'racing' && state.carConfigs[focusIdx]?.aiEnabled ? '🤖 AI 控重' : '静态预设'),
    state.liveComMode ? 'live' : (state.mode === 'racing' && state.carConfigs[focusIdx]?.aiEnabled ? 'ai' : ''),
    state.liveComMode ? 'WASD 前后左右 · OL 上下 · 实时生效不重置比赛' : 'W/S 前后 · A/D 左右 · O/L 上下 · 可直接拖动金球'
  );
  requestFrame();
}

const pitDirector = createPitDirector();
const rolling = createRollingSound(
  document.getElementById('slider-roll'), document.getElementById('val-roll'),
  () => state.mode === 'racing' && !tunnel.open && !document.hidden
);
const f1LapsRow = document.getElementById('f1-laps-row');
const slF1Laps = document.getElementById('slider-f1-laps');
const valF1Laps = document.getElementById('val-f1-laps');

// --- Track & Car Lifecycle ---
function pitCar(i) {
  const { paintColor, name, code, pitName } = CAR_META[i];
  return { idx: i, paintColor, name: pitName || name, code };
}

const energyRouteButton = document.getElementById('btn-energy-route');
const energyResults = document.getElementById('energy-results');
const energyLanes = [];
const energyRuns = [];
const energyLast = {};
let startingLane = 'low';

function carSpline(idx) {
  return currentTrack.lanes?.[energyLanes[idx]] ?? currentTrack.spline;
}

function updateEnergyResults() {
  if (!currentTrack.lanes) return;
  energyRouteButton.disabled = state.mode === 'racing';
  energyRouteButton.textContent = startingLane === 'low' ? '红车走低线 · 点击换线' : '红车走高线 · 点击换线';
  const active = getActiveCarIndices();
  const results = energyLanes.map((lane, idx) => {
    const run = energyRuns[idx];
    const label = lane === 'low' ? '低线' : '高线';
    const tag = active.length > 1 ? CAR_META[idx].code + ' ' : '';
    if (carRaceStates[idx].status === 'dnf') return `${tag}${label}未完赛`;
    if (run?.result) return `${tag}${label} ${run.result}`;
    return null;
  }).filter(Boolean);
  const solo = ['low', 'high'].filter(lane => energyLast[lane]).map(lane =>
    `${lane === 'low' ? '低线' : '高线'} ${energyLast[lane]}`);
  const content = (active.length === 1 && solo.length && carRaceStates[0].status !== 'dnf' ? solo : results).join('　|　');
  if (energyResults.textContent !== content) energyResults.textContent = content;
}

energyRouteButton.addEventListener('click', () => {
  if (!currentTrack?.lanes || state.mode === 'racing') return;
  if (mp && mp.isClient) return;
  startingLane = startingLane === 'low' ? 'high' : 'low';
  resetToGarage();
  if (mp && mp.isHost) mp.broadcastLobby();
});

function loadTrack(trackId) {
  state.trackId = trackId;
  if (worldPoisoned) {
    recreatePhysicsWorld();
  }
  if (currentTrack) currentTrack.dispose();
  const pitCars = getActiveCarIndices().map(pitCar);
  currentTrack = buildTrackEntities(trackId, state.config.trackWidthMult, state.config.railHeight, scene, world, RAPIER, pitCars);
  energyRouteButton.hidden = !currentTrack.lanes;
  energyResults.hidden = !currentTrack.lanes;
  if (currentTrack.setNightMode) currentTrack.setNightMode(state.nightMode);
  if (currentTrack.spline.isLoop) {
    currentTrack.spline.totalLaps = state.config.f1Laps || 5;
  }
  if (f1LapsRow) {
    f1LapsRow.classList.toggle('hidden', !currentTrack.spline.isLoop);
  }
  document.getElementById('energy-width-row').hidden = !!currentTrack.lanes;
  updateBoxBtnUI();
  const hallBounds = sunlitGallery.fitToTrack(currentTrack.spline, currentTrack.floorY);
  // 将 3 盏隐藏的夜间高空固定光源均匀悬置在当前赛道正上方（不显示任何光源模型！）
  const skyY = hallBounds.cy + Math.max(46, hallBounds.halfRadius * 0.48);
  const spread = Math.max(36, hallBounds.halfRadius * 0.55);
  nightSkyLights[0].position.set(hallBounds.cx - spread, skyY, hallBounds.cz - spread * 0.35);
  nightSkyLights[1].position.set(hallBounds.cx,          skyY + 8, hallBounds.cz + spread * 0.15);
  nightSkyLights[2].position.set(hallBounds.cx + spread, skyY, hallBounds.cz - spread * 0.25);
  // 将太阳主光阴影盒 100% 静态锁死在整条赛道包围盒上（零追车阴影移动！）
  const sRad = Math.max(75, Math.min(260, hallBounds.halfRadius));
  dirLight.target.position.set(hallBounds.cx, hallBounds.cy, hallBounds.cz);
  dirLight.position.set(
    hallBounds.cx + sunlitGallery.sunDir.x * (sRad * 1.8 + 75),
    hallBounds.cy + sunlitGallery.sunDir.y * (sRad * 1.8 + 75),
    hallBounds.cz + sunlitGallery.sunDir.z * (sRad * 1.8 + 75)
  );
  dirLight.shadow.camera.left = -sRad;
  dirLight.shadow.camera.right = sRad;
  dirLight.shadow.camera.top = sRad;
  dirLight.shadow.camera.bottom = -sRad;
  dirLight.shadow.camera.near = 10;
  dirLight.shadow.camera.far = sRad * 4.5 + 160;
  dirLight.shadow.camera.updateProjectionMatrix();
  dirLight.target.updateMatrixWorld();
  trackDesc.textContent = TRACK_META[trackId].desc;

  const best = ghost.loadBest(trackId);
  hudBest.innerHTML = best ? `${best.time.toFixed(2)}<small>s</small>` : `--.--<small>s</small>`;
  resetToGarage();
}

function rebuildCar() {
  if (!currentTrack) return;
  for (let i = 0; i < carEntities.length; i++) {
    if (carEntities[i]) {
      carEntities[i].dispose();
      carEntities[i] = null;
    }
  }
  const startS = currentTrack.spline.startS;
  const startFrame = currentTrack.spline.sample(startS);
  const active = getActiveCarIndices();
  const baseHW = currentTrack.hw * (startFrame.widthMult || 1.0);
  const sideLaneOff = active.length > 1 ? Math.max(0.92, Math.min(baseHW - 0.86, 1.08)) : 0;

  // 智能 F1 排位发车网格：
  // - 1 车：居中发车
  // - 2 车：左右并排发车
  // - 3+ 车：若珍珠白 (2号) 在场则自动占据最前方杆位领跑；其余车辆按 2 车一排、行距 4.8m 整齐列阵！
  const gridSlots = new Map();
  if (active.length === 1) {
    gridSlots.set(active[0], { s: startS, lat: 0 });
  } else if (active.length === 2) {
    gridSlots.set(active[0], { s: startS, lat: -sideLaneOff });
    gridSlots.set(active[1], { s: startS, lat:  sideLaneOff });
  } else {
    const rest = active.filter((idx) => idx !== 2);
    const hasWhite = active.includes(2);
    // Calculate how many rows of 2 are behind White (or total rows)
    const numRows = Math.ceil(rest.length / 2);
    // Row 0 is backmost at startS; higher rows sit forward (+4.8m per row) so all cars stay >= startS!
    for (let r = 0; r < numRows; r++) {
      const rowS = startS + (numRows - 1 - r) * 4.8;
      const cL = rest[r * 2];
      const cR = rest[r * 2 + 1];
      if (cL !== undefined && cR !== undefined) {
        gridSlots.set(cL, { s: rowS, lat: -sideLaneOff });
        gridSlots.set(cR, { s: rowS, lat:  sideLaneOff });
      } else if (cL !== undefined) {
        gridSlots.set(cL, { s: rowS, lat: 0 });
      }
    }
    if (hasWhite) {
      gridSlots.set(2, { s: startS + numRows * 4.8, lat: 0 });
    }
  }

  if (currentTrack.lanes) {
    energyLanes.length = 0;
    energyRuns.length = 0;
    active.forEach((idx, order) => {
      energyLanes[idx] = order % 2 === 0 ? startingLane : (startingLane === 'low' ? 'high' : 'low');
      energyRuns[idx] = {};
      gridSlots.set(idx, { s: startS + (Math.ceil(active.length / 2) - 1 - Math.floor(order / 2)) * 4.8, lat: 0 });
    });
  }
  for (const idx of active) {
    const slot = gridSlots.get(idx);
    const fr = carSpline(idx).sample(slot.s);
    const meta = CAR_META[idx];
    carS[idx] = slot.s;
    carSpeeds[idx] = 0;
    carSpringRefs[idx].fired = false;
    carRaceStates[idx].prevS = slot.s;
    carRaceStates[idx].maxDist = slot.s;
    carRaceStates[idx].noProgressTimer = 0;
    carEntities[idx] = buildRapierCar(
      { ...state.config, ...state.carConfigs[idx] },
      fr,
      scene,
      world,
      RAPIER,
      currentTrack.trackCollider.handle,
      { carIdx: idx, enableDraft: active.length > 1, facetCar: garage.get(idx), paintColor: meta.paintColor, livery: meta.livery, model: meta.model, lateralOffset: slot.lat }
    );
    if (state.carConfigs[idx]?.pitSetup?.enabled) {
      pushPitSetupToLiveCar(idx);
    }
  }
  state.currentS = carS[0];

  // Snap camera behind focused car on rebuild
  const focusIdx = active.includes(state.focusCar) ? state.focusCar : 0;
  const focusEnt = carEntities[focusIdx] || carEntities[0];
  const focusFr = carSpline(focusIdx).sample(carS[focusIdx]);
  const pos = focusEnt.rootGroup.position;
  camDirT.copy(focusFr.T);
  camDirU.copy(focusFr.U);
  camDirR.copy(focusFr.R);
  camSmoothLat = 0;
  camSmoothUp = 0;
  camOffTrackBlend = 0;
  camSmoothFov = (camera.aspect < 1.0 ? 69 : 54);
  camera.position.copy(pos).addScaledVector(focusFr.T, -5.8).addScaledVector(focusFr.U, 2.5).addScaledVector(focusFr.R, 1.2);
  camLookSmooth.copy(pos).addScaledVector(focusFr.T, 10.0);
  camUpSmooth.copy(focusFr.U);
}

function getCarSByIdx(idx) {
  return carS[idx] ?? state.currentS;
}
function getCarSpeedByIdx(idx) {
  return carSpeeds[idx] ?? 0;
}
function getCarEntityByIdx(idx) {
  return carEntities[idx] || carEntities[0];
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
    <span class="f1-human-badge"></span>
    <span class="f1-ai-badge">AI</span>
    <span class="f1-pit"></span>
    <span class="f1-gap">P1</span>
    <span class="f1-tire-wrap" title="轮胎剩余寿命">
      <svg class="f1-tire-svg" viewBox="0 0 28 28" aria-hidden="true">
        <defs>
          <mask id="f1-tire-mask-${idx}" maskUnits="userSpaceOnUse" x="0" y="0" width="28" height="28">
            <circle class="f1-tire-mask-ring" cx="14" cy="14" r="11.6" fill="none" stroke="#ffffff" stroke-width="4" stroke-dasharray="72.885" stroke-dashoffset="0"></circle>
          </mask>
        </defs>
        <circle class="f1-tire-body" cx="14" cy="14" r="9.2"></circle>
        <circle class="f1-tire-ring-bg" cx="14" cy="14" r="11.6"></circle>
        <circle class="f1-tire-ring-fg" cx="14" cy="14" r="11.6" stroke-dasharray="72.885" stroke-dashoffset="0"></circle>
        <g mask="url(#f1-tire-mask-${idx})">
          <circle class="f1-tire-pulse-glow" cx="14" cy="14" r="11.6"></circle>
          <circle class="f1-tire-pulse-core" cx="14" cy="14" r="11.6"></circle>
        </g>
      </svg>
      <span class="f1-tire-letter">M</span>
    </span>
    <span class="f1-finish-flag" aria-hidden="true"></span>
    <span class="f1-fl-badge" title="最快圈速 (Fastest Lap)">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <line x1="9" y1="2.5" x2="15" y2="2.5"></line>
        <line x1="12" y1="2.5" x2="12" y2="5.5"></line>
        <line x1="18.2" y1="6.3" x2="19.8" y2="4.7"></line>
        <circle cx="12" cy="13.5" r="7.5"></circle>
        <polyline points="12 13.5 15.8 10.2"></polyline>
      </svg>
    </span>
  `;
  f1RowsEl.appendChild(row);
  row._posEl = row.querySelector('.f1-pos');
  row._codeEl = row.querySelector('.f1-code');
  row._humanEl = row.querySelector('.f1-human-badge');
  row._gapEl = row.querySelector('.f1-gap');
  row._pitEl = row.querySelector('.f1-pit');
  row._tireWrapEl = row.querySelector('.f1-tire-wrap');
  row._tireRingEl = row.querySelector('.f1-tire-ring-fg');
  row._tireMaskRingEl = row.querySelector('.f1-tire-mask-ring');
  row._tireLetterEl = row.querySelector('.f1-tire-letter');
  f1RowNodes.set(idx, row);
  return row;
}

function pitStatus(phase, requested) {
  if (phase === 'pulling_out' || phase === 'exiting') return 'PIT OUT';
  if (phase !== 'none') return 'IN PIT';
  return requested ? 'BOX' : '';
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
  const viewIdx = (carEntities[state.focusCar] ? state.focusCar : 0);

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
  const f1BoardNode = document.getElementById('f1-board');
  f1BoardNode?.classList.toggle('with-pits', isLoop);
  const rowH = f1BoardNode ? (parseFloat(getComputedStyle(f1BoardNode).getPropertyValue('--f1-row-h')) || 32) : 32;
  f1RowsEl.style.height = `${active.length * rowH}px`;
  for (const [idx, node] of f1RowNodes.entries()) {
    if (!active.includes(idx)) node.style.display = 'none';
  }

  // F1 真实转播间隔切换周期：16 秒一轮，前 12 秒（75%）显示距离前车 INTERVAL，后 4 秒（25%）显示距离领跑车 LEADER
  const showLeaderGap = raceComplete || (state.raceTime % 16.0 >= 12.0);

  entries.forEach((e, rank) => {
    const row = ensureF1RowNode(e.idx);
    row.style.display = '';
    row.style.setProperty('--rank', String(rank));
    row.classList.toggle('focused', e.idx === viewIdx);
    row.classList.toggle('dnf', e.status === 'dnf');
    row.classList.toggle('is-finished', e.status === 'finished');
    row.classList.toggle('is-p1', rank === 0);
    row.classList.toggle('has-fl', fastestLap.carIdx === e.idx);
    const mpName = mp && mp.isOnline ? mp.getSlotPlayerName(e.idx) : null;
    const isHumanMp = !!mpName;
    const driverLabel = mpName || CAR_META[e.idx].driverCode;
    if (row._codeEl && row._codeEl.textContent !== driverLabel) {
      row._codeEl.textContent = driverLabel;
    }
    row.classList.toggle('is-human', isHumanMp);
    row.classList.toggle('is-me', isHumanMp && e.idx === mp.mySlot);
    if (row._humanEl && row._humanEl.textContent !== '') {
      row._humanEl.textContent = '';
    }
    row.classList.toggle('is-ai', !isHumanMp && !!(isLoop && state.carConfigs[e.idx]?.aiEnabled));

    // 超越瞬间触发绿色脉冲高亮动画！
    const rs = carRaceStates[e.idx];
    if (state.mode === 'racing' && rs.prevRank !== undefined && rank < rs.prevRank) {
      row.classList.add('overtake-flash');
      clearTimeout(row._flashTimer);
      row._flashTimer = setTimeout(() => row.classList.remove('overtake-flash'), 480);
    }
    rs.prevRank = rank;

    row._posEl.textContent = String(rank + 1);
    const ent = carEntities[e.idx];
    const pState = ent && ent.getPitState ? ent.getPitState() : 'none';
    const pReq = ent && ent.isPitRequested ? ent.isPitRequested() : false;
    const wear = ent && ent.getTireWear ? ent.getTireWear() : 1.0;

    if (row._tireWrapEl && row._tireRingEl && row._tireLetterEl) {
      row._tireWrapEl.style.display = isLoop ? 'inline-flex' : 'none';
      if (isLoop) {
        const clampedWear = Math.max(0, Math.min(1, wear));
        const ringCirc = 72.885; // 2 * PI * 11.6
        const dashOff = (ringCirc * (1 - clampedWear)).toFixed(2);
        row._tireRingEl.style.strokeDashoffset = dashOff;
        if (row._tireMaskRingEl) row._tireMaskRingEl.style.strokeDashoffset = dashOff;
        const ringColor = clampedWear > 0.60 ? '#22c55e' : clampedWear > 0.30 ? '#f59e0b' : '#ef4444';
        row._tireRingEl.style.stroke = ringColor;
        const wType = (ent && ent.getWheelType ? ent.getWheelType() : null) || state.carConfigs[e.idx]?.wheel || 'standard';
        // 刀锋轮(ceramic)=软胎 S(快/耐磨低), 标准胎=M, 大脚轮(monster)=硬胎 H(耐用)
        row._tireLetterEl.textContent = wType === 'ceramic' ? 'S' : wType === 'monster' ? 'H' : 'M';
        // 干净空气二阶段能量脉冲（严格遮罩裁剪在剩余胎命弧段内部缓慢涌动！）
        const telRow = rs.telemetry;
        const isCleanFlow = !!(
          e.status === 'racing' &&
          pState === 'none' &&
          telRow &&
          telRow.draftFactor < 0.05 &&
          telRow.cleanAirTime >= 15.5
        );
        row._tireWrapEl.classList.toggle('clean-flow', isCleanFlow);
      }
    }

    // A pit call must never displace the live interval or leader gap.
    const pitLabel = isLoop && e.status === 'racing' ? pitStatus(pState, pReq) : '';
    if (row._pitEl.textContent !== pitLabel) {
      row._pitEl.textContent = pitLabel;
      row._pitEl.classList.toggle('released', pitLabel === 'PIT OUT');
    }

    const gapEl = row._gapEl;
    gapEl.className = 'f1-gap';
    if (e.status === 'dnf') {
      gapEl.classList.add('out');
      gapEl.textContent = 'OUT';
    } else if (e.status === 'finished') {
      gapEl.classList.add('finished');
      if (rank === 0) {
        gapEl.textContent = `${e.finishTime.toFixed(2)}s`;
      } else {
        const refEntry = showLeaderGap ? leader : entries[rank - 1];
        const diff = Math.max(0, e.finishTime - refEntry.finishTime);
        gapEl.textContent = `+${diff.toFixed(2)}s`;
      }
    } else if (state.mode !== 'racing') {
      gapEl.textContent = `P${rank + 1}`;
    } else if (rank === 0) {
      gapEl.classList.add('leader');
      gapEl.textContent = showLeaderGap ? 'LEADER' : 'INTERVAL';
    } else {
      const refEntry = showLeaderGap ? leader : entries[rank - 1];
      const avgSpdMs = Math.max(12, ((refEntry.speedKmh + e.speedKmh) * 0.5) / 3.6);
      const distGap = Math.max(0, (refEntry.status === 'finished' ? totalGoal : refEntry.dist) - e.dist);
      const estSec = refEntry.status === 'finished'
        ? Math.max(0.01, state.raceTime - refEntry.finishTime + distGap / avgSpdMs)
        : Math.max(0.01, distGap / avgSpdMs);
      gapEl.textContent = `+${estSec.toFixed(2)}s`;
    }
  });
}

if (f1RowsEl) {
  f1RowsEl.addEventListener('click', (e) => {
    const row = e.target.closest('.f1-row');
    if (!row) return;
    const idx = Number(row.dataset.focusCar);
    if (getActiveCarIndices().includes(idx) && carEntities[idx] && carRaceStates[idx].status !== 'dnf') {
      state.focusCar = idx;
      updateFocusCarBtn();
      updateF1Leaderboard();
    }
  });
}

function resetToGarage(fromNetwork = false) {
  if (mp && mp.isClient && !fromNetwork) {
    showPitBanner('联机中仅房主可重置赛局 · 你可以调校本车或点准备');
    return;
  }
  rolling.stop();
  sleepAudio();
  pitDirector.stop();
  if (worldPoisoned) {
    loadTrack(state.trackId);
    return;
  }
  state.mode = 'garage';
  state.raceTime = 0;
  state.topSpeedKmh = 0;
  state.lastSpeedKmh = 0;
  accumulator = 0;
  state.wasFlipped = false;
  state.stallTimer = 0;
  raceComplete = false;
  stoppedTime = 0;
  fastestLap = { carIdx: -1, time: Infinity };
  const startS0 = currentTrack ? currentTrack.spline.startS : 5;
  for (let i = 0; i < carRaceStates.length; i++) {
    carSpeeds[i] = 0;
    carSpringRefs[i].fired = false;
    const rs = carRaceStates[i];
    rs.status = 'ready';
    rs.lap = 1;
    rs.prevS = startS0;
    rs.finishTime = null;
    rs.stallTimer = 0;
    rs.maxDist = startS0;
    rs.noProgressTimer = 0;
    rs.lapStartTime = 0;
    rs.bestLapTime = Infinity;
    rs.telemetry = null;
    rs.prevRank = i;
  }

  if (raceBanner) raceBanner.classList.add('hidden');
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
  btnLaunch.textContent = (mp && mp.isClient) ? '等待房主发车' : '释放赛车 (Space)';

  ghost.hide();
  crystalFX.clear();
  f1Strategist.reset(state.carConfigs);
  dynamicCom.reset();
  rebuildCar();
  updateEnergyResults();
  invalidateShadows();
  updateF1Leaderboard();
  updateAiStrategyUI();
  syncMpPermissions();
  if (mp && mp.isHost && !fromNetwork) {
    mp.broadcastEvent('reset', {});
  }
}

function startClientRace() {
  resetToGarage(true);
  lastTime = performance.now();
  state.mode = 'racing';
  if (currentTrack?.spline?.isLoop) state.tuneMode = 'pit';
  updateEnergyResults();
  rolling.unlock();
  if (currentTrack?.spline?.pitZone) pitDirector.unlock();
  for (const idx of getActiveCarIndices()) {
    carRaceStates[idx].status = 'racing';
  }
  setPaddockOpen(false);
  syncTuningUIFromCar();
  updateF1Leaderboard();
  syncMpPermissions();
  requestFrame();
}

function launchRace() {
  if (mp && mp.isClient) {
    if (state.mode === 'garage') {
      playTactileClick('lock');
      mp.toggleReady();
    }
    return;
  }
  if (state.mode === 'racing') {
    resetToGarage();
    return;
  }
  resetToGarage(true);
  lastTime = performance.now(); // Do not count time spent parked as racing time.
  state.mode = 'racing';
  if (mp && mp.isOnline && currentTrack?.spline?.isLoop) state.tuneMode = 'pit';
  updateEnergyResults();
  rolling.unlock();
  if (currentTrack.spline.pitZone) pitDirector.unlock();
  for (const idx of getActiveCarIndices()) {
    carRaceStates[idx].status = 'racing';
  }
  ghost.startRecording();
  if (mp && mp.isHost) {
    playTactileClick('launch');
    setPaddockOpen(false);
    mp.broadcastEvent('launch', {});
  }
  syncTuningUIFromCar();
  updateF1Leaderboard();
  syncMpPermissions();
}

function recordFastestLap(idx, lapTime) {
  if (!isFinite(lapTime) || lapTime < 2.0) return false;
  const rs = carRaceStates[idx];
  if (lapTime < rs.bestLapTime) rs.bestLapTime = lapTime;
  if (lapTime < fastestLap.time) {
    fastestLap = { carIdx: idx, time: lapTime };
    const row = f1RowNodes.get(idx);
    if (row) {
      row.classList.add('purple-flash');
      clearTimeout(row._purpleTimer);
      row._purpleTimer = setTimeout(() => row.classList.remove('purple-flash'), 750);
    }
    return true;
  }
  return false;
}

function onCarFinished(idx) {
  const rs = carRaceStates[idx];
  if (rs.status !== 'racing') return;
  rs.status = 'finished';
  rs.finishTime = state.raceTime;
  if (!currentTrack?.spline?.isLoop) {
    recordFastestLap(idx, state.raceTime);
  }

  const { isNewBest } = currentTrack.lanes ? { isNewBest: false } : ghost.saveIfBest(state.trackId, state.raceTime);
  if (isNewBest) {
    hudBest.innerHTML = `${state.raceTime.toFixed(2)}<small>s</small>`;
  }
  checkAllCarsResolved();
}

function onCarDNF(idx) {
  const rs = carRaceStates[idx];
  if (rs.status !== 'racing') return;
  rs.status = 'dnf';
  // DNF 后立即从视觉地图隐藏并休眠禁用刚体（不在比赛途中调用 world.removeRigidBody 破坏 Rapier WASM 内部 Arena！重置时统一销毁）
  if (carEntities[idx]) {
    if (carEntities[idx].retireVisualAndSleep) {
      carEntities[idx].retireVisualAndSleep();
    } else {
      carEntities[idx].dispose();
      carEntities[idx] = null;
    }
  }
  carSpeeds[idx] = 0;
  // 若镜头正跟拍该 DNF 车辆，自动无缝切换到仍在场上比赛（或已完赛）的下一辆车
  if (state.focusCar === idx) {
    const active = getActiveCarIndices();
    const nextAlive = active.find((i) => carEntities[i] && carRaceStates[i].status === 'racing')
      ?? active.find((i) => carEntities[i] && carRaceStates[i].status !== 'dnf');
    if (nextAlive !== undefined) {
      state.focusCar = nextAlive;
      updateFocusCarBtn();
    }
  }
  checkAllCarsResolved();
}

function checkAllCarsResolved() {
  const active = getActiveCarIndices();
  const allDone = active.every((idx) => carRaceStates[idx].status === 'finished' || carRaceStates[idx].status === 'dnf');
  if (!allDone || raceComplete) return;

  raceComplete = true;
  updateF1Leaderboard();
  syncMpPermissions();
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

let _pitBannerTimer = null;
function showPitBanner(text, broadcast = false) {
  if (!raceBanner) return;
  raceBanner.textContent = text;
  raceBanner.classList.remove('hidden');
  clearTimeout(_pitBannerTimer);
  _pitBannerTimer = setTimeout(() => {
    raceBanner.classList.add('hidden');
  }, 3800);
  if (broadcast && mp && mp.isHost) {
    mp.broadcastEvent('banner', { text });
  }
}

function initFreeCamFromCurrent() {
  const fc = state.freeCam;
  fc.x = camera.position.x;
  fc.y = camera.position.y;
  fc.z = camera.position.z;
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
  fc.yaw = Math.atan2(dir.z, dir.x);
  fc.pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -0.98, 0.98));
  fc.initialized = true;
  fc.trackId = state.trackId;
  fc.pitView = null;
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

  // 实时重心模式开启时，WASD 专用于调整重心，方向键与 Q/E 仍可微调自由镜头
  const useWasdCam = !state.liveComMode;
  if ((useWasdCam && state.keys['KeyW']) || state.keys['ArrowUp']) { fc.x += fwdH.x * spd; fc.z += fwdH.z * spd; }
  if ((useWasdCam && state.keys['KeyS']) || state.keys['ArrowDown']) { fc.x -= fwdH.x * spd; fc.z -= fwdH.z * spd; }
  if ((useWasdCam && state.keys['KeyD']) || state.keys['ArrowRight']) { fc.x += rightH.x * spd; fc.z += rightH.z * spd; }
  if ((useWasdCam && state.keys['KeyA']) || state.keys['ArrowLeft']) { fc.x -= rightH.x * spd; fc.z -= rightH.z * spd; }
  if (state.keys['KeyQ']) fc.y += spd;
  if (state.keys['KeyE']) fc.y -= spd;

  camera.position.set(fc.x, fc.y, fc.z);
  camera.up.set(0, 1, 0);
  // The bays follow the banking of the track. Frame the façade vertically,
  // then ease back to the world horizon when flying away from it.
  if (fc.pitView && fc.trackId === state.trackId) {
    const distance = camera.position.distanceTo(fc.pitView.eye);
    if (distance >= 18) fc.pitView = null;
    else camera.up.lerp(fc.pitView.up, 1 - THREE.MathUtils.smoothstep(distance, 4, 18)).normalize();
  }
  camera.lookAt(fc.x + fwd.x * 10, fc.y + fwd.y * 10, fc.z + fwd.z * 10);
}

const _camFrame = {
  s: 0, pos: new THREE.Vector3(), yaw: 0, slope: 0, curvature: 0, bank: 0, isGap: false, widthMult: 1,
  T: new THREE.Vector3(), R: new THREE.Vector3(), U: new THREE.Vector3(),
};
const _camAheadFrame = {
  s: 0, pos: new THREE.Vector3(), yaw: 0, slope: 0, curvature: 0, bank: 0, isGap: false, widthMult: 1,
  T: new THREE.Vector3(), R: new THREE.Vector3(), U: new THREE.Vector3(),
};
const _camTargetUp = new THREE.Vector3();
const _fpCarFwd = new THREE.Vector3();
const _fpCarUp = new THREE.Vector3();
const _fpCarRight = new THREE.Vector3();
const _fpLookDir = new THREE.Vector3();
const _blurParams = {
  strength: 0, innerR: 0.16, outerR: 0.72, chroma: 0, vignette: 0, centerX: 0.5, centerY: 0.48,
};
let _fpPrevSpeed = 0;
let _fpPrevGrounded = 4;
let _fpVibPhase = 0;
let _fpLandJolt = 0;
let _fpHeadBack = 0;
let _fpLatLean = 0;
let _fpBoostFov = 0;
let _smoothBlurStrength = 0;

function updateCamera(dt, carPos, speedKmh, trackS = state.currentS, spline = currentTrack.spline, carQuat = null, tel = null) {
  if (state.camMode === 4) {
    updateFreeCam(dt);
    return flightKeys.some(key => state.keys[key]);
  }

  const fr = spline.sampleInto ? spline.sampleInto(trackS, _camFrame) : spline.sample(trackS);
  const smRot = 1 - Math.exp(-16.0 * dt);
  const smIso = 1 - Math.exp(-5.0 * dt);
  const smFov = 1 - Math.exp(-7.5 * dt);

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

  const isPortrait = camera.aspect < 1.0;
  const portraitFovBoost = isPortrait ? 14 : 0;
  let targetFov = 54 + portraitFovBoost + Math.min(18, speedKmh * 0.075);

  const safeDt = Math.max(0.004, dt);
  const accelKmhS = (speedKmh - _fpPrevSpeed) / safeDt;
  _fpPrevSpeed = speedKmh;
  const speedMs = speedKmh / 3.6;
  const rawLatG = THREE.MathUtils.clamp((fr.curvature || 0) * speedMs * speedMs * 0.032, -1.2, 1.2);
  _fpLatLean += (rawLatG - _fpLatLean) * (1 - Math.exp(-8.5 * dt));

  const grounded = tel ? (tel.groundedCount || 0) : 4;
  if (_fpPrevGrounded === 0 && grounded >= 2 && speedKmh > 35) {
    _fpLandJolt = Math.min(1.0, 0.45 + speedKmh / 240);
  }
  _fpPrevGrounded = grounded;
  _fpLandJolt *= Math.exp(-11.5 * dt);

  const boostTarget = (tel && tel.boostActive) ? 1.0 : 0.0;
  _fpBoostFov += (boostTarget - _fpBoostFov) * (1 - Math.exp(-9.0 * dt));

  if (state.camMode === 5) {
    // 第一视角（F1 车手/机盖超低视角：0.54m 极高光流 + 非线性超广角 FOV + G 力体感 + 落地阻尼 + 高频接地路感）
    if (carQuat) {
      _fpCarFwd.set(1, 0, 0).applyQuaternion(carQuat);
      _fpCarUp.set(0, 1, 0).applyQuaternion(carQuat);
      _fpCarRight.set(0, 0, 1).applyQuaternion(carQuat);
    } else {
      _fpCarFwd.copy(camDirT);
      _fpCarUp.copy(camDirU);
      _fpCarRight.copy(camDirR);
    }

    const lookAheadS = trackS + Math.min(20, 7.5 + speedKmh * 0.055);
    const aheadFr = spline.sampleInto ? spline.sampleInto(lookAheadS, _camAheadFrame) : spline.sample(lookAheadS);
    _fpLookDir.copy(_fpCarFwd).multiplyScalar(0.66).addScaledVector(aheadFr.T, 0.34).normalize();

    const pullTarget = THREE.MathUtils.clamp(accelKmhS * 0.0016 + _fpBoostFov * 0.15, -0.05, 0.22);
    _fpHeadBack += (pullTarget - _fpHeadBack) * (1 - Math.exp(-9.0 * dt));

    let vibY = 0, vibR = 0, vibRoll = 0;
    if (state.mode === 'racing' && grounded > 0 && speedKmh > 18) {
      _fpVibPhase += dt * (18 + speedKmh * 0.24);
      const spdN = Math.min(1.25, speedKmh / 165);
      const vibAmp = spdN * spdN * 0.015;
      const wallBoost = (tel && tel.rubbingWall) ? 1.85 : 1.0;
      vibY = (Math.sin(_fpVibPhase * 1.9) * 0.65 + Math.sin(_fpVibPhase * 3.7) * 0.35) * vibAmp * wallBoost;
      vibR = (Math.cos(_fpVibPhase * 2.3) * 0.6 + Math.sin(_fpVibPhase * 4.1) * 0.4) * vibAmp * 0.65 * wallBoost;
      vibRoll = Math.sin(_fpVibPhase * 2.9) * 0.012 * spdN * wallBoost;
    }

    camTargetPos.copy(carPos)
      .addScaledVector(_fpCarFwd, 0.28 - _fpHeadBack)
      .addScaledVector(_fpCarUp, 0.54 + vibY - _fpLandJolt * 0.075)
      .addScaledVector(_fpCarRight, _fpLatLean * 0.075 + vibR);

    camTargetLook.copy(camTargetPos)
      .addScaledVector(_fpLookDir, 14.0)
      .addScaledVector(_fpCarUp, -0.40 - _fpLandJolt * 0.45);

    const spdCurve = Math.pow(THREE.MathUtils.clamp((speedKmh - 20) / 180, 0, 1.25), 1.28);
    const draftSurge = (tel && tel.draftFactor > 0.35) ? (tel.draftFactor - 0.35) * 6.0 : 0;
    targetFov = (isPortrait ? 76 : 64) + Math.min(34, spdCurve * 31) + _fpBoostFov * 8.0 + draftSurge;

    _camTargetUp.copy(_fpCarUp).lerp(camDirU, 0.28);
    _camTargetUp.addScaledVector(_fpCarRight, _fpLatLean * 0.06 + vibRoll).normalize();

    camSmoothFov += (targetFov - camSmoothFov) * (1 - Math.exp(-9.5 * dt));
    camera.fov = camSmoothFov;
    camera.position.copy(camTargetPos);
    camLookSmooth.copy(camTargetLook);
    camUpSmooth.lerp(_camTargetUp, 1 - Math.exp(-18.0 * dt)).normalize();
    camera.up.copy(camUpSmooth);
    camera.updateProjectionMatrix();
    camera.lookAt(camLookSmooth);
    return state.mode === 'racing' || Math.abs(camSmoothFov - targetFov) > 0.01;
  }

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
    else if (state.camMode === 1) {
      distBack = isPortrait ? 4.4 : 3.65;
      distUp = isPortrait ? 1.30 : 1.14;
      sideOff = 0;
      targetFov = 58 + portraitFovBoost + Math.min(26, Math.pow(Math.max(0, speedKmh) / 175, 1.25) * 24) + _fpBoostFov * 5.5;
    }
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
  _camTargetUp.copy(camDirU).multiplyScalar(1 - worldUpBlend);
  _camTargetUp.y += worldUpBlend;
  _camTargetUp.normalize();
  camera.position.copy(camTargetPos);
  camLookSmooth.copy(camTargetLook);
  camUpSmooth.lerp(_camTargetUp, smRot).normalize();

  camera.up.copy(camUpSmooth);
  camera.updateProjectionMatrix();
  camera.lookAt(camLookSmooth);
  // Keep easing after switching views. Sleep only once the residual motion
  // is subpixel, independent of display refresh rate and shader warm-up.
  return Math.abs(camSmoothLat - rawLat) > 0.0001 ||
    Math.abs(camSmoothUp - rawUp) > 0.0001 ||
    Math.abs(camOffTrackBlend - targetOffTrack) > 0.00001 ||
    Math.abs(camSmoothFov - targetFov) > 0.001 ||
    camUpSmooth.distanceToSquared(_camTargetUp) > 1e-10 ||
    camDirT.distanceToSquared(fr.T) > 1e-10 ||
    camDirU.distanceToSquared(fr.U) > 1e-10 ||
    camDirR.distanceToSquared(fr.R) > 1e-10;
}

// --- Main Loop ---
let lastTime = performance.now();
const FIXED_DT = 1 / 120;
let accumulator = 0;
let f1BoardAccum = 0;
let stoppedTime = 0;
const flightKeys = ['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','KeyO','KeyL','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];
const MAX_PHYS_STEPS = isMobileDevice ? 4 : 6;
// Snapshot every car before applying forces so the tow never depends on update order.
const carMotion = CAR_META.map(() => ({ position: new THREE.Vector3(), velocity: new THREE.Vector3() }));
const carPosActive = [false, false, false, false, false];
const carOthersScratch = [];
const _stepFrame = {
  s: 0, pos: new THREE.Vector3(), yaw: 0, slope: 0, curvature: 0, bank: 0, isGap: false, widthMult: 1,
  T: new THREE.Vector3(), R: new THREE.Vector3(), U: new THREE.Vector3(),
};
const _checkFrame = {
  s: 0, pos: new THREE.Vector3(), yaw: 0, slope: 0, curvature: 0, bank: 0, isGap: false, widthMult: 1,
  T: new THREE.Vector3(), R: new THREE.Vector3(), U: new THREE.Vector3(),
};
const _hudFwd = new THREE.Vector3();
const _hudUp = new THREE.Vector3();
const _hudRight = new THREE.Vector3();
const _zeroVec = new THREE.Vector3();
const _zeroQuat = new THREE.Quaternion();

function updateAttitude(rotation) {
  const visible = state.camMode !== 4;
  if (visible === hudVisible && (!visible || rotation.equals(hudOrientation))) return;
  hudVisible = visible;
  hudOrientation.copy(rotation);
  _hudFwd.set(1, 0, 0).applyQuaternion(rotation);
  _hudUp.set(0, 1, 0).applyQuaternion(rotation);
  _hudRight.set(0, 0, 1).applyQuaternion(rotation);
  drawAttitudeHUD(hudCanvas, _hudFwd, _hudRight, _hudUp, visible);
}

// Coalesce inputs and late texture loads. A parked, settled scene needs no
// frame loop. On GP tracks only the animated boost rail needs a slow tick.
let pendingFrame = null;
let pulseTimer = null;
let wasMoving = false;
renderer.shadowMap.autoUpdate = false;

function requestFrame() {
  if (!currentTrack || tunnel.open || document.hidden || pendingFrame !== null) return;
  clearTimeout(pulseTimer);
  pulseTimer = null;
  pendingFrame = requestAnimationFrame(animate);
}

function invalidateShadows() {
  renderer.shadowMap.needsUpdate = true;
  requestFrame();
}

function suspendFrames() {
  rolling.stop();
  sleepAudio();
  if (pendingFrame !== null) cancelAnimationFrame(pendingFrame);
  clearTimeout(pulseTimer);
  pendingFrame = pulseTimer = null;
}

function resumeFrames() {
  if (document.hidden || tunnel.open) return;
  if (state.mode === 'racing') rolling.unlock();
  if (pitDirector.previewCar !== null || (state.mode === 'racing' && currentTrack?.spline.pitZone)) pitDirector.unlock();
  lastTime = performance.now();
  requestFrame();
}

let workbench = null;

function animate(now) {
  pendingFrame = null;
  if (tunnel.open || document.hidden || !currentTrack) return;
  const elapsed = Math.max(0, (now - lastTime) / 1000);
  const dt = Math.min(0.05, elapsed);
  lastTime = now;

  if (workbench && workbench.isOpen()) {
    workbench.renderFrame(dt);
    requestFrame();
    return;
  }

  let cameraMoving = false;

  const activeIndicesNow = getActiveCarIndices();
  let comMoving = false;
  // 1) 手动实时重心控制 (WASD 前后左右 + OL 上下)：不重置比赛，随时丝滑滑动实体重心！
  if (state.liveComMode) {
    const targetIdx = (mp && mp.isOnline) ? mp.mySlot : (carEntities[state.focusCar] ? state.focusCar : 0);
    const focusEnt = carEntities[targetIdx];
    const kW = !!state.keys['KeyW'], kS = !!state.keys['KeyS'];
    const kA = !!state.keys['KeyA'], kD = !!state.keys['KeyD'];
    const kO = !!state.keys['KeyO'], kL = !!state.keys['KeyL'];
    for (let ki = 0; ki < liveComKeyEls.length; ki++) {
      const el = liveComKeyEls[ki];
      el.classList.toggle('pressed', !!state.keys[el.dataset.ckey]);
    }
    const dx = (kW ? 1 : 0) - (kS ? 1 : 0);
    const dz = (kD ? 1 : 0) - (kA ? 1 : 0);
    const dy = (kO ? 1 : 0) - (kL ? 1 : 0);
    if ((dx !== 0 || dy !== 0 || dz !== 0) && focusEnt && focusEnt.getLiveCom && focusEnt.setLiveCom) {
      comMoving = true;
      const cur = focusEnt.getLiveCom();
      const nx = THREE.MathUtils.clamp(cur.x + dx * dt * 2.4, COM_X_MIN, COM_X_MAX);
      const ny = THREE.MathUtils.clamp(cur.y + dy * dt * 1.25, COM_Y_MIN, COM_Y_MAX);
      const nz = THREE.MathUtils.clamp(cur.z + dz * dt * 1.85, COM_Z_MIN, COM_Z_MAX);
      focusEnt.setLiveCom(nx, ny, nz);
      if (state.mode !== 'racing' && state.carConfigs[targetIdx]) {
        state.carConfigs[targetIdx].comX = Number(nx.toFixed(2));
        state.carConfigs[targetIdx].comY = Number(ny.toFixed(2));
        state.carConfigs[targetIdx].comZ = Number(nz.toFixed(2));
      }
      if (mp && mp.isClient) {
        mp.sendLiveCom(nx, ny, nz);
      }
      renderComInstrument(nx, ny, nz, '⚡ 实时操控', 'live', 'WASD 前后左右 · OL 上下 · 实时物理生效');
    }
  }

  if (state.mode === 'racing' && !worldPoisoned) {
    const isMpClient = !!(mp && mp.isClient);
    const isLoop = !!currentTrack.spline.isLoop;
    const totalLaps = currentTrack.spline.totalLaps || 1;
    const lapLen = currentTrack.spline.length;
    const finS = currentTrack.spline.finishS;
    const activeIndices = activeIndicesNow;

    if (isMpClient) {
      // Client Mode: Zero local Rapier physics steps — render Host's 120Hz authoritative state via silky 60/120fps interpolation!
      for (const idx of activeIndicesNow) {
        const ent = carEntities[idx];
        if (!ent || carRaceStates[idx].status === 'dnf') continue;
        const tel = ent.syncRemotePose ? ent.syncRemotePose(dt) : null;
        if (tel) carRaceStates[idx].telemetry = tel;
      }
    } else {
    // 2) AI 实时动态重心控制：每辆开启 AI 的车辆根据弯道/飞跃/360°回环/贴墙/邻车实时智能移动配重！
    const manualFocusIdx = state.liveComMode ? ((mp && mp.isOnline) ? mp.mySlot : (carEntities[state.focusCar] ? state.focusCar : 0)) : -1;
    for (let i = 0; i < activeIndicesNow.length; i++) {
      const idx = activeIndicesNow[i];
      if (idx === manualFocusIdx) continue;
      if (mp && mp.isOnline && mp.isHumanSlot(idx)) continue;
      if (!state.carConfigs[idx]?.aiEnabled) continue;
      const ent = carEntities[idx];
      const rs = carRaceStates[idx];
      if (!ent || !rs || rs.status !== 'racing' || !rs.telemetry) continue;
      dynamicCom.updateCar({
        idx,
        dt,
        ent,
        tel: rs.telemetry,
        sCur: carS[idx] || 0,
        spline: carSpline(idx),
        trackId: state.trackId,
        activeIndices: activeIndicesNow,
        carEntities,
      });
    }
    accumulator += dt;
    let steps = 0;
    try {
      while (accumulator >= FIXED_DT && steps < MAX_PHYS_STEPS) {
        for (let i = 0; i < activeIndicesNow.length; i++) {
          const idx = activeIndicesNow[i];
          if (carEntities[idx] && carRaceStates[idx].status !== 'dnf') carEntities[idx].capturePrevPose();
        }

        for (let i = 0; i < carPosActive.length; i++) carPosActive[i] = false;
        for (let i = 0; i < activeIndicesNow.length; i++) {
          const idx = activeIndicesNow[i];
          const ent = carEntities[idx];
          if (!ent || carRaceStates[idx].status === 'dnf') continue;
          carMotion[idx].position.copy(ent.body.translation());
          carMotion[idx].velocity.copy(ent.body.linvel());
          carPosActive[idx] = true;
        }

        for (let i = 0; i < activeIndicesNow.length; i++) {
          const idx = activeIndicesNow[i];
          const ent = carEntities[idx];
          if (!ent || !carPosActive[idx] || carRaceStates[idx].status === 'dnf') continue;
          carOthersScratch.length = 0;
          for (let j = 0; j < activeIndicesNow.length; j++) {
            const oIdx = activeIndicesNow[j];
            if (oIdx === idx || !carPosActive[oIdx]) continue;
            const separateLanes = currentTrack.lanes && energyLanes[idx] !== energyLanes[oIdx]
              && Math.min(carMotion[idx].position.x, carMotion[oIdx].position.x) < ENERGY_MERGE;
            if (!separateLanes) carOthersScratch.push(carMotion[oIdx]);
          }
          const spline = carSpline(idx);
          carS[idx] = spline.findNearestS(carMotion[idx].position, carS[idx]);
          const fr = spline.sampleInto ? spline.sampleInto(carS[idx], _stepFrame) : spline.sample(carS[idx]);
          const tel = ent.applyForces(
            FIXED_DT,
            state.raceTime,
            carSpringRefs[idx],
            fr,
            currentTrack.hw,
            currentTrack.railH,
            spline,
            carMotion[idx], carOthersScratch,
            carRaceStates[idx].status === 'finished'
          );
          if (tel) {
            carSpeeds[idx] = tel.speedKmh;
            carRaceStates[idx].telemetry = tel;
          }
        }
        state.currentS = carS[0];
        state.lastSpeedKmh = carSpeeds[0];

        world.timestep = FIXED_DT;
        world.step();

        // 全对两两防穿模分离（支持最多 5 辆车同场挤压零穿模！）
        for (let a = 0; a < activeIndicesNow.length; a++) {
          for (let b = a + 1; b < activeIndicesNow.length; b++) {
            const iA = activeIndicesNow[a];
            const iB = activeIndicesNow[b];
            if (carEntities[iA] && carEntities[iB] && carRaceStates[iA].status !== 'dnf' && carRaceStates[iB].status !== 'dnf') {
              if (currentTrack.lanes && energyLanes[iA] !== energyLanes[iB] &&
                  Math.min(carS[iA], carS[iB]) < ENERGY_MERGE) continue;
              resolveCarPairSeparation(carEntities[iA], carEntities[iB], carSpline(iA), currentTrack.hw, carS[iA]);
            }
          }
        }

        for (let i = 0; i < activeIndicesNow.length; i++) {
          const idx = activeIndicesNow[i];
          if (carEntities[idx] && carRaceStates[idx].status !== 'dnf') carEntities[idx].captureCurrPose();
        }
        if (!raceComplete) state.raceTime += FIXED_DT;
        accumulator -= FIXED_DT;
        steps++;
      }
      if (steps >= MAX_PHYS_STEPS) accumulator = 0; // 防止移动端热降频偶发掉帧导致累加器雪崩卡死！
    } catch (err) {
      console.error('Rapier WASM physics error:', err);
      worldPoisoned = true;
      accumulator = 0;
      if (raceBanner) {
        raceBanner.textContent = `⚠️ 物理引擎异常 (${err?.name || 'Error'}: ${err?.message || err}) · 双击屏幕自动重建恢复`;
        raceBanner.classList.remove('hidden');
      }
    }

    // 亚帧平滑插值 + 视觉车身防抖解耦（5 辆车统一丝滑！）+ 蹭墙密集蓝紫水晶碎屑迸发
    const interpAlpha = Math.min(1, Math.max(0, accumulator / FIXED_DT));
    for (const idx of activeIndicesNow) {
      const ent = carEntities[idx];
      if (!ent) continue;
      ent.syncPose(interpAlpha, dt);
      const tel = carRaceStates[idx].telemetry;
      if (tel && tel.rubbingWall !== 0 && tel.speedKmh > 22 && carRaceStates[idx].status === 'racing') {
        crystalFX.emitWallBurst(
          tel.pos,
          tel.fwd,
          tel.right,
          tel.up,
          tel.rubbingWall,
          tel.speedKmh / 3.6,
          tel.wallPressNorm || 1.0
        );
      }
      const swapKind = ent.consumePitSwapFlag ? ent.consumePitSwapFlag() : null;
      if (swapKind) {
        if (state.carConfigs[idx]?.pitSetup) state.carConfigs[idx].pitSetup.enabled = false;
        if (mp && mp.isHost) mp.broadcastEvent('pitSwapDone', { slot: idx });
        const wNow = ent.getWheelType ? ent.getWheelType() : 'standard';
        const wName = wNow === 'ceramic' ? '软胎S' : wNow === 'monster' ? '硬胎H' : '中性M';
        if (swapKind === 'setup') {
          const mNow = ent.getActiveMods ? ent.getActiveMods() : [];
          const mMap = { spoiler: '尾翼', spring: '推进器', doors: '超车门', soap: '洗洁精', magnet: '磁吸', ice: '冰晶' };
          const mStr = mNow.length > 0 ? mNow.map((id) => mMap[id] || id).join('+') : '无改装';
          showPitBanner(`🔧 ${CAR_META[idx].code} 进站改装完成 (+1.0s) · ${wName} / ${mStr}`, true);
        } else {
          showPitBanner(`🛞 ${CAR_META[idx].code} 进站换胎完成 · 切换${wName}`, true);
        }
        updatePitSetupUI();
        updateF1Leaderboard();
      }
    }

    // F1 实时 AI 策略师评估（仅 F1 闭环赛制生效；严格不改配重/改装，仅实时决策进站时机）
    if (currentTrack.spline.isLoop && !raceComplete) {
      const aiCalls = f1Strategist.update({
        raceTime: state.raceTime,
        activeIndices: activeIndicesNow,
        carConfigs: state.carConfigs,
        carEntities,
        carRaceStates,
        carS,
        carSpeeds,
        spline: currentTrack.spline,
        getCarTotalDist,
      });
      if (aiCalls.length > 0) {
        updateBoxBtnUI();
        updateF1Leaderboard();
        const call = aiCalls[aiCalls.length - 1];
        showPitBanner(`🤖 [AI 策略] ${CAR_META[call.carIdx].code}: BOX! (${call.reason} · 胎命 ${call.wearPct}%)`, true);
      }
      updateAiStrategyUI();
    }

    // 所有活跃车辆平等判定圈数、冲线与出界/卡停（支持 F1 五圈闭环正赛制与单程赛道！）
    for (const idx of activeIndices) {
      const rs = carRaceStates[idx];
      const tel = rs.telemetry;
      if (!tel) continue;
      const carS = getCarSByIdx(idx);
      if (idx === 0 && !currentTrack.lanes) {
        ghost.recordFrame(state.raceTime, isLoop ? getCarTotalDist(0) : state.currentS, tel.pos, tel.quat);
      }
      if (rs.status !== 'racing') {
        rs.prevS = carS;
        continue;
      }
      const spline = carSpline(idx);
      const trackYHere = (spline.sampleInto ? spline.sampleInto(carS, _checkFrame) : spline.sample(carS)).pos.y;
      if (currentTrack.lanes) {
        const run = energyRuns[idx];
        if (run.startedAt === undefined && carS >= ENERGY_SPLIT) run.startedAt = state.raceTime;
        if (!run.result && run.startedAt !== undefined && carS >= ENERGY_MERGE) {
          run.result = `${(state.raceTime - run.startedAt).toFixed(2)} s · 合流 ${Math.round(tel.speedKmh)} km/h`;
          if (activeIndices.length === 1) energyLast[energyLanes[idx]] = run.result;
          updateEnergyResults();
        }
      }
      const fellIntoVoid = tel.pos.y < currentTrack.floorY + 0.8 || tel.pos.y < trackYHere - 14;
      if (fellIntoVoid) {
        onCarDNF(idx);
      } else {
        // 1) 优先判定是否冲线 / 完圈
        let justFinished = false;
        if (isLoop) {
          // 检测正向跨越 s = 600m -> 0m 终点线（防止起步倒退误计圈）
          if (rs.prevS > lapLen * 0.72 && carS < lapLen * 0.28) {
            const lapTime = state.raceTime - rs.lapStartTime;
            rs.lapStartTime = state.raceTime;
            const isPurple = recordFastestLap(idx, lapTime);
            const curWearNow = carEntities[idx] && carEntities[idx].getTireWear ? carEntities[idx].getTireWear() : 1.0;
            f1Strategist.onLapCompleted(idx, lapTime, Math.min(1.0, curWearNow + 0.06));
            rs.lap++;
            if (rs.lap > totalLaps) {
              onCarFinished(idx);
              justFinished = true;
            }
          }
        } else if (carS >= finS) {
          onCarFinished(idx);
          justFinished = true;
        }

        // 2) 若尚未完赛：同时检测「静止卡停 (2.2s)」与「来回滑动/倒溜无有效向前推进 (5.0s)」！（进站换胎停靠期间豁免！）
        const isCarInPit = tel.pitState && tel.pitState !== 'none';
        if (isCarInPit) {
          rs.stallTimer = 0;
          rs.noProgressTimer = 0;
        } else if (!justFinished && rs.status === 'racing' && state.raceTime > 3.0) {
          const curDist = isLoop ? getCarTotalDist(idx) : carS;
          // 防止环道起点倒溜回绕导致 curDist 虚增
          const validAdvance = !isLoop || (curDist - rs.maxDist < lapLen * 0.5);
          if (validAdvance && curDist > rs.maxDist + 0.8) {
            rs.maxDist = curDist;
            rs.noProgressTimer = 0;
          } else {
            rs.noProgressTimer += dt;
          }

          if (tel.speedKmh < 1.8) {
            rs.stallTimer += dt;
          } else {
            rs.stallTimer = 0;
          }

          if (rs.stallTimer > (isLoop ? 2.4 : 2.2) || rs.noProgressTimer > 5.0) {
            onCarDNF(idx);
          }
        }
      }
      rs.prevS = carS;
    }

    if (mp && mp.isHost) {
      mp.broadcastSnapshot(buildMpSnapshot);
    }
    } // end Host/Solo physics branch

    const ghostS = isMpClient ? null : ghost.updatePlayback(state.raceTime);

    // 每一帧（包括 120Hz 高刷屏的 0 物理步帧）统一跟随当前跟拍车辆更新 HUD、进度条、状态徽章与相机！
    const viewIdx = (carEntities[state.focusCar] && carRaceStates[state.focusCar].status !== 'dnf')
      ? state.focusCar
      : activeIndices.find((i) => carEntities[i] && carRaceStates[i].status !== 'dnf');
    const viewCar = viewIdx !== undefined ? carEntities[viewIdx] : null;
    if (!viewCar || worldPoisoned) rolling.stop();
    if (viewCar) {
      const viewPos = viewCar.rootGroup.position;
      const viewQuat = viewCar.rootGroup.quaternion;
      const viewHintS = getCarSByIdx(viewIdx);
      const viewS = currentTrack.spline.findNearestS(viewPos, viewHintS);
      const viewSpeed = getCarSpeedByIdx(viewIdx);

      if (hudTime.firstChild) hudTime.firstChild.nodeValue = state.raceTime.toFixed(2);
      if (hudSpeed.firstChild) hudSpeed.firstChild.nodeValue = String(Math.round(viewSpeed));

      // 实时刷新俯视重心仪表盘金球位置（手动 WASD/OL 或 AI 智能控重轨迹一览无余！）
      if (viewCar.getLiveCom) {
        const liveC = viewCar.getLiveCom();
        const isManualNow = state.liveComMode && viewIdx === (carEntities[state.focusCar] ? state.focusCar : 0);
        const isAiNow = !isManualNow && !!state.carConfigs[viewIdx]?.aiEnabled;
        const aiComSt = isAiNow ? dynamicCom.getStatus(viewIdx) : null;
        renderComInstrument(
          liveC.x,
          liveC.y,
          liveC.z,
          isManualNow ? '⚡ 实时操控' : (isAiNow ? '🤖 AI 控重' : '固定配重'),
          isManualNow ? 'live' : (isAiNow ? 'ai' : ''),
          isManualNow
            ? 'WASD 前后左右 · OL 上下 · 手动实时接管中'
            : (aiComSt ? `🤖 AI 动态重心：${aiComSt.mode}` : '点击上方按钮进入实时重心操控')
        );
      }

      const goalTotal = isLoop ? totalLaps * lapLen : finS;
      const startOffset = isLoop ? 0 : currentTrack.spline.startS;
      const totalD = Math.max(1, goalTotal - startOffset);
      const viewDist = isLoop ? getCarTotalDist(viewIdx) : viewS;
      const pct = Math.min(100, Math.max(0, ((viewDist - startOffset) / totalD) * 100));
      progressFill.style.width = `${pct}%`;
      if (hudProgressCar) {
        const cName = getDriverDisplayName(viewIdx, false);
        const curLap = Math.min(totalLaps, carRaceStates[viewIdx].lap);
        const label = isLoop ? `${cName} · LAP ${curLap}/${totalLaps}` : cName;
        if (hudProgressCar.textContent !== label) hudProgressCar.textContent = label;
      }
      const percent = `${Math.round(pct)}%`;
      if (hudProgressPct && hudProgressPct.textContent !== percent) hudProgressPct.textContent = percent;
      const distance = `${Math.min(goalTotal, Math.max(0, Math.round(viewDist)))}m / ${goalTotal}m`;
      if (hudDist.textContent !== distance) hudDist.textContent = distance;

      if (ghostS !== null) {
        const gPct = Math.min(100, Math.max(0, ((ghostS - startOffset) / totalD) * 100));
        progressGhost.style.left = `${gPct}%`;
        progressGhost.style.opacity = '1';
      } else {
        progressGhost.style.opacity = '0';
      }

      const viewTel = carRaceStates[viewIdx].telemetry || null;
      updateCamera(dt, viewPos, viewSpeed, viewS, carSpline(viewIdx), viewQuat, viewTel);
      if (!worldPoisoned) {
        const attenuation = state.camMode === 4 ? distanceGain(camera.position, viewPos) : 1;
        rolling.update(viewTel, attenuation);
      }
      updateAttitude(viewQuat);
    } else {
      // 全员 DNF 移除后仍保持自由视角可移动 & HUD 清零不报错
      if (hudTime.firstChild) hudTime.firstChild.nodeValue = state.raceTime.toFixed(2);
      if (hudSpeed.firstChild) hudSpeed.firstChild.nodeValue = '0';
      if (state.camMode === 4) updateCamera(dt, _zeroVec, 0, 0);
    }

    // Let the existing finish brakes run until the whole grid has stopped.
    // Never throttle a live lap or stop a car as it crosses the line.
    if (raceComplete) {
      const stopped = activeIndices.every(i => carRaceStates[i].status === 'dnf' ||
        (carSpeeds[i] < 0.6 && carRaceStates[i].telemetry?.groundedCount >= 2));
      stoppedTime = stopped ? stoppedTime + dt : 0;
      if (stoppedTime >= 1) {
        state.mode = 'finished';
        updateEnergyResults();
        rolling.stop();
        sleepAudio();
      }
    }

    f1BoardAccum += dt;
    if (f1BoardAccum >= 0.10) {
      f1BoardAccum = 0;
      updateF1Leaderboard();
      updateBoxBtnUI();
    }
  } else {
    if (state.paddockOpen && state.mode !== 'racing') {
      cameraMoving = updatePaddockShowroomCamera(dt);
      updateAttitude(_zeroQuat);
    } else {
      const viewIdx = carEntities[state.focusCar]
        ? state.focusCar
        : activeIndicesNow.find((i) => carEntities[i]);
      const viewCar = carRaceStates[viewIdx]?.status !== 'dnf' ? carEntities[viewIdx] : null;
      if (viewCar) {
        const pos = viewCar.rootGroup.position;
        const viewS = currentTrack.spline.findNearestS(pos, getCarSByIdx(viewIdx));
        cameraMoving = updateCamera(dt, pos, 0, viewS, carSpline(viewIdx), viewCar.rootGroup.quaternion, null);
        updateAttitude(viewCar.rootGroup.quaternion);
      } else if (state.camMode === 4) {
        cameraMoving = updateCamera(dt, _zeroVec, 0, 0);
      }
    }
  }

  crystalFX.update(dt);
  pitDirector.begin(dt, state, carEntities);
  const moving = state.mode === 'racing' || pitDirector.previewCar !== null || state.paddockOpen;
  // The light is fixed in world space. Camera motion and UV animation
  // do not invalidate its depth map. Restore parked shadows after service.
  if (moving || wasMoving) renderer.shadowMap.needsUpdate = true;
  wasMoving = moving;
  try {
    const visualDt = moving ? dt : Math.min(0.25, elapsed);
    currentTrack.updateDynamics(visualDt, carEntities, state.nightMode, pitDirector);
    const activeCam = pitDirector.camera(camera);
    // Real WebGL Single-Pass IGN Radial Motion Blur (active during racing in First-Person, Low Chase & 3D Chase; 0 overhead otherwise!)
    let targetBlur = 0;
    let targetChroma = 0;
    let targetVig = 0;
    let bInner = 0.16;
    let bOuter = 0.72;
    if (state.mode === 'racing' && !state.paddockOpen && pitDirector.previewCar === null && (state.camMode === 5 || state.camMode === 1 || state.camMode === 0)) {
      const viewIdxB = carEntities[state.focusCar] ? state.focusCar : 0;
      const spdB = carSpeeds[viewIdxB] || 0;
      const telB = carRaceStates[viewIdxB]?.telemetry || null;
      const isBoostB = !!(telB && telB.boostActive);
      const draftB = telB ? (telB.draftFactor || 0) : 0;
      if (state.camMode === 5) {
        // 第一视角：最强真实光学径向运动模糊 + 边缘色散（中心 13% 极锐利，外圈丝滑拉丝！）
        const f = THREE.MathUtils.clamp((spdB - 42) / 145, 0, 1.35);
        targetBlur = Math.pow(f, 1.25) * 0.155 + (isBoostB ? 0.065 : 0) + draftB * 0.025;
        targetChroma = Math.max(0, f - 0.35) * 0.011 + (isBoostB ? 0.008 : 0);
        targetVig = Math.min(0.26, f * 0.19 + (isBoostB ? 0.06 : 0));
        bInner = 0.13;
        bOuter = 0.66;
      } else if (state.camMode === 1) {
        // 贴地追尾：强效径向速度模糊
        const f = THREE.MathUtils.clamp((spdB - 55) / 150, 0, 1.3);
        targetBlur = Math.pow(f, 1.25) * 0.115 + (isBoostB ? 0.052 : 0) + draftB * 0.018;
        targetChroma = Math.max(0, f - 0.42) * 0.008 + (isBoostB ? 0.006 : 0);
        targetVig = Math.min(0.18, f * 0.13);
        bInner = 0.21;
        bOuter = 0.76;
      } else {
        // 3D 追尾：克制但一眼可见的高速动态模糊
        const f = THREE.MathUtils.clamp((spdB - 68) / 155, 0, 1.25);
        targetBlur = Math.pow(f, 1.3) * 0.082 + (isBoostB ? 0.045 : 0);
        targetChroma = Math.max(0, f - 0.50) * 0.006 + (isBoostB ? 0.005 : 0);
        targetVig = Math.min(0.12, f * 0.08);
        bInner = 0.27;
        bOuter = 0.84;
      }
    }
    _smoothBlurStrength += (targetBlur - _smoothBlurStrength) * (1 - Math.exp(-10.0 * dt));
    _blurParams.strength = _smoothBlurStrength;
    _blurParams.innerR = bInner;
    _blurParams.outerR = bOuter;
    _blurParams.chroma = targetChroma;
    _blurParams.vignette = targetVig;
    _blurParams.centerX = 0.5 - THREE.MathUtils.clamp(_fpLatLean, -1, 1) * 0.055;
    _blurParams.centerY = state.camMode === 5 ? 0.46 : 0.49;

    speedBlur.render(scene, activeCam, _blurParams);
    if (state.paddockOpen) {
      if (mpMeshCanvas && !mpMeshCanvas.hidden) {
        paddockRadar.render(now * 0.001, lastMpState, paddockPreviewSlot);
      }
      paddockArPins.update(activeCam, carEntities, activeIndicesNow, lastMpState, paddockPreviewSlot, getViewportRect());
    }
  } finally {
    currentTrack.restoreServicePoses();
  }
  if (moving || cameraMoving || comMoving) requestFrame();
  else if (currentTrack.hasIdleAnimation(camera, carEntities)) {
    pulseTimer = setTimeout(requestFrame, 1000 / 12);
  }
}

// --- UI Bindings ---
document.querySelectorAll('#track-selector button').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (isMpTrackLocked()) return;
    document.querySelectorAll('#track-selector button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    loadTrack(btn.dataset.track);
    if (mp && mp.isHost) mp.broadcastLobby();
  });
});

function updateWidthLabel(v) {
  const tag = v <= 1.35 ? '贴身风火轮' : v <= 1.85 ? '标准窄道' : v <= 2.45 ? '宽体赛道' : '双车并排宽道';
  valWidth.textContent = `${v.toFixed(2)}× ${tag}`;
}

slWidth.addEventListener('input', () => {
  if (isMpTrackLocked()) return;
  const v = parseFloat(slWidth.value);
  state.config.trackWidthMult = v;
  if (!state.car2Enabled) state.prevTrackWidthMult = v;
  updateWidthLabel(v);
  loadTrack(state.trackId);
  if (mp && mp.isHost) mp.broadcastLobby();
});

if (slF1Laps && valF1Laps) {
  slF1Laps.addEventListener('input', () => {
    if (isMpTrackLocked()) return;
    const laps = Math.max(1, Math.min(50, parseInt(slF1Laps.value, 10) || 5));
    state.config.f1Laps = laps;
    valF1Laps.textContent = `${laps} 圈`;
    if (currentTrack && currentTrack.spline.isLoop) {
      currentTrack.spline.totalLaps = laps;
      resetToGarage();
      if (mp && mp.isHost) mp.broadcastLobby();
    }
  });
}

const slRailH = document.getElementById('slider-rail-h');
const valRailH = document.getElementById('val-rail-h');
if (slRailH && valRailH) {
  slRailH.addEventListener('input', () => {
    if (isMpTrackLocked()) return;
    const v = parseFloat(slRailH.value);
    state.config.railHeight = v;
    valRailH.textContent = `${v.toFixed(2)} m`;
    loadTrack(state.trackId);
    if (mp && mp.isHost) mp.broadcastLobby();
  });
}

function getActiveCarIndices() {
  const list = [0];
  if (state.car2Enabled) list.push(1);
  if (state.car3Enabled) list.push(2);
  if (state.car4Enabled) list.push(3);
  if (state.car5Enabled) list.push(4);
  return list;
}

function getTuneCfg() {
  if (mp && mp.isOnline) {
    state.tuneCar = mp.mySlot;
    return state.carConfigs[mp.mySlot];
  }
  const active = getActiveCarIndices();
  const idx = active.includes(state.tuneCar) ? state.tuneCar : 0;
  return state.carConfigs[idx];
}

function getActiveTuneTarget() {
  const cfg = getTuneCfg();
  const isLoop = !!(currentTrack && currentTrack.spline && currentTrack.spline.isLoop);
  if (isLoop && state.tuneMode === 'pit' && cfg.pitSetup) {
    return cfg.pitSetup;
  }
  return cfg;
}

function pushPitSetupToLiveCar(idx) {
  const cfg = state.carConfigs[idx];
  const ent = carEntities[idx];
  if (cfg && cfg.pitSetup && ent && ent.setNextPitSetup) {
    ent.setNextPitSetup(cfg.pitSetup);
  }
  if (mp && mp.isClient && cfg?.pitSetup && idx === mp.mySlot) {
    mp.sendPitSetup(cfg.pitSetup);
  }
}

const tuneModeSection = document.getElementById('tune-mode-section');
const pitSetupControls = document.getElementById('pit-setup-controls');
const btnPitSetupEnable = document.getElementById('btn-pit-setup-enable');
const pitSetupEnableTitle = document.getElementById('pit-setup-enable-title');
const btnPitSetupCopy = document.getElementById('btn-pit-setup-copy');

function updatePitSetupUI() {
  const isLoop = !!(currentTrack && currentTrack.spline && currentTrack.spline.isLoop);
  if (!isLoop && state.tuneMode === 'pit') state.tuneMode = 'garage';
  if (tuneModeSection) tuneModeSection.classList.toggle('hidden', !isLoop);
  if (!isLoop) return;
  document.querySelectorAll('#tune-mode-selector button').forEach((b) => {
    b.classList.toggle('active', b.dataset.tuneMode === state.tuneMode);
  });
  if (pitSetupControls) pitSetupControls.classList.toggle('hidden', state.tuneMode !== 'pit');
  const cfg = getTuneCfg();
  const ps = cfg.pitSetup;
  if (btnPitSetupEnable && ps) {
    btnPitSetupEnable.classList.toggle('active', !!ps.enabled);
    if (pitSetupEnableTitle) {
      pitSetupEnableTitle.textContent = ps.enabled
        ? '🔧 下次进站启用预配：已开启'
        : '下次进站启用预配：关';
    }
  }
}

document.querySelectorAll('#tune-mode-selector button').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.tuneMode = btn.dataset.tuneMode || 'garage';
    syncTuningUIFromCar();
    syncMpPermissions();
  });
});

if (btnPitSetupEnable) {
  btnPitSetupEnable.addEventListener('click', () => {
    const active = getActiveCarIndices();
    const idx = (mp && mp.isOnline) ? mp.mySlot : (active.includes(state.tuneCar) ? state.tuneCar : 0);
    const ps = state.carConfigs[idx]?.pitSetup;
    if (!ps) return;
    ps.enabled = !ps.enabled;
    pushPitSetupToLiveCar(idx);
    updatePitSetupUI();
  });
}

if (btnPitSetupCopy) {
  btnPitSetupCopy.addEventListener('click', () => {
    const active = getActiveCarIndices();
    const idx = (mp && mp.isOnline) ? mp.mySlot : (active.includes(state.tuneCar) ? state.tuneCar : 0);
    const cfg = state.carConfigs[idx];
    if (!cfg || !cfg.pitSetup) return;
    cfg.pitSetup.weightMass = cfg.weightMass;
    cfg.pitSetup.comX = cfg.comX;
    cfg.pitSetup.comY = cfg.comY;
    cfg.pitSetup.comZ = cfg.comZ;
    cfg.pitSetup.wheel = cfg.wheel;
    cfg.pitSetup.mods = [...(cfg.mods || [])];
    pushPitSetupToLiveCar(idx);
    syncTuningUIFromCar();
  });
}

const modCountBadge = document.getElementById('mod-count-badge');
const aiStrategySection = document.getElementById('ai-strategy-section');
const btnAiToggle = document.getElementById('btn-ai-toggle');
const aiToggleTitle = document.getElementById('ai-toggle-title');
const aiToggleSub = document.getElementById('ai-toggle-sub');
const aiStrategyStatus = document.getElementById('ai-strategy-status');
let _lastAiStatusText = '';

function updateAiStrategyUI() {
  const isLoop = !!(currentTrack && currentTrack.spline && currentTrack.spline.isLoop);
  if (aiStrategySection) aiStrategySection.classList.toggle('hidden', !isLoop);
  if (!isLoop) return;

  const active = getActiveCarIndices();
  const tuneIdx = active.includes(state.tuneCar) ? state.tuneCar : 0;
  const cfg = state.carConfigs[tuneIdx];
  const aiOn = !!(cfg && cfg.aiEnabled);
  const cName = CAR_META[tuneIdx] ? CAR_META[tuneIdx].name : '红车';

  if (btnAiToggle) btnAiToggle.classList.toggle('active', aiOn);
  if (aiToggleTitle) aiToggleTitle.textContent = aiOn ? `🤖 AI 托管进站策略：已开启 (${cName})` : `AI 托管进站策略：关闭 (${cName})`;
  if (aiToggleSub) {
    aiToggleSub.textContent = aiOn
      ? '实时评估胎耗 / 圈速衰减 / Undercut / 出站车流自动进站（不改改装）'
      : '开启后 AI 自动决策何时进站，不改动车辆配重与改装件';
  }
  if (aiStrategyStatus) {
    if (!aiOn) {
      aiStrategyStatus.classList.add('hidden');
    } else {
      aiStrategyStatus.classList.remove('hidden');
      const ent = carEntities[tuneIdx];
      const wear = ent && ent.getTireWear ? ent.getTireWear() : 1.0;
      const st = f1Strategist.getStatus(tuneIdx);
      const nextText = state.mode === 'racing' && st
        ? `胎命 ${Math.round(wear * 100)}% · 预估完赛 ${Math.round(st.projectedFinishWear * 100)}% · ${st.reason}`
        : `待命：发车后 AI 将实时接管 ${cName} 的 F1 进站策略`;
      if (nextText !== _lastAiStatusText) {
        _lastAiStatusText = nextText;
        aiStrategyStatus.textContent = nextText;
      }
    }
  }
}

if (btnAiToggle) {
  btnAiToggle.addEventListener('click', () => {
    if (mp && mp.isOnline) return;
    const active = getActiveCarIndices();
    const tuneIdx = active.includes(state.tuneCar) ? state.tuneCar : 0;
    const cfg = state.carConfigs[tuneIdx];
    if (!cfg) return;
    cfg.aiEnabled = !cfg.aiEnabled;
    _lastAiStatusText = '';
    updateAiStrategyUI();
    updateBoxBtnUI();
    updateF1Leaderboard();
  });
}

function applyTuneChange() {
  const isLoop = !!(currentTrack && currentTrack.spline && currentTrack.spline.isLoop);
  if (isLoop && state.tuneMode === 'pit') {
    const active = getActiveCarIndices();
    const idx = (mp && mp.isOnline) ? mp.mySlot : (active.includes(state.tuneCar) ? state.tuneCar : 0);
    const ps = state.carConfigs[idx]?.pitSetup;
    if (ps) {
      ps.enabled = true;
      pushPitSetupToLiveCar(idx);
      updatePitSetupUI();
    }
  } else if (mp && mp.isOnline && state.mode === 'racing') {
    // Strictly never reset a live online race from garage setup controls!
    return;
  } else if (mp && mp.isClient) {
    if (state.mode !== 'garage') return;
    const myCfg = state.carConfigs[mp.mySlot];
    if (myCfg) {
      mp.syncMySetup(myCfg);
      rebuildCar();
      invalidateShadows();
    }
  } else {
    resetToGarage();
    if (mp && mp.isHost) mp.broadcastLobby();
  }
}

function syncTuningUIFromCar() {
  updatePitSetupUI();
  const cfg = getActiveTuneTarget();
  const mods = cfg.mods || [];
  slWeight.value = String(cfg.weightMass);
  valWeight.textContent = `${cfg.weightMass.toFixed(1)} kg`;
  const isPitTab = state.tuneMode === 'pit' && currentTrack?.spline?.isLoop;
  renderComInstrument(
    cfg.comX,
    cfg.comY,
    cfg.comZ,
    state.liveComMode ? '⚡ 实时操控' : (isPitTab ? '进站预配' : '静态预设'),
    state.liveComMode ? 'live' : '',
    state.liveComMode ? 'WASD 前后左右 · OL 上下 · 实时生效' : 'W/S 前后 · A/D 左右 · O/L 上下 · 可直接拖动金球'
  );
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
  _lastAiStatusText = '';
  updateAiStrategyUI();
}

const carTuneBar = document.getElementById('car-tune-bar');
document.querySelectorAll('#car-tune-selector button').forEach((btn) => {
  btn.addEventListener('click', () => {
    const chosen = Number(btn.dataset.car);
    if (mp && mp.isClient && chosen !== mp.mySlot) {
      state.focusCar = chosen;
      state.tuneCar = mp.mySlot;
      updateFocusCarBtn();
      showPitBanner(`已切镜头观战 ${CAR_META[chosen].code} · 调校目标保持为你的席位 (${CAR_META[mp.mySlot].code})`);
      return;
    }
    state.tuneCar = chosen;
    syncTuningUIFromCar();
    if (getActiveCarIndices().includes(state.tuneCar)) {
      state.focusCar = state.tuneCar;
      updateFocusCarBtn();
    }
  });
});

slWeight.addEventListener('input', () => {
  if (isMpSetupLocked()) return;
  const cfg = getActiveTuneTarget();
  cfg.weightMass = parseFloat(slWeight.value);
  valWeight.textContent = `${cfg.weightMass.toFixed(1)} kg`;
  applyTuneChange();
});

function applyComValues(nx, ny, nz, liveOnly = false) {
  const cx = Number(THREE.MathUtils.clamp(nx, COM_X_MIN, COM_X_MAX).toFixed(2));
  const cy = Number(THREE.MathUtils.clamp(ny, COM_Y_MIN, COM_Y_MAX).toFixed(2));
  const cz = Number(THREE.MathUtils.clamp(nz, COM_Z_MIN, COM_Z_MAX).toFixed(2));
  const focusIdx = (mp && mp.isOnline) ? mp.mySlot : (carEntities[state.focusCar] ? state.focusCar : 0);
  const focusEnt = carEntities[focusIdx];
  const isLiveNow = liveOnly || state.liveComMode || state.mode === 'racing';

  if (isLiveNow && focusEnt && focusEnt.setLiveCom) {
    focusEnt.setLiveCom(cx, cy, cz);
    if (state.mode !== 'racing' && state.carConfigs[focusIdx]) {
      state.carConfigs[focusIdx].comX = cx;
      state.carConfigs[focusIdx].comY = cy;
      state.carConfigs[focusIdx].comZ = cz;
    }
    if (mp && mp.isClient) {
      mp.sendLiveCom(cx, cy, cz, true);
    }
    renderComInstrument(cx, cy, cz, state.liveComMode ? '⚡ 实时操控' : '即时微调', 'live', 'WASD 前后左右 · OL 上下 · 实时生效');
    requestFrame();
  } else {
    if (mp && mp.isClient) state.tuneCar = mp.mySlot;
    const cfg = getActiveTuneTarget();
    cfg.comX = cx;
    cfg.comY = cy;
    cfg.comZ = cz;
    renderComInstrument(cx, cy, cz);
    applyTuneChange();
  }
}

function bindTopDownComPad(padEl, forceLive = false) {
  if (!padEl) return;
  let dragging = false;
  const updateFromEvent = (e) => {
    const rect = padEl.getBoundingClientRect();
    const uNorm = THREE.MathUtils.clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    const vNorm = THREE.MathUtils.clamp((e.clientY - rect.top) / Math.max(1, rect.height), 0, 1);
    // Map inner silhouette region (16%..84% width -> -0.55..+0.55 Z; 14%..86% height -> +1.0..-1.0 X)
    const nz = THREE.MathUtils.clamp(((uNorm - 0.5) / 0.34) * COM_Z_MAX, COM_Z_MIN, COM_Z_MAX);
    const nx = THREE.MathUtils.clamp(((0.5 - vNorm) / 0.36) * COM_X_MAX, COM_X_MIN, COM_X_MAX);
    const focusIdx = carEntities[state.focusCar] ? state.focusCar : 0;
    const curY = (forceLive || state.liveComMode || state.mode === 'racing') && carEntities[focusIdx]?.getLiveCom
      ? carEntities[focusIdx].getLiveCom().y
      : getActiveTuneTarget().comY;
    applyComValues(nx, curY, nz, forceLive);
  };
  padEl.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    dragging = true;
    padEl.setPointerCapture?.(e.pointerId);
    updateFromEvent(e);
  });
  padEl.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    e.stopPropagation();
    updateFromEvent(e);
  });
  const stop = (e) => {
    if (!dragging) return;
    dragging = false;
    try { padEl.releasePointerCapture?.(e.pointerId); } catch {}
  };
  padEl.addEventListener('pointerup', stop);
  padEl.addEventListener('pointercancel', stop);
  padEl.addEventListener('dblclick', (e) => {
    e.stopPropagation();
    applyComValues(0, 0.05, 0, forceLive);
  });
}

function bindComYPad(yPadEl, forceLive = false) {
  if (!yPadEl) return;
  let dragging = false;
  const updateFromEvent = (e) => {
    const rect = yPadEl.getBoundingClientRect();
    const t = THREE.MathUtils.clamp(1.0 - (e.clientY - rect.top) / Math.max(1, rect.height), 0, 1);
    const ny = COM_Y_MIN + t * (COM_Y_MAX - COM_Y_MIN);
    const focusIdx = carEntities[state.focusCar] ? state.focusCar : 0;
    const isLive = (forceLive || state.liveComMode || state.mode === 'racing') && carEntities[focusIdx]?.getLiveCom;
    const cur = isLive ? carEntities[focusIdx].getLiveCom() : { x: getActiveTuneTarget().comX, z: getActiveTuneTarget().comZ };
    applyComValues(cur.x, ny, cur.z, forceLive);
  };
  yPadEl.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    dragging = true;
    yPadEl.setPointerCapture?.(e.pointerId);
    updateFromEvent(e);
  });
  yPadEl.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    e.stopPropagation();
    updateFromEvent(e);
  });
  const stop = (e) => {
    if (!dragging) return;
    dragging = false;
    try { yPadEl.releasePointerCapture?.(e.pointerId); } catch {}
  };
  yPadEl.addEventListener('pointerup', stop);
  yPadEl.addEventListener('pointercancel', stop);
}

bindTopDownComPad(comPad, false);
bindTopDownComPad(hudComPad, true);
bindComYPad(comYPad, false);
bindComYPad(hudComYPad, true);

if (btnComReset) {
  btnComReset.addEventListener('click', () => applyComValues(0, 0.05, 0, state.liveComMode || state.mode === 'racing'));
}
if (btnLiveCom) {
  btnLiveCom.addEventListener('click', () => setLiveComMode(!state.liveComMode));
}
if (btnLiveComExit) {
  btnLiveComExit.addEventListener('click', () => setLiveComMode(false));
}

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
    if (isMpSetupLocked()) return;
    document.querySelectorAll('#wheel-selector button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    getActiveTuneTarget().wheel = btn.dataset.wheel;
    applyTuneChange();
  });
});

document.querySelectorAll('#mod-selector button').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (isMpSetupLocked()) return;
    const cfg = getActiveTuneTarget();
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
    applyTuneChange();
  });
});

btnLaunch.addEventListener('click', launchRace);
btnReset.addEventListener('click', resetToGarage);

const camNames = ['3D追尾', '贴地追尾', '高空俯瞰', '车头前上', '自由视角', '第一视角'];
const camCycleOrder = [0, 5, 1, 2, 3, 4];
const mobileFreecamPad = document.getElementById('mobile-freecam-pad');
const isTouchCapable = isMobileDevice || ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);

function updateMobileFreecamPadVisibility() {
  if (!mobileFreecamPad) return;
  const showPad = state.camMode === 4 && isTouchCapable;
  mobileFreecamPad.classList.toggle('hidden', !showPad);
  if (!showPad) {
    // 退出自由视角时清空虚拟方向键状态
    ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE'].forEach((k) => { state.keys[k] = false; });
    mobileFreecamPad.querySelectorAll('.mc-btn.pressed').forEach((b) => b.classList.remove('pressed'));
  }
}

let freeHintTimer = null;
function selectCamera(mode) {
  pitDirector.stop();
  state.camMode = mode;
  btnCam.textContent = `视角: ${camNames[state.camMode]}`;
  clearTimeout(freeHintTimer);
  if (state.camMode === 4) {
    // 记住同一赛道上次自由视角停下的位置与朝向，仅在首次进入或切换新赛道时从当前视角初始化
    if (!state.freeCam.initialized || state.freeCam.trackId !== state.trackId) {
      initFreeCamFromCurrent();
    }
    freeHintEl.classList.remove('hidden');
    // 操作提示显示 3.5 秒后自动淡出隐藏，不遮挡手机端自由视角画面
    freeHintTimer = setTimeout(() => {
      freeHintEl.classList.add('hidden');
    }, 3500);
    renderer.domElement.style.cursor = 'grab';
  } else {
    freeHintEl.classList.add('hidden');
    renderer.domElement.style.cursor = 'default';
  }
  updateMobileFreecamPadVisibility();
}
btnCam.addEventListener('click', () => {
  const pos = camCycleOrder.indexOf(state.camMode);
  const next = camCycleOrder[(pos + 1) % camCycleOrder.length];
  selectCamera(next);
});

// Jump the existing free camera to the focused car's bay without changing race state.
function viewPit(upper) {
  const bay = currentTrack?.group.getObjectByName('PitBay-' + state.focusCar);
  if (!bay) return;
  const portrait = camera.aspect < 1;
  const eye = upper ? new THREE.Vector3(1.48, 5.41, -3.18) : new THREE.Vector3(5.7, 5.45, -11.65);
  const aim = upper ? new THREE.Vector3(.05, 5.38, 4.52) : new THREE.Vector3(0, 3.39, 2.65);
  if (portrait) eye.z -= (upper ? 2.5 : 5.4) / camera.aspect;
  camera.position.copy(bay.localToWorld(eye));
  camera.up.set(0, 1, 0);
  camera.fov = portrait ? 68 : upper ? 48 : 41;
  camera.updateProjectionMatrix();
  camera.lookAt(bay.localToWorld(aim));
  initFreeCamFromCurrent();
  state.freeCam.pitView = {
    eye: camera.position.clone(), up: new THREE.Vector3(0, 1, 0).applyQuaternion(bay.quaternion),
  };
  selectCamera(4);
  setPanelCollapsed(true);
}
document.getElementById('btn-pit-preview').onclick = () => {
  if (mp && mp.isOnline) return;
  if (state.mode === 'garage' && carEntities[state.focusCar]) pitDirector.preview(state.focusCar);
};
document.getElementById('btn-pit-view').onclick = () => viewPit(false);
document.getElementById('btn-suite-view').onclick = () => viewPit(true);

// Minecraft-PE style multi-touch virtual D-pad & vertical buttons
if (mobileFreecamPad) {
  mobileFreecamPad.querySelectorAll('[data-mc-key]').forEach((btn) => {
    const key = btn.dataset.mcKey;
    const press = (e) => {
      e.preventDefault();
      e.stopPropagation();
      try { btn.setPointerCapture(e.pointerId); } catch (_) {}
      state.keys[key] = true;
      btn.classList.add('pressed');
    };
    const release = (e) => {
      e.preventDefault();
      e.stopPropagation();
      state.keys[key] = false;
      btn.classList.remove('pressed');
    };
    btn.addEventListener('pointerdown', press);
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', release);
  });
}

// Collapsible & Draggable F1 Leaderboard (works on Mobile Touch & Desktop Mouse!)
const f1BoardEl = document.getElementById('f1-board');
const f1HeaderEl = document.getElementById('f1-header');
const btnF1Collapse = document.getElementById('btn-f1-collapse');

if (btnF1Collapse && f1BoardEl) {
  btnF1Collapse.addEventListener('pointerdown', (e) => e.stopPropagation());
  btnF1Collapse.addEventListener('click', (e) => {
    e.stopPropagation();
    const isCol = f1BoardEl.classList.toggle('collapsed');
    btnF1Collapse.textContent = isCol ? '▸' : '▾';
  });
}

if (f1HeaderEl && f1BoardEl) {
  let dragPid = null;
  let dragOffX = 0;
  let dragOffY = 0;
  f1HeaderEl.addEventListener('pointerdown', (e) => {
    if (e.target && e.target.closest && e.target.closest('#btn-f1-collapse')) return;
    dragPid = e.pointerId;
    const rect = f1BoardEl.getBoundingClientRect();
    dragOffX = e.clientX - rect.left;
    dragOffY = e.clientY - rect.top;
    try { f1HeaderEl.setPointerCapture(e.pointerId); } catch (_) {}
  });
  f1HeaderEl.addEventListener('pointermove', (e) => {
    if (dragPid !== e.pointerId) return;
    const rect = f1BoardEl.getBoundingClientRect();
    const maxL = Math.max(4, window.innerWidth - rect.width - 4);
    const maxT = Math.max(4, window.innerHeight - rect.height - 4);
    const newL = THREE.MathUtils.clamp(e.clientX - dragOffX, 4, maxL);
    const newT = THREE.MathUtils.clamp(e.clientY - dragOffY, 4, maxT);
    f1BoardEl.style.left = `${newL}px`;
    f1BoardEl.style.top = `${newT}px`;
  });
  const endDrag = (e) => {
    if (dragPid === e.pointerId) dragPid = null;
  };
  f1HeaderEl.addEventListener('pointerup', endDrag);
  f1HeaderEl.addEventListener('pointercancel', endDrag);
}

btnGhost.addEventListener('click', () => {
  ghost.enabled = !ghost.enabled;
  btnGhost.textContent = `影子车: ${ghost.enabled ? '开' : '关'}`;
  btnGhost.classList.toggle('active', ghost.enabled);
  if (!ghost.enabled) ghost.hide();
});

const carLabels = ['红车', '抹茶绿', '珍珠白', '暗夜黑', '银箭W17'];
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
    btnFocusCar.textContent = `跟拍 ${getDriverDisplayName(state.focusCar, true)}`;
    btnFocusCar.classList.toggle('active', state.focusCar !== 0);
    syncTuningUIFromCar();
  }
  updateBoxBtnUI();
}

function updateBoxBtnUI() {
  if (!btnBox) return;
  const isLoop = !!(currentTrack && currentTrack.spline && currentTrack.spline.isLoop);
  btnBox.classList.toggle('hidden', !isLoop);
  if (!isLoop) return;
  // In online mode, BOX ALWAYS controls YOUR own car (mp.mySlot), never someone you are spectating!
  const idx = (mp && mp.isOnline) ? mp.mySlot : (carEntities[state.focusCar] ? state.focusCar : 0);
  const ent = carEntities[idx];
  const cName = (mp && mp.isOnline) ? getDriverDisplayName(idx, true) : getDriverDisplayName(idx, true);
  const isAi = !(mp && mp.isOnline) && !!(state.carConfigs[idx] && state.carConfigs[idx].aiEnabled);
  const pState = ent && ent.getPitState ? ent.getPitState() : 'none';
  const pReq = ent && ent.isPitRequested ? ent.isPitRequested() : false;
  if (pState !== 'none') {
    btnBox.textContent = `${pitStatus(pState, pReq)} · ${cName}`;
    btnBox.classList.add('active');
  } else if (pReq) {
    btnBox.textContent = `BOX 已预约 · ${cName}`;
    btnBox.classList.add('active');
  } else {
    btnBox.textContent = isAi ? `AI · ${cName}` : `BOX · ${cName}`;
    btnBox.classList.remove('active');
  }
}

function toggleFocusedCarBox() {
  if (!currentTrack || !currentTrack.spline || !currentTrack.spline.isLoop) return;
  // In online mode, BOTH Host and Client can ONLY pit their OWN claimed car!
  const idx = (mp && mp.isOnline) ? mp.mySlot : (carEntities[state.focusCar] ? state.focusCar : 0);
  const ent = carEntities[idx];
  if (!ent || !ent.requestPit) return;
  if (ent.getPitState() !== 'none') return;
  const nextReq = !ent.isPitRequested();
  ent.requestPit(nextReq);
  if (mp && mp.isClient) {
    mp.sendPitRequest(nextReq);
    updateBoxBtnUI();
    updateF1Leaderboard();
    return;
  }
  if (state.carConfigs[idx] && state.carConfigs[idx].aiEnabled && carRaceStates[idx]) {
    f1Strategist.setManualOverride(idx, carRaceStates[idx].lap || 1);
  }
  updateBoxBtnUI();
  updateAiStrategyUI();
  updateF1Leaderboard();
  if (state.mode === 'racing' && !raceComplete) {
    const hasPitSetup = !!(state.carConfigs[idx]?.pitSetup?.enabled);
    showPitBanner(
      nextReq
        ? `🔧 BOX BOX! ${CAR_META[idx].code} 已预约本圈进站${hasPitSetup ? '（含改装调校 +1.0s）' : '换胎'}`
        : `⚡ ${CAR_META[idx].code} 已取消进站预约 (Stay Out)`,
      true
    );
  }
}

if (btnBox) {
  btnBox.addEventListener('click', toggleFocusedCarBox);
}

if (btnFocusCar) {
  btnFocusCar.addEventListener('click', () => {
    const active = getActiveCarIndices().filter((i) => carEntities[i] && carRaceStates[i].status !== 'dnf');
    if (active.length <= 1) return;
    const pos = active.indexOf(state.focusCar);
    state.focusCar = active[(pos + 1) % active.length];
    updateFocusCarBtn();
  });
}

function syncMultiCarTrackWidth(wasMulti) {
  const activeCount = getActiveCarIndices().length;
  const isMulti = activeCount > 1;
  if (!wasMulti && isMulti) {
    state.prevTrackWidthMult = state.config.trackWidthMult;
    const widened = Math.min(4.0, +(state.prevTrackWidthMult * 2).toFixed(2));
    state.config.trackWidthMult = widened;
    slWidth.value = String(widened);
    updateWidthLabel(widened);
  } else if (wasMulti && !isMulti) {
    const restored = state.prevTrackWidthMult || 1.32;
    state.config.trackWidthMult = restored;
    slWidth.value = String(restored);
    updateWidthLabel(restored);
  }
}

function bindExtraCarToggle(btn, stateKey, onLabel, offLabel) {
  if (!btn) return;
  btn.addEventListener('click', () => {
    if (mp && mp.isOnline) {
      showPitBanner('联机房默认 5 车同场（空余席位由 AI 自动补齐）');
      return;
    }
    const wasMulti = getActiveCarIndices().length > 1;
    state[stateKey] = !state[stateKey];
    btn.textContent = state[stateKey] ? onLabel : offLabel;
    btn.classList.toggle('active', state[stateKey]);
    syncMultiCarTrackWidth(wasMulti);
    updateFocusCarBtn();
    loadTrack(state.trackId);
  });
}
bindExtraCarToggle(btnCar2, 'car2Enabled', '2绿:开', '+2绿');
bindExtraCarToggle(btnCar3, 'car3Enabled', '3白:开', '+3白');
bindExtraCarToggle(btnCar4, 'car4Enabled', '4黑:开', '+4黑');
bindExtraCarToggle(btnCar5, 'car5Enabled', '5W17:开', '+5W17');

const btnNight = document.getElementById('btn-night');
  if (btnNight) {
    btnNight.addEventListener('click', () => {
      if (mp && mp.isClient) return;
      state.nightMode = !state.nightMode;
      btnNight.textContent = state.nightMode ? '夜间' : '日间';
      btnNight.classList.toggle('active', state.nightMode);
      applyDayNightMode();
      if (mp && mp.isHost) mp.broadcastLobby();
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
  if (tunnel.open) return;
  const activeTag = document.activeElement?.tagName;
  if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
    if (e.code === 'Escape' && state.paddockOpen) {
      setPaddockOpen(false);
    }
    return;
  }
  if (state.paddockOpen) {
    if (e.code === 'Escape') {
      e.preventDefault();
      setPaddockOpen(false);
    }
    return;
  }
  if (pitDirector.previewCar !== null && ['Escape','Space'].includes(e.code)) {
    e.preventDefault();
    pitDirector.stop();
    return;
  }
  state.keys[e.code] = true;
  if (state.liveComMode && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyO', 'KeyL'].includes(e.code)) {
    requestFrame();
  }
  if (state.liveComMode && e.code === 'Escape') {
    e.preventDefault();
    setLiveComMode(false);
    return;
  }
  if (noticeModal && !noticeModal.classList.contains('hidden')) {
    if (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      noticeModal.classList.add('hidden');
    }
    return;
  }
  if (e.code === 'Space') {
    e.preventDefault();
    if (mp && mp.isClient) {
      if (state.mode === 'garage') {
        playTactileClick('lock');
        mp.toggleReady();
      }
      return;
    }
    if (raceComplete || state.mode === 'finished') resetToGarage();
    else launchRace();
  } else if (e.code === 'KeyB') {
    toggleFocusedCarBox();
  } else if (e.code === 'KeyR') {
    if (mp && mp.isClient) return;
    resetToGarage();
  } else if (e.code === 'KeyC') btnCam.click();
  else if ((e.code === 'Tab' || e.code === 'KeyV') && getActiveCarIndices().length > 1) {
    e.preventDefault();
    btnFocusCar.click();
  }
});
window.addEventListener('keyup', (e) => {
  state.keys[e.code] = false;
  if (state.liveComMode) {
    for (let ki = 0; ki < liveComKeyEls.length; ki++) {
      if (liveComKeyEls[ki].dataset.ckey === e.code) liveComKeyEls[ki].classList.remove('pressed');
    }
  }
});

window.addEventListener('resize', () => {
  syncMobileLayoutMode();
  syncViewportSize(false);
});
window.addEventListener('orientationchange', () => {
  setTimeout(() => {
    syncMobileLayoutMode();
    syncViewportSize(false);
  }, 80);
});

// Collapsible Top Toolbar Buttons (视角 / 影子车 / 加车 / 跟拍 / 光源 一键收起)
if (btnToggleToolbar && toolbarButtons) {
  const isInitMobilePortrait = window.innerWidth <= 900 && window.innerHeight > window.innerWidth;
  if (isInitMobilePortrait) {
    toolbarButtons.classList.add('collapsed');
    btnToggleToolbar.textContent = '工具 ▾';
  }
  btnToggleToolbar.addEventListener('click', () => {
    const collapsed = toolbarButtons.classList.toggle('collapsed');
    btnToggleToolbar.textContent = collapsed ? '工具' : '收起';
  });
}

// Collapsible Right Tuning Panel (Desktop Sidebar / Mobile Portrait Widescreen Split-Deck Studio!)
const btnTogglePanel = document.getElementById('btn-toggle-panel');
const btnClosePanel = document.getElementById('btn-close-panel');
const sidePanel = document.getElementById('side-panel');
const panelSectionsWrap = document.getElementById('panel-sections-wrap');
const mobileTuneTabs = document.getElementById('mobile-tune-tabs');
const btnMobileStageRatio = document.getElementById('btn-mobile-stage-ratio');
const btnMobileFullscreen = document.getElementById('btn-mobile-fullscreen');
const mobileGridCarsEl = document.getElementById('mobile-grid-cars');

function isMobilePortraitViewport() {
  return window.innerWidth <= 900 && window.innerHeight > window.innerWidth;
}

function syncMobileGridCarChips() {
  if (!mobileGridCarsEl) return;
  const map = { 2: state.car2Enabled, 3: state.car3Enabled, 4: state.car4Enabled, 5: state.car5Enabled };
  mobileGridCarsEl.querySelectorAll('button[data-mcar]').forEach((b) => {
    b.classList.toggle('active', !!map[Number(b.dataset.mcar)]);
  });
}

function syncMobileLayoutMode() {
  const portrait = isMobilePortraitViewport();
  document.body.classList.toggle('mobile-portrait', portrait);
  const panelOpen = !!(sidePanel && !sidePanel.classList.contains('collapsed'));
  const splitOpen = portrait && (panelOpen || state.paddockOpen);
  document.body.classList.toggle('mobile-split-open', splitOpen);
  if (btnTogglePanel) {
    btnTogglePanel.textContent = panelOpen ? '收起' : '调校';
  }
  if (btnClosePanel) {
    btnClosePanel.textContent = portrait ? '全屏' : '收起';
  }
  syncMobileGridCarChips();
  requestAnimationFrame(() => syncViewportSize(false));
}

function setPanelCollapsed(collapsed) {
  if (!sidePanel) return;
  sidePanel.classList.toggle('collapsed', collapsed);
  document.body.classList.toggle('panel-collapsed', collapsed);
  syncMobileLayoutMode();
}

if (sidePanel && window.innerWidth <= 900) {
  setPanelCollapsed(true);
} else {
  syncMobileLayoutMode();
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
if (btnMobileFullscreen && sidePanel) {
  btnMobileFullscreen.addEventListener('click', () => {
    playTactileClick('tick');
    setPanelCollapsed(true);
  });
}
if (btnMobileStageRatio) {
  btnMobileStageRatio.addEventListener('click', () => {
    playTactileClick('tick');
    const isTall = document.body.classList.toggle('mobile-stage-tall');
    btnMobileStageRatio.textContent = isTall ? '4:3' : '16:9';
    btnMobileStageRatio.classList.toggle('active', isTall);
    requestAnimationFrame(() => syncViewportSize(false));
  });
}
if (mobileTuneTabs && sidePanel) {
  mobileTuneTabs.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-mtab-btn]');
    if (!btn) return;
    const tab = btn.dataset.mtabBtn;
    sidePanel.dataset.activeMtab = tab;
    mobileTuneTabs.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
    if (panelSectionsWrap) panelSectionsWrap.scrollTop = 0;
    playTactileClick('tick');
  });
}
if (mobileGridCarsEl) {
  const btnMap = { 2: btnCar2, 3: btnCar3, 4: btnCar4, 5: btnCar5 };
  mobileGridCarsEl.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-mcar]');
    if (!b) return;
    const targetBtn = btnMap[Number(b.dataset.mcar)];
    if (targetBtn) {
      playTactileClick('tick');
      targetBtn.click();
      syncMobileGridCarChips();
    }
  });
}

// Double-tap (mobile) & Double-click (desktop) on 3D canvas to Launch / Reset!
function handleDoubleTapLaunch() {
  if (pitDirector.previewCar !== null) return;
  if (noticeModal && !noticeModal.classList.contains('hidden')) return;
  if (mpModal && !mpModal.classList.contains('hidden')) return;
  // In online mode: Clients cannot launch/reset, and Host cannot accidentally abort a live race by double-tapping!
  if (mp && mp.isClient) return;
  if (mp && mp.isHost && state.mode === 'racing' && !raceComplete) return;
  // In mobile portrait split-deck studio mode, keep the split screen open so the car launches live right inside the top 16:9 viewport!
  if (sidePanel && window.innerWidth <= 900 && !isMobilePortraitViewport() && !sidePanel.classList.contains('collapsed')) {
    setPanelCollapsed(true);
  }
  if (raceComplete || state.mode === 'finished') resetToGarage();
  else launchRace();
}

renderer.domElement.addEventListener('dblclick', (e) => {
  e.preventDefault();
  handleDoubleTapLaunch();
});

let lastTapTime = 0;
let lastTapX = 0;
let lastTapY = 0;
let touchMoved = false;
let lookTouchId = null;
let lookTouchMoved = false;

renderer.domElement.addEventListener('touchstart', (e) => {
  if (state.camMode === 4) {
    // Minecraft-PE 多点触控视角旋转：追踪落在画布上的独立手指，与左下方向键/右下升降键互不干扰！
    if (lookTouchId === null && e.changedTouches.length > 0) {
      const t = e.changedTouches[0];
      lookTouchId = t.identifier;
      lookTouchMoved = false;
      state.freeCam.dragging = true;
      state.freeCam.lastX = t.clientX;
      state.freeCam.lastY = t.clientY;
    }
    return;
  }
  if (e.touches.length !== 1) return;
  touchMoved = false;
}, { passive: true });

renderer.domElement.addEventListener('touchmove', (e) => {
  if (state.camMode === 4 && lookTouchId !== null) {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === lookTouchId) {
        const dx = t.clientX - state.freeCam.lastX;
        const dy = t.clientY - state.freeCam.lastY;
        if (Math.hypot(dx, dy) > 6) lookTouchMoved = true;
        state.freeCam.lastX = t.clientX;
        state.freeCam.lastY = t.clientY;
        state.freeCam.yaw += dx * 0.0065;
        state.freeCam.pitch = THREE.MathUtils.clamp(state.freeCam.pitch - dy * 0.0065, -1.45, 1.45);
        break;
      }
    }
    return;
  }
  if (e.touches.length !== 1) return;
  touchMoved = true;
}, { passive: true });

renderer.domElement.addEventListener('touchend', (e) => {
  if (state.camMode === 4) {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === lookTouchId) {
        lookTouchId = null;
        state.freeCam.dragging = false;
        // 自由视角下若只是快速轻点（未滑动视角），允许双击屏幕释放/重置赛车！
        if (!lookTouchMoved) {
          const now = performance.now();
          if (now - lastTapTime < 340 && Math.hypot(t.clientX - lastTapX, t.clientY - lastTapY) < 44) {
            e.preventDefault();
            lastTapTime = 0;
            handleDoubleTapLaunch();
          } else {
            lastTapTime = now;
            lastTapX = t.clientX;
            lastTapY = t.clientY;
          }
        }
        break;
      }
    }
    return;
  }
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

renderer.domElement.addEventListener('touchcancel', (e) => {
  for (let i = 0; i < e.changedTouches.length; i++) {
    if (e.changedTouches[i].identifier === lookTouchId) {
      lookTouchId = null;
      state.freeCam.dragging = false;
      break;
    }
  }
}, { passive: true });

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

// The toolbar wraps as opponents are added or the tuning panel opens.
const toolbar = document.querySelector('.hud-top');
new ResizeObserver(() => {
  document.documentElement.style.setProperty('--toolbar-bottom', Math.ceil(toolbar.getBoundingClientRect().bottom + 8) + 'px');
}).observe(toolbar);

let garage;
const tunnel = document.getElementById('tunnel');
const lab = createTunnel({
  renderer, cars: CAR_META, configs: state.carConfigs,
  model: i => garage.get(i),
  finish(i, changed) {
    if (state.mode !== 'garage') return;
    if (mp && mp.isOnline) {
      const myS = mp.mySlot;
      state.focusCar = state.tuneCar = myS;
      updateFocusCarBtn();
      if (changed.has(myS)) {
        state.tuneMode = 'garage';
        if (mp.isClient) {
          mp.syncMySetup(state.carConfigs[myS]);
          rebuildCar();
          invalidateShadows();
        } else if (mp.isHost) {
          resetToGarage();
          mp.broadcastLobby();
        }
      }
      return;
    }
    const active = getActiveCarIndices();
    if (active.includes(i)) state.focusCar = state.tuneCar = i;
    const rebuild = active.some(idx => changed.has(idx));
    if (rebuild) state.tuneMode = 'garage';
    updateFocusCarBtn();
    if (rebuild) resetToGarage();
  },
});
document.getElementById('btn-tunnel').onclick = () => {
  if (!currentTrack || tunnel.open || (workbench && workbench.isOpen())) return;
  if (mp && mp.isOnline && state.mode === 'racing') return;
  pitDirector.stop();
  state.keys = {};
  suspendFrames();
  const targetSlot = (mp && mp.isOnline) ? mp.mySlot : state.focusCar;
  const onlySlot = (mp && mp.isOnline) ? mp.mySlot : null;
  lab.open(targetSlot, state.mode !== 'garage', carEntities, onlySlot);
};

// --- Full-Screen 3D Engineering Workbench (Phase 1: Internal Bay + Mass Dampers + 15cm Drop-Test Rig) ---
const WB_STORAGE_KEY = 'gravity_lab_workbench_builds_v1';
function loadSavedWorkbenchBuilds() {
  try {
    const raw = localStorage.getItem(WB_STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (!Array.isArray(saved)) return;
    saved.forEach((b, idx) => {
      if (state.carConfigs[idx] && b && Array.isArray(b.parts)) {
        state.carConfigs[idx].workbenchBuild = cloneWorkbenchBuild(b);
      }
    });
  } catch {}
}
function saveWorkbenchBuilds() {
  try {
    const payload = state.carConfigs.map((c) => c?.workbenchBuild || null);
    localStorage.setItem(WB_STORAGE_KEY, JSON.stringify(payload));
  } catch {}
}
loadSavedWorkbenchBuilds();

workbench = createWorkbench({
  renderer,
  cars: CAR_META,
  configs: state.carConfigs,
  getModel: (i) => garage?.get(i) || null,
  getNightMode: () => state.nightMode,
  onApplyAndClose(slotIdx, changed) {
    saveWorkbenchBuilds();
    if (mp && mp.isOnline) {
      const myS = mp.mySlot;
      state.focusCar = state.tuneCar = myS;
      updateFocusCarBtn();
      syncTuningUIFromCar();
      if (changed && state.mode === 'garage') {
        if (mp.isClient) {
          mp.syncMySetup(state.carConfigs[myS]);
          rebuildCar();
          invalidateShadows();
        } else if (mp.isHost) {
          resetToGarage();
          mp.broadcastLobby();
        }
      }
      requestFrame();
      return;
    }
    const active = getActiveCarIndices();
    if (active.includes(slotIdx)) state.focusCar = state.tuneCar = slotIdx;
    updateFocusCarBtn();
    syncTuningUIFromCar();
    if (changed && state.mode === 'garage') {
      resetToGarage();
    }
    requestFrame();
  },
});

document.getElementById('btn-workbench')?.addEventListener('click', () => {
  if (!currentTrack || tunnel.open || !workbench || workbench.isOpen()) return;
  if (mp && mp.isOnline && state.mode === 'racing') return;
  pitDirector.stop();
  state.keys = {};
  if (state.paddockOpen) closePaddockOverlay();
  const targetSlot = (mp && mp.isOnline) ? mp.mySlot : state.focusCar;
  const onlySlot = (mp && mp.isOnline) ? mp.mySlot : null;
  workbench.open(targetSlot, {
    onlySlot,
    readOnly: state.mode !== 'garage',
  });
  requestFrame();
});

// Capture also covers the mobile pad, whose handlers stop propagation.
for (const event of ['click', 'input', 'keydown', 'pointerdown', 'wheel', 'resize']) {
  window.addEventListener(event, requestFrame, {capture:true, passive:true});
}
window.addEventListener('mousemove', () => {
  if (state.freeCam.dragging) requestFrame();
});
renderer.domElement.addEventListener('touchmove', () => {
  if (state.camMode === 4) requestFrame();
}, {passive:true});
window.addEventListener('blur', () => { state.keys = {}; state.freeCam.dragging = false; });
document.addEventListener('visibilitychange', () => document.hidden ? suspendFrames() : resumeFrames());
window.addEventListener('pagehide', suspendFrames);
window.addEventListener('pageshow', resumeFrames);
tunnel.addEventListener('close', resumeFrames);
renderer.domElement.addEventListener('webglcontextrestored', invalidateShadows);
THREE.DefaultLoadingManager.onLoad = requestFrame;

// ============================================================================
// PADDOCK LINK — Zero-Cost WebRTC Multiplayer Integration (5-Seat Grid + AI)
// ============================================================================
const btnMp = document.getElementById('btn-mp');
const mpPillLabel = document.getElementById('mp-pill-label');
const mpModal = document.getElementById('mp-modal');
const btnMpClose = document.getElementById('btn-mp-close');
const mpStatusPill = document.getElementById('mp-status-pill');
const mpStatusText = document.getElementById('mp-status-text');
const mpEntryView = document.getElementById('mp-entry-view');
const mpLobbyView = document.getElementById('mp-lobby-view');
const mpNameInput = document.getElementById('mp-name-input');
const mpCodeInput = document.getElementById('mp-code-input');
const btnMpHost = document.getElementById('btn-mp-host');
const btnMpJoin = document.getElementById('btn-mp-join');
const mpRoomCodeEl = document.getElementById('mp-room-code');
const mpRoomMetaEl = document.getElementById('mp-room-meta');
const btnMpCopy = document.getElementById('btn-mp-copy');
const btnMpLeave = document.getElementById('btn-mp-leave');
const mpGridCountEl = document.getElementById('mp-grid-count');
const mpGridSlotsEl = document.getElementById('mp-grid-slots');
const mpLobbyHintEl = document.getElementById('mp-lobby-hint');
const btnMpTune = document.getElementById('btn-mp-tune');
const btnMpReady = document.getElementById('btn-mp-ready');
const btnMpStart = document.getElementById('btn-mp-start');
const mpMeshCanvas = document.getElementById('mp-mesh-canvas');
const mpRadarStatEl = document.getElementById('mp-radar-stat');
const paddockArLayer = document.getElementById('paddock-ar-layer');
const pdkHeroBar = document.getElementById('pdk-hero-bar');
const pdkHeroCode = document.getElementById('pdk-hero-code');
const pdkHeroDriver = document.getElementById('pdk-hero-driver');
const pdkHeroSpecs = document.getElementById('pdk-hero-specs');
const btnPdkPrevCar = document.getElementById('btn-pdk-prev-car');
const btnPdkNextCar = document.getElementById('btn-pdk-next-car');
const mpSeatPlaque = document.getElementById('mp-seat-plaque');
const mpSeatBar = document.getElementById('mp-seat-bar');
const mpSeatCode = document.getElementById('mp-seat-code');
const mpSeatRole = document.getElementById('mp-seat-role');
const mpSeatDesc = document.getElementById('mp-seat-desc');
const mpTrackLockNote = document.getElementById('mp-track-lock-note');
const mpSetupLockNote = document.getElementById('mp-setup-lock-note');

function isMpTrackLocked() {
  if (!mp || !mp.isOnline) return false;
  if (mp.isClient) return true;
  return state.mode === 'racing' && !raceComplete;
}

function isMpSetupLocked() {
  if (!mp || !mp.isOnline) return false;
  if (state.mode !== 'racing' || raceComplete) return false;
  const isLoop = !!(currentTrack && currentTrack.spline && currentTrack.spline.isLoop);
  return !(isLoop && state.tuneMode === 'pit');
}

function syncMpPermissions() {
  const online = !!(mp && mp.isOnline);
  const isHost = !!(mp && mp.isHost);
  const isClient = !!(mp && mp.isClient);
  const racing = state.mode === 'racing' && !raceComplete;
  const trackLocked = isMpTrackLocked();
  const setupLocked = isMpSetupLocked();

  document.body.classList.toggle('mp-online', online);
  document.body.classList.toggle('mp-host', isHost);
  document.body.classList.toggle('mp-client', isClient);
  document.body.classList.toggle('mp-racing', online && racing);
  document.body.classList.toggle('mp-track-locked', trackLocked);
  document.body.classList.toggle('mp-setup-locked', setupLocked);

  if (slF1Laps) slF1Laps.disabled = trackLocked;
  if (slWidth) slWidth.disabled = trackLocked;
  if (slRailH) slRailH.disabled = trackLocked;
  if (slWeight) slWeight.disabled = setupLocked;

  if (mpTrackLockNote) {
    mpTrackLockNote.classList.toggle('hidden', !trackLocked);
    if (trackLocked) {
      mpTrackLockNote.textContent = isClient
        ? '🔒 赛道与规则由房主统一控制（亮度与音效可自行调节）'
        : '🔒 比赛进行中，赛道与规则参数已锁定';
    }
  }
  if (mpSetupLockNote) {
    mpSetupLockNote.classList.toggle('hidden', !setupLocked);
  }

  if (mpSeatPlaque) {
    mpSeatPlaque.classList.toggle('hidden', !online);
    if (online) {
      state.tuneCar = mp.mySlot;
      const meta = CAR_META[mp.mySlot];
      if (meta && mpSeatBar) mpSeatBar.style.background = meta.colorCss;
      if (meta && mpSeatCode) mpSeatCode.textContent = `0${mp.mySlot + 1} · ${getDriverDisplayName(mp.mySlot, false)}`;
      if (mpSeatRole) mpSeatRole.textContent = isHost ? '房主' : '车手';
      if (mpSeatDesc) {
        mpSeatDesc.textContent = racing
          ? '赛中仅操控本车实时重心与 BOX 进站'
          : '仅调校本席位赛车 · 空位由 AI 补齐';
      }
    }
  }

  if (btnLaunch) {
    btnLaunch.classList.remove('mp-ready-on');
    if (isClient) {
      if (racing) {
        btnLaunch.textContent = '联机比赛中';
      } else if (raceComplete || state.mode === 'finished') {
        btnLaunch.textContent = '等待房主重开';
      } else {
        const isMeReady = !!mp.slots?.[mp.mySlot]?.ready;
        btnLaunch.textContent = isMeReady ? '已就绪 ✓（取消准备）' : '准备就绪 (Space)';
        btnLaunch.classList.toggle('mp-ready-on', isMeReady);
      }
    } else if (isHost) {
      if (racing) btnLaunch.textContent = '中止并重置赛局';
      else if (raceComplete || state.mode === 'finished') btnLaunch.textContent = '再跑一局 (Space)';
      else btnLaunch.textContent = '同步发车 (Space)';
    } else {
      if (racing) btnLaunch.textContent = '中止并重置 (Space)';
      else if (raceComplete || state.mode === 'finished') btnLaunch.textContent = '再跑一次 (Space)';
      else btnLaunch.textContent = '释放赛车 (Space)';
    }
  }

  updateBoxBtnUI();
}

// --- Spatial 3D Showroom State, Camera Choreography & FX Engines ---
let paddockPreviewSlot = 0;
let pdkOrbitYaw = 0.62;
let pdkOrbitPitch = 0.24;
let pdkOrbitYawVel = 0;
let pdkDragging = false;
let pdkDragX = 0;
let pdkDragY = 0;
let pdkLastRoomCode = '';
const pdkCamPos = new THREE.Vector3();
const pdkCamLook = new THREE.Vector3();
const pdkDesiredPos = new THREE.Vector3();
const pdkDesiredLook = new THREE.Vector3();
const pdkCarFwd = new THREE.Vector3();
const pdkCarRight = new THREE.Vector3();
const pdkCarUp = new THREE.Vector3();
const pdkCamRightScratch = new THREE.Vector3();

attachSpatialInteractions(mpModal);
const paddockRadar = createMeshTopologyRadar(mpMeshCanvas, ['#e10600', '#7c9473', '#f0f2f5', '#64748b', '#00d2be']);
const paddockArPins = createArCarPins(paddockArLayer, CAR_META, (slotIdx) => {
  setPaddockPreviewSlot(slotIdx);
  if (mp && mp.isOnline && state.mode !== 'racing' && !mp.isHumanSlot(slotIdx)) {
    mp.claimSlot(slotIdx);
  }
});

function updatePaddockHeroPlaque(animateText = false) {
  const active = getActiveCarIndices();
  const idx = active.includes(paddockPreviewSlot) ? paddockPreviewSlot : (active[0] ?? 0);
  const meta = CAR_META[idx];
  const cfg = state.carConfigs[idx];
  if (!meta) return;
  if (pdkHeroBar) pdkHeroBar.style.background = meta.colorCss;
  const drvName = getDriverDisplayName(idx, false);
  const codeTitle = `0${idx + 1} · ${drvName}`;
  if (pdkHeroCode) {
    if (animateText) scrambleDecode(pdkHeroCode, codeTitle, 220);
    else pdkHeroCode.textContent = codeTitle;
  }
  if (pdkHeroDriver) {
    const pName = mp && mp.isOnline ? mp.getSlotPlayerName(idx) : null;
    pdkHeroDriver.textContent = pName
      ? (idx === mp.mySlot ? '你的席位' : '在线车手')
      : (mp && mp.isOnline ? 'AI 补位 · 点击入座' : '拖曳画面环绕赏车');
  }
  if (pdkHeroSpecs && cfg) {
    const tCode = cfg.wheel === 'ceramic' ? 'S' : cfg.wheel === 'monster' ? 'H' : 'M';
    pdkHeroSpecs.textContent = `${cfg.weightMass.toFixed(1)} KG · ${tCode}`;
  }
}

function setPaddockPreviewSlot(idx, withSfx = false) {
  const active = getActiveCarIndices();
  if (!active.includes(idx)) return;
  const changed = idx !== paddockPreviewSlot;
  paddockPreviewSlot = idx;
  if (changed && withSfx) playTactileClick('tick');
  updatePaddockHeroPlaque(changed);
  if (mpGridSlotsEl) {
    mpGridSlotsEl.querySelectorAll('.pdk-slot-row').forEach((row) => {
      row.classList.toggle('is-preview', Number(row.dataset.mpSlot) === paddockPreviewSlot);
    });
  }
  requestFrame();
}

function setPaddockOpen(open) {
  const next = !!open;
  if (next === state.paddockOpen) return;
  state.paddockOpen = next;
  if (mpModal) mpModal.classList.toggle('hidden', !state.paddockOpen);
  document.body.classList.toggle('paddock-open', state.paddockOpen);
  if (state.paddockOpen) {
    pitDirector.stop();
    const active = getActiveCarIndices();
    paddockPreviewSlot = mp && mp.isOnline ? mp.mySlot : (active.includes(state.focusCar) ? state.focusCar : 0);
    pdkCamPos.copy(camera.position);
    const focusEnt = carEntities[paddockPreviewSlot] || carEntities[0];
    if (focusEnt) pdkCamLook.copy(focusEnt.rootGroup.position);
    pdkOrbitYaw = 0.68;
    pdkOrbitPitch = 0.22;
    pdkOrbitYawVel = 0;
    if (lastMpState) renderMpUi(lastMpState);
    updatePaddockHeroPlaque(true);
    playTactileClick('tick');
    syncMobileLayoutMode();
    requestFrame();
  } else {
    pdkDragging = false;
    paddockArPins.hideAll();
    syncMobileLayoutMode();
    requestFrame();
  }
}

function updatePaddockShowroomCamera(dt) {
  const active = getActiveCarIndices();
  const idx = active.includes(paddockPreviewSlot) ? paddockPreviewSlot : (active[0] ?? 0);
  const ent = carEntities[idx];
  if (!ent) return false;

  // Smooth orbital showroom drift + drag inertia
  if (!pdkDragging) {
    pdkOrbitYaw += (0.16 + pdkOrbitYawVel) * dt;
    pdkOrbitYawVel *= Math.exp(-5.5 * dt);
  }

  const pos = ent.rootGroup.position;
  const quat = ent.rootGroup.quaternion;
  pdkCarFwd.set(1, 0, 0).applyQuaternion(quat).normalize();
  pdkCarUp.set(0, 1, 0).applyQuaternion(quat).normalize();
  pdkCarRight.set(0, 0, 1).applyQuaternion(quat).normalize();

  const isDesktop = window.innerWidth > 820;
  const radius = isDesktop ? 5.65 : 6.4;
  const cy = Math.cos(pdkOrbitYaw);
  const sy = Math.sin(pdkOrbitYaw);
  const cp = Math.cos(pdkOrbitPitch);
  const sp = Math.sin(pdkOrbitPitch);

  // Orbit around the car in its local track-aligned basis so angled tracks & slopes look grand!
  pdkDesiredPos.copy(pos)
    .addScaledVector(pdkCarFwd, cy * cp * radius)
    .addScaledVector(pdkCarRight, sy * cp * radius)
    .addScaledVector(pdkCarUp, Math.max(0.65, sp * radius + 0.55));

  // Shift look target slightly right on desktop so the hero 3D car sits optically centered in the open glass window
  pdkDesiredLook.copy(pos).addScaledVector(pdkCarUp, isDesktop ? 0.28 : -0.18);
  if (isDesktop) {
    pdkCamRightScratch.subVectors(pdkDesiredLook, pdkDesiredPos).cross(pdkCarUp).normalize();
    pdkDesiredLook.addScaledVector(pdkCamRightScratch, 0.72);
  }

  const sm = 1 - Math.exp(-6.2 * dt);
  pdkCamPos.lerp(pdkDesiredPos, sm);
  pdkCamLook.lerp(pdkDesiredLook, sm);

  const targetFov = isDesktop ? 40 : 52;
  camSmoothFov += (targetFov - camSmoothFov) * (1 - Math.exp(-6.0 * dt));
  camera.fov = camSmoothFov;
  camera.position.copy(pdkCamPos);
  camera.up.lerp(pdkCarUp, sm).normalize();
  camera.updateProjectionMatrix();
  camera.lookAt(pdkCamLook);
  return true;
}

// Drag anywhere on the open 3D canvas while Paddock Showroom is open to physically orbit the hero supercar!
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (!state.paddockOpen || state.mode === 'racing') return;
  pdkDragging = true;
  pdkDragX = e.clientX;
  pdkDragY = e.clientY;
  pdkOrbitYawVel = 0;
});
window.addEventListener('pointermove', (e) => {
  if (!state.paddockOpen || !pdkDragging) return;
  const dx = e.clientX - pdkDragX;
  const dy = e.clientY - pdkDragY;
  pdkDragX = e.clientX;
  pdkDragY = e.clientY;
  pdkOrbitYaw -= dx * 0.0068;
  pdkOrbitPitch = THREE.MathUtils.clamp(pdkOrbitPitch + dy * 0.0048, 0.06, 0.82);
  pdkOrbitYawVel = THREE.MathUtils.clamp(-dx * 0.09, -2.4, 2.4);
  requestFrame();
});
window.addEventListener('pointerup', () => { pdkDragging = false; });
window.addEventListener('pointercancel', () => { pdkDragging = false; });

if (btnPdkPrevCar) {
  btnPdkPrevCar.addEventListener('click', () => {
    const active = getActiveCarIndices();
    const pos = Math.max(0, active.indexOf(paddockPreviewSlot));
    setPaddockPreviewSlot(active[(pos - 1 + active.length) % active.length], true);
  });
}
if (btnPdkNextCar) {
  btnPdkNextCar.addEventListener('click', () => {
    const active = getActiveCarIndices();
    const pos = Math.max(0, active.indexOf(paddockPreviewSlot));
    setPaddockPreviewSlot(active[(pos + 1) % active.length], true);
  });
}

const MP_NAME_STORAGE = 'gl3d_paddock_callsign_v1';
if (mpNameInput) {
  try {
    const savedName = localStorage.getItem(MP_NAME_STORAGE);
    if (savedName) mpNameInput.value = savedName;
  } catch {}
  mpNameInput.addEventListener('change', () => {
    try { localStorage.setItem(MP_NAME_STORAGE, mpNameInput.value.trim().slice(0, 12)); } catch {}
  });
}

function getCallsign(fallback = 'DRIVER') {
  const v = (mpNameInput?.value || '').trim().slice(0, 12);
  if (v) {
    try { localStorage.setItem(MP_NAME_STORAGE, v); } catch {}
    return v;
  }
  return fallback;
}

function ensureFullFiveCarGridForMp() {
  let changed = false;
  if (!state.car2Enabled) { state.car2Enabled = true; changed = true; }
  if (!state.car3Enabled) { state.car3Enabled = true; changed = true; }
  if (!state.car4Enabled) { state.car4Enabled = true; changed = true; }
  if (!state.car5Enabled) { state.car5Enabled = true; changed = true; }
  if (btnCar2) { btnCar2.textContent = '2绿:开'; btnCar2.classList.add('active'); }
  if (btnCar3) { btnCar3.textContent = '3白:开'; btnCar3.classList.add('active'); }
  if (btnCar4) { btnCar4.textContent = '4黑:开'; btnCar4.classList.add('active'); }
  if (btnCar5) { btnCar5.textContent = '5W17:开'; btnCar5.classList.add('active'); }
  syncMobileGridCarChips();
  if (state.config.trackWidthMult < 2.55) {
    state.config.trackWidthMult = 2.64;
    if (slWidth) slWidth.value = '2.64';
    updateWidthLabel(2.64);
    changed = true;
  }
  return changed;
}

function syncMpAiSlots() {
  if (!mp || !mp.isOnline) return;
  for (let i = 0; i < 5; i++) {
    if (state.carConfigs[i]) {
      state.carConfigs[i].aiEnabled = !mp.isHumanSlot(i);
    }
  }
  updateAiStrategyUI();
}

function buildMpSnapshot() {
  const active = getActiveCarIndices();
  const cars = active.map((idx) => {
    const ent = carEntities[idx];
    const rs = carRaceStates[idx];
    if (!ent || !rs) return { i: idx, st: 'dnf' };
    const t = ent.body.translation();
    const q = ent.body.rotation();
    const v = ent.body.linvel();
    const lc = ent.getLiveCom ? ent.getLiveCom() : { x: 0, y: 0.05, z: 0 };
    const tel = rs.telemetry;
    return {
      i: idx,
      p: [+t.x.toFixed(3), +t.y.toFixed(3), +t.z.toFixed(3)],
      q: [+q.x.toFixed(4), +q.y.toFixed(4), +q.z.toFixed(4), +q.w.toFixed(4)],
      v: [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)],
      s: +(carS[idx] || 0).toFixed(2),
      spd: +(carSpeeds[idx] || 0).toFixed(1),
      w: +(ent.getTireWear ? ent.getTireWear() : 1.0).toFixed(3),
      wh: ent.getWheelType ? ent.getWheelType() : 'standard',
      ps: ent.getPitState ? ent.getPitState() : 'none',
      pr: !!(ent.isPitRequested && ent.isPitRequested()),
      pd: +(ent.pitDuration || 0).toFixed(2),
      pt: +(ent.pitRemaining || 0).toFixed(2),
      lap: rs.lap || 1,
      st: rs.status,
      ft: rs.finishTime !== null ? +rs.finishTime.toFixed(3) : null,
      df: +(tel?.draftFactor || 0).toFixed(2),
      ca: +(tel?.cleanAirTime || 0).toFixed(2),
      gc: tel?.groundedCount ?? 4,
      cx: +lc.x.toFixed(2),
      cy: +lc.y.toFixed(2),
      cz: +lc.z.toFixed(2),
    };
  });
  return {
    t: +state.raceTime.toFixed(3),
    rc: raceComplete,
    fl: fastestLap.carIdx >= 0 ? { carIdx: fastestLap.carIdx, time: +fastestLap.time.toFixed(3) } : null,
    cars,
  };
}

let lastMpState = null;
function renderMpUi(st) {
  lastMpState = st;
  const online = st.role !== 'solo';

  if (btnMp) {
    btnMp.classList.toggle('live', online && st.statusKind === 'live');
    btnMp.classList.toggle('connecting', st.statusKind === 'connecting');
  }
  if (mpPillLabel) {
    mpPillLabel.textContent = online && st.roomCode
      ? `${st.roomCode} · ${st.humanCount}/5`
      : (st.statusKind === 'connecting' ? '接入中…' : '联机');
  }
  if (mpStatusPill) {
    mpStatusPill.className = `pdk-status-pill ${st.statusKind || 'idle'}`;
  }
  if (mpStatusText) {
    mpStatusText.textContent = st.statusText || '离线 · 单人模式';
  }
  if (mpRadarStatEl) {
    mpRadarStatEl.textContent = online
      ? `LINKED · ${st.humanCount}/5 ACTIVE`
      : (st.statusKind === 'connecting' ? 'SYNCING…' : 'STANDBY · SOLO');
  }
  if (mpEntryView) mpEntryView.classList.toggle('hidden', online);
  if (mpLobbyView) mpLobbyView.classList.toggle('hidden', !online);

  updatePaddockHeroPlaque(false);
  if (!online) {
    pdkLastRoomCode = '';
    return;
  }

  if (mpRoomCodeEl) {
    const chars = (st.roomCode || '----').padEnd(4, '-').slice(0, 4).split('');
    const flaps = mpRoomCodeEl.querySelectorAll('.pdk-flap');
    const isNewCode = st.roomCode && st.roomCode !== pdkLastRoomCode;
    if (isNewCode) pdkLastRoomCode = st.roomCode;
    flaps.forEach((flap, i) => {
      const ch = chars[i] || '-';
      if (isNewCode) {
        flap.classList.remove('flipping');
        void flap.offsetWidth;
        flap.classList.add('flipping');
        scrambleDecode(flap, ch, 260 + i * 95);
      } else if (flap.textContent !== ch) {
        flap.textContent = ch;
      }
    });
  }
  if (mpRoomMetaEl) {
    const trkName = TRACK_META[state.trackId]?.name || state.trackId;
    const isLoop = !!currentTrack?.spline?.isLoop;
    mpRoomMetaEl.textContent = isLoop ? `${trkName} · ${state.config.f1Laps} 圈` : `${trkName} · 5 车格位`;
  }
  if (mpGridCountEl) {
    const aiCnt = Math.max(0, 5 - st.humanCount);
    mpGridCountEl.textContent = `${st.humanCount}/5 真人 · ${aiCnt} AI`;
  }
  const isRacingNow = state.mode === 'racing' && !raceComplete;
  const readyHumans = st.slots.filter((s) => s.peerId && (s.isHost || s.ready)).length;

  if (btnMpStart) {
    btnMpStart.classList.toggle('hidden', st.role !== 'host');
    const lbl = btnMpStart.querySelector('span');
    if (lbl) lbl.textContent = isRacingNow ? '中止比赛' : '开始比赛';
  }
  if (btnMpReady) {
    btnMpReady.classList.toggle('hidden', st.role !== 'client' || isRacingNow);
    const isMeReady = !!st.slots[st.mySlot]?.ready;
    btnMpReady.textContent = isMeReady ? '已准备' : '准备';
    btnMpReady.classList.toggle('ready-on', isMeReady);
  }
  if (mpLobbyHintEl) {
    if (isRacingNow) {
      mpLobbyHintEl.textContent = '比赛进行中 · 席位已锁定，关闭此窗即可继续观赛或实时调重心';
    } else if (st.role === 'host') {
      mpLobbyHintEl.textContent = st.humanCount > 1
        ? `已就绪 ${readyHumans}/${st.humanCount} 名真人 · 拖曳空白画面赏车，房主可随时发车`
        : '拖曳空白画面可环绕赏车 · 随时同步发车（空位 AI 补齐）';
    } else {
      mpLobbyHintEl.textContent = '悬停车位环绕赏车 · 点击任意 AI 空位换座 · 点「调校本车」改装';
    }
  }

  if (mpGridSlotsEl) {
    const wLabel = { standard: 'M', ceramic: 'S', monster: 'H' };
    mpGridSlotsEl.innerHTML = st.slots.map((s) => {
      const meta = CAR_META[s.idx];
      const cfg = state.carConfigs[s.idx];
      const isHuman = !!s.peerId;
      const isMe = isHuman && s.idx === st.mySlot;
      const isPrev = s.idx === paddockPreviewSlot;
      const badges = [];
      if (isHuman && s.isHost) badges.push('<span class="pdk-tag host">房主</span>');
      if (isMe) badges.push('<span class="pdk-tag you">你</span>');
      if (isHuman && !s.isHost && s.ready) badges.push('<span class="pdk-tag ready">已准备</span>');
      if (!isHuman) badges.push(isRacingNow ? '<span class="pdk-tag claim">AI</span>' : '<span class="pdk-tag claim">入座</span>');

      return `
        <div class="pdk-slot-row ${isMe ? 'is-me' : ''} ${!isHuman ? 'is-ai' : ''} ${isPrev ? 'is-preview' : ''}" data-mp-slot="${s.idx}">
          <span class="pdk-slot-num">0${s.idx + 1}</span>
          <span class="pdk-slot-bar" style="background:${meta.colorCss}"></span>
          <span class="pdk-slot-driver ${isHuman ? '' : 'ai'}">${isHuman ? escapeMpHtml(s.name) : meta.driverName}</span>
          <span class="pdk-slot-tire">${wLabel[cfg?.wheel] || 'M'}</span>
          <div class="pdk-slot-badges">${badges.join('')}</div>
        </div>
      `;
    }).join('');
  }
}

function escapeMpHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

const mp = createMultiplayerManager({
  canChangeSeat: () => state.mode !== 'racing' || raceComplete,
  onStateChange: (st) => {
    renderMpUi(st);
    updateF1Leaderboard();
    syncMpPermissions();
  },
  onHostReady: () => {
    ensureFullFiveCarGridForMp();
    syncMpAiSlots();
    state.focusCar = state.tuneCar = mp.mySlot;
    paddockPreviewSlot = mp.mySlot;
    loadTrack(state.trackId);
    updateFocusCarBtn();
    updatePaddockHeroPlaque(true);
    syncMpPermissions();
    mp.broadcastLobby();
  },
  onClientWelcome: (slot) => {
    ensureFullFiveCarGridForMp();
    state.focusCar = state.tuneCar = slot;
    paddockPreviewSlot = slot;
    syncMpAiSlots();
    updateFocusCarBtn();
    updatePaddockHeroPlaque(true);
    syncMpPermissions();
    if (state.carConfigs[slot]) mp.syncMySetup(state.carConfigs[slot]);
  },
  onLeave: (reason) => {
    if (state.mode === 'racing') resetToGarage(true);
    updateFocusCarBtn();
    updateF1Leaderboard();
    syncMpPermissions();
    if (reason) showPitBanner(reason);
  },
  getHostLobbyPayload: () => ({
    trackId: state.trackId,
    f1Laps: state.config.f1Laps,
    trackWidthMult: state.config.trackWidthMult,
    railHeight: state.config.railHeight,
    nightMode: state.nightMode,
    startingLane,
    mode: state.mode,
    carConfigs: state.carConfigs.map((c) => ({
      weightMass: c.weightMass,
      comX: c.comX,
      comY: c.comY,
      comZ: c.comZ,
      wheel: c.wheel,
      mods: Array.isArray(c.mods) ? [...c.mods] : [],
    })),
  }),
  onPeerJoinedSlot: (slot, name) => {
    syncMpAiSlots();
    updateF1Leaderboard();
    showPitBanner(`🏁 ${name} 接入 0${slot + 1} 号席位 (${CAR_META[slot].code})`, true);
  },
  onPeerMovedSlot: () => {
    syncMpAiSlots();
    updateF1Leaderboard();
  },
  onPeerLeftSlot: (slot, name) => {
    syncMpAiSlots();
    updateF1Leaderboard();
    showPitBanner(`🤖 ${name} 已离线 · ${CAR_META[slot].code} 由 AI 无缝接管`, true);
  },
  onHostMovedSlot: (_oldS, newS) => {
    syncMpAiSlots();
    state.focusCar = state.tuneCar = newS;
    paddockPreviewSlot = newS;
    updateFocusCarBtn();
    updateF1Leaderboard();
    syncMpPermissions();
  },
  onRemoteCarSetup: (slot, cfg) => {
    // Authoritative guard: never allow garage setup mutations during a live race!
    if (state.mode === 'racing' && !raceComplete) return;
    const dst = state.carConfigs[slot];
    if (!dst || !cfg) return;
    if (typeof cfg.weightMass === 'number') dst.weightMass = THREE.MathUtils.clamp(cfg.weightMass, 0, 24);
    if (typeof cfg.comX === 'number') dst.comX = THREE.MathUtils.clamp(cfg.comX, COM_X_MIN, COM_X_MAX);
    if (typeof cfg.comY === 'number') dst.comY = THREE.MathUtils.clamp(cfg.comY, COM_Y_MIN, COM_Y_MAX);
    if (typeof cfg.comZ === 'number') dst.comZ = THREE.MathUtils.clamp(cfg.comZ, COM_Z_MIN, COM_Z_MAX);
    if (cfg.wheel) dst.wheel = cfg.wheel;
    if (Array.isArray(cfg.mods)) dst.mods = cfg.mods.slice(0, 3);
    if (cfg.workbenchBuild !== undefined) {
      dst.workbenchBuild = cfg.workbenchBuild ? cloneWorkbenchBuild(cfg.workbenchBuild) : null;
    }
    if (state.mode === 'garage') {
      rebuildCar();
      invalidateShadows();
    }
    if (lastMpState) renderMpUi(lastMpState);
  },
  onRemoteLiveCom: (slot, x, y, z) => {
    const ent = carEntities[slot];
    if (ent && ent.setLiveCom) ent.setLiveCom(x, y, z);
    if (state.mode !== 'racing' && state.carConfigs[slot]) {
      state.carConfigs[slot].comX = Number(THREE.MathUtils.clamp(x, COM_X_MIN, COM_X_MAX).toFixed(2));
      state.carConfigs[slot].comY = Number(THREE.MathUtils.clamp(y, COM_Y_MIN, COM_Y_MAX).toFixed(2));
      state.carConfigs[slot].comZ = Number(THREE.MathUtils.clamp(z, COM_Z_MIN, COM_Z_MAX).toFixed(2));
    }
    requestFrame();
  },
  onRemotePitReq: (slot, flag) => {
    const ent = carEntities[slot];
    if (!ent || !ent.requestPit || ent.getPitState() !== 'none') return;
    ent.requestPit(flag);
    updateBoxBtnUI();
    updateF1Leaderboard();
    if (state.mode === 'racing' && !raceComplete) {
      const pName = mp.getSlotPlayerName(slot) || CAR_META[slot].code;
      showPitBanner(flag ? `🔧 BOX! ${pName} (${CAR_META[slot].code}) 预约本圈进站` : `⚡ ${pName} 取消进站预约`, true);
    }
  },
  onRemotePitSetup: (slot, ps) => {
    const dst = state.carConfigs[slot]?.pitSetup;
    if (!dst || !ps) return;
    dst.enabled = !!ps.enabled;
    if (typeof ps.weightMass === 'number') dst.weightMass = ps.weightMass;
    if (typeof ps.comX === 'number') dst.comX = ps.comX;
    if (typeof ps.comY === 'number') dst.comY = ps.comY;
    if (typeof ps.comZ === 'number') dst.comZ = ps.comZ;
    if (ps.wheel) dst.wheel = ps.wheel;
    if (Array.isArray(ps.mods)) dst.mods = ps.mods.slice(0, 3);
    pushPitSetupToLiveCar(slot);
  },
  onClientLobbySync: (msg) => {
    const gridChanged = ensureFullFiveCarGridForMp();
    let needReloadTrack = gridChanged;
    if (typeof msg.trackWidthMult === 'number' && Math.abs(msg.trackWidthMult - state.config.trackWidthMult) > 1e-3) {
      state.config.trackWidthMult = msg.trackWidthMult;
      if (slWidth) slWidth.value = String(msg.trackWidthMult);
      updateWidthLabel(msg.trackWidthMult);
      needReloadTrack = true;
    }
    if (typeof msg.railHeight === 'number' && Math.abs(msg.railHeight - state.config.railHeight) > 1e-3) {
      state.config.railHeight = msg.railHeight;
      if (slRailH) slRailH.value = String(msg.railHeight);
      if (valRailH) valRailH.textContent = `${msg.railHeight.toFixed(2)} m`;
      needReloadTrack = true;
    }
    if (typeof msg.f1Laps === 'number' && msg.f1Laps !== state.config.f1Laps) {
      state.config.f1Laps = msg.f1Laps;
      if (slF1Laps) slF1Laps.value = String(msg.f1Laps);
      if (valF1Laps) valF1Laps.textContent = `${msg.f1Laps} 圈`;
      if (currentTrack?.spline?.isLoop) currentTrack.spline.totalLaps = msg.f1Laps;
    }
    if (typeof msg.nightMode === 'boolean' && msg.nightMode !== state.nightMode) {
      state.nightMode = msg.nightMode;
      if (btnNight) {
        btnNight.textContent = state.nightMode ? '夜间' : '日间';
        btnNight.classList.toggle('active', state.nightMode);
      }
      applyDayNightMode();
    }
    if ((msg.startingLane === 'low' || msg.startingLane === 'high') && msg.startingLane !== startingLane) {
      startingLane = msg.startingLane;
    }
    if (Array.isArray(msg.carConfigs)) {
      for (let i = 0; i < 5; i++) {
        const src = msg.carConfigs[i];
        const dst = state.carConfigs[i];
        if (!src || !dst) continue;
        dst.weightMass = src.weightMass ?? dst.weightMass;
        dst.comX = src.comX ?? dst.comX;
        dst.comY = src.comY ?? dst.comY;
        dst.comZ = src.comZ ?? dst.comZ;
        dst.wheel = src.wheel ?? dst.wheel;
        if (Array.isArray(src.mods)) dst.mods = [...src.mods];
      }
    }
    syncMpAiSlots();
    state.tuneCar = mp.mySlot;
    if (msg.trackId && msg.trackId !== state.trackId) {
      needReloadTrack = true;
      document.querySelectorAll('#track-selector button').forEach((b) => {
        b.classList.toggle('active', b.dataset.track === msg.trackId);
      });
    }
    if (needReloadTrack && state.mode !== 'racing') {
      loadTrack(msg.trackId || state.trackId);
    } else if (state.mode === 'garage') {
      rebuildCar();
      invalidateShadows();
    }
    updateFocusCarBtn();
    syncTuningUIFromCar();
    updateF1Leaderboard();
    if (msg.mode === 'racing' && state.mode !== 'racing') {
      startClientRace();
    }
    requestFrame();
  },
  onClientSnapshot: (msg) => {
    if (!msg || !Array.isArray(msg.cars)) return;
    if (typeof msg.t === 'number') state.raceTime = msg.t;
    const prevRc = raceComplete;
    raceComplete = !!msg.rc;
    if (raceComplete !== prevRc) syncMpPermissions();
    if (msg.fl && typeof msg.fl.carIdx === 'number') {
      fastestLap = { carIdx: msg.fl.carIdx, time: msg.fl.time };
    }
    if (state.mode !== 'racing' && !raceComplete) {
      startClientRace();
    }
    for (const c of msg.cars) {
      const idx = c.i;
      const rs = carRaceStates[idx];
      const ent = carEntities[idx];
      if (!rs) continue;
      if (typeof c.s === 'number') carS[idx] = c.s;
      if (typeof c.spd === 'number') carSpeeds[idx] = c.spd;
      if (typeof c.lap === 'number') rs.lap = c.lap;
      if (c.ft !== undefined) rs.finishTime = c.ft;
      const prevSt = rs.status;
      if (c.st) rs.status = c.st;
      if (c.st === 'dnf' && prevSt !== 'dnf' && ent?.retireVisualAndSleep) {
        ent.retireVisualAndSleep();
      } else if (ent && ent.applyRemoteSnapshot && c.st !== 'dnf') {
        ent.applyRemoteSnapshot(c);
      }
    }
    state.currentS = carS[0];
    state.lastSpeedKmh = carSpeeds[0];
    requestFrame();
  },
  onClientEvent: (msg) => {
    if (!msg) return;
    if (msg.kind === 'launch') {
      startClientRace();
    } else if (msg.kind === 'reset') {
      resetToGarage(true);
    } else if (msg.kind === 'pitSwapDone' && typeof msg.slot === 'number') {
      if (state.carConfigs[msg.slot]?.pitSetup) {
        state.carConfigs[msg.slot].pitSetup.enabled = false;
        updatePitSetupUI();
      }
    } else if (msg.kind === 'banner' && msg.text) {
      showPitBanner(msg.text);
    }
  },
});

if (btnMp && mpModal) {
  btnMp.addEventListener('click', () => {
    setPaddockOpen(!state.paddockOpen);
  });
}
if (btnMpClose && mpModal) {
  btnMpClose.addEventListener('click', () => {
    playTactileClick('tick');
    setPaddockOpen(false);
  });
}
if (btnMpTune && mpModal) {
  btnMpTune.addEventListener('click', () => {
    playTactileClick('tick');
    setPaddockOpen(false);
    if (mp.isOnline) {
      state.focusCar = state.tuneCar = mp.mySlot;
      updateFocusCarBtn();
    }
    setPanelCollapsed(false);
  });
}
if (btnMpHost) {
  btnMpHost.addEventListener('click', () => {
    playTactileClick('lock');
    mp.hostRoom(getCallsign('HOST-01'));
  });
}
if (btnMpJoin) {
  btnMpJoin.addEventListener('click', () => {
    playTactileClick('lock');
    mp.joinRoom(mpCodeInput?.value || '', getCallsign('DRIVER'));
  });
}
if (mpCodeInput) {
  mpCodeInput.addEventListener('input', () => {
    mpCodeInput.value = mpCodeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    playTactileClick('tick');
  });
  mpCodeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      playTactileClick('lock');
      mp.joinRoom(mpCodeInput.value, getCallsign('DRIVER'));
    }
  });
}
if (btnMpCopy) {
  btnMpCopy.addEventListener('click', async () => {
    playTactileClick('lock');
    const url = mp.getInviteUrl();
    try {
      await navigator.clipboard.writeText(url);
      btnMpCopy.textContent = '已复制 ✓';
    } catch {
      prompt('复制此邀请链接发给好友：', url);
      btnMpCopy.textContent = '已生成 ✓';
    }
    setTimeout(() => { btnMpCopy.textContent = '复制链接'; }, 1800);
  });
}
if (btnMpLeave) {
  btnMpLeave.addEventListener('click', () => {
    playTactileClick('tick');
    mp.leaveRoom('已主动离开联机室');
  });
}
if (btnMpReady) {
  btnMpReady.addEventListener('click', () => {
    playTactileClick('lock');
    mp.toggleReady();
  });
}
if (btnMpStart) {
  btnMpStart.addEventListener('click', () => {
    if (mp.isHost) launchRace();
  });
}
if (mpGridSlotsEl) {
  mpGridSlotsEl.addEventListener('mouseover', (e) => {
    const row = e.target.closest('.pdk-slot-row');
    if (!row) return;
    const idx = Number(row.dataset.mpSlot);
    if (Number.isInteger(idx) && idx !== paddockPreviewSlot) {
      setPaddockPreviewSlot(idx, true);
    }
  });
  mpGridSlotsEl.addEventListener('click', (e) => {
    const row = e.target.closest('.pdk-slot-row');
    if (!row) return;
    const targetIdx = Number(row.dataset.mpSlot);
    if (!Number.isInteger(targetIdx)) return;
    setPaddockPreviewSlot(targetIdx, false);
    if (row.classList.contains('is-ai') && (state.mode !== 'racing' || raceComplete)) {
      playTactileClick('lock');
      mp.claimSlot(targetIdx);
    } else {
      playTactileClick('tick');
    }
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
  garage = await loadGarage(CAR_META, carLabels);
  loadingOverlay.classList.add('hidden');
  const params = new URLSearchParams(location.search);
  if (params.get('track') === 'energy') {
    document.querySelector('[data-track="energy"]').click();
  } else loadTrack('hotwheels');

  const inviteCode = (params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  if (inviteCode.length === 4 && mpModal && mpCodeInput) {
    mpCodeInput.value = inviteCode;
    if (noticeModal) noticeModal.classList.add('hidden');
    setPaddockOpen(true);
    if (mpStatusText) mpStatusText.textContent = `已识别邀请码 ${inviteCode} · 点击接入`;
  }
}

boot().catch((err) => {
  console.error(err);
  loadingOverlay.textContent = `物理引擎加载失败: ${err.message}`;
});
