import * as THREE from 'three';
import { GLTFLoader } from '../studio/vendor/loader.js';

const slot = (x, z) => (x < 0 ? 2 : 0) + (z > 0 ? 1 : 0);

// Studio atlases may merge independent wheels into a single triangle soup.
// Weld positions for connectivity only. Keep the original UVs and hard edges.
function splitAtlas(geometry) {
  const pos = geometry.attributes.position;
  if (geometry.index || pos.count % 3) return null;
  const parent = Int32Array.from({length: pos.count / 3}, (_, i) => i);
  function root(i) {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  }
  const vertex = new THREE.Vector3();
  const seen = new Map();
  for (let i = 0; i < pos.count; i++) {
    vertex.fromBufferAttribute(pos, i).multiplyScalar(1e4).round();
    const key = vertex.x + ',' + vertex.y + ',' + vertex.z;
    const face = Math.floor(i / 3);
    if (seen.has(key)) parent[root(face)] = root(seen.get(key));
    else seen.set(key, face);
  }
  const pieces = new Map();
  for (let i = 0; i < pos.count; i++) {
    const id = root(Math.floor(i / 3));
    if (!pieces.has(id)) pieces.set(id, { box: new THREE.Box3(), ids: [] });
    const piece = pieces.get(id);
    piece.ids.push(i);
    piece.box.expandByPoint(vertex.fromBufferAttribute(pos, i));
  }
  const tires = Array(4).fill(null);
  for (const piece of pieces.values()) {
    const {x, y, z} = piece.box.getSize(new THREE.Vector3());
    const mid = piece.mid = piece.box.getCenter(new THREE.Vector3());
    piece.key = slot(mid.x, mid.z);
    if (piece.box.min.y < 0.045 && Math.abs(mid.x) > 0.45 && Math.abs(mid.z) > 0.32 &&
        y > 0.3 && y < 0.9 && Math.abs(x / y - 1) < 0.13 && z < 0.48 && z > 0.05) {
      if (tires[piece.key]) return null;
      tires[piece.key] = piece;
    }
  }
  if (tires.includes(null)) return null;
  const groups = [[], [], [], [], []];
  for (const piece of pieces.values()) {
    const tire = tires[piece.key];
    const onWheel = tire.box.clone().expandByScalar(0.025).containsBox(piece.box);
    const target = groups[onWheel ? piece.key : 4];
    for (const id of piece.ids) target.push(id);
  }
  if (!groups[4].length) return null;
  return groups.map((ids, i) => {
    const partGeo = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(geometry.attributes)) {
      const dest = new THREE.BufferAttribute(new attr.array.constructor(ids.length * attr.itemSize),
        attr.itemSize, attr.normalized);
      ids.forEach((src, j) => dest.copyAt(j, attr, src));
      partGeo.setAttribute(name, dest);
    }
    return { geometry: partGeo, part: i === 4 ? 'atlas' : 'tire' };
  });
}

// Turn the studio export into a reusable, metre-scale template. Bake the
// authoring transform below the rigid body, whose pose changes every frame.
async function readVehicle(buffer,format) {
  if(format==='obj'){
    const {OBJLoader}=await import('../studio/vendor/obj.js');
    return new OBJLoader().parse(new TextDecoder().decode(buffer));
  }
  const view=new DataView(buffer);
  const binary=buffer.byteLength>=20&&view.getUint32(0,true)===0x46546c67;
  const json=JSON.parse(new TextDecoder().decode(binary?new Uint8Array(buffer,20,view.getUint32(12,true)):buffer));
  for(const entry of [...json.buffers||[],...json.images||[]]){
    if(entry.uri&&!entry.uri.startsWith('data:'))throw Error('请把贴图和网格打包为单个 GLB');
  }
  if(json.accessors?.some(a=>a.count>1500000))throw Error('网格过大，请先减面');
  const manager = new THREE.LoadingManager();
  const loader=new GLTFLoader(manager);
  let decoder;
  if(json.extensionsUsed?.includes('EXT_meshopt_compression')){
    const {MeshoptDecoder}=await import('../studio/vendor/meshdec.js');
    loader.setMeshoptDecoder(MeshoptDecoder);
  }
  if(json.extensionsUsed?.includes('KHR_draco_mesh_compression')){
    const {DRACOLoader}=await import('../studio/vendor/draco.js');
    decoder=new DRACOLoader(manager).setDecoderConfig({type:'js'});
    decoder._loadLibrary=async()=> {
      const response=await fetch(new URL('../studio/vendor/decoder.js',import.meta.url));
      if(!response.ok)throw Error('Draco 解码器加载失败');
      return response.text();
    };
    loader.setDRACOLoader(decoder);
  }
  manager.setURLModifier(url => {
    if (!/^(blob:|data:)/.test(url)) throw new Error('只支持内嵌资源');
    return url;
  });
  try{return (await loader.parseAsync(buffer,'')).scene}
  finally{decoder?.dispose()}
}

