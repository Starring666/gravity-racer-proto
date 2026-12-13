import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { buildTrack, TRACK_DEFS } from './tracks.js';
import { buildCar } from './car.js';
import { GhostSystem } from './ghost.js';
import { MODS } from './parts.js';

// --- App State ---
const state = {
  mode: 'garage', // 'garage' | 'racing' | 'finished'
  trackId: 'speed',
  camMode: 0, // 0: 3/4 Chase, 1: Side Profile, 2: Close-up
  config: {
    weightMass: 2.5,
    comPos: 0.0,
    wheel: 'standard',
    mod: 'none',
  },
  raceTime: 0,
  topSpeedKmh: 0,
  springFired: false,
  wasFlipped: false,
  stallTimer: 0,
};

// --- Three.js Scene ---
const container = document.getElementById('canvas-container');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf3efe6);
scene.fog = new THREE.Fog(0xf3efe6, 90, 260);

const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.2, 400);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

// Minimalist Soft Studio Lighting
const hemiLight = new THREE.HemisphereLight(0xfffdf8, 0xd8d0c0, 0.95);
scene.add(hemiLight);

const dirLight = new THREE.DirectionalLight(0xfff8eb, 1.15);
dirLight.position.set(35, 65, 40);
dirLight.castShadow = true;
dirLight.shadow.mapSize.width = 2048;
dirLight.shadow.mapSize.height = 2048;
dirLight.shadow.camera.near = 10;
dirLight.shadow.camera.far = 220;
const d = 55;
dirLight.shadow.camera.left = -d;
dirLight.shadow.camera.right = d;
dirLight.shadow.camera.top = d;
dirLight.shadow.camera.bottom = -d;
dirLight.shadow.bias = -0.0005;
scene.add(dirLight);
scene.add(dirLight.target);

// Subtle minimalist horizon grid floor far below
const floorMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(800, 400),
  new THREE.MeshStandardMaterial({ color: 0xebe5d9, roughness: 1.0 })
);
floorMesh.rotation.x = -Math.PI / 2;
floorMesh.position.set(100, -24, 0);
floorMesh.receiveShadow = true;
scene.add(floorMesh);

// --- Cannon-es Physics World ---
const world = new CANNON.World();
world.gravity.set(0, -18, 0);
world.broadphase = new CANNON.SAPBroadphase(world);
world.defaultContactMaterial.friction = 0.25;
world.defaultContactMaterial.restitution = 0.08;

const groundMaterial = new CANNON.Material('ground');
const normalChassisMaterial = new CANNON.Material('chassis');
const soapChassisMaterial = new CANNON.Material('soapChassis');

world.addContactMaterial(
  new CANNON.ContactMaterial(groundMaterial, normalChassisMaterial, {
    friction: 0.42,
    restitution: 0.08,
  })
);
world.addContactMaterial(
  new CANNON.ContactMaterial(groundMaterial, soapChassisMaterial, {
    friction: 0.004, // 洗洁精底盘：翻车也能丝滑滑行！
    restitution: 0.04,
  })
);

// --- Entities ---
let currentTrack = null;
let currentCar = null;
const ghost = new GhostSystem(scene);

// --- DOM References ---
const hudTime = document.getElementById('hud-time');
const hudSpeed = document.getElementById('hud-speed');
const hudBest = document.getElementById('hud-best');
const hudDist = document.getElementById('hud-dist');
const progressFill = document.getElementById('progress-fill');
const progressGhost = document.getElementById('progress-ghost');
const statusBadges = document.getElementById('status-badges');
const trackDesc = document.getElementById('track-desc');
const btnLaunch = document.getElementById('btn-launch');
const btnReset = document.getElementById('btn-reset');
const btnCam = document.getElementById('btn-cam');
const btnGhost = document.getElementById('btn-ghost');
const finishModal = document.getElementById('finish-modal');
const finishBadge = document.getElementById('finish-badge');
const finishTimeEl = document.getElementById('finish-time');
const finishDeltaEl = document.getElementById('finish-delta');
const finishTopSpeedEl = document.getElementById('finish-top-speed');
const finishStatusEl = document.getElementById('finish-status');
const btnRetry = document.getElementById('btn-retry');

const sliderWeight = document.getElementById('slider-weight');
const valWeight = document.getElementById('val-weight');
const sliderCom = document.getElementById('slider-com');
const valCom = document.getElementById('val-com');

