import {assistedKick,panelTime} from './harvest.js?v=244';
import {Vector3,Quaternion} from 'three';
import {plateGroups} from './undertray.js?v=233';

const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const curve=[[0,0],[20,.30],[40,.60],[65,1],[80,1.2],[100,1.5]];
export function powerScale(power){
  for(let i=1;i<curve.length;i++){
    const [x,y]=curve[i-1],[x1,y1]=curve[i];
    if(power<=x1)return y+(y1-y)*clamp((power-x)/(x1-x),0,1);
  }
  return 1.5;
}

export function effectivePower(m){
  const {j,a,extent}=m;
  const reach=j.slide?Math.abs(extent)/.32:Math.sin(Math.min(Math.PI/2,Math.abs(extent)))/Math.sin(65*Math.PI/180);
  return powerScale(a.power)*Math.min(1,j.child.area/.22)*Math.min(1,reach);
}

// Query the same pieces as the contact solver. Limiting a joint must also
// check its followers, including a fixed blank attached to a moving arm.
export function strokeLimiter(world,body,rig,RAPIER,pads){
  const pos=new Vector3(),point=new Vector3(),worldRot=new Quaternion();
  const origin=new Vector3(),orientation=new Quaternion();
  let frame,width,height,others,peer,rail,spline;
  const scratch={pos:new Vector3(),T:new Vector3(),U:new Vector3(),R:new Vector3()};
  const branches=new Map();
  for(const j of rig.joints){
    const parts=[];
    for(const pad of pads){
      if(!pad.part.sheet)continue;
      const node=rig.nodes.get(pad.part.sheet.id+':'+pad.part.mirror);
      if(node?.path.includes(j))parts.push({pad,node});
    }
    branches.set(j,parts);
  }
  function collide(c){peer=c.parent();return false}
  function blocked(j,q){
    if(j.q!==q){j.q=q;rig.samplePose()}
    peer=null;rail=0;
    for(const {node:n,pad} of branches.get(j)){
      pos.copy(n.center).applyQuaternion(n.rot).add(n.pos).applyQuaternion(orientation).add(origin);
      worldRot.multiplyQuaternions(orientation,n.rot);
      if(others)world.intersectionsWithShape(pos,worldRot,pad.col.shape,collide,
        RAPIER.QueryFilterFlags.ONLY_DYNAMIC,plateGroups,undefined,body);
      if(peer)return true;
      if(!frame||frame.isGap)continue;
      let low=Infinity,high=-Infinity,left=Infinity,right=-Infinity;
      for(const v of pad.points){
        point.subVectors(v,n.center).applyQuaternion(worldRot).add(pos).sub(frame.pos);
        const h=point.dot(frame.U),lat=point.dot(frame.R);
        low=Math.min(low,h);high=Math.max(high,h);
        left=Math.min(left,lat);right=Math.max(right,lat);
      }
      if(width&&high>=0&&low<=height+.005&&(left< -width-.004||right>width+.004)){
        rail=right>width?1:-1;return true;
      }
      if(low< -pad.material.flex&&(!width||left<width&&right> -width)){
        if(!spline)return true;
        // Confirm the local deck at the tip, not the tangent across a gap.
        for(const v of pad.points){
          point.subVectors(v,n.center).applyQuaternion(worldRot).add(pos);
          if(point.dot(frame.U)-frame.pos.dot(frame.U)>=-pad.material.flex)continue;
          const s=spline.findNearestS(point,frame.s);
          const road=spline.sampleInto?spline.sampleInto(s,scratch):spline.sample(s);
          if(!road.isGap&&point.sub(road.pos).dot(road.U)< -pad.material.flex)return true;
        }
      }
    }
    return false;
  }
  function limit(j){
    const m=j.motor,goal=j.q;
    if(m){
      m.previousBlock=m.blockedBy?.handle;m.blockedBy=null;m.rail=0;
      m.opening=Math.abs(goal)>=Math.abs(j.before);
    }
    if(Math.abs(goal)<.0001||!branches.get(j).length)return;
    const steps=Math.max(1,Math.ceil(Math.abs(goal-j.before)/(j.slide ? .05 : .10)));
    let lo=j.before;
    for(let i=1;i<=steps;i++){
      const q=j.before+(goal-j.before)*i/steps;
      if(!blocked(j,q)){lo=q;continue}
      if(m){m.blockedBy=peer;m.rail=rail}
      // A moving neighbour can compress a previously extended mechanism.
      // Always allow it to escape back towards its mount.
      if(i===1&&blocked(j,lo))lo=0;
      let hi=q;
      for(let k=0;k<6;k++){
        const mid=(lo+hi)*.5;
        if(blocked(j,mid))hi=mid;else lo=mid;
      }
      j.q=lo;j.speed=0;rig.samplePose();
      return;
    }
    j.q=goal;
  }
  return (p,r,fr,hw,h,near,track)=>{
    origin.copy(p);orientation.copy(r);frame=fr;width=hw;height=h;others=near;spline=track;
    return limit;
  };
}

