import {framesFor,location,endpoint,connectionError,copyLinks} from './jointData.js?v=232';
import {resolveSheet} from './sheetData.js?v=232';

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

// The reference features and moving footprint are in the same car-local frame.
export function footprint(p,mirror=false){
  const {u,v,anchor}=resolveSheet(p);
  const flip=a=>[a[0],a[1],mirror?-a[2]:a[2]];
  const points=p.points.map(([x,y])=>flip(anchor.map((o,i)=>o+u[i]*x*p.length+v[i]*y*p.width)));
  const pin=flip(p.at.map((x,i)=>x+[p.dx,p.dy,p.dz][i]));
  const axes=pin.map((_,i)=>{
    const values=points.map(a=>a[i]),min=Math.min(...values),max=Math.max(...values);
    return [min,(max+min)/2,max];
  });
  return {pin,axes,id:p.id};
}
export function snapFeatures({at,free,pixel,held,span,axles,boards,blank,start,anchors}){
  const chosen=new Map(),plane=[0,1,2].filter(i=>i!==free);
  const reflected=a=>[a[0],a[1],-a[2]];
  const sources=boards.map(b=>b.pin).concat(anchors);
  // Prefer a complete reflected pair over two unrelated one-axis guides.
  let pair;
  for(const source of sources){
    if(at[2]*source[2]>=0)continue;
    const to=reflected(source);
    if(Math.abs(to[free]-at[free])>.19)continue;
    const dist=Math.hypot(...plane.map(i=>at[i]-to[i]));
    const pinned=plane.every(i=>held.get('body'+i)===to[i]);
    if(dist>Math.min(.14,pixel*(pinned?24:18))||dist>=(pair?.dist??Infinity))continue;
    pair={to,source,dist};
  }
  if(pair){
    for(const i of plane)chosen.set(i,{value:pair.to[i],guide:pair.to[i],label:'镜像对齐',source:pair.source});
    return chosen;
  }
  for(const i of plane){
    const offer=(value,label,rank=0,guide=value,source=null)=>{
      const locked=held.get('body'+i)===value;
      if(!magnet(at[i],value,pixel,locked))return;
      const score=Math.abs(value-at[i])/pixel+rank-(locked?3:0);
      if(score<(chosen.get(i)?.score??Infinity))chosen.set(i,{value,guide,label,source,score});
    };
    const [low,high]=span[i];
    if(i!==1)offer(0,i===0?'前后居中':'左右居中',-2);
    for(const f of [.25,.5,.75])offer(low+(high-low)*f,f===.5?'两侧居中':'四分位',2);
    if(start)offer(start[i],'与起点对齐',-1);
    const offsets=blank?blank.axes[i].map(x=>x-blank.pin[i]):[0,0,0];
    offer(low-offsets[0],'车身边缘',1,low);
    offer(high-offsets[2],'车身边缘',1,high);
    if(i!==1)for(const axle of axles)offer(axle[i],i===0?'轮轴中心':'轮距中心',1);
    for(const a of anchors){
      offer(a[i],'连接点对齐',0,a[i],a);
      if(i===2)offer(-a[i],'对侧连接点',1,-a[i],a);
    }
    for(const b of boards){
      offer(b.pin[i],'安装点对齐',0,b.pin[i],b.pin);
      if(i===2)offer(-b.pin[i],'对侧等距',0,-b.pin[i],b.pin);
      for(const k of [0,1,2]){
        const target=b.axes[i][k];
        offer(target-offsets[k],k===1?'板件居中':'同边对齐',1,target,b.pin);
        if(k!==1)offer(target-offsets[2-k],'边缘相接',1,target,b.pin);
      }
    }
    if(blank){
      const other=plane.find(j=>j!==i);
      const row=boards.filter(b=>Math.abs(b.pin[other]-at[other])<.12).sort((a,b)=>a.pin[i]-b.pin[i]);
      for(let k=1;k<row.length;k++){
        const a=row[k-1].axes[i],b=row[k].axes[i];
        const gap=b[0]-a[2];
        if(gap<0)continue;
        offer(b[2]+gap-offsets[0],'等间距',1);
        offer(a[0]-gap-offsets[2],'等间距',1);
        if(gap>=offsets[2]-offsets[0])offer((b[0]+a[2]-offsets[0]-offsets[2])/2,'两边等距',1);
      }
    }
  }
  return chosen;
}
