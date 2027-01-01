// Import in the game after Rapier has initialized.
import * as THREE from 'three';
import RAPIER from 'rapier3d';
import {buildRapierCar} from '../src/car.js?v=275';
import {newSheet} from '../src/sheetData.js?v=244';
import {action} from '../src/actionData.js?v=225';
import {cloneWorkbenchBuild} from '../src/workbenchData.js?v=275';
import {tunnelPose} from '../src/tunnelPose.js?v=244';
const V=THREE.Vector3,frame={pos:new V(),T:new V(1,0,0),U:new V(0,1,0),R:new V(0,0,1)};
const world=new RAPIER.World({x:0,y:0,z:0});
function run(lip,windTunnel,mods=[]){
  const sheets=[];
  if(lip){
    const p=newSheet('p_lip','carbon','rect',{at:[1.94,-.04,0],n:[0,1,0]});
    Object.assign(p,{length:.45,width:1.33,action:{...action('speed'),angle:90}});
    sheets.push(p);
  }
  const cfg={wheel:'standard',mods,weightMass:0,comX:0,comY:0,comZ:0,
    workbenchBuild:lip?cloneWorkbenchBuild({parts:[],sheets}):null};
  const car=buildRapierCar(cfg,frame,new THREE.Scene(),world,RAPIER,0,{carIdx:0,model:'f40',windTunnel});
  const pose=tunnelPose(car,cfg);
  try{
    return (lip?[0,.25,.5,.75,1,0]:[0]).map(t=>{
      if(windTunnel)pose.apply([t],120);
      else if(lip){
        const rig=car.mechanismRig;
        rig.joints[0].q=t*rig.actuators[0].extent;
        rig.samplePose();
      }
      const {drag,dragK,area,down,front,rear,pitch,yaw}=car.measureAero(120/3.6);
      if(!(dragK>0&&Math.abs(front+rear-down)<1e-6&&Number.isFinite(pitch+yaw)))throw Error('Bad loads');
      const half=car.measureAero(60/3.6);
      if(Math.abs(half.down*4-down)>1e-6||Math.abs(half.drag*4-drag)>1e-6)throw Error('Dynamic pressure scaling');
      return [dragK,area,down,front,rear,pitch,yaw].map(v=>+v.toFixed(6));
    });
  }finally{car.dispose()}
}
export const results={base:run(false,false),gt:run(false,false,['spoiler']),race:run(true,false),tunnel:run(true,true)};
world.free();
const {race,tunnel}=results;
if(JSON.stringify(race)!==JSON.stringify(tunnel)||!(race[1][3]>race[0][3]&&race[4][0]>race[0][0]&&race[2][2]>0)||race[0][0]!==race[5][0])
  throw Error(JSON.stringify(results));
const [base]=results.base,[gt]=results.gt;
if(!(gt[0]>base[0]&&gt[4]>base[4]))throw Error(JSON.stringify({base,gt}));
