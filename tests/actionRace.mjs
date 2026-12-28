// Import in a running game after Rapier initialization.
import * as THREE from 'three';
import RAPIER from 'rapier3d';
import {buildRapierCar,resolveCarPairSeparation} from '../src/car.js?v=235';
import {newSheet} from '../src/sheetData.js?v=232';
import {action} from '../src/actionData.js?v=225';
import {cloneWorkbenchBuild,encodeBlueprint,decodeBlueprint} from '../src/workbenchData.js?v=232';

const V=THREE.Vector3,T=new V(1,0,0),U=new V(0,1,0),R=new V(0,0,1);
const spline={sample:s=>({s,pos:new V(s,0,0),T,U,R}),findNearestS:p=>p.x,finishS:10000};
function chase(trigger,impact=0,width=5){
  const world=new RAPIER.World({x:0,y:-42,z:0});
  const dt=world.timestep=1/120;
  const p=newSheet('p_door','carbon','taper',{at:[0,.164,.739],n:[0,0,1]});
  Object.assign(p,{length:.94,width:.33,mirror:true});
  if(trigger&&trigger!=='stock')p.action={...action(trigger),impact};
  const build=decodeBlueprint(encodeBlueprint(cloneWorkbenchBuild({parts:[],sheets:[p]})));
  const cars=[0,1].map(i=>buildRapierCar({wheel:'standard',mods:!i&&trigger==='stock'?['doors']:[],weightMass:0,comX:0,comY:0,comZ:0,
    workbenchBuild:i||trigger==="stock"?null:build},spline.sample(i*5),new THREE.Scene(),world,RAPIER,0,{carIdx:i}));
  const motion=cars.map(()=>({position:new V(),velocity:new V()}));
  const fire={fired:false};
  let railLimit=false,activations=0,active=false,fireTick=null;
  let yaw=0,roll=0,shift=0,burst=0,peak=0,spread=0,start=null,deploy=0;
  try{
    const rig=cars[0].mechanismRig;
    for(let i=-50;i<240;i++){
      cars.forEach(({body},k)=>{
        if(i===0)body.setLinvel({x:k?24:32,y:0,z:0},true);
        motion[k].position.copy(body.translation());
        motion[k].velocity.copy(body.linvel());
      });
      cars.forEach((car,k)=>{
        const tel=car.applyForces(dt,1+i*dt,fire,spline.sample(motion[k].position.x),width,.6,spline,motion[k],[motion[1-k]],false);
        if(!k){
          if(tel.doorActive&&!active){activations++;fireTick=i}
          active=tel.doorActive;
        }
      });
      world.step();
      resolveCarPairSeparation(...cars,spline,width,0);
      const a=rig?.snapshot()||[0,0];
      if(Math.abs(a[0]-a[1])>.001){
        if(!rig.actuators.some(m=>m.rail||m.blockedBy))throw Error('Unobstructed mirror mismatch');
        railLimit=true;
      }
      if(a[0]>.01&&start===null)start=i;
      peak=Math.max(peak,a[0]);
      spread=Math.max(spread,Math.abs(cars[0].body.translation().z-cars[1].body.translation().z));
      const b=cars[0].body,q=new THREE.Quaternion().copy(b.rotation());
      if(rig)deploy=Math.max(deploy,new V().subVectors(rig.actuators[0].j.child.col.translation(),b.translation()).applyQuaternion(q.clone().invert()).z);
      yaw=Math.max(yaw,Math.abs(T.clone().applyQuaternion(q).z));
      roll=Math.max(roll,Math.abs(U.clone().applyQuaternion(q).z));
      shift=Math.max(shift,Math.abs(b.translation().z));
      burst=Math.max(burst,Math.abs(b.linvel().z));
    }
    return {fireTick,activations,railLimit,yaw,roll,shift,burst,start,peak,spread,deploy,end:rig?.snapshot()[0]||0};
  }finally{cars.forEach(c=>c.dispose());world.free()}
}
export const results={wideStock:chase('stock',0,12),wideDoor:chase('front',0,12),stock:chase('stock'),plain:chase(null),door:chase('front'),rear:chase('rear'),filtered:chase('front',30)};
const {plain,door,rear,stock,wideDoor,wideStock}=results;
for(const [d,s] of [[wideDoor,wideStock],[door,stock]]){
  if(d.fireTick!==s.fireTick||d.activations!==1||d.yaw>s.yaw+.015||Math.abs(d.burst/s.burst-1)>.08)
    throw Error('Door response '+JSON.stringify({d,s}));
}
if(wideDoor.railLimit||!door.railLimit||Math.abs(wideDoor.shift-wideStock.shift)>.2)throw Error('Rail clearance');
if(!(door.start>0&&door.peak>1&&door.end<.01&&door.deploy>1&&door.spread>plain.spread+2&&door.shift>2&&door.roll<.02&&!rear.peak&&!results.filtered.peak))
  throw Error('Action race '+JSON.stringify(results));

