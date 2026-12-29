import * as THREE from 'three';
import { EXTERNAL_HARDPOINTS, EXTERNAL_MATERIALS, springCells, cellToLocalCenter } from './workbenchData.js?v=244';

/**
 * Builds an authentic 3D mesh for any Phase 3 custom fabricated external part.
 * Shared identically by the 3D Engineering Workbench (src/workbench.js) and the live Race Car (src/car.js)
 * for 100% WYSIWYG fabrication!
 */
export function buildExternalPartMesh(ext, options = {}) {
  const hp = EXTERNAL_HARDPOINTS[ext?.mountId];
  if (!hp) return null;
  const matSpec = EXTERNAL_MATERIALS[ext.material] || EXTERNAL_MATERIALS.carbon;
  const root = new THREE.Group();
  root.position.set(ext.x ?? hp.pos[0], ext.y ?? hp.pos[1], ext.z ?? hp.pos[2]);
  root.userData.mountId = ext.mountId;
  root.userData.extType = ext.type;

  const aluMat = new THREE.MeshPhysicalMaterial({ color: 0xd5dbe4, metalness: 0.9, roughness: 0.22 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x20252e, metalness: 0.72, roughness: 0.34 });

  if (ext.type === 'spring_paddle') {
    const side = hp.side || 1;
    const isPC = ext.material === 'pc';
    const bladeMat = new THREE.MeshPhysicalMaterial({
      color: matSpec.colorHex,
      metalness: isPC ? 0.05 : ext.material === 'ptfe' ? 0.08 : 0.42,
      roughness: isPC ? 0.12 : ext.material === 'ptfe' ? 0.24 : 0.28,
      transparent: isPC,
      opacity: isPC ? 0.72 : 1.0,
      clearcoat: 0.85,
    });

    // External hinge knuckle
    const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.13, 12), aluMat);
    root.add(hinge);

    // Coiled brass torsion spring indicator
    const spring = new THREE.Mesh(
      new THREE.TorusGeometry(0.042, 0.008, 8, 16),
      new THREE.MeshStandardMaterial({ color: 0xd9a841, metalness: 0.9, roughness: 0.2 })
    );
    spring.rotation.x = Math.PI * 0.5;
    spring.position.y = 0.04;
    root.add(spring);

    // Sculpted pivoting blade (swings outward around hinge on overtake impulse!)
    const pivot = new THREE.Group();
    const len = ext.length || 0.58;
    const shape=new THREE.Shape();
    const h=(ext.height||.115)/2, tip=h*(ext.tip||1);
    shape.moveTo(-len/2,-tip);
    shape.lineTo(len/2,-h);
    shape.lineTo(len/2,h);
    shape.lineTo(-len/2,tip);
    shape.closePath();
    const panel=new THREE.ExtrudeGeometry(shape,{depth:.018,bevelSegments:2,bevelThickness:.003,bevelSize:.003});
    panel.translate(0,0,-.009);
    const blade=new THREE.Mesh(panel,bladeMat);
    blade.position.set(-len * 0.48, 0, side * 0.022);
    blade.castShadow = true;
    pivot.add(blade);

    // Subtle resting/preview swing angle on Workbench if requested
    const previewRad = options.previewOpen ? ((ext.angleDeg || 32) * Math.PI) / 180 + .05 : 0.05;
    pivot.rotation.y = side * previewRad;
    root.add(pivot);
    root.userData.paddlePivot = pivot;
    root.userData.side = side;

    // Internal spring-housing box inside the chassis bay (visually showing the real space trade-off!)
    if (options.showSpringHousing && typeof hp.bayCells === 'function') {
      const cells = springCells(ext);
      const boxMat = new THREE.MeshPhysicalMaterial({
        color: 0x334155,
        metalness: 0.65,
        roughness: 0.35,
      });
      const coilMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.85, roughness: 0.2 });
      for (const [cx, cy, cz] of cells) {
        const local = cellToLocalCenter(cx, cy, cz);
        const hBox = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.125, 0.22), boxMat);
        hBox.position.set(local.x*options.fit.x-root.position.x, local.y-root.position.y, local.z*options.fit.z-root.position.z);
        const cCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.135, 14), coilMat);
        cCyl.position.copy(hBox.position);
        root.add(hBox, cCyl);
      }
    }
  } else if (ext.type === 'guide_roller') {
    const side = hp.side || 1;
    const outDist = 0.055 + ((ext.offsetMm || 1.5) / 22.1);

    // Machined carbon FRP outrigger stay
    const stay = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.022, outDist + 0.08), darkMetal);
    stay.position.set(0, -0.01, side * (outDist * 0.5));
    root.add(stay);

    // Tilted roller assembly (visibly pitched by exact downthrustDeg!)
    const tiltGroup = new THREE.Group();
    tiltGroup.position.set(0, 0.02, side * outDist);
    // Positive downthrust tilts the top of the roller backward (around Z axis) so wall contact pushes nose DOWN!
    tiltGroup.rotation.z = ((ext.downthrustDeg || 0) * Math.PI) / 180;

    if (ext.material === 'ptfe') {
      // Sleek ultra-light PTFE Teflon corner slide shoe
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.06, 0.045),
        new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.18, metalness: 0.05, clearcoat: 0.6 })
      );
      pad.castShadow = true;
      tiltGroup.add(pad);
    } else {
      const r = ext.material === 'ring19' ? 0.115 : 0.088;
      const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.11, 10), aluMat);
      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r, 0.036, 22),
        new THREE.MeshPhysicalMaterial({
          color: matSpec.colorHex,
          metalness: ext.material === 'alu13' ? 0.92 : 0.25,
          roughness: ext.material === 'alu13' ? 0.16 : 0.35,
          clearcoat: 0.6,
        })
      );
      disc.castShadow = true;
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.36, r * 0.36, 0.044, 14), darkMetal);
      tiltGroup.add(screw, disc, hub);
      root.userData.rollerSpinMesh = disc;
    }
    root.add(tiltGroup);
  } else if (ext.type === 'aero_blade') {
    const isPC = ext.material === 'pc';
    const isFront = ext.mountId === 'front_lip';
    const span = ext.span || 0.95;
    const chord = ext.chord || 0.30;
    const aoaRad = ((ext.aoaDeg ?? 12) * Math.PI) / 180;

    const foilMat = new THREE.MeshPhysicalMaterial({
      color: matSpec.colorHex,
      metalness: isPC ? 0.06 : 0.45,
      roughness: isPC ? 0.10 : 0.24,
      transparent: isPC,
      opacity: isPC ? 0.64 : 1.0,
      clearcoat: 0.95,
    });

    // Twin swan-neck / splitter mounting struts
    if (!isFront) {
      const strutGeo = new THREE.BoxGeometry(0.06, 0.18, 0.022);
      const sL = new THREE.Mesh(strutGeo, darkMetal);
      sL.position.set(0.02, -0.08, -span * 0.30);
      const sR = sL.clone();
      sR.position.z = span * 0.30;
      root.add(sL, sR);
    }

    // Bent aero wing foil rotated directly by exact AoA!
    const foilPivot = new THREE.Group();
    foilPivot.position.set(0, isFront ? 0.0 : 0.02, 0);
    // Positive AoA tilts leading edge down / trailing edge up (around Z axis) -> real downforce!
    foilPivot.rotation.z = -aoaRad;

    const foil = new THREE.Mesh(new THREE.BoxGeometry(chord, 0.018, span), foilMat);
    foil.castShadow = true;
    foilPivot.add(foil);

    // Side endplates
    const epGeo = new THREE.BoxGeometry(chord * 1.12, 0.085, 0.016);
    const epL = new THREE.Mesh(epGeo, darkMetal);
    epL.position.set(0, 0.015, -span * 0.5);
    const epR = epL.clone();
    epR.position.z = span * 0.5;
    foilPivot.add(epL, epR);

    root.add(foilPivot);
  } else if (ext.type === 'under_magnet') {
    const count = ext.count || 2;
    const drop = Math.max(0, (4.0 - (ext.gapMm || 2.0)) * 0.012);
    const magMat = new THREE.MeshPhysicalMaterial({
      color: 0xe2e8f0,
      metalness: 0.96,
      roughness: 0.10,
      clearcoat: 0.6,
    });
    const carrier = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.02, 0.34), darkMetal);
    carrier.position.y = -drop * 0.5;
    root.add(carrier);
    for (let i = 0; i < count; i++) {
      const ox = count === 1 ? 0 : (i / (count - 1) - 0.5) * 0.52;
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.032, 20), magMat);
      disc.position.set(ox, -0.02 - drop, 0);
      root.add(disc);
    }
  } else if (ext.type === 'slope_brake') {
    const w = ext.width || 0.85;
    const drop = Math.max(0, (3.5 - (ext.gapMm || 2.0)) * 0.014);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.02, w + 0.08), darkMetal);
    const sponge = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.042, w),
      new THREE.MeshStandardMaterial({ color: matSpec.colorHex, roughness: 0.94, metalness: 0.02 })
    );
    sponge.position.set(0, -0.028 - drop, 0);
    root.add(plate, sponge);
  }

  return root;
}
