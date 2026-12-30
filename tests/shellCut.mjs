import * as THREE from 'three';
import {prepareShell,splitShell,disposeCutGeometry} from '../src/shellCut.js?v=265';
import {readShellCut,readSurfaceCuts} from '../src/shellCutData.js?v=265';
import {surfaceGraph,assembleCuts} from '../src/surfaceCuts.js?v=265';

const root=new THREE.Group();
const material=new THREE.MeshBasicMaterial();
const geometry=new THREE.BoxGeometry(2,2,2);
root.add(new THREE.Mesh(geometry,material));
const shell=prepareShell(root,[new THREE.Vector3()]);
const square={q:[0,0,0,1],path:[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]],mode:'remove'};
export const results=[];
function check(name,plan,area){
  const cut=splitShell(shell,readShellCut(plan));
  if(!cut||Math.abs(cut.ratio*24-area)>1e-5)throw Error(name+' area '+cut?.ratio*24);
  let total=0;
  const a=new THREE.Vector3(),b=a.clone(),c=a.clone();
  for(const group of [cut.keep,cut.piece])for(const mesh of group.children){
    const {position:p,uv,normal}=mesh.geometry.attributes;
    if(uv.count!==p.count||normal.count!==p.count)throw Error('missing attributes');
    for(let i=0;i<p.count;i+=3)
      total+=new THREE.Triangle(a.fromBufferAttribute(p,i),b.fromBufferAttribute(p,i+1),c.fromBufferAttribute(p,i+2)).getArea();
  }
  if(Math.abs(total-24)>1e-5)throw Error(name+' surface lost');
  disposeCutGeometry(cut.keep,cut.piece);
  results.push(name);
}
check('visible',square,1);
check('opposite selection',{...square,flip:true},3);
check('mirror',{...square,mirror:true},2);
check('through',{...square,through:true},2);
check('concave',{...square,path:[[-.5,-.5],[.5,-.5],[.5,0],[0,0],[0,.5],[-.5,.5]]},.75);
check('legacy',{side:'rear',depth:1,mode:'remove'},11.2);
if(readShellCut({...square,path:[[0,0],[0,1],[1,Infinity]]}))throw Error('malformed loop');

// Test open border-to-border cut + closed cutout on the SAME open shell (like car rear + roof)!
{
  const openRoot=new THREE.Group();
  const planeGeo=new THREE.PlaneGeometry(4,2,4,2);
  planeGeo.rotateX(-Math.PI/2);
  openRoot.add(new THREE.Mesh(planeGeo,material));
  const openShell=prepareShell(openRoot,[new THREE.Vector3()]);
  const g=surfaceGraph(openShell);
  const a=g.snapNode([-1,0,-1]),b=g.snapNode([-1,0,1]);
  const openRes=g.cutPart([a,b],true,false);
  if(!openRes||!openRes.tris.length||!openRes.keptTris.length)throw Error('open border cut failed');
  const plans=readSurfaceCuts([
    {nodes:[[-1,0,-1],[-1,0,1]],open:true,mode:'remove',trigger:'time',threshold:5},
    {nodes:[[.2,0,-.5],[1.2,0,-.5],[1.2,0,.5],[.2,0,.5]],open:false,mode:'release',trigger:'time',threshold:.5},
  ]);
  if(plans.length!==2||!plans[0].open||plans[1].open)throw Error('readSurfaceCuts open/closed mismatch');
  const multi=assembleCuts(openShell,null,plans);
  if(!multi||multi.items.length!==2)throw Error('multi-cut assemble failed: '+(multi?.items.length));
  disposeCutGeometry(multi.keep,...multi.items.map(i=>i.piece));
  planeGeo.dispose();
  results.push('surface multi-cut (open + closed)');
}

geometry.dispose();material.dispose();

// Run in the game page with Rapier initialized.
import RAPIER from 'rapier3d';
import {buildRapierCar} from '../src/car.js?v=265';
import {cloneWorkbenchBuild} from '../src/workbenchData.js?v=265';
const V=THREE.Vector3;
const frame=s=>({s,pos:new V(s,0,0),T:new V(1,0,0),U:new V(0,1,0),R:new V(0,0,1)});
const spline={sample:frame,findNearestS:p=>p.x,finishS:10000,minY:0};
const world=new RAPIER.World({x:0,y:-42,z:0});
const dt=world.timestep=1/120;
const road=world.createCollider(RAPIER.ColliderDesc.cuboid(500,.1,3).setTranslation(0,-.1,0));
const shellCut={...square,mode:'release',trigger:'time',threshold:.5,through:true,
  path:[[-3,-2],[-1.2,-2],[-.9,2],[-3,2]]};