// Hold both bodies still to isolate the moving panel's stroke from the kick.
function clearance(){
  const world=new RAPIER.World({x:0,y:0,z:0});
  const p=newSheet('p_clear','carbon','rect',{at:[0,.16,.74],n:[0,0,1]});
  Object.assign(p,{length:.94,width:.33,action:action('speed')});
  const cfg={wheel:'standard',mods:[],weightMass:0,comX:0,comY:0,comZ:0,
    workbenchBuild:cloneWorkbenchBuild({parts:[],sheets:[p]})};
  const car=buildRapierCar(cfg,spline.sample(0),new THREE.Scene(),world,RAPIER,0,{carIdx:0});
  const peer=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0,.35,1.85));
  world.createCollider(RAPIER.ColliderDesc.cuboid(1,.35,.72),peer);
  const motion={position:new V(),velocity:new V(32,0,0)};
  try{
    function drive(){
      world.step();
      for(let i=0;i<48;i++){
        motion.position.copy(car.body.translation());
        car.applyForces(1/120,1,{fired:false},spline.sample(0),5,.6,spline,motion,
          [{position:new V().copy(peer.translation()),velocity:new V(32,0,0)}],false);
      }
      return car.mechanismRig.snapshot()[0];
    }
    const limited=drive();
    peer.setTranslation({x:0,y:.35,z:4},true);
    const open=drive();
    if(!(limited>.1&&limited<.5&&open>1.1))throw Error('Stroke '+limited+' / '+open);
    return {limited,open};
  }finally{car.dispose();world.free()}
}
results.clearance=clearance();

// Use identical one-step snapshots, without relying on a Rapier contact
// manifold. Off-axis cars must not fire the front or rear bumper switches.
function windowTest(trigger){
  const world=new RAPIER.World({x:0,y:-42,z:0});
  const p=newSheet('p_window','carbon','rect',{at:[0,.16,.74],n:[0,0,1]});
  p.action=action(trigger);p.mirror=true;
  const stock=trigger==='stock',sign=trigger==='rear'?-1:1;
  const cfg={wheel:'standard',mods:stock?['doors']:[],weightMass:0,comX:0,comY:0,comZ:0,
    workbenchBuild:stock?null:cloneWorkbenchBuild({parts:[],sheets:[p]})};
  const car=buildRapierCar(cfg,spline.sample(0),new THREE.Scene(),world,RAPIER,0,{carIdx:0});
  const motion={position:new V().copy(car.body.translation()),velocity:new V(30,0,0)};
  const other={position:new V(),velocity:new V(30-sign*5,0,0)};
  try{
    function step(x,y,z){
      other.position.set(x*sign,y,z).add(motion.position);
      return car.applyForces(1/120,1,{fired:false},spline.sample(0),5,.6,spline,motion,[other],false).doorActive;
    }
    for(const pos of [[-3.2,0,0],[2.85,0,0],[3.58,0,0],[3.1,0,.82],[3.2,0,-.84],[3.2,.66,0],[0,0,1.5]]){
      if(step(...pos))throw Error(trigger+' false trigger '+pos);
    }
    if(!step(3.57,.64,-.81))throw Error(trigger+' missed bumper');
    return car.body.linvel().z;
  }finally{car.dispose();world.free()}
}
results.window=['stock','front','rear'].map(windowTest);
if(results.window.some(v=>Math.abs(v-12.5)>.02))throw Error('First impulse '+results.window);
