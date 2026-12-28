import {Vector3} from 'three';
import {probes} from './undertray.js?v=227';
import {pulse} from './actionRig.js?v=225';

// Guardrails are analytical, not part of the road collision mesh. Follow
// the cut outline and the joint transform rather than the original chassis.
export function panelRail(parts,rig,body,scratch){
  const pads=[];
  for(const {part} of parts){
    const node=rig?.nodes.get(part.sheet.id+':'+part.mirror);
    const m=node?.joint?.motor;
    if(m||Math.abs(part.n[2])>.55)pads.push({m,node,points:probes(part),touch:0,was:0});
  }
  if(!pads.length)return null;
  const point=new Vector3(),offset=new Vector3(),tip=new Vector3();
  let cooldown=0;
  return function rail(dt,spline,fr,pos,rotation,hw,height,side,enabled){
    cooldown=Math.max(0,cooldown-dt);
    if(!enabled||!spline||!fr||fr.isGap){
      for(const p of pads){p.touch=p.was=0}
      return 0;
    }
    const center=offset.subVectors(pos,fr.pos).dot(fr.R);
    const yCenter=offset.dot(fr.U);
    const velocity=body.linvel();
    let best=0,wall=0;
    for(const pad of pads){
      const {m,points,node}=pad;
      const opening=m?Math.max(0,m.j.q/m.extent):0;
      // Reject pads away from either wall before querying the local spline.
      let far=0;
      for(const v of points){
        point.copy(v);
        if(node)point.applyQuaternion(node.rot).add(node.pos);
        point.applyQuaternion(rotation);
        const lateral=center+point.dot(fr.R);
        const y=point.dot(fr.U)+yCenter;
        if(y<-.04||y>height+.025||Math.abs(lateral)<=Math.abs(far))continue;
        far=lateral;tip.copy(point).add(pos);
      }
      let contact=0;
      if(far&&Math.abs(far)>hw*(fr.widthMult||1)-.45){
        const s=spline.findNearestS(tip,fr.s);
        const local=spline.sampleInto?spline.sampleInto(s,scratch):spline.sample(s);
        const lateral=offset.subVectors(tip,local.pos).dot(local.R);
        const h=offset.dot(local.U);
        if(!local.isGap&&h>=-.04&&h<=height+.025&&Math.abs(lateral)>=hw*(local.widthMult||1)-.012)
          contact=Math.sign(lateral);
      }
      const a=m?.a;
      const door=a?.motion==='swing'&&!a.reverse&&Math.abs(node.n.z)>.55;
      const sideHit=side&&far&&Math.sign(far-center)===side;
      const trigger=contact||(sideHit?side:0);
      const sideSensor=node?.center.z>0?'right':'left';
      if(m&&trigger&&!pad.touch&&(a.trigger==='wall'||(door&&['front','hit',sideSensor].includes(a.trigger)))){
        pulse(m);
      }
      pad.touch=trigger;
      if(contact){
        const approach=fr.R.dot(velocity)*contact;
        const strike=opening>.03&&(!pad.was||opening>pad.was+.001);

        // No stacking or repeated pumping while scraping. A retracted plate
        // can cushion incoming speed but cannot launch a car from rest.
        let spring=0;
        if(strike&&!cooldown&&m.direction>0){
          const power=a.power*.01*Math.min(1,node.area/.20);
          const reach=m.j.slide?Math.abs(m.extent):Math.sin(Math.min(Math.PI/2,Math.abs(m.extent)));
          spring=power*reach*6;
        }
        const kick=Math.min(7,Math.max(0,approach)*1.15+spring)-Math.max(0,-approach);
        if(kick>best){best=kick;wall=contact}
        pad.was=opening;
      }else pad.was=0;
    }
    if(best>0){
      if(best>Math.max(0,fr.R.dot(velocity)*wall)*1.15+.001)cooldown=1.25;
      body.applyImpulse(point.copy(fr.R).multiplyScalar(-wall*body.mass()*best),true);
    }
    return wall;
  };
}
