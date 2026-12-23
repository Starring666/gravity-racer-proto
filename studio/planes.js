import * as T from 'three'
import {MeshoptSimplifier as opt} from './vendor/mesh.js'
const {clamp,lerp}=T.MathUtils, V=T.Vector3
export { shapePanels, cleanSheets }

// Surface reconstruction after simplification and after the stance deformation.
// All lengths are in the common 4-unit car frame. No cross-material welding.
function shapePanels(pc,geo,cfg,src){
 const density=cfg.span*.01,protect=cfg.protect*.01, intensity=cfg.facet*.01
 const glass=pc.type==='glass',atlas=pc.type==='atlas',trim=pc.type==='trim'
 const points=geo.attributes.position,indices=pc.simplified.ids
 const count=indices.length/3,vertices=[],vids=[],xyzMap=new Map(),srcId=new Map(),pin=new Set(),perPoint=[]
 const keyOf=(a,b)=>a<b?a*vertices.length+b:b*vertices.length+a
 for(let i=0;i<indices.length;i++){
  const id=indices[i]
  let k=srcId.get(id)
  if(k===undefined){
   const v=new V().fromBufferAttribute(points,i),s=Math.round(v.x*1e5)+'/'+Math.round(v.y*1e5)+'/'+Math.round(v.z*1e5)
   k=xyzMap.get(s)
   if(k===undefined){k=vertices.length;xyzMap.set(s,k);vertices.push(v);perPoint.push([])}
   else pin.add(k)
   srcId.set(id,k)
  }
  vids.push(k)
 }
 const faces=[],edgeMap=new Map(),edges=[]
 function surface(a,b,c){
  const u=vertices[a],v=vertices[b],w=vertices[c]
  const n=new V().subVectors(v,u).cross(new V().subVectors(w,u))
  const area=n.length()*.5
  n.normalize()
  const x=u.clone().add(v).add(w).multiplyScalar(1/3)
  return {n,x,area}
 }
 for(let i=0;i<count;i++){
  const ids=vids.slice(i*3,i*3+3),f=surface(...ids)
  f.id=i;f.ids=ids;f.links=[];faces.push(f)
  for(let j=0;j<3;j++){
   const a=ids[j],b=ids[(j+1)%3]
   perPoint[a].push(i)
   if(a===b){pin.add(a);continue}
   const key=keyOf(a,b),shared=edgeMap.get(key)
   if(!shared)edgeMap.set(key,{i,a,b,mate:-1})
   else if(shared.mate>=0||shared.a!==b){pin.add(a);pin.add(b);shared.bad=true}
   else shared.mate=i
  }
 }
 // Weighted, crease-aware adjacency graph. Curved wheel lips get a smaller footprint.
 const cosine=Math.cos((glass?38:41-protect*18)*Math.PI/180)
 for(const e of edgeMap.values()){
  const {a,b,i,mate:j}=e
  if(e.bad||j<0||faces[i].n.dot(faces[j].n)<cosine){pin.add(a);pin.add(b);continue}
  e.len=vertices[a].distanceTo(vertices[b])
  if(!e.len)continue
  edges.push(e)
  faces[i].links.push({k:j,w:e.len});faces[j].links.push({k:i,w:e.len})
 }
 const radii=faces.map(f=>{
  const {x,y,z}=f.x,ax=src.wheels[x>0?1:0],d=Math.hypot(x-ax.x,y-ax.r)/ax.r
  const nearArch=Math.abs(z)>.26*src.size.z && d<1.24
  const end=T.MathUtils.smoothstep(Math.abs(x),1.37,1.95)
  return (glass?1.23:trim?.67:1)*(nearArch?(atlas?.16:.45):1)*(1-.28*end)
 })
 // Filter unstable normals on slivers before forming groups.
 const guide=faces.map(f=>{
  const n=f.n.clone().multiplyScalar(Math.sqrt(f.area))
  for(const {k,w} of f.links){
   const a=faces[k]
   n.addScaledVector(a.n,Math.min(w*.62,Math.sqrt(a.area))*.74)
  }
  return n.normalize()
 })
 const parent=faces.map(f=>f.id)
 const regions=faces.map((f,i)=>({n:f.n.clone(),g:guide[i].clone(),x:f.x.clone(),area:f.area,items:[i],r:radii[i]}))
 function root(i){while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}return i}
 const scale=.102+.50*density,angle=(4.9+16*density)*(1.22-.52*protect)*(glass?1.34:1)*Math.PI/180
 const height=(.003+.030*density)*(1.21-.46*protect)
 function cost(a,b,l){
  const r=(a.r+b.r)*.5
  const v=a.x.clone().sub(b.x)
  const tilt=(1-clamp(a.g.dot(b.g),-1,1))*2
  const error=Math.max(Math.abs(v.dot(a.n)),Math.abs(v.dot(b.n)))
  const width=v.x*v.x*.57+v.y*v.y*1.75+v.z*v.z
  const size=Math.min(a.area,b.area)
  return (tilt/(angle*angle)+width/(scale*scale*r*r)+.15*error*error/(height*height*r*r))*
   (1+Math.sqrt(size)/Math.max(l,.001))*.5
 }
 // Re-score touching regions after each pass, so that tiny triangles cannot
 // cause a transitive merge across a curved fender.
 for(let pass=0;pass<13;pass++){
  const pairs=new Map()
  for(const {i,mate,len} of edges){
   let a=root(i),b=root(mate)
   if(a===b)continue
   if(a>b)[a,b]=[b,a]
   const key=a*count+b
   if(pairs.has(key))pairs.get(key).l+=len
   else pairs.set(key,{a,b,l:len})
  }
  const queue=[]
  for(const pair of pairs.values()){
   const a=regions[pair.a],b=regions[pair.b]
   const score=cost(a,b,pair.l)
   if(score<1.45)queue.push({...pair,score})
  }
  queue.sort((a,b)=>a.score-b.score)
  const used=new Set()
  for(let {a,b} of queue){
   if(used.has(a)||used.has(b))continue
   if(regions[a].area<regions[b].area)[a,b]=[b,a]
   const A=regions[a],B=regions[b],total=A.area+B.area
   if(total===0)continue
   const t=B.area/total
   const n=A.n.clone().lerp(B.n,t).normalize(),x=A.x.clone().lerp(B.x,t)
   const r=lerp(A.r,B.r,t),rho=scale*r,limit=height*r
   let ok=true
   for(const part of [A,B]){
    for(const k of part.items){
     const f=faces[k],v=f.x.clone().sub(x)
     if(guide[k].dot(n)<Math.cos(angle*1.23+.041)||
       Math.abs(v.dot(n))>limit||v.x*v.x*.59+v.z*v.z+v.y*v.y*1.8>rho*rho*.64){
      ok=false;break
     }
    }
    if(!ok)break
   }
   if(!ok)continue
   A.n=n;A.g.lerp(B.g,t).normalize();A.x=x;A.r=r;A.area=total
   for(const k of B.items)A.items.push(k)
   B.items=[];parent[b]=a;used.add(a);used.add(b)
  }
  if(!used.size)break
 }
 // Remove isolated triangular teeth from long facet boundaries. Only shift an
 // edge when the neighbour already shares two sides, and the fit stays valid.
 const owner=faces.map(f=>root(f.id))
 for(let step=0;step<3;step++){
  let changes=0
  for(const f of faces){
   if(f.links.length<2)continue
   const votes=new Map()
   for(const link of f.links){
    const other=owner[link.k]
    if(other===owner[f.id])continue
    const data=votes.get(other)||{sides:0,len:0}
    data.sides++;data.len+=link.w;votes.set(other,data)
   }
   for(const [k,data] of votes){
    if(data.sides<2)continue
    const old=regions[owner[f.id]],reg=regions[k]
    if(reg.area<=f.area*2||f.area>old.area*.48&&old.items.length>1)continue
    if(guide[f.id].dot(reg.n)<Math.cos(angle*1.08+.04))continue
    const dev=f.x.clone().sub(reg.x)
    if(Math.abs(dev.dot(reg.n))>height*reg.r||dev.length()>scale*reg.r*.9)continue
    if(f.n.dot(reg.n)<.93)continue
    const remain=old.area-f.area
    if(remain>1e-10){
     old.n.multiplyScalar(old.area).addScaledVector(f.n,-f.area).normalize()
     old.x.multiplyScalar(old.area).addScaledVector(f.x,-f.area).divideScalar(remain)
    }
    old.area=remain
    old.items.splice(old.items.indexOf(f.id),1)
    if(!old.items.length)parent[owner[f.id]]=k
    const t=f.area/(reg.area+f.area)
    reg.n.lerp(f.n,t).normalize();reg.x.lerp(f.x,t);reg.area+=f.area;reg.items.push(f.id)
    owner[f.id]=k;changes++;break
   }
  }
  if(!changes)break
 }

 const active=regions.filter(r=>r.items.length)
 // Project only shared, unconstrained vertices. Never separate the two sides
 // of a seam. Limit movement by local altitude and reject triangle inversions.
 const target=vertices.map((v,i)=>{
  if(pin.has(i)||!density)return v
  const delta=new V()
  let weight=0,bound=.006*density
  for(const id of perPoint[i]){
   const f=faces[id],reg=regions[owner[id]]
   const [a,b,c]=f.ids.map(k=>vertices[k])
   const longest=Math.max(a.distanceTo(b),b.distanceTo(c),c.distanceTo(a))
   bound=Math.min(bound,.42*f.area/(longest+1e-9))
   const w=Math.sqrt(f.area)
   delta.addScaledVector(reg.n,w*(reg.x.dot(reg.n)-v.dot(reg.n)))
   weight+=w
  }
  return v.clone().add(delta.multiplyScalar(.94/(weight+1e-10)).clampLength(0,bound))
 })
 const moved=new Set()
 for(const f of faces){
  const [a,b,c]=f.ids.map(i=>target[i])
  const norm=b.clone().sub(a).cross(c.clone().sub(a))
  if(norm.dot(f.n)<f.area*.8)for(const i of f.ids)target[i]=vertices[i]
 }
 // One normal per designed facet. Suppress specular chatter on tiny islands.
 const normals=geo.attributes.normal
 for(const reg of active){
  const main=reg.n.clone(),axis=new V(1,0,0)
  const bias=clamp((reg.x.x*.61+Math.abs(reg.x.z)*.29),-1,1)
  axis.addScaledVector(main,-main.x).normalize()
  const tilt=intensity*.185*clamp(Math.sqrt(reg.area)/.225,0,1)*(glass?.52:1)
  const phase=reg.x.x*8+Math.abs(reg.x.z)*5.4+reg.x.y*4.1
  const angle=tilt*(.23*bias+.77*Math.sin(phase))
  main.addScaledVector(axis,angle).normalize()
  for(const i of reg.items){
   const f=faces[i]
   for(let k=0;k<3;k++){
    const j=3*i+k,id=vids[j],v=target[id]
    if(v!==vertices[id])moved.add(id)
    points.setXYZ(j,v.x,v.y,v.z)
    normals.setXYZ(j,main.x,main.y,main.z)
   }
  }
 }
 const removed=retessellate(geo,active,faces,vids,target,density,protect,atlas,intensity,glass)
 geo.userData.planeStats={triangles:count,patches:active.length,area:active.reduce((s,a)=>s+a.area,0),moved:moved.size,removed,duplicates:pc.simplified.duplicates}
}

