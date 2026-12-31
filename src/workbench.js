import {readShellCut} from './shellCutData.js?v=262';
import {settings,releases,isStore,signals} from './harvest.js?v=248';
import {sensors,motions} from './actionData.js?v=225';
import * as units from './scale.js?v=237';
import {action,canFollow,cleanFollowers,hasActionDoor} from './actionData.js?v=225';
import {actionPanel,presetFor,starter} from './actionTools.js?v=243';
import {framesFor} from './jointData.js?v=244';
import {sheetList,makePanel,current,drawing,drawingPoint,addVertex,onSheet} from './sheetTools.js?v=244';
import {attach,fitChildren,descendants,roller,newSheet,validOutline,MAX_SHEETS,MAX_POINTS} from './sheetData.js?v=244';
import {benchView} from './benchView.js?v=263';
import {cloneWorkbenchBuild as clone, computeBuildPhysics, WORKBENCH_PARTS as stock,
  EXTERNAL_MATERIALS as materials, EXTERNAL_HARDPOINTS as mounts, WORKBENCH_PRESETS,
  createDefaultExternalForMount as makeExt, canMountExternal, canPlacePart, nextPartId,
  encodeBlueprint,decodeBlueprint,cutDimensions,partToLocalBox,getPartSpan} from './workbenchData.js?v=262';

const tools=[
  ['home','整车','M3 15v-4l3-6h12l3 6v6H3z M3 11h18M6 14h2m8 0h2M5 17v2m14-2v2'],
  ['cut','切车身','M3 7h18v10H3z M12 3v18'],
  ['make','制造','M12 3 2 8l10 5 10-5z M2 12l10 5 10-5M2 16l10 5 10-5'],
  ['wheel','轮轴','M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0 M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M12 2v6m0 8v6M2 12h6m8 0h6'],
  ['mass','内装','M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5M12 12v10M7.5 4.5l9 5'],
  ['test','试跑','M5 22V3m0 1c6-5 9 4 16-1v11c-7 5-10-4-16 1']
];
const names={front_lip:'前铲',rear_deck:'尾翼',side_l:'左弹簧门',side_r:'右弹簧门',roller_fl:'左前导轮',roller_fr:'右前导轮',roller_rl:'左后导轮',roller_rr:'右后导轮',under_mid:'磁铁',under_rear:'刹车棉'};
const fields={
  spring_paddle:[['length','门板长度',.35,.85,.01,'mm'],['height','根部高度',.07,.24,.005,'mm'],['tip','末端高度比',.2,1.6,.05,'%'],['angleDeg','打开角度',18,52,1,'°'],['station','铰链前移',-1,2,1,' 格'],['preload','弹簧预紧',1,3,1,' 档']],
  guide_roller:[['downthrustDeg','导轮下倾',-2,10,.5,'°'],['offsetMm','外伸量',.5,3,.1,' mm']],
  aero_blade:[['span','翼展',.55,1.18,.01,'mm'],['chord','翼面深度',.18,.48,.01,'mm'],['aoaDeg','攻角',0,35,1,'°']],
  under_magnet:[['count','磁铁数量',1,3,1,' 枚'],['gapMm','离地间隙',1,4,.1,' mm']],
  slope_brake:[['width','海绵宽度',.5,1.1,.01,'mm'],['gapMm','离地间隙',1,3.5,.1,' mm']]
};
const choices={spring_paddle:['pc','carbon','ptfe'],guide_roller:['alu13','ring19','ptfe'],aero_blade:['carbon','pc'],slope_brake:['mild','hard']};
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const blank=()=>clone({parts:[]});
const button=(action,label,cls='')=>'<button data-do="'+action+'" class="'+cls+'">'+label+'</button>';
const row=(a,b)=>'<div class="wb-line"><span>'+a+'</span><b>'+b+'</b></div>';
const toggles=(group,items,value)=>'<div class="wb-row">'+Object.entries(items).map(([k,v])=>button(group+':'+k,v,String(value)===k?'active':'')).join('')+'</div>';

