import * as THREE from 'three';
import { distanceGain, unlockAudio, sleepAudio } from './gameAudio.js?v=186';
import { compounds } from './compounds.js?v=182';

const phases = [
  [0, '液压举升'], [0.22, '轮心对位'], [0.41, '松开锁母'], [0.615, '抽出旧轮'],
  [0.85, '双头换位'], [1.15, '装入新轮'], [1.40, '锁紧复核'], [1.62, '机械臂回收'], [1.87, '落地完成'],
];

// Generate short transients on phase crossings, never on wall-clock timers.
function pitSound() {
  let audio, noise;
  function unlock() {
    audio = unlockAudio();
    if (audio && !noise) {
      noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i=0; i<samples.length; i++) samples[i] = Math.random()*2-1;
    }
  }
  function play(phase, attenuation) {
    if (audio?.state !== 'running') return;
    const now = audio.currentTime;
    function pulse(type, a, b, duration, volume, delay=0) {
      const start = now+delay;
      const gain = audio.createGain();
      const source = type === 'air' ? audio.createBufferSource() : audio.createOscillator();
      let pitch;
      if (type === 'air') {
        source.buffer = noise;
        const filter = audio.createBiquadFilter();
        filter.type = 'bandpass';
        pitch = filter.frequency;
        source.connect(filter).connect(gain);
      } else {
        source.type = type;
        pitch = source.frequency;
        source.connect(gain);
      }
      pitch.setValueAtTime(a,start);
      pitch.exponentialRampToValueAtTime(b,start+duration);
      gain.gain.setValueAtTime(0.0001,start);
      gain.gain.linearRampToValueAtTime(volume * attenuation,start+0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001,start+duration);
      gain.connect(audio.destination);
      source.start(start);
      source.stop(start+duration);
    }
    if (phase===2 || phase===6) {
      for (let j=0;j<6;j++) {
        pulse('triangle',480,85,0.046,0.095,j*0.027);
        pulse('air',4800,1150,0.037,0.18,j*0.027);
      }
      pulse('sawtooth',phase===2?130:510,phase===2?570:104,0.23,0.034);
    } else if (phase===0 || phase===7) {
      pulse('air',1800,450,0.33,0.20);
      pulse('triangle',phase===0?105:240,phase===0?280:68,0.27,0.095);
    } else if (phase===4) {
      pulse('triangle',196,620,0.31,0.064);
      pulse('air',460,2100,0.31,0.13);
    } else {
      pulse('sine',phase===8?108:255,44,0.15,0.16);
      pulse('air',2300,320,0.09,0.22);
      pulse('sine',840,610,0.053,0.04,0.017);
    }
  }
  return { unlock, play };
}