// Spring reaction is applied at the centre of mass. Do not let a solver
// penetration at the tip of a long panel become a second angular impulse.
export function deployment(body,rig){
  const delta=new Vector3(),force=new Vector3(),up=new Vector3(),forward=new Vector3();
  let assist=0,active=0,lock=0,dir=0,strength=0,brake=false,spent=0,travel=1;
  function start(m,peer,fr,hw,halfW){
    if(lock>0||!peer?.isValid())return;
    const here=delta.subVectors(body.translation(),fr.pos).dot(fr.R);
    const there=delta.subVectors(peer.translation(),fr.pos).dot(fr.R);
    if(Math.abs(delta.dot(fr.T))>5||Math.abs(there-here)>4)return;
    const left=Math.min(here+hw-halfW,there+hw-2*halfW);
    const right=Math.min(hw-here-halfW,hw-there-2*halfW);
    const diff=here-there;
    // A side strike may never push us through the adjacent car.
    dir=Math.abs(diff)>.2?Math.sign(diff):(right>=left?1:-1);
    const room=dir>0?right:left;
    if(room<=.08)return;
    strength=effectivePower(m)*clamp(room/1.2,0,1);
    if(strength<.02)return;
    active=.55;brake=false;lock=4*Math.max(.65,powerScale(m.a.power));
    spent=.02*strength*strength;
    const mass=body.mass();
    const kick=Math.min(12.5*strength,Math.sqrt(96*room));
    assist=(Math.min(assistedKick(m,kick,mass,dir*delta.copy(body.linvel()).dot(fr.R)),Math.sqrt(96*room))-kick)/panelTime;
    body.applyImpulse(force.copy(fr.R).multiplyScalar(dir*mass*kick),true);
    const peerRoom=hw+dir*there-halfW;
    if(peerRoom>.1)peer.applyImpulse(force.copy(fr.R).multiplyScalar(-dir*peer.mass()*
      Math.min(2.1*strength,kick*.18,peerRoom*2)),true);
  }
  return function update(dt,fr,hw,halfW,grounded,enabled,orientation,velocity){
    spent=0;lock=Math.max(0,lock-dt);
    const ready=enabled&&fr&&!fr.isGap&&grounded>=2&&velocity.lengthSq()>16;
    let best=null,peer=null;
    for(const m of rig.actuators){
      // Bumper-driven doors already receive the stock lane-change impulse.
      if(m.bumper)continue;
      const p=m.pending;
      if(p&&(!ready||m.elapsed<0)){m.pending=null;continue}
      const release=p&&m.elapsed>=m.a.delay;
      if(release)m.pending=null;
      const hit=release?p.peer:m.blockedBy;
      if(!ready||!hit||lock>0||m.direction<=0||!['swing','extend'].includes(m.a.motion))continue;
      if(!release&&(hit.handle===m.previousBlock||!m.opening))continue;
      if(!best||effectivePower(m)>effectivePower(best)){best=m;peer=hit}
    }
    if(best)start(best,peer,fr,hw,halfW);
    if(!active)return spent;
    if(!enabled||!fr||fr.isGap){active=0;return spent}
    const elapsed=.55-active;
    active=Math.max(0,active-dt);
    const mass=body.mass(),v=delta.copy(body.linvel()).dot(fr.R);
    const room=hw-halfW-dir*delta.subVectors(body.translation(),fr.pos).dot(fr.R);
    const target=dir*v;
    if(elapsed>=.24||room<.15+Math.max(0,target)*.09+Math.max(0,target)**2/96)brake=true;
    if(grounded>=2){
      const a=brake?clamp(-v*14,-48,48):dir*(68*strength+assist*Math.min(1,(panelTime-elapsed)/dt));
      body.addForce(force.copy(fr.R).multiplyScalar(mass*a),true);
    }
    const av=delta.copy(body.angvel());
    up.set(0,1,0).applyQuaternion(orientation);
    forward.set(1,0,0).applyQuaternion(orientation);
    if(elapsed<dt)travel=forward.dot(fr.T)<0?-1:1;
    const yaw=travel*forward.dot(fr.R)*28-av.dot(fr.U)*6.5;
    const roll=up.dot(fr.R)*-26-av.dot(fr.T)*5;
    force.copy(fr.U).multiplyScalar(clamp(yaw,-26,26)).addScaledVector(fr.T,clamp(roll,-18,18));
    body.addTorque(force.multiplyScalar(mass),true);
    return spent;
  };
}
