import * as THREE from 'three';
import { WHEELS, MODS } from './parts.js';

/**
 * Helper to create a flat-shaded angular BufferGeometry from a list of triangle/quad vertex arrays
 */
function buildFacetedGeometry(faces) {
  const pos = [];
  for (const f of faces) {
    if (f.length === 3) {
      pos.push(...f[0], ...f[1], ...f[2]);
    } else if (f.length === 4) {
      pos.push(...f[0], ...f[1], ...f[2], ...f[0], ...f[2], ...f[3]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Watertight Multi-Material Polyhedral C-Beveler (零缝隙多材质真倒角算法):
 * Processes ALL car faces (paint + glass + carbon) together in one unified topology,
 * ensures every face normal points outward, and bridges EVERY shared edge (including paint↔glass↔carbon)
 * with a fine, flush, curved C-bevel — 100% watertight with ZERO gaps!
 */
function buildUnifiedBeveledCar(taggedFaces, bevelWidth = 0.022) {
  // 3 separate geometry buckets: 0 = paint, 1 = glass, 2 = carbon
  const buckets = [
    { pos: [], norm: [] },
    { pos: [], norm: [] },
    { pos: [], norm: [] },
  ];

  const pushTri = (matIdx, p0, p1, p2, n0, n1, n2) => {
    const b = buckets[matIdx];
    b.pos.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    b.norm.push(n0.x, n0.y, n0.z, n1.x, n1.y, n1.z, n2.x, n2.y, n2.z);
  };

  const pushOrientedQuad = (matIdx, p0, p1, p2, p3, n0, n1, n2, n3, refN) => {
    const e1 = new THREE.Vector3().subVectors(p1, p0);
    const e2 = new THREE.Vector3().subVectors(p2, p0);
    const faceN = new THREE.Vector3().crossVectors(e1, e2);
    if (faceN.dot(refN) >= 0) {
      pushTri(matIdx, p0, p1, p2, n0, n1, n2);
      pushTri(matIdx, p0, p2, p3, n0, n2, n3);
    } else {
      pushTri(matIdx, p0, p2, p1, n0, n2, n1);
      pushTri(matIdx, p0, p3, p2, n0, n3, n2);
    }
  };

  const vKey = (arr) => `${Math.round(arr[0] * 1000)},${Math.round(arr[1] * 1000)},${Math.round(arr[2] * 1000)}`;
  const interiorCenter = new THREE.Vector3(0, 0.08, 0);

  const edgeMap = new Map();
  const vertexCorners = new Map();

  // 1. Compute guaranteed outward face normals & inset every face slightly
  for (let fi = 0; fi < taggedFaces.length; fi++) {
    const { verts: f, matIdx } = taggedFaces[fi];
    const pts = f.map((a) => new THREE.Vector3(a[0], a[1], a[2]));
    const center = new THREE.Vector3();
    for (const p of pts) center.add(p);
    center.divideScalar(pts.length);

    const e1 = new THREE.Vector3().subVectors(pts[1], pts[0]);
    const e2 = new THREE.Vector3().subVectors(pts[2], pts[0]);
    const n = new THREE.Vector3().crossVectors(e1, e2).normalize();
    // Guarantee outward normal relative to car interior so adjacent bevels NEVER cancel!
    if (n.dot(center.clone().sub(interiorCenter)) < 0) n.negate();

    const insetPts = pts.map((p) => {
      const toC = new THREE.Vector3().subVectors(center, p);
      const d = toC.length();
      const shift = Math.min(bevelWidth, d * 0.20);
      return p.clone().addScaledVector(toC.normalize(), shift);
    });

    // Emit inset flat face with guaranteed outward winding
    for (let i = 1; i < insetPts.length - 1; i++) {
      const triN = new THREE.Vector3()
        .subVectors(insetPts[i], insetPts[0])
        .cross(new THREE.Vector3().subVectors(insetPts[i + 1], insetPts[0]));
      if (triN.dot(n) >= 0) {
        pushTri(matIdx, insetPts[0], insetPts[i], insetPts[i + 1], n, n, n);
      } else {
        pushTri(matIdx, insetPts[0], insetPts[i + 1], insetPts[i], n, n, n);
      }
    }

    for (let i = 0; i < f.length; i++) {
      const k = vKey(f[i]);
      if (!vertexCorners.has(k)) vertexCorners.set(k, []);
      vertexCorners.get(k).push({ pt: insetPts[i], n, matIdx });

      const next = (i + 1) % f.length;
      const kA = k;
      const kB = vKey(f[next]);
      const pairKey = kA < kB ? `${kA}|${kB}` : `${kB}|${kA}`;
      if (!edgeMap.has(pairKey)) edgeMap.set(pairKey, []);
      edgeMap.get(pairKey).push({ kA, kB, pA: insetPts[i], pB: insetPts[next], n, matIdx });
    }
  }

  // 2. Bridge EVERY shared edge with a TRUE G1-continuous CAD Tangent Circular Arc Fillet!
  // Curvature & radius R are computed dynamically from the exact dihedral angle theta = acos(n0·n1) between the two faces,
  // guaranteeing P(0)=a0, P(1)=a1 with exact tangent continuity (NEVER sunken in!)
  const ARC_SEGS = 4;
  for (const list of edgeMap.values()) {
    if (list.length !== 2) continue;
    const e0 = list[0];
    const e1 = list[1];
    const a0 = e0.pA, b0 = e0.pB;
    const sameDir = e0.kA === e1.kA;
    const a1 = sameDir ? e1.pA : e1.pB;
    const b1 = sameDir ? e1.pB : e1.pA;

    const n0 = e0.n, n1 = e1.n;
    const nMid = new THREE.Vector3().addVectors(n0, n1);
    if (nMid.lengthSq() < 1e-4) nMid.copy(n0);
    else nMid.normalize();

    const cosTheta = THREE.MathUtils.clamp(n0.dot(n1), -0.999, 0.999);
    const theta = Math.acos(cosTheta);

    // Helper: sample exact tangent circular arc point & normal at u in [0, 1] between pStart and pEnd
    const sampleArc = (pStart, pEnd, u) => {
      const chordVec = new THREE.Vector3().subVectors(pEnd, pStart);
      const chordLen = chordVec.length();
      if (theta < 0.04 || chordLen < 1e-5) {
        return {
          pt: new THREE.Vector3().lerpVectors(pStart, pEnd, u),
          n: new THREE.Vector3().lerpVectors(n0, n1, u).normalize(),
        };
      }
      const halfT = theta * 0.5;
      const R = chordLen / (2 * Math.sin(halfT));
      const tDir = chordVec.divideScalar(chordLen);
      const chordMid = new THREE.Vector3().addVectors(pStart, pEnd).multiplyScalar(0.5);
      // Circle center O sits at chordMid - nMid * R * cos(theta/2)
      const O = chordMid.clone().addScaledVector(nMid, -R * Math.cos(halfT));
      const ang = (u - 0.5) * theta;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const pt = O.clone().addScaledVector(nMid, R * ca).addScaledVector(tDir, R * sa);
      const n = new THREE.Vector3().addScaledVector(nMid, ca).addScaledVector(tDir, sa).normalize();
      return { pt, n };
    };

    for (let s = 0; s < ARC_SEGS; s++) {
      const u0 = s / ARC_SEGS;
      const u1 = (s + 1) / ARC_SEGS;
      const A0 = sampleArc(a0, a1, u0);
      const A1 = sampleArc(a0, a1, u1);
      const B0 = sampleArc(b0, b1, u0);
      const B1 = sampleArc(b0, b1, u1);
      const matIdx = s < ARC_SEGS / 2 ? e0.matIdx : e1.matIdx;
      pushOrientedQuad(matIdx, A0.pt, B0.pt, B1.pt, A1.pt, A0.n, B0.n, B1.n, A1.n, nMid);
    }
  }

  // 3. Watertight corner caps at every vertex where 3+ faces meet
  for (const corners of vertexCorners.values()) {
    if (corners.length < 3) continue;
    const avgN = new THREE.Vector3();
    const avgP = new THREE.Vector3();
    for (const c of corners) {
      avgN.add(c.n);
      avgP.add(c.pt);
    }
    if (avgN.lengthSq() < 1e-4) continue;
    avgN.normalize();
    avgP.divideScalar(corners.length);

    const ref = Math.abs(avgN.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const tanX = new THREE.Vector3().crossVectors(ref, avgN).normalize();
    const tanY = new THREE.Vector3().crossVectors(avgN, tanX).normalize();

    const sorted = corners
      .map((c) => {
        const d = new THREE.Vector3().subVectors(c.pt, avgP);
        return { ...c, ang: Math.atan2(d.dot(tanY), d.dot(tanX)) };
      })
      .sort((a, b) => a.ang - b.ang);

    const capMat = sorted[0].matIdx;
    for (let i = 1; i < sorted.length - 1; i++) {
      const triN = new THREE.Vector3()
        .subVectors(sorted[i].pt, sorted[0].pt)
        .cross(new THREE.Vector3().subVectors(sorted[i + 1].pt, sorted[0].pt));
      if (triN.dot(avgN) >= 0) {
        pushTri(capMat, sorted[0].pt, sorted[i].pt, sorted[i + 1].pt, sorted[0].n, sorted[i].n, sorted[i + 1].n);
      } else {
        pushTri(capMat, sorted[0].pt, sorted[i + 1].pt, sorted[i].pt, sorted[0].n, sorted[i + 1].n, sorted[i].n);
      }
    }
  }

  return buckets.map((b) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
    return geo;
  });
}

/**
 * Builds the EXACT original faceted Lamborghini-style supercar,
 * with delicate flush curved C-bevels shaved cleanly along every face-to-face edge!
 */
export function createSupercarVisual(isGhost = false) {
  const group = new THREE.Group();

  const V = {
    noseTip:  [ 1.78, -0.08,  0.00],
    noseL:    [ 1.48, -0.06, -0.58],
    noseR:    [ 1.48, -0.06,  0.58],
    hoodMid:  [ 0.85,  0.22,  0.00],
    fendFL:   [ 0.78,  0.24, -0.74],
    fendFR:   [ 0.78,  0.24,  0.74],
    skirtFL:  [ 0.82, -0.16, -0.72],
    skirtFR:  [ 0.82, -0.16,  0.72],
    windTopL: [ 0.08,  0.64, -0.44],
    windTopR: [ 0.08,  0.64,  0.44],
    roofMid:  [-0.22,  0.68,  0.00],
    roofRL:   [-0.62,  0.58, -0.42],
    roofRR:   [-0.62,  0.58,  0.42],
    hipL:     [-0.78,  0.34, -0.78],
    hipR:     [-0.78,  0.34,  0.78],
    skirtRL:  [-0.92, -0.16, -0.74],
    skirtRR:  [-0.92, -0.16,  0.74],
    tailTopL: [-1.58,  0.36, -0.66],
    tailTopR: [-1.58,  0.36,  0.66],
    tailMid:  [-1.66,  0.32,  0.00],
    tailBotL: [-1.54, -0.12, -0.62],
    tailBotR: [-1.54, -0.12,  0.62],
    diffMid:  [-1.60, -0.15,  0.00],
  };

  const paintFaces = [
    [V.noseTip, V.noseL, V.hoodMid],
    [V.noseTip, V.hoodMid, V.noseR],
    [V.noseL, V.fendFL, V.hoodMid],
    [V.noseR, V.hoodMid, V.fendFR],
    [V.noseL, V.skirtFL, V.fendFL],
    [V.noseR, V.fendFR, V.skirtFR],
    [V.windTopL, V.roofRL, V.roofMid],
    [V.windTopR, V.roofMid, V.roofRR],
    [V.windTopL, V.roofMid, V.windTopR],
    [V.fendFL, V.skirtFL, V.skirtRL, V.hipL],
    [V.fendFR, V.hipR, V.skirtRR, V.skirtFR],
    [V.hipL, V.tailTopL, V.roofRL],
    [V.hipR, V.roofRR, V.tailTopR],
    [V.hipL, V.skirtRL, V.tailBotL, V.tailTopL],
    [V.hipR, V.tailTopR, V.tailBotR, V.skirtRR],
  ];

  const glassFaces = [
    [V.hoodMid, V.fendFL, V.windTopL],
    [V.hoodMid, V.windTopR, V.fendFR],
    [V.hoodMid, V.windTopL, V.windTopR],
    [V.fendFL, V.hipL, V.windTopL],
    [V.windTopL, V.hipL, V.roofRL],
    [V.fendFR, V.windTopR, V.hipR],
    [V.windTopR, V.roofRR, V.hipR],
  ];

  const carbonFaces = [
    [V.roofRL, V.tailTopL, V.tailMid, V.roofMid],
    [V.roofRR, V.roofMid, V.tailMid, V.tailTopR],
    [V.tailTopL, V.tailBotL, V.diffMid, V.tailMid],
    [V.tailTopR, V.tailMid, V.diffMid, V.tailBotR],
    [V.skirtFL, V.skirtFR, V.skirtRR, V.skirtRL],
  ];

  const paintMat = isGhost
    ? new THREE.MeshStandardMaterial({
        color: 0x3b82f6,
        transparent: true,
        opacity: 0.34,
        roughness: 0.2,
        depthWrite: false,
      })
    : new THREE.MeshPhysicalMaterial({
        color: 0xc80e0c,
        roughness: 0.07,
        metalness: 0.32,
        clearcoat: 1.0,
        clearcoatRoughness: 0.008,
        ior: 1.8,
        reflectivity: 1.0,
        envMapIntensity: 2.6,
        side: THREE.DoubleSide,
      });

  const glassMat = isGhost
    ? paintMat
    : new THREE.MeshPhysicalMaterial({
        color: 0x050912,
        roughness: 0.02,
        metalness: 0.25,
        clearcoat: 1.0,
        clearcoatRoughness: 0.005,
        envMapIntensity: 3.0,
        side: THREE.DoubleSide,
      });

  const carbonMat = isGhost
    ? paintMat
    : new THREE.MeshPhysicalMaterial({
        color: 0x161920,
        roughness: 0.16,
        metalness: 0.45,
        clearcoat: 0.9,
        clearcoatRoughness: 0.03,
        envMapIntensity: 1.8,
        side: THREE.DoubleSide,
      });

  // 统一拓扑零缝隙细倒角（车漆 + 玻璃 + 碳纤共享边全部无缝桥接！）
  let paintGeo, glassGeo, carbonGeo;
  if (isGhost) {
    paintGeo = buildFacetedGeometry(paintFaces);
    glassGeo = buildFacetedGeometry(glassFaces);
    carbonGeo = buildFacetedGeometry(carbonFaces);
  } else {
    const allTagged = [
      ...paintFaces.map((verts) => ({ verts, matIdx: 0 })),
      ...glassFaces.map((verts) => ({ verts, matIdx: 1 })),
      ...carbonFaces.map((verts) => ({ verts, matIdx: 2 })),
    ];
    [paintGeo, glassGeo, carbonGeo] = buildUnifiedBeveledCar(allTagged, 0.022);
  }

  const paintMesh = new THREE.Mesh(paintGeo, paintMat);
  const glassMesh = new THREE.Mesh(glassGeo, glassMat);
  const carbonMesh = new THREE.Mesh(carbonGeo, carbonMat);

  if (!isGhost) {
    paintMesh.castShadow = true;
    paintMesh.receiveShadow = true;
    glassMesh.castShadow = true;
    carbonMesh.castShadow = true;
  }

  group.add(paintMesh, glassMesh, carbonMesh);

  // Glowing Y-Blade LED Taillights
  if (!isGhost) {
    const ledMat = new THREE.MeshStandardMaterial({
      color: 0xff3b24,
      emissive: 0xff2a14,
      emissiveIntensity: 2.4,
      roughness: 0.2,
    });
    const ledGeo = new THREE.BoxGeometry(0.06, 0.08, 0.42);
    const ledL = new THREE.Mesh(ledGeo, ledMat);
    ledL.position.set(-1.60, 0.21, -0.39);
    const ledR = new THREE.Mesh(ledGeo, ledMat);
    ledR.position.set(-1.60, 0.21, 0.39);
    group.add(ledL, ledR);
  }

  return { group, paintMat, carbonMat };
}

/**
 * Builds the full 6-DOF Rapier3D Rigid-Body Car with:
 * - Continuous Collision Detection (CCD)
 * - Arbitrary 3D Center-of-Mass (X, Y, Z) movable weight block
 * - 4-Wheel Independent Raycast Suspension
 * - 48-Segment Perfectly Round 3D Wheels
 */
export function buildRapierCar(config, startFrame, scene, world, RAPIER, trackColliderHandle) {
  const wheelSpec = WHEELS[config.wheel] || WHEELS.standard;
  const modSpec = MODS[config.mod] || MODS.none;

  const isSoap = !!modSpec.soapSlide;
  // 低摩擦光滑碰撞体：车轮抓地力由四轮射线悬架独立计算，车身碰撞体只负责护栏滑擦，绝不死卡！
  const chassisFriction = isSoap ? 0.002 : 0.045;
  const rideH = wheelSpec.radius + wheelSpec.restLen * 0.85 + 0.18;

  // Initial world pose aligned to starting ramp frame (T, U, R)
  const startPos = startFrame.pos.clone().addScaledVector(startFrame.U, rideH);
  const rotMat = new THREE.Matrix4().makeBasis(startFrame.T, startFrame.U, startFrame.R);
  const startQuat = new THREE.Quaternion().setFromRotationMatrix(rotMat);

  // 6-DOF Dynamic RigidBody with CCD enabled (prevents high-speed tunneling through Hot Wheels rails!)
  const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(startPos.x, startPos.y, startPos.z)
    .setRotation({ x: startQuat.x, y: startQuat.y, z: startQuat.z, w: startQuat.w })
    .setCcdEnabled(true)
    .setLinearDamping(0.0)
    .setAngularDamping(0.35);

  const body = world.createRigidBody(bodyDesc);

  // Smooth Rounded-Corner Chassis Collider (zero restitution so it hugs guardrails instead of bouncing!)
  const mainCol = world.createCollider(
    RAPIER.ColliderDesc.roundCuboid(1.26, 0.12, 0.48, 0.18)
      .setTranslation(0.02, 0.04, 0)
      .setMass(3.6)
      .setFriction(chassisFriction)
      .setRestitution(0.0),
    body
  );

  // Rounded Roof/Cabin Collider
  const cabinCol = world.createCollider(
    RAPIER.ColliderDesc.roundCuboid(0.46, 0.12, 0.34, 0.12)
      .setTranslation(-0.18, 0.44, 0)
      .setMass(0.8)
      .setFriction(chassisFriction)
      .setRestitution(0.0),
    body
  );

  // Movable 3D Weight Block Collider (shifts TRUE 3D Center-of-Mass & Inertia Tensor in X, Y, Z!)
  let weightCol = null;
  if (config.weightMass > 0.05) {
    weightCol = world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.15, 0.12, 0.15)
        .setTranslation(config.comX, config.comY, config.comZ)
        .setMass(config.weightMass)
        .setFriction(chassisFriction)
        .setRestitution(0.05),
      body
    );
  }

  // Extra Mod Mass Collider (especially Melting Ice!)
  let iceCol = null;
  if (modSpec.extraMass > 0.05) {
    iceCol = world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.22, 0.18, 0.22)
        .setTranslation(-0.35, 0.52, 0)
        .setMass(modSpec.extraMass)
        .setFriction(chassisFriction),
      body
    );
  }

  // --- THREE.JS VISUALS ---
  const { group: rootGroup, paintMat, carbonMat } = createSupercarVisual(false);
  const modVisuals = {};

  // Visible Gold Weight Prism at exact 3D (comX, comY, comZ)
  if (config.weightMass > 0.05) {
    const s = 0.55 + (config.weightMass / 6.0) * 0.65;
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xe8b93c,
      roughness: 0.18,
      metalness: 0.92,
      envMapIntensity: 1.6,
    });
    const prism = new THREE.Mesh(new THREE.OctahedronGeometry(0.22 * s, 0), goldMat);
    prism.scale.set(1.3, 0.85, 1.0);
    prism.position.set(config.comX, Math.max(0.22, config.comY + 0.35), config.comZ);
    prism.castShadow = true;
    rootGroup.add(prism);
  }

  // Special Mod Visuals
  if (config.mod === 'spoiler') {
    const pylonGeo = new THREE.BoxGeometry(0.14, 0.44, 0.07);
    for (const side of [-0.34, 0.34]) {
      const p = new THREE.Mesh(pylonGeo, carbonMat);
      p.position.set(-1.32, 0.52, side);
      p.rotation.z = 0.28;
      rootGroup.add(p);
    }
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 1.68), paintMat);
    wing.position.set(-1.46, 0.76, 0);
    wing.rotation.z = 0.14;
    wing.castShadow = true;
    rootGroup.add(wing);
  } else if (config.mod === 'ice') {
    const iceMat = new THREE.MeshPhysicalMaterial({
      color: 0x8be2ff,
      roughness: 0.08,
      metalness: 0.0,
      transmission: 0.65,
      transparent: true,
      opacity: 0.78,
      clearcoat: 1.0,
    });
    const iceMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), iceMat);
    iceMesh.position.set(-0.42, 0.86, 0);
    iceMesh.castShadow = true;
    rootGroup.add(iceMesh);
    modVisuals.iceMesh = iceMesh;
  } else if (config.mod === 'spring') {
    const springMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.25, metalness: 0.75 });
    const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.52, 16), springMat);
    piston.rotation.z = Math.PI / 2;
    piston.position.set(-1.76, 0.10, 0);
    rootGroup.add(piston);
    modVisuals.piston = piston;
  } else if (config.mod === 'soap') {
    const soapMat = new THREE.MeshPhysicalMaterial({
      color: 0x5eead4,
      roughness: 0.05,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.75,
    });
    const plate = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.08, 1.38), soapMat);
    plate.position.set(0, -0.18, 0);
    rootGroup.add(plate);
  } else if (config.mod === 'magnet') {
    const magMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.3, metalness: 0.6 });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.10, 0.9), magMat);
    bar.position.set(0, -0.19, 0);
    rootGroup.add(bar);
  }

  scene.add(rootGroup);

  // --- 4 Perfectly Round 48-Segment 3D Wheels ---
  const wheelMeshes = [];
  const wheelAnchors = [
    new THREE.Vector3( 0.98, -0.04, -0.68), // FL
    new THREE.Vector3( 0.98, -0.04,  0.68), // FR
    new THREE.Vector3(-0.98, -0.04, -0.68), // RL
    new THREE.Vector3(-0.98, -0.04,  0.68), // RR
  ];

  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.42, metalness: 0.05 });
  const rimMat = new THREE.MeshStandardMaterial({
    color: wheelSpec.rimColor,
    roughness: 0.18,
    metalness: 0.88,
    envMapIntensity: 1.6,
  });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0x16181d, roughness: 0.3, metalness: 0.7 });

  // 48-segment perfectly round tire with curved C-bevel shoulders (LatheGeometry!)
  const r = wheelSpec.radius;
  const hw = wheelSpec.width * 0.5;
  const cBev = Math.min(0.055, hw * 0.35);
  const tireProfile = [
    new THREE.Vector2(r * 0.56, -hw),
    new THREE.Vector2(r - cBev, -hw),
    new THREE.Vector2(r - cBev * 0.3, -hw + cBev * 0.25),
    new THREE.Vector2(r, -hw + cBev),
    new THREE.Vector2(r,  hw - cBev),
    new THREE.Vector2(r - cBev * 0.3,  hw - cBev * 0.25),
    new THREE.Vector2(r - cBev,  hw),
    new THREE.Vector2(r * 0.56,  hw),
  ];
  const roundedTireGeo = new THREE.LatheGeometry(tireProfile, 48);
  roundedTireGeo.rotateX(Math.PI / 2);

  for (let i = 0; i < 4; i++) {
    const wGroup = new THREE.Group();
    const tire = new THREE.Mesh(roundedTireGeo, tireMat);
    tire.castShadow = true;
    tire.receiveShadow = true;
    wGroup.add(tire);

    const rimGeo = new THREE.CylinderGeometry(wheelSpec.radius * 0.62, wheelSpec.radius * 0.62, wheelSpec.width + 0.012, 48);
    rimGeo.rotateX(Math.PI / 2);
    wGroup.add(new THREE.Mesh(rimGeo, rimMat));

    const hubGeo = new THREE.CylinderGeometry(wheelSpec.radius * 0.22, wheelSpec.radius * 0.22, wheelSpec.width + 0.022, 24);
    hubGeo.rotateX(Math.PI / 2);
    wGroup.add(new THREE.Mesh(hubGeo, hubMat));

    scene.add(wGroup);
    wheelMeshes.push(wGroup);
  }

  const wheelState = [
    { dist: wheelSpec.restLen, smoothDist: wheelSpec.restLen, grounded: false },
    { dist: wheelSpec.restLen, smoothDist: wheelSpec.restLen, grounded: false },
    { dist: wheelSpec.restLen, smoothDist: wheelSpec.restLen, grounded: false },
    { dist: wheelSpec.restLen, smoothDist: wheelSpec.restLen, grounded: false },
  ];
  let wheelSpin = 0;

  // Sub-frame interpolation state (eliminates fixed-timestep micro-jitter completely!)
  const prevPos = startPos.clone();
  const prevQuat = startQuat.clone();
  const currPos = startPos.clone();
  const currQuat = startQuat.clone();
  const interpPos = startPos.clone();
  const interpQuat = startQuat.clone();

  function capturePrevPose() {
    const t = body.translation();
    const r = body.rotation();
    prevPos.set(t.x, t.y, t.z);
    prevQuat.set(r.x, r.y, r.z, r.w);
  }

  function captureCurrPose() {
    const t = body.translation();
    const r = body.rotation();
    currPos.set(t.x, t.y, t.z);
    currQuat.set(r.x, r.y, r.z, r.w);
  }

  // Reusable scratch vectors (zero GC churn per frame)
  const qThree = new THREE.Quaternion();
  const pThree = new THREE.Vector3();
  const vLin = new THREE.Vector3();
  const vAng = new THREE.Vector3();
  const fwdW = new THREE.Vector3();
  const upW = new THREE.Vector3();
  const rightW = new THREE.Vector3();
  const anchorW = new THREE.Vector3();
  const contactW = new THREE.Vector3();
  const rVec = new THREE.Vector3();
  const ptVel = new THREE.Vector3();
  const hitN = new THREE.Vector3();
  const fwdProj = new THREE.Vector3();
  const rightProj = new THREE.Vector3();
  const totalForce = new THREE.Vector3();

  function syncPose(alpha = 1.0) {
    interpPos.lerpVectors(prevPos, currPos, alpha);
    interpQuat.slerpQuaternions(prevQuat, currQuat, alpha);

    rootGroup.position.copy(interpPos);
    rootGroup.quaternion.copy(interpQuat);

    upW.set(0, 1, 0).applyQuaternion(interpQuat);

    for (let i = 0; i < 4; i++) {
      wheelState[i].smoothDist += (wheelState[i].dist - wheelState[i].smoothDist) * 0.45;
      anchorW.copy(wheelAnchors[i]).applyQuaternion(interpQuat).add(interpPos);
      wheelMeshes[i].position.copy(anchorW).addScaledVector(upW, -wheelState[i].smoothDist);
      wheelMeshes[i].quaternion.copy(interpQuat);
      wheelMeshes[i].rotateZ(-wheelSpin);
    }
  }

  /**
   * 4-Wheel Independent Raycast Suspension + Aerodynamics + AAA Smooth Analytical Wall-Slide
   */
  function applyForces(dt, raceTime, springFiredRef, trackFrame, trackHalfWidth) {
    // CRITICAL in Rapier3D: addForce / addForceAtPoint persist across steps unless reset each tick!
    body.resetForces(true);
    body.resetTorques(true);

    const t = body.translation();
    const r = body.rotation();
    const lv = body.linvel();
    const av = body.angvel();

    pThree.set(t.x, t.y, t.z);
    qThree.set(r.x, r.y, r.z, r.w);
    vLin.set(lv.x, lv.y, lv.z);
    vAng.set(av.x, av.y, av.z);

    fwdW.set(1, 0, 0).applyQuaternion(qThree);
    upW.set(0, 1, 0).applyQuaternion(qThree);
    rightW.set(0, 0, 1).applyQuaternion(qThree);

    const mass = body.mass();
    const speed = vLin.length();
    const downDir = { x: -upW.x, y: -upW.y, z: -upW.z };
    const maxRay = wheelSpec.restLen + wheelSpec.radius;

    // 1. Melting Ice Mass Update
    let iceRemain = 1;
    if (config.mod === 'ice' && iceCol) {
      iceRemain = Math.max(0, 1 - raceTime / modSpec.meltSec);
      const newIceMass = Math.max(0.05, modSpec.extraMass * iceRemain);
      iceCol.setMass(newIceMass);
      if (modVisuals.iceMesh) {
        const sc = Math.max(0.02, Math.cbrt(iceRemain));
        modVisuals.iceMesh.scale.set(sc, sc, sc);
        modVisuals.iceMesh.visible = iceRemain > 0.03;
      }
    }

    // 2. Timed Spring Booster
    if (config.mod === 'spring' && !springFiredRef.fired && raceTime >= modSpec.triggerSec) {
      springFiredRef.fired = true;
      body.applyImpulse(
        {
          x: fwdW.x * modSpec.boostImpulse,
          y: fwdW.y * modSpec.boostImpulse,
          z: fwdW.z * modSpec.boostImpulse,
        },
        true
      );
      if (modVisuals.piston) modVisuals.piston.position.x = -2.18;
    }

    // 3. Four-Wheel Independent Raycast Suspension!
    let groundedCount = 0;
    const comW = body.worldCom();
    const comVec = new THREE.Vector3(comW.x, comW.y, comW.z);
    const excludeDynFlag = RAPIER.QueryFilterFlags ? RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC : 4;

    for (let i = 0; i < 4; i++) {
      anchorW.copy(wheelAnchors[i]).applyQuaternion(qThree).add(pThree);
      const ray = new RAPIER.Ray({ x: anchorW.x, y: anchorW.y, z: anchorW.z }, downDir);
      // solid=false + EXCLUDE_DYNAMIC guarantees wheel rays ONLY hit the fixed 3D track trimesh!
      const hit = world.castRayAndGetNormal(ray, maxRay, false, excludeDynFlag);

      const toi = hit ? (hit.timeOfImpact !== undefined ? hit.timeOfImpact : hit.toi) : Infinity;
      const isTrack = hit && (!trackColliderHandle || !hit.collider || hit.collider.handle === trackColliderHandle);
      if (isTrack && toi > 0.02 && toi <= maxRay) {
        hitN.set(hit.normal.x, hit.normal.y, hit.normal.z).normalize();
        // Only treat surfaces facing upward relative to the car as drivable road (prevents wall/underside kick!)
        if (hitN.dot(upW) < 0.35) {
          wheelState[i].grounded = false;
          wheelState[i].dist = wheelSpec.restLen;
          continue;
        }

        groundedCount++;
        wheelState[i].grounded = true;
        wheelState[i].dist = Math.max(0.04, toi - wheelSpec.radius);

        const compression = maxRay - toi;

        // Exact 3D contact point & point velocity (v_lin + omega × r)
        contactW.copy(anchorW).addScaledVector(upW, -toi);
        rVec.copy(contactW).sub(comVec);
        ptVel.copy(vAng).cross(rVec).add(vLin);

        const vn = ptVel.dot(hitN);
        const Fn = Math.min(280, Math.max(0, wheelSpec.stiffness * compression - wheelSpec.damping * vn));

        // Apply spring-damper normal force at the strut mount (anchorW) for crisp, stable pitch & roll!
        body.addForceAtPoint(
          { x: hitN.x * Fn, y: hitN.y * Fn, z: hitN.z * Fn },
          { x: anchorW.x, y: anchorW.y, z: anchorW.z },
          true
        );

        // Project car forward & right onto road tangent plane
        fwdProj.copy(fwdW).addScaledVector(hitN, -fwdW.dot(hitN));
        if (fwdProj.lengthSq() > 1e-5) fwdProj.normalize();
        rightProj.copy(rightW).addScaledVector(hitN, -rightW.dot(hitN));
        if (rightProj.lengthSq() > 1e-5) rightProj.normalize();

        const vFwd = ptVel.dot(fwdProj);
        const vLat = ptVel.dot(rightProj);

        // 玩具硬胎真实滑动物理：车轮既能沿前向低阻滚动，也能相对地面以极低滑动阻力侧滑/甩尾，不再死抓地刹停！
        const gripMult = config.mod === 'magnet' ? 1.8 : 1.0;
        const slideMu = isSoap ? 0.015 : wheelSpec.latGrip * gripMult;
        const maxLatF = Fn * slideMu;
        const fLat = THREE.MathUtils.clamp(-vLat * 3.2 * slideMu, -maxLatF, maxLatF);
        const fRoll = Math.abs(vFwd) > 0.08 ? -Math.sign(vFwd) * wheelSpec.rollDrag * Fn : 0;

        totalForce.set(0, 0, 0)
          .addScaledVector(rightProj, fLat)
          .addScaledVector(fwdProj, fRoll);

        const gripPtX = comVec.x + (contactW.x - comVec.x) * 0.14;
        const gripPtY = comVec.y + (contactW.y - comVec.y) * 0.14;
        const gripPtZ = comVec.z + (contactW.z - comVec.z) * 0.14;

        body.addForceAtPoint(
          { x: totalForce.x, y: totalForce.y, z: totalForce.z },
          { x: gripPtX, y: gripPtY, z: gripPtZ },
          true
        );
      } else {
        wheelState[i].grounded = false;
        wheelState[i].dist = wheelSpec.restLen;
      }
    }

    if (groundedCount > 0) {
      const fwdSpeed = vLin.dot(fwdW);
      wheelSpin += (fwdSpeed / wheelSpec.radius) * dt;
    }

    // --- 真实牛顿力学四角护栏碰撞（前轮/车头先蹭到护栏 -> 在前角施加向内推力 -> 自然产生 τ = r × F 回正力矩！） ---
    let rubbingWall = 0;
    if (trackFrame && !trackFrame.isGap && trackHalfWidth) {
      const relCenter = pThree.clone().sub(trackFrame.pos);
      const heightAboveDeck = relCenter.dot(trackFrame.U);

      if (heightAboveDeck > -0.45 && heightAboveDeck < 2.2) {
        // 检测车身四个外角（左前轮、右前轮、左后轮、右后轮）相对风火轮左右护栏的真实穿透
        const cornerOffsets = [
          { x:  1.15, z: -0.74 }, // 前左
          { x:  1.15, z:  0.74 }, // 前右
          { x: -1.15, z: -0.74 }, // 后左
          { x: -1.15, z:  0.74 }, // 后右
        ];

        for (const c of cornerOffsets) {
          const cWorld = new THREE.Vector3(c.x, 0.0, c.z).applyQuaternion(qThree).add(pThree);
          const latC = cWorld.clone().sub(trackFrame.pos).dot(trackFrame.R);
          if (Math.abs(latC) > trackHalfWidth) {
            const wallSign = Math.sign(latC);
            rubbingWall = wallSign;
            const pen = Math.abs(latC) - trackHalfWidth;

            // 计算该角点的真实速度 (v_lin + omega × r)
            rVec.copy(cWorld).sub(comVec);
            ptVel.copy(vAng).cross(rVec).add(vLin);
            const vOut = ptVel.dot(trackFrame.R) * wallSign;

            // 在该触墙角点施加向内法向力（弹性 + 阻尼）：
            // 前轮先蹭到墙时，r 在质心前方，τ = r × F 会纯物理地把车头自然推回直道，绝不靠作弊改旋转！
            const wallF = Math.min(320, Math.max(0, pen * 420 + Math.max(0, vOut) * 28));
            body.addForceAtPoint(
              {
                x: -wallSign * trackFrame.R.x * wallF,
                y: -wallSign * trackFrame.R.y * wallF,
                z: -wallSign * trackFrame.R.z * wallF,
              },
              { x: cWorld.x, y: cWorld.y, z: cWorld.z },
              true
            );
          }
        }

        // 兜底硬边界：防止极高速下车身质心穿透出护栏外侧，同时保持弯道动能守恒
        const latCenter = relCenter.dot(trackFrame.R);
        const maxCenterLat = Math.max(0.06, trackHalfWidth - 0.68);
        if (Math.abs(latCenter) > maxCenterLat) {
          const wallSign = Math.sign(latCenter);
          rubbingWall = wallSign;
          const excess = Math.abs(latCenter) - maxCenterLat;
          pThree.addScaledVector(trackFrame.R, -wallSign * excess);
          body.setTranslation({ x: pThree.x, y: pThree.y, z: pThree.z }, true);

          const vT = vLin.dot(trackFrame.T);
          const vR = vLin.dot(trackFrame.R);
          const vU = vLin.dot(trackFrame.U);
          if (vR * wallSign > 0) {
            const planarSpeed = Math.hypot(Math.max(0, vT), vR);
            const wallDecel = (isSoap ? 0.0005 : wheelSpec.rollDrag) * 22.0;
            const keptSpeed = Math.max(0, planarSpeed - wallDecel * dt);
            vLin.set(0, 0, 0)
              .addScaledVector(trackFrame.T, keptSpeed)
              .addScaledVector(trackFrame.U, vU);
            body.setLinvel({ x: vLin.x, y: vLin.y, z: vLin.z }, true);
          }
        }
      }
    }

    // 4. Aerodynamic Drag (independent of mass => heavier cars punch through air faster!)
    if (speed > 0.05) {
      const cAir = 0.0055 * wheelSpec.airMult * (modSpec.airMult || 1.0);
      const fDrag = cAir * speed * speed;
      body.addForce(
        { x: (-vLin.x / speed) * fDrag, y: (-vLin.y / speed) * fDrag, z: (-vLin.z / speed) * fDrag },
        true
      );
    }

    // 5. Spoiler Downforce & Mid-Air Stabilization
    if (config.mod === 'spoiler') {
      const df = modSpec.downforce * speed * speed;
      body.addForce({ x: -upW.x * df, y: -upW.y * df, z: -upW.z * df }, true);
      if (groundedCount === 0) {
        body.setAngvel(
          {
            x: av.x * Math.max(0, 1 - modSpec.pitchStab * dt),
            y: av.y * Math.max(0, 1 - modSpec.pitchStab * dt),
            z: av.z * Math.max(0, 1 - modSpec.pitchStab * dt),
          },
          true
        );
      }
    }

    // 6. Magnet Track Attraction (casts a center ray downward to pull car toward track surface!)
    let magnetActive = false;
    if (config.mod === 'magnet') {
      const mRay = new RAPIER.Ray({ x: pThree.x, y: pThree.y, z: pThree.z }, downDir);
      const mHit = world.castRayAndGetNormal(mRay, 2.8, false, excludeDynFlag);
      if (mHit) {
        magnetActive = true;
        const mf = modSpec.magForce * mass * 0.22;
        body.addForce({ x: -mHit.normal.x * mf, y: -mHit.normal.y * mf, z: -mHit.normal.z * mf }, true);
      }
    }

    const isFlipped = upW.y < 0.2;
    return { groundedCount, isFlipped, rubbingWall, iceRemain, magnetActive, speedKmh: speed * 3.6, pos: pThree.clone(), quat: qThree.clone(), fwd: fwdW.clone(), up: upW.clone(), right: rightW.clone() };
  }

  syncPose(1.0);

  return {
    body,
    rootGroup,
    wheelMeshes,
    capturePrevPose,
    captureCurrPose,
    syncPose,
    applyForces,
    dispose() {
      scene.remove(rootGroup);
      wheelMeshes.forEach((m) => scene.remove(m));
      world.removeRigidBody(body);
    },
  };
}
