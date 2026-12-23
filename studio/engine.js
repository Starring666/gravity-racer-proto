import * as T from 'three'
import {GLTFLoader} from './vendor/loader.js'
import {DRACOLoader} from './vendor/draco.js'
import {OBJLoader} from './vendor/obj.js'
import {MeshoptDecoder} from './vendor/meshdec.js'
import {MeshoptSimplifier as opt} from './vendor/mesh.js'
import {GLTFExporter} from './vendor/exporter.js'
const clamp=T.MathUtils.clamp,lerp=T.MathUtils.lerp,V=T.Vector3
const $=id=>document.getElementById(id),fmt=x=>x.toLocaleString('en-US'),rgb=n=>new T.Color(n)
const mgr=new T.LoadingManager()
mgr.setURLModifier(url=>{if(!/^(blob:|data:)/.test(url))throw Error('只支持内嵌资源的 GLB');return url})
const gl=new GLTFLoader(mgr),dec=new DRACOLoader(mgr)
dec.setDecoderConfig({type:'js'});dec._loadLibrary=async()=>{
 const response=await fetch(new URL('./vendor/decoder.js',import.meta.url))
 if(!response.ok)throw Error('Draco 加载失败')
 return response.text()
}
gl.setDRACOLoader(dec);gl.setMeshoptDecoder(MeshoptDecoder)
import {shapePanels,cleanSheets} from './planes.js?v=177'
export {T, opt, $, fmt, clamp, dispose, prepare, stats, sculpt, GLTFExporter}
const bounds=obj=>new T.Box3().setFromObject(obj,true)
const stats=root=>{let n=0;root.traverse(o=>{if(o.isMesh)n+=(o.geometry.index||o.geometry.attributes.position).count/3});return n}
function dispose(root,tex=false){
 if(!root)return
 root.traverse(o=>{if(!o.isMesh)return;o.geometry.dispose();for(const m of [o.material].flat()){
 if(tex)for(const a of Object.values(m))if(a?.isTexture){a.dispose();a.image?.close?.()}
 m.dispose()}})
}
function cleanGeometry(src,matrix,group){
 let geom=new T.BufferGeometry(),a=src.attributes,idx=src.index
 for(let k of ['position','normal','uv','uv1','color']){
  if(!a[k])continue
  const v=a[k],buf=new Float32Array(v.count*v.itemSize)
  for(let i=0;i<v.count;i++)for(let j=0;j<v.itemSize;j++)buf[i*v.itemSize+j]=v.getComponent(i,j)
  geom.setAttribute(k,new T.BufferAttribute(buf,v.itemSize))
 }
 let list=idx?new Uint32Array(idx.array):Uint32Array.from({length:a.position.count},(_,i)=>i)
 if(group) list=list.slice(group.start,group.start+group.count)
 if(matrix.determinant()<0)for(let k=0;k<list.length;k+=3){let b=list[k+1];list[k+1]=list[k+2];list[k+2]=b}
 geom.setIndex(new T.BufferAttribute(list,1))
 if(!a.normal)geom.computeVertexNormals()
 geom.applyMatrix4(matrix)
 geom.computeBoundingBox()
 return geom
}
function detect(label,m,large,one){
 if(one)return m.map?'atlas':'paint'
 if(/tire|tyre|rubber/.test(label)&&!/(grill|wiper)/.test(label))return 'tire'
 if(/interior|seat|steering|leather|carpet|engine|dashboard|cockpit|floor/.test(label))return 'interior'
 if(/brake_light|tail.?light|lights_red|brakelight|rear.?light|brakes taillight/.test(label))return 'tail'
 if(/lamp|headlight|light|projector|signal|leds/.test(label))return 'lamp'
 if(/window|glass|windshield|windscreen/.test(label)&&!/(gasket|wiper)/.test(label))return 'glass'
 if(/rim|wheel|hubcap|alloy/.test(label))return 'rim'
 if(/paint 2|carbon|black|plastic|rubber|gasket|wiper|grill|mechanical|underside/.test(label))return 'trim'
 if(/chrome|silver|metal|brake|exhaust|disc|hardware/.test(label))return 'metal'
 if(/paint|body|hood|door|bumper|fender|exterior|coat|shell/.test(label))return 'paint'
 if(large)return m.map?'atlas':'paint'
 return 'detail'
}
async function prepare(buf,spec){
 let obj=spec.obj?new OBJLoader().parse(new TextDecoder().decode(buf)):(await gl.parseAsync(buf,'')).scene
 let pieces=[],raw=new T.Group()
 obj.updateMatrixWorld(true)
 obj.traverseVisible(o=>{
  if(!o.isMesh||!o.geometry.attributes.position)return
  if(spec.id==='ToyCar'&&o.name==='Fabric')return
  const groups=Array.isArray(o.material)?o.geometry.groups:[null]
  for(let g of groups){
   const m=g?o.material[g.materialIndex]:o.material
   const geo=cleanGeometry(o.geometry,o.matrixWorld,g)
   if(geo.index.count<3)continue
   const sh=new T.Mesh(geo,m);if(['trim','paint','glass','tire','detail','metal','rim','interior','lamp','tail','atlas'].includes(o.userData?.part))sh.userData.part=o.userData.part;sh.name=o.name||m.name||'Mesh'
   raw.add(sh);pieces.push({sh,m,label:(sh.name+' '+m.name).toLowerCase()})
  }
 })
 if(!pieces.length)throw Error('没有可用的三角形网格')
 const bb=bounds(raw),sz=bb.getSize(new V()),mid=bb.getCenter(new V()),L=Math.max(...sz)
 if(!(L>1e-9&&isFinite(L)))throw Error('几何尺寸无效')
 const rot=new T.Matrix4()
 if(sz.z===L)rot.makeRotationY(Math.PI/2)
 if(sz.y===L)rot.makeRotationX(-Math.PI/2).premultiply(new T.Matrix4().makeRotationY(Math.PI/2))
 if(sz.z<sz.y&&sz.x===L)rot.makeRotationX(-Math.PI/2)
 if(spec.flip)rot.premultiply(new T.Matrix4().makeRotationY(Math.PI))
 const tr=rot.multiply(new T.Matrix4().makeTranslation(-mid.x,-mid.y,-mid.z)).premultiply(new T.Matrix4().makeScale(4/L,4/L,4/L))
 for(let pc of pieces)pc.sh.geometry.applyMatrix4(tr)
 let box=bounds(raw),size=box.getSize(new V())
 for(const pc of pieces){
  const {sh,m,label}=pc,g=sh.geometry;g.translate(0,-box.min.y,0)
  const bs=g.boundingBox.getSize(new V())
  const large=bs.x>2.25&&bs.z>.84
  pc.type=detect(label,m,large,pieces.length===1)
  pc.count=g.index.count/3
  if(spec.id==='ferrari'&&sh.name==='interior_dark')pc.type='interior'
  if(spec.id==='ferrari'&&sh.name==='body'){
   sh.material=new T.MeshPhysicalMaterial({color:0xc61522,metalness:.31,roughness:.24,clearcoat:.8})
  }
  if(spec.id==='ferrari'&&sh.name==='glass'){sh.material=new T.MeshPhysicalMaterial({color:0x283747,opacity:.58,transparent:true,roughness:.12,metalness:.4,depthWrite:false})}
 }
 if(spec.id==='local' && pieces.length>1){
   // In anonymous CAD exports prioritize continuous large paint regions, not underbody and glass.
   for(const pc of pieces){
    if(pc.type==='paint'&&!pc.m.name&&!/body|hood|paint|shell/.test(pc.label)&&!pc.m.map){
     const c=pc.m.color,g=pc.sh.geometry.boundingBox,extent=g.getSize(new V())
     if(g.min.y>.46*size.y&&Math.max(c.r,c.g,c.b)<.18)pc.type='glass'
     else if(Math.max(c.r,c.g,c.b)<.065||extent.y<.085*size.y)pc.type='trim'
     else if(extent.y<.3*size.y)pc.type='detail'
    }
    if(pc.sh.userData?.part)pc.type=pc.sh.userData.part
   }
  }
 if(!pieces.some(o=>['atlas','paint'].includes(o.type))){
  let pc=pieces.reduce((a,b)=>a.count>b.count?a:b);pc.type=pc.m.map?'atlas':'paint'
 }
 let wheels=[]
 for(const side of [-1,1]){
  const tire=pieces.find(pc=>pc.type==='tire'&&pc.sh.geometry.boundingBox.getCenter(new V()).x*side>.44&&pc.sh.geometry.boundingBox.getSize(new V()).x>.28)
  if(tire){
   const tb=tire.sh.geometry.boundingBox
   wheels.push({x:tb.getCenter(new V()).x,r:tb.getSize(new V()).y/2})
  }else{
   const xs=[]
   for(const {sh} of pieces){
    const pos=sh.geometry.attributes.position
    for(let i=0;i<pos.count;i++)if(pos.getY(i)<size.y*.085&&pos.getX(i)*side>.59&&Math.abs(pos.getZ(i))>size.z*.23)xs.push(pos.getX(i))
   }
   xs.sort((a,b)=>a-b);wheels.push({x:xs.length?xs[xs.length>>1]:side*1.24,r:clamp(size.y*.252,.278,.404)})
  }
 }
 for(const pc of pieces){pc.sourceId=spec.id;pc.local=spec.id==="local";indexPiece(pc,wheels,size)}
 return {spec,raw,pieces,size,wheels,count:stats(raw)}
}
// Re-index coincident vertices within a material. Keep UV charts and true colour seams.
function indexPiece(pc,wheels,size){
 const src=pc.sh.geometry,a=src.attributes,idx=src.index.array
 const texture=!!(pc.m.map&&a.uv),keep=texture?['position','uv']:['position']
 if(a.color)keep.push('color')
 const seen=new Map(),dest=new Uint32Array(idx.length),remap=new Int32Array(a.position.count).fill(-1)
 const ids=[],norms=[],orig=a.normal
 for(let j=0;j<idx.length;j++){
  const k=idx[j]
  if(remap[k]<0){
   const p=a.position,uv=a.uv
   let key=Math.round(p.getX(k)*1e5)+','+Math.round(p.getY(k)*1e5)+','+Math.round(p.getZ(k)*1e5)
   if(texture)key+=','+Math.round(uv.getX(k)*1e5)+','+Math.round(uv.getY(k)*1e5)
   if(a.color)key+=':'+a.color.getX(k)+':'+a.color.getY(k)+':'+a.color.getZ(k)
   let u=seen.get(key)
   if(u===undefined){u=ids.length;seen.set(key,u);ids.push(k);norms.push(0,0,0)}
   remap[k]=u
   norms[u*3]+=orig.getX(k);norms[u*3+1]+=orig.getY(k);norms[u*3+2]+=orig.getZ(k)
  }
  dest[j]=remap[k]
 }
 const attrs={}
 for(let name of keep){
  let src=a[name],n=src.itemSize,b=new Float32Array(n*ids.length)
  for(let i=0;i<ids.length;i++)for(let k=0;k<n;k++)b[i*n+k]=src.array[ids[i]*n+k]
  attrs[name]={n,b}
 }
 const features=new Float32Array(ids.length*5),locked=new Uint8Array(ids.length)
 for(let i=0;i<ids.length;i++){
  const x=norms[3*i],y=norms[3*i+1],z=norms[3*i+2],len=Math.hypot(x,y,z)||1
  features.set([x/len,y/len,z/len,attrs.uv?.b[2*i]||0,attrs.uv?.b[2*i+1]||0],5*i)
 }
 // Detect crease junctions and vertices near the wheel arches / front and rear silhouette.
 const buf=attrs.position.b,tmp=new V(),u=new V(),v=new V(),tri=new V()
 for(let j=0;j<dest.length;j+=3){
  tmp.fromArray(buf,dest[j]*3);u.fromArray(buf,dest[j+1]*3).sub(tmp);v.fromArray(buf,dest[j+2]*3).sub(tmp);tri.crossVectors(u,v).normalize()
  for(let k=j;k<j+3;k++){
   const f=dest[k]*5
   if(tri.x*features[f]+tri.y*features[f+1]+tri.z*features[f+2]<.66)locked[dest[k]]=1
  }
 }
 const hold=new Uint8Array(ids.length)
 for(let k=0;k<ids.length;k++){
   const x=buf[k*3],y=buf[k*3+1],z=buf[k*3+2],a=wheels[x>0?1:0]
   const dist=Math.hypot(x-a.x,y-a.r)/a.r
   // Constrain the ground contact patch and outer circumference on one-piece cars.
   if(y<.018||(pc.type==='atlas'&&dist<1.18&&Math.abs(z)>.265*size.z&&(dist>.69||k%3===0)))hold[k]=1
 }
 pc.indexed={attrs,dest,locked,hold,features,texture}
}
function reduce(pc,cfg){
 const {attrs,dest,locked,hold,features,texture}=pc.indexed
 const {type,count}=pc,p=cfg.protect*.01
 let rate=cfg.keep*.01
 if(type==='interior')rate*=.34
 if(type==='glass')rate*=.75
 if(type==='lamp'||type==='tail'||type==='tire'||type==='rim')rate=lerp(rate,Math.sqrt(rate),p*.85)
 if(type==='atlas')rate=.19+.81*Math.pow(rate,.69)
 if(type==='tire')rate=Math.max(.75,rate)
 if(type==='rim')rate=Math.max(.30+p*.25,rate)
 if(type==='glass')rate=Math.max(rate,.058)
 if(pc.local&&count<5000)rate=Math.max(rate,(count<600?.85:.42)*p)
 let goal=Math.min(count,Math.max(pc.local?54:16,Math.round(count*rate)))
 const key=[goal,cfg.protect,cfg.span>0,type].join('-')
 if(pc.simplified?.key===key)return pc.simplified.out
 let ids=dest
 if(goal<count){
  let n=.003+.049*p*p,uv=texture?.09+.21*p:0
  const fixed=p>=.92?hold.map((a,i)=>a|locked[i]):(p>.1?hold:null)
  ids=opt.simplifyWithAttributes(dest,attrs.position.b,3,features,5,[n,n,n,uv,uv],fixed,goal*3,.2-.16*p,pc.local&&p>.2&&count<5000?['LockBorder']:[])[0]
  if(!ids.length)ids=dest
 }
 let duplicates=0
 if(cfg.span&&['paint','glass','trim','atlas'].includes(pc.type)){
  const clean=cleanSheets(ids,hold.length);ids=clean.ids;duplicates=clean.duplicates
 }
 let out={}
 for(const [name,{b,n}] of Object.entries(attrs)){
  const ar=new Float32Array(ids.length*n)
  for(let j=0;j<ids.length;j++)for(let k=0;k<n;k++)ar[n*j+k]=b[n*ids[j]+k]
  out[name]=new T.BufferAttribute(ar,n)
 }
 pc.simplified={key,out,ids,duplicates}
 return out
}
function coat(pc,cfg){
 const {m,type}=pc
 if(cfg.style==='clay')return new T.MeshStandardMaterial({color:0xc4c3bc,roughness:.53,side:T.DoubleSide});if(cfg.style==='stock')return pc.sh.material.clone()
 let o=new T.MeshPhysicalMaterial({side:T.DoubleSide,color:m.color||0xffffff,metalness:.24,roughness:.33})
 const props=(color,metalness,roughness,clearcoat=0)=>{o.color.set(color);Object.assign(o,{metalness,roughness,clearcoat,clearcoatRoughness:.095})}
 switch(type){
 case 'paint': props(cfg.color,.40,.205,.96);break
 case 'glass': props(0x142233,.08,.39,.08);o.envMapIntensity=.044;o.ior=1.17;o.specularIntensity=.25;o.clearcoat=0;break
 case 'tail':props(0xb31118,.39,.18,.98);o.emissive.set(0x680308);break
 case 'lamp':props(0xe9f3ff,.35,.13,.98);o.emissive.set(0x565960);break
 case 'tire':props(0x111115,.035,.69);break
 case 'rim':props(0x555863,.85,.28,.35);break
 case 'metal':props(0x74777d,.78,.28);break
 case 'trim':props(0x101116,.19,.46,.08);break
 case 'interior':props(0x18191c,.09,.56);break
 case 'atlas':props(0xffffff,.26,.27,.52);o.map=cfg.tint?toneMap(pc,cfg.color):m.map;break
 default:o.map=m.map;break
 }
 if(pc.indexed.attrs.color&&type!=='paint')o.vertexColors=true
 return o
}
function sculpt(src,settings){
 const cfg=settings
 const root=new T.Group()
 const h=src.size.y,w=src.size.z/2,f=cfg.toy/100
 for(const pc of src.pieces){
  const cfg=settings.legacy||pc.scaleOverride==null?settings:{...settings,span:pc.scaleOverride}
  const a=reduce(pc,cfg),g=new T.BufferGeometry()
  for(let [k,v] of Object.entries(a))g.setAttribute(k,k==='position'?v.clone():v)
  const p=g.attributes.position
  for(let j=0;j<p.count;j++){
   let x=p.getX(j),y=p.getY(j),z=p.getZ(j),axle=src.wheels[x>0?1:0]
   const dr=Math.hypot(x-axle.x,y-axle.r)/axle.r
   const wheel=(1-T.MathUtils.smoothstep(dr,1.04,1.87))*T.MathUtils.smoothstep(Math.abs(z)/w,.28,.61)
   const scale=.123*f*wheel
   x+=(x-axle.x)*scale
   y=y*(1+scale)-Math.max(0,y-.5*h)*.14*f*(1-wheel)
   z*=1+f*(.073+.064*wheel)
   p.setXYZ(j,x,y,z)
  }
  g.computeVertexNormals()
  const norm=g.attributes.normal
  const a0=new V(),b0=new V(),c0=new V(),normal=new V(),edge=new V()
  if(['paint','glass','atlas','trim'].includes(pc.type)&&cfg.span>0){
   shapePanels(pc,g,cfg,src)
  }else if(cfg.facet>0&&['paint','glass','atlas'].includes(pc.type)){
   for(let j=0;j<p.count;j+=3){
    a0.fromBufferAttribute(p,j);b0.fromBufferAttribute(p,j+1);c0.fromBufferAttribute(p,j+2)
    normal.fromBufferAttribute(norm,j)
    edge.subVectors(b0,a0);if(c0.distanceToSquared(a0)>edge.lengthSq())edge.subVectors(a0,c0)
    const amount=clamp(edge.length()/ .25,.15,1)*cfg.facet*.00165
    normal.addScaledVector(edge.normalize(),amount).normalize()
    for(let k=0;k<3;k++)norm.setXYZ(j+k,...normal)
   }
  }
  if(['rim','tire','metal','interior'].includes(pc.type)) {
    // Average normals only on compact mechanical pieces to preserve round rims.
    const a=new Map(),ids=pc.simplified.ids
    for(let k=0;k<ids.length;k++){let v=a.get(ids[k]);if(!v){v=new V();a.set(ids[k],v)}v.add(b0.fromBufferAttribute(norm,k))}
    for(let k=0;k<ids.length;k++){const v=a.get(ids[k]).normalize();normal.fromBufferAttribute(norm,k);if(normal.dot(v)>.46)normal.lerp(v,.83).normalize();norm.setXYZ(k,...normal)}
  }
  const m=coat(pc,cfg)
  if(pc.simplified.duplicates)m.side=T.DoubleSide
  if(cfg.legacy&&pc.type==='glass'&&cfg.style==='crystal'){m.color.set(0x152335);m.metalness=.25;m.roughness=.34;m.envMapIntensity=.075}
  if(pc.type==='glass'&&src.spec.id==='ferrari'&&cfg.style==='crystal'){
   m.transparent=true;m.opacity=.77;m.depthWrite=false
  }
  if(cfg.style==='stock'){m.normalMap=null;m.bumpMap=null;m.roughnessMap=null}
  const sh=new T.Mesh(g,m);sh.userData.planeStats=g.userData.planeStats;sh.name=pc.sh.name;sh.userData.part=pc.type;sh.userData.panelSize=cfg.span
  root.add(sh)
 }
 root.userData={credit:src.spec.credit||'User import',changes:'V4. Adaptive reduction, grouping of coherent facets, constrained panel triangulation, custom normals and proportion adjustments',settings:{...cfg}}
 return root
}
// For single-mesh cars keep the atlas UVs. Recolour only pixels close to the dominant paint hue.
function toneMap(pc,color){
 const old=pc.m.map
 if(!old?.image)return old
 if(!pc.ink){
 const c=document.createElement('canvas'),im=old.image,scale=Math.min(1,2048/Math.max(im.width,im.height))
 c.width=Math.round(im.width*scale);c.height=Math.round(im.height*scale)
 const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0,c.width,c.height)
 const raw=ctx.getImageData(0,0,c.width,c.height),a=raw.data,hist=new Float32Array(36),v=rgb(0),hsl={}
 for(let k=0;k<a.length;k+=28){v.setRGB(a[k]/255,a[k+1]/255,a[k+2]/255);v.getHSL(hsl)
 if(hsl.l>.075&&hsl.l<.83&&hsl.s>.19)hist[Math.floor(hsl.h*36)%36]+=hsl.s*hsl.l}
 let best=hist.indexOf(Math.max(...hist)),h=(best+.5)/36
 if(pc.sourceId==='jdm-tuner-sports-car')h=.71
 if(pc.sourceId==='blue-hatchback-car')h=.60
 if(pc.sourceId==='ToyCar')h=.36
 const grey=pc.sourceId==='black-suv'||(pc.sourceId==='local'&&hist[best]<a.length/28*.0002)
 const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.flipY=old.flipY;tex.wrapS=old.wrapS;tex.wrapT=old.wrapT;tex.repeat.copy(old.repeat);tex.offset.copy(old.offset)
 pc.ink={c,ctx,raw,tex,h,grey}
 }
 const {c,ctx,raw,tex,h,grey}=pc.ink
 if(!color)return old
 if(pc.ink.last===color)return tex
 const dst=ctx.createImageData(c.width,c.height),a=raw.data,b=dst.data,target=rgb(color).convertLinearToSRGB(),v=rgb(0),hs={}
 for(let k=0;k<a.length;k+=4){
  v.setRGB(a[k]/255,a[k+1]/255,a[k+2]/255);v.getHSL(hs)
  const d=Math.abs(hs.h-h),sat=grey?(1-T.MathUtils.smoothstep(hs.s,.08,.32)):T.MathUtils.smoothstep(hs.s,.1,.38)*(1-T.MathUtils.smoothstep(Math.min(d,1-d),.06,.145))
  const w=sat*T.MathUtils.smoothstep(hs.l,grey?.09:.042,grey?.185:.14)*(1-T.MathUtils.smoothstep(hs.l,.67,.91))
  const gain=grey?clamp(hs.l*1.9,.24,1.05):clamp(hs.l*2.2,.21,1.35)
  b[k]=lerp(a[k],target.r*255*gain,w);b[k+1]=lerp(a[k+1],target.g*255*gain,w);b[k+2]=lerp(a[k+2],target.b*255*gain,w);b[k+3]=a[k+3]
 }
 ctx.putImageData(dst,0,0);tex.needsUpdate=true;pc.ink.last=color;return tex
}
