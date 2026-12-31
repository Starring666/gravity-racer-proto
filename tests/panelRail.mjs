// Import in the game after Rapier initialization.
import * as THREE from 'three';
import RAPIER from 'rapier3d';
import {buildRapierCar} from '../src/car.js?v=267';
import {action} from '../src/actionData.js?v=225';
import {newSheet,roller,attach} from '../src/sheetData.js?v=244';
import {cloneWorkbenchBuild} from '../src/workbenchData.js?v=267';
const V=THREE.Vector3,T=new V(1,0,0),U=new V(0,1,0),R=new V(0,0,1);
const spline={sample:s=>({s,pos:new V(s,0,0),T,U,R}),findNearestS:p=>p.x,finishS:10000};
function run(side,trigger='front',height=.6,guide=false){
  const world=new RAPIER.World({x:0,y:-42,z:0});
  const dt=world.timestep=1/120;
  const p=newSheet('p_rail','carbon','taper',{at:[0,.164,.739],n:[0,0,1]});
  Object.assign(p,{action:action(trigger),mirror:true,length:.97,width:.33});
  const sheets=[p];
  if(guide){
    const site={sheet:p.id,at:[0,.164,.77134],n:[0,0,1]};
    const wheel=roller('p_guide',site);
    wheel.mirror=true;wheel.tilt=7;
    attach(wheel,site,sheets,.16);
    sheets.push(wheel);
  }
  const cfg={wheel:'standard',weightMass:0,comX:0,comY:0,comZ:0,mods:[],workbenchBuild:cloneWorkbenchBuild({parts:[],sheets})};
  const car=buildRapierCar(cfg,spline.sample(0),new THREE.Scene(),world,RAPIER,null,{carIdx:0});
  const b=car.body,motion={position:new V(),velocity:new V()},spring={fired:false};
  let inward=0,opening=0,other=0;
  try{
    for(let i=-60;i<120;i++){
      if(i===0){
        b.setTranslation({...b.translation(),z:side*(guide?1.91:2.14)},true);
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
export const results={left:run(-1,'wall'),right:run(1,'wall'),clear:run(0,'wall'),low:run(1,'wall',.04)};
results.guide=run(1,'wall',.6,true);
for(const r of [results.left,results.right,results.guide]){
  if(!(r.opening>1&&r.other===0&&r.inward>1&&r.inward<8))throw Error(JSON.stringify(results));
}
if(results.clear.opening||results.low.inward>1)throw Error(JSON.stringify(results));
for(const side of [-1,1]){
  for(const trigger of ['front','rear','hit',side<0?'left':'right']){
    const r=run(side,trigger);
    if(r.opening||r.other||r.inward>1)throw Error('Rail bypassed '+trigger+' '+JSON.stringify(r));
  }
}

// Measure only the wall impulse, before integration of rolling and air drag.
// Put the panel far enough out that the shell cannot touch the rail.
function glide(mat,side,mods=[],motor=false){
  const world=new RAPIER.World({x:0,y:-42,z:0});
  const p=newSheet('p_glide',mat||'carbon','rect',{at:[0,.08,1.1],n:[0,0,1]});
  Object.assign(p,{mirror:true,length:.86,width:.22});
  if(motor)p.action=action('speed');
  const cfg={wheel:'standard',mods,weightMass:0,comX:0,comY:0,comZ:0,
    workbenchBuild:mat?cloneWorkbenchBuild({parts:[],sheets:[p]}):null};
  const car=buildRapierCar(cfg,spline.sample(0),new THREE.Scene(),world,RAPIER,0,{carIdx:0});
  try{
    const position=new V(0,.23,side*(mat?1.88:2.28)),velocity=new V(24,0,side*3);
    car.body.setTranslation(position,true);
    car.body.setLinvel(velocity,true);
    const tel=car.applyForces(1/120,1,{fired:false},spline.sample(0),3,.6,spline,{position,velocity},[],false);
    const v=car.body.linvel();
    if(tel.rubbingWall!==side||side*v.z>1)throw Error('Missing rail support '+mat);
    return (24-v.x)/(3-side*v.z);
  }finally{car.dispose();world.free()}
}
const shell=glide(null,1),soap=glide(null,-1,['soap']);
results.glide={shell,carbon:glide('carbon',1),rubber:glide('rubber',-1),
  door:glide('alu',1,[],true),soap,coated:glide('carbon',-1,['soap'],true)};
for(const key of ['carbon','rubber','door','coated']){
  const expected=key==='coated'?soap:shell;
  if(Math.abs(results.glide[key]-expected)>1e-5)throw Error(JSON.stringify(results.glide));
}
