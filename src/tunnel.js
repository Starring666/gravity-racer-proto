import * as units from './scale.js?v=237';
import { createView } from './tunnelView.js?v=249';
import { createFlow, drawShell } from './tunnelFlow.js?v=183';
import { WHEELS } from './parts.js?v=232';
import { compounds } from './compounds.js?v=182';

const $ = id => document.getElementById('wt-'+id);
function fill(input) {
  input.style.setProperty('--p',100*(input.value-input.min)/(input.max-input.min)+'%');
}

export function createTunnel({renderer,cars,configs,model,finish,realMode=()=>false}) {
  const dialog=document.getElementById('tunnel');
  const shell=new Image();
  let view, test, flow, slot, cfg, locked, live, baseline;
  let tab='base', inspecting=false, angle=0, pitch=0, paused=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let speed=Number($('wind').value), time=0, last=0, raf=0, orbitFrame=0;
  let real=false;
  const speedScale=()=>real?units.velocity:1;
  const millimetres=()=>real?units.metre*1000:100;
  const massText=m=>real?(m*units.grams).toFixed(1)+' g':m.toFixed(2)+' kg';
  const changed=new Set();
  let poses=[],values=[],selected=0,poseFrame=0;
  function poseReadout(){
    const c=poses[selected],input=$('travel');
    if(!c||!input)return;
    const pct=Math.round(c.value*100);
    input.value=pct;fill(input);
    $('extent').textContent=c.slide?(c.extent*c.value*22.1).toFixed(1)+' mm':Math.round(c.extent*c.value*180/Math.PI)+'°';
    $('auto').setAttribute('aria-pressed',String(values[selected]==null&&!!c.auto));
    $('auto').hidden=!c.auto;
    $('sides').hidden=!c.pair;
    for(const b of $('sides').children)b.setAttribute('aria-pressed',String(+b.dataset.side===c.side));
    for(const b of settings.querySelectorAll('[data-pct]'))b.setAttribute('aria-pressed',String(+b.dataset.pct===pct));
  }
  function schedulePose(){
    if(!poseFrame)poseFrame=requestAnimationFrame(()=>{
      poseFrame=0;
      if(dialog.open)measure();
    });
  }
  function poseControls(){
    if(!poses.length){
      settings.innerHTML='<p>当前车辆没有活动件。</p><small>在工坊选中板件，添加动作或机械连接并应用，再回到风洞测试。</small>';
      return;
    }
    settings.innerHTML='<select id="wt-part" aria-label="活动部件"></select>'+
      '<div id="wt-sides" class="wt-pcts" aria-label="选择左右侧"><button data-side="-1">左侧</button><button data-side="0">双侧</button><button data-side="1">右侧</button></div>'+
      '<label><span class="wt-row">展开程度<output id="wt-extent"></output></span><input type="range" min="0" max="100" step="1" id="wt-travel" aria-label="展开程度"></label>'+
      '<div class="wt-pcts"><button data-pct="0">收起</button><button data-pct="50">半开</button><button data-pct="100">全开</button></div>'+
      '<button id="wt-auto">随风速变化</button><div class="wt-row">阻力功率<output id="wt-power"></output></div>'+
      '<button id="wt-rest">全部复位</button><small>切换部件会保留当前姿态。仅供测量，不会改写赛车。</small>';
    poses.forEach((c,i)=>$('part').add(new Option(c.name,i)));
    $('part').value=selected;
    $('part').onchange=()=>{selected=+$('part').value;poseReadout()};
    const set=v=>{values[selected]=v;schedulePose()};
    for(const b of $('sides').children)b.onclick=()=>{poses[selected].side=+b.dataset.side;schedulePose()};
    $('travel').oninput=e=>{fill(e.target);set(e.target.value/100)};
    for(const b of settings.querySelectorAll('[data-pct]'))b.onclick=()=>set(b.dataset.pct/100);
    $('auto').onclick=()=>set(values[selected]==null?poses[selected].value:null);
    $('rest').onclick=()=>{values=poses.map(()=>0);for(const c of poses)c.side=0;schedulePose()};
    poseReadout();readings();
  }

  function refreshShell() {
    if (dialog.open && shell.naturalWidth && test) drawShell($('shell'),shell,$('model'));
  }
  shell.onload=refreshShell;

  function paint(now) {
    if (now-last>=32) {
      time+=Math.min(64,now-last)*speed/speedScale()/120000;
      flow(time,speed/speedScale());
      last=now;
    }
    raf=requestAnimationFrame(paint);
  }
  function playback() {
    cancelAnimationFrame(raf);
    if (!dialog.open || !flow) return;
    flow(time,speed/speedScale());
    if (!paused && speed && !inspecting && !document.hidden) raf=requestAnimationFrame(paint);
    $('pause').setAttribute('aria-pressed',paused);
    $('pause').setAttribute('aria-label',paused?'播放气流':'暂停气流');
    $('pause').querySelector('path').setAttribute('d',paused?'M8 5L19 12L8 19Z':'M9 7v10m6-10v10');
  }
  document.addEventListener('visibilitychange',playback);
  $('pause').onclick=()=>{ paused=!paused; playback(); };
  $('wind').oninput=()=>{
    speed=Number($('wind').value);
    if(poses.some((p,i)=>p.auto&&values[i]==null))return schedulePose();
    readings();
    playback();
  };

  $('loads').onclick=()=>{
    const on=$('balance').hidden;
    $('balance').hidden=!on;
    $('resistance').hidden=on;
    $('loads').textContent=on?'看风阻':'看载荷';
  };
  function readings() {
    $('speed').textContent=real?speed.toFixed(1):speed;
    fill($('wind'));
    const wind=speed/3.6/speedScale();
    const load=real?units.newton*1000:1;
    const unit=real?' mN':' N';
    const {drag,down,front,rear,pitch,yaw,y:cpHeight,z}=test.measureAero(wind);
    const d=drag*load;
    $('unit').textContent=unit.trim();
    for(const [id,n] of Object.entries({front,rear,pitch,yaw})){
      const moment=id==='pitch'||id==='yaw';
      $(id).textContent=(load*n*(moment?(real?units.metre*1000:.1):1)).toFixed(2)+unit+(moment?(real?'·mm':'·m'):'');
    }
    $('center').textContent=Math.round(cpHeight*millimetres())+' / '+Math.round(z*millimetres())+' mm';
    $('drag').textContent=d.toFixed(2);
    $('down').textContent=(down*load).toFixed(2)+unit;
    $('area').textContent=real?(test.area*1e4).toFixed(2)+' cm²':test.area.toFixed(4)+' m²';
    $('cd').textContent=test.cd.toFixed(2);
    for (const [key,axis] of [['length','x'],['width','z'],['height','y']]) {
      $(key).textContent=(test.size[axis]*millimetres()).toFixed(real?1:0);
    }
    const f=speed/Number($('wind').max);
    const factor=test.dragK/Math.max(.00001,baseline.dragK);
    const x=4+192*f, y=51-46*f*f*Math.min(1,factor);
    $('curve').previousElementSibling.setAttribute('d','M4 51 Q100 51 196 '+(51-46/Math.max(1,factor)));
    $('curve').setAttribute('d','M4 51 Q'+(4+96*f)+' 51 '+x+' '+y);
    $('point').setAttribute('cx',x);
    $('point').setAttribute('cy',y);
    const diff=d-baseline.dragK*wind**2*load;
    $('delta').textContent='阻力 '+(diff>0?'+':'')+diff.toFixed(2)+unit;
    $('compare').title='与进入风洞时的 '+baseline.name+' 在相同风速下对比';
    if ($('power')) $('power').textContent=(d*speed/3.6).toFixed(1)+(real?' mW':' W');
  }
  $('compare').onclick=()=>{
    $('delta').hidden=!$('delta').hidden;
    $('compare').setAttribute('aria-checked',!$('delta').hidden);
  };

  function fit() {
    const sides=poses.map(c=>c.side);
    poses=view.fit(cars[slot],model(slot),{...cfg,realPhysics:real});
    poses.forEach((c,i)=>c.side=sides[i]||0);
    if(selected>=poses.length)selected=0;
    measure();
  }
  function measure(){
    test=view.measure(cfg,$('model'),values,speed/speedScale());
    poseReadout();
    if (locked && live[slot]) test.mass=live[slot].getMass();
    if (!baseline) baseline={dragK:test.dragK,name:$('car').textContent};
    flow=createFlow($('flow'),test);
    refreshShell();
    readings();
    playback();
    inspect();
  }

  function inspect() {
    if (!inspecting || orbitFrame) return;
    orbitFrame=requestAnimationFrame(()=>{
      orbitFrame=0;
      if (inspecting && dialog.open) view.inspect($('inspect'),angle,pitch);
    });
  }
  $('orbit').onclick=()=>{
    inspecting=!inspecting;
    $('inspect').hidden=$('tip').hidden=!inspecting;
    $('orbit').querySelector('span').textContent=inspecting?'返回风洞':'自由视角';
    angle=.46; pitch=.18;
    inspect();
    playback();
  };
  let dragX,dragY;
  $('inspect').onpointerdown=e=>{
    e.currentTarget.setPointerCapture(e.pointerId);
    dragX=e.clientX; dragY=e.clientY;
    $('tip').hidden=true;
  };
  $('inspect').onpointermove=e=>{
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    angle+=(e.clientX-dragX)*.009;
    pitch=Math.min(1.45,Math.max(-.15,pitch+(e.clientY-dragY)*.009));
    dragX=e.clientX; dragY=e.clientY;
    inspect();
  };
  new ResizeObserver(inspect).observe($('inspect'));

  // Share the original garage controls' units, ranges and per-slot config.
  const settings=$('settings');
  function slider(name,key,source,format) {
    const label=document.createElement('label');
    label.innerHTML='<span class="wt-row">'+name+'<output></output></span>';
    const output=label.querySelector('output');
    const input=document.getElementById('slider-'+source).cloneNode();
    input.id='wt-'+source;
    input.value=cfg[key];
    input.disabled=locked;
    function update() {
      output.textContent=format(cfg[key]);
      fill(input);
    }
    input.oninput=()=>{
      if (key==='weightMass') test.mass+=Number(input.value)-cfg[key];
      cfg[key]=Number(input.value);
      changed.add(slot);
      update();
    };
    input.onchange=readings;
    update();
    label.append(input);
    settings.append(label);
  }
  function tyres() {
    const row=document.createElement('div');
    row.innerHTML='轮胎<div class="wt-tyres"></div>';
    for (const [id,{letter,color}] of Object.entries(compounds)) {
      const button=document.createElement('button');
      button.textContent=letter;
      button.title=WHEELS[id].name;
      button.style.setProperty('--ink','#'+color.toString(16).padStart(6,'0'));
      button.setAttribute('aria-pressed',cfg.wheel===id);
      button.disabled=locked;
      button.onclick=()=>{
        if (cfg.wheel===id) return;
        cfg.wheel=id;
        changed.add(slot);
        fit();
        controls();
      };
      row.lastChild.append(button);
    }
    settings.append(row);
  }
  function controls() {
    settings.replaceChildren();
    for (const btn of $('tabs').children) btn.setAttribute('aria-pressed',btn.dataset.tab===tab);
    $('locked').hidden=!locked;
    $('locked').textContent=locked?'只读模式':'';
    settings.dataset.tab=tab;
    if(tab==='pose')return poseControls();
    if (tab==='base') {
      slider('配重块','weightMass','weight',massText);
      slider('前后偏移','comX','com-x',v=>v===0?'居中':(v>0?'前 ':'后 ')+Math.round(Math.abs(v)*millimetres())+' mm');
      slider('配重高度','comY','com-y',v=>Math.round(v*millimetres())+' mm');
      tyres();
    } else if (tab==='chassis') {
      slider('左右偏移','comZ','com-z',v=>v===0?'居中':(v>0?'右 ':'左 ')+Math.round(Math.abs(v)*millimetres())+' mm');
      const spec=WHEELS[cfg.wheel];
      settings.insertAdjacentHTML('beforeend','<div class="wt-row">整车质量<output>'+massText(test.mass)+'</output></div>'+
        '<div class="wt-row">滚阻系数<output>'+spec.rollDrag.toFixed(4)+'</output></div>');
      tyres();
    } else {
      const wing=cfg.mods.includes('spoiler');
      const limit=!wing && cfg.mods.length>=3;
      settings.innerHTML='<button class="wt-switch" role="switch" aria-checked="'+wing+'">GT 尾翼<i></i></button>'+
        '<small>'+(limit?'改装位已满，请先在车库卸下一个配件。':'整车几何估算，正值为下压力，负值为升力。')+'</small>'+
        '<div class="wt-row">阻力功率<output id="wt-power"></output></div>'+
        '<small>同风速下，阻力取决于 Cd 与迎风面积的乘积。'+(real?'按工坊小车实尺计算。':'尺寸为 1∶10 模型值。')+'</small>';
      settings.firstChild.disabled=locked || limit;
      settings.firstChild.onclick=()=>{
        cfg.mods=wing?cfg.mods.filter(id=>id!=='spoiler'):[...cfg.mods,'spoiler'];
        changed.add(slot);
        fit();
        controls();
      };
      readings();
    }
  }
  for (const btn of $('tabs').children) btn.onclick=()=>{ tab=btn.dataset.tab; controls(); };
  function select() {
    slot=Number($('select').value);
    const car=live[slot];
    cfg=locked && car ? {...configs[slot],...car.getCurrentSetup()} : configs[slot];
    values=[];poses=[];selected=0;
    $('car').textContent=!slot && !model(slot)?'F40':cars[slot].name;
    fit();
    controls();
  }
  $('select').onchange=select;
  $('back').onclick=()=>dialog.close();
  dialog.onclose=()=>{
    cancelAnimationFrame(raf);
    cancelAnimationFrame(orbitFrame);
    cancelAnimationFrame(poseFrame);poseFrame=0;
    orbitFrame=0;
    inspecting=false;
    $('inspect').hidden=$('tip').hidden=true;
    $('orbit').querySelector('span').textContent='自由视角';
    view?.dispose();
    view=flow=test=baseline=null;
    finish(slot,changed);
  };
  function open(focus,readOnly,entities,onlySlot = null) {
    if (!shell.src) shell.src='./assets/tunnel.webp';
    if(real!==realMode()){
      real=realMode();
      const range=$('wind');
      range.max=real?30:300;range.step=real ? .1 : 1;
      speed=real?15:120;range.value=speed;
    }
    changed.clear();
    locked=readOnly;
    live=entities;
    tab='base';
    $('delta').hidden=true;
    $('compare').setAttribute('aria-checked',false);
    const opts = onlySlot !== null
      ? [new Option((onlySlot+1)+' 号 · '+cars[onlySlot].name+'（你的席位）', onlySlot)]
      : cars.map((car,i)=>new Option((i+1)+' 号 · '+car.name,i));
    $('select').replaceChildren(...opts);
    $('select').disabled = onlySlot !== null;
    $('select').value=String(onlySlot !== null ? onlySlot : focus);
    dialog.showModal();
    view=createView(renderer);
    select();
  }
  return { open };
}
