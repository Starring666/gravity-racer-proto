import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { WHEELS, MODS } from './parts.js';

export function buildCar(config, startPose, scene, world, chassisMaterial) {
  const wheelSpec = WHEELS[config.wheel] || WHEELS.standard;
  const modSpec = MODS[config.mod] || MODS.none;

  const baseMass = 4.0;
  const weightMass = config.weightMass; // 0..6 kg
  const comSlider = config.comPos;      // -1 (rear) .. +1 (front)
  const initialExtraMass = modSpec.extraMass || 0;
  const totalMass = baseMass + weightMass + initialExtraMass;

  // Chassis dimensions (forward = +X, up = +Y, right = +Z)
  const L = 2.8;
  const H = 0.52;
  const W = 1.42;

  // Weight block position in chassis-frame (before CoM shift)
  const weightInChassisX = comSlider * 1.1;

  // True Center of Mass X in chassis-frame
  // Make weight position meaningfully shift the rigid body's CoM
  const comX = totalMass > 0 ? (weightMass * weightInChassisX) / totalMass : 0;

  // Create rigid body at CoM; shift chassis box & wheels by -comX so body origin = true CoM
  const chassisBody = new CANNON.Body({
    mass: totalMass,
    material: chassisMaterial,
    angularDamping: 0.12,
    linearDamping: 0.0,
  });

  // Main chassis collision box shifted by -comX
  const chassisShape = new CANNON.Box(new CANNON.Vec3(L * 0.5, H * 0.5, W * 0.5));
  chassisBody.addShape(chassisShape, new CANNON.Vec3(-comX, 0, 0));

  // Add subtle roof/cabin collider so upside-down sliding behaves predictably
  const cabinShape = new CANNON.Box(new CANNON.Vec3(0.7, 0.24, W * 0.42));
  chassisBody.addShape(cabinShape, new CANNON.Vec3(-comX - 0.15, H * 0.5 + 0.22, 0));

  // Position chassis so the geometric center of the car starts at startPose,
  // which naturally puts a rear-weighted CoM slightly HIGHER up the starting ramp (real Pinewood Derby physics!)
  const cosP = Math.cos(startPose.pitch);
  const sinP = Math.sin(startPose.pitch);
  chassisBody.position.set(
    startPose.x + comX * cosP,
    startPose.y + comX * sinP,
    startPose.z
  );
  chassisBody.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 0, 1), startPose.pitch);

  // Create RaycastVehicle
  const vehicle = new CANNON.RaycastVehicle({
    chassisBody,
    indexRightAxis: 2,
    indexUpAxis: 1,
    indexForwardAxis: 0,
  });

  const wheelOptions = {
    radius: wheelSpec.radius,
    directionLocal: new CANNON.Vec3(0, -1, 0),
    suspensionStiffness: wheelSpec.suspensionStiffness,
    suspensionRestLength: wheelSpec.suspensionRestLength,
    frictionSlip: wheelSpec.frictionSlip,
    dampingRelaxation: wheelSpec.dampingRelaxation,
    dampingCompression: wheelSpec.dampingCompression,
    maxSuspensionForce: 100000,
    rollInfluence: 0.08,
    axleLocal: new CANNON.Vec3(0, 0, 1),
    chassisConnectionPointLocal: new CANNON.Vec3(),
    maxSuspensionTravel: 0.45,
    customSlidingRotationalSpeed: -30,
    useCustomSlidingRotationalSpeed: true,
  };

  const axleX = 0.96;
  const axleZ = W * 0.5 + wheelSpec.width * 0.48;
  const axleY = -0.1;

  const wheelPositions = [
    new CANNON.Vec3(axleX - comX, axleY, -axleZ),  // Front Left
    new CANNON.Vec3(axleX - comX, axleY, axleZ),   // Front Right
    new CANNON.Vec3(-axleX - comX, axleY, -axleZ), // Rear Left
    new CANNON.Vec3(-axleX - comX, axleY, axleZ),  // Rear Right
  ];

  wheelPositions.forEach((pos) => {
    vehicle.addWheel({
      ...wheelOptions,
      chassisConnectionPointLocal: pos.clone(),
    });
  });

  vehicle.addToWorld(world);

  // --- THREE.JS VISUALS ---
  const rootGroup = new THREE.Group();
  const visualOffset = new THREE.Group();
  visualOffset.position.set(-comX, 0, 0);
  rootGroup.add(visualOffset);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xe85d4a,
    roughness: 0.42,
    metalness: 0.06,
  });
  const cabinMat = new THREE.MeshStandardMaterial({
    color: 0x262825,
    roughness: 0.35,
  });
  const noseMat = new THREE.MeshStandardMaterial({
    color: 0xfaf7f0,
    roughness: 0.5,
  });

  // Minimalist main block
  const chassisMesh = new THREE.Mesh(new THREE.BoxGeometry(L, H, W), bodyMat);
  chassisMesh.castShadow = true;
  chassisMesh.receiveShadow = true;
  visualOffset.add(chassisMesh);

  // Minimalist nose stripe (shows front clearly)
  const noseStripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, H + 0.02, W + 0.02), noseMat);
  noseStripe.position.set(L * 0.5 - 0.24, 0, 0);
  visualOffset.add(noseStripe);

  // Minimalist cockpit block
  const cabinMesh = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.36, W * 0.72), cabinMat);
  cabinMesh.position.set(-0.18, H * 0.5 + 0.18, 0);
  cabinMesh.castShadow = true;
  visualOffset.add(cabinMesh);

  // Movable Brass/Gold Weight Block (visually shows weight & CoM!)
  let weightMesh = null;
  if (weightMass > 0.05) {
    const scale = 0.55 + (weightMass / 6.0) * 0.65;
    const wGeo = new THREE.BoxGeometry(0.52 * scale, 0.36 * scale, 0.68 * scale);
    const wMat = new THREE.MeshStandardMaterial({
      color: 0xe2b13c,
      roughness: 0.28,
      metalness: 0.65,
    });
    weightMesh = new THREE.Mesh(wGeo, wMat);
    weightMesh.position.set(weightInChassisX, H * 0.5 + 0.36 + (0.18 * scale), 0);
    weightMesh.castShadow = true;
    visualOffset.add(weightMesh);
  }

  // CoM Marker (tiny glowing pin at exact body origin = true CoM)
  const comPin = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0x2f7ae5 })
  );
  comPin.position.set(0, H * 0.5 + 0.04, W * 0.5 + 0.08);
  rootGroup.add(comPin);

  // Special Mod Visuals
  const modVisuals = {};

  if (config.mod === 'spoiler') {
    const wingMat = new THREE.MeshStandardMaterial({ color: 0x222422, roughness: 0.4 });
    const pylonGeo = new THREE.BoxGeometry(0.12, 0.46, 0.08);
    for (const s of [-0.42, 0.42]) {
      const p = new THREE.Mesh(pylonGeo, wingMat);
      p.position.set(-L * 0.5 + 0.22, H * 0.5 + 0.22, s);
      visualOffset.add(p);
    }
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.07, W + 0.24), accentWingMat());
    wing.position.set(-L * 0.5 + 0.16, H * 0.5 + 0.46, 0);
    wing.rotation.z = 0.22;
    wing.castShadow = true;
    visualOffset.add(wing);
  } else if (config.mod === 'soap') {
    const soapMat = new THREE.MeshStandardMaterial({
      color: 0x5eead4,
      roughness: 0.1,
      metalness: 0.1,
      transparent: true,
      opacity: 0.85,
    });
    const plate = new THREE.Mesh(new THREE.BoxGeometry(L + 0.12, 0.12, W + 0.12), soapMat);
    plate.position.set(0, -H * 0.5 - 0.04, 0);
    visualOffset.add(plate);
    const roofSoap = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.09, W * 0.78), soapMat);
    roofSoap.position.set(-0.18, H * 0.5 + 0.39, 0);
    visualOffset.add(roofSoap);
  } else if (config.mod === 'ice') {
    const iceMat = new THREE.MeshStandardMaterial({
      color: 0x9be7ff,
      roughness: 0.12,
      metalness: 0.05,
      transparent: true,
      opacity: 0.78,
    });
    const iceCube = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.75, 1.05), iceMat);
    iceCube.position.set(-0.2, H * 0.5 + 0.72, 0);
    iceCube.castShadow = true;
    visualOffset.add(iceCube);
    modVisuals.iceCube = iceCube;
  } else if (config.mod === 'spring') {
    const springGroup = new THREE.Group();
    const pistonMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.5 });
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.55, 12), pistonMat);
    rod.rotation.z = Math.PI / 2;
    rod.position.set(-L * 0.5 - 0.25, 0, 0);
    springGroup.add(rod);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.44, 0.65), new THREE.MeshStandardMaterial({ color: 0x262825 }));
    pad.position.set(-L * 0.5 - 0.52, 0, 0);
    springGroup.add(pad);
    visualOffset.add(springGroup);
    modVisuals.springGroup = springGroup;
  } else if (config.mod === 'magnet') {
    const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 });
    const blueMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.35 });
    const magFront = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.14, W * 0.65), redMat);
    magFront.position.set(0.35, -H * 0.5 - 0.06, 0);
    const magBack = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.14, W * 0.65), blueMat);
    magBack.position.set(-0.35, -H * 0.5 - 0.06, 0);
    visualOffset.add(magFront, magBack);
  }

  scene.add(rootGroup);

  // Wheel Meshes (Minimalist Cylinders with spoke bar so rotation is crisp & visible)
  const wheelMeshes = [];
  const tireMat = new THREE.MeshStandardMaterial({ color: wheelSpec.color, roughness: 0.72 });
  const hubMat = new THREE.MeshStandardMaterial({ color: wheelSpec.hubColor, roughness: 0.4 });

  for (let i = 0; i < 4; i++) {
    const wGroup = new THREE.Group();
    const tireGeo = new THREE.CylinderGeometry(wheelSpec.radius, wheelSpec.radius, wheelSpec.width, 20);
    tireGeo.rotateX(Math.PI / 2);
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    tire.receiveShadow = true;
    wGroup.add(tire);

    // Hubcap + spoke stripe
    const spokeGeo = new THREE.BoxGeometry(wheelSpec.radius * 1.4, 0.1, wheelSpec.width + 0.03);
    const spoke = new THREE.Mesh(spokeGeo, hubMat);
    wGroup.add(spoke);

    scene.add(wGroup);
    wheelMeshes.push(wGroup);
  }

  function syncVisuals() {
    rootGroup.position.copy(chassisBody.position);
    rootGroup.quaternion.copy(chassisBody.quaternion);

    for (let i = 0; i < vehicle.wheelInfos.length; i++) {
      vehicle.updateWheelTransform(i);
      const t = vehicle.wheelInfos[i].worldTransform;
      wheelMeshes[i].position.copy(t.position);
      wheelMeshes[i].quaternion.copy(t.quaternion);
    }
  }

  syncVisuals();

  return {
    chassisBody,
    vehicle,
    rootGroup,
    wheelMeshes,
    wheelSpec,
    modSpec,
    modVisuals,
    basePlusWeightMass: baseMass + weightMass,
    comX,
    syncVisuals,
    dispose() {
      scene.remove(rootGroup);
      wheelMeshes.forEach((m) => scene.remove(m));
      vehicle.removeFromWorld(world);
    },
  };
}

function accentWingMat() {
  return new THREE.MeshStandardMaterial({ color: 0xe85d4a, roughness: 0.4 });
}
