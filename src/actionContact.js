import {Vector3 as V, Quaternion as Q} from 'three';
import {pulse} from './actionRig.js?v=238';

// Stock bumper window in vehicle axes, mirrored for a rear switch.
const outer=3.58,halfWidth=.82;
export function bumperEnd(x,y,z){
  const distance=Math.abs(x);
  if(distance<=2.85||distance>=outer||Math.abs(z)>=halfWidth||Math.abs(y)>=.65)return null;
  return x>0?'front':'rear';
}

// Resolve a single arrival, not continuous occupancy of the bumper box.
// Motion snapshots have stable identity for the lifetime of the race.
export function bumperSwitch(){
  const inside=new WeakMap(),relative=new V();
  return (motion,other,delta,forward,up,right)=>{
    const x=delta.dot(forward),z=delta.dot(right);
    const end=bumperEnd(x,delta.dot(up),z);
    if(!end){inside.delete(other);return null}
    if(inside.get(other)===end)return null;
    inside.set(other,end);
    relative.subVectors(motion.velocity,other.velocity);
    const closing=Math.sign(x)*relative.dot(forward);
    const lateral=relative.dot(right);
    if(closing<=Math.abs(lateral))return null;
    // Trace back to the outer face. Even a shallow cut-in may have
    // entered through the side rather than the front of the window.
    const entryZ=z+lateral*(outer-Math.abs(x))/closing;
    return Math.abs(entryZ)<halfWidth?end:null;
  };
}

// Use actual Rapier contact manifolds from the last physics step. A sustained
// scrape is one event; do not keep firing as soon as the cooldown expires.
export function contactSensors(world,body,hull,rig){
  const sensors=rig.actuators,cols=[...hull,...Array.from(rig.nodes.values()).flatMap(n=>n.cols||[n.col])];
  const local=new V(),inverse=new Q(),offset=new V(),normal=new V();
  let previous=new Set(),next=new Set(),ground=false,armed=false;
  function signal(face,strength,peer){
    for(const m of sensors){
      const a=m.a;
      // Bumper doors use the same pre-contact snapshot as the stock car.
      if(m.bumper)continue;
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
      let active=false,impulse=0,longitudinal=false;
      world.contactPair(col,other,m=>{
        for(let i=0;i<m.numContacts();i++)if(m.contactDist(i)<=.001){
          active=true;impulse+=m.contactImpulse(i);
          normal.copy(m.normal()).applyQuaternion(inverse);
          if(Math.abs(normal.x)>Math.max(Math.abs(normal.z),Math.abs(normal.y)))longitudinal=true;
        }
      });
      if(!active)return;
      next.add(peer.handle);
      if(!previous.has(peer.handle)){
        local.subVectors(peer.translation(),origin).applyQuaternion(inverse);
        const face=(longitudinal&&bumperEnd(local.x,local.y,local.z))||
          (Math.abs(local.x)>2*Math.abs(local.z)?'corner':(local.z>0?'right':'left'));
        // Estimate the relative impact speed from the solved normal impulse.
        signal(face,impulse?impulse*(1/body.mass()+1/peer.mass()):offset.subVectors(peer.linvel(),body.linvel()).length(),peer);
      }
    }
    for(const col of cols)world.contactPairsWith(col,other=>touch(col,other));
    const swap=previous;previous=next;next=swap;
  };
}
