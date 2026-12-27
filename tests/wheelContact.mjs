// Run on the loaded local game page with await import('./tests/wheelContact.mjs').
// Isolated flat track, standard F40, no boosts, steering, banking or opponents.
import * as THREE from 'three';
import RAPIER from 'rapier3d';
import {buildRapierCar} from '../src/car.js?v=218';

const V=THREE.Vector3,T=new V(1,0,0),U=new V(0,1,0),R=new V(0,0,1);
const spline={
  sample:s=>({s,pos:new V(s,0,0),T,U,R}),
  findNearestS:p=>p.x,finishS:10000
};
function run(angle,vx,vz,wall=false,wheel='standard'){
  const world=new RAPIER.World({x:0,y:-42,z:0});
  const dt=world.timestep=1/120;
  const cfg={wheel,weightMass:0,comX:0,comY:0,comZ:0};
  const car=buildRapierCar(cfg,spline.sample(0),new THREE.Scene(),world,RAPIER,0);
  try{
    const b=car.body,motion={position:new V(),velocity:new V()},spring={fired:false};
    b.setRotation(new THREE.Quaternion().setFromAxisAngle(U,angle),true);
    b.setTranslation({...b.translation(),z:wall?2.3:0},true);
    let touched=false;
    for(let i=-100;i<240;i++){
      if(i===0)b.setLinvel({x:vx,y:0,z:vz},true);
      motion.position.copy(b.translation());
      motion.velocity.copy(b.linvel());
      const frame=spline.sample(motion.position.x);
      const tel=car.applyForces(dt,i*dt,spring,frame,wall?3:500,.6,spline,motion,[],false);
      touched ||= !!tel.rubbingWall;
      world.step();
    }
    const f=T.clone().applyQuaternion(b.rotation());
    return {speed:new V().copy(b.linvel()).length(),heading:f.x,distance:b.translation().z,touched};
  }finally{car.dispose();world.free()}
}
const roll=run(0,20,0),slide=run(0,0,20),reverse=run(Math.PI,20,0,true);
const wide=run(0,0,20,false,'monster'),thin=run(0,0,20,false,'ceramic');
if(!(roll.speed>18 && slide.speed<.1 && slide.heading>.99))throw Error('Slide converted to rolling');
if(!(reverse.touched && reverse.heading<-.99 && reverse.speed>18))throw Error('Reverse rail alignment');
if(!(wide.distance<slide.distance && slide.distance<thin.distance))throw Error('Tyre grip ordering');
export const results={roll,slide,reverse,wide,thin};
