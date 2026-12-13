import * as THREE from 'three';
import * as CANNON from 'cannon-es';

export const TRACK_DEFS = {
  speed: {
    id: 'speed',
    name: '极速长坡',
    desc: '经典下坡冲刺，考验势能转化、重心靠后与低滚阻。',
    finishX: 185,
    startX: 3.5,
    sample(x) {
      // 0..45m: steep ramp with smooth cosine ease-out from y=28 to y=0
      if (x < 0) return 28;
      if (x <= 52) {
        const t = x / 52;
        // Steep at start, smooth transition into flat
        return 28 * Math.pow(1 - t, 1.85);
      }
      // Subtle gentle downhill grade to keep momentum alive
      return -0.015 * (x - 52);
    },
    isGap() {
      return false;
    },
  },
  jump: {
    id: 'jump',
    name: '飞跃断桥',
    desc: '高速起跳跨越断谷！重心太靠后会空中后空翻，太靠前会栽头。',
    finishX: 185,
    startX: 3.5,
    sample(x) {
      if (x < 0) return 30;
      if (x <= 46) {
        const t = x / 46;
        return 30 * Math.pow(1 - t, 1.75);
      }
      // Launch ramp kicker: x from 46 to 64 rises smoothly by +4.2m
      if (x <= 64) {
        const t = (x - 46) / 18;
        return 4.2 * (0.5 - 0.5 * Math.cos(Math.PI * t));
      }
      // Gap from 64 to 86
      // Landing down-slope from 86 to 118: starts at y=-1.5 down to y=-11
      if (x >= 86 && x <= 118) {
        const t = (x - 86) / 32;
        return -1.5 - 9.5 * (0.5 - 0.5 * Math.cos(Math.PI * t));
      }
      if (x > 118) {
        return -11 - 0.02 * (x - 118);
      }
      return -100;
    },
    isGap(x) {
      return x > 64 && x < 86;
    },
  },
  bumps: {
    id: 'bumps',
    name: '搓衣板',
    desc: '连续波浪颠簸路段！硬避震小轮会疯狂弹跳失速，大脚轮与磁力底盘大显身手。',
    finishX: 185,
    startX: 3.5,
    sample(x) {
      if (x < 0) return 29;
      let baseY;
      if (x <= 42) {
        const t = x / 42;
        baseY = 29 * Math.pow(1 - t, 1.8);
      } else {
        baseY = -0.06 * (x - 42);
      }
      // Washboard bumps between x=46 and x=150
      if (x >= 46 && x <= 150) {
        const fadeIn = Math.min(1, (x - 46) / 8);
        const fadeOut = Math.min(1, (150 - x) / 8);
        const amp = 0.58 * fadeIn * fadeOut;
        baseY += amp * Math.sin((x - 46) * 0.95);
      }
      return baseY;
    },
    isGap() {
      return false;
    },
  },
};

