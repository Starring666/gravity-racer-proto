import {pulse} from './actionRig.js?v=238';

export const stores={
  winder:{name:'轮轴发条',grams:2.8,colorHex:0xc38a4c},
  rotor:{name:'惯性转子',grams:3.2,colorHex:0x659caf}
};
export const isStore=t=>t==='winder'||t==='rotor';
export const releases={full:'充满即放',rise:'进入上坡',exit:'出弯回直',shock:'突变冲击',land:'落地',assist:'动作启动时助力'};
export function settings(p){
  if(!isStore(p.type))return {};
  const target=/^p_[a-z0-9_]{1,48}$/.test(p.target)?p.target:'wheels';
  const release=Object.hasOwn(releases,p.release)&&(p.release!=='assist'||target!=='wheels')?p.release:'full';
  return {target,release};
}

// Work in solver energy units. The same budget is used in both playback modes.
// 320 units ~11.8 mJ at 1G. Losses on both charge and discharge.
export const capacity=320;
const eff=.72;

// Only augment the initial contact impulse. Never multiply sustained thrust.
export function assistedKick(m,kick,mass,speed){
  if(!m?.extra)return kick;
  const v=Math.max(0,speed+kick);
  const work=.85*capacity*m.extra/.45;
  return kick+Math.min(kick*m.extra,Math.sqrt(v*v+2*work/mass)-v);
}
export function harvest(parts,rig){
  const cells=[];
  for(const p of parts||[]){
    if(!isStore(p.type))continue;
    const {target,release}=settings(p);
    const motors=target==='wheels'?null:rig?.actuators.filter(m=>m.id===target);
    if(target!=='wheels'&&!motors?.length)continue;
    cells.push({type:p.type,release,motors,energy:0,flash:0,moving:false});
  }
  if(!cells.length)return null;
  let valid=false,x=0,y=0,z=0,ground=false,rise=false,turn=false,quiet=0,wasHit=false;
  function assist(c){
    const motor=c.motors.find(m=>m.elapsed>=0||Math.abs(m.j.q)>.001);
    if(!motor){c.moving=false;return}
    if(c.moving)return;
    c.moving=true;
    if(c.energy<capacity)return;
    boost(c);
  }
  function boost(c){
    // Mirrored panels share a single discharge and a single chassis reaction.
    for(const m of c.motors){
      m.extra=Math.min(.45,(m.extra||0)+.45*c.energy/capacity);
      m.powerTime=m.a.delay+m.a.reset;
    }
    c.energy=0;c.flash=.8;
  }
  function step(dt,enabled,body,mass,axis,count,frame){
    for(const c of cells)c.flash=Math.max(0,c.flash-dt);
    if(!enabled||dt<=0){
      valid=turn=wasHit=false;quiet=0;
      return;
    }
    const v=body.linvel(),on=count>=2;
    const up=(frame?.T?.y||0)>.045;
    const dx=v.x-x,dy=v.y-y,dz=v.z-z;
    const d2=dx*dx+dy*dy+dz*dz;
    const hit=valid&&d2>(dt*125)**2;
    const lateral=frame?.R?Math.abs(dx*frame.R.x+dy*frame.R.y+dz*frame.R.z):0;
    let exit=false;
    if(valid&&on&&lateral>dt*32){turn=true;quiet=0}
    else if(turn&&(quiet+=dt)>.12){exit=on;turn=false}
    let changed=false;
    // A proof mass resists a sudden change in velocity along all three axes.
    // Dampen relative velocity once, split the available work across rotors.
    if(hit){
      let room=0;
      for(const c of cells)if(c.type==='rotor')room+=capacity-c.energy;
      if(room>0){
        const k=1-Math.sqrt(1-2*Math.min(.062,room/(eff*mass*d2)));
        const work=eff*mass*d2*k*(1-.5*k);
        v.x-=k*dx;v.y-=k*dy;v.z-=k*dz;
        for(const c of cells)if(c.type==='rotor'){
          c.energy=Math.min(capacity,c.energy+work*(capacity-c.energy)/room);
          if(capacity-c.energy<1e-7)c.energy=capacity;
        }
        changed=true;
      }
    }
    const along=()=>v.x*axis.x+v.y*axis.y+v.z*axis.z;
    const shift=d=>{v.x+=axis.x*d;v.y+=axis.y*d;v.z+=axis.z*d;changed=true};
    for(const c of cells){
      if(c.type==='winder'&&on&&c.energy<capacity){
        const u=along(),s=Math.abs(u);
        const work=Math.min((capacity-c.energy)/eff,.5*mass*s*s,mass*.36*dt*s);
        if(work>0){
          shift(Math.sign(u)*(Math.sqrt(Math.max(0,s*s-2*work/mass))-s));
          c.energy=Math.min(capacity,c.energy+work*eff);
        }
      }
      if(c.release==='assist'){assist(c);continue}
      if(c.energy<capacity)continue;
      const fire=c.release==='full'?true:
        c.release==='rise'?valid&&up&&!rise:c.release==='exit'?exit:
        c.release==='land'?valid&&on&&!ground:hit&&!wasHit;
      if(!fire)continue;
      if(c.motors){
        if(c.motors.some(m=>m.elapsed>=0&&m.elapsed<=dt)){boost(c);continue}
        if(c.motors.some(m=>m.elapsed>=0||m.cooldown>0))continue;
        for(const m of c.motors)pulse(m);
        boost(c);
      }else if(on){
        const u=along();
        const sign=Math.abs(u)>.1?Math.sign(u):frame?.T&&axis.dot(frame.T)<0?-1:1;
        shift(sign*(Math.sqrt(u*u+2*c.energy*.85/mass)-Math.abs(u)));
        c.energy=0;c.flash=.8;
      }
    }
    if(changed)body.setLinvel(v,true);
    // Baseline includes our own wheel kick. Never recharge from that impulse.
    x=v.x;y=v.y;z=v.z;ground=on;rise=up;valid=true;wasHit=hit;
  }
  return {cells,step,begin(){
    for(const c of cells)if(c.release==='assist'&&c.motors.some(m=>m.elapsed===0))assist(c);
  },bumper(driver){
    for(const c of cells)if(c.release==='assist'&&c.motors.includes(driver))assist(c);
  }};
}