// --- Rebuild Track & Car ---
function loadTrack(trackId) {
  state.trackId = trackId;
  if (currentTrack) currentTrack.dispose();
  currentTrack = buildTrack(trackId, scene, world, groundMaterial);
  trackDesc.textContent = TRACK_DEFS[trackId].desc;

  const best = ghost.loadBest(trackId);
  hudBest.innerHTML = best ? `${best.time.toFixed(2)}<small>s</small>` : `--.--<small>s</small>`;

  resetToGarage();
}

function rebuildCar() {
  if (currentCar) currentCar.dispose();
  const mat = state.config.mod === 'soap' ? soapChassisMaterial : normalChassisMaterial;
  currentCar = buildCar(state.config, currentTrack.startPose, scene, world, mat);
}

function resetToGarage() {
  state.mode = 'garage';
  state.raceTime = 0;
  state.topSpeedKmh = 0;
  state.springFired = false;
  state.wasFlipped = false;
  state.stallTimer = 0;

  finishModal.classList.add('hidden');
  statusBadges.innerHTML = '';
  hudTime.innerHTML = `0.00<small>s</small>`;
  hudSpeed.innerHTML = `0<small>km/h</small>`;
  progressFill.style.width = '0%';
  progressGhost.style.opacity = '0';
  hudDist.textContent = `0m / ${currentTrack.def.finishX}m`;
  btnLaunch.textContent = '释放赛车 (Space)';

  ghost.hide();
  rebuildCar();
}

function launchRace() {
  if (state.mode === 'racing') {
    resetToGarage();
    return;
  }
  resetToGarage();
  state.mode = 'racing';
  btnLaunch.textContent = '中止并重置 (Space)';
  ghost.startRecording();
}

function finishRace(dnfReason = null) {
  state.mode = 'finished';
  finishModal.classList.remove('hidden');
  btnLaunch.textContent = '释放赛车 (Space)';

  if (dnfReason) {
    finishBadge.textContent = '未完赛 DNF';
    finishBadge.classList.add('dnf');
    finishTimeEl.textContent = '--.--s';
    finishDeltaEl.textContent = dnfReason;
    finishDeltaEl.classList.add('slower');
    finishTopSpeedEl.textContent = `${Math.round(state.topSpeedKmh)} km/h`;
    finishStatusEl.textContent = '尝试调整重心或零件';
    return;
  }

  finishBadge.textContent = '冲线完成';
  finishBadge.classList.remove('dnf');
  finishTimeEl.textContent = `${state.raceTime.toFixed(2)}s`;
  finishTopSpeedEl.textContent = `${Math.round(state.topSpeedKmh)} km/h`;
  finishStatusEl.textContent = state.wasFlipped ? '翻车滑行冲线!' : '完美完赛';

  const { isNewBest, prevBest } = ghost.saveIfBest(state.trackId, state.raceTime);
  if (isNewBest) {
    hudBest.innerHTML = `${state.raceTime.toFixed(2)}<small>s</small>`;
    if (prevBest !== null) {
      const diff = prevBest - state.raceTime;
      finishDeltaEl.textContent = `新纪录! 比上次快 -${diff.toFixed(2)}s`;
    } else {
      finishDeltaEl.textContent = '首个纪录已保存 (影子车已生成)';
    }
    finishDeltaEl.classList.remove('slower');
  } else {
    const diff = state.raceTime - prevBest;
    finishDeltaEl.textContent = `比最佳慢 +${diff.toFixed(2)}s`;
    finishDeltaEl.classList.add('slower');
  }
}

// --- Physics Forces for Gravity Racing & Wacky Mods ---
const upVec = new CANNON.Vec3(0, 1, 0);
const tmpLocalUp = new CANNON.Vec3();
const tmpForward = new CANNON.Vec3();

