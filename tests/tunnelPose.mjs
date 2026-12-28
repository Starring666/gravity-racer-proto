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
const {sheetMesh}=await import('../src/sheetMesh.js');
const panels=parts=>parts.map(part=>({part,mesh:sheetMesh(part)}));
const pieces=panels(aeroParts);
const rig=mechanism(build,pieces,new Group());
const car={mechanismRig:rig,tunnelDoors:[],aeroParts};
const {makeAero}=await import('../src/aero.js');
const root=new Group().add(new Mesh(new BoxGeometry(3,.48,1.45)));
const geometry=draw=>{draw(root);return -.3};
const projection=makeAero({build:geometry,panels:pieces,rig});
function panelAero(){
  const d=projection.read();
  return {pressure:d[1],down:d[5],offset:d[4]};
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
assert.ok(Math.abs(panelAero().down-one.down)>.0001);
assert.equal(rig.snapshot()[3],follower.action.travel);
pose.apply([0,0],120);
assert.deepEqual(panelAero(),closed);
assert.equal(JSON.stringify(build),initial);
rig.dispose();

// A panel inside a sealed shell must not add a second pressure surface.
const {resolveSheet}=await import('../src/sheetData.js');
const inset=newSheet('p_inner','carbon','rect',{at:[0,0,0],n:[1,0,0]});
inset.length=.2;inset.width=.2;inset.tilt=25;
const measure=parts=>makeAero({build:geometry,panels:panels(parts)}).read();
assert.deepEqual(measure([resolveSheet(inset)]),measure([]));
const {powerScale}=await import('../src/deployment.js');
assert.deepEqual([20,40,65,80,100].map(powerScale),[.3,.6,1,1.2,1.5]);
