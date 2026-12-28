// Run with Node and the game's Three.js module path as the first argument.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {pathToFileURL} from 'node:url';
import {example} from '../src/jointTools.js';
import {copyLinks,newLink} from '../src/jointData.js';
import {computeBuildPhysics,decodeBlueprint,encodeBlueprint,cloneWorkbenchBuild} from '../src/workbenchData.js';
if(process.argv[2])registerHooks({resolve(id,ctx,next){
  if(id==='three')return {url:pathToFileURL(process.argv[2]).href,shortCircuit:true};
  return next(id,ctx);
}});
const THREE=await import('three');
const {mechanism}=await import('../src/mechanism.js');
let seq=0;
const id=()=>'p_test_'+ ++seq;
const build=cloneWorkbenchBuild({parts:[]});
example(build,[0,.3,0],id);
const [left,right,rod,spring]=build.links;
const saved=decodeBlueprint(encodeBlueprint(build));
assert.deepEqual(saved.links,build.links);
assert.equal(copyLinks([left,left],build.sheets),null);
assert.equal(copyLinks([left],[]),null);
assert.equal(copyLinks([{...left,b:right.a},{...right,b:left.a}],build.sheets),null);
assert.equal(copyLinks([{...left,travel:Infinity}],build.sheets),null);
assert.deepEqual(decodeBlueprint('GL2-'+btoa('{"p":[]}')).links,[]);
function create(links){
  const config={...build,links};
  const parts=computeBuildPhysics(config).resolvedExternals.map(part=>({part,mesh:new THREE.Group()}));
  return mechanism(config,parts,new THREE.Group());
}
const V=THREE.Vector3;
const rig=create(build.links);
rig.grab(left.a.key,new V());rig.pull(.21);
const [a,b]=rig.snapshot();
assert.ok(Math.abs(a-b)<.001&&b>.2);
rig.release(0);
for(let i=0;i<360;i++)rig.step(1/120);
assert.ok(rig.snapshot().every(v=>Math.abs(v)<.002));
rig.dispose();
const fixed=newLink(id(),'fixed',right.a,left.a);
const hinge={...left,kind:'hinge',axis:'y',limit:50};
const hinged=create([fixed,hinge]);
hinged.grab(right.a.key,new V());hinged.pull(4);
assert.ok(Math.abs(hinged.snapshot()[0]-50*Math.PI/180)<.001);
assert.ok(hinged.nodes.get(right.a.key).pos.equals(hinged.nodes.get(left.a.key).pos));
hinged.dispose();
const bearing=create([{...hinge,kind:'bearing'}]);
bearing.grab(left.a.key,new V());bearing.pull(8);
assert.equal(bearing.snapshot()[0],8);
bearing.dispose();
for(const links of [[spring],[hinge,right,spring],[left,right,rod,spring]]){
  const model=create(links);
  for(let i=0;i<900;i++){
    model.race(1/120,new V(Math.sin(i/45)*85,Math.cos(i/30)*50,0),new THREE.Quaternion());
    assert.ok(model.snapshot().every(Number.isFinite)&&[...model.nodes.values()].every(n=>Number.isFinite(n.world.lengthSq())));
  }
  model.dispose();
}
console.log('Linkage motion, coupling, limits and blueprint checks passed');