function applyCustomPhysics(dt) {
  const body = currentCar.chassisBody;
  const wheelSpec = currentCar.wheelSpec;
  const modSpec = currentCar.modSpec;

  const v = body.velocity;
  const speed = v.length();

  // Keep car gently aligned to track center (Z = 0) so minor numerical drift doesn't ruin straight runs
  const zErr = body.position.z;
  body.applyForce(new CANNON.Vec3(0, 0, -zErr * 18 - v.z * 8), body.position);
  body.angularVelocity.y *= 0.85;
  body.angularVelocity.x *= 0.92;

  // Check grounded wheel count
  let groundedWheels = 0;
  for (let i = 0; i < currentCar.vehicle.wheelInfos.length; i++) {
    if (currentCar.vehicle.wheelInfos[i].isInContact) groundedWheels++;
  }

  // Check upside-down state
  body.quaternion.vmult(upVec, tmpLocalUp);
  const isUpsideDown = tmpLocalUp.y < 0.15;
  if (isUpsideDown) state.wasFlipped = true;

  // 1. Aerodynamic Drag: F = -c * v * |v| (independent of mass => heavier cars fight air drag better!)
  const airCoeff = 0.0155 * wheelSpec.airDragFactor * (modSpec.airDragMult || 1.0);
  if (speed > 0.01) {
    const dragMag = airCoeff * speed * speed;
    body.applyForce(
      new CANNON.Vec3((-v.x / speed) * dragMag, (-v.y / speed) * dragMag, (-v.z / speed) * dragMag),
      body.position
    );
  }

  // 2. Rolling Resistance (only when wheels touch ground)
  if (groundedWheels > 0 && speed > 0.05) {
    const rollMag = wheelSpec.rollingDrag * body.mass * 18 * (groundedWheels / 4);
    body.applyForce(
      new CANNON.Vec3((-v.x / speed) * rollMag, 0, 0),
      body.position
    );
  }

  // 3. Mod-specific mechanics
  const badges = [];

  if (state.config.mod === 'spoiler') {
    // Downforce proportional to speed^2
    const df = modSpec.downforce * speed * speed;
    body.applyForce(new CANNON.Vec3(0, -df, 0), body.position);
    // Mid-air pitch stabilization
    if (groundedWheels === 0) {
      body.angularVelocity.z *= Math.max(0, 1 - modSpec.pitchStabilize * dt);
      badges.push({ text: '尾翼空中稳姿中', cls: 'info' });
    }
  }

  if (state.config.mod === 'ice') {
    const remainRatio = Math.max(0, 1 - state.raceTime / modSpec.meltDuration);
    const newMass = currentCar.basePlusWeightMass + modSpec.extraMass * remainRatio;
    if (Math.abs(newMass - body.mass) > 0.05) {
      body.mass = newMass;
      body.updateMassProperties();
    }
    if (currentCar.modVisuals.iceCube) {
      const s = Math.max(0.01, Math.cbrt(remainRatio));
      currentCar.modVisuals.iceCube.scale.set(s, s, s);
      currentCar.modVisuals.iceCube.visible = remainRatio > 0.02;
    }
    badges.push({ text: `冰块剩余 ${Math.round(remainRatio * 100)}%`, cls: 'info' });
  }

  if (state.config.mod === 'spring') {
    if (!state.springFired && state.raceTime >= modSpec.triggerTime) {
      state.springFired = true;
      body.quaternion.vmult(new CANNON.Vec3(1, 0.05, 0), tmpForward);
      tmpForward.normalize();
      body.applyImpulse(
        new CANNON.Vec3(
          tmpForward.x * modSpec.impulseStrength,
          tmpForward.y * modSpec.impulseStrength,
          0
        ),
        body.position
      );
      if (currentCar.modVisuals.springGroup) {
        currentCar.modVisuals.springGroup.position.x = -0.45;
      }
    }
    if (state.springFired) {
      badges.push({ text: '定时弹簧已弹射!', cls: 'good' });
    } else {
      const left = Math.max(0, modSpec.triggerTime - state.raceTime);
      badges.push({ text: `弹簧倒计时 ${left.toFixed(1)}s`, cls: 'warn' });
    }
  }

  if (state.config.mod === 'magnet') {
    const trackY = currentTrack.def.sample(body.position.x);
    const isOverGap = currentTrack.def.isGap(body.position.x);
    const heightAboveTrack = body.position.y - trackY;
    if (!isOverGap && heightAboveTrack > -0.5 && heightAboveTrack < 2.6) {
      body.applyForce(new CANNON.Vec3(0, -modSpec.magnetForce * body.mass * 0.16, 0), body.position);
      badges.push({ text: '磁力吸附贴地中', cls: 'info' });
    }
  }

  if (state.config.mod === 'soap' && isUpsideDown) {
    badges.push({ text: '洗洁精翻车丝滑冲刺!', cls: 'good' });
  } else if (isUpsideDown) {
    badges.push({ text: '车辆翻覆!', cls: 'warn' });
  }

  renderBadges(badges);
}

