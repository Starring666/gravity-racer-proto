// node tests/tunnelPose.mjs /path/to/three.module.js
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {pathToFileURL} from 'node:url';
import {action} from '../src/actionData.js';
import {newSheet} from '../src/sheetData.js';
import {computeBuildPhysics,cloneWorkbenchBuild} from '../src/workbenchData.js';
import {tunnelPose} from '../src/tunnelPose.js';
if(process.argv[2])registerHooks({resolve(id,ctx,next){
  if(id==='three')return {url:pathToFileURL(process.argv[2]).href,shortCircuit:true};
  return next(id,ctx);
}});
const {Group,Mesh,BoxGeometry,Vector3}=await import('three');
const {mechanism}=await import('../src/mechanism.js');
const door=newSheet('p_door','carbon','rect',{at:[0,.15,.75],n:[0,0,1]});
door.action=action();door.mirror=true;
const wing=newSheet('p_wing','carbon','rect',{at:[-1,.55,0],n:[0,1,0]});
wing.action=action('speed');
const follower=newSheet('p_flap','carbon','rect',{at:[-1.2,.4,0],n:[0,1,0]});
follower.action={...action('follow','extend'),source:wing.id};
const build=cloneWorkbenchBuild({parts:[],sheets:[door,wing,follower]});
const initial=JSON.stringify(build);
const aeroParts=computeBuildPhysics(build).resolvedExternals;
const rig=mechanism(build,aeroParts.map(part=>({part,mesh:new Group()})),new Group());
const car={mechanismRig:rig,tunnelDoors:[],aeroParts};
const {bodyGrid,makeAero}=await import('../src/aero.js');
const root=new Group().add(new Mesh(new BoxGeometry(3,.48,1.45)));
const read=makeAero(bodyGrid(root),root,aeroParts,rig,new Map(),null,[]);
const sizes=[{radius:.18,half:.05}],anchors=[new Vector3(0,0,0)];
function panelAero(){
  const d=read(sizes,anchors,null,{radius:.18,restLen:.15},false);
  return {pressure:d[1],down:d.slice(5),offset:d[4]};
}
const pose=tunnelPose(car,{workbenchBuild:build});
assert.equal(pose.controls.length,2);
pose.apply([],60);
const closed=panelAero();
pose.apply([1],60);
const both=panelAero();
pose.controls[0].side=1;
pose.apply([1],60);
const one=panelAero();
assert.ok(both.pressure>one.pressure&&one.pressure>closed.pressure);
assert.ok(Math.abs(one.offset)>Math.abs(both.offset)+.03);
assert.equal(rig.snapshot()[1],0);
pose.apply([1],120);
assert.ok(Math.abs(panelAero().down[2])>.0001);
assert.equal(rig.snapshot()[3],follower.action.travel);
pose.apply([0,0],120);
assert.deepEqual(panelAero(),closed);
assert.equal(JSON.stringify(build),initial);
rig.dispose();

// A panel inside a sealed shell must not add a second pressure surface.
const {resolveSheet}=await import('../src/sheetData.js');
const inset=newSheet('p_inner','carbon','rect',{at:[0,0,0],n:[1,0,0]});
inset.length=.2;inset.width=.2;inset.tilt=25;
const measure=parts=>makeAero(bodyGrid(root),root,parts,null,new Map(),null,[])
  (sizes,anchors,null,{radius:.18,restLen:.15},false);
const covered=measure([resolveSheet(inset)]);
assert.deepEqual(covered.slice(0,5),measure([]));
assert.equal(Math.abs(covered[5]),0);
const {powerScale}=await import('../src/deployment.js');
assert.deepEqual([20,40,65,80,100].map(powerScale),[.3,.6,1,1.2,1.5]);