export function createPitDirector() {
  const cam = new THREE.PerspectiveCamera(41,1,0.035,2200);
  const aim = new THREE.Vector3();
  const audio = pitSound();
  const byId = id => document.getElementById(id);
  const previewButton = byId('btn-pit-preview');
  const overlay = byId('pit-service');
  const cancel = byId('pit-close');
  let focus, freeCam, showCam, shot, lastCar, lastPhase = -1, clock = 0, previewCar = null;
  function preference(id, label) {
    const btn = byId(id);
    let value = true;
    try { value = localStorage.getItem(id) !== 'off'; } catch {}
    function paint() {
      btn.setAttribute('aria-pressed',String(value));
      btn.textContent = label + (value ? ' · 开' : ' · 关');
    }
    btn.onclick = () => {
      value = !value;
      try { localStorage.setItem(id,value?'on':'off'); } catch {}
      if (id==='pit-sound' && value) audio.unlock();
      paint();
    };
    paint();
    return () => value;
  }
  const cinematic = preference('pit-cam','换胎镜头');
  const sound = preference('pit-sound','机械音效');
  function unlock() { if (sound()) audio.unlock(); }
  function stop() {
    if (previewCar !== null) sleepAudio();
    previewCar = null;
    lastCar = null;
    overlay.hidden = true;
    document.body.classList.remove('pit-filming','pit-preview');
  }
  cancel.onclick = stop;
  return {
    get previewCar() { return previewCar; },
    stop, unlock,
    preview(index) {
      unlock();
      clock = -0.34;
      previewCar = index;
      document.body.classList.add('pit-preview');
    },
    begin(dt, state, cars) {
      shot = null;
      focus = state.focusCar;
      const racing = state.mode !== 'garage';
      if (previewButton.disabled !== racing) previewButton.disabled = racing;
      if (previewCar !== null) {
        clock += dt*0.32;
        if (clock >= 2.42 || !cars[previewCar] || focus !== previewCar) stop();
      }
      freeCam = state.camMode === 4;
      showCam = cinematic() && !freeCam;
    },
    service(index, bay, car, preview) {
      const elapsed = preview ? Math.max(0,clock) : car.pitDuration-car.pitRemaining;
      const extra = preview ? 0 : Math.max(0,car.pitDuration-2);
      const adjusting = elapsed >= 1.59 && elapsed < 1.59+extra;
      const t = Math.min(2,elapsed < 1.59 ? elapsed : Math.max(1.59,elapsed-extra));
      const setup = car.getNextPitSetup();
      const from = car.getWheelType();
      const to = setup?.enabled && compounds[setup.wheel] ? setup.wheel : from;
      const frame = { t, elapsed, adjusting, bay, from, to, preview, car };
      if (index === focus) shot = frame;
      return frame;
    },
    camera(normal) {
      if (!shot) {
        if (lastCar) stop();
        return normal;
      }
      const { t, elapsed, adjusting, bay, from, to, preview, car } = shot;
      let phase = 0;
      while (phase+1 < phases.length && t>=phases[phase+1][0]) phase++;
      if (lastCar !== car) lastPhase = -1;
      lastCar = car;
      if (phase!==lastPhase && elapsed>0) {
        if (sound()) {
          const attenuation = freeCam && !preview ? distanceGain(normal.position, bay.position) : 1;
          audio.play(phase, attenuation);
        }
        lastPhase = phase;
      }
      const filming = preview || showCam;
      document.body.classList.toggle('pit-filming',filming);
      overlay.hidden = !filming;
      if (!filming) return normal;
      cancel.hidden = !preview;
      byId('pit-label').textContent = preview ? '预演  ×0.32' : 'PIT STOP';
      byId('pit-stage').textContent = adjusting ? '车辆调校' :
        !car.detachable && phase>=3 && phase<=5 ? '封闭换胎' : phases[phase][1];
      byId('pit-clock').textContent = Math.min(elapsed,preview?2:car.pitDuration).toFixed(2)+' s';
      for (const [id, type] of [['pit-from',from],['pit-to',to]]) {
        byId(id).textContent = compounds[type].letter;
        byId(id).style.color = '#'+compounds[type].color.toString(16);
      }
      const total = preview ? 2 : car.pitDuration;
      byId('pit-meter').style.transform = 'scaleX('+Math.min(1,elapsed/total)+')';
      const aspect = normal.aspect;
      const arc = THREE.MathUtils.smoothstep(t,0,2);
      const push = Math.sin(arc*Math.PI);
      cam.aspect = aspect;
      cam.fov = 41-1.4*push;
      cam.updateProjectionMatrix();
      aim.set(0,0.68+push*0.1,0).applyQuaternion(bay.quaternion).add(bay.position);
      cam.position.set(3.15-1.85*arc,1.75-0.5*push,-5.24)
        .multiplyScalar(Math.max(1,1.63/aspect)).applyQuaternion(bay.quaternion).add(aim);
      cam.up.set(0,1,0).applyQuaternion(bay.quaternion);
      cam.lookAt(aim);
      return cam;
    },
  };
}