function renderBadges(badges) {
  statusBadges.innerHTML = badges
    .map((b) => `<div class="status-pill ${b.cls}">${b.text}</div>`)
    .join('');
}

// --- Camera Follow ---
const camTargetPos = new THREE.Vector3();
const camLookAt = new THREE.Vector3();
const carFwdVec = new CANNON.Vec3();
const carUpVec = new CANNON.Vec3();
let smoothedCamPitch = -0.6;

function updateCamera(dt) {
  if (!currentCar) return;
  const body = currentCar.chassisBody;
  const p = body.position;

  // Move directional light shadow frustum with car
  dirLight.position.set(p.x + 25, p.y + 45, 35);
  dirLight.target.position.set(p.x, p.y, 0);

  // 计算车身当前俯仰角（翻车时回退到平缓俯仰，避免画面倒转眩晕）
  body.quaternion.vmult(new CANNON.Vec3(1, 0, 0), carFwdVec);
  body.quaternion.vmult(new CANNON.Vec3(0, 1, 0), carUpVec);
  const flipped = carUpVec.y < 0.25;
  const rawPitch = flipped
    ? -0.15
    : Math.max(-0.95, Math.min(0.65, Math.atan2(carFwdVec.y, carFwdVec.x)));

  const pitchSmooth = 1 - Math.exp(-8.0 * dt);
  smoothedCamPitch += (rawPitch - smoothedCamPitch) * pitchSmooth;
  const cP = Math.cos(smoothedCamPitch);
  const sP = Math.sin(smoothedCamPitch);

  if (state.mode === 'garage' && state.camMode !== 1) {
    // 相对车身角度固定在车尾后上方微侧视角，沿斜坡后方与法线偏移
    const distBack = 6.4, distUp = 2.8;
    camTargetPos.set(
      p.x - cP * distBack - sP * distUp,
      p.y - sP * distBack + cP * distUp,
      p.z + 2.2
    );
    camLookAt.set(p.x + cP * 9.0, p.y + sP * 9.0, p.z);
  } else if (state.camMode === 0) {
    // 标准赛车追尾视角：相对车身角度固定在车尾正后上方，绝不埋地
    const distBack = 7.8, distUp = 3.2;
    camTargetPos.set(
      p.x - cP * distBack - sP * distUp,
      p.y - sP * distBack + cP * distUp,
      p.z
    );
    camLookAt.set(
      p.x + cP * 14.0 - sP * 0.5,
      p.y + sP * 14.0 + cP * 0.5,
      p.z
    );
  } else if (state.camMode === 1) {
    // 侧面观察视角（观察悬架与重心俯仰）
    camTargetPos.set(p.x + 3.5, p.y + 2.0, 18.5);
    camLookAt.set(p.x + 3.5, p.y + 0.5, 0);
  } else {
    // 贴地低机位追尾（相对车身角度）
    const distBack = 5.2, distUp = 1.85;
    camTargetPos.set(
      p.x - cP * distBack - sP * distUp,
      p.y - sP * distBack + cP * distUp,
      p.z
    );
    camLookAt.set(
      p.x + cP * 15.0 - sP * 0.4,
      p.y + sP * 15.0 + cP * 0.4,
      p.z
    );
  }

  // 安全防穿地保护
  if (state.camMode !== 1 && currentTrack && !currentTrack.def.isGap(camTargetPos.x)) {
    const minY = currentTrack.def.sample(camTargetPos.x) + 1.4;
    if (camTargetPos.y < minY) camTargetPos.y = minY;
  }

  const smooth = 1 - Math.exp(-10.0 * dt);
  camera.position.lerp(camTargetPos, smooth);
  camera.lookAt(camLookAt);
}

