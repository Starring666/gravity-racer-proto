import {surfaceGraph,assembleCuts} from './surfaceCuts.js?v=265';
import {fillTray} from './shellTray.js?v=265';
import {prepareShell,splitShell,disposeCutGeometry} from './shellCut.js?v=265';
import {previewScene} from './actionPreview.js?v=244';
import {footprint,snapFeatures} from './alignment.js?v=244';
import {framesFor,endpoint,location,sheetKey} from './jointData.js?v=244';
import {onSheet,drawing} from './sheetTools.js?v=244';
import {mechanism} from './mechanism.js?v=244';
import {roller,resolveSheet,newSheet,MAX_POINTS} from './sheetData.js?v=244';
import {sheetMesh} from './sheetMesh.js?v=244';
import {makeStudio,motion} from './benchStudio.js?v=243';
import * as THREE from 'three';
import RAPIER from 'rapier3d';
import {buildRapierCar} from './car.js?v=265';
import {buildExternalPartMesh} from './workbenchExternalsMesh.js?v=265';
import {BAY_GRID as G, WORKBENCH_PARTS as stock, EXTERNAL_HARDPOINTS as mounts} from './workbenchData.js?v=265';

const V=THREE.Vector3, identity=new THREE.Quaternion();
const origin={pos:new V(),T:new V(1,0,0),R:new V(0,0,1),U:new V(0,1,0)};
const views={orbit:[.68,.31],top:[0,Math.PI/2],front:[Math.PI/2,.015],rear:[-Math.PI/2,.015],side:[0,.04],bottom:[0,-Math.PI/2]};
function discard(group,keep) {
  const assets=new Set();
  group.traverse(n=>{
    if(n.geometry) assets.add(n.geometry);
    if(n.material&&n.material!==keep) assets.add(n.material);
  });
  group.clear();
  assets.forEach(a=>a.dispose());
}

