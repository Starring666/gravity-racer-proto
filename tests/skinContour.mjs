import * as THREE from 'three';
import {prepareShell,disposeCutGeometry} from '../src/shellCut.js?v=273';
import {makeSkin,contour,carve,shellPieces} from '../src/skinGeometry.js?v=273';
import {skinPlans} from '../src/shellCutData.js?v=273';

const root=new THREE.Group(),geometry=new THREE.PlaneGeometry(4,2,2,1),material=new THREE.MeshBasicMaterial();
root.add(new THREE.Mesh(geometry,material));
const shell=prepareShell(root,[]),skin=makeSkin(shell);
function point(x,y){
  const at=[x,y,0],face=skin.faces.find(f=>f.triangle.containsPoint(new THREE.Vector3(...at)));
  return {face:face.id,at};
}
function square(x){
  return [[x-.25,-.25],[x+.25,-.25],[x+.25,.25],[x-.25,.25]].map(([a,b])=>point(a,b));
}
const plans=skinPlans([{points:square(-1),mode:'remove'},{points:square(1),mode:'release',threshold:2}]);
const loops=plans.map(p=>contour(skin,p.points,true));
for(const sides of loops)for(const side of sides){
  const length=side.reduce((n,s)=>n+s.a.distanceTo(s.b),0);
  if(Math.abs(length-.5)>1e-4)throw Error('Flat surface should give a straight path');
}
const split=carve(skin,loops);
if(!split||split.areas.some((n,i)=>Math.abs(n-[7.5,.25,.25][i])>1e-4))throw Error('Incorrect panel partition');
if(carve(skin,[loops[0],loops[0]]))throw Error('Overlapping panels');
const {keep,pieces}=shellPieces(shell,plans,null);
if(pieces.length!==2)throw Error('Missing panel');
for(const mesh of [keep,...pieces.map(p=>p.mesh)]){
  const lining=mesh.children.at(-1).geometry;
  const pos=lining.attributes.position;
  for(let i=0;i<pos.count;i+=3){
    const z=[pos.getZ(i),pos.getZ(i+1),pos.getZ(i+2)];
    if(Math.max(...z)-Math.min(...z)<1e-6)throw Error('Bare metal must be confined to cut edges');
  }
  lining.computeBoundingBox();
  if(lining.boundingBox.min.z>=-.01||Math.abs(lining.boundingBox.max.z)>1e-6)
    throw Error('Cut must bridge the painted surface and recessed metal lining');
}
disposeCutGeometry(keep,...pieces.map(p=>p.mesh));
geometry.dispose();material.dispose();
export const results=['shortest path on a flat surface','separate panels','area conservation','overlap rejection'];

