import {plateGroups} from './undertray.js?v=227';
import {Vector3 as V, Quaternion as Q} from 'three';
import {pulse} from './actionRig.js?v=232';

// Bake the cut outline in chassis coordinates once. The rigid transform is
// updated with the visible plate. Convex hulls bridge concave cutouts.
export function plateCollider(RAPIER,part){
  const p=part.sheet,vertices=[];
  for(const [x,y] of p.points)for(const h of [-.02,.98]){
    for(let i=0;i<3;i++){
      const v=part.anchor[i]+part.u[i]*p.length*x+part.v[i]*p.width*y+part.n[i]*h*p.thick;
      vertices.push((i===2&&part.mirror?-1:1)*v-[part.x,part.y,part.z][i]);
    }
  }
  const shape=RAPIER.ColliderDesc.convexHull(new Float32Array(vertices))
    .setCollisionGroups(plateGroups).setFriction(.18).setRestitution(.03);
  // Passive gates and buffers still need their normal contact response.
  if(['swing','extend'].includes(p.action.motion)&&!p.action.reverse)shape.setSolverGroups(0);
  return shape;
}

// Use actual Rapier contact manifolds from the last physics step. A sustained
// scrape is one event; do not keep firing as soon as the cooldown expires.
export function contactSensors(world,body,hull,rig){
  const sensors=rig.actuators,cols=[...hull,...sensors.map(m=>m.j.child.col)];
  const local=new V(),inverse=new Q(),offset=new V();
  let previous=new Set(),next=new Set(),ground=false,armed=false;
  function signal(face,strength,peer){
    for(const m of sensors){
      const a=m.a;
      if(a.trigger!==face&&!(a.trigger==='hit'&&face!=='ground'&&face!=='wall'))continue;
      if(peer&&strength*3.6<a.impact)continue;
      if(a.motion==='gate'&&peer&&local.dot(m.j.child.n)*(a.reverse?-1:1)<0)continue;
      const amount=a.motion==='buffer'?Math.max(.2,Math.min(1,strength/8)):1;
      if(!pulse(m,amount))continue;
      const p=m.j.child;
      if(peer&&m.direction>0&&(a.motion==='extend'||a.motion==='swing')&&
          (Math.abs(p.n.z)>.55||Math.abs(p.center.x)>1)){
        m.pending={peer};
      }
    }
  }
  return (frame,tel,enabled)=>{
    if(!enabled||!frame||frame.isGap){previous.clear();armed=false;for(const m of sensors)m.pending=null;return}
    if(armed&&tel.groundedCount>=2&&!ground)signal('ground',5);
    ground=tel.groundedCount>=2;
    armed=armed||ground;
    next.clear();
    inverse.copy(body.rotation()).invert();
    const origin=body.translation();
    function touch(col,other){
      const peer=other.parent();
      if(!peer?.isDynamic()||peer.handle===body.handle||next.has(peer.handle))return;
      let active=false,impulse=0;
      world.contactPair(col,other,m=>{
        for(let i=0;i<m.numContacts();i++)if(m.contactDist(i)<=.001){
          active=true;impulse+=m.contactImpulse(i);
        }
      });
      if(!active)return;
      next.add(peer.handle);
      if(!previous.has(peer.handle)){
        local.subVectors(peer.translation(),origin).applyQuaternion(inverse);
        const face=Math.abs(local.x)>2*Math.abs(local.z)?(local.x>0?'front':'rear'):(local.z>0?'right':'left');
        // Estimate the relative impact speed from the solved normal impulse.
        signal(face,impulse?impulse*(1/body.mass()+1/peer.mass()):offset.subVectors(peer.linvel(),body.linvel()).length(),peer);
      }
    }
    for(const col of cols)world.contactPairsWith(col,other=>touch(col,other));
    const swap=previous;previous=next;next=swap;
  };
}
