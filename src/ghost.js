import * as THREE from 'three';

const STORAGE_PREFIX = 'gravity_lab_best_v1_';

export class GhostSystem {
  constructor(scene) {
    this.scene = scene;
    this.enabled = true;
    this.recording = [];
    this.bestRun = null; // { time, frames: [[t, x, y, z, qx, qy, qz, qw], ...] }

    // Minimalist translucent blue ghost car
    this.mesh = new THREE.Group();
    const ghostMat = new THREE.MeshStandardMaterial({
      color: 0x2f7ae5,
      transparent: true,
      opacity: 0.34,
      roughness: 0.25,
      depthWrite: false,
    });
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.52, 1.42), ghostMat);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.36, 1.02), ghostMat);
    cabin.position.set(-0.18, 0.44, 0);
    this.mesh.add(body, cabin);
    this.mesh.visible = false;
    this.scene.add(this.mesh);
  }

  loadBest(trackId) {
    this.bestRun = null;
    try {
      const raw = localStorage.getItem(STORAGE_PREFIX + trackId);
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
      this.bestRun = {
        time: finishTime,
        frames: this.recording,
      };
      try {
        localStorage.setItem(STORAGE_PREFIX + trackId, JSON.stringify(this.bestRun));
      } catch {
        // Ignore quota errors
      }
    }
    return { isNewBest, prevBest };
  }

  startRecording() {
    this.recording = [];
    this.lastSampleTime = -1;
  }

  recordFrame(t, body) {
    if (t - this.lastSampleTime < 0.05) return; // 20 Hz sampling
    this.lastSampleTime = t;
    const p = body.position;
    const q = body.quaternion;
    this.recording.push([
      Number(t.toFixed(3)),
      Number(p.x.toFixed(3)),
      Number(p.y.toFixed(3)),
      Number(p.z.toFixed(3)),
      Number(q.x.toFixed(4)),
      Number(q.y.toFixed(4)),
      Number(q.z.toFixed(4)),
      Number(q.w.toFixed(4)),
    ]);
  }

  updatePlayback(t) {
    if (!this.enabled || !this.bestRun || !this.bestRun.frames || this.bestRun.frames.length < 2) {
      this.mesh.visible = false;
      return null;
    }

    const frames = this.bestRun.frames;
    this.mesh.visible = true;

    // Find bracketing frames
    let idx = 0;
    while (idx < frames.length - 2 && frames[idx + 1][0] < t) {
      idx++;
    }
    const f0 = frames[idx];
    const f1 = frames[idx + 1];
    const span = Math.max(0.0001, f1[0] - f0[0]);
    const alpha = Math.min(1, Math.max(0, (t - f0[0]) / span));

    const x = f0[1] + (f1[1] - f0[1]) * alpha;
    const y = f0[2] + (f1[2] - f0[2]) * alpha;
    const z = f0[3] + (f1[3] - f0[3]) * alpha;

    this.mesh.position.set(x, y, z);

    const q0 = new THREE.Quaternion(f0[4], f0[5], f0[6], f0[7]);
    const q1 = new THREE.Quaternion(f1[4], f1[5], f1[6], f1[7]);
    this.mesh.quaternion.slerpQuaternions(q0, q1, alpha);

    return x;
  }

  hide() {
    this.mesh.visible = false;
  }
}
