import {warmTrack} from './trackWarmup.js?v=259';
import { createTrackIntro } from './trackIntro.js?v=260';
import { installSunCache } from './shadowCache.js?v=257';
import * as scale from './scale.js?v=237';
import {hasActionDoor} from './actionData.js?v=225';
import { compounds } from './compounds.js?v=182';
import { WHEELS } from './parts.js?v=232';
import { ENERGY_SPLIT, ENERGY_MERGE } from './energyTrack.js?v=189';
import { createPitDirector } from './pitDirector.js?v=186';
import { createRollingSound, distanceGain, sleepAudio } from './gameAudio.js?v=186';
import { loadGarage } from './garage.js?v=265';
import { createTunnel } from './tunnel.js?v=265';
import * as THREE from 'three';
import RAPIER from 'rapier3d';
import { buildTrackEntities, TRACK_META } from './tracks.js?v=258';
import { buildRapierCar, resolveCarPairSeparation } from './car.js?v=265';
import { GhostSystem } from './ghost.js?v=265';
import { drawAttitudeHUD } from './hud.js?v=257';
import { LATEST_BUILD } from './changelog.js?v=265';
import { createF1Strategist } from './ai_strategist.js?v=232';
import { createCrystalShardFX } from './fx.js?v=180';
import { createSunlitGalleryEnvironment } from './environment.js?v=258';
import { createMultiplayerManager } from './multiplayer.js?v=229';
import { createWorkbench } from './workbench.js?v=265';
import { cloneWorkbenchBuild } from './workbenchData.js?v=265';
import {
  attachSpatialInteractions,
  createMeshTopologyRadar,
  createArCarPins,
  scrambleDecode,
  playTactileClick,
} from './paddockUi.js?v=197';

const f1Strategist = createF1Strategist();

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
      enabled: false, edited: [],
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
  paddockOpen: false, // 3D 空间联机展厅是否打开
  prevTrackWidthMult: 1.32,
  config: {
    realPhysics:false,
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
container.appendChild(renderer.domElement);

let recovering = false;
const recoveryMessage = '正在恢复画面与车身反射…';
renderer.domElement.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  recovering = true;
  suspendFrames();
  sunlitGallery.city.reset();
  if (raceBanner) {
    raceBanner.textContent = recoveryMessage;
    raceBanner.classList.remove('hidden');
  }
});

// The attitude overlay & Three.js WebGL renderer dynamically track #canvas-container's real rect
// (fullscreen normally, OR crisp top 16:9 widescreen landscape stage when mobile portrait tuning/paddock is open!)
const hudOrientation = new THREE.Quaternion();
let hudVisible = false, hudRadius = 0;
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
  // Crop the backing store to the instrument, keeping the original pixel
  // centre, ring radius and space for the heading in portrait/split view.
  const w = Math.floor(width * dpr), h = Math.floor(height * dpr);
  hudRadius = Math.min(w,h) * .16 / dpr;
  const x = Math.max(0, Math.floor(w/2 - Math.max(190, hudRadius+16)*dpr));
  const y = Math.max(0, Math.floor(h/2 - (hudRadius+28)*dpr));
  hudCanvas.width = w-2*x;
  hudCanvas.height = h-2*y;
  Object.assign(hudCanvas.style, {
    inset: (y*height/h)+'px auto auto '+(x*width/w)+'px',
    width: (hudCanvas.width*width/w)+'px', height: (hudCanvas.height*height/h)+'px',
  });
}
function syncViewportSize(force = false) {
  const { width, height } = getViewportRect();
  if (!force && width === _lastVpW && height === _lastVpH) return;
  _lastVpW = width;
  _lastVpH = height;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  if (renderer.domElement.parentNode === container) renderer.setSize(width, height, false);
  resizeHud();
  if (!force) requestFrame();
}
syncViewportSize(true);
if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(() => syncViewportSize(false)).observe(container);
}

// --- Photorealistic Sunlit Modern Architectural Collector's Hall (CC0 Poly Haven HDRI + PBR Oak/Plaster!) ---
const sunlitGallery = createSunlitGalleryEnvironment(scene, renderer, isMobileDevice,requestFrame);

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
      sunlitGallery.city.unbind(carEntities[i]);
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
  world = new RAPIER.World({ x: 0, y: -scale.gravity, z: 0 });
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
import {capacity} from './harvest.js?v=248';
const hudSpeedLabel=document.getElementById('hud-speed-label');
const hudBank=document.getElementById('hud-bank');
const gauges=Array.from(hudBank.children,el=>({
  el,type:el.dataset.cell,bar:el.querySelector('em'),value:el.querySelector('output'),last:''
}));
function showStores(cells){
  if(!cells?.length){if(!hudBank.hidden)hudBank.hidden=true;return}
  if(hudBank.hidden)hudBank.hidden=false;
  for(const g of gauges){
    const c=cells.find(cell=>cell.type===g.type);
    if(!c){if(!g.el.hidden)g.el.hidden=true;continue}
    if(g.el.hidden)g.el.hidden=false;
    const pct=Math.floor(100*c.energy/capacity);
    const mode=c.active?'release':pct===100?'ready':'charge';
    const key=mode+pct;
    if(g.last===key)continue;
    g.last=key;
    if(g.el.dataset.mode!==mode)g.el.dataset.mode=mode;
    g.bar.style.transform='scaleX('+(pct/100)+')';
    g.value.textContent=pct+'%';
  }
}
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
const comHint = document.getElementById('com-hint');
const btnComReset = document.getElementById('btn-com-reset');

const COM_X_MIN = -1.0, COM_X_MAX = 1.0;
const COM_Y_MIN = -0.10, COM_Y_MAX = 0.55;
const COM_Z_MIN = -0.55, COM_Z_MAX = 0.55;

