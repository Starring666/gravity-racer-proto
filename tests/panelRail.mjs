// Import in the game after Rapier initialization.
import * as THREE from 'three';
import RAPIER from 'rapier3d';
import {buildRapierCar} from '../src/car.js?v=228';
import {action} from '../src/actionData.js?v=225';
import {newSheet} from '../src/sheetData.js?v=225';
import {cloneWorkbenchBuild} from '../src/workbenchData.js?v=225';
const V=THREE.Vector3,T=new V(1,0,0),U=new V(0,1,0),R=new V(0,0,1);
const spline={sample:s=>({s,pos:new V(s,0,0),T,U,R}),findNearestS:p=>p.x,finishS:10000};
function run(side,trigger='front',height=.6){
  const world=new RAPIER.World({x:0,y:-42,z:0});
  const dt=world.timestep=1/120;
  const p=newSheet('p_rail','carbon','taper',{at:[0,.164,.739],n:[0,0,1]});
  Object.assign(p,{action:action(trigger),mirror:true,length:.97,width:.33});
  const cfg={wheel:'standard',weightMass:0,comX:0,comY:0,comZ:0,mods:[],workbenchBuild:cloneWorkbenchBuild({parts:[],sheets:[p]})};
  const car=buildRapierCar(cfg,spline.sample(0),new THREE.Scene(),world,RAPIER,null,{carIdx:0});
  const b=car.body,motion={position:new V(),velocity:new V()},spring={fired:false};
  let inward=0,opening=0,other=0;
  try{
    for(let i=-60;i<120;i++){
      if(i===0){
        b.setTranslation({...b.translation(),z:side*2.14},true);
        b.setLinvel({x:34,y:0,z:side*2.4},true);
      }
      motion.position.copy(b.translation());motion.velocity.copy(b.linvel());
      car.applyForces(dt,1+i*dt,spring,spline.sample(motion.position.x),3,height,spline,motion,[],false);
      world.step();
      const q=car.mechanismRig.snapshot();
      opening=Math.max(opening,q[side<0?1:0]);
      other=Math.max(other,q[side<0?0:1]);
      inward=Math.max(inward,-side*b.linvel().z);
    }
    return {opening,other,inward};
  }finally{car.dispose();world.free()}
}
export const results={left:run(-1),right:run(1),wall:run(1,'wall'),clear:run(0),low:run(1,'front',.04)};
for(const r of [results.left,results.right,results.wall]){
  if(!(r.opening>1&&r.other===0&&r.inward>1&&r.inward<8))throw Error(JSON.stringify(results));
}
if(results.clear.opening||results.low.inward>1)throw Error(JSON.stringify(results));
