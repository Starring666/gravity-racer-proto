import {sensors,motions} from './actionData.js?v=225';
import {jointNames} from './jointData.js?v=225';

// Pose an isolated tunnel copy. Each mirrored pair shares a control. A
// follower reads the driven panel's travel, even in a multi-stage assembly.
export function tunnelPose(car,cfg){
  const rig=car.mechanismRig,controls=[],groups=new Map();
  const add=(name,extent,slide=false,auto=null)=>{
    const item={name,extent,slide,auto,value:0};
    controls.push(item);
    return item;
  };
  for(const j of rig?.joints||[]){
    const m=j.motor;
    if(m?.source)continue;
    const key=m?.id||j.conf.twin||j.conf.id;
    let group=groups.get(key);
    if(!group){
      const p=j.child.part.sheet;
      const index=cfg.workbenchBuild.sheets.findIndex(t=>t.id===p.id)+1;
      const name=m?sensors[m.a.trigger]+' · '+motions[m.a.motion]:jointNames[j.conf.kind];
      const auto=m&&['speed','air'].includes(m.a.trigger)?m:null;
      group=add('板 '+index+'　'+name,m?.extent??Math.min(j.max,Math.PI*2),j.slide,auto);
      group.first=j.conf.id;
      group.pair=!!m&&p.mirror;group.side=0;
      groups.set(m?.id||j.conf.id,group);
      groups.set(key,group);
    }
    j.control=group;
  }
  const doors=car.tunnelDoors.map(d=>({...d,control:add(d.name,d.angle)}));
  function apply(values,speed){
    for(const [i,c] of controls.entries()){
      const m=c.auto;
      if(m&&values[i]==null){
        const v=speed/m.a.threshold;
        c.value=m.a.trigger==='speed'?Number(v>=1):Math.min(1,v*v*(.15+.85*Math.abs(m.j.child.n.x)));
      }else c.value=values[i]??0;
    }
    for(const d of doors)d.set(d.control.value);
    if(!rig)return;
    for(const j of rig.joints){
      let source=j;
      while(source.motor?.source)source=source.motor.source.j;
      const mirrored=!j.motor&&j.conf.twin&&j.conf.id!==j.control.first;
      const sign=mirrored&&(j.conf.axis==='z')===j.slide?-1:1;
      const c=source.control;
      const active=!c.side||c.side===Math.sign(source.child.center.z);
      j.q=active?(j.motor?.extent??j.control.extent)*c.value*sign:0;
    }
    rig.setPose();
  }
  return {controls,apply};
}

export function panelAero(car){
  let drag=0;
  const down=[];
  for(const p of car.aeroParts){
    drag+=p.dragDelta||0;
    const node=p.sheet&&car.mechanismRig?.nodes.get(p.sheet.id+':'+p.mirror);
    if(node){
      const n=node.n.clone().applyQuaternion(node.rot);
      drag+=.46*node.area*(n.x*n.x-node.n.x*node.n.x);
      down.push(.24*node.area*n.x*n.y);
    }else if(p.downforceCoef)down.push(p.downforceCoef);
  }
  return {dragMult:1+1.45*drag,down};
}
