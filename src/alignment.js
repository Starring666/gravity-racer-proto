import {framesFor,location,endpoint,connectionError,copyLinks} from './jointData.js?v=216';
import {resolveSheet} from './sheetData.js?v=216';

// Measure proximity in screen pixels, with a wider exit band to avoid flicker.
export function magnet(value,target,unitsPerPixel,latched=false){
  return Math.abs(value-target)<=Math.min(.115,unitsPerPixel*(latched?16:10));
}
export const boardId=key=>key.split(':')[0];
export function assembly(links,seed){
  const sheets=new Set(),found=new Set([seed]);
  let changed=true;
  while(changed){
    changed=false;
    for(const l of links){
      const ids=[boardId(l.a.key),boardId(l.b.key)].filter(id=>id!=='body');
      if(!found.has(l)&&!ids.some(id=>sheets.has(id)))continue;
      found.add(l);
      for(const id of ids)if(!sheets.has(id)){sheets.add(id);changed=true}
    }
  }
  return {sheets,links:[...found]};
}

export function reflectedAssembly(build,seed,nextId){
  const group=assembly(build.links,seed);
  const sheets=build.sheets.map(p=>({...p}));
  const links=build.links.map(l=>({...l}));
  const frames=framesFor(sheets);
  const shared=new Set();
  for(const p of sheets)if(group.sheets.has(p.id)&&!p.mirror){
    const part=resolveSheet(p);
    if(Math.abs(part.z)<.025)shared.add(p.id);
    else p.mirror=true;
  }
  function reflect(end){
    const {key,point}=end;
    if(key==='body')return {key,point:[point[0],point[1],-point[2]]};
    const id=boardId(key);
    if(shared.has(id)){
      const at=location(end,frames);
      at[2]*=-1;
      return endpoint({sheet:id,at},frames);
    }
    return {key:id+':'+!key.endsWith(':true'),point:point.slice()};
  }
  const same=(a,b)=>a.key===b.key&&a.point.every((v,i)=>Math.abs(v-b.point[i])<.001);
  let count=0;
  for(const orig of group.links){
    if(orig.twin)continue;
    const a=reflect(orig.a),b=reflect(orig.b);
    if(same(a,orig.a)&&same(b,orig.b))continue;
    if(shared.has(boardId(orig.a.key))&&!['spring','rod'].includes(orig.kind))
      return {error:'活动板在中线上，不能重复装轴。请先把它移到一侧'};
    const existing=links.find(l=>l.kind===orig.kind&&same(l.a,a)&&same(l.b,b));
    if(existing){
      const source=links.find(l=>l.id===orig.id);
      if(existing.id!==orig.id&&!existing.twin&&!source.twin){
        source.twin=existing.id;existing.twin=source.id;
        for(const k of ['axis','limit','travel','stiffness','damping','rest'])existing[k]=source[k];
        count++;
      }
      continue;
    }
    const twin={...orig,id:nextId(),a,b,twin:orig.id};
    const error=connectionError(links,twin);
    if(error)return {error};
    links.find(l=>l.id===orig.id).twin=twin.id;
    links.push(twin);count++;
  }
  if(!count)return {error:'这一组已对称或位于中线，没有重复添加'};
  if(!copyLinks(links,sheets))return {error:'对侧没有合适的安装面，请先调整板件'};
  return {sheets,links,count};
}