// Remove interior vertices after projection. Freeze every region boundary, including
// UV seams, and reject a reduction if it creates folded or near-degenerate faces.
function retessellate(geo,groups,faces,ids,target,density,protect,atlas,contrast,glass){
 const assigned=[],result=[], attrs=Object.entries(geo.attributes),coords=geo.attributes.position
 const original=coords.count, marks=new Map()
 const cutLimit=.001+.005*density*(1-.5*protect)
 const a=new V(),b=new V(),c=new V()
 let removed=0
 for(const group of groups){
  const tris=group.items
  if(tris.length<3||group.area<.000001){
   for(const t of tris)result.push(3*t,3*t+1,3*t+2)
   continue
  }
  if(!atlas&&!geo.attributes.uv&&!geo.attributes.color&&group.area>.008){
   const normal=new V().fromBufferAttribute(geo.attributes.normal,3*tris[0])
   const designed=designPanel(group,ids,coords,normal,density,contrast,glass)
   if(designed){
    for(const t of designed){if(t.normal)assigned.push([result.length,t.normal]);result.push(...t.ids)}
    removed+=tris.length-designed.length
    continue
   }
  }
  const local=new Map(),from=[],seq=[],pos=[]
  for(const t of tris)for(let k=t*3;k<t*3+3;k++){
   let i=local.get(ids[k])
   if(i===undefined){
    i=from.length;local.set(ids[k],i);from.push(k)
    pos.push(coords.getX(k),coords.getY(k),coords.getZ(k))
   }
   seq.push(i)
  }
  let next=null
  if(from.length<=tris.length+1&&!atlas&&!geo.attributes.color&&!geo.attributes.uv){
   const [reduced]=opt.simplify(new Uint32Array(seq),new Float32Array(pos),3,3,cutLimit,['LockBorder','ErrorAbsolute'])
   if(reduced.length>0&&reduced.length<seq.length){
    let ok=true
    for(let i=0;i<reduced.length;i+=3){
     a.fromArray(pos,3*reduced[i]);b.fromArray(pos,3*reduced[i+1]);c.fromArray(pos,3*reduced[i+2])
     const area=b.sub(a).cross(c.sub(a)),len=area.length()
     if(len<1e-9||area.dot(group.n)<.85*len){ok=false;break}
    }
    if(ok)next=reduced
   }
  }
  if(next){
   for(const j of next)result.push(from[j])
   removed+=(seq.length-next.length)/3
  }else for(const t of tris)result.push(3*t,3*t+1,3*t+2)
 }
 for(const [name,attr] of attrs){
  const width=attr.itemSize,newBuf=new Float32Array(result.length*width)
  for(let k=0;k<result.length;k++)for(let j=0;j<width;j++)newBuf[k*width+j]=attr.array[result[k]*width+j]
  geo.setAttribute(name,new T.BufferAttribute(newBuf,width))
 }
 for(const [j,n] of assigned)for(let k=0;k<3;k++)geo.attributes.normal.setXYZ(j+k,n.x,n.y,n.z)
 return removed
}

