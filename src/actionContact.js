import {Vector3 as V, Quaternion as Q} from 'three';
import {pulse} from './actionRig.js?v=244';

// Stock bumper window in vehicle axes, mirrored for a rear switch.
const outer=3.58,halfWidth=.82;
export function bumperEnd(x,y,z){
  const distance=Math.abs(x);
  if(distance<=2.85||distance>=outer||Math.abs(z)>=halfWidth||Math.abs(y)>=.65)return null;
  return x>0?'front':'rear';
}

// Re-evaluate every tick, including after cooldown or a failed speed check.
// Ignore separating pairs and near-transverse cut-ins; no entry history.
export function bumper(motion,other,delta,forward,up,right){
  const x=delta.dot(forward);
  const end=bumperEnd(x,delta.dot(up),delta.dot(right));
  if(!end)return null;
  const closing=Math.sign(x)*(motion.velocity.dot(forward)-other.velocity.dot(forward));
  const lateral=motion.velocity.dot(right)-other.velocity.dot(right);
  return closing>Math.abs(lateral)*.25?end:null;
}

function activate(m,strength,peer){
  const a=m.a;
  const amount=a.motion==='buffer'?Math.max(.2,Math.min(1,strength/8)):1;
  if(!pulse(m,amount))return;
  const p=m.j.child;
  if(peer&&m.direction>0&&(a.motion==='extend'||a.motion==='swing')&&
      (Math.abs(p.n.z)>.55||Math.abs(p.center.x)>1)){
    m.pending={peer};
  }
}

// Front/rear actions share the bumper window, not the door's lane-change impulse.
export function signalBumper(m,end,impact,delta,forward,up,right){
  const a=m.a;
  if(a.trigger!==end||impact<a.impact)return;
  if(a.motion==='gate'){
    const n=m.j.child.n;
    const side=n.x*delta.dot(forward)+n.y*delta.dot(up)+n.z*delta.dot(right);
    if(side*(a.reverse?-1:1)<0)return;
  }
  // Proximity can start travel. Only a physical block on the moving panel
  // can transfer a reaction to another car (deployment checks blockedBy).
  activate(m,impact/3.6,null);
}

// Use actual Rapier contact manifolds from the last physics step. A sustained
// scrape is one event; do not keep firing as soon as the cooldown expires.
export function contactSensors(world,body,hull,rig){
  const sensors=rig.actuators.filter(m=>['left','right','hit','ground'].includes(m.a.trigger));
  if(!sensors.length)return null;
  const cols=[...hull,...Array.from(rig.nodes.values()).flatMap(n=>n.cols||[n.col])];
  const local=new V(),inverse=new Q(),offset=new V();
  let previous=new Set(),next=new Set(),ground=false,armed=false;
  function signal(face,strength,peer){
    for(const m of sensors){
      const a=m.a;
      if(a.trigger!==face&&!(a.trigger==='hit'&&face!=='ground'&&face!=='wall'))continue;
      if(peer&&strength*3.6<a.impact)continue;
      if(a.motion==='gate'&&peer&&local.dot(m.j.child.n)*(a.reverse?-1:1)<0)continue;
      activate(m,strength,peer);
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
        const face=Math.abs(local.x)>2*Math.abs(local.z)?'corner':(local.z>0?'right':'left');
        // Estimate the relative impact speed from the solved normal impulse.
        signal(face,impulse?impulse*(1/body.mass()+1/peer.mass()):offset.subVectors(peer.linvel(),body.linvel()).length(),peer);
      }
    }
    for(const col of cols)world.contactPairsWith(col,other=>touch(col,other));
    const swap=previous;previous=next;next=swap;
  };
}
