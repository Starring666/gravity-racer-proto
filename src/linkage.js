import {withActions,actuator,pulse,drive} from './actionRig.js?v=243';
import {Vector3 as V,Quaternion as Q} from 'three';
import {framesFor,location,primary} from './jointData.js?v=232';

const clamp=(x,m)=>Math.max(-m,Math.min(m,x));
const identity={rot:new Q(),pos:new V()};
const transform=(p,node,out)=>out.copy(p).applyQuaternion(node.rot).add(node.pos);
const axes={x:[1,0,0],y:[0,1,0],z:[0,0,1]};

// One scalar degree of freedom per joint. A tree carries rigid attachments;
// springs and distance constraints can cross between any two branches.
export function linkage(build,bindings){
  build=withActions(build);
  const frames=framesFor(build.sheets),nodes=new Map(),ordered=[],joints=[],links=[];
  const delta=new V(),arm=new V(),tmp=new V(),normal=new V(),spin=new Q();
  for(const [key] of frames){
    const binding=bindings.get(key);
    if(!binding)continue;
    const {part,mesh}=binding;
    const center=new V(part.x,part.y,part.z);
    const axis=a=>new V(a[0],a[1],part.mirror?-a[2]:a[2]);
    const n=axis(part.n);
    const area=part.area??part.grams/(part.sheet.thick*2.21**3*binding.density);
    nodes.set(key,{...binding,key,center,area,n,mesh,
      pos:new V(),rot:new Q(),world:new V(),path:[]});
  }
  const point=e=>new V(...location(e,frames));
  const first=build.links.filter(l=>primary(l.kind));
  for(const conf of [...first,...build.links.filter(l=>!primary(l.kind))]){
    const a=point(conf.a),b=point(conf.b),child=nodes.get(conf.a.key),parent=nodes.get(conf.b.key)||identity;
    const link={conf,child,parent,a,b,A:a.clone(),B:b.clone(),rest:a.distanceTo(b)};
    links.push(link);
    if(primary(conf.kind))child.joint=link;
  }
  // A free sheet on a lone spring gets a linear guide. An explicit mount
  // always takes precedence. Never create implicit parenting cycles.
  for(const l of links)if(l.conf.kind==='spring'&&!l.child.joint){
    let p=l.parent;
    while(p.joint)p=p.joint.parent;
    if(p!==l.child){l.child.joint=l;l.auto=true}
  }
  function visit(node){
    if(node===identity||node.ready)return;
    const l=node.joint;
    if(l){
      visit(l.parent);
      node.path=[...(l.parent.path||[])];
      const {kind,axis,travel,limit}=l.conf;
      if(kind!=='fixed'){
        l.slide=kind==='slide'||l.auto;
        l.max=l.slide?travel:kind==='bearing'?Infinity:limit*Math.PI/180;
        l.base=new V(...(l.conf.axisVector||axes[axis]||[0,0,0]));
        if(axis==='line'||l.auto)l.base.subVectors(l.a,l.b);
        if(axis==='normal'||l.base.lengthSq()<1e-8)l.base.copy(node.n);
        l.base.normalize();l.axis=new V();l.pivot=new V();l.q=l.speed=0;
        l.index=joints.length;joints.push(l);node.path.push(l);
      }
    }
    node.ready=true;ordered.push(node);
  }
  nodes.forEach(visit);
  const actuators=joints.filter(j=>j.conf.action).map(actuator);
  for(const m of actuators){
    m.j.motor=m;
    if(m.a.trigger==='follow')m.source=actuators.find(t=>t.id===m.a.source&&t.mirror===m.mirror)||actuators.find(t=>t.id===m.a.source);
  }
  const gradients=new Float64Array(joints.length);
  const ties=links.filter(l=>!primary(l.conf.kind));
  const rods=ties.filter(l=>l.conf.kind==='rod');
  function pose(){
    for(const node of ordered){
      const l=node.joint;
      if(!l)continue;
      const p=l.parent;
      if(l.conf.kind==='fixed'){node.rot.copy(p.rot);node.pos.copy(p.pos);continue}
      l.axis.copy(l.base).applyQuaternion(p.rot);
      transform(l.a,p,l.pivot);
      if(l.slide){
        node.rot.copy(p.rot);node.pos.copy(p.pos).addScaledVector(l.axis,l.q);
      }else{
        spin.setFromAxisAngle(l.axis,l.q);
        node.rot.multiplyQuaternions(spin,p.rot);
        node.pos.copy(l.a).applyQuaternion(node.rot).negate().add(l.pivot);
      }
    }
    for(const l of links){
      transform(l.a,l.child,l.A);transform(l.b,l.parent,l.B);
    }
  }
  function tangent(j,point,out){
    return j.slide?out.copy(j.axis):out.crossVectors(j.axis,arm.subVectors(point,j.pivot));
  }
  function gradient(l){
    delta.subVectors(l.A,l.B);
    const length=delta.length();
    if(length>1e-7)delta.divideScalar(length);
    gradients.fill(0);
    for(const j of l.child.path)gradients[j.index]=tangent(j,l.A,tmp).dot(delta);
    if(l.parent.path)for(const j of l.parent.path)gradients[j.index]-=tangent(j,l.B,tmp).dot(delta);
    return length;
  }
  function constrain(held){
    for(let pass=0;pass<5&&rods.length;pass++){
      let corrected=false;
      for(const l of rods){
        const error=gradient(l)-l.rest;
        if(Math.abs(error)<.00005)continue;
        let sum=0;
        for(const j of joints){
          const g=gradients[j.index];
          if(g*error*j.q<0&&Math.abs(j.q)>=j.max)gradients[j.index]=0;
          else sum+=g*g*(j===held?.015:1);
        }
        if(sum<1e-8)continue;
        for(const j of joints){
          const dq=-error*gradients[j.index]*(j===held?.015:1)/sum;
          j.q=clamp(j.q+clamp(dq,j.slide?.16:.35),j.max);
        }
        corrected=true;pose();
      }
      if(!corrected)break;
    }
  }
  let hold=null;
  function step(dt,accel,wind=0,inertia=accel){
    for(const j of joints){j.before=j.q;j.force=0}
    if(accel)for(const node of ordered){
      if(!node.path.length)continue;
      transform(node.center,node,node.world);
      normal.copy(node.n).applyQuaternion(node.rot);
      const air=-normal.x*Math.abs(normal.x)*wind*wind*node.area*.018/Math.max(.4,node.part.grams);
      for(const j of node.path){
        tangent(j,node.world,tmp);
        const lever=Math.max(.045,tmp.lengthSq());
        j.force+=clamp((tmp.dot(accel)+air*tmp.dot(normal))/lever,j.slide?80:180);
      }
    }
    for(const l of ties){
      if(l.conf.kind!=='spring')continue;
      const extension=gradient(l)-l.rest*l.conf.rest;
      let rate=0,sum=.008;
      for(const j of joints){
        const g=gradients[j.index];rate+=g*j.speed;sum+=g*g;
      }
      const force=-(extension*(8+l.conf.stiffness*3.8)+rate*l.conf.damping*.24)/sum;
      for(const j of joints)j.force+=force*gradients[j.index];
    }
    let active=false;
    for(const j of joints){
      if(j===hold)continue;
      if(j.motor){
        if(hold?.motor&&hold.motor.id===j.motor.id){j.q=hold.q;j.speed=0}
        else active=drive(j.motor,dt,inertia,wind,!accel&&!j.motor.source)||active;
        continue;
      }
      const friction=j.conf.kind==='bearing'?.3:.95;
      const damping=friction+(j.auto?0:j.conf.damping*.095);
      j.speed=clamp((j.speed+j.force*dt)*Math.exp(-damping*dt),j.slide?4:12);
      j.q=clamp(j.q+j.speed*dt,j.max);
    }
    pose();constrain(hold);
    let moving=active;
    for(const j of joints){
      if(j!==hold&&!j.motor)j.speed=clamp((j.q-j.before)/dt,j.slide?4:12);
      if(Math.abs(j.speed)>.0015)moving=true;
    }
    return moving;
  }
  function draw(){
    for(const node of ordered){
      node.mesh.position.copy(node.pos);
      node.mesh.quaternion.copy(node.rot);
    }
  }
  function reset(){
    for(const m of actuators){m.elapsed=-1;m.cooldown=0;m.wait=0}
    hold=null;
    for(const j of joints)j.speed=j.q=0;
    pose();draw();
  }
  const last=new V(),acceleration=new V(),inertia=new V(),inverse=new Q();
  let started=false;
  function race(dt,velocity,orientation,limit){
    if(!started){last.copy(velocity);started=true}
    acceleration.subVectors(last,velocity).multiplyScalar(1/Math.max(dt,.001));
    inverse.copy(orientation).invert();
    if(actuators.length)inertia.copy(acceleration).applyQuaternion(inverse);
    acceleration.y-=42;acceleration.clampLength(0,135).applyQuaternion(inverse);
    last.copy(velocity);
    step(dt,acceleration,velocity.length(),inertia);
    if(limit){
      for(const j of joints)limit(j);
      pose();
    }
    for(const node of ordered){
      if(!node.path.length)continue;
      const p=node.part;
      transform(node.center,node,node.world);
      p.x=node.world.x;p.y=node.world.y;p.z=node.world.z;
      if(node.col){
        const cols=node.cols||[node.col];
        if(!node.lastRot||1-Math.abs(node.lastRot.dot(node.rot))>1e-9){
          for(const col of cols)col.setRotationWrtParent(node.rot);
          (node.lastRot??=new Q()).copy(node.rot);
        }
        if(!node.prev||node.prev.distanceToSquared(node.world)>1e-7){
          for(const col of cols)col.setTranslationWrtParent(node.world);
          (node.prev??=new V()).copy(node.world);
        }
      }
    }
  }
  pose();
  return {nodes,joints,links,step,draw,reset,race,actuators,samplePose:pose,
    demo(id,isolated=false){
      const selected=actuators.find(m=>m.id===id);
      if(!selected)return false;
      reset();
      let start=selected;
      for(let i=0;start.source&&i<actuators.length;i++)start=start.source;
      for(const m of actuators)if(m.id===start.id||(!isolated&&!m.source&&m.a.trigger===start.a.trigger))pulse(m,1,true);
      return true;
    },
    setPose(){pose();constrain(null)},
    snapshot:()=>joints.map(j=>+j.q.toFixed(4)),
    receive(values){
      if(!Array.isArray(values)||values.length!==joints.length||!values.every(Number.isFinite))return;
      joints.forEach((j,i)=>j.q=clamp(values[i],Math.min(j.max,1e6)));pose();draw();
    },
    grab(key,at){
      const node=nodes.get(key);
      hold=node?.path.at(-1)||null;
      if(!hold)return null;
      const t=tangent(hold,at,new V());
      if(!hold.slide&&t.length()<.06)tangent(hold,transform(node.center,node,node.world),t);
      hold.speed=0;
      return {axis:t,start:hold.q,slide:hold.slide,id:hold.conf.id};
    },
    pull(q){if(hold){hold.q=clamp(q,hold.max);pose();constrain(hold);draw()}},
    release(rate){if(hold)hold.speed=clamp(rate,hold.slide?2.4:7);hold=null}
  };
}