// Some meshes encode double-sided surfaces as duplicate triangles. Build a single
// consistently wound sheet for clustering without merging material or UV seams.
function cleanSheets(ids,count){
 const registry=new Set(),clean=[],links=new Map(),adj=[]
 let duplicates=0
 for(let k=0;k<ids.length;k+=3){
  const a=ids[k],b=ids[k+1],c=ids[k+2]
  if(a===b||b===c||a===c)continue
  const l=Math.min(a,b,c),h=Math.max(a,b,c),m=a+b+c-l-h
  const key=count<200000?(l*count+m)*count+h:l+'/'+m+'/'+h
  if(registry.has(key)){duplicates++;continue}
  registry.add(key);clean.push(a,b,c)
 }
 if(!duplicates)return {ids,duplicates}
 for(let i=0;i<clean.length;i+=3){
  const f=i/3;adj.push([])
  for(let j=0;j<3;j++){
   const a=clean[i+j],b=clean[i+(j+1)%3],key=Math.min(a,b)*count+Math.max(a,b)
   if(!links.has(key))links.set(key,[])
   links.get(key).push([f,a<b])
  }
 }
 for(let side of links.values())if(side.length===2){
   const [[a,d],[b,e]]=side
   adj[a].push([b,d===e]);adj[b].push([a,d===e])
 }
 const parity=new Int8Array(adj.length)
 for(let f=0;f<adj.length;f++){
  if(parity[f])continue
  const stack=[f];parity[f]=1
  while(stack.length){
   const id=stack.pop()
   for(const [k,reverse] of adj[id])if(!parity[k]){
    parity[k]=reverse?-parity[id]:parity[id];stack.push(k)
   }
  }
 }
 for(let i=0;i<adj.length;i++)if(parity[i]<0){
  const tmp=clean[i*3];clean[i*3]=clean[i*3+1];clean[i*3+1]=tmp
 }
 return {ids:new Uint32Array(clean),duplicates}
}

