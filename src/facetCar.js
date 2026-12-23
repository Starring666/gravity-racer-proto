import * as THREE from 'three';
import { GLTFLoader } from '../studio/vendor/loader.js';

// Turn the studio export into a reusable, metre-scale template. Bake the
// authoring transform below the rigid body, whose pose changes every frame.
export async function prepareFacetCar(buffer) {
  const manager = new THREE.LoadingManager();
  manager.setURLModifier(url => {
    if (!/^(blob:|data:)/.test(url)) throw new Error('只支持内嵌资源');
    return url;
  });
  const { scene } = await new GLTFLoader(manager).parseAsync(buffer, '');
  const box = new THREE.Box3().setFromObject(scene, true);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  if (![...size].every(x => Number.isFinite(x) && x > 0.001) ||
      size.z > size.x || size.y > size.x) throw new Error('请检查模型的尺寸和朝向');

  // Stay within the standard grid and the narrowest single-car track.
  const scale = 3.44 / size.x;
  const fit = new THREE.Matrix4().makeScale(scale, Math.min(scale, 1.45 / size.y),
    Math.min(scale, 1.60 / size.z)).multiply(
    new THREE.Matrix4().makeTranslation(-center.x, -box.min.y, -center.z));
  const body = new THREE.Group();
  const wheels = Array.from({ length: 4 }, () => new THREE.Group());
  const axles = Array(4).fill(null);
  const contact = [[], [], [], []];
  const slot = (x, z) => (x < 0 ? 2 : 0) + (z > 0 ? 1 : 0);
  scene.updateMatrixWorld(true);
  scene.traverse(node => {
    if (!node.isMesh) return;
    const geometry = node.geometry.clone().applyMatrix4(
      new THREE.Matrix4().multiplyMatrices(fit, node.matrixWorld));
    geometry.computeBoundingBox();
    const mesh = new THREE.Mesh(geometry, node.material);
    mesh.name = node.name;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData = { part: node.userData.part, facetShared: true };
    body.add(mesh);
    const bounds = geometry.boundingBox;
    const mid = bounds.getCenter(new THREE.Vector3());
    const dim = bounds.getSize(new THREE.Vector3());
    const key = slot(mid.x, mid.z);
    if (mesh.userData.part === 'tire' && Math.abs(mid.x) > 0.45 && Math.abs(mid.z) > 0.25 &&
        bounds.min.y < 0.06 && dim.y > 0.24 && dim.y < 1 && dim.x < 1 &&
        (!axles[key] || axles[key].radius < dim.y / 2)) {
      axles[key] = { mid, radius: dim.y / 2 };
    }
    const pos = geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      if (pos.getY(i) < 0.045 && Math.abs(z) > 0.32 && Math.abs(x) > 0.52) {
        contact[slot(x, z)].push([x, z]);
      }
    }
  });

  // One-piece UV atlases keep their baked wheels. Only detach a complete
  // set of four tyres, then collect each nearby rim on its own local pivot.
  const rolling = axles.every(Boolean);
  if (rolling) {
    for (const mesh of [...body.children]) {
      if (!['tire', 'rim'].includes(mesh.userData.part) || /brakepad/i.test(mesh.name)) continue;
      const mid = mesh.geometry.boundingBox.getCenter(new THREE.Vector3());
      const key = slot(mid.x, mid.z);
      const axle = axles[key];
      if (mid.distanceTo(axle.mid) > axle.radius * 0.95) continue;
      mesh.position.copy(axle.mid).negate();
      wheels[key].add(mesh);
    }
  }
  const mounts = contact.map((points, i) => {
    if (rolling) return axles[i].mid.clone().setY(0);
    const median = k => points.sort((a,b) => a[k]-b[k])[points.length >> 1][k];
    return points.length ? new THREE.Vector3(median(0), 0, median(1))
      : new THREE.Vector3(i < 2 ? 0.96 : -0.96, 0, i % 2 ? 0.58 : -0.58);
  });
  // The profile must include the wheels even when they animate separately.
  const hull = body.clone();
  if (rolling) wheels.forEach((wheel, i) => {
    const group = wheel.clone();
    group.position.copy(axles[i].mid);
    hull.add(group);
  });
  hull.position.y = -0.16;
  return {
    hull, mounts,
    instantiate() {
      return { body: body.clone(), wheels: wheels.map(w => w.clone()),
        radii: axles.map(a => rolling ? a.radius : 0) };
    },
    dispose() {
      const textures = new Set();
      hull.traverse(node => {
        if (!node.isMesh) return;
        node.geometry.dispose();
        for (const value of Object.values(node.material)) if (value?.isTexture) textures.add(value);
        node.material.dispose();
      });
      for (const tex of textures) { tex.dispose(); tex.image?.close?.(); }
    },
  };
}
