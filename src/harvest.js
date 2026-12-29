import {pulse} from './actionRig.js?v=244';

export const stores={
  winder:{name:'轮轴发条',grams:2.8,colorHex:0xc38a4c},
  rotor:{name:'惯性转子',grams:3.2,colorHex:0x659caf}
};
export const isStore=t=>t==='winder'||t==='rotor';
export const releases={full:'充满即放',rise:'进入上坡',exit:'出弯回直',shock:'突变冲击',land:'落地',assist:'动作启动时助力'};
export const signals={
  doors:'超车门打开',spring:'定时推进器启动',ice:'冰晶融尽',magnet:'磁吸恢复',
  spring_paddle:'侧弹簧门打开',slope_brake:'刹车棉松开',guide_roller:'导轮触墙',damper:'制震块撞限位'
};
const sheetId=id=>/^p_[a-z0-9_]{1,48}$/.test(id);
export function settings(p){
  if(!isStore(p.type))return {};
  const target=/^p_[a-z0-9_]{1,48}$/.test(p.target)?p.target:'wheels';
  const release=(Object.hasOwn(releases,p.release)||Object.hasOwn(signals,p.release)||sheetId(p.release))&&(p.release!=='assist'||target!=='wheels')?p.release:'full';
  return {target,release};
}

// Work in solver energy units. The same budget is used in both playback modes.
export const capacity=960;
export const wheelTime=.4, panelTime=.24;
const eff=.72;
const rotorCredit=2;
// Fixed load per charging spring, calibrated to 35% of stock ceramic rolling drag.
const windingDrag=.04704;
// Gameplay credit keeps v2.45 charge per metre despite the lower mechanical load.
const windingCredit=.2016/windingDrag;

// Keep the original actuator limit. Spread this extra velocity over the push stroke.
export function assistedKick(m,kick,mass,speed){
  if(!m?.extra)return kick;
  const v=Math.max(0,speed+kick);
  const work=.85*320*m.extra/.45;
  return kick+Math.min(kick*m.extra,Math.sqrt(v*v+2*work/mass)-v);
}
// Classic balance: interpolate the speed gain, not the energy. Lock the
// work multiplier at release so accelerating through a threshold is smooth.
function classicWheelScale(speed,mass){
  const t=Math.min(1,Math.max(0,(speed*3.6-100)/60));
  if(!t)return 1;
  // Interpolate the desired gain at 160 km/h in classic chassis mass units.
  // Bound the multiplier outside the three reference builds.
  const grams=Math.max(40.8,Math.min(115,38+(mass-4.4)/.14));
  const target=grams<=80?30-8*(grams-40.8)/39.2:22-5*(grams-80)/35;
  const refMass=4.4+(grams-38)*.14;
  const refSpeed=160/3.6;
  const baseGain=Math.sqrt(refSpeed**2+2*.85*capacity/refMass)-refSpeed;
  const ratio=1+t*t*(3-2*t)*(target/(3.6*baseGain)-1);
  const delta=Math.sqrt(speed*speed+2*.85*capacity/mass)-speed;
  return ratio*(2*speed+ratio*delta)/(2*speed+delta);
}

