import assert from 'node:assert/strict';
import {footprint,snapFeatures,magnet,assembly,reflectedAssembly} from '../src/alignment.js';
import {newLink,sheetKey,framesFor,location} from '../src/jointData.js';
import {newSheet} from '../src/sheetData.js';
import {cloneWorkbenchBuild,encodeBlueprint,decodeBlueprint} from '../src/workbenchData.js';

assert.equal(magnet(.04,0,.005),true);
assert.equal(magnet(.07,0,.005),false);
assert.equal(magnet(.07,0,.005,true),true);
let sequence=0;
const id=()=>'p_t_'+ ++sequence;
const sheet=x=>newSheet(id(),'alu','rect',{at:[x,.5,.45],n:[0,1,0]});
const a=sheet(-.5),b=sheet(.6),other=sheet(1.3);
a.locked=true;
const end=p=>({key:sheetKey(p.id,false),point:[.2,-.1,.98]});
const base={key:'body',point:[.9,.35,.65]};
const hinge=newLink(id(),'hinge',end(a),base);
const slide=newLink(id(),'slide',end(b),base);
const rod=newLink(id(),'rod',end(a),end(b));
const independent=newLink(id(),'hinge',end(other),base);
const build={sheets:[a,b,other],links:[hinge,slide,rod,independent]};
const result=reflectedAssembly(build,hinge,id);
assert.equal(result.count,3);
assert.equal(result.sheets[2].mirror,false);
assert.equal(a.mirror,false);
assert.equal(assembly(result.links,result.links[0]).links.length,6);
const frames=framesFor(result.sheets);
for(const l of result.links.filter(l=>l.twin)){
  const m=result.links.find(x=>x.id===l.twin);
  for(const k of ['a','b']){
    const [x,y,z]=location(l[k],frames);
    assert.deepEqual(location(m[k],frames),[x,y,-z]);
  }
}
const clone=cloneWorkbenchBuild(result);
const restored=decodeBlueprint(encodeBlueprint(clone));
assert.equal(restored.sheets[0].locked,true);
assert.deepEqual(restored.links,clone.links);
assert.ok(reflectedAssembly(clone,clone.links[0],id).error);
console.log('Snap thresholds, component isolation, reflection and blueprint checks passed');

const features=(at,opts={})=>snapFeatures({at,free:1,pixel:.005,held:new Map(),
  span:[[-2,2],[0,1],[-1,1]],axles:[[1.32,.3,.78]],boards:[],anchors:[],...opts});
const source=footprint(a);
const mirror=features([-.48,.5,-.38],{boards:[source]});
assert.equal(mirror.get(0).label,'镜像对齐');
assert.equal(mirror.get(0).value,-.5);
assert.equal(mirror.get(2).value,-.45);
assert.equal(features([1.31,.5,.51]).get(0).value,1.32);
assert.equal(features([1.31,.5,.51]).get(2).value,.5);
assert.equal(features([.25,.5,.26],{boards:[source],blank:footprint(b)}).get(0).label,'边缘相接');
assert.equal(features([1.1,.51,-.8],{free:2,anchors:[[1.09,.5,.8]]}).get(1).label,'镜像对齐');
assert.equal(features([.67,.5,.23]).size,0);
