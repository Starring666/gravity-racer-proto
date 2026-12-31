import * as THREE from 'three';
import {prepareShell,disposeCutGeometry} from '../src/shellCut.js?v=262';
import {makeSkin,contour,carve,shellPieces} from '../src/skinGeometry.js';
import {skinPlans} from '../src/shellCutData.js?v=262';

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
disposeCutGeometry(keep,...pieces.map(p=>p.mesh));
geometry.dispose();material.dispose();
export const results=['shortest path on a flat surface','separate panels','area conservation','overlap rejection'];
