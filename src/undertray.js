import {Vector3} from 'three';

// The road belongs to bit 0. External parts belong to bit 1 and exclude only
// bit 0. Stock chassis and finish barriers retain Rapier's default all-bits mask.
export const roadGroups = 0x0001ffff;
export const plateGroups = 0x0002fffe;

export function probes(part) {
  if (part.mountId === 'front_lip') {
    const angle = part.aoaDeg * Math.PI / 180;
    const x = part.chord * .56, y = -.0275; // bottom leading corners of the endplates
    return [-1, 1].map(side => new Vector3(
      part.x + x * Math.cos(angle) + y * Math.sin(angle),
      part.y - x * Math.sin(angle) + y * Math.cos(angle),
      part.z + side * part.span * .5
    ));
  }
  const p = part.sheet;
  return p.points.flatMap(([x,y]) => [-.02,.98].map(h => {
    const v = new Vector3(...part.anchor)
      .addScaledVector(new Vector3(...part.u), x * p.length)
      .addScaledVector(new Vector3(...part.v), y * p.width)
      .addScaledVector(new Vector3(...part.n), h * p.thick);
    if (part.mirror) v.z *= -1;
    return v;
  }));
}

// Retain at most one patch per chassis quadrant. Opposite supports share
// the load instead of flipping the torque between two nearly level edges.
export function makeUndertray(parts,rig,scratch,mounted){
  const pads=mounted||[];
  for(const part of parts||[]){
    if(part.type!=='sheet'&&part.mountId!=='front_lip')continue;
    const node=part.sheet&&rig?.nodes.get(part.sheet.id+':'+part.mirror);
    pads.push({part,node,points:probes(part),material:{mu:.18,flex:.015}});
  }
  if(!pads.length)return null;
  const point=new Vector3(),relative=new Vector3();
  const force=new Vector3(),velocity=new Vector3(),arm=new Vector3();
  const patches=Array.from({length:4},()=>({contact:new Vector3(),normal:new Vector3()}));
  function sample(spline,frame,pos,orientation,width,pitExtra){
    let deepest=0;
    for(const patch of patches)patch.depth=0;
    for(const pad of pads){
      const {node,part}=pad;
      part.scrape=0;
      for(const v of pad.local||pad.points){
        point.copy(v);
        if(!pad.local&&node)point.applyQuaternion(node.rot).add(node.pos);
        const patch=patches[(point.x>0?2:0)+(point.z>0?1:0)];
        point.applyQuaternion(orientation).add(pos);
        if(relative.subVectors(point,frame.pos).dot(frame.U)>.06)continue;
        const s=spline.findNearestS(point,frame.s);
        const road=spline.sampleInto?spline.sampleInto(s,scratch):spline.sample(s);
        const lateral=relative.subVectors(point,road.pos).dot(road.R);
        const hw=width*(road.widthMult||1);
        if(road.isGap||lateral < -hw||lateral>hw+pitExtra)continue;
        const d=-relative.dot(road.U);
        if(d<=0)continue;
        if(!patch.depth||d-pad.material.flex>patch.depth-patch.material.flex){
          patch.depth=d;patch.material=pad.material;
          patch.contact.copy(point);patch.normal.copy(road.U);
        }
        const t=Math.max(0,Math.min(1,(d-pad.material.flex)/.16));
        part.scrape=Math.max(part.scrape,t*t*(3-2*t));
        deepest=Math.max(deepest,part.scrape);
      }
    }
    return deepest;
  }
  sample.resolve=(body,com,v,w,mass,dt,soap)=>{
    let sum=0,max=0;
    for(const patch of patches){
      const {depth,normal,contact,material}=patch;
      if(!depth)continue;
      arm.subVectors(contact,com);
      // Separate heave and edge velocity. The very low roll inertia of
      // a toy car cannot take full heave damping at a long lateral lever.
      const angular=velocity.crossVectors(w,arm).dot(normal);
      const damping=46*v.dot(normal)+6*angular/Math.max(1,arm.lengthSq());
      // A compliant lip skims joints, then carries weight. Limit rebound
      // even if a blueprint starts with the plate well below the floor.
      const travel=material.flex+.035;
      const soft=Math.min(1,depth/travel);
      const spring=soft*soft*(1.5*soft-damping)+1500*Math.max(0,depth-travel);
      patch.load=Math.min(100,Math.max(0,spring));
      patch.mu=soap ? .002 : material.mu*(.1+.9*soft**3);
      sum+=patch.load;max=Math.max(max,patch.load);
    }
    if(!sum)return;
    const scale=mass*max/sum;
    for(const patch of patches){
      if(!patch.depth||!patch.load)continue;
      const {contact,normal,mu,load}=patch;
      arm.subVectors(contact,com);
      velocity.crossVectors(w,arm).add(v);
      velocity.addScaledVector(normal,-velocity.dot(normal));
      const speed=velocity.length();
      const friction=Math.min(speed/dt,mu*load);
      force.copy(normal).multiplyScalar(scale*load);
      if(speed>1e-6)force.addScaledVector(velocity,-scale*friction/speed);
      contact.copy(com).addScaledVector(arm,Math.min(.75,.92/Math.max(.001,arm.length())));
      body.addForceAtPoint(force,contact,true);
    }
  };
  return sample;
}