// Real F40 car physics test (run in game page with Rapier initialized):
// Two independent surface panels on the same car: roof (remove pre-race) + hood (release mid-race).
import RAPIER from 'rapier3d';
import {buildRapierCar} from '../src/car.js?v=273';
import {cloneWorkbenchBuild} from '../src/workbenchData.js?v=273';
{
  const V=THREE.Vector3;
  const frame=s=>({s,pos:new V(s,0,0),T:new V(1,0,0),U:new V(0,1,0),R:new V(0,0,1)});
  const spline={sample:frame,findNearestS:p=>p.x,finishS:10000,minY:0};
  const world=new RAPIER.World({x:0,y:-42,z:0});
  const dt=world.timestep=1/120;
  const road=world.createCollider(RAPIER.ColliderDesc.cuboid(500,.1,3).setTranslation(0,-.1,0));
  const scene=new THREE.Scene();
  const baseCar=buildRapierCar({wheel:'standard',mods:[],weightMass:0,comX:0,comY:0,comZ:0,workbenchBuild:cloneWorkbenchBuild({parts:[]})},frame(0),scene,world,RAPIER,0,{model:'f40',carIdx:0});
  const baseMass=baseCar.body.mass();
  const carShell=baseCar.prepareCut();
  const carSkin=makeSkin(carShell);
  const ray=new THREE.Raycaster();
  baseCar.rootGroup.updateMatrixWorld(true);
  function pickTop(x,z){
    ray.set(new V(x,3,z),new V(0,-1,0));
    const h=ray.intersectObjects(carShell.meshes,false)[0];
    if(!h)throw Error('no shell hit at '+x+','+z);
    const face=carSkin.byMesh.get(h.object)?.get(h.faceIndex);
    if(face==null)throw Error('no skin face at '+x+','+z);
    return {face,at:baseCar.rootGroup.worldToLocal(h.point.clone()).toArray()};
  }
  function pickBottom(x,z){
    ray.set(new V(x,-3,z),new V(0,1,0));
    const h=ray.intersectObjects(carShell.meshes,false)[0];
    const face=carSkin.byMesh.get(h?.object)?.get(h?.faceIndex);
    if(face==null||carSkin.faces[face].locked)throw Error('F40 underfloor should be editable');
    return {face,at:baseCar.rootGroup.worldToLocal(h.point.clone()).toArray()};
  }
  const bottom=[[-.2,-.22],[.18,-.22],[.18,.22],[-.2,.22]].map(([x,z])=>pickBottom(x,z));
  if(!contour(carSkin,bottom,true)||!shellPieces(carShell,[{points:bottom,mode:'remove'}],null))
    throw Error('A saved bottom cut must remove the underfloor');
  results.push('F40 underfloor editable in editor and saved layouts');
  const roofPanel={
    points:[[-0.20,-0.25],[0.08,-0.25],[0.08,0.25],[-0.20,0.25]].map(([x,z])=>pickTop(x,z)),
    mode:'remove',trigger:'time',threshold:5,
  };
  const hoodPanel={
    points:[[0.62,-0.32],[1.05,-0.32],[1.05,0.32],[0.62,0.32]].map(([x,z])=>pickTop(x,z)),
    mode:'release',trigger:'time',threshold:0.35,
  };
  baseCar.dispose();
  const intactCar=buildRapierCar({
    wheel:'standard',mods:[],weightMass:0,comX:0,comY:0,comZ:0,
    workbenchBuild:cloneWorkbenchBuild({parts:[],skin:[hoodPanel]}),
  },frame(0),scene,world,RAPIER,0,{model:'f40',carIdx:0});
  try{
    const original=intactCar.prepareCut().meshes;
    const pose=[0,1,0,0,0,0,1];
    for(const detached of [false,true,false]){
      intactCar.applyRemoteSnapshot({p:[0,1,0],q:[0,0,0,1],skin:[detached?pose:null]});
      if(original.some(mesh=>mesh.visible===detached))throw Error('Intact car must show its original shell');
      let edge=false;
      intactCar.rootGroup.traverseVisible(m=>{if(m.userData.cutRim===0)edge=true});
      if(edge!==detached)throw Error('Cut appeared out of sync with remote release');
    }
    results.push('original shell until release and after reattachment');
  }finally{intactCar.dispose()}

  const car=buildRapierCar({
    wheel:'standard',mods:[],weightMass:0,comX:0,comY:0,comZ:0,
    workbenchBuild:cloneWorkbenchBuild({parts:[],skin:[roofPanel,hoodPanel]}),
  },frame(0),scene,world,RAPIER,0,{model:'f40',carIdx:0});
  try{
    function checkRims(released){
      const visible=new Set();
      car.rootGroup.traverseVisible(m=>{if(m.userData.cutRim!=null)visible.add(m.userData.cutRim)});
      if(!visible.has(0)||visible.has(1)!==released)throw Error('Visible cuts must match detached panels');
    }
    checkRims(false);
    const startMass=car.body.mass();
    if(!(startMass<baseMass-1e-4))throw Error('pre-race panel did not reduce mass: '+startMass+' vs '+baseMass);
    if(!car.shellRemoved)throw Error('expected shellRemoved true with pre-race panel');
    const motion={position:new V(),velocity:new V()},spring={fired:false};
    car.body.setLinvel({x:15,y:0,z:0},true);
    let snapDuring=null;
    for(let i=0;i<=150;i++){
      motion.position.copy(car.body.translation());motion.velocity.copy(car.body.linvel());
      car.applyForces(dt,i*dt,spring,frame(motion.position.x),3,.6,spline,motion,[],false);
      world.step();
      car.captureCurrPose();
      car.syncPose(1,dt);
      if(i===90)snapDuring=car.skinSnapshot;
    }
    checkRims(true);
    const afterMass=car.body.mass();
    if(!(afterMass<startMass-1e-4))throw Error('mid-race panel did not detach: '+afterMass+' vs '+startMass);
    if(!snapDuring||snapDuring[0]!==null||!Array.isArray(snapDuring[1])||snapDuring[1].length!==7)
      throw Error('unexpected skinSnapshot after release: '+JSON.stringify(snapDuring));
    car.placeOnGrid(frame(0),0,road.handle,false);
    world.step();
    checkRims(false);
    if(Math.abs(car.body.mass()-startMass)>.002||car.skinSnapshot?.some(Boolean))
      throw Error('skin reset mismatch: mass='+car.body.mass()+' start='+startMass+' snap='+JSON.stringify(car.skinSnapshot));
    results.push('f40 multi-panel remove + mid-race release + reset');
  }finally{car.dispose();world.free()}
}