const cfg={wheel:'standard',mods:[],weightMass:0,comX:0,comY:0,comZ:0,
  workbenchBuild:cloneWorkbenchBuild({parts:[],shellCut})};
const scene=new THREE.Scene();
const car=buildRapierCar(cfg,frame(0),scene,world,RAPIER,0,{model:'f40',carIdx:0});
try{
  const motion={position:new V(),velocity:new V()},spring={fired:false};
  const mass=car.body.mass();
  car.body.setLinvel({x:15,y:0,z:0},true);
  let initial;
  for(let i=0;i<=1200;i++){
    motion.position.copy(car.body.translation());motion.velocity.copy(car.body.linvel());
    car.applyForces(dt,i*dt,spring,frame(motion.position.x),3,.6,spline,motion,[],false);
    world.step();
    car.captureCurrPose();
    car.syncPose(1,dt);
    if(i===65)initial=car.fragment;
  }
  const end=car.fragment;
  const fragment=scene.children.find(n=>n.isGroup&&end&&Math.abs(n.position.x-end[0])<1e-6);
  const bounds=fragment&&new THREE.Box3().setFromObject(fragment);
  if(!bounds||!initial||!end||!end.every(Number.isFinite)||Math.abs(end[0]-initial[0])<.1||
    bounds.max.y<-.1||car.body.mass()>=mass)throw Error(JSON.stringify({initial,end,mass,after:car.body.mass()}));
  car.placeOnGrid(frame(0),0,road.handle,false);
  world.step();
  if(car.fragment||car.shellRemoved||Math.abs(mass-car.body.mass())>.001)throw Error(JSON.stringify({reset:car.body.mass(),mass,removed:car.shellRemoved,fragment:car.fragment}));
  results.push('release, persist, restore');
}finally{car.dispose()}

// Test real multi-part F40 car shell with BOTH an open rear-tail cut (remove) AND a closed roof cut (release)!
{
  const baseCar=buildRapierCar({wheel:'standard',mods:[],weightMass:0,comX:0,comY:0,comZ:0,workbenchBuild:cloneWorkbenchBuild({parts:[]})},frame(0),scene,world,RAPIER,0,{model:'f40',carIdx:0});
  const baseMass=baseCar.body.mass();
  baseCar.dispose();

  const shellCuts=[
    {nodes:[[-0.85,0.28,-0.75],[-0.85,0.28,0.75]],open:true,mode:'remove',trigger:'time',threshold:5},
    {nodes:[[-0.25,0.58,-0.32],[0.30,0.58,-0.32],[0.30,0.58,0.32],[-0.25,0.58,0.32]],open:false,mode:'release',trigger:'time',threshold:0.35},
  ];
  const cfg2={wheel:'standard',mods:[],weightMass:0,comX:0,comY:0,comZ:0,
    workbenchBuild:cloneWorkbenchBuild({parts:[],shellCuts})};
  const f40=buildRapierCar(cfg2,frame(0),scene,world,RAPIER,0,{model:'f40',carIdx:0});
  try{
    const startMass=f40.body.mass();
    if(!(startMass<baseMass-.0001))throw Error('f40 pre-race open cut did not reduce mass: '+startMass+' vs '+baseMass);
    const motion={position:new V(),velocity:new V()},spring={fired:false};
    f40.body.setLinvel({x:14,y:0,z:0},true);
    for(let i=0;i<=120;i++){
      motion.position.copy(f40.body.translation());motion.velocity.copy(f40.body.linvel());
      f40.applyForces(dt,i*dt,spring,frame(motion.position.x),3,.6,spline,motion,[],false);
      world.step();
      f40.captureCurrPose();
      f40.syncPose(1,dt);
    }
    const afterReleaseMass=f40.body.mass();
    if(!(afterReleaseMass<startMass-.0001))throw Error('f40 mid-race closed roof cut did not detach: '+afterReleaseMass+' vs '+startMass);
    f40.placeOnGrid(frame(0),0,road.handle,false);
    world.step();
    if(Math.abs(f40.body.mass()-startMass)>.001)throw Error('f40 reset mismatch: '+f40.body.mass()+' vs '+startMass);
    results.push('f40 multi-part open rear + closed roof');
  }finally{f40.dispose();world.free()}
}
