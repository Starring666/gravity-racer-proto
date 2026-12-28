// Import from the game page. The same GLB must work from the preset and
// the file picker, with independent tyres in each vehicle instance.
import {prepareFacetCar} from '../src/facetCar.js?v=230';
const file=await (await fetch(new URL('../assets/w11.glb',import.meta.url))).arrayBuffer();
const model=await prepareFacetCar(file);
const flipped=await prepareFacetCar(file,{flip:true});
try{
  const a=model.instantiate(),b=model.instantiate();
  if(!model.rolling||a.wheels.some(w=>!w.children.length)||a.radii.some(r=>!(r>.18&&r<.22)))
    throw Error('W11 wheel fit');
  if(a.widths[0]>=a.widths[2]||a.widths[0]!==flipped.instantiate().widths[2])
    throw Error('W11 front/rear alignment');
  a.wheels[0].rotateZ(.6);
  if(b.wheels[0].rotation.z!==0)throw Error('Shared wheel transform');
}finally{model.dispose();flipped.dispose()}
const encode=s=>new TextEncoder().encode(s).buffer;
const merged=await prepareFacetCar(encode('v 0 0 0\nv 1 0 4\nv 0 1 0\nv 2 0 0\nf 1 2 3\nf 2 3 4\n'),{format:'obj'});
if(merged.rolling||merged.triangles!==2)throw Error('OBJ fallback');
merged.dispose();
const external=encode(JSON.stringify({asset:{version:'2.0'},buffers:[{uri:'missing.bin'}]}));
let rejected=false;
try{await prepareFacetCar(external)}catch{rejected=true}
if(!rejected)throw Error('External resources should be rejected');
export const results={triangles:model.triangles,rolling:model.rolling};