export function createWorkbench(options) {
  const fmt=(v,unit)=>options.realMode?.()&&unit===' km/h'?(v*units.velocity).toFixed(2)+unit:options.realMode?.()&&unit===' s'?(v*units.second).toFixed(2)+unit:unit==='%'?Math.round(v*100)+'%':unit==='mm'?(v*22.1).toFixed(1)+' mm':Number(v.toFixed(2))+unit;
  const range=([key,label,min,max,step,unit],value)=>'<label><div>'+label+'<b>'+fmt(value,unit)+'</b></div><input aria-label="'+label+'" type="range" data-key="'+key+'" data-unit="'+unit+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'"></label>';
  const {cars,configs,getModel,onApplyAndClose,requestFrame,getTrack}=options;
  const root=document.querySelector('#wb-overlay'), $=s=>root.querySelector(s);
  const panel=$('.wb-inspect'),stage=$('#wb-stage'),slots=$('select');
  const cutControls=document.createElement('div');
  cutControls.className='wb-cut';
  cutControls.hidden=true;
  cutControls.innerHTML=`<canvas class="wb-ink"></canvas>

    <div class="wb-cut-dock"><div class="wb-cut-action" role="status"></div>
    <div class="wb-cut-sides"></div><div class="wb-cut-buttons"></div></div>`;
  stage.append(cutControls);
  const cutButtons=cutControls.querySelector('.wb-cut-buttons');
  const viewer=benchView({...options,stage});
  const ink=cutControls.querySelector('canvas'),ctx=ink.getContext('2d');
  let frame,shape,cutDrag,tool='end',through=true,mirror=false,pulse,guide='';
  const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const plus=(a,b,k)=>[a[0]+b[0]*k,a[1]+b[1]*k];
  const unit=(x,y)=>{const n=Math.hypot(x,y)||1;return [x/n,y/n]};
  function resetStroke(){
    clearTimeout(pulse);frame=shape=cutDrag=null;guide='';
    ctx.clearRect(0,0,ink.width,ink.height);
  }
  function loadCut(){
    resetStroke();ui.cutDraft=ui.build.shellCut;ui.cutChosen=!!ui.cutDraft;
    ui.cutHidden=false;tool='end';through=true;mirror=false;
  }
  function polygon(){
    const {c,n,r}=shape,t=[-n[1],n[0]],far=frame.scale*6;
    if(tool==='patch')return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>[c[0]+x*r,c[1]+y*r*.66]);
    return [plus(c,t,-far),plus(c,t,far),plus(plus(c,t,far),n,far),plus(plus(c,t,-far),n,far)];
  }
  function handles(){
    const {c,n,r}=shape;
    if(tool==='patch')return [c,frame.nearest([c[0]+r,c[1]])];
    const t=[-n[1],n[0]];
    let last=c;
    for(let k=2;k<frame.width+frame.height;k+=2){
      const p=plus(c,t,k);
      if(frame.visible(p))last=p;
    }
    return [c,last];
  }
  const gentle=matchMedia('(prefers-reduced-motion: reduce)');
  function paint(flash=false){
    if(!shape)return;
    const {width,height,mask}=frame;
    if(ink.width!==width||ink.height!==height){ink.width=width;ink.height=height}
    ctx.clearRect(0,0,width,height);
    const poly=polygon();
    ctx.beginPath();poly.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();
    ctx.fillStyle=flash&&!gentle.matches?'rgba(255,193,107,.40)':'rgba(255,169,85,.22)';ctx.fill();
    ctx.strokeStyle='#ffe1a9';ctx.lineWidth=2;ctx.stroke();
    if(mirror)ctx.drawImage(frame.mirrorMask(poly,through),0,0,width,height);
    ctx.globalCompositeOperation='destination-in';ctx.drawImage(mask,0,0,width,height);ctx.globalCompositeOperation='source-over';
    handles().forEach(([x,y],i)=>{
      ctx.beginPath();ctx.arc(x,y,i?5:7,0,2*Math.PI);ctx.fillStyle=i?'white':'#ff9748';ctx.fill();
      ctx.strokeStyle='#493420';ctx.stroke();
    });
    if(flash){clearTimeout(pulse);pulse=setTimeout(()=>paint(false),145)}
  }
  function startShape(e){
    const hit=viewer.shellPoint(e);
    if(!hit)return;
    frame=viewer.cutFrame();
    if(!frame)return;
    const p=frame.nearest(point(e));if(!p)return;
    const axis=unit(...frame.axis.slice(0,2));
    const delta=p.map((x,i)=>x-frame.center[i]);
    const side=delta[0]*axis[0]+delta[1]*axis[1]>=0?1:-1;
    const n=Math.hypot(...frame.axis.slice(0,2))>14?axis.map(x=>x*side):unit(...delta);
    shape={c:frame.nearest(tool==='patch'?p:plus(p,n,-frame.scale*.18)),n,r:frame.scale*.28};
    guide='';cutUI();paint(true);
  }
  function finishShape(){
    const prior=ui.build.shellCut||{};
    const plan=readShellCut({...prior,mode:prior.mode||'remove',...frame.plan(polygon()),through,mirror,flip:false});
    if(!plan||!viewer.acceptCut(plan)){toast('这条线没有分出切块，请向内拖一点');return false}
    resetStroke();
    change(()=>{ui.cutChosen=true;ui.cutHidden=false;ui.build.shellCut=ui.cutDraft=plan});
    return true;
  }
  function cutUI(){
    const saved=ui.build.shellCut,selected=ui.cutChosen;
    const toggle=(action,label,on)=>button(action,label,on?'active':'');
    $('.wb-cut-action').textContent=ui.readOnly?'拖动旋转查看':selected?'拖动检查切口':
      shape?(guide?'已吸附 · '+guide:tool==='patch'?'拖橙点移动，拖白点调整大小':'拖橙点移线，拖白点调斜度'):
      tool==='line'?'在壳上拖一笔画直线':'点想取下的车壳 · 拖空白转车';
    $('.wb-cut-sides').innerHTML=ui.readOnly?'':selected?
      button('cutHide',ui.cutHidden?'显示切块':'只看剩余')+button('cutAgain','重新切割')+button('cutReset','恢复原车'):
      ['end','patch','line'].map((k,i)=>toggle('cutTool:'+k,['整段','局部开孔','画直线'][i],tool===k)).join('')+
      (shape?button('cutConfirm','确认边界','hot'):'');
    cutButtons.innerHTML=ui.readOnly?'':!selected?(shape?toggle('cutThrough','贯穿',through)+toggle('cutMirror','镜像',mirror)+(tool!=='patch'?button('cutFlip','换边'):'')+button('cutAgain','重选'):''):
      '<div class="wb-cut-mode">'+toggle('cutCommit:remove','赛前取下',saved.mode==='remove')+
      toggle('cutCommit:release','比赛中脱离',saved.mode==='release')+'</div>'+
      (saved.mode==='release'?'<label>触发 <select aria-label="脱离触发条件" data-cut-trigger><option value="time">发车后</option><option value="speed">达到车速</option></select><input aria-label="触发阈值" data-cut-threshold type="number" value="'+saved.threshold+'" step="'+(saved.trigger==='time'?.5:5)+'" min="'+(saved.trigger==='time'?.5:5)+'" max="'+(saved.trigger==='time'?120:300)+'">'+(saved.trigger==='time'?'秒':'km/h')+'</label>':'');
    const trigger=cutButtons.querySelector('[data-cut-trigger]');
    if(trigger)trigger.value=saved.trigger;
    cutControls.classList.toggle('orbit',selected||ui.readOnly);
  }
  function cutCommand(cmd,key){
    if(ui.readOnly)return;
    if(cmd==='cutReset')return change(()=>{ui.build.shellCut=null;loadCut()});
    if(cmd==='cutAgain'){resetStroke();ui.cutDraft=null;ui.cutChosen=ui.cutHidden=false}
    if(cmd==='cutCommit')return change(()=>ui.build.shellCut=readShellCut({...ui.build.shellCut,mode:key}));
    if(cmd==='cutHide')ui.cutHidden=!ui.cutHidden;
    if(cmd==='cutConfirm')return finishShape();
    if(cmd==='cutTool'){
      tool=key;through=key!=='patch';
      if(shape){shape.r=frame.scale*.28;paint(true)}
    }
    if(cmd==='cutFlip'&&shape){shape.n=shape.n.map(x=>-x);paint(true)}
    if(cmd==='cutThrough'){through=!through;paint(true)}
    if(cmd==='cutMirror'){mirror=!mirror;paint(true)}
    cutUI();viewer.redraw();
  }
  function point(e){
    const r=stage.getBoundingClientRect();
    return [e.clientX-r.left,e.clientY-r.top];
  }
  function editBoundary(p,d){
    const before=[...shape.c,...shape.n,shape.r].join();
    const hit=frame.snap(frame.nearest(p));
    guide=hit.name;
    if(d.kind==='line'||d.kind==='tilt'){
      const origin=d.kind==='line'?d.start:shape.c;
      if(dist(origin,hit.p)<5)return;
      const angle=Math.atan2(hit.p[1]-origin[1],hit.p[0]-origin[0]);
      const step=Math.PI/12,rounded=Math.round(angle/step)*step;
      const aligned=Math.abs(angle-rounded)<(d.lock===rounded?.085:.05);
      const a=aligned?rounded:angle;d.lock=aligned?rounded:null;
      if(aligned)guide=Math.round(a*180/Math.PI)+'°';
      const n=[-Math.sin(a),Math.cos(a)];
      if(n[0]*d.normal[0]+n[1]*d.normal[1]<0)n.forEach((x,i)=>n[i]=-x);
      shape.n=n;
      if(d.kind==='line')shape.c=frame.nearest(plus(origin,[Math.cos(a),Math.sin(a)],dist(origin,hit.p)/2));
    }else if(d.kind==='size')shape.r=Math.max(5,dist(shape.c,hit.p));
    else shape.c=hit.p;
    if(before!==[...shape.c,...shape.n,shape.r].join())paint(true);
    $('.wb-cut-action').textContent=guide?'已吸附 · '+guide:'松手微调，确认后查看切口';
  }
  stage.addEventListener('pointerdown',e=>{
    if(ui.tab!=='cut'||e.target.closest('.wb-cut,button,input,select')||e.button!==0)return;
    if(cutDrag){
      if(!shape&&!cutDrag.second&&e.pointerType==='touch'){
        stage.setPointerCapture(e.pointerId);cutDrag.second={id:e.pointerId,p:point(e)};
      }
      return;
    }
    const p=point(e);
    let kind='orbit';
    if(!ui.cutChosen&&!ui.readOnly){
      if(shape){
        const [center,edge]=handles();
        kind=dist(p,edge)<20&&dist(p,edge)<dist(p,center)?(tool==='patch'?'size':'tilt'):'move';
      }else if(viewer.shellPoint(e))kind='start';
    }
    stage.setPointerCapture(e.pointerId);
    cutDrag={id:e.pointerId,start:p,last:p,kind,normal:shape?.n};
  });
  stage.addEventListener('pointermove',e=>{
    const d=cutDrag;if(!d||ui.tab!=='cut')return;
    const p=point(e);
    if(d.second){
      const old=dist(d.last,d.second.p),prev=e.pointerId===d.id?d.last:d.second.p;
      if(e.pointerId===d.id)d.last=p;else if(e.pointerId===d.second.id)d.second.p=p;else return;
      viewer.orbit((p[0]-prev[0])/2,(p[1]-prev[1])/2);
      if(old>5)viewer.zoom(dist(d.last,d.second.p)/old);
      return;
    }
    if(d.id!==e.pointerId||!d.moved&&dist(p,d.start)<4)return;
    if(d.kind==='start'){
      const rect=stage.getBoundingClientRect();
      startShape({clientX:rect.left+d.start[0],clientY:rect.top+d.start[1]});
      if(!shape)return;
      d.kind=tool==='line'?'line':tool==='patch'?'size':'move';d.normal=shape.n;
    }
    if(d.kind==='orbit')viewer.orbit(p[0]-d.last[0],p[1]-d.last[1]);
    else editBoundary(p,d);
    d.last=p;d.moved=true;
  });
  stage.addEventListener('pointercancel',()=>{cutDrag=null});
  stage.addEventListener('pointerup',e=>{
    const d=cutDrag;if(!d||(e.pointerId!==d.id&&e.pointerId!==d.second?.id))return;
    cutDrag=null;if(d.second||ui.readOnly||ui.tab!=='cut')return;
    if(!d.moved&&d.kind==='start')startShape(e);
    else if(shape&&!d.moved&&d.kind==='move'&&tool!=='patch'){
      const p=point(e),s=shape;
      if(frame.visible(p)&&(p[0]-s.c[0])*s.n[0]+(p[1]-s.c[1])*s.n[1]<0)cutCommand('cutFlip');
    }
    cutUI();
  });
  cutButtons.addEventListener('change',event=>{
    const saved=ui.build.shellCut;
    if(!saved)return;
    if(event.target.matches('[data-cut-trigger]')){
      const trigger=event.target.value;
      change(()=>ui.build.shellCut={...saved,trigger,threshold:trigger==='time'?5:50});
    }
    if(event.target.matches('[data-cut-threshold]')){
      const value=event.target.valueAsNumber;
      if(Number.isFinite(value))change(()=>ui.build.shellCut=readShellCut({...saved,threshold:value}));
      else event.target.value=saved.threshold;
    }
  });
  const ui={names,snap:true};
  const drafts=new Map();
  let opened=false,fit,phys,drag,toastTimer,gesture,revision=0;
  const activePart=()=>ui.build.parts.find(p=>p.id===ui.selected);
  const activeExt=()=>ui.build.externals.find(e=>e.mountId===ui.mount);
  const state=()=>drafts.get(ui.slot);
  const toast=msg=>{
    const t=$('output');t.textContent=msg;t.hidden=false;
    clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.hidden=true,2800);
  };
  function remember() {
    state().undo.push(clone(ui.build));
    if(state().undo.length>70)state().undo.shift();
    state().redo.length=0;
  }
  function change(fn) {
    if(ui.readOnly)return;
    remember();fn();refresh();
  }
  function refresh(redraw=true) {
    hovering=null;
    revision++;
    state().build=ui.build;
    ui.build.links??=[];
    fitChildren(ui.build.sheets);
    cleanFollowers(ui.build.sheets);
    if(ui.actionEdit==='edit'&&!current(ui)?.action)ui.actionEdit=null;
    if(ui.build.links.length){
      const available=framesFor(ui.build.sheets);
      ui.build.links=ui.build.links.filter(l=>available.has(l.a.key)&&(l.b.key==='body'||available.has(l.b.key)));
    }
    for(const l of ui.build.links)if(l.twin&&!ui.build.links.some(t=>t.id===l.twin))delete l.twin;
    phys=computeBuildPhysics(ui.build,fit);
    viewer.refresh(ui,phys);
    const stats=[['模型质量',phys.totalGrams.toFixed(1)+' g'],['前轴配重',phys.frontPct.toFixed(1)+'%'],['滚阻系数比',phys.avgRollDragMult.toFixed(2)+'×']];
    $('.wb-stats').innerHTML=stats.map(([k,v])=>'<span>'+k+'<b>'+v+'</b></span>').join('');
    $('[data-do="undo"]').disabled=!state().undo.length;
    $('[data-do="redo"]').disabled=!state().redo.length;
    if(!current(ui)?.mirror)ui.mirrorSide=false;
    if(ui.tab==='make'&&!current(ui)&&!ui.placing)selectSheet(ui.build.sheets?.[0]?.id);
    if(redraw){viewer.clearSnap();inspect()}
  }
  function setSlot(idx) {
    ui.rolling=false;
    if(gesture)gesture=null;
    if(!drafts.has(idx)){
      const build=clone(configs[idx].workbenchBuild)||blank();
      drafts.set(idx,{build,before:clone(build),undo:[],redo:[]});
    }
    Object.assign(ui,{slot:idx,build:drafts.get(idx).build,targets:[0,1],selected:null,
      actionEdit:null,mirrorSide:false,orientation:null,
      sheetMat:'carbon',form:'rect',placing:!drafts.get(idx).build.sheets.length,
      sheetId:drafts.get(idx).build.sheets[0]?.id,vertex:null,copy:null,paint:'#'+cars[idx].paintColor.toString(16).padStart(6,'0'),
      level:0,material:'tungsten',rot:0,mount:'roller_fl',expanded:true,tab:'home',shell:'on',scrubbing:false,partial:null});
    slots.value=String(idx);
    fit=viewer.open(cars[idx],getModel(idx),configs[idx]);
    refresh();
  }
  function view(name,shell=ui.shell) {
    ui.partial=null;ui.shell=shell;viewer.resetView(name);refresh();
  }
  function tab(name) {
    ui.rolling=false;ui.actionEdit=null;ui.tab=name;
    if(name!=='cut')resetStroke();
    if(name==='make'&&!current(ui))ui.placing=true;
    if(name==='cut'){
      loadCut();
      ui.shell='on';ui.partial=null;
      refresh();
    }
    else if(name==='wheel')view(ui.targets[0]<2?'front':'rear','off');
    else if(name==='mass')view('top','off');
    else if(name==='roller')view('top','on');
    else view('orbit','on');
  }
  function wheelPanel() {
    const uc=ui.build.undercarriage,idx=ui.targets[0],w=uc.wheels[idx];
    const front=idx<2;
    const group=ui.targets.length===2?(front?'front':'rear'):String(idx);
    const adjust=viewer.detachable?
      toggles('axle',{front:'前轮一起调',rear:'后轮一起调'},group)+
      '<div class="wb-row">'+button('aim:camber','调外倾',['front','rear'].includes(viewer.view)?'active':'')+(front?button('aim:toe','调前束',viewer.view==='top'?'active':''):'')+'</div>'+
      range(['camberDeg','外倾角',-12,12,.1,'°'],w.camberDeg)+
      '<p>负值让轮顶内收，正值让轮顶外张。角度过大会损失侧向抓地。</p>'+
      (front?range(['toeDeg','前束角',-3.5,3.5,.1,'°'],w.toeDeg)+'<p>从上方看，正值让两轮前端靠拢，负值向外。单轮调整会改变跑偏方向。</p>':'')+
      range(['treadWidth','胎面宽度',.55,1.25,.01,'%'],w.treadWidth)+
      range(['diameterScale','轮胎直径',.84,1.12,.01,'%'],w.diameterScale)+
      (front?range(['liftMm','抬高轮轴',0,2.5,.05,' mm'],w.liftMm):'')+
      button('zero','恢复所选车轮'):'<p>这个导入模型的车轮和车身已经合并，无法单独调角度。仍可调轴面、润滑和配重。</p>';
    return '<small>01　/　ALIGNMENT</small><h2>'+({front:'前轮',rear:'后轮'}[group]||['左前轮','右前轮','左后轮','右后轮'][idx])+'调校</h2>'+adjust+
      '<hr><b>全车轴面</b>'+range(['polish','抛光程度',0,100,1,' %'],uc.polish)+
      toggles('lube',{none:'干轴',graphite:'石墨',ptfe:'干膜',oil:'油润滑'},uc.lube)+
      '<p>抛光减少轴面摩擦。油润滑起步阻力低，长距离会逐渐沾灰。</p>';
  }
  function massPanel() {
    const p=activePart();
    let html='<small>02　/　INTERNALS</small><h2>储能与配重</h2>'+
      '<p>选零件，点底盘空格安装。发条靠滚动上弦，转子靠冲击储能，各限一件。</p>'+
      toggles('level',{0:'下层',1:'上层'},ui.level)+'<div class="wb-grid">'+Object.values(stock).map(m=>button('stock:'+m.id,'<i style="--metal:#'+m.colorHex.toString(16).padStart(6,'0')+'"></i>'+m.name+'<span>'+m.grams+' g</span>',ui.material===m.id?'active':'')).join('')+'</div>';
    if(!p)return html+(stock[ui.material].rotatable?button('rotate',ui.rot?'方向 · 横放':'方向 · 纵放'):'')+
      '<p class="wb-tip">钨块适合集中重量，黄铜适合微调。制震块占两层，干冰会在比赛中逐渐减轻。</p>';
    html='<small>02　/　INTERNALS</small><h2>加工配重</h2>';
    const box=partToLocalBox(p);
    html+='<hr>'+row(stock[p.type].name,'<span id="wb-cutmass"></span>');
    if(isStore(p.type)){
      const {release,target}=settings(p);
      const panels=ui.build.sheets.flatMap((s,i)=>s.action?[[s.id,'板件 '+(i+1)+' · '+sensors[s.action.trigger]+' → '+motions[s.action.motion]+(s.mirror?' ×2':'')]]:[]);
      const installed=new Set([...(configs[ui.slot].mods||[]),...ui.build.parts.map(x=>x.type),
        ...ui.build.externals.map(x=>x.type==='under_magnet'?'magnet':x.type)]);
      if(ui.build.sheets.some(p=>p.roller))installed.add('guide_roller');
      if(hasActionDoor(ui.build)){
        installed.add('doors');installed.delete('spring_paddle');
      }else if(installed.has('spring_paddle'))installed.delete('doors');
      const links=Object.entries(signals).filter(([id])=>installed.has(id))
        .concat(panels.filter(([id])=>id!==target).map(([id,label])=>[id,label+' · 启动']));
      const options=(cmd,items,value)=>'<div class="wb-grid">'+items.map(([id,label])=>button(cmd+':'+id,label,id===value?'active':'')).join('')+'</div>';
      html=html.replace('加工配重','储能设置')+'<p>'+(p.type==='winder'?'车轮接地滚动时上弦，略增加滚阻。':'吸收各方向速度突变，轻微抵抗冲击。进出站不取能。')+'满仓才可释放，等待触发时停止取能。</p>'+
        '<h3>给谁用</h3>'+options('send',[['wheels','车轮 · 提速'],...panels],target)+
        (!panels.length?'<p>在「制造」里给板件加动作，就可以把能量传给它。</p>':'')+
        (target!=='wheels'&&!panels.some(([id])=>id===target)?'<p class="wb-tip">原板件已移除，储能暂停，请重新选择。</p>':'')+
        '<h3>什么时候释放</h3>'+options('fire',Object.entries(releases).filter(([id])=>target!=='wheels'||id!=='assist'),release)+
        (links.length?'<h3>或由零件触发</h3>'+options('fire',links,release):'<p>装上活动板、弹射门或其他可联动零件后，可用它们触发释放。</p>')+
        (!Object.hasOwn(releases,release)&&!links.some(([id])=>id===release)?'<p class="wb-tip">触发零件不可用，请重选。</p>':'')+
        '<p class="wb-tip">'+(release==='assist'?'等板件本身启动再助力，不额外触发。':target==='wheels'?'接地时沿行驶方向持续提速 0.40 秒。':'触发板件并助力 0.24 秒，保留冷却和行程限制。')+'释放后自动再充。</p>';
    }else if(p.type!=='damper'){
      const cut=cutDimensions(p);
      html+=['长','厚','宽'].map((name,i)=>{
        const k=['cutX','cutY','cutZ'][i];
        const dim=[box.wx*fit.x,box.wy,box.wz*fit.z][i]/cut[i];
        return range([k,name,.15,1,.01,'%'],cut[i]).replace('data-key','data-dim="'+dim+'" data-key').replace(fmt(cut[i],'%'),fmt(dim*cut[i],'mm'));
      }).join('')+range(['biasX','格内前后微调',-1,1,.01,'%'],p.biasX||0)+range(['biasZ','格内左右微调',-1,1,.01,'%'],p.biasZ||0)+
        '<p>裁短或磨窄后可在格内微调。尺寸按模型比例估算，底座仍占原格位。</p>';
    }
    return html+'<div class="wb-row">'+(stock[p.type].rotatable?button('rotate','旋转 90°'):'')+(p.type!=='damper'?button('transfer',ui.level?'移到下层':'移到上层'):'')+'</div>';
  }
  function rollerPanel(){
    const e=activeExt();
    const points=Object.keys(names).filter(k=>k.startsWith('roller_')).map(k=>
      button('site:'+k,names[k]+(ui.build.externals.some(v=>v.mountId===k)?' ✓':''),ui.mount===k?'active':'')).join('');
    return '<small>制造　/　导轮</small><h2>导轮</h2>'+button('freeRoller','＋ 自由安装导轮','hot')+'<p>点选车身或板件，安装后可调整直径、厚度和角度。</p><b>四角快装</b><div class="wb-grid">'+points+'</div>'+
      '<p>点车上的安装位选择位置。接触护栏时，导轮会减少擦墙损耗。</p>'+
      (e?'<h3>轮面材料</h3>'+toggles('mat',Object.fromEntries(choices.guide_roller.map(m=>[m,materials[m].name])),e.material)+
      fields.guide_roller.map(f=>range(f,e[f[0]])).join(''):'');
  }
  function fabricationTabs(){
    return '<div class="wb-row">'+button('tab:make','自由板件',ui.tab==='make'?'active':'')+
      button('tab:roller','导轮',ui.tab==='roller'?'active':'')+'</div>';
  }
  function testPanel() {
    return '<small>04　/　TEST RUN</small><h2>赛道对照</h2><b>'+options.getTrackName()+'</b>'+
      '<p>用进车间时的方案和当前草稿，分别单车试跑同一段。使用比赛的物理引擎，关闭对手与进站。</p>'+
      '<div class="wb-row">'+button('run',options.realMode?.()?'前 3.32 米':'前 150 米')+button('full',getTrack(ui.slot).spline.isLoop?'对比一圈':'对比全程','hot')+'</div>'+'<div id="wb-result" aria-live="polite"></div><hr>'+
      row('模型总重',phys.totalGrams.toFixed(2)+' g')+row('前 / 后',phys.frontPct.toFixed(1)+' / '+phys.rearPct.toFixed(1)+' %')+
      row('左 / 右',phys.leftPct.toFixed(1)+' / '+phys.rightPct.toFixed(1)+' %')+
      row('占用空间',phys.occupiedCells+' / '+phys.totalValidCells)+
      row('估算转动惯量比',phys.avgRotInertiaMult.toFixed(2)+'×')+
      '<p>质量按车间模型用料计算，不含主菜单的旧配件。自由板件叠加在现有配置上。安装内件或导轮后，车间配重取代主菜单的单块配重。</p>';
  }
  function details() {
    return '<details><summary>方案与规则</summary>'+toggles('rules',{regulation:'限重 115 g',sandbox:'自由改装'},ui.build.rulesMode)+
      '<select data-preset aria-label="套用方案"><option value="">选择预设方案</option>'+Object.entries(WORKBENCH_PRESETS).filter(([,v])=>v.externals.every(e=>e.type==='guide_roller')).map(([k,p])=>'<option value="'+k+'">'+p.name+'</option>').join('')+'</select>'+
      '<textarea aria-label="蓝图代码" placeholder="粘贴蓝图代码"></textarea><div class="wb-row">'+button('export','生成蓝图')+button('import','导入蓝图')+'</div>'+button('reset','清空当前车改装')+
      (ui.build.links.length?button('unlinkOld','拆除旧连接 · 保留板件'):'')+
      ui.build.externals.filter(e=>e.type!=='guide_roller').map(e=>button('removeOld:'+e.mountId,'拆下旧件 · '+names[e.mountId])).join('')+'</details>';
  }
  function dynamic() {
    drawing(ui,root);
    if($('#wb-cutmass'))$('#wb-cutmass').textContent=phys.resolvedParts.find(p=>p.id===ui.selected)?.grams.toFixed(2)+' g';
    for(const axis of ['X','Z']) {
      const el=$('[data-key=bias'+axis+']');
      if(el)el.parentNode.hidden=(activePart()['cut'+axis]??1)>=1;
    }
  }
  function toolBar(){
    if(ui.readOnly)return '';
    const item=(cmd,label,type='')=>{
      const icon={hot:'M12 5v14M5 12h14',danger:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
        swap:'M4 8h15l-4-4M20 16H5l4 4'}[type];
      return button(cmd,'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icon+'"/></svg>'+label,type);
    };
    let html='';
    if(ui.tab==='make'&&current(ui)&&!ui.placing){
      if(ui.actionEdit==='edit')html=item('actMore','替换动作','swap')+item('actRemove','删除动作','danger');
      else if(!ui.actionEdit)html=item('fabNew','加装','hot')+
        (current(ui).roller?item('freeRoller','加导轮','swap'):item('actOpen',current(ui).action?'编辑动作':'加动作','swap'))+
        item('fabDelete',descendants(ui.build.sheets,current(ui).id).size>1?'整组删除':'删除','danger');
    }
    if(ui.tab==='roller'){
      if(activeExt()){
        const mirror=mounts[ui.mount].mirror;
        const replacing=ui.build.externals.some(e=>e.mountId===mirror);
        html=(mirror?item('mirror',replacing?'替换对侧':'加装对侧',replacing?'swap':'hot'):'')+item('mount','拆下导轮','danger');
      }else html=item('mount','加装'+names[ui.mount],'hot');
    }
    if(ui.tab==='mass'&&activePart())html=item('palette','加装内件','hot')+item('delete','删除内件','danger');
    return html?'<div class="wb-tools" role="group" aria-label="当前部件操作">'+html+'</div>':'';
  }
  function inspect() {
    $('nav').innerHTML=tools.map(([id,name,path])=>button('tab:'+id,'<svg viewBox="0 0 24 24"><path d="'+path+'"/></svg>'+name,id===(ui.tab==='roller'?'make':ui.tab)?'active':'')).join('');
    const home=ui.tab==='home';
    root.dataset.tool=ui.tab;
    $('aside').inert=home||ui.tab==='cut';
    cutControls.hidden=ui.tab!=='cut';
    if(ui.tab==='cut'){panel.replaceChildren();cutUI();return}
    if(home){panel.replaceChildren();viewBar();return}
    const scroll=$('aside').scrollTop;
    const detailsOpen=$('details')?.open;
    const sheet=current(ui);
    const free=button('freeRoller','＋ 自由安装导轮','hot');
    const parent=ui.build.sheets.find(s=>s.id===sheet?.mount?.id);
    const mounted=parent&&!ui.placing?'<div class="wb-row">'+button('parent','装在板件 '+(ui.build.sheets.indexOf(parent)+1)+' ↗')+
      (driver(parent)?button('tryMount','试联动'):'')+'</div>':'';
    const make=()=>ui.rolling&&ui.placing?'<h2>放置导轮</h2><p>点车身或板件表面。装在活动板上会随它运动。</p>'+button('fabPick','取消放置'):
      sheet?.roller&&!ui.placing?mounted+'<h2>自由导轮</h2>'+sheetList(ui)+
      '<div class="wb-row">'+button('fabMirror','左右镜像',sheet.mirror?'active':'')+button('fabLock',sheet.locked?'解锁位置':'锁定位置',sheet.locked?'active':'')+'</div>'+
      toggles('fabMat',{alu:'铝合金',plastic:'工程塑料',rubber:'包胶'},sheet.mat)+
      [['length','直径',.1,.85,.005,'mm'],['thick','厚度',.018,.22,.001,'mm'],['bend','左右倾角',-90,90,1,'°'],
       ['tilt','前后倾角',-90,90,1,'°'],['spin','旋转方向',-180,180,1,'°']].map(f=>range(f,sheet[f[0]])).join('')+
      range(['standoff','轴座高度',0,.75,.005,'mm'],Math.hypot(sheet.dx,sheet.dy,sheet.dz)):
      ui.actionEdit&&sheet&&!ui.placing?actionPanel(ui,sheet,{button,range,resetTime:fmt(4,' s')}):
      mounted+free+((!sheet||ui.placing)?starter(button):'')+makePanel(ui,{button,toggles,range})+
      (sheet&&!ui.placing?button('actDoor','试做超车门'):'');
    panel.innerHTML=((ui.tab==='make'&&!ui.actionEdit)||ui.tab==='roller'?fabricationTabs():'')+toolBar()+
      ({make,wheel:wheelPanel,mass:massPanel,roller:rollerPanel,test:testPanel})[ui.tab]()+details();
    if(detailsOpen)$('details').open=true;
    if(ui.readOnly)panel.querySelectorAll('button,select,input,textarea').forEach(el=>el.disabled=true);
    $('aside').scrollTop=scroll;
    dynamic();viewBar();
    if(ui.tab==='make'&&!ui.actionEdit&&current(ui)?.locked&&!ui.placing){
      for(const el of panel.querySelectorAll('[data-key],[data-do^="nudge"],[data-do=fabReset],[data-do=fabStand],[data-do=fabRemovePoint],[data-do=fabCenter]'))el.disabled=true;
    }
  }
  function viewBar() {
    const snap=$('#wb-snap');
    snap.classList.toggle('active',ui.snap);
    snap.setAttribute('aria-pressed',String(ui.snap));
    snap.textContent=ui.snap?'◎ 吸附开':'○ 吸附关';
    $('.wb-views').innerHTML=Object.entries({orbit:'立体',top:'俯视',front:'车头',rear:'车尾',side:'侧面',...(ui.tab==='make'?{bottom:'车底'}:{})}).map(([k,n])=>button('view:'+k,n,viewer.view===k?'active':'')).join('');
    $('[data-do=shell]').textContent=ui.shell==='on'?'拆开车壳':'装回车壳';
    $('[data-do=hide]').textContent=ui.shell==='off'?'显示车壳':'移开车壳';
    $('.wb-hint').textContent=ui.readOnly?'比赛中仅可查看，回到车库即可改装':
      ui.tab==='home'?(ui.shell==='on'?((ui.build.links.length||ui.build.sheets.length)?'点板件编辑 · 上拉车壳拆开':'上拉车壳拆开 · 点轮胎调校 · 拖背景旋转'):'点底盘装内件，点轮胎调校'):
      ui.actionEdit==='edit'?'拖橙点设行程 · 点一下试动作 · 拖背景旋转':
      ui.tab==='make'&&current(ui)?.locked&&!ui.placing?'位置已锁定 · 解锁后可移动和裁切':
      ui.tab==='make'?(ui.placing?'点车身或板件放置 · 拖空白处旋转':current(ui)?.roller?'拖动移位 · 拖径向手柄缩放':'拖板件移位 · 拖长宽手柄缩放') :
      ui.tab==='mass'?(activePart()&&activePart().type!=='damper'&&!isStore(activePart().type)&&viewer.view==='top'?'拖右下角裁切 · 拖配重移动 · 橙点为重心':'点空格安装 · 拖内件移位 · 橙点为重心'):ui.tab==='roller'?'点安装位选导轮 · 可镜像到对侧':
      ui.tab==='wheel'&&['front','rear','top'].includes(viewer.view)?'拖橙色圆点调角度 · 点轮胎单独调整':'拖动旋转 · 滚轮缩放';
  }
  function axle(k) {
    ui.targets=k==='front'?[0,1]:k==='rear'?[2,3]:[Number(k)];
    if(['front','rear'].includes(viewer.view))viewer.resetView(ui.targets[0]<2?'front':'rear');
    refresh();
  }
  function selectMount(k) {
    ui.mount=k;ui.expanded=true;
    view(k.startsWith('under')?'bottom':'top','on');
  }
  function putExt(ext) {
    const check=canMountExternal(ui.build,ext);
    if(!check.ok)return toast(check.reason);
    change(()=>{ui.build.externals=ui.build.externals.filter(e=>e.mountId!==ext.mountId).concat(ext)});
  }
  function place(p) {
    const check=canPlacePart(ui.build.parts,p,p.id,ui.build.externals);
    if(!check.ok)return toast(check.reason);
    change(()=>{
      ui.build.parts=ui.build.parts.filter(old=>old.id!==p.id).concat(p);
      ui.selected=p.id;ui.material=p.type;
    });
  }
  function selectSheet(id,mirror=false){
    ui.actionEdit=null;ui.mirrorSide=!!mirror;
    ui.rolling=false;ui.sheetId=id;ui.placing=!id;ui.copy=null;ui.vertex=null;
    $('aside').scrollTop=0;
  }
  function driver(p){
    while(p&&!p.action)p=ui.build.sheets.find(s=>s.id===p.mount?.id);
    return p;
  }
  function previewSheet(hit){
    if(ui.rolling)return viewer.hover(hit,hit&&roller('',hit));
    viewer.hover(hit,hit&&(ui.copy||newSheet('',ui.sheetMat,ui.form,hit)));
  }
  function install(hit,mat=ui.sheetMat){
    if(!hit)return toast('请点车身或已安装板件的表面');
    if((ui.build.sheets?.length||0)>=MAX_SHEETS)return toast('每车最多 '+MAX_SHEETS+' 块原件');
    const id=nextPartId();
    const piece=ui.rolling?roller(id,hit):ui.copy?{...structuredClone(ui.copy),locked:false,id,at:hit.at,n:hit.n,dx:0,dy:0,dz:0}:newSheet(id,mat,ui.form,hit);
    const parent=ui.build.sheets.find(s=>s.id===hit.sheet);
    if(!attach(piece,hit,ui.build.sheets,piece.roller?.16:0))return toast('请选择板件或车身，导轮不能作为底座');
    if(parent?.mirror)piece.mirror=true;
    change(()=>{ui.build.sheets.push(piece);selectSheet(id,hit.mirror)});
  }
  function fabrication(cmd,key){
    const p=current(ui);
    if(cmd==='fabPick'||cmd==='fabNew'||cmd==='fabCopy'){
      viewer.resetRig();ui.rolling=false;
      if(cmd==='fabPick')selectSheet(p?.id||ui.build.sheets?.[0]?.id);
      else {ui.placing=true;ui.copy=cmd==='fabCopy'?p:null;ui.sheetMat=p?.mat||ui.sheetMat}
      $('aside').scrollTop=0;refresh();return;
    }
    if(cmd==='fabForm'){ui.form=key;inspect();return}
    if(cmd==='fabMat'&&(ui.placing||!p)){ui.sheetMat=key;inspect();return}
    if(!p)return;
    if(cmd==='fabLock')return change(()=>p.locked=!p.locked);
    if(cmd==='fabCenter'){
      if(p.mount)return change(()=>{p.mount.point[0]=p.mount.point[1]=0});
      if(p.mirror)return toast('先关闭左右镜像，避免两块板重叠');
      if(p.locked)return;
      if(Math.abs(p.n[2])>.75)return toast('侧面板件请用左右镜像，居中会埋进车身');
      const aligned=viewer.centerSheet(p);
      if(!aligned)return toast('中线没有可安装的表面');
      return change(()=>reseat(p,aligned));
    }
    if(cmd==='fabMirror'&&p.mirror&&ui.build.links.some(l=>[l.a.key,l.b.key].includes(p.id+':true')))
      return toast('镜像板仍有连接，请在方案与规则里拆除旧连接');
    if(cmd==='fabMirror'&&!p.mirror&&Math.abs(p.at[2]+p.dz)<.03)
      return toast('板件已在中线，请先移到一侧再镜像');
    if(cmd==='fabRemovePoint'){
      const next=p.points.filter((_,i)=>i!==ui.vertex);
      if(!validOutline(next))return toast('请保留至少三个点，轮廓线不能交叉');
      return change(()=>{p.points=next;p.pivot=onSheet(next,p.pivot);ui.vertex=null});
    }
    change(()=>{
      if(cmd==='fabMirror'){
        const enable=!p.mirror,ids=descendants(ui.build.sheets,p.id);
        for(const s of ui.build.sheets)if(ids.has(s.id))s.mirror=enable;
        if(!enable)ui.mirrorSide=false;
        else mirrorBase(p);
      }
      if(cmd==='fabFinish')p.finish=key;
      if(cmd==='fabMat')p.mat=key;
      if(cmd==='fabStand'||cmd==='fabReset')ui.fold=p.id;
      if(cmd==='fabStand'){
        if(viewer.view==='top')viewer.resetView('orbit');
        const low=Math.min(...p.points.map(v=>v[1]));
        const edge=p.points.filter(v=>v[1]===low);
        const x=edge.reduce((s,a)=>s+a[0],0)/edge.length;
        Object.assign(p,{pivot:onSheet(p.points,[x,low]),bend:90,tilt:0,dx:0,dy:0,dz:0});
      }
      if(cmd==='fabReset')Object.assign(p,{pivot:onSheet(p.points,[0,0]),spin:0,bend:0,tilt:0,dx:0,dy:0,dz:0});
      if(cmd==='fabDelete'){
        const ids=descendants(ui.build.sheets,p.id);
        ui.build.sheets=ui.build.sheets.filter(a=>!ids.has(a.id));
        selectSheet(ui.build.sheets.at(-1)?.id);
      }
    });
  }
  function mutate(fn){
    if(!gesture){remember();gesture=true}
    fn();refresh(false);dynamic();
  }
  function focusLink(id){
    if(id.startsWith('act/')){
      const [,sheet,mirror]=id.split('/');
      focusBoard({sheet,mirror:mirror==='1'});return actionCommand('actOpen');
    }
    const key=ui.build.links.find(l=>l.id===id)?.a.key;
    if(key)focusBoard({sheet:key.split(':')[0],mirror:key.endsWith(':true')});
  }
  function focusBoard(hit){
    ui.tab='make';ui.shell='on';ui.partial=null;

    selectSheet(hit.sheet,hit.mirror);refresh();
  }
  function setHeight(p,height){
    [p.dx,p.dy,p.dz]=p.n.map(v=>v*height);
  }
  function mirrorBase(p){
    const base=ui.build.sheets.find(s=>s.id===p.mount?.id);
    if(base&&!base.mirror&&Math.abs(base.at[2]+base.dz)>.03){base.mirror=true;mirrorBase(base)}
  }
  function reseat(p,hit){
    const height=Math.min(.75,Math.hypot(p.dx,p.dy,p.dz));
    if(ui.build.links.some(l=>l.a.key.startsWith(p.id+':')||l.b.key.startsWith(p.id+':'))&&hit.sheet)return;
    if(attach(p,hit,ui.build.sheets,height)&&p.mirror)mirrorBase(p);
  }
  function nudge(key){
    const p=current(ui);
    if(!p||ui.placing||p.locked||ui.readOnly)return;
    const next=viewer.nudge(p,key,ui.mirrorSide);
    if(!next)return toast('这个方向没有连续安装面，请换个角度或拖到其他位置');
    change(()=>reseat(p,next));
  }
  function actionCommand(cmd,key){
    const p=current(ui),list=ui.build.sheets;
    const show=()=>{refresh();$('aside').scrollTop=0};
    if(cmd==='actDoor'){
      const existing=list.find(t=>t.action?.trigger==='front'&&t.mirror&&t.action.motion==='swing');
      if(existing){
        focusBoard({sheet:existing.id});
        return actionCommand('actOpen');
      }
      if(list.length>=MAX_SHEETS)return toast('请先腾出一块板的位置');
      const hit=viewer.doorSite();
      if(!hit)return toast('找不到侧面，装回车壳后再试，或手动放板');
      const door=newSheet(nextPartId(),'carbon','taper',hit);
      Object.assign(door,{action:action(),length:.94*fit.x,width:.33,mirror:true,finish:'raw'});
      change(()=>{
        list.push(door);selectSheet(door.id);ui.tab='make';ui.actionEdit='edit';
        ui.shell='on';ui.partial=null;viewer.resetView('top');
      });
      viewer.demo(door.id);return;
    }
    if(!p)return;
    if(cmd==='actBack'){ui.actionEdit=null;return show()}
    if(cmd==='actOpen'||cmd==='actMore'){
      ui.shell='on';ui.partial=null;
      if(ui.build.links.some(l=>l.a.key.startsWith(p.id+':')&&!['spring','rod'].includes(l.kind)))
        return toast('这块板已安装主连接，请在方案与规则里拆除旧连接');
      ui.actionEdit=cmd==='actOpen'&&p.action?'edit':'pick';return show();
    }
    if(cmd==='actPick'){
      const a=action(key,presetFor(key));
      if(key==='follow'){
        const other=list.find(t=>canFollow(list,p.id,t.id));
        if(!other){stopHover();return toast('请先给另一块板添加动作，再来联动')}
        a.source=other.id;
      }
      change(()=>{p.action=a;ui.actionEdit='edit'});$('aside').scrollTop=0;
    }
    if(cmd==='actRemove'){
      const n=list.filter(t=>t.action?.source===p.id).length;
      change(()=>{delete p.action;ui.actionEdit=null});
      if(n)toast('同步解除跟随，板件已保留。可撤销');
      $('aside').scrollTop=0;return;
    }
    if(cmd==='actRest')return viewer.resetRig();
    if(cmd==='actTry')return viewer.simulate(p.id,p.action.trigger,ui.mirrorSide);
    if(cmd==='actFlip')change(()=>p.action.reverse=!p.action.reverse);
    viewer.demo(p.id);
  }
  function perform(action) {
    const [cmd,key]=action.split(':'),s=state(),ext=activeExt(),p=activePart();
    if(cmd==='apply'&&ui.tab==='cut'&&shape&&!finishShape())return;
    if(cmd==='apply'||cmd==='cancel')return close(cmd==='apply');
    if(cmd.startsWith('cut'))return cutCommand(cmd,key);
    if(cmd==='snap'){ui.snap=!ui.snap;viewer.clearSnap();viewer.hover(null);inspect();return}
    if(cmd==='fold')return tab('home');
    if(cmd==='tab') {tab(key);$('aside').scrollTop=0;return}
    if(cmd==='view') {
      if(ui.tab==='wheel' && (key==='front'||key==='rear'))ui.targets=key==='front'?[0,1]:[2,3];
      return view(key);
    }
    if(cmd==='shell')return view('orbit',ui.shell==='on'?'lift':'on');
    if(cmd==='hide')return view('orbit',ui.shell==='off'?'lift':'off');
    if(cmd==='axle')return axle(key);
    if(cmd==='aim')return view(key==='toe'?'top':ui.targets[0]<2?'front':'rear','off');
    if(ui.readOnly)return;
    if(cmd==='freeRoller'){
      viewer.resetRig();ui.tab='make';ui.placing=ui.rolling=true;ui.copy=ui.actionEdit=ui.partial=null;ui.shell='on';
      refresh();$('aside').scrollTop=0;return;
    }
    if(cmd==='parent'){const id=current(ui).mount.id;selectSheet(id,ui.mirrorSide&&ui.build.sheets.find(s=>s.id===id).mirror);return refresh()}
    if(cmd==='tryMount')return viewer.demo(driver(current(ui)).id,false);
    if(cmd.startsWith('act'))return actionCommand(cmd,key);
    if(cmd==='nudge')return nudge(key);
    if(cmd==='site')return selectMount(key);
    if(cmd==='unlinkOld')return change(()=>ui.build.links=[]);
    if(cmd==='removeOld')return change(()=>ui.build.externals=ui.build.externals.filter(e=>e.mountId!==key));
    if(cmd.startsWith('fab'))return fabrication(cmd,key);
    if(cmd==='undo'||cmd==='redo') {
      if(!s[cmd].length)return;
      s[cmd==='undo'?'redo':'undo'].push(clone(ui.build));ui.build=s[cmd].pop();ui.selected=null;
      if(ui.tab==='cut')loadCut();

      if(ui.tab==='make')selectSheet(current(ui)?.id||ui.build.sheets.at(-1)?.id);
      refresh();return;
    }
    if(cmd==='level'||cmd==='stock'){
      if(cmd==='level')ui.level=+key;
      else {ui.material=key;ui.rot=0;if(key==='damper')ui.level=0}
      ui.selected=null;view('top','off');return;
    }
    if(cmd==='palette'){ui.selected=null;refresh();$('aside').scrollTop=0;return}
    if(cmd==='send'&&p)return change(()=>{p.target=key;if(key==='wheels'&&p.release==='assist')p.release='full';else if(key===p.release)p.release='assist'});
    if(cmd==='fire'&&p)return change(()=>{p.release=key});
    if(cmd==='transfer') {
      const other=1-p.iy,next={...p,iy:other};
      if(canPlacePart(ui.build.parts,next,p.id,ui.build.externals).ok)ui.level=other;
      return place(next);
    }
    if(cmd==='rotate') {
      if(!p){ui.rot=1-ui.rot;inspect();return}
      return place({...p,rot:1-p.rot,cutX:p.cutZ,cutZ:p.cutX,biasX:p.biasZ,biasZ:-(p.biasX||0)});
    }
    if(cmd==='delete')return change(()=>{ui.build.parts=ui.build.parts.filter(a=>a.id!==p.id);ui.selected=null});
    if(cmd==='zero')return change(()=>{for(const i of ui.targets)ui.build.undercarriage.wheels[i]=blank().undercarriage.wheels[i]});
    if(cmd==='lube')return change(()=>ui.build.undercarriage.lube=key);
    if(cmd==='mount'&&ui.tab==='roller') {
      if(ext)return change(()=>ui.build.externals=ui.build.externals.filter(e=>e!==ext));
      const next=makeExt(ui.mount);
      return putExt(next);
    }
    if(cmd==='mirror')return putExt({...ext,mountId:mounts[ui.mount].mirror});
    if(cmd==='mat')return change(()=>ext.material=key);
    if(cmd==='rules'){change(()=>ui.build.rulesMode=key);$('details').open=true;return}
    if(cmd==='reset'||cmd==='import') {
      ui.start=ui.kind=ui.rewire=null;
      const next=cmd==='reset'?blank():decodeBlueprint($('textarea').value);
      if(!next||next.externals.some(e=>!canMountExternal(next,e).ok||!fields[e.type]?.every(([key,,min,max])=>
        (e[key]===undefined&&['height','tip','station'].includes(key))||
        (Number.isFinite(e[key])&&e[key]>=min&&e[key]<=max))))return toast('蓝图无效或部件冲突');
      change(()=>{ui.build=clone(next);ui.selected=null;ui.actionEdit=null});
    }
    if(cmd==='export') {
      const area=$('textarea');area.value=encodeBlueprint(ui.build);area.select();
      navigator.clipboard?.writeText(area.value).then(()=>toast('蓝图已复制')).catch(()=>toast('请复制选中的代码'));
    }
    if(cmd==='run'||cmd==='full')run(cmd==='full');
  }
  function edit(key,value) {
    if(ui.readOnly)return;
    if(ui.tab==='roller') {
      const check=canMountExternal(ui.build,{...activeExt(),[key]:value});
      if(!check.ok){toast(check.reason);return false}
    }
    if(!gesture){remember();gesture=true}
    if(ui.tab==='make'){
      const p=current(ui);
      if(key.startsWith('act_'))p.action[key.slice(4)]=value;
      else if(key==='standoff')setHeight(p,value);
      else if(p.roller&&key==='length'){
        const height=Math.hypot(p.dx,p.dy,p.dz);
        const next=clamp(height+(value-p.length)*.5*Math.hypot(p.n[0],p.n[2]),0,.75);
        p.width=p.length=value;
        setHeight(p,next);
        const slider=$('[data-key=standoff]');
        if(slider){
          slider.value=next;
          slider.parentNode.querySelector('b').textContent=fmt(next,'mm');
        }
      }
      else p[key]=value;
    }
    else if(ui.tab==='wheel'){
      if(key==='polish')ui.build.undercarriage.polish=value;
      else for(const i of ui.targets)ui.build.undercarriage.wheels[i][key]=value;
    }else if(ui.tab==='roller')activeExt()[key]=value;
    else activePart()[key]=value;
    refresh(false);dynamic();return true;
  }
  function input(el,value) {
    if(!edit(el.dataset.key,value))return inspect();
    el.value=value;
    el.parentNode.querySelector('b').textContent=fmt(value*Number(el.dataset.dim||1),el.dataset.dim?'mm':el.dataset.unit);
  }
  root.addEventListener('input',e=>{
    const el=e.target;
    if(el.matches('.wb-lift input')){
      if(!ui.scrubbing&&['top','bottom'].includes(viewer.view)){viewer.resetView('orbit');viewBar()}
      ui.scrubbing=true;viewer.scrub(+el.value/100);return;
    }
    if(el.id==='sheet-color'&&!ui.readOnly)return mutate(()=>current(ui).color=el.value);
    if(el.dataset.key)input(el,+el.value);
  });
  root.addEventListener('change',e=>{
    gesture=false;
    const el=e.target;
    if(el.matches('.wb-lift input')){
      ui.scrubbing=false;ui.partial=+el.value/100;
      ui.shell=ui.partial?'lift':'on';refresh();return;
    }
    if(el.dataset.act&&!ui.readOnly)return choose(el.dataset.act,el.value);
    if(el.dataset.key?.startsWith('act_')){inspect();viewer.demo(current(ui).id);return}
    if(el.id==='sheet-list'&&el.value){selectSheet(el.value);refresh();return}
    if(el===slots)setSlot(Number(el.value));
    if(el.hasAttribute('data-preset')&&el.value)change(()=>{ui.build=clone(WORKBENCH_PRESETS[el.value]);ui.selected=null});
  });
  let hovering=null;
  function candidate(key,value){
    const p=current(ui);
    const a={...p.action,[key]:value};
    if(key==='trigger')a.source=value==='follow'?ui.build.sheets.find(t=>canFollow(ui.build.sheets,p.id,t.id))?.id:'';
    return a.trigger==='follow'&&!canFollow(ui.build.sheets,p.id,a.source)?null:a;
  }
  function choose(key,value){
    const p=current(ui),a=candidate(key,value);
    if(!a){stopHover();return toast('先给另一块板添加独立动作')}
    hovering=null;
    change(()=>p.action=a);
    if(key!=='edge')viewer.simulate(p.id,key==='motion'?null:a.trigger,ui.mirrorSide);
  }
  function stopHover(){
    if(!hovering)return;
    hovering=null;
    if(opened)viewer.refresh(ui,phys);
  }
  function audition(el){
    if(!el||el===hovering||ui.readOnly||drag)return;
    const key=el.dataset.choice;
    if(key==='edge')return;
    const p=current(ui);
    if(!p)return;
    const preset=el.dataset.do?.split(':')[1];
    const a=preset?action(preset,presetFor(preset)):candidate(key,el.dataset.value);
    if(preset==='follow')a.source=ui.build.sheets.find(t=>canFollow(ui.build.sheets,p.id,t.id))?.id;
    // An unassigned follower can still demonstrate the motion without
    // persisting a broken source reference.
    const trial=a||{...p.action,trigger:'follow',source:''};
    hovering=el;
    const build={...ui.build,sheets:ui.build.sheets.map(t=>t===p?{...t,action:trial}:t)};
    viewer.refresh({...ui,build},computeBuildPhysics(build,fit));
    viewer.simulate(p.id,key==='motion'?null:trial.trigger,ui.mirrorSide);
  }
  const previewOption='[data-choice],[data-do^="actPick:"]';
  panel.addEventListener('pointerover',e=>{if(e.pointerType!=='touch')audition(e.target.closest(previewOption))});
  panel.addEventListener('pointerout',e=>{
    if(hovering&&hovering.contains(e.target)&&!hovering.contains(e.relatedTarget))stopHover();
  });
  panel.addEventListener('focusin',e=>{if(e.target.matches(':focus-visible'))audition(e.target.closest(previewOption))});
  panel.addEventListener('focusout',stopHover);
  root.addEventListener('click',e=>{
    const choice=e.target.closest('[data-choice]');
    if(choice&&!ui.readOnly)return choose(choice.dataset.choice,choice.dataset.value);
    const btn=e.target.closest('[data-do]');
    if(btn)perform(btn.dataset.do);
  });
  root.addEventListener('pointerdown',e=>{
    gesture=false;
    if(drag||ui.tab==='cut')return;
    if(ui.tab==='make'&&!ui.readOnly){
      const svg=e.target.closest('#sheet-drawing');
      const stockButton=e.target.closest('[data-do^="fabMat:"]');
      if(svg&&current(ui)?.locked)return;
      if(svg){
        const vertex=e.target.closest('[data-vertex]'),edge=e.target.closest('[data-edge]');
        const pivot=!!e.target.closest('[data-pivot]');
        if(!vertex&&!edge&&!pivot)return;
        if(edge){
          const p=current(ui),i=+edge.dataset.edge,next=addVertex(p,i);
          if(!next)return toast(p.points.length>=MAX_POINTS?'最多 '+MAX_POINTS+' 个点':'这条边太短了');
          ui.vertex=i+1;mutate(()=>p.points=next);
        }else ui.vertex=pivot?null:+vertex.dataset.vertex;
        drawing(ui,root);
        drag={svg,pivot,id:e.pointerId,x:e.clientX,y:e.clientY};
        root.setPointerCapture(e.pointerId);e.preventDefault();return;
      }
      if(stockButton&&ui.placing){
        drag={stock:stockButton.dataset.do.split(':')[1],id:e.pointerId,x:e.clientX,y:e.clientY};
        root.setPointerCapture(e.pointerId);e.preventDefault();return;
      }
    }
    if(!stage.contains(e.target)||e.target.closest('.wb-views,.wb-lift,#wb-snap'))return;
    const pin=e.target.closest('[data-pin]')?.dataset.pin;
    viewer.render(ui,phys);
    const hit=(ui.tab==='make'&&ui.placing)?viewer.aligned(e,ui):
      ui.tab==='make'?viewer.surface(e):viewer.pick(e,ui.level);
    drag={id:e.pointerId,pin,hit,x:e.clientX,y:e.clientY,px:e.clientX,py:e.clientY};
    if(!pin&&!ui.readOnly&&(ui.tab==='home'||ui.tab==='make'&&!ui.placing&&!hit?.sheet))drag.link=viewer.jointAt(e);
    if(ui.tab==='make'&&!ui.readOnly){
      if(ui.actionEdit==='edit'&&(pin?.startsWith('joint-')||hit?.sheet===ui.sheetId)){
        drag.handle=viewer.grab(hit,pin);
        if(drag.handle){
          drag.last=drag.handle.start;drag.time=performance.now();drag.link=null;
        }
      }else if(pin?.startsWith('scale-')){
        drag.dimension=pin.slice(6);drag.start=current(ui)[drag.dimension];drag.axis=ui.axes[drag.dimension];
      }else if(!drag.link&&hit?.sheet&&!ui.placing){
        const p=ui.build.sheets.find(s=>s.id===hit.sheet);
        drag.locked=p.locked;
        if(!drag.locked){
          drag.movePiece=p;
          drag.offset=viewer.dragOffset(e,p,hit.mirror);
        }
        if(p!==current(ui)||!!hit.mirror!==ui.mirrorSide)focusBoard(hit);
      }
    }
    if(ui.tab==='home'&&!drag.link&&hit.body&&hit.wheel<0&&!pin&&viewer.view==='orbit')
      drag.bodyStart=viewer.height;
    if(pin==='cut'&&activePart()){
      const p=activePart(),[sx,,sz]=cutDimensions(p),box=partToLocalBox(p);
      drag.cut={sx,sz,xPerPx:2*hit.pixel*sx/(fit.x*box.wx),zPerPx:2*hit.pixel*sz/(fit.z*box.wz)};
    }
    if(pin?.startsWith('angle')) {
      drag.idx=Number(pin.slice(-1));
      drag.key=viewer.view==='top'?'toeDeg':'camberDeg';
      drag.start=ui.build.undercarriage.wheels[drag.idx][drag.key];
    }
    root.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  root.addEventListener('pointermove',e=>{
    if(!drag&&opened&&ui.tab==='make'&&ui.placing&&!ui.readOnly&&e.target.closest('#wb-stage')&&!e.target.closest('.wb-views,#wb-snap')){
      previewSheet(viewer.aligned(e,ui));return;
    }
    if(!drag||drag.id!==e.pointerId)return;
    const d=drag,dx=e.clientX-d.x,dy=e.clientY-d.y;
    if(!d.moved&&Math.hypot(dx,dy)<(e.pointerType==='touch'?7:4))return;
    if(!d.moved&&d.bodyStart!=null&&Math.abs(dy)>Math.abs(dx))d.lifting=true;
    d.moved=true;
    if(d.locked)return;
    if(d.handle){
      const now=performance.now(),value=d.handle.start+dx*d.handle.x+dy*d.handle.y;
      d.rate=(value-d.last)*1000/Math.max(10,now-d.time);d.time=now;d.last=value;
      const motor=d.handle.motor;
      if(motor&&ui.actionEdit==='edit'){
        const limit=d.handle.slide?1.2:150*Math.PI/180;
        d.value=clamp(value,-limit,limit);
        const el=$('[data-key=act_'+(d.handle.slide?'travel':'angle')+']');
        el.value=Math.abs(d.value)*(d.handle.slide?1:180/Math.PI);
        el.parentNode.querySelector('b').textContent=fmt(+el.value,el.dataset.unit);
      }
      viewer.pull(d.value??value);return;
    }
    if(d.stock){
      const r=stage.getBoundingClientRect();
      const over= document.elementFromPoint(e.clientX,e.clientY)?.closest('#wb-stage');
      d.target=over&&r.width?viewer.aligned(e,ui):null;
      previewSheet(d.target);return;
    }
    if(d.svg){
      const p=current(ui),pts=p.points.slice(),point=drawingPoint(d.svg,e,p,ui.snap,d.pivot?null:ui.vertex);
      if(d.pivot)return mutate(()=>p.pivot=onSheet(pts,point));
      pts[ui.vertex]=point;
      if(validOutline(pts))mutate(()=>{p.points=pts;p.pivot=onSheet(pts,p.pivot)});
      return;
    }
    if(d.dimension){
      const el=$('[data-key="'+d.dimension+'"]');
      input(el,+clamp(d.start+dx*d.axis[0]+dy*d.axis[1],+el.min,+el.max).toFixed(3));return;
    }
    if(d.movePiece){
      const hit=viewer.aligned(e,ui,d.movePiece.id,d.offset);
      if(hit){
        if(d.hit.mirror&&!hit.sheet){hit.at[2]*=-1;hit.n[2]*=-1}
        if(hit.at.every((x,i)=>Math.abs(x-d.movePiece.at[i])<1e-7))return;
        mutate(()=>reseat(d.movePiece,hit));
      }
      return;
    }
    if(d.cut&&!ui.readOnly){
      const {sx,sz,xPerPx,zPerPx}=d.cut;
      input($('[data-key=cutX]'),+clamp(sx+dx*xPerPx,.15,1).toFixed(2));
      input($('[data-key=cutZ]'),+clamp(sz+dy*zPerPx,.15,1).toFixed(2));
    }else if(d.lifting){
      ui.scrubbing=true;
      viewer.scrub(clamp(d.bodyStart-dy/Math.min(205,stage.clientHeight*.32),0,1));
    } else if(d.key&&!ui.readOnly) {
      const el=$('[data-key="'+d.key+'"]');
      const sign=(d.idx%2?1:-1)*(viewer.view==='rear'?1:-1);
      const v=d.start+sign*(d.key==='toeDeg'?dy*.045:dx*.105);
      input(el,+clamp(v,+el.min,+el.max).toFixed(1));
    } else if(ui.tab==='mass'&&d.hit.id&&ui.shell!=='on'&&!ui.readOnly) {
      const hit=viewer.pick(e,ui.level),p=ui.build.parts.find(a=>a.id===d.hit.id);
      if(!p)return;
      d.startPart??={...p};
      const next={...p,ix:d.startPart.ix+hit.ix-d.hit.ix,iz:d.startPart.iz+hit.iz-d.hit.iz};
      if(canPlacePart(ui.build.parts,next,p.id,ui.build.externals).ok) {
        if(!gesture){remember();gesture=true}
        Object.assign(p,next);ui.selected=p.id;refresh(false);
      }
    } else if(!d.pin) {
      viewer.orbit(e.clientX-d.px,e.clientY-d.py);viewBar();
    }
    d.px=e.clientX;d.py=e.clientY;
  });
  root.addEventListener('pointercancel',()=>{
    if(drag?.handle){viewer.release();if(ui.actionEdit)refresh()}
    if(ui.scrubbing){ui.scrubbing=false;refresh()}
    viewer.clearSnap();viewer.hover(null);
    drag=null;gesture=false;
  });
  root.addEventListener('pointerup',e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const {value,pin,moved,hit,lifting,stock:mat,target,svg,movePiece,handle,link,time,rate}=drag;
    viewer.clearSnap();
    drag=null;gesture=false;
    if(handle?.motor&&ui.actionEdit==='edit'){
      viewer.release();
      const p=current(ui),a=p.action;
      if(moved&&Math.abs(value)>.01)change(()=>{
        if(handle.slide)a.travel=clamp(Math.round(Math.abs(value)*200)/200,.03,1.2);
        else a.angle=clamp(Math.round(Math.abs(value)*180/Math.PI),5,150);
        a.reverse=(value<0)!==['retract','buffer'].includes(a.motion);
      });
      viewer.demo(p.id);return;
    }
    if(!moved&&link){
      viewer.hover(null);viewer.release();focusLink(link);return;
    }
    if(ui.tab==='make'){
      viewer.hover(null);
      if(ui.readOnly||svg||pin)return;
      if(mat)return moved?install(target,mat):fabrication('fabMat',mat);
      if(movePiece)return inspect();
      if(!moved&&ui.placing)return install(hit);
      return;
    }
    if(lifting){
      ui.scrubbing=false;ui.partial=null;
      ui.shell=viewer.height>.5?'lift':'on';refresh();return;
    }
    if(pin==='cut')return;
    if(moved){if(ui.tab==='mass')inspect();return}
    if(ui.tab==='home'){
      const picked=viewer.surface(e);
      if(!pin&&picked?.sheet)return focusBoard(picked);
      if(pin==='shell')return perform('shell');
      if(pin==='mass')return tab('mass');
      if(pin==='wheel'||hit.wheel>=0){
        ui.targets=hit.wheel>=0?[hit.wheel]:[0,1];return tab('wheel');
      }
      if(hit.body)return perform('shell');
      if(ui.shell!=='on'&&hit.ix>=0&&hit.ix<9&&hit.iz>=0&&hit.iz<5)return tab('mass');
      return;
    }
    if(pin?.startsWith('wheel'))return axle(pin.slice(-1));
    if(ui.tab==='roller'&&pin?.startsWith('roller_'))return selectMount(pin);
    if(ui.tab==='wheel'&&hit.wheel>=0)return axle(hit.wheel);
    if(ui.tab!=='mass'||ui.readOnly||ui.shell==='on')return;
    if(hit.id){ui.selected=hit.id;ui.material=activePart().type;refresh();return}
    const p={id:nextPartId(),type:ui.material,ix:hit.ix,iy:ui.level,iz:hit.iz,rot:ui.rot};
    const [dx,,dz]=getPartSpan(p.type,p.rot);
    if(p.ix===8&&dx>1)p.ix--;
    if(p.iz===4&&dz>1)p.iz--;
    place(p);
  });
  stage.addEventListener('pointerleave',()=>{viewer.clearSnap();viewer.hover(null)});
  stage.addEventListener('wheel',e=>{e.preventDefault();if(ui.tab==='cut'){if(cutDrag||shape)return}viewer.zoom(Math.exp(-e.deltaY*.001))},{passive:false});
  window.addEventListener('keydown',e=>{
    if(!opened)return;
    if(ui.tab==='make'&&!drag&&e.key.startsWith('Arrow')&&!e.target.closest('input,textarea,select')){
      e.preventDefault();return nudge(e.key.slice(5).toLowerCase());
    }
    if(e.key==='Delete'&&!ui.readOnly&&!drag&&!e.repeat&&!e.target.closest('input,textarea,select')){
      if(ui.tab==='make'&&!ui.placing&&current(ui))perform(ui.actionEdit==='edit'?'actRemove':'fabDelete');
      return;
    }
    if(e.key==='Escape'&&ui.actionEdit)return actionCommand('actBack');
    if(e.key==='Escape')ui.tab==='home'?close(false):tab('home');
    if((e.ctrlKey||e.metaKey)&&e.key==='z'&&e.target.tagName!=='TEXTAREA'){
      e.preventDefault();perform(e.shiftKey?'redo':'undo');
    }
  });
  async function run(full) {
    const token=revision,result=$('#wb-result');
    const live=()=>opened&&token===revision&&result.isConnected;
    const buttons=panel.querySelectorAll('[data-do=run],[data-do=full]');
    buttons.forEach(b=>b.disabled=true);
    result.textContent='正在试跑…';
    try {
      const {trial}=await import('./benchTrial.js?v=262');
      const times=[];
      for(const build of [state().before,ui.build]) {
        if(!live())return;
        times.push(await trial(getTrack(ui.slot),cars[ui.slot],getModel(ui.slot),configs[ui.slot],build,live,full,
          pct=>result.textContent=(times.length?'当前草稿':'进车间时')+' · '+pct+'%'));
      }
      if(!live())return;
      const [a,b]=times;
      const display=t=>t?t.toFixed(3)+' s':'未通过';
      result.innerHTML=row('进车间时',display(a))+row('当前草稿',display(b))+
        (a&&b?row('时间差',(b>a?'+':'')+(b-a).toFixed(3)+' s'):'');
    } catch(err){console.error(err);result.textContent='试跑中断，请检查赛道或重新试跑'}
    finally{if(live())buttons.forEach(b=>b.disabled=false)}
  }
  function open(slot,{onlySlot,readOnly}) {
    opened=true;ui.initial=slot;ui.readOnly=readOnly;drafts.clear();
    slots.replaceChildren(...cars.map((c,i)=>new Option(c.name,String(i))));
    slots.disabled=onlySlot!=null;
    $('[data-do=apply]').hidden=readOnly;
    $('[data-do=cancel]').textContent=readOnly?'返回':'取消';
    root.hidden=false;document.body.classList.add('workbench-open');
    setSlot(slot);$('aside').scrollTop=0;
  }
  function close(apply) {
    let changed=false;
    if(apply&&!ui.readOnly) {
      for(const [idx,s] of drafts) {
        const p=computeBuildPhysics(s.build);
        if(s.build.rulesMode==='regulation'&&!p.regulationPass) {
          setSlot(idx);toast('超重 '+p.overweightGrams.toFixed(1)+' g，减轻配重或选择自由改装');return;
        }
      }
      for(const [idx,s] of drafts) {
        if(JSON.stringify(s.build)===JSON.stringify(s.before))continue;
        configs[idx].workbenchBuild=clone(s.build);changed=true;
      }
    }
    resetStroke();hovering=null;opened=false;revision++;gesture=false;drag=null;
    viewer.close();root.hidden=true;$('output').hidden=true;document.body.classList.remove('workbench-open');
    onApplyAndClose(apply?ui.slot:ui.initial,changed);
  }
  return {isOpen:()=>opened,open,close,renderFrame(){viewer.render(ui,phys);return false}};
}
