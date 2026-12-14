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
 * Builds a sleek Lamborghini-style supercar with TRUE FLUSH CURVED C-BEVELS (ExtrudeGeometry bevelSegments=5)
 * — real shaved rounded chamfers along every body edge, zero protruding pipes!
 */
export function createSupercarVisual(isGhost = false) {
  const group = new THREE.Group();

  // True Automotive Mirror-Gloss Clearcoat Paint (high-contrast liquid mirror reflection!)
  const paintMat = isGhost
    ? new THREE.MeshStandardMaterial({
        color: 0x3b82f6,
        transparent: true,
        opacity: 0.34,
        roughness: 0.2,
        depthWrite: false,
      })
    : new THREE.MeshPhysicalMaterial({
        color: 0xc80e0c,           // 深邃高饱和超跑红底漆
        roughness: 0.07,
        metalness: 0.32,
        clearcoat: 1.0,
        clearcoatRoughness: 0.008,
        ior: 1.8,
        reflectivity: 1.0,
        envMapIntensity: 2.6,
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
      });

  // 1. Main Wedge Supercar Lower Shell — ExtrudeGeometry with 5-segment flush curved C-bevel!
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(1.72, -0.06);  // Sharp pointed supercar nose splitter
  bodyShape.lineTo(1.42,  0.08);  // Front nose bevel
  bodyShape.lineTo(0.76,  0.25);  // Rising wedge hood
  bodyShape.lineTo(-0.76, 0.35);  // Shoulder beltline
  bodyShape.lineTo(-1.58, 0.36);  // Aggressive rear deck
  bodyShape.lineTo(-1.54, -0.08); // Rear diffuser lip
  bodyShape.lineTo(1.48,  -0.14); // Flat underbody
  bodyShape.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: 1.18,
    bevelEnabled: true,
    bevelThickness: 0.13, // 真正的削角弧面 C 面厚度
    bevelSize: 0.075,     // 真正把尖锐转折削成圆弧倒角
    bevelSegments: 5,     // 5 段顺滑圆弧 C 面，自然捕获精致车模高光带
    curveSegments: 12,
  });
  bodyGeo.translate(0, 0, -0.59);
  bodyGeo.computeVertexNormals();
  const bodyMesh = new THREE.Mesh(bodyGeo, paintMat);

  // 2. Sculpted Cockpit Canopy (Glasshouse) — flush 5-segment curved C-bevel!
  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(0.82,  0.22); // Windshield base
  cabinShape.lineTo(0.08,  0.65); // Sleek raked windshield peak
  cabinShape.lineTo(-0.56, 0.62); // Roofline
  cabinShape.lineTo(-1.26, 0.34); // Fastback rear glass
  cabinShape.lineTo(-0.80, 0.24);
  cabinShape.closePath();

  const cabinGeo = new THREE.ExtrudeGeometry(cabinShape, {
    depth: 0.72,
    bevelEnabled: true,
    bevelThickness: 0.16,
    bevelSize: 0.06,
    bevelSegments: 5,
    curveSegments: 12,
  });
  cabinGeo.translate(0, 0, -0.36);
  cabinGeo.computeVertexNormals();
  const cabinMesh = new THREE.Mesh(cabinGeo, glassMat);

  // 3. Sleek Roof Paint Cap (integrates roof panel into glasshouse)
  const roofShape = new THREE.Shape();
  roofShape.moveTo(0.14,  0.60);
  roofShape.lineTo(0.04,  0.67);
  roofShape.lineTo(-0.56, 0.64);
  roofShape.lineTo(-0.68, 0.54);
  roofShape.closePath();

  const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
    depth: 0.64,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.035,
    bevelSegments: 4,
  });
  roofGeo.translate(0, 0, -0.32);
  roofGeo.computeVertexNormals();
  const roofMesh = new THREE.Mesh(roofGeo, paintMat);

  // 4. Carbon Rear Diffuser & Lower Side Skirts (also with subtle flush C-bevel)
  const diffShape = new THREE.Shape();
  diffShape.moveTo(-1.10, -0.15);
  diffShape.lineTo(-1.60, -0.10);
  diffShape.lineTo(-1.62,  0.28);
  diffShape.lineTo(-1.28,  0.28);
  diffShape.closePath();

  const diffGeo = new THREE.ExtrudeGeometry(diffShape, {
    depth: 1.12,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.03,
    bevelSegments: 3,
  });
  diffGeo.translate(0, 0, -0.56);
  diffGeo.computeVertexNormals();
  const diffMesh = new THREE.Mesh(diffGeo, carbonMat);

  if (!isGhost) {
    bodyMesh.castShadow = true; bodyMesh.receiveShadow = true;
    cabinMesh.castShadow = true;
    roofMesh.castShadow = true;
    diffMesh.castShadow = true;
  }

  group.add(bodyMesh, cabinMesh, roofMesh, diffMesh);

  // Glowing Y-Blade LED Taillights
  if (!isGhost) {
    const ledMat = new THREE.MeshStandardMaterial({
      color: 0xff3b24,
      emissive: 0xff2a14,
      emissiveIntensity: 2.4,
      roughness: 0.2,
    });
    const ledGeo = new THREE.BoxGeometry(0.05, 0.07, 0.42);
    const ledL = new THREE.Mesh(ledGeo, ledMat);
    ledL.position.set(-1.65, 0.21, -0.38);
    const ledR = new THREE.Mesh(ledGeo, ledMat);
    ledR.position.set(-1.65, 0.21, 0.38);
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
