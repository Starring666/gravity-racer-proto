import {T,opt,$,fmt,clamp,dispose,prepare,stats,sculpt,GLTFExporter} from './engine.js?v=177'
import {sample} from './cars.js?v=177'
const bridge=window.frameElement?.workshop
let sourceFile=null
const stage=$('stage'),renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true})
const cv=renderer.domElement;cv.style.cssText="width:100%;height:100%;display:block;touch-action:none"
stage.prepend(cv)
renderer.setPixelRatio(Math.min(devicePixelRatio*1.35,2));renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.02
const scene=new T.Scene(),camera=new T.PerspectiveCamera(24,1,.05,100)
const env=new T.Scene();env.background=new T.Color(.14,.15,.17)
function studio(x,y,z,w,h,i){
 const obj=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:new T.Color(i,i*.988,i*.972),side:T.DoubleSide}));obj.position.set(x,y,z);obj.lookAt(0,0,0);env.add(obj)}
studio(0,6,-2,10,3,3.9);studio(4,3,4,5,1.5,4);studio(-1,1,-5,9,.81,3);studio(-6,2,0,4,4,3);studio(5,1,0,4,3,.035);studio(0,0,5,9,1,.019);studio(0,-4,0,20,20,.16)
studio(3,2.5,-4,2.7,.24,3.6);studio(-3,2,-4,2.1,.18,4);studio(-4,3,5,3.6,2.4,3.9)
const gen=new T.PMREMGenerator(renderer);scene.environment=gen.fromScene(env,.024).texture;gen.dispose()
scene.add(new T.HemisphereLight(0xffffff,0xffdfc7,.57))
function light(x,y,z,intensity,color){const obj=new T.DirectionalLight(color,intensity);obj.position.set(x,y,z);scene.add(obj)}
light(3,6,-3,1.55,0xfff8ec);light(-3,2,4,2.08,0xe0eeff)
const sh=document.createElement('canvas');sh.width=sh.height=256;const ct=sh.getContext('2d'),gr=ct.createRadialGradient(128,128,0,128,128,128);gr.addColorStop(0,'#101216e4');gr.addColorStop(.52,'#111317b0');gr.addColorStop(.77,'#11131747');gr.addColorStop(1,'#11111100');ct.fillStyle=gr;ct.fillRect(0,0,256,256)
const tex=new T.CanvasTexture(sh),shadows=new T.Group();scene.add(shadows)
function shadow(x,z,w,h,opacity){let o=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:tex,opacity,transparent:true,depthWrite:false}));o.position.set(x,.001,z);o.rotation.x=-Math.PI/2;shadows.add(o)}
function ground(){
 dispose(shadows);shadows.clear();const w=src.size.z
 shadow(0,0,6.35,w*2.02,.51);shadow(0,0,5.45,w*1.62,.79)
 for(let a of src.wheels)for(let sign of [-1,1])shadow(a.x,sign*(w*.405),1.02,.64,1)
}
let src,out,legacy,az=.735,el=.256,zoom=1,mode=2,split=.5,wire=false
function draw(){
 if(!src||!out)return
 const W=stage.clientWidth,H=stage.clientHeight
 if(!W||!H)return
 const D=Math.max(7.98,10.75/camera.aspect)/zoom
 const h=src.size.y*.54
 camera.position.set(Math.sin(az)*Math.cos(el)*D,h+Math.sin(el)*D,-Math.cos(az)*Math.cos(el)*D);camera.lookAt(0,h,0)
 if(mode===3&&!legacy){
  legacy=sculpt(src,{...cfg,span:0,legacy:true})
  legacy.rotation.y=src.raw.rotation.y
  scene.add(legacy)
 }
 function show(raw){
  src.raw.visible=raw&&mode!==3;out.visible=!raw
  if(legacy)legacy.visible=raw&&mode===3
  renderer.render(scene,camera)
 }
 if(mode===1||mode===3){
  renderer.setScissorTest(true)
  const x=Math.round(W*split)
  renderer.setScissor(0,0,x,H);show(true)
  renderer.setScissor(x,0,W-x,H);show(false)
  renderer.setScissorTest(false)
 }else show(!mode)
}
function resize(){
 renderer.setSize(stage.clientWidth,stage.clientHeight,false);camera.aspect=stage.clientWidth/stage.clientHeight;camera.updateProjectionMatrix();draw()
}
new ResizeObserver(resize).observe(stage)
function doModel(){
 if(legacy){scene.remove(legacy);dispose(legacy);legacy=null}
 if(out){scene.remove(out);dispose(out)}
 out=sculpt(src,cfg);out.rotation.y=shadows.rotation.y=src.raw.rotation.y;out.traverse(o=>{if(o.isMesh)o.material.wireframe=wire})
 scene.add(out);draw()
}
function replace(n){
 if(src){scene.remove(src.raw);dispose(src.raw,true)}
 src=n;scene.add(src.raw);ground();doModel()
}

