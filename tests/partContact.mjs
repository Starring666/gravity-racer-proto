// Run in the game page with Rapier initialized.
import * as THREE from 'three';
import RAPIER from 'rapier3d';
import {buildRapierCar} from '../src/car.js?v=233';
import {newSheet} from '../src/sheetData.js?v=232';
import {action} from '../src/actionData.js?v=225';
import {cloneWorkbenchBuild} from '../src/workbenchData.js?v=232';
const V=THREE.Vector3,T=new V(1,0,0),U=new V(0,1,0),R=new V(0,0,1);
const spline={sample:s=>({s,pos:new V(s,0,0),T,U,R}),findNearestS:p=>p.x,finishS:10000};
const panel=(y,mat='carbon')=>Object.assign(newSheet('p_pad',mat,'rect',{at:[0,y,0],n:[0,1,0]}),{length:.52,width:2.4,thick:.025});
function run(sheet,wall=0,peer=false){
  const world=new RAPIER.World({x:0,y:-42,z:0});
  const dt=world.timestep=1/120;
  const cfg={wheel:'standard',mods:[],weightMass:0,comX:0,comY:0,comZ:0,
    workbenchBuild:cloneWorkbenchBuild({parts:[],sheets:[sheet]})};
  const car=buildRapierCar(cfg,spline.sample(0),new THREE.Scene(),world,RAPIER,0,{carIdx:0});
  const b=car.body,motion={position:new V(),velocity:new V()},spring={fired:false};
  let hit=false,peak=0,tel,stop=0;
  try{
    for(let i=-120;i<90;i++){
      if(i===0){
        b.setTranslation({...b.translation(),z:wall*1.93},true);
        b.setLinvel({x:32,y:0,z:wall*2},true);
      }
      motion.position.copy(b.translation());motion.velocity.copy(b.linvel());
      tel=car.applyForces(dt,1+i*dt,spring,spline.sample(motion.position.x),3,.6,spline,motion,[],false);
      world.step();
      if(i>=0){
        hit ||= !!tel.rubbingWall;
        peak=Math.max(peak,Math.abs(b.linvel().y));
        stop=Math.max(stop,Math.abs(car.mechanismRig?.snapshot()[0]||0));
      }
    }
    let contact=false;
    if(peer){
      const pos=new V(0,.09,1.12).applyQuaternion(b.rotation()).add(b.translation());
      const obstacle=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(pos.x,pos.y,pos.z));
      obstacle.setLinvel(b.linvel(),true);
      const cube=world.createCollider(RAPIER.ColliderDesc.cuboid(.06,.05,.04).setMass(1),obstacle);
      world.step();
      world.contactPairsWith(cube,col=>world.contactPair(cube,col,m=>{
        if(col.parent().handle===b.handle&&m.numContacts())contact=true;
      }));
    }
    return {z:b.translation().z,h:b.translation().y,speed:b.linvel().x,g:tel.groundedCount,hit,peak,stop,contact};
  }finally{car.dispose();world.free()}
}
// Notch at the positive-Z edge (local -v), precisely where the test cube sits.
const notch=panel(.08);
notch.points=[[-.5,-.5],[-.25,-.5],[-.25,-.32],[.25,-.32],[.25,-.5],[.5,-.5],[.5,.5],[-.5,.5]];
const moving=panel(-.10);
moving.action={...action('speed','extend'),travel:.5,reverse:true,threshold:30};
export const results={
  right:run(panel(.08),1),left:run(panel(.08),-1),over:run(panel(.6),1),
  clear:run(panel(.08),0,true),notch:run(notch,0,true),light:run(panel(-.224)),low:run(panel(-.365)),
  rubber:run(panel(-.365,'rubber')),moving:run(moving)
};
const {right,left,over,clear,light,low,rubber}=results;
if(!right.hit||!left.hit||right.z>1.83||left.z< -1.83||over.z<1.98||
   results.notch.contact||!clear.contact||clear.g!==4||low.g!==0||low.h<.28||low.peak>1||
   !(clear.speed>light.speed&&light.speed>low.speed&&low.speed>rubber.speed)||
   !(results.moving.stop>.04&&results.moving.stop<.24))throw Error(JSON.stringify(results));
