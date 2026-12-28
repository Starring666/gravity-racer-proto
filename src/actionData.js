// Stored on the sheet. Mirrored copies share settings, not simulation state.
export const sensors={front:'车头碰撞',rear:'车尾碰撞',left:'左侧碰撞',right:'右侧碰撞',hit:'任意车碰',wall:'擦到护栏',ground:'落地',speed:'达到车速',air:'迎风压力',inertia:'惯性摆动',follow:'跟随板件'};
export const motions={swing:'弹开',extend:'伸出',retract:'收回',buffer:'缓冲',gate:'单向翻转'};
export const edges={front:'前缘',rear:'后缘',top:'上缘',bottom:'下缘'};
export const continuous=t=>['speed','air','inertia','follow'].includes(t);
export function action(trigger='front',motion='swing'){
  return {trigger,motion,edge:'front',reverse:false,angle:65,travel:.32,power:65,impact:0,threshold:100,delay:0,reset:.55,source:''};
}
export function copyAction(a){
  if(!a||typeof a.trigger!=='string'||typeof a.motion!=='string'||typeof a.edge!=='string'||!Object.hasOwn(sensors,a.trigger)||!Object.hasOwn(motions,a.motion)||!Object.hasOwn(edges,a.edge)||
    typeof a.reverse!=='boolean'||typeof a.source!=='string'||(a.source&&!/^p_[a-z0-9_]{1,48}$/.test(a.source)))return null;
  if((a.trigger==='follow')!==!!a.source)return null;
  const out={...action(a.trigger,a.motion),edge:a.edge,reverse:a.reverse,source:a.source};
  for(const [k,min,max] of [['angle',5,150],['travel',.03,1.2],['power',1,100],['impact',0,30],['threshold',10,300],['delay',0,2],['reset',.15,3]]){
    if(!Number.isFinite(a[k])||a[k]<min||a[k]>max)return null;
    out[k]=a[k];
  }
  return out;
}
export function canFollow(sheets,id,source){
  const seen=new Set([id]);
  while(source){
    if(seen.has(source))return false;
    seen.add(source);
    const a=sheets.find(p=>p.id===source)?.action;
    if(!a)return false;
    if(a.trigger!=='follow')return true;
    source=a.source;
  }
  return false;
}
export function cleanFollowers(sheets){
  for(const p of sheets)if(p.action?.trigger==='follow'&&!canFollow(sheets,p.id,p.action.source))delete p.action;
}
export const actuatorMass=a=>a?.motion ? .16+.004*a.power : 0;
export const sliding=a=>['extend','retract','buffer'].includes(a.motion);
export const actionId=(id,mirror=false)=>'act/'+id+'/'+Number(mirror);

export const hasActionDoor=build=>!!build?.sheets?.some(p=>p.action?.motion==='swing'&&
  ['front','rear','hit'].includes(p.action.trigger)&&Math.abs(p.n[2])>.55&&!p.action.reverse);
