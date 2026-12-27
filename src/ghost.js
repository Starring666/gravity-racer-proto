import * as THREE from 'three';
import { createFerrariF40Visual } from './car.js?v=216';

const STORAGE_PREFIX = 'gravity_lab_rapier_best_v2_';
// City layouts changed in 2.10. Keep pre-rebuild replays in their own slots.
function recordKey(trackId) {
  return STORAGE_PREFIX + trackId + (trackId === 'tokyo' ? '_211' : trackId === 'vegas' ? '_210' : '');
}
const MAX_GHOST_FRAMES = 4200; // 上限 4200 帧（~210s），防止长距离多圈比赛在移动端内存无限增长
const _ghostQ0 = new THREE.Quaternion();
const _ghostQ1 = new THREE.Quaternion();

export class GhostSystem {
  constructor(scene) {
    this.scene = scene;
    this.enabled = false;
    this.recording = [];
    this.lastSampleTime = -1;
    this.bestRun = null;

    const { group } = createFerrariF40Visual(true);
    this.mesh = group;
    this.mesh.visible = false;
    this.scene.add(this.mesh);
  }

  loadBest(trackId) {
    this.bestRun = null;
    try {
      const raw = localStorage.getItem(recordKey(trackId));
      if (raw) this.bestRun = JSON.parse(raw);
    } catch {
      this.bestRun = null;
    }
    this.mesh.visible = false;
    return this.bestRun;
  }

  saveIfBest(trackId, finishTime) {
    const prevBest = this.bestRun ? this.bestRun.time : null;
    const isNewBest = prevBest === null || finishTime < prevBest;
    if (isNewBest) {
      this.bestRun = { time: finishTime, frames: this.recording };
      try {
        localStorage.setItem(recordKey(trackId), JSON.stringify(this.bestRun));
      } catch {
        // ignore storage quota
      }
    }
    return { isNewBest, prevBest };
  }

  startRecording() {
    this.recording = [];
    this.lastSampleTime = -1;
  }

  recordFrame(t, s, pos, quat) {
    if (this.recording.length >= MAX_GHOST_FRAMES) return;
    if (t - this.lastSampleTime < 0.05) return;
    this.lastSampleTime = t;
    this.recording.push([
      Number(t.toFixed(3)),
      Number(s.toFixed(2)),
      Number(pos.x.toFixed(3)),
      Number(pos.y.toFixed(3)),
      Number(pos.z.toFixed(3)),
      Number(quat.x.toFixed(4)),
      Number(quat.y.toFixed(4)),
      Number(quat.z.toFixed(4)),
      Number(quat.w.toFixed(4)),
    ]);
  }

  updatePlayback(t) {
    if (!this.enabled || !this.bestRun || !this.bestRun.frames || this.bestRun.frames.length < 2) {
      this.mesh.visible = false;
      return null;
    }

    const frames = this.bestRun.frames;
    this.mesh.visible = true;

    let idx = 0;
    while (idx < frames.length - 2 && frames[idx + 1][0] < t) idx++;
    const f0 = frames[idx];
    const f1 = frames[idx + 1];
    const alpha = Math.min(1, Math.max(0, (t - f0[0]) / Math.max(0.0001, f1[0] - f0[0])));

    const s = f0[1] + (f1[1] - f0[1]) * alpha;
    this.mesh.position.set(
      f0[2] + (f1[2] - f0[2]) * alpha,
      f0[3] + (f1[3] - f0[3]) * alpha,
      f0[4] + (f1[4] - f0[4]) * alpha
    );
    _ghostQ0.set(f0[5], f0[6], f0[7], f0[8]);
    _ghostQ1.set(f1[5], f1[6], f1[7], f1[8]);
    this.mesh.quaternion.slerpQuaternions(_ghostQ0, _ghostQ1, alpha);

    return s;
  }

  hide() {
    this.mesh.visible = false;
  }
}