function renderComInstrument(x, y, z, pillText = null, statusText = null) {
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

  if (slComX) slComX.value = cx.toFixed(2);
  if (slComY) slComY.value = cy.toFixed(2);
  if (slComZ) slComZ.value = cz.toFixed(2);
  if (valComX) valComX.textContent = cx > 0.01 ? `+${cx.toFixed(2)}` : cx.toFixed(2);
  if (valComZ) valComZ.textContent = cz > 0.01 ? `+${cz.toFixed(2)}` : cz.toFixed(2);
  if (valComY) valComY.textContent = cy >= 0 ? `+${cy.toFixed(2)}` : cy.toFixed(2);

  if (comModePill && pillText !== null) {
    comModePill.textContent = pillText;
  }
  if (comHint && statusText !== null) {
    comHint.textContent = statusText;
  }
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
let playback=1;
const seconds=t=>state.config.realPhysics?t*scale.second:t;
const speedText=k=>state.config.realPhysics?(k*scale.velocity).toFixed(1):String(Math.round(k));
const weightText=w=>state.config.realPhysics?(w*scale.grams).toFixed(1)+' g':w.toFixed(1)+' kg';
const railText=h=>state.config.realPhysics?(h*scale.metre*1000).toFixed(1)+' mm':h.toFixed(2)+' m';
const distanceText=d=>state.config.realPhysics?(d*scale.metre).toFixed(2)+' m':Math.round(d)+'m';
const bestKey=()=>state.config.realPhysics?state.trackId+'_1g_'+(currentTrack.spline.isLoop?state.config.f1Laps:1):state.trackId;
function syncPhysics(){
  const real=state.config.realPhysics;
  document.getElementById('real-settings').hidden=!real;
  for(const btn of document.querySelectorAll('[data-physics],[data-rate]')){
    const on=btn.dataset.rate?Number(btn.dataset.rate)===playback:(btn.dataset.physics==='real')===real;
    btn.classList.toggle('active',on);
    btn.setAttribute('aria-pressed',String(on));
  }
  for(const btn of document.querySelectorAll('[data-track]')){
    btn.dataset.original??=btn.textContent;
    btn.textContent=real?TRACK_META[btn.dataset.track].name.replace(/\s*[（(].*$/,''):btn.dataset.original;
  }
  valRailH.textContent=railText(state.config.railHeight);
  document.querySelector('[data-mod="spring"] .opt-sub').textContent=seconds(2).toFixed(2)+' s 自动弹射';
  document.querySelector('[data-mod="doors"] .opt-sub').textContent='车头触发变道 · '+seconds(4).toFixed(2)+' s 冷却';
  if(!currentTrack)return;
  const path=currentTrack.spline;
  const desc=TRACK_META[state.trackId].desc;
  trackDesc.textContent=real?desc.replace(/(\d+)m/g,(_,d)=>distanceText(Number(d))):desc;
  const length=path.isLoop?path.length:path.finishS-path.startS;
  document.getElementById('scale-note').textContent='9.81 m/s² · '+(path.isLoop?'单圈约 ':'全程约 ')+distanceText(length)+' · '+(path.boostZones.length?'含加速带':'重力滑行')+'。慢放不改变计时。';
}
function refreshBest(){
  const best=ghost.loadBest(bestKey());
  hudBest.innerHTML=best?seconds(best.time).toFixed(2)+'<small>s</small>':'--.--<small>s</small>';
}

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

let gridMotion=null;
function animateGrid(amount){
  if(!gridMotion)return;
  for(const [car,from] of gridMotion)car.previewGrid(from,amount);
  if(amount>=1)gridMotion=null;
}
function resizeGarage(){
  if(!currentTrack||worldPoisoned||state.mode!=='garage'||currentTrack.lanes)return false;
  const active=getActiveCarIndices();
  const previous=new Map();
  for(const i of active){
    const car=carEntities[i];
    if(car)previous.set(car,{position:car.rootGroup.position.clone(),rotation:car.rootGroup.quaternion.clone()});
  }
  currentTrack.resize(state.config.trackWidthMult,active.map(pitCar),state.nightMode);
  updateBoxBtnUI();
  resetToGarage(false,true);
  // Bring the new car down only as its lane opens. Sliding straight
  // through the centre would overlap the original single-car grid.
  for(const i of active){
    const car=carEntities[i];
    if(!previous.has(car)){
      const {U}=carSpline(i).sample(carS[i]);
      previous.set(car,{position:car.rootGroup.position.clone().addScaledVector(U,1.65),
        rotation:car.rootGroup.quaternion.clone()});
    }
  }
  gridMotion=previous;
  animateGrid(0);
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){
    currentTrack.finishWidth();
    animateGrid(1);
  }
  invalidateShadows();
  return true;
}
function loadTrack(trackId,keepGrid=false,deferCity=false) {
  gridMotion=null;
  const sameTrack=currentTrack?.spline.id===trackId&&!worldPoisoned;
  const city=sameTrack?currentTrack.takeCity():null;
  const reuse=keepGrid&&sameTrack&&state.mode==='garage';
  state.trackId = trackId;
  if (worldPoisoned) {
    recreatePhysicsWorld();
  }
  if (currentTrack) currentTrack.dispose();
  const pitCars = getActiveCarIndices().map(pitCar);
  currentTrack = buildTrackEntities(trackId, state.config.trackWidthMult, state.config.railHeight, scene, world, RAPIER, pitCars, city, deferCity);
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
  const hallBounds = sunlitGallery.fitToTrack(currentTrack.spline, currentTrack.floorY, {
    outdoor: trackId === 'vegas' || trackId === 'tokyo',
  });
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

  syncPhysics();
  refreshBest();
  resetToGarage(false,reuse);
  // Start the worker in a quiet frame, never for a discarded scene or a live lap.
  const loaded=currentTrack;
  window.requestIdleCallback?.(()=>{
    if(currentTrack===loaded&&state.mode==='garage'&&!document.hidden)loaded.prepareWidth();
  });
}

function rebuildCar(reuse=false) {
  if (!currentTrack) return;
  if(!reuse&&currentTrack.resizing){
    currentTrack.finishWidth();
    gridMotion=null;
  }
  const active=getActiveCarIndices();
  for (let i = 0; i < carEntities.length; i++) {
    if (carEntities[i] && (!reuse || !active.includes(i))) {
      sunlitGallery.city.unbind(carEntities[i]);
      carEntities[i].dispose();
      carEntities[i] = null;
    }
  }
  const startS = currentTrack.spline.startS;
  const startFrame = currentTrack.spline.sample(startS);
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
    if(carEntities[idx]){
      carEntities[idx].placeOnGrid(fr,slot.lat,currentTrack.trackCollider.handle,active.length>1);
    }else carEntities[idx] = buildRapierCar(
      { ...state.config, ...state.carConfigs[idx] },
      fr,
      scene,
      world,
      RAPIER,
      currentTrack.trackCollider.handle,
      { carIdx: idx, enableDraft: active.length > 1, facetCar: garage.get(idx), paintColor: meta.paintColor, livery: meta.livery, model: meta.model, lateralOffset: slot.lat }
    );
    sunlitGallery.city.bind(carEntities[idx],!!garage.get(idx));
    refreshPitDraft(idx);
    if (state.carConfigs[idx]?.pitSetup?.enabled) {
      pushPitSetupToLiveCar(idx);
    }
  }
  state.currentS = carS[0];

  if(currentTrack.resizing)return;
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
        // 干净空气满省胎指示（严格遮罩裁剪在剩余胎命弧段内部缓慢涌动！）
        const telRow = rs.telemetry;
        const isCleanFlow = !!(
          e.status === 'racing' &&
          pState === 'none' &&
          telRow &&
          telRow.draftFactor < 0.05 &&
          telRow.cleanAirTime >= 8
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
        gapEl.textContent = `${seconds(e.finishTime).toFixed(2)}s`;
      } else {
        const refEntry = showLeaderGap ? leader : entries[rank - 1];
        const diff = Math.max(0, e.finishTime - refEntry.finishTime);
        gapEl.textContent = `+${seconds(diff).toFixed(2)}s`;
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
      gapEl.textContent = `+${seconds(estSec).toFixed(2)}s`;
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

function resetToGarage(fromNetwork = false,reuseGrid=false) {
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
    rs.crossing=null;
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
  showStores(null);
  hudSpeed.innerHTML = `0<small>km/h</small>`;
  hudSpeedLabel.textContent=state.config.realPhysics?'1G · '+(playback===1?'实时':'⅓×'):'时速 SPEED';
  progressFill.style.width = '0%';
  progressGhost.style.opacity = '0';
  if (hudProgressCar) {
    const cName = CAR_META[state.focusCar]?.name || '红车';
    hudProgressCar.textContent = currentTrack.spline.isLoop ? `${cName} · LAP 1/${currentTrack.spline.totalLaps}` : cName;
  }
  if (hudProgressPct) hudProgressPct.textContent = '0%';
  const goalDist = currentTrack.spline.isLoop ? currentTrack.spline.totalLaps * currentTrack.spline.length : currentTrack.spline.finishS;
  hudDist.textContent = distanceText(0)+" / "+distanceText(goalDist-(state.config.realPhysics&&!currentTrack.spline.isLoop?startS0:0));
  btnLaunch.textContent = (mp && mp.isClient) ? '等待房主发车' : '释放赛车 (Space)';

  ghost.hide();
  crystalFX.clear();
  f1Strategist.reset(state.carConfigs);
  rebuildCar(reuseGrid);
  syncTuningUIFromCar();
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
  if (currentTrack?.spline?.isLoop) state.tuneMode = 'pit';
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
  rs.finishTime = rs.crossing??state.raceTime;
  if (!currentTrack?.spline?.isLoop) {
    recordFastestLap(idx, rs.finishTime);
  }

  const { isNewBest } = currentTrack.lanes ? { isNewBest: false } : ghost.saveIfBest(bestKey(), rs.finishTime);
  if (isNewBest) {
    hudBest.innerHTML = `${seconds(rs.finishTime).toFixed(2)}<small>s</small>`;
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
      sunlitGallery.city.unbind(carEntities[idx]);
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
  if(state.config.realPhysics&&active.every(i=>carRaceStates[i].status==='finished')){
    state.raceTime=Math.max(...active.map(i=>carRaceStates[i].finishTime));
  }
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

  if (state.keys['KeyW'] || state.keys['ArrowUp']) { fc.x += fwdH.x * spd; fc.z += fwdH.z * spd; }
  if (state.keys['KeyS'] || state.keys['ArrowDown']) { fc.x -= fwdH.x * spd; fc.z -= fwdH.z * spd; }
  if (state.keys['KeyD'] || state.keys['ArrowRight']) { fc.x += rightH.x * spd; fc.z += rightH.z * spd; }
  if (state.keys['KeyA'] || state.keys['ArrowLeft']) { fc.x -= rightH.x * spd; fc.z -= rightH.z * spd; }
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
const _camTargetUp = new THREE.Vector3();

function updateCamera(dt, carPos, speedKmh, trackS = state.currentS, spline = currentTrack.spline) {
  if (state.camMode === 4) {
    updateFreeCam(dt);
    return flightKeys.some(key => state.keys[key]);
  }

  const fr = spline.sampleInto ? spline.sampleInto(trackS, _camFrame) : spline.sample(trackS);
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

  const isPortrait = camera.aspect < 1.0;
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
const flightKeys = ['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];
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
  drawAttitudeHUD(hudCanvas, _hudFwd, _hudRight, _hudUp, visible, hudRadius);
}

// Coalesce inputs and late texture loads. A parked, settled scene needs no
// frame loop. On GP tracks only the animated boost rail needs a slow tick.
let pendingFrame = null;
let switchingTrack = false;
let pulseTimer = null;
let hadShadowMotion = false;
renderer.shadowMap.autoUpdate = false;
installSunCache(renderer, scene, dirLight, () => currentTrack);

function requestFrame() {
  if (switchingTrack || recovering || !currentTrack || tunnel.open || document.hidden || pendingFrame !== null) return;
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
  // Playback changes the number of identical fixed steps per rendered
  // frame. Never vary the contact solver's timestep or multiply forces.
  const rate=state.config.realPhysics?playback/scale.second:1;
  const simDt=dt*rate;
  const budget=Math.ceil(MAX_PHYS_STEPS*rate);
  lastTime = now;

  if (workbench && workbench.isOpen()) {
    if (workbench.renderFrame(dt)) requestFrame();
    return;
  }

  if(currentTrack.resizing){
    animateGrid(currentTrack.advanceWidth(now));
    renderer.shadowMap.needsUpdate=true;
  }
  let cameraMoving = false;

  const activeIndicesNow = getActiveCarIndices();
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
    accumulator += simDt;
    let steps = 0;
    try {
      while (accumulator >= FIXED_DT && steps < budget) {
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
          const prev=carS[idx];
          carS[idx] = spline.findNearestS(carMotion[idx].position, prev);
          if(state.config.realPhysics&&carRaceStates[idx].status==='racing'){
            // Interpolate the finish line inside the same physics tick at
            // every playback rate instead of timing the next rendered frame.
            const line=isLoop?lapLen:finS;
            const after=isLoop&&prev>lapLen*.72&&carS[idx]<lapLen*.28?carS[idx]+lapLen:carS[idx];
            if(prev<line&&after>=line){
              carRaceStates[idx].crossing=state.raceTime-FIXED_DT*(after-line)/(after-prev);
            }
          }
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
      if (steps >= budget) accumulator %= FIXED_DT; // 防止移动端热降频偶发掉帧导致累加器雪崩卡死！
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
      ent.syncPose(interpAlpha, simDt);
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
        const pending = ent.hasPendingSetup();
        refreshPitDraft(idx,!pending);
        if(pending && state.carConfigs[idx]?.pitSetup?.enabled) pushPitSetupToLiveCar(idx);
        if (mp && mp.isHost) mp.broadcastEvent('pitSwapDone', { slot: idx, installed: ent.getInstalledSetup(), pending });
        const wNow = ent.getWheelType ? ent.getWheelType() : 'standard';
        const wName = wNow === 'ceramic' ? '软胎S' : wNow === 'monster' ? '硬胎H' : '中性M';
        if (swapKind === 'setup') {
          const mNow = ent.getActiveMods ? ent.getActiveMods() : [];
          const mMap = { spoiler: '尾翼', spring: '推进器', doors: '超车门', soap: '洗洁精', magnet: '磁吸', ice: '冰晶' };
          const mStr = mNow.length > 0 ? mNow.map((id) => mMap[id] || id).join('+') : '无改装';
          showPitBanner(`🔧 ${CAR_META[idx].code} 进站改装完成 (+${seconds(1).toFixed(2)}s) · ${wName} / ${mStr}`, true);
        } else if(swapKind==='tire'){
          showPitBanner(`🛞 ${CAR_META[idx].code} 进站换胎完成 · 切换${wName}`, true);
        }
        if(getTuneCfg()===state.carConfigs[idx]) syncTuningUIFromCar();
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
          run.result = `${seconds((state.raceTime - run.startedAt)).toFixed(2)} s · 合流 ${speedText(tel.speedKmh)} km/h`;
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
            const lineTime=rs.crossing??state.raceTime;
            const lapTime = lineTime - rs.lapStartTime;
            rs.lapStartTime = lineTime;
            const isPurple = recordFastestLap(idx, lapTime);
            const curWearNow = carEntities[idx] && carEntities[idx].getTireWear ? carEntities[idx].getTireWear() : 1.0;
            f1Strategist.onLapCompleted(idx, lapTime, Math.min(1.0, curWearNow + 0.06));
            rs.lap++;
            if (rs.lap > totalLaps) {
              onCarFinished(idx);
              justFinished = true;
            }
            rs.crossing=null;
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
            rs.noProgressTimer += simDt;
          }

          if (tel.speedKmh < 1.8) {
            rs.stallTimer += simDt;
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
      showStores(carRaceStates[viewIdx].telemetry?.stores);

      if (hudTime.firstChild) hudTime.firstChild.nodeValue = seconds(state.raceTime).toFixed(2);
      if (hudSpeed.firstChild) hudSpeed.firstChild.nodeValue = speedText(viewSpeed);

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
      const offset=state.config.realPhysics?startOffset:0;
      const distance=distanceText(Math.max(0,Math.min(goalTotal,viewDist)-offset))+' / '+distanceText(goalTotal-offset);
      if (hudDist.textContent !== distance) hudDist.textContent = distance;

      if (ghostS !== null) {
        const gPct = Math.min(100, Math.max(0, ((ghostS - startOffset) / totalD) * 100));
        progressGhost.style.left = `${gPct}%`;
        progressGhost.style.opacity = '1';
      } else {
        progressGhost.style.opacity = '0';
      }

      updateCamera(state.camMode===4?dt:simDt, viewPos, viewSpeed, viewS, carSpline(viewIdx));
      if (!worldPoisoned) {
        const attenuation = state.camMode === 4 ? distanceGain(camera.position, viewPos) : 1;
        rolling.update(carRaceStates[viewIdx].telemetry, attenuation);
      }
      updateAttitude(viewQuat);
    } else {
      // 全员 DNF 移除后仍保持自由视角可移动 & HUD 清零不报错
      if (hudTime.firstChild) hudTime.firstChild.nodeValue = seconds(state.raceTime).toFixed(2);
      showStores(null);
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
        syncTuningUIFromCar();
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
        cameraMoving = updateCamera(dt, pos, 0, viewS, carSpline(viewIdx));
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
  const shadowMotion = state.mode === 'racing' || pitDirector.previewCar !== null ||
    (state.paddockOpen && currentTrack.shadowLayout.movers.length > 0);
  if (shadowMotion || hadShadowMotion) renderer.shadowMap.needsUpdate = true;
  hadShadowMotion = shadowMotion;
  try {
    const visualDt = moving ? dt : Math.min(0.25, elapsed);
    currentTrack.updateDynamics(visualDt, carEntities, state.nightMode, pitDirector);
    sunlitGallery.sky.tick(visualDt);
    sunlitGallery.city.update(carEntities,carS,currentTrack.spline.length);
    const activeCam = pitDirector.camera(camera);
    renderer.render(scene, activeCam);
    if (state.paddockOpen) {
      if (mpMeshCanvas && !mpMeshCanvas.hidden) {
        paddockRadar.render(now * 0.001, lastMpState, paddockPreviewSlot);
      }
      paddockArPins.update(activeCam, carEntities, activeIndicesNow, lastMpState, paddockPreviewSlot, getViewportRect());
    }
  } finally {
    currentTrack.restoreServicePoses();
  }
  if (moving || cameraMoving || currentTrack.resizing) requestFrame();
  else if (currentTrack.hasIdleAnimation(camera, carEntities)) {
    pulseTimer = setTimeout(requestFrame, 1000 / 12);
  }
}

// --- UI Bindings ---
for(const button of document.querySelectorAll('[data-physics],[data-rate]')){
  button.onclick=()=>{
    if(isMpTrackLocked()||!currentTrack)return;
    if(button.dataset.rate){
      playback=Number(button.dataset.rate);
      const url=new URL(location.href);
      if(playback===1)url.searchParams.delete('slow');else url.searchParams.set('slow','1');
      history.replaceState(history.state,'',url);
      hudSpeedLabel.textContent=playback===1?'1G · 实时':'1G · ⅓×';
      syncPhysics();
    }else{
      const real=button.dataset.physics==='real';
      if(real===state.config.realPhysics)return;
      state.config.realPhysics=real;
      delete energyLast.low;delete energyLast.high;
      syncPhysics();refreshBest();resetToGarage();syncTuningUIFromCar();
      const url=new URL(location.href);
      url.searchParams.set('physics',real?'real':'classic');
      history.replaceState(history.state,'',url);
    }
    if(mp?.isHost)mp.broadcastLobby();
  };
}

const trackIntro=createTrackIntro();
function selectTrackButton(id){
  for(const btn of document.querySelectorAll('#track-selector button'))
    btn.classList.toggle('active',btn.dataset.track===id);
}

async function switchTrack(id) {
  if (switchingTrack || trackIntro.open || recovering || isMpTrackLocked()) return;
  const previous=state.trackId;
  if(id===previous && currentTrack && state.mode==='garage' && !currentTrack.resizing)return;
  selectTrackButton(id);
  // Network snapshots and launch events rely on synchronous track changes.
  if(!trackIntro.supports(id) || mp?.isOnline || (id===previous && currentTrack)){
    loadTrack(id);
    if(mp?.isHost)mp.broadcastLobby();
    return;
  }
  switchingTrack=true;
  suspendFrames();
  const city=id==='tokyo'||id==='vegas';
  try {
    if(city)sunlitGallery.city.prepare(id,state.nightMode);
    await trackIntro.enter(id,TRACK_META[id].name,distanceText(trackIntro.length(id)),state.nightMode);
    loadTrack(id,false,city);
    const loaded=currentTrack;
    if(city){
      await trackIntro.stage('搭建城市',16);
      loaded.finishCity(state.nightMode);
    }
    sunlitGallery.city.update(carEntities,carS,loaded.spline.length);
    try {
      await warmTrack(renderer,scene,loaded,trackIntro.stage);
    } catch(error) {
      // Warm-up is optional. Let the regular render path finish the track.
      console.warn('Track preloading skipped',error);
    }
    await trackIntro.stage('绘制发车区',92);
    if(!recovering){
      lastTime=performance.now();
      animate(lastTime);
      await trackIntro.present(renderer.getContext());
    }
  } catch(error) {
    console.error('Circuit load failed',error);
    selectTrackButton(previous);
    loadTrack(previous);
    showPitBanner('赛道加载失败，已返回原赛道');
  } finally {
    trackIntro.leave();
    switchingTrack=false;
    resumeFrames();
  }
}

document.querySelectorAll('#track-selector button').forEach(btn=>{
  btn.addEventListener('click',()=>switchTrack(btn.dataset.track));
});

function updateWidthLabel(v) {
  const tag = v <= 1.35 ? '贴身风火轮' : v <= 1.85 ? '标准窄道' : v <= 2.45 ? '宽体赛道' : '双车并排宽道';
  valWidth.textContent = `${v.toFixed(2)}× ${tag}`;
}

// Input can fire dozens of times per gesture. Commit geometry and network
// state only once when the range control settles.
function trackSlider(input,key,label) {
  input.addEventListener('input',()=>{
    if(!isMpTrackLocked())label(+input.value);
  });
  input.addEventListener('change',()=>{
    const value=+input.value;
    if(isMpTrackLocked()||value===state.config[key])return;
    state.config[key]=value;
    label(value);
    if(input===slWidth&&getActiveCarIndices().length===1)state.prevTrackWidthMult=value;
    if(input!==slWidth||!resizeGarage())loadTrack(state.trackId,true);
    if(mp?.isHost)mp.broadcastLobby();
  });
}
trackSlider(slWidth,'trackWidthMult',updateWidthLabel);

if (slF1Laps && valF1Laps) {
  slF1Laps.addEventListener('input', () => {
    if (isMpTrackLocked()) return;
    const laps = Math.max(1, Math.min(50, parseInt(slF1Laps.value, 10) || 5));
    state.config.f1Laps = laps;
    valF1Laps.textContent = `${laps} 圈`;
    if (currentTrack && currentTrack.spline.isLoop) {
      currentTrack.spline.totalLaps = laps;
      if(state.config.realPhysics)refreshBest();
      resetToGarage();
      if (mp && mp.isHost) mp.broadcastLobby();
    }
  });
}

const slRailH = document.getElementById('slider-rail-h');
const valRailH = document.getElementById('val-rail-h');
if (slRailH && valRailH) {
  trackSlider(slRailH,'railHeight',v=>{valRailH.textContent=railText(v)});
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

// Untouched fields follow the installed setup across garage edits and pit stops.
function refreshPitDraft(idx,completed=false){
  const cfg=state.carConfigs[idx], ps=cfg?.pitSetup;
  if(!ps)return;
  if(completed){ps.enabled=false;ps.edited=[]}
  const actual=carEntities[idx]?.getInstalledSetup() || cfg;
  for(const key of ['wheel','weightMass','comX','comY','comZ','mods']){
    if(!ps.edited?.includes(key))ps[key]=key==='mods'?[...actual.mods]:actual[key];
  }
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
      pitSetupEnableTitle.textContent = ps.enabled ? '下次进站应用 · 开' : '下次进站应用 · 关';
      btnPitSetupEnable.setAttribute('aria-pressed',String(ps.enabled));
      const car=carEntities[state.carConfigs.indexOf(cfg)];
      const plan=car?.getPitPlan(ps);
      const extra=plan?.extra||0;
      const duration=(currentTrack?.spline?.pitZone?.stopDur??2)+extra;
      document.getElementById('pit-cost').textContent=seconds(duration).toFixed(1)+' s';
      document.getElementById('pit-tyres-only').hidden=!extra;
      document.getElementById('pit-reason').textContent=extra
        ? plan.changes.join('、')+' +1.0 s' : '仅换胎 · 不加时';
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
    syncTuningUIFromCar();
  });
}

document.getElementById('pit-tyres-only').addEventListener('click',()=>{
  const cfg=getTuneCfg(), idx=state.carConfigs.indexOf(cfg);
  cfg.pitSetup.edited=['wheel'];
  refreshPitDraft(idx);
  pushPitSetupToLiveCar(idx);
  syncTuningUIFromCar();
});

if (btnPitSetupCopy) {
  btnPitSetupCopy.addEventListener('click', () => {
    const active = getActiveCarIndices();
    const idx = (mp && mp.isOnline) ? mp.mySlot : (active.includes(state.tuneCar) ? state.tuneCar : 0);
    const cfg = state.carConfigs[idx];
    if (!cfg || !cfg.pitSetup) return;
    cfg.pitSetup.edited = ['wheel','weightMass','comX','comY','comZ','mods'];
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
  if (aiToggleTitle) aiToggleTitle.textContent = aiOn ? `AI 托管 · 开` : `AI 托管 · 关`;
  if (aiToggleSub) {
    aiToggleSub.textContent = aiOn
      ? '根据胎耗和车流选胎、安排进站'
      : '手动预约进站，保留当前改装';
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

function applyTuneChange(...keys) {
  const isLoop = !!(currentTrack && currentTrack.spline && currentTrack.spline.isLoop);
  if (isLoop && state.tuneMode === 'pit') {
    const active = getActiveCarIndices();
    const idx = (mp && mp.isOnline) ? mp.mySlot : (active.includes(state.tuneCar) ? state.tuneCar : 0);
    const ps = state.carConfigs[idx]?.pitSetup;
    if (ps) {
      ps.edited = [...new Set([...(ps.edited||[]),...keys])];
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

const tyreNotes={
  ceramic:['滚阻最低，适合冲刺，磨损较快。',1.35],
  standard:['兼顾速度和耐久，适合熟悉赛道。',1],
  monster:['侧向抓地更强，适合连续弯道和长距离。',.65]
};
for(const btn of document.querySelectorAll('#wheel-selector button')){
  const {letter,color}=compounds[btn.dataset.wheel];
  btn.style.setProperty('--rubber','#'+color.toString(16).padStart(6,'0'));
  btn.insertAdjacentHTML('afterbegin','<span class="compound-icon">'+letter+'</span>');
}
function renderSetupSummary(cfg){
  const {wheel}=cfg;
  const current=getTuneCfg();
  const installed=carEntities[state.carConfigs.indexOf(current)]?.getWheelType()||current.wheel;
  const label=compounds[installed].letter;
  document.getElementById('installed-tyre').textContent='当前 '+label;
  const [note,wear]=tyreNotes[wheel];
  const tyre=WHEELS[wheel];
  document.getElementById('setup-car').textContent=CAR_META[state.carConfigs.indexOf(current)].name;
  document.getElementById('compound-name').textContent=document.querySelector('[data-wheel="'+wheel+'"]').title;
  document.getElementById('compound-note').textContent=note;
  document.getElementById('compound-stats').innerHTML=[
    ['滚阻系数',tyre.rollDrag.toFixed(4)],['侧向抓地',tyre.latGrip.toFixed(2)],['相对磨损',wear.toFixed(2)+'×']
  ].map(([name,v])=>'<div>'+name+'<b>'+v+'</b></div>').join('');
}

function syncTuningUIFromCar() {
  updatePitSetupUI();
  const cfg = getActiveTuneTarget();
  renderSetupSummary(cfg);
  const ownDoor=hasActionDoor(getTuneCfg().workbenchBuild);
  const mods = (cfg.mods || []).filter(id=>!ownDoor||id!=='doors');
  slWeight.value = String(cfg.weightMass);
  valWeight.textContent = weightText(cfg.weightMass);
  const isPitTab = state.tuneMode === 'pit' && currentTrack?.spline?.isLoop;
  const locked = ballastLocked();
  for (const pad of [comPad, comYPad]) pad.inert = locked;
  btnComReset.disabled = locked;
  slWeight.disabled = locked;
  const hint = locked
    ? (currentTrack?.spline?.isLoop ? '在「下次进站」中预设配重' : '回到车库后可调整配重')
    : (isPitTab ? '拖动金球和高度条，下次进站生效' : '拖动金球调整位置，拖动右侧滑条调整高度');
  renderComInstrument(cfg.comX, cfg.comY, cfg.comZ, locked ? '比赛中锁定' : (isPitTab ? '进站预配' : '赛前预设'), hint);
  document.querySelectorAll('#wheel-selector button').forEach((b) => {
    b.classList.toggle('active', b.dataset.wheel === cfg.wheel);
    b.setAttribute('aria-pressed',String(b.dataset.wheel===cfg.wheel));
  });
  document.querySelectorAll('#mod-selector button').forEach((b) => {
    if(b.dataset.mod==='doors'){
      b.disabled=ownDoor;
      b.querySelector('.opt-sub').textContent=ownDoor?'已由工坊动作接管，移除动作后恢复':'车头顶到前车触发纯侧向变道 (4s 冷却)';
    }
    const isAct = b.dataset.mod === 'none' ? mods.length === 0 : mods.includes(b.dataset.mod);
    b.classList.toggle('active', isAct);
    b.setAttribute('aria-pressed',String(isAct));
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
  if (ballastLocked()) return;
  const cfg = getActiveTuneTarget();
  cfg.weightMass = parseFloat(slWeight.value);
  valWeight.textContent = weightText(cfg.weightMass);
  applyTuneChange('weightMass');
});

function ballastLocked() {
  return state.mode === 'racing' && !(currentTrack?.spline?.isLoop && state.tuneMode === 'pit');
}

function applyComValues(nx, ny, nz) {
  if (ballastLocked()) return;
  const cx = Number(THREE.MathUtils.clamp(nx, COM_X_MIN, COM_X_MAX).toFixed(2));
  const cy = Number(THREE.MathUtils.clamp(ny, COM_Y_MIN, COM_Y_MAX).toFixed(2));
  const cz = Number(THREE.MathUtils.clamp(nz, COM_Z_MIN, COM_Z_MAX).toFixed(2));
  const cfg = getActiveTuneTarget();
  cfg.comX = cx;
  cfg.comY = cy;
  cfg.comZ = cz;
  renderComInstrument(cx, cy, cz);
  applyTuneChange('comX','comY','comZ');
}

function bindTopDownComPad(padEl) {
  if (!padEl) return;
  let dragging = false;
  const updateFromEvent = (e) => {
    const rect = padEl.getBoundingClientRect();
    const uNorm = THREE.MathUtils.clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    const vNorm = THREE.MathUtils.clamp((e.clientY - rect.top) / Math.max(1, rect.height), 0, 1);
    // Map inner silhouette region (16%..84% width -> -0.55..+0.55 Z; 14%..86% height -> +1.0..-1.0 X)
    const nz = THREE.MathUtils.clamp(((uNorm - 0.5) / 0.34) * COM_Z_MAX, COM_Z_MIN, COM_Z_MAX);
    const nx = THREE.MathUtils.clamp(((0.5 - vNorm) / 0.36) * COM_X_MAX, COM_X_MIN, COM_X_MAX);
    applyComValues(nx, getActiveTuneTarget().comY, nz);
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
    applyComValues(0, 0.05, 0);
  });
}

function bindComYPad(yPadEl) {
  if (!yPadEl) return;
  let dragging = false;
  const updateFromEvent = (e) => {
    const rect = yPadEl.getBoundingClientRect();
    const t = THREE.MathUtils.clamp(1.0 - (e.clientY - rect.top) / Math.max(1, rect.height), 0, 1);
    const ny = COM_Y_MIN + t * (COM_Y_MAX - COM_Y_MIN);
    const cfg = getActiveTuneTarget();
    applyComValues(cfg.comX, ny, cfg.comZ);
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

bindTopDownComPad(comPad);
bindComYPad(comYPad);
btnComReset.addEventListener('click', () => applyComValues(0, 0.05, 0));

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
    syncTuningUIFromCar();
    applyTuneChange('wheel');
  });
});

document.querySelectorAll('#mod-selector button').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (isMpSetupLocked()) return;
    const cfg = getActiveTuneTarget();
    const id = btn.dataset.mod;
    if(hasActionDoor(getTuneCfg().workbenchBuild))cfg.mods=cfg.mods.filter(m=>m!=='doors');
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
    applyTuneChange('mods');
  });
});

btnLaunch.addEventListener('click', launchRace);
btnReset.addEventListener('click', resetToGarage);

const camNames = ['3D追尾', '贴地追尾', '高空俯瞰', '车头前上', '自由视角'];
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
btnCam.addEventListener('click', () => selectCamera((state.camMode + 1) % camNames.length));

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
    const hasPitSetup = !!ent.getPitPlan().extra;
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
    const idx=Number(btn.id.slice(-1))-1;
    btn.textContent = state[stateKey] ? onLabel : offLabel;
    if (garage?.get(idx)) btn.textContent = (state[stateKey]?'':'+')+(idx+1)+CAR_META[idx].code;
    btn.classList.toggle('active', state[stateKey]);
    const width=state.config.trackWidthMult;
    syncMultiCarTrackWidth(wasMulti);
    updateFocusCarBtn();
    if((currentTrack?.resizing||width!==state.config.trackWidthMult)&&resizeGarage())return;
    if(worldPoisoned||!currentTrack||(!currentTrack.lanes&&width!==state.config.trackWidthMult)){
      loadTrack(state.trackId,true);
    }else{
      currentTrack.updateRoster(getActiveCarIndices().map(pitCar),state.nightMode);
      updateBoxBtnUI();
      resetToGarage(false,state.mode==='garage');
    }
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
  if (switchingTrack || trackIntro.open || workbench?.isOpen() || tunnel.open || document.getElementById('model-picker').open) return;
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
    syncTuningUIFromCar();
    mobileTuneTabs.querySelectorAll('button').forEach(b=>{
      b.classList.toggle('active',b===btn);
      b.setAttribute('aria-pressed',String(b===btn));
    });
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
const modelButton=document.getElementById('btn-model');
modelButton.onclick=async()=>{
  const allowed=()=>state.mode==='garage'&&!mp?.isOnline;
  if(!garage||!allowed())return showPitBanner('请先回到单机车库更换车型');
  const slot=state.carConfigs.indexOf(getTuneCfg());
  try{
    await garage.open(slot,renderer,()=>{
      state.focusCar=state.tuneCar=slot;
      if(slot>0)document.getElementById('btn-car'+(slot+1)).textContent=(slot+1)+CAR_META[slot].code;
      loadTrack(state.trackId);
      updateFocusCarBtn();
      showPitBanner('已装车 · '+CAR_META[slot].name);
    },allowed);
  }catch(error){showPitBanner('车库加载失败，请刷新后重试');console.warn(error)}
};
const tunnel = document.getElementById('tunnel');
const lab = createTunnel({
  realMode:()=>state.config.realPhysics,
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
  realMode:()=>state.config.realPhysics,
  requestFrame, getTrack:idx=>({...currentTrack,realPhysics:state.config.realPhysics,spline:carSpline(idx)}), getTrackName:()=>TRACK_META[state.trackId].name, getScene:()=>scene,
  renderer,
  cars: CAR_META,
  configs: state.carConfigs,
  getModel: (i) => garage?.get(i) || null,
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
renderer.domElement.addEventListener('webglcontextrestored', () => {
  sunlitGallery.restore();
  recovering = false;
  if(raceBanner?.textContent===recoveryMessage)raceBanner.classList.add('hidden');
  resumeFrames();
  renderer.shadowMap.autoUpdate = false;
  installSunCache(renderer, scene, dirLight, () => currentTrack);
  invalidateShadows();
});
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

  for(const b of document.querySelectorAll('[data-physics],[data-rate]'))b.disabled=trackLocked||(racing&&b.hasAttribute('data-physics'));
  if (slF1Laps) slF1Laps.disabled = trackLocked;
  if (slWidth) slWidth.disabled = trackLocked;
  if (slRailH) slRailH.disabled = trackLocked;
  if (slWeight) slWeight.disabled = ballastLocked();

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
          ? '赛中可设置进站预配与 BOX 进站'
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
    pdkHeroSpecs.textContent = `${weightText(cfg.weightMass)} · ${tCode}`;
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
    const tel = rs.telemetry;
    return {
      i: idx,
      joints:ent.mechanismRig?.snapshot(),
      cut:ent.shellRemoved||undefined,fragment:ent.fragment,fragments:ent.fragments,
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
      mpLobbyHintEl.textContent = '比赛进行中 · 席位已锁定，关闭此窗即可继续观赛';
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
    realPhysics:state.config.realPhysics,playback,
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
    dst.edited = ['wheel','weightMass','comX','comY','comZ','mods'];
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
    if(state.config.realPhysics!==!!msg.realPhysics){
      state.config.realPhysics=!!msg.realPhysics;
      needReloadTrack=true;
    }
    playback=msg.playback===1/3?1/3:1;
    syncPhysics();
    if (typeof msg.trackWidthMult === 'number' && Math.abs(msg.trackWidthMult - state.config.trackWidthMult) > 1e-3) {
      state.config.trackWidthMult = msg.trackWidthMult;
      if (slWidth) slWidth.value = String(msg.trackWidthMult);
      updateWidthLabel(msg.trackWidthMult);
      needReloadTrack = true;
    }
    if (typeof msg.railHeight === 'number' && Math.abs(msg.railHeight - state.config.railHeight) > 1e-3) {
      state.config.railHeight = msg.railHeight;
      if (slRailH) slRailH.value = String(msg.railHeight);
      if (valRailH) valRailH.textContent = railText(msg.railHeight);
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
        if(msg.installed) carEntities[msg.slot]?.syncInstalledSetup(msg.installed);
        refreshPitDraft(msg.slot,!msg.pending);
        syncTuningUIFromCar();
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
    mobileTuneTabs.querySelector('[data-mtab-btn="wheel"]').click();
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
  world = new RAPIER.World({ x: 0, y: -scale.gravity, z: 0 });
  // 提高 Rapier 约束求解器迭代次数（默认仅 4 次），让双车贴身挤兑与弯道约束平滑收敛、彻底消除多体抽搐！
  if (world.integrationParameters) {
    world.integrationParameters.numSolverIterations = 12;
    world.integrationParameters.numAdditionalFrictionIterations = 4;
  }
  garage = await loadGarage(CAR_META, carLabels);
  const params = new URLSearchParams(location.search);
  state.config.realPhysics=params.get('physics')==='real';
  playback=params.get('slow')==='1'?1/3:1;
  const requestedTrack = params.get('track');
  await switchTrack(Object.hasOwn(TRACK_META,requestedTrack)?requestedTrack:'hotwheels');
  loadingOverlay.classList.add('hidden');

  syncTuningUIFromCar();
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
