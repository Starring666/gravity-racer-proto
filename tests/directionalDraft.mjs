// From the loaded local game: await import('./tests/directionalDraft.mjs')
import * as THREE from 'three';
import RAPIER from 'rapier3d';
import {buildRapierCar} from '../src/car.js?v=267';

const V=THREE.Vector3,T=new V(1,0,0),U=new V(0,1,0),R=new V(0,0,1);
const spline={sample:s=>({s,pos:new V(s,0,0),T,U,R}),findNearestS:p=>p.x,finishS:10000};
function run(angle,kmh=108,lead=0,gap=6.5,wall=false){
  const world=new RAPIER.World({x:0,y:-42,z:0});
  const dt=world.timestep=1/120;
  const cfg={wheel:'standard',weightMass:0,comX:0,comY:0,comZ:0};
  const car=buildRapierCar(cfg,spline.sample(0),new THREE.Scene(),world,RAPIER,0,{enableDraft:true,carIdx:0});
  try{
    const b=car.body,motion={position:new V(),velocity:new V()},spring={fired:false};
    b.setRotation(new THREE.Quaternion().setFromAxisAngle(U,angle*Math.PI/180),true);
    if(wall)b.setTranslation({...b.translation(),z:2.3},true);
    const target={position:new V(),velocity:new V(lead/3.6,0,0)};
    let tow;
    for(let i=-100;i<120;i++){
      if(!i)b.setLinvel({x:kmh/3.6,y:0,z:0},true);
      motion.position.copy(b.translation());
      motion.velocity.copy(b.linvel());
      target.position.copy(motion.position).addScaledVector(T,gap);
      const tel=car.applyForces(dt,i*dt,spring,spline.sample(motion.position.x),wall?3:500,.6,spline,motion,[target],false);
      if(!i)tow=tel.draftFactor;
      world.step();
    }
    car.syncPose();
    const flow=car.rootGroup.getObjectByName('DraftFlow');
    return {tow,speed:b.linvel().x,heading:T.clone().applyQuaternion(b.rotation()).x,flow:flow.visible?flow.scale.x:0};
  }finally{car.dispose();world.free()}
}
const front=run(0),rear=run(180),towFront=run(0,108,108),towRear=run(180,108,108);
if(!(rear.speed<front.speed && rear.heading<-.99 && run(180,108,0,6.5,true).heading<-.99))throw Error('Tail-first drag or alignment');
if(!(run(80).heading>.95 && run(100).heading<-.95))throw Error('Failed to select nearest end');
if(!(towRear.tow>.99 && towFront.tow>.99 && towRear.speed>rear.speed && towFront.speed>front.speed && towRear.flow===-1 && towFront.flow===1))throw Error('Tow boost or flow direction');
if(!(run(180,108,-108).tow===0 && run(180,108,108,-6.5).tow===0 && run(180,40,108).tow===0 && run(180,108,40).tow===0 && Math.abs(run(180,75,75).tow-.5)<.001))throw Error('Tow gates');
export const results={front,rear,towFront,towRear};
for (const [gap, expected] of [[20, 0.793], [40, 0.2], [52, 0]]) {
  if (Math.abs(run(0, 108, 108, gap).tow - expected) > 0.001) throw Error('Tow distance ' + gap);
}
