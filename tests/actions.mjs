// node tests/actions.mjs /path/to/three.module.js
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {pathToFileURL} from 'node:url';
import {action,canFollow,cleanFollowers,hasActionDoor} from '../src/actionData.js';
import {newSheet,copySheets,roller,attach,fitChildren,descendants} from '../src/sheetData.js';
import {computeBuildPhysics,cloneWorkbenchBuild,encodeBlueprint,decodeBlueprint} from '../src/workbenchData.js';
if(process.argv[2])registerHooks({resolve(id,ctx,next){
  if(id==='three')return {url:pathToFileURL(process.argv[2]).href,shortCircuit:true};
  return next(id,ctx);
}});
const {Group,Vector3,Quaternion}=await import('three');
const {mechanism}=await import('../src/mechanism.js');
const plate=id=>newSheet(id,'carbon','rect',{at:[0,.18,.75],n:[0,0,1]});
const door=plate('p_left'),flap=plate('p_flap');
const make=sheets=>cloneWorkbenchBuild({parts:[],sheets});
const before=computeBuildPhysics(make([door])).totalGrams;
door.action=action();
assert.ok(computeBuildPhysics(make([door])).totalGrams>before);
door.mirror=true;
flap.action={...action('follow','extend'),source:door.id};
const build=make([door,flap]);
assert.ok(hasActionDoor(build));
assert.deepEqual(decodeBlueprint(encodeBlueprint(build)).sheets,build.sheets);
assert.ok(!canFollow(build.sheets,door.id,flap.id));
assert.equal(copySheets([{...door,action:{...door.action,power:200}}]),null);
assert.equal(copySheets([flap]),null);
function rigFor(build){
  const parts=computeBuildPhysics(build).resolvedExternals.map(part=>({part,mesh:new Group()}));
  return mechanism(build,parts,new Group());
}
const rig=rigFor(build);
rig.demo(door.id);
const tick=(n,r=rig)=>{for(let i=0;i<n;i++)r.step(1/120)};
tick(45);
const [a,b,c]=rig.snapshot();
assert.ok(a>1.1&&a===b&&c>.3);
const positions=rig.actuators.slice(0,2).map(({j})=>j.child.center.clone().applyQuaternion(j.child.rot).add(j.child.pos));
assert.ok(positions[0].z>1&&Math.abs(positions[0].z+positions[1].z)<1e-6);
tick(240);
assert.deepEqual(rig.snapshot(),[0,0,0]);
rig.dispose();
delete door.action;
cleanFollowers([door,flap]);
assert.equal(flap.action,undefined);
const speed=plate('p_speed');
speed.action={...action('speed','extend'),delay:.2};
const live=rigFor(make([speed])),q=new Quaternion();
function drive(v,n){
  for(let i=0;i<n;i++)live.race(1/120,new Vector3(v,0,0),q);
  return live.snapshot()[0];
}
assert.equal(drive(20,60),0);
assert.equal(drive(40,15),0);
assert.ok(drive(40,60)>.3);
assert.equal(drive(15,180),0);
live.dispose();
console.log('Action triggers, deployment, return, mirroring, linkage, mass and persistence passed');

// A cut with two separated front tabs used to put the hinge in empty space.
for(const motion of ['swing','extend']){
  const piece=plate('p_slot');
  piece.action=action('front',motion);
  Object.assign(piece,{length:1.6,width:.72,at:[.55,.22,.71],dz:.25,spin:28,tilt:-18,mirror:true,
    pivot:[-.25,.18],points:[[-.5,-.5],[.5,-.5],[.5,-.23],[0,-.23],[0,.23],[.5,.23],[.5,.5],[-.5,.5]]});
  const r=rigFor(make([piece]));
  r.demo(piece.id);
  for(const t of [0,17,36,120]){
    tick(t,r);r.draw();
    for(const l of r.joints){
      const side=l.child.part.mirror?-1:1;
      assert.deepEqual(l.B.toArray(),[.55,.22,.71*side]);
      if(motion==='swing'){
        assert.equal(l.conf.a.point[0],.5);
        assert.ok(Math.abs(l.conf.a.point[1])>=.23);
        assert.ok(l.A.distanceTo(l.pivot)<1e-6);
      }else{
        assert.ok(l.pivot.distanceTo(new Vector3(.55,.22,.96*side))<1e-6);
        assert.ok(Math.abs(l.A.distanceTo(l.pivot)-Math.abs(l.q))<1e-6);
      }
    }
  }
  r.dispose();
}

{
  const base=plate('p_base'),wing=plate('p_wing');
  base.mirror=wing.mirror=true;
  base.action=action();
  wing.action={...action('follow','extend'),source:base.id};
  const top={at:[.15,.18,.78234],sheet:base.id,n:[0,0,1]};
  const wheel=roller('p_roller',top),stack=[base,wing,wheel];
  wheel.mirror=true;wheel.tilt=21;
  assert.ok(attach(wing,top,stack,0));
  assert.ok(attach(wheel,{...top,at:[.15,.18,.81468],sheet:wing.id},stack,.16));
  assert.equal(attach(base,{...top,sheet:wing.id},stack,0),false);
  assert.equal(descendants(stack,base.id).size,3);
  assert.ok(fitChildren(stack));
  base.length*=2;
  assert.ok(fitChildren(stack));
  assert.ok(Math.abs(wheel.at[0]-.30)<1e-6);
  const roundtrip=decodeBlueprint(encodeBlueprint(make(stack)));
  assert.equal(roundtrip.sheets.length,3);
  assert.equal(roundtrip.sheets[2].mount.id,wing.id);
  assert.equal(computeBuildPhysics(roundtrip).totalRollerCount,2);
  const r=rigFor(roundtrip);
  r.demo(base.id);tick(45,r);
  assert.ok(r.snapshot().every(t=>Math.abs(t)>.1));
  for(const mirror of [false,true]){
    const w=r.nodes.get(wheel.id+':'+mirror),p=r.nodes.get(wing.id+':'+mirror);
    assert.equal(w.path.length,2);
    assert.ok(w.rot.equals(p.rot)&&w.pos.equals(p.pos));
    const live=w.center.clone().applyQuaternion(w.rot).add(w.pos);
    assert.ok(live.distanceTo(w.center)>.2);
  }
  const corrupt=structuredClone(stack);
  corrupt[0].mount=structuredClone(wheel.mount);
  assert.equal(copySheets(corrupt),null);
  r.dispose();
  console.log('Nested panels, mirrored roller, resize, actions, blueprint and cycle checks passed');
}