export async function prepareFacetCar(buffer,{format='glb',flip=false,up='auto',legacy=false}={}) {
  const scene=await readVehicle(buffer,format);
  let triangles=0,meshes=0;
  scene.traverseVisible(o=>{
    if(!o.isMesh)return;
    if(o.isSkinnedMesh||o.isInstancedMesh)throw Error('请先将骨骼或实例转为静态网格');
    triangles+=(o.geometry.index||o.geometry.attributes.position).count/3;
    meshes++;
  });
  if(!triangles)throw Error('没有找到车辆网格');
  if(!legacy&&(triangles>300000||meshes>1200))throw Error('请精简到 30 万三角面、1200 个网格以内');
  const initial=new THREE.Box3().setFromObject(scene,true).getSize(new THREE.Vector3());
  if(up==='z'||(up==='auto'&&initial.y>Math.max(initial.z,initial.x)))scene.rotateOnWorldAxis(new THREE.Vector3(1,0,0),-Math.PI/2);
  const upright=new THREE.Box3().setFromObject(scene,true).getSize(new THREE.Vector3());
  if(upright.z>upright.x)scene.rotateOnWorldAxis(new THREE.Vector3(0,1,0),Math.PI/2);
  if(flip)scene.rotateOnWorldAxis(new THREE.Vector3(0,1,0),Math.PI);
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
  function addPart(node, geometry, part) {
    geometry.computeBoundingBox();
    const mesh = new THREE.Mesh(geometry, node.material);
    mesh.name = node.name;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData = { part, facetShared: true };
    body.add(mesh);
    const bounds = geometry.boundingBox;
    const mid = bounds.getCenter(new THREE.Vector3());
    const dim = bounds.getSize(new THREE.Vector3());
    const key = slot(mid.x, mid.z);
    if (part==='body'&&Math.abs(dim.x/dim.y-1)<.08&&dim.z>.065&&dim.z<.46&&dim.y>.29&&bounds.min.y<.025)mesh.userData.part='tire';
    if (mesh.userData.part === 'tire' && Math.abs(mid.x) > 0.45 && Math.abs(mid.z) > 0.25 &&
        bounds.min.y < 0.06 && dim.y > 0.24 && dim.y < 1 && dim.x < 1 && dim.z<.6 && Math.abs(dim.x/dim.y-1)<.24 &&
        (!axles[key] || axles[key].radius < dim.y / 2)) {
      axles[key] = { mid, radius: dim.y / 2, width: dim.z };
    }
    const pos = geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      if (pos.getY(i) < 0.045 && Math.abs(z) > 0.32 && Math.abs(x) > 0.52) {
        contact[slot(x, z)].push([x, z]);
      }
    }
  }
  scene.updateMatrixWorld(true);
  scene.traverseVisible(node => {
    if (!node.isMesh) return;
    const geometry = node.geometry.clone().applyMatrix4(
      new THREE.Matrix4().multiplyMatrices(fit, node.matrixWorld));
    const name=node.name+' '+(node.material.name||'')+' '+(node.parent?.name||'');
    const type=node.userData.part||(/wheel|tyre|tire|轮胎/i.test(name)?'tire':/rim|hubcap|轮毂/i.test(name)?'rim':'body');
    const parts=(type==='atlas'||meshes===1)&&triangles<100000&&splitAtlas(geometry.index?geometry.toNonIndexed():geometry);
    if (parts) parts.forEach(p => addPart(node, p.geometry, p.part));
    else addPart(node, geometry, type);
  });

  // Keep connected bodywork intact. Only detach a complete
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
  if (!body.children.length) throw Error("缺少车身网格");
  const mounts = contact.map((points, i) => {
    if (rolling) return axles[i].mid.clone().setY(0);
    const median = k => points.sort((a,b) => a[k]-b[k])[points.length >> 1][k];
    return points.length ? new THREE.Vector3(median(0), 0, median(1))
      : new THREE.Vector3(i < 2 ? 0.96 : -0.96, 0, i % 2 ? 0.58 : -0.58);
  });
  // Imported wheels may include a protruding rim, or share one mesh with
  // the body. Measure the outer surface in the sidewall annulus, excluding
  // the arch and hub. This affects only the ink, not the suspension mounts.
  const bandOffsets = mounts.map((mount,i) => {
    const radius = rolling ? axles[i].radius : 0.29;
    const side = Math.sign(mount.z);
    let face = 0;
    for (const mesh of (rolling ? wheels[i] : body).children) {
      const pos = mesh.geometry.attributes.position;
      for (let j=0;j<pos.count;j++) {
        const dx = pos.getX(j)-mount.x;
        const dy = pos.getY(j)-(rolling ? axles[i].mid.y : radius);
        const d2 = (dx*dx+dy*dy)/(radius*radius);
        if (d2<0.56 || d2>0.97) continue;
        face = Math.max(face,side*(pos.getZ(j)-mount.z));
      }
    }
    return face>0.015 ? face : (rolling ? axles[i].width/2 : 0.12);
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
    hull, mounts, rolling, triangles,
    instantiate() {
      return { body: body.clone(), bandOffsets, wheels: wheels.map(w => w.clone()),
        widths: axles.map(a => rolling ? a.width : 0.24),
        radii: axles.map(a => rolling ? a.radius : 0) };
    },
    dispose() {
      const textures = new Set();
      hull.traverse(node => {
        if (!node.isMesh) return;
        node.geometry.dispose();
        for(const material of [node.material].flat()){
          for(const value of Object.values(material)) if(value?.isTexture)textures.add(value);
          material.dispose();
        }
      });
      for (const tex of textures) { tex.dispose(); tex.image?.close?.(); }
    },
  };
}
