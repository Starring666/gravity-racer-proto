import {plateGroups} from './undertray.js?v=226';
import {Vector3 as V, Quaternion as Q} from 'three';
import {pulse} from './actionRig.js?v=225';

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
  return RAPIER.ColliderDesc.convexHull(new Float32Array(vertices)).setCollisionGroups(plateGroups).setFriction(.18).setRestitution(.03);
}

// Use actual Rapier contact manifolds from the last physics step. A sustained
// scrape is one event; do not keep firing as soon as the cooldown expires.
export function contactSensors(world,body,hull,rig){
  const sensors=rig.actuators,cols=[...hull,...sensors.map(m=>m.j.child.col)];
  const local=new V(),inverse=new Q(),push=new V(),offset=new V();
  let previous=new Set(),next=new Set(),wall=false,ground=false,armed=false,lock=0;
  function signal(face,strength,peer){
    for(const m of sensors){
      const a=m.a;
      if(a.trigger!==face&&!(a.trigger==='hit'&&face!=='ground'&&face!=='wall'))continue;
      if(peer&&strength*3.6<a.impact)continue;
      if(a.motion==='gate'&&peer&&local.dot(m.j.child.n)*(a.reverse?-1:1)<0)continue;
      const amount=a.motion==='buffer'?Math.max(.2,Math.min(1,strength/8)):1;
      if(!pulse(m,amount))continue;
      const p=m.j.child;
      // A side paddle pushing off the other car. Only the strongest one
      // contributes so duplicates and mirrored pairs cannot stack impulse.
      if((face==='front'||face==='rear')&&a.motion==='swing'&&!a.reverse&&Math.abs(p.n.z)>.55){
        const reach=Math.min(1,p.area/.22)*Math.sin(Math.min(Math.PI/2,Math.abs(m.extent)));
        m.pending={peer:peer.handle,kick:reach*a.power*.055};
      }
    }

  }
  return (dt,frame,halfWidth,tel,enabled)=>{
    lock=Math.max(0,lock-dt);
    if(!enabled||!frame||frame.isGap){previous.clear();armed=false;for(const m of sensors)m.pending=null;return}
    if(armed&&tel.groundedCount>=2&&!ground)signal('ground',5);
    if(tel.rubbingWall&&!wall)signal('wall',5);
    ground=tel.groundedCount>=2;wall=!!tel.rubbingWall;
    armed=armed||ground;
    next.clear();
    inverse.copy(body.rotation()).invert();
    const origin=body.translation();
    function touch(col,other){
      const peer=other.parent();
      if(!peer?.isDynamic()||peer.handle===body.handle||next.has(peer.handle))return;
      let active=false,impulse=0;
      world.contactPair(col,other,m=>{
        if(!m.numSolverContacts())return;
        active=true;
        for(let i=0;i<m.numContacts();i++)impulse+=m.contactImpulse(i);
      });
      if(!active)return;
      next.add(peer.handle);
      if(!previous.has(peer.handle)){
        local.subVectors(peer.translation(),origin).applyQuaternion(inverse);
        const face=Math.abs(local.x)>2*Math.abs(local.z)?(local.x>0?'front':'rear'):(local.z>0?'right':'left');
        // Estimate the relative impact speed from the solved normal impulse.
        signal(face,impulse*(1/body.mass()+1/peer.mass()),peer);
      }
      let kick=0;
      for(const m of sensors)if(m.pending?.peer===peer.handle&&m.elapsed+dt>=m.a.delay){
        kick=Math.max(kick,m.pending.kick);m.pending=null;
      }
      if(!kick||lock>0||!ground||tel.speedKmh<14)return;
      const here=offset.subVectors(origin,frame.pos).dot(frame.R);
      const there=offset.subVectors(peer.translation(),frame.pos).dot(frame.R);
      const dir=Math.abs(here-there)>.18?Math.sign(here-there):(here>0?-1:1);
      const room=halfWidth-Math.max(here*dir,-there*dir)-.8;
      if(room<=0)return;
      // Equal and opposite lateral impulses. No engine thrust or free speed.
      const reduced=1/(1/body.mass()+1/peer.mass());
      push.copy(frame.R).multiplyScalar(dir*reduced*kick*Math.min(1,room));
      body.applyImpulse(push,true);peer.applyImpulse(push.negate(),true);lock=4;
    }
    for(const col of cols)world.contactPairsWith(col,other=>touch(col,other));
    for(const m of sensors)if(m.pending&&!next.has(m.pending.peer))m.pending=null;
    const swap=previous;previous=next;next=swap;
  };
}
