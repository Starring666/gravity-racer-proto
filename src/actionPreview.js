import * as THREE from 'three';
import {sensors} from './actionData.js?v=225';

const V=THREE.Vector3;
const clamp=n=>Math.max(0,Math.min(1,n));
const smooth=t=>t*t*(3-2*t);

// Only the incoming object moves. Borrow the actual car geometry, never its
// materials or physics state. Decorations are owned by this short-lived scene.
export function previewScene(scene,stage,car,panels,trigger,side,target,fire,reduced,source){
  const root=new THREE.Group(),materials=[],owned=[];
  const impact=['front','rear','left','right','hit','wall','ground'].includes(trigger);
  const start=performance.now(),duration=impact ? .53 : .34;
  let fired=false;
  const box=new THREE.BoxGeometry(1,1,1);
  owned.push(box);scene.add(root);
  function material(color,opacity){
    const m=new THREE.MeshBasicMaterial({color,transparent:true,opacity,depthWrite:false});
    materials.push([m,opacity]);return m;
  }
  const accent=material(0xff8646,.96),ice=material(0x80e4ff,.9),stone=material(0x8795ab,.72);
  function block(x,y,z,w,h,d,m){
    const part=new THREE.Mesh(box,m);
    part.position.set(x,y,z);part.scale.set(w,h,d);root.add(part);
    return part;
  }
  const label=document.createElement('div');
  label.className='wb-signal';
  label.innerHTML='<span></span><b></b>';
  const ring=label.firstChild,badge=label.lastChild;
  badge.textContent=sensors[trigger];
  stage.append(label);
  const a=car.halfL,b=car.halfW,h=car.rootGroup.position.y;
  const normal=new V(),contact=new V(0,h,0);
  const trail=[];
  let link;
  let distance=0;
  if(trigger==='wall'){
    normal.z=side;contact.z=b*side;
    block(0,.24,0,2*a+.45,.48,.085,stone);
    block(0,.49,0,2*a+.45,.035,.10,accent);
    for(let i=-5;i<=5;i++)block(i*a/5,.27,-side*.05,.06,.29,.012,ice).rotation.z=-.36;
    distance=b+.04;
  }else if(trigger==='ground'){
    normal.y=-1;contact.y=.02;
    block(0,-.035,0,2*a+.5,.07,2*b+.4,stone);
    for(const z of [-b,b])block(0,.01,z,2*a+.5,.02,.035,accent);
  }else if(impact){
    if(trigger==='front'||trigger==='rear')normal.x=trigger==='front'?1:-1;
    else normal.z=trigger==='left'?-1:trigger==='right'?1:side;
    const radius=normal.x?a:b;
    contact.addScaledVector(normal,radius);
    const ghost=new THREE.Group();
    const body=new THREE.MeshStandardMaterial({
      color:0x61b7e5,roughness:.35,metalness:.26,flatShading:true,
      emissive:0x103347,transparent:true,opacity:.85
    });
    materials.push([body,.85]);
    const glass=material(0x18394f,.84);
    for(const group of [car.rootGroup,...car.wheelMeshes]){
      group.updateMatrixWorld(true);
      group.traverseVisible(obj=>{
        if(!obj.isMesh||obj.userData.hardware)return;
        for(let parent=obj;parent;parent=parent.parent)if(parent===panels)return;
        const mesh=new THREE.Mesh(obj.geometry,group===car.rootGroup&&obj.material?.opacity!==0&&!(obj.material?.transparent&&obj.material.opacity<.9)?body:glass);
        mesh.matrixAutoUpdate=false;mesh.matrix.copy(obj.matrixWorld);ghost.add(mesh);
      });
    }
    ghost.scale.setScalar(.58);root.add(ghost);
    distance=radius*1.58;
    block(-normal.x*.58*a,.22,-normal.z*.58*b,normal.x ? .035 : a*1.05,.045,normal.x ? b*1.05 : .035,accent);
  }else{
    contact.copy(target);
    if(trigger==='inertia')normal.z=side;
    else normal.x=1;
    if(trigger==='follow'){
      const from=source||new V(-a*.74,h,b*side);
      const vector=target.clone().sub(from),length=vector.length();
      const arrow=block(0,0,0,length,.012,.012,ice);
      arrow.position.lerpVectors(from,target,.5);
      if(length)arrow.quaternion.setFromUnitVectors(new V(1,0,0),vector.normalize());
      const pulse=block(0,0,0,.13,.13,.13,accent);
      link=k=>pulse.position.lerpVectors(from,target,k);
    }else{
      for(let i=0;i<14;i++){
        const line=block(0,0,0,.45+(i%4)*.19,.014,.014,trigger==='air'?ice:accent);
        if(trigger==='inertia')line.rotation.y=Math.PI/2;
        trail.push(line);
      }
    }
  }
  function update(project,w,hSafe){
    const t=reduced?duration+.13:(performance.now()-start)/1000;
    const before=1-smooth(clamp(t/duration)),after=Math.max(0,t-duration);
    if(!fired&&t>=duration){fired=true;fire()}
    link?.(1-before);
    const fade=1-smooth(clamp((after-.14)/.45));
    for(const [m,o] of materials)m.opacity=o*fade;
    if(impact){
      const away=smooth(clamp((after-.08)/.5));
      root.position.copy(normal).multiplyScalar(distance+before*.96+away*(trigger==='wall'?1.4:.64));
      if(trigger==='wall')root.rotation.y=side*away*.11;
    }else{
      for(let i=0;i<trail.length;i++){
        const u=(((i*.41+t*(trigger==='speed'?1.65:1))%1)-.5)*4.6;
        const z=(i%2?-1:1)*(b+.13+(i%3)*.1);
        const y=.15+i%5*.16;
        trail[i].position.set(trigger==='inertia'?z:u,y,trigger==='inertia'?u*side:z);
        if(trigger==='air')trail[i].position.set(-u,y+.46+.23*Math.cos(u*1.5),(i%7-3)*b/3);
      }
    }
    const [x,y]=project(contact);
    if(trigger==='speed')badge.textContent='加速 · '+Math.round(100*(1-before))+'%';
    const cx=Math.max(16,Math.min(w-16,x)),cy=Math.max(18,Math.min(hSafe-18,y));
    label.style.transform='translate('+cx+'px,'+cy+'px)';
    badge.style.left=Math.min(w-66,Math.max(66,cx))-cx+'px';
    badge.style.top=cy<78?'40px':'-46px';
    label.style.opacity=fade;
    ring.hidden=!impact||!fired;
    ring.style.transform='scale('+(.38+smooth(clamp(after/.38))*1.35)+')';
    ring.style.opacity=1-clamp(after/.47);
    if(impact&&fired)badge.textContent=trigger==='ground'?'接地 · 落地':'撞击 · '+sensors[trigger];
    return !reduced&&after<.61;
  }
  return {update,dispose(){
    root.removeFromParent();label.remove();
    for(const geo of owned)geo.dispose();
    for(const [m] of materials)m.dispose();
  }};
}
