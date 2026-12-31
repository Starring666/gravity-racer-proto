import {createView} from './tunnelView.js?v=274';

export function chooseModel(slot,meta,renderer,prepare,commit){
  const dialog=document.getElementById('model-picker');
  if(dialog.open)return;
  const el=id=>dialog.querySelector('#model-'+id);
  const view=createView(renderer),canvas=el('canvas'),status=el('status'),apply=el('apply');
  const buttons=[...dialog.querySelectorAll('[data-kind]')];
  const presets={stock:{kind:'stock'},w11:{kind:'w11'},custom:slot.custom,legacy:slot.legacy};
  let selected,template,serial=0,angle=.67,pitch=.28,pointer,raf,busy=false;
  const draw=()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>view.inspect(canvas,angle,pitch))};
  const observer=new ResizeObserver(()=>{if(selected)draw()});
  observer.observe(canvas);
  function updateButtons(){
    for(const b of buttons){
      const k=b.dataset.kind;
      b.hidden=!presets[k];
      b.setAttribute('aria-pressed',String(selected?.kind===k));
    }
  }
  async function select(record){
    if(busy)return;
    const ticket=++serial;
    apply.disabled=true;
    status.textContent='正在读取模型…';
    let candidate;
    try{
      candidate=await prepare(record);
      if(ticket!==serial){candidate?.dispose();return}
      view.fit(meta,candidate,{wheel:'standard',weightMass:0,comX:0,comY:.05,comZ:0,mods:[]});
      view.bounds();
      template?.dispose();
      selected=record;template=candidate;
      if(record.kind==='custom')presets.custom=record;
      updateButtons();
      el('title').textContent=record.kind==='stock'?'Ferrari F40':record.kind==='w11'?'Mercedes-AMG F1 W11':record.name;
      el('align').hidden=record.kind!=='custom';
      el('up').value=record.up||'auto';
      status.textContent=candidate?candidate.triangles.toLocaleString()+' 三角面　·　'+(candidate.rolling?'四轮独立转动':'车轮并入车身，无法单独转动'):'原厂车身　·　四轮独立转动';
      angle=.67;pitch=.28;draw();
      apply.disabled=false;
    }catch(error){
      candidate?.dispose();
      if(ticket!==serial)return;
      status.textContent=/[\u4e00-\u9fff]/.test(error.message)?error.message:'无法读取，请检查模型格式和内嵌贴图';
      if(selected)el('up').value=selected.up||'auto';
    }
  }
  async function upload(file){
    if(!file||busy)return;
    const format=file.name.split('.').pop().toLowerCase();
    if(!['glb','gltf','obj'].includes(format)||file.size>32*1024**2||!file.size){
      status.textContent='请选择 32 MB 以内的 GLB、内嵌 glTF 或 OBJ';return;
    }
    const ticket=++serial;
    apply.disabled=true;
    try{
      const buffer=await file.arrayBuffer();
      if(ticket===serial)select({kind:'custom',name:file.name.replace(/\.[^.]+$/,'').slice(0,32),buffer,format});
    }catch{status.textContent='文件读取失败，请重试'}
  }
  el('slot').textContent='0'+(slot.slot+1)+' 号车';
  for(const b of buttons)b.onclick=()=>select(presets[b.dataset.kind]);
  el('upload').onclick=()=>el('file').click();
  el('file').onchange=e=>{upload(e.target.files[0]);e.target.value=''};
  dialog.ondragover=e=>e.preventDefault();
  dialog.ondrop=e=>{e.preventDefault();upload(e.dataTransfer.files[0])};
  el('flip').onclick=()=>select({...selected,flip:!selected.flip});
  el('up').onchange=e=>select({...selected,up:e.target.value});
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);pointer=e};
  canvas.onpointermove=e=>{
    if(pointer?.pointerId!==e.pointerId)return;
    angle+=(e.clientX-pointer.clientX)*.012;
    pitch=Math.max(-.25,Math.min(1.52,pitch+(e.clientY-pointer.clientY)*.01));
    pointer=e;draw();
  };
  canvas.onlostpointercapture=()=>pointer=null;
  el('close').onclick=()=>{if(!busy)dialog.close()};
  dialog.oncancel=e=>{if(busy)e.preventDefault()};
  dialog.onclose=()=>{
    serial++;observer.disconnect();cancelAnimationFrame(raf);view.dispose();template?.dispose();
    canvas.width=1;
    for(const b of buttons)b.onclick=null;
    dialog.ondragover=dialog.ondrop=dialog.oncancel=dialog.onclose=null;
    canvas.onpointerdown=canvas.onpointermove=canvas.onlostpointercapture=null;
    for(const key of ['file','upload','flip','up','apply','close']){
      el(key).onclick=el(key).onchange=null;
    }
  };
  apply.onclick=async()=>{
    if(!selected||busy)return;
    busy=true;apply.disabled=true;
    try{
      await commit(selected,template);
      template=null;
      dialog.close();
    }catch(error){status.textContent=error.message;apply.disabled=false}
    finally{busy=false}
  };
  el('align').hidden=true;el('title').textContent='选择车型';
  updateButtons();
  dialog.showModal();
  select(presets[slot.kind]||presets.stock);
}
