// Run with await import('./tests/pitSetup.mjs') on the loaded local game page.
// Advance only the pit state machine. The test owns its world and car.
import * as THREE from 'three';
import RAPIER from 'rapier3d';
import {buildRapierCar} from '../src/car.js?v=265';

const V=THREE.Vector3,T=new V(1,0,0),U=new V(0,1,0),R=new V(0,0,1);
const spline={
  isLoop:true, sample:s=>({s,pos:new V(s,0,0),T,U,R}),findNearestS:p=>p.x,
  pitZone:{guideStart:50,entryStart:60,laneStart:75,laneEnd:130,exitEnd:150,
    fastLaneOffset:2,boxLaneOffset:5,dividerOffset:4,stopDur:2,boxes:[{carIdx:0,centerS:100}]}
};
const world=new RAPIER.World({x:0,y:-42,z:0});
const cfg={wheel:'standard',mods:['doors','spoiler'],weightMass:2,comX:0,comY:.05,comZ:0};
const car=buildRapierCar(cfg,spline.sample(0),new THREE.Scene(),world,RAPIER,0);
const motion={position:new V(),velocity:new V()};
let tick=0;
function step(s){
  motion.position.set(s,.22,s===100?8:0);
  car.applyForces(1/120,tick++/120,{},spline.sample(s),3,.6,spline,motion,[],false);
}
export const results=[];
function stop(change,seconds,kind){
  const before=car.getInstalledSetup();
  car.setNextPitSetup({enabled:true,...car.getInstalledSetup(),...change});
  const estimate=car.getPitPlan().extra;
  car.requestPit(true);
  for(const s of [55,76,96,100])step(s);
  if(car.getInstalledSetup().comY!==before.comY)throw Error('Ballast changed before service');
  for(let i=0;i<400 && car.getPitState()==='stopping';i++)step(100);
  const flag=car.consumePitSwapFlag();
  if(car.pitDuration!==seconds || estimate+2!==seconds || flag!==kind)
    throw Error(JSON.stringify({change,estimate,actual:car.pitDuration,flag}));
  if(car.getInstalledSetup().comY!==(change.comY??before.comY))throw Error('Wrong serviced ballast');
  results.push([flag,car.pitDuration]);
  step(10);
}
try{
  stop({},2,'renew');
  stop({wheel:'ceramic'},2,'tire');
  stop({mods:['spoiler','doors']},2,'renew');
  stop({mods:['ice'],weightMass:4,comY:.2},3,'setup');
  stop({wheel:'monster'},2,'tire');
  const installed=car.getInstalledSetup();
  const weight=Array.from({length:car.body.numColliders()},(_,i)=>car.body.collider(i)).find(c=>Math.abs(c.mass()-4)<1e-5);
  if(!weight||Math.abs(weight.translationWrtParent().y-.2)>1e-5)throw Error('Ballast location must be relative to the car');
  if(installed.comY!==.2 || installed.weightMass!==4 || installed.mods.join()!=='ice')
    throw Error('Tyre change overwrote installed setup');
}finally{car.dispose();world.free()}

// A precharged rotor must ignore the scripted braking, box and launch impulses.
{
  const w=new RAPIER.World({x:0,y:-42,z:0});
  const parts=[{id:'p_rotor',type:'rotor',release:'rise',ix:4,iy:0,iz:2}];
  const entry=buildRapierCar({...cfg,mods:[],workbenchBuild:{parts,sheets:[],links:[],externals:[]}},
    spline.sample(0),new THREE.Scene(),w,RAPIER,0);
  function advance(s,v){
    motion.position.set(s,.22,s===100?8:0);
    motion.velocity.set(v,0,0);
    entry.body.setLinvel(motion.velocity,true);
    return entry.applyForces(1/120,++tick/120,{},spline.sample(s),3,.6,spline,motion,[],false).stores[0].energy;
  }
  try{
    advance(41,18);
    const initial=advance(48,26);
    if(!(initial>0&&initial<960))throw Error('Expected partial charge');
    entry.requestPit(true);
    for(const s of [55,76,96,100])if(advance(s,0)!==initial)throw Error('Pit entry charged rotor');
    for(let i=0;i<400&&entry.getPitState()==='stopping';i++)
      if(advance(100,i%2?16:0)!==initial)throw Error('Box charged rotor');
    for(const s of [131,152,155])if(advance(s,s-100)!==initial)throw Error('Pit exit charged rotor');
    if(entry.getPitState()!=='none'||advance(160,30)<=initial)throw Error('Rotor failed to resume');
  }finally{entry.dispose();w.free()}
}
