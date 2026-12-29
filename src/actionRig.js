import {actionId,sliding,continuous} from './actionData.js?v=225';
import {framesFor,sheetKey,endpoint} from './jointData.js?v=244';

// Derive a mount from the actual cut outline, including on a reflected blank.
export function withActions(build){
  const links=[...(build.links||[])],frames=framesFor(build.sheets);
  for(const p of build.sheets||[]){
    const a=p.action;
    if(!a&&!p.mount)continue;
    for(const mirror of p.mirror?[false,true]:[false]){
      const key=sheetKey(p.id,mirror),f=frames.get(key);
      const parent=p.mount&&build.sheets.find(t=>t.id===p.mount.id);
      const parentKey=parent?sheetKey(parent.id,mirror&&parent.mirror):'body';
      const at=[p.at[0],p.at[1],p.at[2]*(mirror?-1:1)];
      const base=parent?endpoint({sheet:parent.id,mirror:mirror&&parent.mirror,at},frames):{key:parentKey,point:at};
      if(!a){
        links.push({id:'seat/'+key,kind:'fixed',seat:true,a:{key,point:[...p.pivot,0]},b:base});
        continue;
      }
      const slide=sliding(a),side=['front','rear'].includes(a.edge),i=side?0:1;
      const sign=['front','top'].includes(a.edge)?1:-1;
      // The fixed end stays on the shell. For concave cuts never average
      // disconnected extrema across a notch: use an actual boundary segment.
      let point=[...p.pivot,0];
      if(!slide){
        const limit=Math.max(...p.points.map(v=>sign*v[i]));
        let longest=-1;
        p.points.forEach((v,k)=>{
          if(sign*v[i]!==limit)return;
          const w=p.points[(k+1)%p.points.length];
          const length=sign*w[i]===limit?Math.abs(w[1-i]-v[1-i]):0;
          if(length<=longest)return;
          longest=length;point=[...v,0];
          if(length)point[1-i]=(v[1-i]+w[1-i])/2;
        });
      }
      const from={key,point};
      const axis=slide?f.axes[2]:f.axes[1-i].map(x=>x*sign*(side?1:-1)*(mirror?-1:1));
      links.push({id:actionId(p.id,mirror),kind:slide?'slide':'hinge',a:from,b:base,
        action:a,axisVector:axis,limit:150,travel:1.2,damping:30});
    }
  }
  return {...build,links};
}

export function actuator(j){
  const a=j.conf.action;
  const direction=(a.reverse?-1:1)*(['retract','buffer'].includes(a.motion)?-1:1);
  return {j,a,direction,extent:direction*(j.slide?a.travel:a.angle*Math.PI/180),
    id:j.child.part.sheet.id,mirror:j.child.part.mirror,elapsed:-1,cooldown:0,level:0};
}

// Same open, hold and return curve as the paired stock overtake doors.
export const doorDuration=.55;
export function doorFraction(t){
  if(t<=0||t>=doorDuration)return 0;
  if(t<.16)return Math.sin(t/.16*Math.PI*.5);
  if(t<.32)return 1;
  return Math.cos((t-.32)/.23*Math.PI*.5);
}

export function pulse(m,level=1,preview=false){
  if(!preview&&(m.cooldown>0||m.elapsed>=0))return false;
  m.bumperCycle=false;m.level=level;m.elapsed=0;
  m.cooldown=preview?0:Math.max(1.25,m.a.delay+m.a.reset+.65);
  return true;
}

export function drive(m,dt,accel,wind,testing){
  const {j,a,extent}=m;
  if(m.powerTime>0&&(m.powerTime-=dt)<=0)m.extra=0;
  m.cooldown=Math.max(0,m.cooldown-dt);
  let level=0;
  if(m.elapsed>=0){
    m.elapsed+=dt;
    const t=m.elapsed-a.delay;
    if(m.bumperCycle){
      j.q=extent*doorFraction(t*doorDuration/a.reset);
      j.speed=0;
      if(t>=a.reset){m.bumperCycle=false;m.elapsed=-1}
      return m.elapsed>=0;
    }
    if(t>=0&&t<a.reset)level=m.level;
    if(t>=a.reset)m.elapsed=-1;
  }else if(!testing&&continuous(a.trigger)){
    const v=wind*3.6/a.threshold;
    if(a.trigger==='speed')level=v>=1?1:0;
    if(a.trigger==='air')level=Math.min(1,v*v*(.15+.85*Math.abs(j.child.n.x)));
    if(a.trigger==='inertia'&&accel){
      const force=accel.dot(j.child.n);
      level=Math.min(1,Math.max(0,force*m.direction)/25);
    }
    if(a.trigger==='follow'&&m.source)level=Math.min(1,Math.abs(m.source.j.q/m.source.extent));
    if(a.delay){
      m.wait=level>0?(m.wait||0)+dt:0;
      if(m.wait<a.delay)level=0;
    }
  }
  const target=extent*level;
  const rate=level>0?(14+a.power*.44)*(1+(m.extra||0)):5+6/a.reset;
  // Critically damped motion; stable even at different preview frame rates.
  const error=j.q-target,exp=Math.exp(-rate*dt),b=j.speed+rate*error;
  j.q=target+(error+b*dt)*exp;
  j.speed=(j.speed-rate*b*dt)*exp;
  if(Math.abs(target-j.q)<1e-5&&Math.abs(j.speed)<.001){j.q=target;j.speed=0}
  j.q=Math.sign(extent)*Math.max(0,Math.min(Math.abs(extent),Math.sign(extent)*j.q));
  return m.elapsed>=0||(m.wait>0&&m.wait<a.delay)||Math.abs(target-j.q)>.0001;
}
