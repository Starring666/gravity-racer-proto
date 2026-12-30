// Import from the game page. The same GLB must work from the preset and
// the file picker, with independent tyres in each vehicle instance.
import {prepareFacetCar} from '../src/facetCar.js?v=230';
import * as THREE from 'three';
import RAPIER from 'rapier3d';
import {buildRapierCar} from '../src/car.js?v=265';
const V=THREE.Vector3,frame={pos:new V(),T:new V(1,0,0),U:new V(0,1,0),R:new V(0,0,1)};
const loads={};
const file=await (await fetch(new URL('../assets/w11.glb',import.meta.url))).arrayBuffer();
const model=await prepareFacetCar(file);
const flipped=await prepareFacetCar(file,{flip:true});
try{
  const a=model.instantiate(),b=model.instantiate();
  if(!model.rolling||a.wheels.some(w=>!w.children.length)||a.radii.some(r=>!(r>.18&&r<.22)))
    throw Error('W11 wheel fit');
  if(a.widths[0]>=a.widths[2]||a.widths[0]!==flipped.instantiate().widths[2])
    throw Error('W11 front/rear alignment');
  a.wheels[0].rotateZ(.6);
  if(b.wheels[0].rotation.z!==0)throw Error('Shared wheel transform');
  for(const wheel of ['ceramic','standard','monster']){
    const cfg={wheel,mods:['doors'],weightMass:3,comX:0,comY:.05,comZ:0};
    const world=new RAPIER.World({x:0,y:-42,z:0});
    const cars=[false,true].map(windTunnel=>buildRapierCar(cfg,frame,new THREE.Scene(),world,RAPIER,0,
      {carIdx:0,facetCar:model,model:'f40',windTunnel}));
    try{
      const [race,stand]=cars;
      const floor=stand.rootGroup.children[0].getWorldPosition(new V()).y;
      for(const wheelMesh of stand.wheelMeshes){
        const box=new THREE.Box3().setFromObject(wheelMesh,true);
        if(Math.abs(box.min.y)>1e-4||Math.abs(box.min.y-floor)>1e-4)throw Error('W11 ride height '+wheel);
      }
      const v=120/3.6,live=race.measureAero(v),test=stand.measureAero(v);
      if(!(test.area>0&&Math.abs(live.dragK-.6125*test.area*test.cd)<1e-8))throw Error('Aero mismatch '+wheel);
      if(!(live.down>0&&Math.abs(live.down-test.down)<1e-6))throw Error('Native W11 loads');
      loads[wheel]=+(live.dragK*v*v).toFixed(3);
      stand.tunnelDoors[0].set(1);
      if(stand.measureAero(v).dragK<=live.dragK)throw Error('Missing door drag');
      stand.tunnelDoors[0].set(0);
      if(stand.measureAero(v).dragK!==live.dragK)throw Error('Stale door drag');
    }finally{cars.forEach(car=>car.dispose());world.free()}
  }
  if(new Set(Object.values(loads)).size!==1)throw Error("Same W11 wheels changed drag "+JSON.stringify(loads));
}finally{model.dispose();flipped.dispose()}
const encode=s=>new TextEncoder().encode(s).buffer;
const merged=await prepareFacetCar(encode('v 0 0 0\nv 1 0 4\nv 0 1 0\nv 2 0 0\nf 1 2 3\nf 2 3 4\n'),{format:'obj'});
if(merged.rolling||merged.triangles!==2)throw Error('OBJ fallback');
merged.dispose();
const external=encode(JSON.stringify({asset:{version:'2.0'},buffers:[{uri:'missing.bin'}]}));
let rejected=false;
try{await prepareFacetCar(external)}catch{rejected=true}
if(!rejected)throw Error('External resources should be rejected');
export const results={loads,triangles:model.triangles,rolling:model.rolling};
