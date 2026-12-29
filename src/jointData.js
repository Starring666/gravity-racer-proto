import {resolveSheet} from './sheetData.js?v=244';

export const MAX_LINKS=24;
export const jointNames={hinge:'转轴',slide:'滑轨',spring:'弹簧',rod:'连杆',bearing:'轴承',fixed:'固接'};
export const primary=k=>!['rod','spring'].includes(k);
export const sheetKey=(id,mirror)=>id+':'+!!mirror;
export function framesFor(sheets){
  const frames=new Map();
  for(const sheet of sheets||[])for(const mirror of sheet.mirror?[false,true]:[false]){
    const {anchor,u,v,n}=resolveSheet(sheet,mirror);
    const flip=a=>[a[0],a[1],mirror?-a[2]:a[2]];
    frames.set(sheetKey(sheet.id,mirror),{anchor:flip(anchor),axes:[u,v,n].map(flip),scale:[sheet.length,sheet.width,sheet.thick]});
  }
  return frames;
}
// Anchors use sheet coordinates so changes to sheet pose and size carry them along.
export function endpoint(hit,frames){
  if(!hit.sheet)return {key:'body',point:hit.at.slice()};
  const key=sheetKey(hit.sheet,hit.mirror),f=frames.get(key);
  const point=f.axes.map((axis,i)=>axis.reduce((s,v,j)=>s+v*(hit.at[j]-f.anchor[j]),0)/f.scale[i]);
  return {key,point};
}
export function location(end,frames){
  const f=frames.get(end.key);
  if(!f)return end.point.slice();
  return f.anchor.map((x,i)=>x+f.axes.reduce((s,a,j)=>s+a[i]*end.point[j]*f.scale[j],0));
}
export function newLink(id,kind,a,b){
  return {id,kind,a,b,axis:kind==='slide'?'line':'z',limit:65,travel:.34,stiffness:45,damping:28,rest:1};
}
export function connectionError(links,l){
  if(l.a.key==='body')return '先选要动的板件';
  if(l.a.key===l.b.key)return '另一端请选车身或另一块板';
  if(links.length>=MAX_LINKS)return '每车最多 24 个连接';
  if(!primary(l.kind))return '';
  const parents=new Map(links.filter(t=>primary(t.kind)).map(t=>[t.a.key,t.b.key]));
  if(parents.has(l.a.key))return '这块板已有主连接，可以改接或叠加弹簧、连杆';
  for(let k=l.b.key;k;k=parents.get(k))if(k===l.a.key)return '主连接不能首尾相接，请用连杆闭合机构';
  return '';
}
export function copyLinks(links,sheets){
  if(links==null)return [];
  if(!Array.isArray(links)||links.length>MAX_LINKS)return null;
  if(!links.length)return [];
  const frames=framesFor(sheets),out=[],ids=new Set();
  const seats=[];
  for(const p of sheets)if(p.mount){
    const base=sheets.find(t=>t.id===p.mount.id);
    for(const side of p.mirror?[false,true]:[false])
      seats.push({kind:'fixed',a:{key:sheetKey(p.id,side)},b:{key:sheetKey(base.id,side&&base.mirror)}});
  }
  const valid=e=>e&&(e.key==='body'||frames.has(e.key))&&Array.isArray(e.point)&&e.point.length===3&&
    e.point.every(x=>Number.isFinite(x)&&Math.abs(x)<=(e.key==='body'?5:1.1));
  const copy=e=>({key:e.key,point:e.point.slice()});
  for(const l of links){
    if(!l||typeof l.id!=='string'||!/^p_[a-z0-9_]{1,48}$/.test(l.id)||ids.has(l.id)||
       typeof l.kind!=='string'||!Object.hasOwn(jointNames,l.kind)||!valid(l.a)||!valid(l.b)||
       !['x','y','z','line','normal'].includes(l.axis)||connectionError([...seats,...out],l))return null;
    if(primary(l.kind)&&sheets.some(p=>(p.action||p.mount)&&l.a.key.startsWith(p.id+':')))return null;
    const row=newLink(l.id,l.kind,copy(l.a),copy(l.b));
    row.axis=l.axis;
    if(l.twin&&l.twin!==l.id&&links.some(t=>t?.id===l.twin&&t.twin===l.id&&t.kind===l.kind))row.twin=l.twin;
    for(const [k,min,max] of [['travel',.03,1.2],['limit',5,180],['damping',0,100],['stiffness',1,100],['rest',.45,1.55]]){
      if(!Number.isFinite(l[k])||l[k]<min||l[k]>max)return null;
      row[k]=l[k];
    }
    out.push(row);ids.add(l.id);
  }
  return out;
}