// --- Main Loop ---
let lastTime = performance.now();
const fixedTimeStep = 1 / 120;

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (state.mode === 'racing' && currentCar) {
    const subSteps = 2;
    const subDt = dt / subSteps;
    for (let s = 0; s < subSteps; s++) {
      applyCustomPhysics(subDt);
      world.step(fixedTimeStep, subDt, 4);
      state.raceTime += subDt;
    }

    currentCar.syncVisuals();
    ghost.recordFrame(state.raceTime, currentCar.chassisBody);
    const ghostX = ghost.updatePlayback(state.raceTime);

    const body = currentCar.chassisBody;
    const speedKmh = body.velocity.length() * 3.6;
    if (speedKmh > state.topSpeedKmh) state.topSpeedKmh = speedKmh;

    // Update Telemetry HUD
    hudTime.innerHTML = `${state.raceTime.toFixed(2)}<small>s</small>`;
    hudSpeed.innerHTML = `${Math.round(speedKmh)}<small>km/h</small>`;

    const finX = currentTrack.def.finishX;
    const dist = Math.max(0, body.position.x - currentTrack.def.startX);
    const totalDist = finX - currentTrack.def.startX;
    const pct = Math.min(100, (dist / totalDist) * 100);
    progressFill.style.width = `${pct}%`;
    hudDist.textContent = `${Math.min(finX, Math.round(body.position.x))}m / ${finX}m`;

    if (ghostX !== null) {
      const gPct = Math.min(100, Math.max(0, ((ghostX - currentTrack.def.startX) / totalDist) * 100));
      progressGhost.style.left = `${gPct}%`;
      progressGhost.style.opacity = '1';
    } else {
      progressGhost.style.opacity = '0';
    }

    // Finish Check
    if (body.position.x >= finX) {
      finishRace(null);
    } else if (body.position.y < -22) {
      finishRace('掉入断谷! 调整速度或重心再试');
    } else if (state.raceTime > 2.5 && body.velocity.x < 0.6) {
      state.stallTimer += dt;
      if (state.stallTimer > 1.8) {
        finishRace('卡停在赛道上! 尝试增加配重或洗洁精底盘');
      }
    } else {
      state.stallTimer = 0;
    }
  } else if (state.mode === 'finished' && currentCar) {
    // Let car coast briefly after crossing finish line
    world.step(fixedTimeStep, dt, 3);
    currentCar.syncVisuals();
  }

  updateCamera(dt);
  renderer.render(scene, camera);
}

// --- UI Event Bindings ---
document.querySelectorAll('#track-selector button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#track-selector button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    loadTrack(btn.dataset.track);
  });
});

sliderWeight.addEventListener('input', () => {
  state.config.weightMass = parseFloat(sliderWeight.value);
  valWeight.textContent = `${state.config.weightMass.toFixed(1)} kg`;
  if (state.mode !== 'garage') resetToGarage();
  else rebuildCar();
});

sliderCom.addEventListener('input', () => {
  const v = parseFloat(sliderCom.value);
  state.config.comPos = v;
  const label = v < -0.05 ? `偏尾 (${v.toFixed(1)})` : v > 0.05 ? `偏头 (+${v.toFixed(1)})` : '居中 (0.0)';
  valCom.textContent = label;
  if (state.mode !== 'garage') resetToGarage();
  else rebuildCar();
});

document.querySelectorAll('#wheel-selector button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#wheel-selector button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.config.wheel = btn.dataset.wheel;
    if (state.mode !== 'garage') resetToGarage();
    else rebuildCar();
  });
});

document.querySelectorAll('#mod-selector button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#mod-selector button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.config.mod = btn.dataset.mod;
    if (state.mode !== 'garage') resetToGarage();
    else rebuildCar();
  });
});

btnLaunch.addEventListener('click', launchRace);
btnReset.addEventListener('click', resetToGarage);
btnRetry.addEventListener('click', resetToGarage);

const camNames = ['追尾', '侧面', '贴地'];
btnCam.addEventListener('click', () => {
  state.camMode = (state.camMode + 1) % camNames.length;
  btnCam.textContent = `视角: ${camNames[state.camMode]}`;
});

btnGhost.addEventListener('click', () => {
  ghost.enabled = !ghost.enabled;
  btnGhost.textContent = `影子车: ${ghost.enabled ? '开' : '关'}`;
  btnGhost.classList.toggle('active', ghost.enabled);
  if (!ghost.enabled) ghost.hide();
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    if (state.mode === 'finished') resetToGarage();
    else launchRace();
  } else if (e.code === 'KeyR') {
    resetToGarage();
  } else if (e.code === 'KeyC') {
    btnCam.click();
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// --- Boot ---
loadTrack('speed');
requestAnimationFrame(animate);
