// Run with await import('./tests/shadowCache.mjs') on the game page.
// Independent context. Compare every packed depth texel against Three's
// full shadow pass, including when an object vacates its previous footprint.
import * as THREE from 'three';
import { installSunCache } from '../src/shadowCache.js?v=257';

const renderer = new THREE.WebGLRenderer();
renderer.setSize(64,64,false);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
camera.position.z = 10;
const sun = new THREE.DirectionalLight();
sun.position.set(2,8,4);
sun.castShadow = true;
const shadow = sun.shadow, size = 256;
shadow.mapSize.set(size,size);
const group = new THREE.Group(), train = new THREE.Group();
const mat = new THREE.MeshBasicMaterial(), geo = new THREE.BoxGeometry();
function box(parent,x,y) {
  const m = new THREE.Mesh(geo,mat);
  m.position.set(x,y,0);
  m.castShadow = true;
  parent.add(m);
  return m;
}
scene.add(group,sun,sun.target);
const building = box(group,0,0), car = box(scene,-2,1);
group.add(train);
box(train,1,.25);
const track = {group, shadowLayout:{movers:[train]}};
const sm = renderer.shadowMap;
sm.enabled = true;
sm.autoUpdate = false;
sm.type = THREE.PCFSoftShadowMap;
const full = sm.render;
installSunCache(renderer,scene,sun,()=>track);
const fast = sm.render;
let cached = null, reference = null, count = 0;
building.onBeforeShadow = ()=>count++;
const a = new Uint8Array(size*size*4), b = new Uint8Array(a.length);
function run(pass,rt,buffer) {
  shadow.map = rt;
  sm.render = pass;
  sm.needsUpdate = true;
  renderer.render(scene,camera);
  renderer.readRenderTargetPixels(shadow.map,0,0,size,size,buffer);
  return shadow.map;
}
export const results = [];
function check(name,rebuild=false) {
  count = 0;
  cached = run(fast,cached,a);
  if (count !== Number(rebuild)) throw Error('Unexpected static draw: '+name);
  reference = run(full,reference,b);
  if (renderer.getContext().getError() || a.some((v,i)=>v!==b[i])) throw Error(name);
  results.push(name);
}
try {
  check('populate',true);
  car.position.x = 0;
  train.position.x = -2;
  check('overlap');
  car.position.x = 3;
  car.scale.set(1.1,.6,.7);
  car.rotation.y = .63;
  check('move');
  car.visible = false;
  check('remove');
  building.position.x = 1;
  track.shadowLayout = {movers:[train]};
  check('new layout',true);
  track.servicing = true;
  check('service',true);
  track.servicing = false;
  check('restore',true);
  check('settled');
} finally {
  cached?.dispose();
  reference?.dispose();
  geo.dispose();
  mat.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
}