// Retriangulate the boundary of a shallow open disk. For every candidate chord,
// evaluate projection orientation, triangle quality and distance to the fitted plane.
// Refuse holes, non-manifolds, UV charts, sharp spikes and very long loops.
function designPanel(group,ids,pos,normal,scale,contrast,glass){
 const next=new Map(),boundary=new Map()
 const xyz=k=>new V().fromBufferAttribute(pos,k)
 for(const id of group.items)for(let c=0;c<3;c++){
  const j=3*id+c,k=3*id+(c+1)%3,a=ids[j],b=ids[k]
  if(boundary.has(b+'_'+a))boundary.delete(b+'_'+a)
  else boundary.set(a+'_'+b,[a,b,j])
 }
 if(boundary.size<4||boundary.size>46)return
 for(const [a,b,j] of boundary.values()){
  if(next.has(a))return
  next.set(a,[b,j])
 }
 const first=next.keys().next().value,idx=[]
 let here=first
 do{
  const step=next.get(here)
  if(!step)return
  next.delete(here);idx.push(step[1]);here=step[0]
 }while(here!==first)
 if(next.size>0||idx.length>group.items.length+2)return
 const p=idx.map(xyz),n=p.length,N=group.n,basis=normal.clone()
 const prices=new Float64Array(n*n).fill(Infinity),split=new Int32Array(n*n)
 const delta=new V(),side=new V(),cross=new V()
 for(let i=0;i+1<n;i++)prices[i*n+i+1]=0
 for(let gap=2;gap<n;gap++)for(let i=0;i<n-gap;i++){
  const j=i+gap,ij=i*n+j
  side.subVectors(p[j],p[i])
  const span=side.lengthSq()
  for(let k=i+1;k<j;k++){
   const price=prices[i*n+k]+prices[k*n+j]
   if(!isFinite(price))continue
   delta.subVectors(p[k],p[i]);cross.crossVectors(delta,side)
   const area=.5*cross.dot(N)
   if(area<1e-9||4*area*area<.79*cross.lengthSq())continue
   const sq=span+delta.lengthSq()+p[k].distanceToSquared(p[j])
   const quality=6.928203*area/sq
   if(quality<.023)continue
   const rel=area/group.area,tilt=1-2*area/cross.length()
   // Preserve wide triangles on the main plane and avoid fans of thin wedges.
   const score=price+rel*(.10/(quality+.06)+tilt*8-.74*rel*quality)
   if(score<prices[ij]){prices[ij]=score;split[ij]=k}
  }
 }
 if(!isFinite(prices[n-1]))return
 let best=null,total=0,ts=[]
 function collect(i,j){
  if(j-i<2)return 0
  const k=split[i*n+j],a=p[i],b=p[k],c=p[j]
  const normal=b.clone().sub(a).cross(c.clone().sub(a)),area=normal.length()*.5
  const t={ids:[idx[i],idx[k],idx[j]],mid:a.clone().add(b).add(c).multiplyScalar(1/3),n:normal.normalize(),area}
  ts.push(t);total+=area
  const sum=area+collect(i,k)+collect(k,j)
  if(i||j!==n-1){
   const balance=Math.min(sum/group.area,1-sum/group.area)
   const chord=c.clone().sub(a)
   const cost=chord.length()*(.35+balance)*(1+.2*Math.abs(chord.normalize().x))
   if(balance>.175&&(!best||best.cost<cost))best={cost,ref:a,axis:chord.cross(N).normalize()}
  }
  return sum
 }
 collect(0,n-1)
 if(Math.abs(total-group.area)>group.area*.04)return
 // Every old interior vertex must still be close to the replacement surface.
 const pt=new V(),tri=new T.Triangle()
 const limit=.001+.006*scale
 for(const f of group.items)for(let i=f*3;i<f*3+3;i++){
  const v=xyz(i)
  if(!ts.some(t=>{
   let [a,b,c]=t.ids
   tri.set(xyz(a),xyz(b),xyz(c));tri.closestPointToPoint(v,pt)
   return v.distanceToSquared(pt)<limit*limit
  }))return
 }
 if(best&&group.area>.021+.079*scale){
  const avg=[new V(),new V()],w=[0,0]
  for(const t of ts){
   const dir=t.mid.clone().sub(best.ref).dot(best.axis)
   t.side=dir<0?0:1;avg[t.side].addScaledVector(t.n,t.area);w[t.side]+=t.area
  }
  const amp=contrast*(glass?.057:.13)*Math.min(1,Math.sqrt(group.area)*2.7)
  for(let i=0;i<2;i++){
   avg[i].normalize().lerp(basis,.57).addScaledVector(best.axis,amp*(i?1:-1)).normalize()
  }
  for(const t of ts)t.normal=avg[t.side]
 }
 return ts
}
