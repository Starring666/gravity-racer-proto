import { createView } from './tunnelView.js?v=191';
import { createFlow, drawShell } from './tunnelFlow.js?v=183';
import { WHEELS, MODS } from './parts.js?v=180';
import { compounds } from './compounds.js?v=182';

const $ = id => document.getElementById('wt-'+id);
const drag = (test,speed) => .5*1.225*test.cd*test.area*(speed/3.6)**2;
function fill(input) {
  input.style.setProperty('--p',100*(input.value-input.min)/(input.max-input.min)+'%');
}

export function createTunnel({renderer,cars,configs,model,finish}) {
  const dialog=document.getElementById('tunnel');
  const shell=new Image();
  let view, test, flow, slot, cfg, locked, live, baseline;
  let tab='base', inspecting=false, angle=0, pitch=0, paused=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let speed=Number($('wind').value), time=0, last=0, raf=0, orbitFrame=0;
  const changed=new Set();

  function refreshShell() {
    if (dialog.open && shell.naturalWidth && test) drawShell($('shell'),shell,$('model'));
  }
  shell.onload=refreshShell;

  function paint(now) {
    if (now-last>=32) {
      time+=Math.min(64,now-last)*speed/120000;
      flow(time,speed);
      last=now;
    }
    raf=requestAnimationFrame(paint);
  }
  function playback() {
    cancelAnimationFrame(raf);
    if (!dialog.open || !flow) return;
    flow(time,speed);
    if (!paused && speed && !inspecting && !document.hidden) raf=requestAnimationFrame(paint);
    $('pause').setAttribute('aria-pressed',paused);
    $('pause').setAttribute('aria-label',paused?'播放气流':'暂停气流');
    $('pause').querySelector('path').setAttribute('d',paused?'M8 5L19 12L8 19Z':'M9 7v10m6-10v10');
  }
  document.addEventListener('visibilitychange',playback);
  $('pause').onclick=()=>{ paused=!paused; playback(); };
  $('wind').oninput=()=>{
    speed=Number($('wind').value);
    readings();
    playback();
  };

  function readings() {
    $('speed').textContent=speed;
    fill($('wind'));
    const d=drag(test,speed);
    const down=cfg.mods.includes('spoiler') ? Math.min(test.mass*38, MODS.spoiler.downforce*(speed/3.6)**2) : 0;
    $('drag').textContent=d.toFixed(2)+' N';
    $('down').textContent=down.toFixed(2)+' N';
    $('area').textContent=test.area.toFixed(4)+' m²';
    $('cd').textContent=test.cd.toFixed(2);
    for (const [key,axis] of [['length','x'],['width','z'],['height','y']]) {
      $(key).textContent=Math.round(test.size[axis]*100);
    }
    const f=speed/300;
    const x=4+192*f, y=51-46*f*f;
    $('curve').setAttribute('d','M4 51 Q'+(4+96*f)+' 51 '+x+' '+y);
    $('point').setAttribute('cx',x);
    $('point').setAttribute('cy',y);
    const diff=d-drag(baseline,speed);
    $('delta').textContent='阻力 '+(diff>0?'+':'')+diff.toFixed(2)+' N';
    $('compare').title='与进入风洞时的 '+baseline.name+' 在相同风速下对比';
    if ($('power')) $('power').textContent=(d*speed/3.6).toFixed(1)+' W';
  }
  $('compare').onclick=()=>{
    $('delta').hidden=!$('delta').hidden;
    $('compare').setAttribute('aria-checked',!$('delta').hidden);
  };

  function fit() {
    test=view.fit(cars[slot],model(slot),cfg,$('model'));
    if (locked && live[slot]) test.mass=live[slot].getMass();
    if (!baseline) baseline={cd:test.cd,area:test.area,name:$('car').textContent};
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
    if (tab==='base') {
      slider('配重块','weightMass','weight',v=>v.toFixed(1)+' kg');
      slider('前后偏移','comX','com-x',v=>v===0?'居中':(v>0?'前 ':'后 ')+Math.round(Math.abs(v)*100)+' mm');
      slider('配重高度','comY','com-y',v=>Math.round(v*100)+' mm');
      tyres();
    } else if (tab==='chassis') {
      slider('左右偏移','comZ','com-z',v=>v===0?'居中':(v>0?'右 ':'左 ')+Math.round(Math.abs(v)*100)+' mm');
      const spec=WHEELS[cfg.wheel];
      settings.insertAdjacentHTML('beforeend','<div class="wt-row">整车质量<output>'+test.mass.toFixed(2)+' kg</output></div>'+
        '<div class="wt-row">滚阻系数<output>'+spec.rollDrag.toFixed(4)+'</output></div>');
      tyres();
    } else {
      const wing=cfg.mods.includes('spoiler');
      const limit=!wing && cfg.mods.length>=3;
      settings.innerHTML='<button class="wt-switch" role="switch" aria-checked="'+wing+'">GT 尾翼<i></i></button>'+
        '<small>'+(limit?'改装位已满，请先在车库卸下一个配件。':'下压力沿用游戏的 GT 尾翼参数。')+'</small>'+
        '<div class="wt-row">阻力功率<output id="wt-power"></output></div>'+
        '<small>根据车身投影、轮胎和改装件估算风阻。尺寸为 1∶10 模型值。</small>';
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
    cfg=locked && car ? car.getCurrentSetup() : configs[slot];
    $('car').textContent=!slot && !model(slot)?'F40':cars[slot].name;
    fit();
    controls();
  }
  $('select').onchange=select;
  $('back').onclick=()=>dialog.close();
  dialog.onclose=()=>{
    cancelAnimationFrame(raf);
    cancelAnimationFrame(orbitFrame);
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