export function benchView({renderer,stage,requestFrame,getScene}) {
  const scene=new THREE.Scene(), cam=new THREE.OrthographicCamera(-1,1,1,-1,.01,70);
  scene.background=null;
  scene.add(new THREE.HemisphereLight(0xffffff,0xaab3be,1.48));
  for(const [x,y,z,p] of [[5,7,3,2.75],[-4,6,-5,3.5],[-3,2,5,1.1]]) {
    const l=new THREE.DirectionalLight(0xffffff,p);
    l.position.set(x,y,z); scene.add(l);
  }
  const {plate,guides,shafts}=makeStudio(scene);
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d'),g=ctx.createRadialGradient(64,64,0,64,64,64);
  g.addColorStop(0,'#06080aff');g.addColorStop(.56,'#020409bd');g.addColorStop(1,'#17233000');
  ctx.fillStyle=g;ctx.fillRect(0,0,128,128);
  const shadow=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({
    map:new THREE.CanvasTexture(canvas),transparent:true,depthWrite:false}));
  shadow.rotation.x=-Math.PI/2;shadow.position.y=.008;
  const tray=new THREE.Group(),extras=new THREE.Group();
  scene.add(shadow,tray,extras);
  let car,world,shellY,fit,bounds,basePositions,home,view='orbit',dirty=true,safeW,safeH,desired,placed,drop;
  const ray=new THREE.Raycaster();
  const panels=new THREE.Group();
  let installed=null,arrival=null;
  let cutShell=null,cutPreview=null,cutKey='';
  const cutControls=stage.querySelector('.wb-cut');
  let graph=null,graphKey='',sketch=null,sketchHasSplit=false,flashTime=0;
  const skinFill=new THREE.MeshBasicMaterial({color:0xffd86b,transparent:true,opacity:.30,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4,side:THREE.DoubleSide});
  const idleRemoveFill=new THREE.MeshBasicMaterial({color:0xf08558,transparent:true,opacity:.20,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3,side:THREE.DoubleSide});
  const idleReleaseFill=new THREE.MeshBasicMaterial({color:0x4dd4e6,transparent:true,opacity:.20,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3,side:THREE.DoubleSide});
  const sharedCutMats=new Set([skinFill,idleRemoveFill,idleReleaseFill]);
  function eraseSketch(){
    if(!sketch)return;
    sketch.removeFromParent();
    sketch.traverse(o=>{
      o.geometry?.dispose();
      if(o.material&&o.userData.ownedMat&&!sharedCutMats.has(o.material))o.material.dispose();
    });
    sketch=null;
    if(sketchHasSplit&&cutShell&&!cutPreview)cutShell.meshes.forEach(m=>m.visible=true);
    sketchHasSplit=false;
  }
  function clearCut(){
    if(cutPreview)disposeCutGeometry(cutPreview.keep,...cutPreview.items.map(i=>i.piece));
    if(cutShell)for(const mesh of cutShell.meshes)mesh.visible=!sketchHasSplit;
    cutPreview=null;cutKey='';
  }
  const wire=new THREE.BufferGeometry();
  const corners=new THREE.BufferAttribute(new Float32Array(MAX_POINTS*3),3);
  wire.setAttribute('position',corners);
  const outline=new THREE.LineLoop(wire,new THREE.LineBasicMaterial({color:0xffbd74,transparent:true,opacity:.94,depthTest:false}));
  outline.frustumCulled=false;outline.renderOrder=9;outline.visible=false;scene.add(outline);
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const preview=new THREE.Mesh(new THREE.RingGeometry(.032,.043,24),
    new THREE.MeshBasicMaterial({color:0xffac58,depthTest:false,transparent:true,side:THREE.DoubleSide}));
  preview.renderOrder=9;outline.visible=preview.visible=false;scene.add(preview);
  const pins=stage.querySelector('#wb-pins');
  const redraw=()=>{dirty=true;requestFrame()};
  const tween=motion(redraw),pose=tween.pose;
  const slider=stage.querySelector('.wb-lift input');
  const aside=stage.parentNode.querySelector('aside');
  let rig=null,awake=0,tick=0,quiet=0,held=false,pointer=null,handleRig=null;
  let fx=null;
  function clearEffects(){
    fx?.dispose();fx=null;
  }
  function clearRig(){
    clearEffects();
    rig?.dispose();rig=null;awake=0;held=false;pointer=null;
  }
  function wake(){
    awake=performance.now()+5000;tick=performance.now();quiet=0;redraw();
  }
  function resetRig(){
    clearEffects();
    rig?.reset();awake=0;held=false;redraw();
  }
  function advance(){
    if(!rig||!awake)return;
    const now=performance.now();
    let moving=false;
    // Fixed substeps keep stiff springs stable even on slower screens.
    const dt=1/120;
    tick=Math.max(tick,now-80);
    while(now-tick>=1000*dt){
      moving=rig.step(dt)||moving;
      tick+=1000*dt;
    }
    rig.draw();
    quiet=moving?0:quiet+1;
    if(quiet>12||now>awake)awake=0;
    else redraw();
  }
  const resize=new ResizeObserver(redraw);
  const local=(x,y,z)=>new V(x*fit.x,shellY+y,z*fit.z);
  function open(meta,model,cfg) {
    if(!home) {
      const el=renderer.domElement;
      home=el.parentNode;
      stage.prepend(el);
      resize.observe(stage);
      world=new RAPIER.World({x:0,y:0,z:0});
    }
    eraseSketch();graph=null;graphKey='';clearCut();cutShell=null;
    clearRig();panels.removeFromParent();discard(panels,car?.paintMat);
    installed=null;arrival=null;outline.visible=preview.visible=false;
    car?.dispose();
    scene.environment=getScene().environment;
    car=buildRapierCar({...cfg,workbenchBuild:null},origin,scene,world,RAPIER,null,
      {...meta,carIdx:meta.idx,facetCar:model,windTunnel:true});
    fit=car.bayFit;
    car.contactShadowMesh.visible=false;
    shellY=car.rootGroup.position.y;
    basePositions=car.wheelMeshes.map((mesh,i)=>{
      const p=mesh.position.clone();
      p.y=car.wheelSize(i,cfg.wheel).radius;
      return p;
    });
    // Align the body to the same suspension datum as the rolling car.
    const delta=basePositions[0].y-car.wheelMeshes[0].position.y;
    shellY+=delta;
    car.rootGroup.position.y=shellY;
    bounds=new THREE.Box3();
    car.rootGroup.updateMatrixWorld(true);
    car.rootGroup.traverseVisible(n=>{
      if(n.isMesh) {
        if(!n.geometry.boundingBox)n.geometry.computeBoundingBox();
        bounds.union(n.geometry.boundingBox.clone().applyMatrix4(n.matrixWorld));
      }
    });
    shadow.scale.set(car.halfL*2.96,car.halfW*3.1,1);
    plate.scale.x=plate.scale.z=Math.max(2.2,Math.hypot(car.halfL,car.halfW)*1.23);
    car.rootGroup.add(panels);
    view='orbit';placed=null;drop=null;desired=null;
    tween.to({yaw:.48,pitch:.39,lift:0,spread:0,zoom:.86,drawer:0,door:0},0);
    resetView('orbit');
    return fit;
  }
  function resetView(name) {
    view=name;
    const [yaw,pitch]=views[name];
    tween.to({yaw,pitch,zoom:1},name.startsWith('cut')?0:540);
  }
  function buildTray(ui,phys) {
    discard(tray);
    fillTray(tray,ui,phys,fit,basePositions,shellY);
  }
  function refresh(ui,phys) {
    clearRig();const bindings=[];
    const shell=ui.shell;
    const lift=ui.partial??{on:0,lift:1,off:2}[shell];
    const goal={lift,spread:lift<=1&&car.detachable?lift:0,drawer:['home','cut'].includes(ui.tab)?0:1,door:0,inspect:ui.tab==='make'&&ui.actionEdit?1:0};
    if(!desired||Object.keys(goal).some(k=>goal[k]!==desired[k])){
      tween.to(goal,desired&&desired.lift!==lift?lift===2||desired.lift===2?920:740:480);
      desired=goal;
    }
    const ids=new Set(ui.build.parts.map(p=>p.id));
    if(placed&&ui.selected&&ids.has(ui.selected)&&!placed.has(ui.selected)&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
      drop={id:ui.selected,time:performance.now()};
    placed=ids;
    if(lift>0||pose.lift>0||ui.tab!=='make'||ui.build.shellCut)buildTray(ui,phys);
    car.wheelMeshes.forEach((m,i)=>{
      const c=phys.wheelCraft[i];
      m.position.copy(basePositions[i]);
      m.position.y=m.position.y*c.diameterScale+c.liftUnits;
      car.fitWheel(i,c,identity);
    });
    outline.visible=preview.visible=false;
    discard(extras);
    const next=new Set();
    for(const part of phys.resolvedExternals) {
      if(part.type==='sheet'){
        const key=part.sheet.id+':'+part.mirror;
        next.add(key);
        const selected=ui.tab==='make'&&part.sheet.id===ui.sheetId&&!ui.placing;
        let node=panels.children.find(n=>n.name===key);
        const outline=selected?true:ui.tab==='make'?'reference':false;
        const stamp=JSON.stringify(part.sheet)+outline;
        if(node?.userData.stamp===stamp){bindings.push({part,mesh:node});continue}
        const oldMesh=node?.children[0];
        if(node){panels.remove(node);discard(node,car.paintMat)}
        node=sheetMesh(part,car.paintMat,outline);
        node.name=key;node.userData.stamp=stamp;
        panels.add(node);bindings.push({part,mesh:node});
        if(oldMesh&&ui.fold===part.sheet.id&&!reduce.matches){
          const mesh=node.children[0];
          const pivot=new V(-part.sheet.length*part.sheet.pivot[0],-part.sheet.width*part.sheet.pivot[1],0);
          const start=oldMesh.position.clone().sub(pivot.clone().applyQuaternion(oldMesh.quaternion));
          const end=mesh.position.clone().sub(pivot.clone().applyQuaternion(mesh.quaternion));
          node.userData.fold={from:oldMesh.quaternion.clone(),to:mesh.quaternion.clone(),pivot,start,end};
          node.userData.arrival=performance.now();arrival=true;
        }else if(installed&&!installed.has(key)&&!reduce.matches&&!part.sheet.action){
          node.userData.arrival=performance.now();
          node.userData.normal=new V(...part.sheet.n);
          if(part.mirror)node.userData.normal.z*=-1;
          arrival=true;
        }
        continue;
      }
      const obj=buildExternalPartMesh(part,{fit,previewOpen:true,showSpringHousing:shell!=='on'});
      obj.userData.openAngle=obj.userData.paddlePivot?.rotation.y;obj.position.y+=shellY;extras.add(obj);
    }
    for(const old of [...panels.children])if(!next.has(old.name)){
      panels.remove(old);discard(old,car.paintMat);
    }
    ui.fold=null;installed=next;
    if(ui.build.links?.length||ui.build.sheets?.some(p=>p.action||p.mount)){
      rig=mechanism(ui.build,bindings,car.rootGroup);
    }
    redraw();
  }
  const project=v=>{
    const point=v.clone().project(cam);
    return [(1+point.x)*stage.clientWidth/2,(1-point.y)*stage.clientHeight/2];
  };
  function orientEditor(ui,phys){
    if(ui.tab!=='make'||ui.placing)return;
    const p=phys.resolvedExternals.find(t=>t.sheet?.id===ui.sheetId&&t.mirror===!!ui.mirrorSide);
    if(!p)return;
    const projectDir=a=>{
      const dir=new V(...a).applyQuaternion(cam.quaternion.clone().invert());
      return [dir.x,-dir.y];
    };
    const flip=a=>[a[0],a[1],p.mirror?-a[2]:a[2]];
    const [a,b]=projectDir(flip(p.u)),[c,d]=projectDir(flip(p.v));
    const det=a*d-b*c,sign=Math.sign(det)||-1;
    // Unfold the shorter projected axis to keep edge-on sheets editable.
    const l=Math.hypot(a,b),m=Math.hypot(c,d);
    const axes=l>=m?[a/l,b/l,-sign*b/l,sign*a/l]:[sign*d/m,-sign*c/m,c/m,d/m];
    const [fx,fy]=projectDir([1,0,0]);
    const front=Math.hypot(fx,fy)<.1?(cam.position.x>0?'车头朝向你':'车尾朝向你'):
      '车头 <span style="transform:rotate('+Math.atan2(fy,fx)+'rad)">→</span>';
    const stamp=[p.sheet.id,p.mirror,front,...axes].join();
    if(ui.orientation?.stamp!==stamp){
      ui.orientation={axes,front,stamp};
      drawing(ui,stage.parentNode);
    }
  }
  function markers(ui,phys) {
    let html='',lines='';
    function pin(pt,text,key,active,css='') {
      const [x,y]=pt;
      html+='<button class="wb-pin '+css+(active?' active':'')+'" data-pin="'+key+'" style="left:'+x+'px;top:'+y+'px">'+text+'</button>';
    }
    function line(a,b,color='#ff932e') {
      lines+='<line x1="'+a[0]+'" y1="'+a[1]+'" x2="'+b[0]+'" y2="'+b[1]+'" stroke="'+color+'" stroke-width="2"/>';
    }
    const tuning=ui.tab==='make'&&ui.actionEdit==='edit'&&!ui.placing;
    if(tuning){
      const screen=v=>project(v.clone().add(car.rootGroup.position));
      if(rig){
        // Keep pointer targets stable through the whole gesture.
        if(handleRig!==rig){
          pins.replaceChildren();handleRig=rig;
          if(tuning)pins.innerHTML='<svg aria-hidden="true"></svg>';
          for(const node of rig.nodes.values()){
            if(tuning&&node.part.sheet.id!==ui.sheetId)continue;
            if(!node.path.length||node.joint?.conf.kind==='fixed')continue;
            const button=document.createElement('button');
            button.className='wb-pin active joint-handle';
            button.dataset.pin='joint-'+node.key;
            button.setAttribute('aria-label',node.joint.slide?'拨动滑块':'拨动转轴');
            button.innerHTML='<span>'+(node.joint.slide?'↔':'↻')+'</span><em></em>';
            node.button=button;pins.append(button);
          }
        }
        for(const node of rig.nodes.values()){
          const btn=node.button;
          if(!btn)continue;
          const j=node.joint;
          if(tuning&&j.motor){
            const path=[],extent=held?j.q:j.motor.extent;
            for(let k=0;k<=16;k++){
              const q=extent*k/16,at=node.center.clone().applyQuaternion(j.parent.rot).add(j.parent.pos);
              if(j.slide)at.addScaledVector(j.axis,q);
              else at.sub(j.pivot).applyAxisAngle(j.axis,q).add(j.pivot);
              path.push(screen(at));
            }
            const [x,y]=path.at(-1);
            lines+='<polyline points="'+path.join(' ')+'" fill="none" stroke="#9affed" stroke-width="2" stroke-dasharray="4 4"/>'+
              '<circle cx="'+x+'" cy="'+y+'" r="4" fill="#132120" stroke="#9affed" stroke-width="2"/>';
          }
          const point=node.center.clone().applyQuaternion(node.rot).add(node.pos);
          const [x,y]=screen(point);
          btn.hidden=x<10||x>safeW-10||y<34||y>safeH-60;
          btn.style.left=x+'px';btn.style.top=y+'px';
          if(j.slide){
            const [a,b]=screen(point.add(j.axis));
            const angle=Math.hypot(a-x,b-y)<12?Math.PI/2:Math.atan2(b-y,a-x);
            btn.firstChild.style.transform='rotate('+angle+'rad)';
          }
          const label=btn.lastChild;
          label.hidden=!held;
          if(held)label.textContent=j.slide?(j.q*22.1).toFixed(1)+' mm':Math.round(j.q*180/Math.PI)+'°';
        }
        if(tuning)pins.firstChild.innerHTML=lines;
        return;
      }
    }
    handleRig=null;
    if(ui.tab==='make'&&!ui.placing){
      const part=phys.resolvedExternals.find(p=>p.sheet?.id===ui.sheetId&&p.mirror===!!ui.mirrorSide);
      if(part){
        const p=part.sheet,[x,y]=p.points[0];
        const v=new V(...part.anchor).addScaledVector(new V(...part.u),x*p.length)
          .addScaledVector(new V(...part.v),y*p.width).addScaledVector(new V(...part.n),p.thick);
        if(part.mirror)v.z*=-1;
        const [a,b]=project(v.add(car.rootGroup.position));
        lines+='<circle cx="'+a+'" cy="'+b+'" r="5.5" stroke="#103837" fill="#6affe9" stroke-width="2"/>';
      }
    }
    if(ui.tab==='make'&&!ui.placing&&!ui.readOnly&&!ui.build.sheets.find(s=>s.id===ui.sheetId)?.locked){
      const part=phys.resolvedExternals.find(p=>p.sheet?.id===ui.sheetId&&p.mirror===!!ui.mirrorSide);
      ui.axes={};
      if(part){
        const p=part.sheet;
        const center=new V(...part.anchor).addScaledVector(new V(...part.n),p.thick);
        if(part.mirror)center.z*=-1;
        center.y+=car.rootGroup.position.y;
        const c=project(center);
        for(const [key,axis,label] of p.roller?[['length',part.u,'径']]:[['length',part.u,'长'],['width',part.v,'宽']]){
          const direction=new V(...axis);if(part.mirror)direction.z*=-1;
          const a=project(center.clone().add(direction));
          const dx=a[0]-c[0],dy=a[1]-c[1],len=Math.hypot(dx,dy);
          if(len<20)continue;
          const end=[c[0]+dx*p[key]/2,c[1]+dy*p[key]/2];
          const pt=[end[0]+dx/len*23,end[1]+dy/len*23];
          if(pt[0]<18||pt[0]>safeW-18||pt[1]<50||pt[1]>safeH-77)continue;
          ui.axes[key]=[2*dx/(len*len),2*dy/(len*len)];
          line(c,pt,'#ffc488ae');pin(pt,label,'scale-'+key,true,'grip');
        }
      }
    }
    if(ui.tab==='home' && view==='orbit') {
      const split=ui.shell!=='on';
      const a=project(local(0,split?.08:.35,0));
      const b=project(car.wheelMeshes[1].position);
      const label=(p,x,y,key,text)=>{
        const pt=[THREE.MathUtils.clamp(x,52,safeW-52),THREE.MathUtils.clamp(y,70,safeH-90)];
        line(p,pt,'#f2dcc27a');
        lines+='<circle cx="'+p[0]+'" cy="'+p[1]+'" r="4" stroke="#fff" fill="#ff922c"/>';
        pin(pt,text,key,false);
      };
      label(a,a[0]-safeW*.29,a[1]-(split?45:safeH*.245),split?'mass':'shell',split?'底盘配重':'拆开车壳');
      label(b,b[0]+safeW*.24,b[1]+18,'wheel','轮轴调校');
    }
    if(ui.tab==='wheel' && car.detachable) {
      car.wheelMeshes.forEach((w,i)=>{
        if((view==='front'&&i>1)||(view==='rear'&&i<2)||(view==='side'&&i%2===0))return;
        const side=i%2?1:-1;
        const active=ui.targets.includes(i);
        const center=project(w.position);
        const grip=view==='front'||view==='rear'||view==='top';
        if(grip && active && (view!=='top'||i<2)) {
          const axis=view==='top'?new V(1,0,0):new V(0,1,0);
          const extent=view==='top'?.48:.45;
          const tip=project(axis.applyQuaternion(w.quaternion).multiplyScalar(extent).add(w.position));
          line(center,tip);
          pin(tip,view==='top'?'↕':'↔','angle'+i,true,'grip');
        }
        const end=project(w.position.clone().add(new V(0,0,side*.46)));
        const dx=end[0]-center[0],dy=end[1]-center[1],dist=Math.max(.1,Math.hypot(dx,dy));
        const gap=THREE.MathUtils.clamp(stage.clientWidth*.096,48,102);
        const pt=view==='side'?[center[0],center[1]-gap]:
          [center[0]+dx/dist*gap,center[1]+dy/dist*gap];
        if(view==='orbit') {
          pt[1]=center[1]+side*gap*1.2;
          pt[0]=center[0]+(i<2?1:-1)*gap*.58;
        }
        pt[0]=THREE.MathUtils.clamp(pt[0],26,safeW-26);
        pt[1]=THREE.MathUtils.clamp(pt[1],48,safeH-90);
        line(center,pt,active?'#ff932e':'#919ca6');
        pin(pt,['左前','右前','左后','右后'][i],'wheel'+i,active);
      });
    }
    if(ui.tab==='mass' && ui.shell!=='on') {
      if(view==='top') {
        const selected=phys.resolvedParts.find(p=>p.id===ui.selected);
        if(selected&&selected.type!=='damper'&&!stock[selected.type].device&&!ui.readOnly){
          const edge=project(new V(selected.x+selected.wx/2,shellY+selected.y,selected.z+selected.wz/2));
          const grip=[edge[0]+13,edge[1]+13];
          line(edge,grip,'#ffae58');
          pin(grip,'⤡','cut',true,'grip');
        }
        const nose=project(local(1.41,.1,0));
        lines+='<text x="'+nose[0]+'" y="'+nose[1]+'" text-anchor="middle" fill="#e7e7e7" font-size="12">车头 ›</text>';
      }
      const p=project(new V(phys.com.x,shellY+.32,phys.com.z));
      lines+='<circle cx="'+p[0]+'" cy="'+p[1]+'" r="8" stroke="white" fill="#ff932e" stroke-width="2"/>';
    }
    if(ui.tab==='roller') {
      for(const [id,hp] of Object.entries(mounts)) {
        if(!id.startsWith('roller_'))continue;
        if(!id.startsWith("under") && view==="bottom")continue;
        const pt=project(local(...hp.pos));
        pt[0]=THREE.MathUtils.clamp(pt[0],45,safeW-45);
        const placed=ui.build.externals.some(e=>e.mountId===id);
        if(view==='top')pt[1]+=Math.sign(hp.pos[2])*(placed?53:25);
        pt[1]=THREE.MathUtils.clamp(pt[1],54,safeH-86);
        pin(pt,(placed?'✓ ':'＋')+ui.names[id],id,ui.mount===id);
      }
    }
    pins.innerHTML='<svg>'+lines+'</svg>'+html;
  }
  function render(ui,phys) {
    // A probe may finish loading or be recreated while the workshop is open.
    const environment=getScene().environment;
    if(scene.environment!==environment){scene.environment=environment;dirty=true}
    if(!dirty || !car)return;
    dirty=false;
    const w=stage.clientWidth,h=stage.clientHeight;
    if(!w||!h)return;
    const size=renderer.getSize(new THREE.Vector2());
    if(size.x!==w||size.y!==h)renderer.setSize(w,h,false);
    const moving=tween.sample();
    advance();
    const {yaw,pitch,lift,zoom,drawer,spread,door}=pose;
    const portrait=matchMedia('(max-width:720px) and (orientation:portrait)').matches;
    safeW=w-(portrait?0:aside.offsetWidth*drawer);
    safeH=h-(portrait?aside.offsetHeight*drawer:0);
    stage.style.setProperty('--right',(w-safeW)+'px');
    stage.style.setProperty('--bottom',(h-safeH)+'px');
    const up=Math.min(1,lift),away=Math.max(0,lift-1);
    if(!ui.scrubbing)slider.value=up*100;
    const travel=Math.max(.87,bounds.max.y+.24);
    const rise=travel*up;
    const tall=(bounds.max.y+rise)*(1-away)+.56*away;
    tray.visible=lift>.015;
    plate.visible=shadow.visible=pitch>=0;
    shadow.material.opacity=1-.36*up;
    guides.visible=lift>.09&&lift<1.15;
    shafts.visible=spread>.01;
    car.wheelMeshes.forEach((m,i)=>{
      const dir=i%2?1:-1,p=basePositions[i],distance=.22*spread;
      m.position.z=p.z+dir*distance;
      const shaft=shafts.children[i];
      shaft.position.set(p.x,m.position.y,p.z+dir*distance/2);
      shaft.scale.y=distance+.03;
      const guide=guides.children[i];
      guide.position.copy(local(Math.sign(p.x)*.65,.035,dir*.58));
      guide.scale.y=rise;
    });
    for(const obj of extras.children){
      const d=obj.userData;
      if(d.paddlePivot)d.paddlePivot.rotation.y=d.side*.05+(d.openAngle-d.side*.05)*door;
    }
    if(drop){
      const t=Math.min(1,(performance.now()-drop.time)/330);
      tray.children.forEach(m=>{
        if(m.userData.part!==drop.id)return;
        m.userData.baseY??=m.position.y;
        m.position.y=m.userData.baseY+.34*(1-t)**3;
      });
      if(t===1)drop=null;else redraw();
    }
    const depth=2*(Math.abs(Math.sin(yaw))*(car.halfW+spread*.22)+Math.abs(Math.cos(yaw))*car.halfL);
    const along=2*(Math.abs(Math.cos(yaw))*(car.halfW+spread*.22)+Math.abs(Math.sin(yaw))*car.halfL);
    const scaledH=Math.abs(Math.cos(pitch))*tall+Math.abs(Math.sin(pitch))*along;
    const pixel=Math.max((depth+.75)/safeW,(scaledH+.42)/Math.max(80,safeH-(safeH>440?164:112)))*(1+.92*pose.inspect)/zoom;
    cam.left=-pixel*w/2;cam.right=-cam.left;cam.top=pixel*h/2;cam.bottom=-cam.top;
    cam.left+=(w-safeW)*pixel/2;cam.right+=(w-safeW)*pixel/2;
    cam.top-=((h-safeH)/2+12)*pixel;cam.bottom-=((h-safeH)/2+12)*pixel;
    if(ui.tab==='cut'){
      const offset=Math.min(45,h*.055)*pixel;
      cam.top-=offset;cam.bottom-=offset;
    }
    const target=new V(0,tall*.48,0);
    cam.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(12).add(target);
    cam.up.set(0,Math.cos(pitch),-Math.sin(pitch)*Math.cos(yaw));
    if(Math.abs(pitch)<1.56)cam.up.set(0,1,0);
    cam.lookAt(target);cam.updateProjectionMatrix();cam.updateMatrixWorld();
    car.rootGroup.visible=lift<2;
    car.rootGroup.position.set(0,shellY+rise,0);
    if(away)car.rootGroup.position.addScaledVector(new V(0,1,0).applyQuaternion(cam.quaternion),away*(safeH*pixel+3));
    if(arrival){
      arrival=false;
      for(const obj of panels.children){
        const data=obj.userData;
        if(data.arrival==null)continue;
        const t=Math.min(1,(performance.now()-data.arrival)/420);
        if(data.fold){
          const {from,to,pivot,start,end}=data.fold,mesh=obj.children[0];
          const k=t*t*t*(10+t*(-15+6*t));
          mesh.quaternion.slerpQuaternions(from,to,k);
          mesh.position.copy(pivot).applyQuaternion(mesh.quaternion).add(start.clone().lerp(end,k));
        }else obj.position.copy(data.normal).multiplyScalar(.32*(1-t)**3);
        if(t===1)delete data.arrival;
        else {arrival=true;redraw()}
      }
    }
    if(fx){
      if(fx.update(project,safeW,safeH))redraw();
      else if(!reduce.matches)clearEffects();
    }
    drawCut(ui);
    const clear=renderer.getClearColor(new THREE.Color()),alpha=renderer.getClearAlpha();
    renderer.setClearColor(0x15181d,0);
    renderer.render(scene,cam);
    renderer.setClearColor(clear,alpha);
    orientEditor(ui,phys);
    pins.hidden=moving||ui.scrubbing||arrival;
    if(!pins.hidden && ui.tab!=='cut')markers(ui,phys);
    if(ui.tab==='cut')pins.replaceChildren();
  }
  function drawCut(ui){
    const editing=ui.tab==='cut';
    cutControls.hidden=!editing;
    if(!editing)eraseSketch();
    const plans=ui.build.shellCuts||[],legacy=ui.build.shellCut;
    if(!editing&&!plans.length&&!legacy){if(cutPreview)clearCut();return}
    cutShell??=car.prepareCut();if(!cutShell)return;
    if(editing&&sketch){
      const k=Math.max(0,1-(performance.now()-flashTime)/440);
      const pulse=k*k;
      skinFill.opacity=.26+.54*pulse;
      skinFill.color.setRGB(1,.84+.16*pulse,.42+.58*pulse);
      if(k>.005&&!reduce.matches)redraw();
    }
    const stamp=JSON.stringify([editing,legacy,plans]);
    if(stamp!==cutKey){
      clearCut();cutKey=stamp;
      if((editing&&legacy)||(!editing&&(legacy||plans.length))){
        cutPreview=assembleCuts(cutShell,legacy,editing?[]:plans);
        if(cutPreview){
          cutShell.meshes.forEach(m=>m.visible=false);
          car.rootGroup.add(cutPreview.keep);
          for(const item of cutPreview.items){car.rootGroup.add(item.piece);item.piece.visible=item.plan.mode!=='remove'}
        }
      }
    }
    if(editing&&sketchHasSplit){
      cutShell.meshes.forEach(m=>m.visible=false);
      if(cutPreview?.keep)cutPreview.keep.visible=false;
    }
    if(cutPreview||sketchHasSplit)tray.visible=true;
  }
  function topology(legacy){
    cutShell??=car.prepareCut();if(!cutShell)return null;
    const k=JSON.stringify(legacy||null);
    if(!graph||graphKey!==k){
      const first=legacy&&splitShell(cutShell,legacy);
      graph=surfaceGraph(first?prepareShell(first.keep,[]):cutShell);
      if(first)disposeCutGeometry(first.keep,first.piece);
      graphKey=k;
    }
    return graph;
  }
  function pixel(p){return project(car.rootGroup.localToWorld(new V(...p)))}
  // Render bold, crisp 3D tubular cut lines with inverted-hull dark outline (never WebGL's 1px hairline!)
  function addTubeLines(parent,segsByEdge,color,radius=.017,order=5,withOutline=true){
    const sides=8, aV=new V(), bV=new V(), dir=new V(), side1=new V(), side2=new V(), ref=new V(), nV=new V();
    function buildPass(r,lift,col,ord,faceSide){
      const positions=[], indices=[];
      let vOff=0;
      for(const segs of segsByEdge||[])for(const s of segs){
        nV.fromArray(s.normal||[0,1,0]).normalize();
        aV.fromArray(s.a).addScaledVector(nV,lift);
        bV.fromArray(s.b).addScaledVector(nV,lift);
        dir.subVectors(bV,aV);
        if(dir.lengthSq()<1e-8)continue;
        dir.normalize();
        aV.addScaledVector(dir,-r*.45);
        bV.addScaledVector(dir,r*.45);
        ref.set(Math.abs(dir.y)<.9?0:1,Math.abs(dir.y)<.9?1:0,0);
        side1.crossVectors(dir,ref).normalize();
        side2.crossVectors(dir,side1).normalize();
        for(let i=0;i<sides;i++){
          const ang=i*Math.PI*2/sides, ca=Math.cos(ang)*r, sa=Math.sin(ang)*r;
          const ox=side1.x*ca+side2.x*sa, oy=side1.y*ca+side2.y*sa, oz=side1.z*ca+side2.z*sa;
          positions.push(aV.x+ox,aV.y+oy,aV.z+oz, bV.x+ox,bV.y+oy,bV.z+oz);
        }
        for(let i=0;i<sides;i++){
          const j=(i+1)%sides;
          const a0=vOff+i*2, a1=vOff+i*2+1, b0=vOff+j*2, b1=vOff+j*2+1;
          indices.push(a0,b0,a1, b0,b1,a1);
        }
        vOff+=sides*2;
      }
      if(!positions.length)return;
      const geo=new THREE.BufferGeometry();
      geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
      geo.setIndex(indices);
      const mat=new THREE.MeshBasicMaterial({color:col,side:faceSide});
      const mesh=new THREE.Mesh(geo,mat);
      mesh.userData.ownedMat=true;
      mesh.renderOrder=ord;
      parent.add(mesh);
    }
    if(withOutline)buildPass(radius*1.46,.012,0x0b0f17,order-1,THREE.BackSide);
    buildPass(radius,.012,color,order,THREE.FrontSide);
  }
  function displaySketch(graph,parts,selected,flash,opts={}){
    eraseSketch();sketch=new THREE.Group();car.rootGroup.add(sketch);
    const {activeVertex=-1,hoverEdge=null,previewSegs=null,previewNode=null,keptTris=null}=opts;
    const hasCompleted=parts.some(p=>p.done&&p.tris?.length);
    sketchHasSplit=!!(hasCompleted&&keptTris?.length);
    if(cutShell)cutShell.meshes.forEach(m=>m.visible=!sketchHasSplit&&!cutPreview);
    if(cutPreview?.keep)cutPreview.keep.visible=!sketchHasSplit;

    // 1) When cuts exist, render the REAL sliced car shell (exposing chassis inside!)
    //    plus each detached cut piece slightly popped outward so cutting is unmistakable!
    if(sketchHasSplit){
      const keptMesh=graph.meshTris(keptTris);
      sketch.add(keptMesh);
      tray.visible=true;
    }

    parts.forEach((part,index)=>{
      const active=index===selected;
      if(part.done&&part.tris?.length){
        const pieceGroup=new THREE.Group();
        const realPiece=graph.meshTris(part.tris);
        realPiece.traverse(o=>{if(o.isMesh)o.userData.cutPiece=index});
        pieceGroup.add(realPiece);
        const overlay=graph.meshTris(part.tris);
        const fill=active?skinFill:(part.mode==='release'?idleReleaseFill:idleRemoveFill);
        overlay.traverse(o=>{if(o.isMesh){o.material=fill;o.renderOrder=active?3:2;o.userData.cutPiece=index}});
        pieceGroup.add(overlay);
        // Visually separate the cut piece outward so you immediately see it cut off the shell!
        const pop=part.mode==='remove'?.13:.055;
        if(part.direction){
          pieceGroup.position.copy(part.direction).multiplyScalar(pop);
          pieceGroup.position.y+=part.mode==='remove'?.035:.015;
        }
        sketch.add(pieceGroup);
      }
      const baseColor=active?0xffe066:(part.mode==='release'?0x48e5f5:0xff8654);
      const segs=part.segsByEdge||graph.smoothPaths(part.paths);
      addTubeLines(sketch,segs,baseColor,active?.0175:.012,active?6:4,true);
      if(active&&hoverEdge!=null&&segs?.[hoverEdge]){
        addTubeLines(sketch,[segs[hoverEdge]],0xffffff,.024,7,true);
      }
      if(active)for(const [i,id] of part.ids.entries()){
        const isSel=i===activeVertex, isStart=i===0;
        const r=isSel?.052:isStart?.048:.041;
        const col=isSel?0xffffff:isStart?0xff842b:0xfff4d6;
        const dot=new THREE.Mesh(new THREE.SphereGeometry(r,14,10),new THREE.MeshBasicMaterial({color:col}));
        dot.userData.ownedMat=true;
        const n=graph.nodeNormals[id]||[0,1,0];
        dot.position.set(graph.nodes[id][0]+n[0]*.012,graph.nodes[id][1]+n[1]*.012,graph.nodes[id][2]+n[2]*.012);
        dot.renderOrder=8;
        sketch.add(dot);
      }
    });
    if(previewSegs?.length)addTubeLines(sketch,[previewSegs],0x38f6ff,.0145,7,true);
    if(previewNode!=null){
      const dot=new THREE.Mesh(new THREE.SphereGeometry(.038,12,8),new THREE.MeshBasicMaterial({color:0x38f6ff}));
      dot.userData.ownedMat=true;
      const n=graph.nodeNormals[previewNode]||[0,1,0];
      dot.position.set(graph.nodes[previewNode][0]+n[0]*.012,graph.nodes[previewNode][1]+n[1]*.012,graph.nodes[previewNode][2]+n[2]*.012);
      dot.renderOrder=8;
      sketch.add(dot);
    }
    if(flash&&!reduce.matches)flashTime=performance.now();
    redraw();
  }
  function shellPoint(e){
    if(!cutShell)return null;
    cast(e);
    // Always raycast original shell geometry for rock-solid surface coordinates even while popped preview is shown!
    const targets=cutPreview?.keep&&!sketchHasSplit?[cutPreview.keep]:cutShell.meshes;
    const hit=ray.intersectObjects(targets,targets!==cutShell.meshes)[0];
    return hit?car.rootGroup.worldToLocal(hit.point.clone()):null;
  }
  function cutPieceAt(e){
    if(!sketch)return -1;
    cast(e);
    const hits=ray.intersectObject(sketch,true);
    for(const h of hits)if(typeof h.object.userData.cutPiece==='number')return h.object.userData.cutPiece;
    return -1;
  }
  function cast(e,offset){
    const r=stage.getBoundingClientRect();
    ray.setFromCamera({x:(e.clientX-r.left-(offset?.[0]||0))*2/r.width-1,y:1-(e.clientY-r.top-(offset?.[1]||0))*2/r.height},cam);
  }
  function surface(e,ignore=null,offset=null){
    cast(e,offset);
    if(!car.rootGroup.visible)return null;
    const h=ray.intersectObject(car.rootGroup,true).find(h=>{
      if(!h.face||!h.object.isMesh||h.object.userData.hardware||ignore&&h.object.userData.sheet===ignore)return false;
      for(let m=h.object;m;m=m.parent)if(!m.visible)return false;
      return true;
    });
    if(!h)return null;
    const normal=h.face.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(h.object.matrixWorld));
    if(normal.dot(ray.ray.direction)>0)normal.negate();
    const at=car.rootGroup.worldToLocal(h.point.clone()).toArray();
    if(at.some(x=>Math.abs(x)>5))return null;
    return {at,n:normal.toArray(),sheet:h.object.userData.sheet,mirror:h.object.userData.mirror};
  }
  const guidesSvg=stage.querySelector('#wb-align');
  let latched=new Map();
  function clearSnap(){
    latched.clear();
    if(guidesSvg.childElementCount)guidesSvg.replaceChildren();
  }
  // Reproject after snapping, so a new facet supplies the mounting normal.
  function probeShell(at,free,normal,distance){
    const dir=new V();dir.setComponent(free,Math.sign(normal[free]));
    const origin=new V(...at).add(car.rootGroup.position).addScaledVector(dir,distance);
    const probe=new THREE.Raycaster(origin,dir.clone().negate(),0,2*distance);
    const h=probe.intersectObject(car.rootGroup,true).find(h=>{
      if(!h.face||h.object.userData.sheet||h.object.userData.hardware)return false;
      for(let o=h.object;o;o=o.parent)if(!o.visible)return false;
      return true;
    });
    if(!h)return null;
    at[free]=h.point.getComponent(free)-car.rootGroup.position.getComponent(free);
    const n=h.face.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(h.object.matrixWorld));
    if(n.dot(dir)<0)n.negate();
    if(at[2]===0)n.z=0;
    if(n.lengthSq()<.001)return null;
    return {at,n:n.normalize().toArray()};
  }
  function centerSheet(p){
    const free=Math.abs(p.n[0])>Math.abs(p.n[1])?0:1;
    return probeShell([p.at[0],p.at[1],0],free,p.n,1.2);
  }
  function nudge(p,key,mirror){
    const [x,y]={left:[-1,0],right:[1,0],up:[0,1],down:[0,-1]}[key];
    const v=new V(x,y,0).applyQuaternion(cam.quaternion);
    if(mirror)v.z*=-1;
    const normal=new V(...p.n);
    v.addScaledVector(normal,-v.dot(normal));
    if(v.length()<.15)return null;
    const at=new V(...p.at).add(v.setLength(.25/22.1)).toArray();
    if(p.mount)return {sheet:p.mount.id,n:p.n,at};
    const n=p.n.map(Math.abs);
    return probeShell(at,n.indexOf(Math.max(...n)),p.n,.08);
  }
  function dragOffset(e,p,mirror){
    const at=new V(...p.at);
    if(mirror)at.z*=-1;
    const [x,y]=project(at.add(car.rootGroup.position)),r=stage.getBoundingClientRect();
    return [e.clientX-r.left-x,e.clientY-r.top-y];
  }
  function aligned(e,ui,ignore,offset){
    const hit=surface(e,ignore,offset);
    if(!hit||!ui.snap||e.altKey){clearSnap();return hit}
    const pixel=(cam.right-cam.left)/stage.clientWidth;
    const next=new Map(),lines=[];
    const key=hit.sheet?sheetKey(hit.sheet,hit.mirror):'body';
    let text='',source=null;
    const frames=framesFor(ui.build.sheets);
    const anchors=ui.build.links.flatMap(l=>[l.a,l.b])
      .filter(t=>!ignore||!t.key.startsWith(ignore+':')).map(t=>location(t,frames));
    if(hit.sheet){
      const f=frames.get(key),end=endpoint(hit,frames);
      const p=ui.build.sheets.find(s=>s.id===hit.sheet);
      const refs=p.points.flatMap((a,i)=>{
        const b=p.points[(i+1)%p.points.length];
        return [a,[(a[0]+b[0])/2,(a[1]+b[1])/2]];
      });
      // Project the opposite connection into this sheet's own coordinates.
      // Keep the depth of the clicked face, including on tilted plates.
      let pair=null,best=Math.min(.12,16*pixel);
      for(const a of anchors){
        if(a[2]*hit.at[2]>=0)continue;
        const at=[a[0],a[1],-a[2]];
        const dist=Math.hypot(...at.map((x,i)=>x-hit.at[i]));
        if(dist>=best)continue;
        const point=endpoint({...hit,at},frames).point;
        if(onSheet(p.points,point).some((v,i)=>Math.abs(v-point[i])>.00001))continue;
        pair=point;source=a;best=dist;
      }
      for(const i of [0,1]){
        if(pair){
          end.point[i]=pair[i];next.set(key+i,pair[i]);
          lines.push({axis:new V(...f.axes[1-i])});continue;
        }
        const options=[0,p.pivot[i],...refs.map(r=>r[i])];
        const chosen=options.map(v=>({v,d:Math.abs(v-end.point[i])*f.scale[i]}))
          .filter(t=>t.d<Math.min(.08,pixel*(latched.get(key+i)===t.v?13:8)))
          .sort((a,b)=>a.d-b.d)[0];
        if(!chosen)continue;
        const candidate=end.point.slice(0,2);candidate[i]=chosen.v;
        const clipped=onSheet(p.points,candidate);
        if(Math.hypot(...clipped.map((v,k)=>v-candidate[k]))>.00001)continue;
        end.point[i]=chosen.v;next.set(key+i,chosen.v);
        lines.push({axis:new V(...f.axes[1-i])});
      }
      if(lines.length){
        hit.at=location(end,frames);
        text=pair?'镜像对齐':end.point[0]===0&&end.point[1]===0?'板件中心':lines.length===2?'边角对齐':'板件对齐';
      }
    }else{
      const normal=hit.n.map(Math.abs);
      const free=normal.indexOf(Math.max(...normal));
      const at=hit.at.slice();
      const boards=[];
      for(const p of ui.build.sheets){
        if(p.id===ignore)continue;
        boards.push(footprint(p));if(p.mirror)boards.push(footprint(p,true));
      }
      const raw=ui.rolling?roller('',hit):ui.copy||ui.build.sheets.find(p=>p.id===ignore)||newSheet('',ui.sheetMat,ui.form,hit);
      const blank=ui.tab==='make'?footprint({...raw,at,n:hit.n,dx:0,dy:0,dz:0}):null;
      const span=[[-car.halfL,car.halfL],[bounds.min.y-shellY,bounds.max.y-shellY],[-car.halfW,car.halfW]];
      const choices=snapFeatures({at,free,pixel,held:latched,span,axles:basePositions.map(p=>p.toArray()),boards,blank,anchors});
      for(const [i,c] of choices){
        at[i]=c.value;next.set(key+i,c.value);
        const axis=new V();axis.setComponent(3-i-free,1);
        lines.push({axis,i,value:c.guide});source??=c.source;
      }
      if(next.size){
        const adjusted=probeShell(at,free,hit.n,.22);
        if(!adjusted){clearSnap();return hit}
        Object.assign(hit,adjusted);
        text=[...new Set([...choices.values()].map(c=>c.label))].join(' · ');
        if(at[0]===0&&at[2]===0)text='整车中心';
      }
    }
    if(!lines.length){clearSnap();return hit}
    const center=new V(...hit.at).add(car.rootGroup.position);
    const [x,y]=project(center);
    const changed=latched.size!==next.size||[...next].some(([k,v])=>latched.get(k)!==v);
    latched=next;
    guidesSvg.innerHTML=lines.map(({axis,i,value})=>{
      const ref=center.clone();
      if(i!=null)ref.setComponent(i,value+car.rootGroup.position.getComponent(i));
      const [a,b]=project(ref.clone().addScaledVector(axis,-2.2));
      const [c,d]=project(ref.clone().addScaledVector(axis,2.2));
      return '<line x1="'+a+'" y1="'+b+'" x2="'+c+'" y2="'+d+'"/>';
    }).join('')+'<circle cx="'+x+'" cy="'+y+'" r="6"/><text x="'+x+'" y="'+(y-22)+'">'+text+'</text>';
    if(source){
      const [u,v]=project(new V(...source).add(car.rootGroup.position));
      guidesSvg.innerHTML+='<line x1="'+u+'" y1="'+v+'" x2="'+x+'" y2="'+y+'"/><circle cx="'+u+'" cy="'+v+'" r="4"/>';
    }
    if(changed&&!reduce.matches)guidesSvg.querySelector('circle').animate([{r:'15px',opacity:.2},{r:'6px',opacity:1}],{duration:160});
    return hit;
  }
  function jointAt(e,exact=false){
    if(!rig||!car.rootGroup.visible)return;
    const r=stage.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
    const screen=v=>project(v.clone().add(car.rootGroup.position));
    cast(e);
    const first=ray.intersectObject(car.rootGroup,true).find(h=>{
      if(!h.face||!h.object.isMesh)return false;
      for(let m=h.object;m;m=m.parent)if(!m.visible)return false;
      return true;
    });
    if(first?.object.userData.link)return first.object.userData.link;
    if(exact)return;
    const depth=p=>p.clone().add(car.rootGroup.position).sub(ray.ray.origin).dot(ray.ray.direction);
    let best=e.pointerType==='touch'?15:7,id;
    function segment(l,u,v){
      const [a,b]=screen(u),[c,d]=screen(v);
      const t=THREE.MathUtils.clamp(((x-a)*(c-a)+(y-b)*(d-b))/Math.max(.01,(c-a)**2+(d-b)**2),0,1);
      const dist=Math.hypot(a+t*(c-a)-x,b+t*(d-b)-y);
      if(first&&depth(u.clone().lerp(v,t))>first.distance+.045)return;
      if(dist<best){best=dist;id=l.conf.id}
    }
    for(const l of rig.links){
      if(l.conf.seat)continue;
      segment(l,l.conf.kind==='slide'?l.pivot:l.A,l.B);
      if(!l.axis)continue;
      const extent=l.slide?l.max:.095;
      segment(l,l.pivot.clone().addScaledVector(l.axis,extent),l.pivot.clone().addScaledVector(l.axis,-extent));
    }
    return id;
  }
  function hover(hit,blank){
    if(!hit&&!preview.visible)return;
    preview.visible=!!hit;
    outline.visible=!!(hit&&blank);
    if(outline.visible){
      const [dx,dy,dz]=hit.n.map(t=>blank.roller?t*.16:0);
      const {anchor,u,v,n}=resolveSheet({...blank,at:hit.at,n:hit.n,dx,dy,dz});
      blank.points.forEach(([x,y],i)=>{
        const pos=new V(...anchor).addScaledVector(new V(...u),blank.length*x)
          .addScaledVector(new V(...v),blank.width*y).addScaledVector(new V(...n),blank.thick);
        corners.setXYZ(i,pos.x,pos.y,pos.z);
      });
      corners.needsUpdate=true;
      wire.setDrawRange(0,blank.points.length);
      outline.position.copy(car.rootGroup.position);
    }
    if(hit){
      preview.position.fromArray(hit.at).add(car.rootGroup.position);
      preview.quaternion.setFromUnitVectors(new V(0,0,1),new V(...hit.n));
    }
    redraw();
  }
  function pick(e,level) {
    cast(e);
    const hit=ray.intersectObjects(tray.children,false).find(h=>h.object.userData.part);
    const point=ray.ray.intersectPlane(new THREE.Plane(new V(0,1,0),-(shellY+level*G.cellY+.02)),new V());
    const wheel=ray.intersectObjects(car.wheelMeshes,true)[0]?.object;
    return {pixel:(cam.right-cam.left)/stage.clientWidth,body:car.rootGroup.visible&&ray.intersectObject(car.rootGroup,true).length>0,id:hit?.object.userData.part,wheel:car.wheelMeshes.findIndex(w=>w===wheel||w.getObjectById(wheel?.id)),
      ix:point?Math.round((point.x/fit.x-G.originX)/G.cellX):-1,
      iz:point?Math.round((point.z/fit.z-G.originZ)/G.cellZ):-1};
  }
  function doorSite(){
    car.rootGroup.updateMatrixWorld(true);
    for(const height of [.42,.33,.52,.25]){
      const y=bounds.min.y+(bounds.max.y-bounds.min.y)*height-shellY;
      const site=probeShell([0,y,car.halfW],2,[0,0,1],car.halfW);
      if(site?.at[2]>car.halfW*.58)return {at:site.at,n:[0,0,1]};
    }
    return null;
  }
  function simulate(id,trigger,mirror){
    resetRig();
    if(!trigger)return demo(id);
    const m=rig?.actuators.find(t=>t.id===id&&t.mirror===!!mirror)||rig?.actuators.find(t=>t.id===id);
    if(!m)return;
    const target=m.j.child.center.clone().add(car.rootGroup.position);
    const side=target.z<0?-1:1;
    const source=m.source?.j.child.center.clone().add(car.rootGroup.position);
    fx=previewScene(scene,stage,car,panels,trigger,side,target,()=>demo(id),reduce.matches,source,cam);
    redraw();
  }
  function demo(id,isolated=true){
    if(!rig?.demo(id,isolated))return;
    if(reduce.matches){
      for(const m of rig.actuators)if(m.elapsed>=0)m.j.q=m.extent;
      rig.receive(rig.snapshot());rig.draw();redraw();
    }else wake();
  }
  function roof(){
    const probe=new THREE.Raycaster(new V(0,6,0),new V(0,-1,0));
    const h=probe.intersectObject(car.rootGroup,true).find(h=>{
      if(h.object.userData.sheet||h.object.userData.hardware||!h.face)return false;
      for(let m=h.object;m;m=m.parent)if(!m.visible)return false;
      return true;
    });
    return [0,(h?.point.y??bounds.max.y)-shellY,0];
  }
  function trace(e){
    const r=stage.getBoundingClientRect();
    pointer=[e.clientX-r.left,e.clientY-r.top];redraw();
  }
  function grab(hit,pin){
    if(!rig)return;
    const key=pin?.startsWith('joint-')?pin.slice(6):hit?.sheet?sheetKey(hit.sheet,hit.mirror):null;
    const node=rig.nodes.get(key);
    if(!node)return;
    const point=pin?node.center.clone().applyQuaternion(node.rot).add(node.pos):new V(...hit.at);
    const g=rig.grab(key,point);
    if(!g)return;
    point.add(car.rootGroup.position);
    const a=project(point),b=project(point.clone().add(g.axis));
    const x=b[0]-a[0],y=b[1]-a[1],length=Math.hypot(x,y);
    held=true;
    const factor=1/Math.max(length,g.slide?75:45);
    return {...g,motor:node.joint?.motor,x:length<12?0:x/length*factor,y:length<12?-factor:y/length*factor};
  }
  function pull(value){
    if(!held)return;
    rig.pull(value);wake();
  }
  function release(rate=0){
    if(!held)return;
    rig.release(rate);held=false;wake();
  }
  function close() {
    eraseSketch();graph=null;graphKey='';clearCut();cutShell=null;
    clearRig();panels.removeFromParent();discard(panels,car.paintMat);outline.visible=preview.visible=false;
    resize.disconnect();car.dispose();car=null;world.free();world=null;
    discard(tray);discard(extras);pins.replaceChildren();
    home.appendChild(renderer.domElement);
    renderer.setSize(home.clientWidth,home.clientHeight,false);
    home=null;
  }
  return {open,close,render,redraw,topology,pixel,displaySketch,eraseSketch,shellPoint,cutPieceAt,doorSite,demo,simulate,refresh,pick,surface,nudge,dragOffset,aligned,centerSheet,clearSnap,jointAt,hover,resetView,grab,pull,release,trace,roof,resetRig,get view(){return view},get detachable(){return car.detachable},
    get height(){return Math.min(1,pose.lift)},
    scrub(t){
      desired=null;
      tween.set('lift',t);tween.set('spread',car.detachable?t:0);
    },
    orbit(dx,dy){
      view='custom';tween.set('yaw',pose.yaw+dx*.009);
      tween.set('pitch',THREE.MathUtils.clamp(pose.pitch+dy*.009,-1.52,1.52));
    },
    zoom(f){tween.set('zoom',THREE.MathUtils.clamp(pose.zoom*f,.55,2.8))}};
}
