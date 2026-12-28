import {tunnelPose,panelAero} from './tunnelPose.js?v=227';
import * as THREE from 'three';
import RAPIER from 'rapier3d';
import { buildRapierCar } from './car.js?v=227';
import { MODS, WHEELS } from './parts.js?v=223';

const V = THREE.Vector3;
const frame = { pos: new V(), T: new V(1,0,0), U: new V(0,1,0), R: new V(0,0,1) };

// Render only when fitting a different setup or dragging the inspection view.
// Use the race context but never add preview meshes or colliders to the race.
export function createView(renderer) {
  const scene = new THREE.Scene();
  const world = new RAPIER.World({x:0,y:0,z:0});
  const target = new THREE.WebGLRenderTarget(1,1, { colorSpace: THREE.SRGBColorSpace, samples: 4 });
  const camera = new THREE.OrthographicCamera(-1,1,1,-1,.01,50);
  const center = new V(), size = new V();
  let vehicle,pose;
  scene.add(new THREE.HemisphereLight(0xffffff,0xaaaacc,1.05));
  function light(x,y,z,power) {
    const key = new THREE.DirectionalLight(0xffffff,power);
    key.position.set(x,y,z);
    scene.add(key);
  }
  light(4,7,-3,3.6);
  light(-3,2,4,4.2);

  // High contrast strip lights for the reflective paint.
  const studio = document.createElement('canvas');
  studio.width = 512;
  studio.height = 256;
  const ctx = studio.getContext('2d');
  ctx.fillStyle = '#22252a';
  ctx.fillRect(0,0,512,256);
  ctx.fillStyle = '#30343c';
  ctx.fillRect(0,135,512,12);
  ctx.fillStyle = 'white';
  for (const [x,y,w,h] of [[0,40,512,13],[34,72,172,14],[285,72,172,14],[29,106,12,54],[212,102,35,23],[345,118,54,6],[34,94,160,4],[0,155,512,4]]) {
    ctx.fillRect(x,y,w,h);
  }
  scene.environment = new THREE.CanvasTexture(studio);
  scene.environment.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment.colorSpace = THREE.SRGBColorSpace;
  scene.environmentIntensity = 2.5;

  function render(w,h,width,height,angle=0,pitch=0) {
    Object.assign(camera,{ left:-width/2, right:width/2, top:height/2, bottom:-height/2 });
    camera.position.setFromSphericalCoords(10,Math.PI/2-pitch, Math.PI-angle).add(center);
    camera.lookAt(center);
    camera.updateProjectionMatrix();
    const old = renderer.getRenderTarget();
    const alpha = renderer.getClearAlpha();
    const pixels = new Uint8Array(w*h*4);
    try {
      target.setSize(w,h);
      renderer.setRenderTarget(target);
      renderer.setClearAlpha(0);
      renderer.render(scene,camera);
      renderer.readRenderTargetPixels(target,0,0,w,h,pixels);
    } finally {
      renderer.setRenderTarget(old);
      renderer.setClearAlpha(alpha);
    }
    return pixels;
  }

  function display(canvas,w,h,width,height,angle,pitch) {
    const pixels = render(w,h,width,height,angle,pitch);
    canvas.width = w;
    canvas.height = h;
    const context = canvas.getContext('2d');
    const image = context.createImageData(w,h);
    for (let y=0; y<h; y++) image.data.set(pixels.subarray(y*w*4,(y+1)*w*4), (h-1-y)*w*4);
    context.putImageData(image,0,0);
    return pixels;
  }

  function fit(meta,facetCar,cfg) {
    vehicle?.dispose();
    vehicle = buildRapierCar(cfg,frame,scene,world,RAPIER,null,{...meta,facetCar,carIdx:meta.idx,windTunnel:true});
    vehicle.contactShadowMesh.visible = false;
    // Rest on the belt with all four wheels tangent to it.
    const wheels = vehicle.wheelMeshes;
    const root = vehicle.rootGroup;
    const spec = WHEELS[cfg.wheel];
    root.position.y = facetCar ? 0 : spec.radius + spec.restLen*.65 - vehicle.wheelAnchors[0].y;
    wheels.forEach((wheel,i) => {
      wheel.position.copy(vehicle.wheelAnchors[i]);
      wheel.position.y = vehicle.wheelSize(i,cfg.wheel).radius;
    });
    pose=tunnelPose(vehicle,cfg);
    return pose.controls;
  }
  function measure(cfg,canvas,values,speed) {
    const spec=WHEELS[cfg.wheel];
    pose.apply(values,speed);
    const aero=panelAero(vehicle);
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const meshBox = new THREE.Box3();
    scene.traverseVisible(node => {
      if (!node.isMesh) return;
      if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
      box.union(meshBox.copy(node.geometry.boundingBox).applyMatrix4(node.matrixWorld));
    });
    box.getSize(size);
    box.getCenter(center);
    // Game-to-model scale 1:10. Measure the occupied frontal silhouette,
    // including tyre gaps and wing openings, rather than width × height.
    const front = render(192,144,size.z,size.y,Math.PI/2);
    let filled = 0;
    for (let i=3; i<front.length; i+=4) if (front[i]>64) filled++;
    const area = size.z*size.y*.01*filled/(192*144);
    const w = 896, h = Math.max(1,Math.round(w*size.y/size.x));
    const side = display(canvas,w,h,size.x,size.y,0,0);
    const roof = new Float32Array(w);
    for (let x=0; x<w; x++) {
      for (let y=h-1; y>=0; y--) {
        if (side[(y*w+x)*4+3]>64) { roof[x]=(y+1)/h; break; }
      }
    }
    // Game estimate, not CFD. A tall blunt nose and abrupt cut-off tail
    // increase pressure drag. Use the same part multipliers as the race.
    const mean = (a,b) => roof.slice(Math.floor(a*w),Math.floor(b*w)).reduce((s,v)=>s+v,0)/((b-a)*w);
    const shape = .16 + .13*mean(0,.15) + .1*mean(.88,1) + .22*size.y/size.x;
    const cd = vehicle.getActiveMods().reduce((v,id)=>v*(MODS[id]?.airMult ?? 1),shape*spec.airMult*aero.dragMult);
    const scale = Math.min(818/size.x,285/size.y);
    const width = size.x*scale, height = size.y*scale;
    canvas.style.width = width/1774*100+'%';
    return { size:size.clone(), mass:vehicle.getMass(), width,height,roof,cd,area,down:aero.down };
  }
  function inspect(canvas,angle,pitch) {
    const w = Math.min(1100,Math.round(canvas.clientWidth*devicePixelRatio));
    if (!w || !canvas.clientHeight) return;
    const h = Math.round(w*canvas.clientHeight/canvas.clientWidth);
    const depth = Math.abs(size.x*Math.sin(angle))+Math.abs(size.z*Math.cos(angle));
    const projected = Math.abs(size.y*Math.cos(pitch))+depth*Math.abs(Math.sin(pitch));
    const width = Math.max(Math.hypot(size.x,size.z)*1.12, projected*1.16*w/h);
    display(canvas,w,h,width,width*h/w,angle,pitch);
  }
  function dispose() {
    vehicle?.dispose();
    target.dispose();
    scene.environment.dispose();
    world.free();
  }
  return {fit,measure,inspect,dispose};
}
