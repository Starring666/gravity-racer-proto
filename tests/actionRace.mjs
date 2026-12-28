// Import in a running game after Rapier initialization.
import * as THREE from 'three';
import RAPIER from 'rapier3d';
import {buildRapierCar,resolveCarPairSeparation} from '../src/car.js?v=227';
import {newSheet} from '../src/sheetData.js?v=225';
import {action} from '../src/actionData.js?v=225';
import {cloneWorkbenchBuild,encodeBlueprint,decodeBlueprint} from '../src/workbenchData.js?v=225';

const V=THREE.Vector3,T=new V(1,0,0),U=new V(0,1,0),R=new V(0,0,1);
const spline={sample:s=>({s,pos:new V(s,0,0),T,U,R}),findNearestS:p=>p.x,finishS:10000};
function chase(trigger,impact=0){
  const world=new RAPIER.World({x:0,y:-42,z:0});
  const dt=world.timestep=1/120;
  const p=newSheet('p_door','carbon','taper',{at:[0,.164,.739],n:[0,0,1]});
  Object.assign(p,{length:.94,width:.33,mirror:true});
  if(trigger)p.action={...action(trigger),impact};
  const build=decodeBlueprint(encodeBlueprint(cloneWorkbenchBuild({parts:[],sheets:[p]})));
  const cars=[0,1].map(i=>buildRapierCar({wheel:'standard',mods:[],weightMass:0,comX:0,comY:0,comZ:0,
    workbenchBuild:i?null:build},spline.sample(i*5),new THREE.Scene(),world,RAPIER,0,{carIdx:i}));
  const motion=cars.map(()=>({position:new V(),velocity:new V()}));
  const fire={fired:false};
  let peak=0,spread=0,start=null,deploy=0;
  try{
    const rig=cars[0].mechanismRig;
    for(let i=-50;i<240;i++){
      cars.forEach(({body},k)=>{
        if(i===0)body.setLinvel({x:k?24:32,y:0,z:0},true);
        motion[k].position.copy(body.translation());
        motion[k].velocity.copy(body.linvel());
      });
      cars.forEach((car,k)=>car.applyForces(dt,1+i*dt,fire,spline.sample(motion[k].position.x),5,.6,spline,motion[k],[motion[1-k]],false));
      world.step();
      resolveCarPairSeparation(...cars,spline,5,0);
      const a=rig?.snapshot()||[0,0];
      if(Math.abs(a[0]-a[1])>.001)throw Error('Asymmetric door movement');
      if(a[0]>.01&&start===null)start=i;
      peak=Math.max(peak,a[0]);
      spread=Math.max(spread,Math.abs(cars[0].body.translation().z-cars[1].body.translation().z));
      if(rig)deploy=Math.max(deploy,rig.actuators[0].j.child.col.translation().z);
    }
    return {start,peak,spread,deploy,end:rig?.snapshot()[0]||0};
  }finally{cars.forEach(c=>c.dispose());world.free()}
}
export const results={plain:chase(null),door:chase('front'),rear:chase('rear'),filtered:chase('front',30)};
const {plain,door,rear}=results;
if(!(door.start>0&&door.peak>1&&door.end<.01&&door.deploy>1&&door.spread>plain.spread+.15&&!rear.peak&&!results.filtered.peak))
  throw Error('Action race '+JSON.stringify(results));
