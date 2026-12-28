import {Vector3} from 'three';

// The road belongs to bit 0. Moving plates belong to bit 1 and exclude only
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

// Let flexible trim skim the deck. Suspension and chassis skids do all the
// lifting. Use only the deepest scrape, independent of vertex or plate count.
export function makeUndertray(parts,rig,scratch) {
  const pads=[];
  for(const part of parts||[]){
    if(part.type!=='sheet'&&part.mountId!=='front_lip')continue;
    const node=part.sheet&&rig?.nodes.get(part.sheet.id+':'+part.mirror);
    pads.push({part,node,points:probes(part)});
  }
  if(!pads.length)return null;
  const world=new Vector3(),relative=new Vector3(),lowest=new Vector3();
  return (spline,frame,pos,orientation,width,pitExtra)=>{
    let deepest=0;
    for(const pad of pads){
      const {node,part,points}=pad;
      let min=Infinity;
      // Select the low point cheaply in the local road plane, then query
      // the curved deck at that point once per plate, never per vertex.
      for(const point of points){
        world.copy(point);
        if(node)world.applyQuaternion(node.rot).add(node.pos);
        world.applyQuaternion(orientation).add(pos);
        const height=relative.subVectors(world,frame.pos).dot(frame.U);
        if(height<min){min=height;lowest.copy(world)}
      }
      const s=spline.findNearestS(lowest,frame.s);
      const road=spline.sampleInto?spline.sampleInto(s,scratch):spline.sample(s);
      const lateral=relative.subVectors(lowest,road.pos).dot(road.R);
      const hw=width*(road.widthMult||1);
      const depth=road.isGap||lateral < -hw||lateral>hw+pitExtra?0:-relative.dot(road.U);
      // 0.02 local units (~0.44 mm on the model) of free flex, then
      // continuous sliding resistance, saturated even for extreme builds.
      const t=Math.min(1,Math.max(0,(depth-.02)/.16));
      part.scrape=t*t*(3-2*t);
      deepest=Math.max(deepest,part.scrape);
    }
    return deepest;
  };
}