export function buildTrack(trackId, scene, world, groundMaterial) {
  const def = TRACK_DEFS[trackId] || TRACK_DEFS.speed;
  const group = new THREE.Group();
  const bodies = [];

  const trackWidth = 6.2;
  const deckThickness = 1.2;
  const railHeight = 0.9;
  const railThickness = 0.25;

  const deckMat = new THREE.MeshStandardMaterial({
    color: 0xe6e0d4,
    roughness: 0.85,
    metalness: 0.02,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xd5cec0,
    roughness: 0.9,
  });
  const railMat = new THREE.MeshStandardMaterial({
    color: 0xc9c1b2,
    roughness: 0.7,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xe85d4a,
    roughness: 0.5,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x262825,
    roughness: 0.6,
  });
  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0xdcd6ca,
    roughness: 0.9,
  });

  const step = trackId === 'bumps' ? 1.2 : 2.0;
  const minX = -4;
  const maxX = def.finishX + 34;

  let segIdx = 0;
  for (let x = minX; x < maxX; x += step) {
    const x1 = x;
    const x2 = x + step;
    const midX = (x1 + x2) * 0.5;
    if (def.isGap(midX) || def.isGap(x1) || def.isGap(x2)) continue;

    const y1 = def.sample(x1);
    const y2 = def.sample(x2);
    const dx = x2 - x1;
    const dy = y2 - y1;
    const segLen = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);

    const midY = (y1 + y2) * 0.5;
    // Offset box center along the inward normal so the TOP face lies exactly on (x1,y1)->(x2,y2)
    const nx = -Math.sin(angle);
    const ny = Math.cos(angle);
    const cx = midX - nx * (deckThickness * 0.5);
    const cy = midY - ny * (deckThickness * 0.5);

    const overlapLen = segLen + 0.12;

    // Visual deck
    const geo = new THREE.BoxGeometry(overlapLen, deckThickness, trackWidth);
    const mesh = new THREE.Mesh(geo, segIdx % 2 === 0 ? deckMat : stripeMat);
    mesh.position.set(cx, cy, 0);
    mesh.rotation.z = angle;
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    group.add(mesh);

    // Physics deck
    const body = new CANNON.Body({
      mass: 0,
      material: groundMaterial,
      shape: new CANNON.Box(new CANNON.Vec3(overlapLen * 0.5, deckThickness * 0.5, trackWidth * 0.5)),
    });
    body.position.set(cx, cy, 0);
    body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 0, 1), angle);
    world.addBody(body);
    bodies.push(body);

    // Side guardrails (Hot Wheels style)
    const railY = midY + ny * (railHeight * 0.5);
    const railX = midX + nx * (railHeight * 0.5);
    for (const side of [-1, 1]) {
      const rz = side * (trackWidth * 0.5 + railThickness * 0.5);
      const rGeo = new THREE.BoxGeometry(overlapLen, railHeight, railThickness);
      const rMesh = new THREE.Mesh(rGeo, railMat);
      rMesh.position.set(railX, railY, rz);
      rMesh.rotation.z = angle;
      rMesh.castShadow = true;
      rMesh.receiveShadow = true;
      group.add(rMesh);

      const rBody = new CANNON.Body({
        mass: 0,
        material: groundMaterial,
        shape: new CANNON.Box(new CANNON.Vec3(overlapLen * 0.5, railHeight * 0.5, railThickness * 0.5)),
      });
      rBody.position.set(railX, railY, rz);
      rBody.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 0, 1), angle);
      world.addBody(rBody);
      bodies.push(rBody);
    }

    // Minimalist support pillars every ~20m
    if (segIdx % (trackId === 'bumps' ? 16 : 10) === 0 && midY > -14) {
      const pillarH = Math.max(2, midY + 22);
      const pGeo = new THREE.BoxGeometry(0.9, pillarH, 0.9);
      for (const side of [-1, 1]) {
        const pMesh = new THREE.Mesh(pGeo, pillarMat);
        pMesh.position.set(midX, midY - deckThickness - pillarH * 0.5, side * (trackWidth * 0.36));
        pMesh.receiveShadow = true;
        group.add(pMesh);
      }
    }

    segIdx++;
  }

  // Start line marker
  const startY = def.sample(def.startX);
  const startLine = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.06, trackWidth - 0.2), accentMat);
  startLine.position.set(def.startX + 1.6, startY - 0.65, 0);
  group.add(startLine);

  // Finish Gate Arch
  const finX = def.finishX;
  const finY = def.sample(finX);
  const archH = 5.4;
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.55, archH, 0.55), darkMat);
    post.position.set(finX, finY + archH * 0.5, side * (trackWidth * 0.5 + 0.2));
    post.castShadow = true;
    group.add(post);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.9, trackWidth + 1.1), accentMat);
  beam.position.set(finX, finY + archH, 0);
  beam.castShadow = true;
  group.add(beam);

  // Checkered finish strip on the deck
  for (let i = 0; i < 6; i++) {
    const sq = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 0.06, trackWidth / 6),
      i % 2 === 0 ? darkMat : new THREE.MeshStandardMaterial({ color: 0xffffff })
    );
    sq.position.set(finX, finY + 0.04, -trackWidth * 0.5 + (i + 0.5) * (trackWidth / 6));
    group.add(sq);
  }

  // Distance milestone posts every 40m
  for (let mx = 40; mx < finX; mx += 40) {
    if (def.isGap(mx)) continue;
    const my = def.sample(mx);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.2, 8), accentMat);
    pole.position.set(mx, my + 1.1, -(trackWidth * 0.5 + 0.8));
    group.add(pole);
  }

  scene.add(group);

  // Compute exact start pose on the starting ramp
  const sX = def.startX;
  const sY1 = def.sample(sX - 0.5);
  const sY2 = def.sample(sX + 0.5);
  const startAngle = Math.atan2(sY2 - sY1, 1.0);
  const startPose = {
    x: sX,
    y: def.sample(sX) + 1.25,
    z: 0,
    pitch: startAngle,
  };

  return {
    def,
    group,
    bodies,
    startPose,
    dispose() {
      scene.remove(group);
      bodies.forEach((b) => world.removeBody(b));
    },
  };
}