export function harvest(parts,rig,classic=false){
  const cells=[];
  for(const p of parts||[]){
    if(!isStore(p.type))continue;
    const {target,release}=settings(p);
    const motors=target==='wheels'?null:rig?.actuators.filter(m=>m.id===target);
    if(target!=='wheels'&&!motors?.length)continue;
    const source=sheetId(release)?rig?.actuators.filter(m=>m.id===release):null;
    if(sheetId(release)&&!source?.length)continue;
    cells.push({type:p.type,release,motors,source,energy:0,remaining:0,moving:false,high:false});
  }
  if(!cells.length)return null;
  let valid=false,x=0,y=0,z=0,ground=false,rise=false,turn=false,quiet=0,wasHit=false;
  function assist(c){
    const motor=c.motors.find(m=>m.elapsed>=0||Math.abs(m.j.q)>.001);
    if(!motor){c.moving=false;return}
    if(c.moving)return;
    c.moving=true;
    if(c.remaining||c.energy<capacity)return;
    boost(c);
  }
  function boost(c){
    // Mirrored panels share a single discharge and a single chassis reaction.
    for(const m of c.motors){
      m.extra=Math.min(.45,(m.extra||0)+.45*c.energy/capacity);
      m.powerTime=m.a.delay+panelTime;
    }
    const motor=c.motors.find(m=>m.elapsed>=0);
    c.delay=motor?Math.max(0,motor.a.delay-motor.elapsed):0;
    c.remaining=panelTime;
  }
  function step(dt,enabled,body,mass,axis,count,frame,events){
    if(!enabled||dt<=0){
      valid=turn=wasHit=false;quiet=0;
      return;
    }
    const v=body.linvel(),on=count>=2;
    // Sample every edge before triggering another motor. Never queue an event
    // from before full charge, or re-fire while a source stays open.
    for(const c of cells){
      const high=c.source?c.source.some(m=>Math.abs(m.j.q)>.001):!!events?.[c.release];
      c.edge=high&&!c.high;
      c.high=high;
    }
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
      for(const c of cells)if(c.type==='rotor'&&!c.remaining)room+=capacity-c.energy;
      if(room>0){
        // Increase credited energy without increasing reaction on the chassis.
        const budget=rotorCredit*eff*mass*d2;
        const k=1-Math.sqrt(1-2*Math.min(.062,room/budget));
        const work=budget*k*(1-.5*k);
        v.x-=k*dx;v.y-=k*dy;v.z-=k*dz;
        for(const c of cells)if(c.type==='rotor'&&!c.remaining){
          c.energy=Math.min(capacity,c.energy+work*(capacity-c.energy)/room);
          if(capacity-c.energy<1e-7)c.energy=capacity;
        }
        changed=true;
      }
    }
    const along=()=>v.x*axis.x+v.y*axis.y+v.z*axis.z;
    const shift=d=>{v.x+=axis.x*d;v.y+=axis.y*d;v.z+=axis.z*d;changed=true};
    for(const c of cells){
      if(c.type==='winder'&&on&&!c.remaining&&c.energy<capacity){
        const u=along(),s=Math.abs(u);
        const work=Math.min((capacity-c.energy)/(eff*windingCredit),.5*mass*s*s,mass*windingDrag*dt*s);
        if(work>0){
          shift(Math.sign(u)*(Math.sqrt(Math.max(0,s*s-2*work/mass))-s));
          c.energy=Math.min(capacity,c.energy+work*eff*windingCredit);
        }
      }
      if(c.release==='assist')assist(c);
      if(!c.remaining){
        if(c.energy<capacity||c.release==='assist')continue;
        const fire=c.release==='full'||c.edge||
          (c.release==='rise'&&valid&&up&&!rise)||(c.release==='exit'&&exit)||
          (c.release==='land'&&valid&&on&&!ground)||(c.release==='shock'&&hit&&!wasHit);
        if(!fire)continue;
        if(c.motors){
          if(!c.motors.some(m=>m.elapsed>=0&&m.elapsed<=dt)){
            if(c.motors.some(m=>m.elapsed>=0||m.cooldown>0))continue;
            for(const m of c.motors)pulse(m);
          }
          boost(c);
        }else{
          if(!on)continue;
          c.remaining=wheelTime;
          c.output=classic?classicWheelScale(Math.abs(along()),mass):1;
        }
      }
      if(!c.motors&&!on)continue;
      const duration=c.motors?panelTime:wheelTime;
      const wait=Math.min(dt,c.delay||0);
      if(wait){c.delay-=wait;if(wait===dt)continue}
      const remaining=c.remaining<=dt-wait+1e-9?0:c.remaining-(dt-wait);
      // Ease power in and out while conserving the discharge budget.
      const f=remaining/duration,next=capacity*f*f*(3-2*f);
      if(!c.motors){
        const u=along();
        const sign=Math.abs(u)>.1?Math.sign(u):frame?.T&&axis.dot(frame.T)<0?-1:1;
        shift(sign*(Math.sqrt(u*u+2*(c.energy-next)*.85*c.output/mass)-Math.abs(u)));
      }
      c.remaining=remaining;c.energy=next;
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