const cfg={},slots=$('library'),nav=$('views'),div=$('divider')
let busy=false,timer,job,spin=false,lastFrame=0,beforeFlip=false
function toast(t){clearTimeout(timer);$('message').textContent=t;$('message').hidden=false;timer=setTimeout(()=>$('message').hidden=true,3600)}
function lock(state,msg='正在生成晶面模型…'){
 busy=state;bridge?.ready(!state && !!out);$('loading').hidden=!state;$('task').textContent=msg
 document.querySelectorAll('button,input,select').forEach(o=>o.disabled=state)
}
const nextPaint=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
function stat(){
 const n=stats(out);$('before').textContent=fmt(src.count);$('after').textContent=fmt(n);$('ratio').textContent=((1-n/src.count)*100).toFixed(1)+'%'
 const atlas=src.pieces.some(x=>x.type==='atlas')
 $('source').textContent=cfg.style==='clay'?'素模显示几何结构，便于检查曲面过渡。':cfg.style==='stock'?'保留原有底色，仍使用晶面几何。':atlas?'贴图车身 · 保留原始图案，换色时按主色估算车漆范围。':'分件材质 · 车身、玻璃、轮胎与灯组分别处理。'
}
const controls=[['span','切面尺度',0,100],['keep','基础留面率',1,70],['protect','特征线保护',0,100],['facet','晶面强度',0,100],['toy','玩具比例',0,100]]
function active(el,i){[...el.children].forEach((b,k)=>b.classList.toggle('active',k===i))}
function selectMode(m){
 mode=m;active($('mode'),m);div.hidden=!(m===1||m===3);$('labels').hidden=div.hidden;$('labels').firstElementChild.textContent=m===3?'V3':'原车';draw()
}
function update(){
 clearTimeout(job);if(busy||!src)return
 doModel();stat()
}
function schedule(){clearTimeout(job);job=setTimeout(update,105)}
for(let [id,name,min,max] of controls){
 $('sliders').insertAdjacentHTML('beforeend','<label class="range"><div class="line"><span>'+name+'</span><output id="v'+id+'"></output></div><input id="'+id+'" type="range" min="'+min+'" max="'+max+'"></label>')
 $(id).oninput=e=>{cfg[id]=+e.target.value;$('v'+id).textContent=cfg[id]+'%';if(!mode)selectMode(2);schedule()}
}
function pickColor(color){
 if(!src)return
 Object.assign(cfg,{color,style:'crystal',tint:true});sync();if(!mode)selectMode(2);schedule()
}
for(let c of ['#cf111b','#f26a18','#edbf27','#39786d','#2456a1','#272a2f','#edece3']){
 let btn=document.createElement('button');btn.className='swatch';btn.style.setProperty('--c',c);btn.dataset.c=c;btn.title=c;btn.onclick=()=>pickColor(c);$('swatches').append(btn)
}
$('color').oninput=e=>pickColor(e.target.value)
$('style').onchange=e=>{cfg.style=e.target.value;if(!mode)selectMode(2);update()}
function sync(){
 for(const [id] of controls){$(id).value=cfg[id];$('v'+id).textContent=cfg[id]+'%'}
 $('color').value=cfg.color;$('style').value=cfg.style
 document.querySelectorAll('.swatch').forEach(b=>b.classList.toggle('active',b.dataset.c===cfg.color&&cfg.style==='crystal'))
}
function defaults(spec){
 Object.assign(cfg,{span:61,keep:spec.keep||6,protect:66,facet:36,toy:56,color:spec.color||'#cf111b',style:'crystal',tint:false})
 sync()
}
$('reset').onclick=()=>{if(!src)return;for(let pc of src.pieces){pc.type=pc.initial;pc.simplified=null;delete pc.scaleOverride}defaults(src.spec);partInfo();update()}
function stop(){spin=false;$('spin').classList.remove('on');$('spin').textContent='↻　旋转'}
function turn(now){
 if(!spin)return
 az+=Math.min(.05,(now-lastFrame)/1000)*.41;lastFrame=now;draw();requestAnimationFrame(turn)
}
$('spin').onclick=()=>{if(spin)stop();else{spin=true;$('spin').textContent='Ⅱ　暂停';$('spin').classList.add('on');requestAnimationFrame(turn)}}
function setSplit(v){
 split=clamp(v,.018,.982);div.style.left=split*100+'%';div.setAttribute('aria-valuenow',Math.round(split*100));draw()
}
div.onpointerdown=e=>{div.setPointerCapture(e.pointerId)}
div.onpointermove=e=>{if(div.hasPointerCapture(e.pointerId))setSplit((e.clientX-stage.getBoundingClientRect().left)/stage.clientWidth)}
div.onkeydown=e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();setSplit(split+(e.key==='ArrowRight'?.04:-.04))}}
;[...$('mode').children].forEach((b,i)=>b.onclick=()=>{if(i===1||i===3){stop();setSplit(.5)}selectMode(i)})
function view(i){
 if(!src)return
 stop()
 if(i===5){
  wire=!wire;if(!mode)selectMode(2)
  out.traverse(o=>{if(o.isMesh)o.material.wireframe=wire});nav.children[5].classList.toggle('active',wire);draw();return
 }
 ;[az,el,zoom]=[[.746,.252,1],[Math.PI/2,.032,1.26],[0,.035,.99],[-Math.PI/2,.04,1.26],[0,1.57,.99]][i]
 active(nav,i);nav.children[5].classList.toggle('active',wire);draw()
}
;[...nav.children].forEach((b,i)=>b.onclick=()=>view(i))
let hands=new Map()
function dist(){const [a,b]=hands.values();return Math.hypot(a[0]-b[0],a[1]-b[1])||1}
cv.onpointerdown=e=>{stop();cv.setPointerCapture(e.pointerId);hands.set(e.pointerId,[e.clientX,e.clientY])}
cv.onpointermove=e=>{
 if(!hands.has(e.pointerId))return
 let old=hands.get(e.pointerId),a=[e.clientX,e.clientY]
 if(hands.size===2){const d=dist();hands.set(e.pointerId,a);zoom=clamp(zoom*dist()/d,.62,2.6)}
 else{az+=(a[0]-old[0])*.007;el=clamp(el+(a[1]-old[1])*.007,.002,1.5706);hands.set(e.pointerId,a)}
 active(nav,-1);nav.children[5].classList.toggle('active',wire);draw()
}
cv.onlostpointercapture=e=>hands.delete(e.pointerId)
cv.onwheel=e=>{e.preventDefault();zoom=clamp(zoom*Math.exp(-e.deltaY*.001),.62,2.6);draw()}
cv.ondblclick=()=>view(0)
async function load(spec,file=null,recipe=null){
 if(busy)return
 clearTimeout(job);stop();lock(true,'正在读取 '+spec.name+'…')
 try{
  await nextPaint();await opt.ready
  const response=file||await fetch('./cars/'+spec.id+'.glb')
  if(!file&&!response.ok)throw Error('样车下载失败，请重试')
  const buf=await response.arrayBuffer()
  const n=await prepare(buf,spec)
  defaults(spec);wire=false;mode=2;beforeFlip=false
  if(src)for(let p of src.pieces)p.ink?.tex.dispose()
  if(recipe){
   Object.assign(cfg,recipe.settings);sync()
   beforeFlip=recipe.flip
   n.raw.rotation.y=beforeFlip?Math.PI:0
   n.pieces.forEach((pc,i)=>{
    pc.initial=pc.type
    const edit=recipe.edits[i]
    if(edit){pc.type=edit.type;pc.scaleOverride=edit.scaleOverride}
   })
  }
  sourceFile=file
  replace(n);partList();view(0);selectMode(2);stat()
  $('name').textContent=spec.name;$('tag').textContent=spec.tag
  active(slots,sample.indexOf(spec))
 }catch(e){console.error(e);toast('载入失败，请检查模型格式与内嵌资源。'+e.message.slice(0,65))}
 finally{lock(false)}
}
for(let spec of sample){
 const b=document.createElement('button');b.className='thumb'
 const im=document.createElement('img');im.src=spec.thumb
 const label=document.createElement('b');label.textContent=spec.short;b.append(im,label);b.onclick=()=>load(spec);slots.append(b)
 const p=document.createElement('p'),link=document.createElement('a');link.href=spec.url;link.target='_blank';link.rel='noopener';link.textContent=spec.name+' ↗'
 p.append(link,document.createElement('br'),spec.credit);$('credits').append(p)
}
$('help').onclick=()=>$('info').showModal()
$('reverse').onclick=()=>{
 if(!src)return
 beforeFlip=!beforeFlip;src.raw.rotation.y=out.rotation.y=beforeFlip?Math.PI:0;shadows.rotation.y=src.raw.rotation.y;if(legacy)legacy.rotation.y=src.raw.rotation.y;$('info').close();view(0)
}
function userFile(f){
 if(!f||busy)return
 if(!/\.(obj|glb)$/i.test(f.name))return toast('请选择 .glb 或 .obj 文件')
 load(localSpec(f),f)
}
$('open').onclick=()=>{$('file').value='';$('file').click()};$('file').onchange=e=>userFile(e.target.files[0])
window.ondragover=e=>e.preventDefault()
window.ondrop=e=>{e.preventDefault();userFile(e.dataTransfer.files[0])}
function download(blob,ext){
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=src.spec.name+'-Facet.'+ext;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
$('save').onclick=()=>{
 if(!out)return;stop();update();draw()
 const c=document.createElement('canvas');c.width=cv.width;c.height=cv.height
 const x=c.getContext('2d');x.fillStyle='#f7f7f4';x.fillRect(0,0,c.width,c.height);x.drawImage(cv,0,0)
 if(mode===1||mode===3){x.fillStyle='#fff';x.fillRect(c.width*split,0,2,c.height)}
 c.toBlob(b=>download(b,'png'))
}
$('export').onclick=async()=>{
 if(!out)return
 stop();update();lock(true,'正在打包 GLB…')
 try{
  await nextPaint()
  out.visible=true
  const buf=await new GLTFExporter().parseAsync(out,{binary:true,onlyVisible:false})
  download(new Blob([buf],{type:'model/gltf-binary'}),'glb')
 }catch(e){toast('导出失败 '+e.message);console.error(e)}finally{lock(false);draw()}
}
const roles={paint:'晶面车漆',glass:'深色玻璃',tire:'哑光轮胎',rim:'轮毂',lamp:'前灯',tail:'尾灯',metal:'金属',trim:'黑色饰板',interior:'内饰',detail:'原始底色',atlas:'整车贴图'}
function partList(){
 const list=$('part');list.replaceChildren()
 src.pieces.forEach((pc,i)=>{pc.initial??=pc.type;list.add(new Option((i+1)+' · '+pc.sh.name,i))})
 list.value=Math.max(0,src.pieces.findIndex(p=>p.type==='paint'||p.type==='atlas'))
 partInfo()
}
function partInfo(){
 const pc=src.pieces[+$('part').value],role=$('role')
 role.replaceChildren()
 for(const [v,name] of Object.entries(roles))if(v!=='atlas'||pc.m.map)role.add(new Option(name,v))
 role.value=pc.type
 $('scope').value=pc.scaleOverride??''
 $('partSetting').style.display=['paint','glass','trim','atlas'].includes(pc.type)?'flex':'none'
}
$('part').onchange=partInfo
$('scope').onchange=e=>{
 const pc=src.pieces[+$('part').value]
 if(e.target.value==='')delete pc.scaleOverride;else pc.scaleOverride=+e.target.value
 if(!mode)selectMode(2);update()
}
$('role').onchange=e=>{
 const pc=src.pieces[+$('part').value]
 pc.type=e.target.value;pc.simplified=null;cfg.style='crystal';partInfo();sync()
 if(!mode)selectMode(2);update()
}
cv.addEventListener('pointerdown',e=>{cv.start=[e.clientX,e.clientY]})
cv.addEventListener('pointerup',e=>{
 if(!src||busy||!cv.start||Math.hypot(e.clientX-cv.start[0],e.clientY-cv.start[1])>4)return
 const box=cv.getBoundingClientRect(),x=(e.clientX-box.left)/box.width,y=(e.clientY-box.top)/box.height
 const ray=new T.Raycaster();ray.setFromCamera({x:x*2-1,y:1-y*2},camera)
 const group=mode===0||mode===1&&x<split?src.raw:mode===3&&x<split?legacy:out
 const hit=ray.intersectObjects(group.children,false)[0]
 if(hit){
  const k=group.children.indexOf(hit.object)
  $('part').value=k;partInfo();toast('已选中 '+src.pieces[k].sh.name+' · '+roles[src.pieces[k].type])
 }
})

function localSpec(f){
 return {id:'local',name:f.name.replace(/\.[^.]+$/,'')||'自定义赛车',tag:'本地模型 · '+(f.size/1048576).toFixed(1)+' MB',obj:/\.obj$/i.test(f.name)}
}
if(bridge){
 bridge.build=async()=>{
  if(busy||!out)throw Error('请先选车')
  stop();update();lock(true,'正在装车…')
  try{
   await nextPaint()
   out.visible=true
   const buffer=await new GLTFExporter().parseAsync(out,{binary:true,onlyVisible:false})
   const edits=src.pieces.map(pc=>({type:pc.type,scaleOverride:pc.scaleOverride}))
   return {buffer,file:sourceFile,id:src.spec.id,name:src.spec.short||src.spec.name,
    settings:{...cfg},edits,flip:beforeFlip}
  }finally{lock(false);draw()}
 }
 window.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!$('info').open){e.preventDefault();bridge.close()}
 })
}
const saved=bridge?.saved
const initial=saved?.file?localSpec(saved.file):sample.find(s=>s.id===saved?.id)
await load(initial||sample[1],saved?.file,initial?saved:null)
