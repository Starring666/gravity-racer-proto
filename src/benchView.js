import {makeStudio,motion} from './benchStudio.js?v=213';
import * as THREE from 'three';
import RAPIER from 'rapier3d';
import {buildRapierCar} from './car.js?v=212';
import {buildExternalPartMesh} from './workbenchExternalsMesh.js?v=212';
import {BAY_GRID as G, WORKBENCH_PARTS as stock, EXTERNAL_HARDPOINTS as mounts,
  cellToLocalCenter, isBayCellValid, getReservedBayCellsFromExternals, cellKey} from './workbenchData.js?v=212';

const V=THREE.Vector3, identity=new THREE.Quaternion();
const origin={pos:new V(),T:new V(1,0,0),R:new V(0,0,1),U:new V(0,1,0)};
const views={orbit:[.68,.31],top:[0,Math.PI/2],front:[Math.PI/2,.015],rear:[-Math.PI/2,.015],side:[0,.04],bottom:[0,-Math.PI/2]};
function discard(group) {
  const assets=new Set();
  group.traverse(n=>{
    if(n.geometry) assets.add(n.geometry);
    if(n.material) assets.add(n.material);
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
  const pins=stage.querySelector('#wb-pins');
  const redraw=()=>{dirty=true;requestFrame()};
  const tween=motion(redraw),pose=tween.pose;
  const slider=stage.querySelector('.wb-lift input');
  const aside=stage.parentNode.querySelector('aside');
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
    view='orbit';placed=null;drop=null;desired=null;
    tween.to({yaw:.48,pitch:.39,lift:0,spread:0,zoom:.86,drawer:0,door:0},0);
    resetView('orbit');
    return fit;
  }
  function resetView(name) {
    view=name;
    const [yaw,pitch]=views[name];
    tween.to({yaw,pitch,zoom:1},540);
  }
  function buildTray(ui,phys) {
    discard(tray);
    const cube=new THREE.BoxGeometry(), mats=new Map();
    function box(pos,w,h,d,col) {
      if(!mats.has(col))mats.set(col,new THREE.MeshStandardMaterial({color:col,metalness:.32,roughness:.43,envMapIntensity:.08}));
      const mesh=new THREE.Mesh(cube,mats.get(col));
      mesh.position.copy(pos);mesh.scale.set(w,h,d);
      tray.add(mesh);return mesh;
    }
    const deck=ui.level;
    // Recess the wheel wells and carry the spindle ends on collars. The
    // mounting rails follow the model's measured wheelbase and track width.
    box(local(0,-.035,0),2.56*fit.x,.073,.82*fit.z,0x20262e);
    const axleGeo=new THREE.CylinderGeometry(1,1,1,24);
    for(const side of [-1,1]) {
      box(local(0,-.035,side*.54),1.41*fit.x,.073,.26*fit.z,0x20262e);
      box(local(0,.012,side*.66),1.42*fit.x,.06,.035,0x48505b);
      box(local(side*1.265,.012,0),.04,.064,.80*fit.z,0x48505b);
    }
    for(const [i,p] of basePositions.entries()) {
      const sign=i%2?1:-1;
      const start=.35*fit.z, span=Math.max(.08,Math.abs(p.z)-start);
      for(const [r,length,z,col] of [[.032,span,start+span/2,0xa1abb7],[.075,.094,start+.068,0x282e36],[.058,.023,start+.122,0xc49851]]) {
        const mesh=box(new V(p.x,p.y*phys.wheelCraft[i].diameterScale+phys.wheelCraft[i].liftUnits,sign*z),r,length,r,col);
        mesh.geometry=axleGeo;mesh.rotation.x=Math.PI/2;
      }
    }
    // Machined side rails with brass inserts and recessed hex fasteners.
    if(ui.tab!=='mass'){
      const socket=new THREE.CylinderGeometry(1,1,1,6);
      for(const side of [-1,1]){
        box(local(0,.008,.49*side),1.36*fit.x,.019,.22*fit.z,0x12161a);
        for(let i=-3;i<=3;i++)
          box(local(.133*i,.019,.49*side),.077*fit.x,.009,.13*fit.z,0x303a44).rotation.y=.35*side;
        box(local(0,.015,.326*side),2.32*fit.x,.035,.025*fit.z,0x8d9398);
        for(const end of [-1,1]){
          const x=end*1.135,z=side*.204;
          box(local(x,.009,z),.17*fit.x,.016,.17*fit.z,0x12161a);
          box(local(x,.021,z),.06,.018,.06,0xb79c69).geometry=axleGeo;
          box(local(x,.032,z),.03,.006,.03,0x171b20).geometry=socket;
        }
      }
      for(let i=-3;i<=3;i++){
        box(local(i*.268,.005,0),.247*fit.x,.007,.55*fit.z,0x10151b);
        box(local(i*.268,.010,0),.218*fit.x,.005,.516*fit.z,0x28303a);
        for(const side of [-1,1])
          box(local(i*.268,.015,.142*side),.026,.008,.026,0x0b0d11).geometry=socket;
      }
    }
    const reserved=getReservedBayCellsFromExternals(ui.build.externals);
    if(ui.tab==='mass') for(let x=0;x<G.nx;x++) for(let z=0;z<G.nz;z++) {
      if(!isBayCellValid(x,deck,z))continue;
      const c=cellToLocalCenter(x,deck,z);
      const blocked=reserved.has(cellKey(x,deck,z));
      box(local(c.x,c.y-.071,c.z),.253*fit.x,.015,.235*fit.z,blocked?0xb33c28:0x515d69);
      if(!blocked)box(local(c.x,c.y-.061,c.z),.024,.005,.024,0xbdc7ce);
    }
    for(const p of phys.resolvedParts) {
      const source=ui.build.parts.find(a=>a.id===p.id);
      if(ui.tab==='mass' && p.type!=='damper' && source.iy!==deck)continue;
      const pos=new V(p.x,shellY+p.y,p.z);
      const m=box(pos,p.wx,p.wy,p.wz,stock[p.type].colorHex);
      m.userData.part=p.id;
      const top=pos.y+p.wy/2;
      box(new V(pos.x,top+.002,pos.z),p.wx*.85,.006,p.wz*.85,ui.selected===p.id?0xee5536:0xa7afb9).userData.part=p.id;
      box(new V(pos.x,top+.006,pos.z),p.wx*.71,.005,p.wz*.71,stock[p.type].colorHex).userData.part=p.id;
      if(p.type==='damper')box(pos.clone().add(new V(0,p.wy/2,0)),.08,.048,.08,0xdde2ec).userData.part=p.id;
      if(ui.selected===p.id) {
        const edges=new THREE.LineSegments(new THREE.EdgesGeometry(cube),new THREE.LineBasicMaterial({color:0xff583f}));
        edges.scale.copy(m.scale).multiplyScalar(1.02);edges.position.copy(pos);tray.add(edges);
      }
    }
  }
  function refresh(ui,phys) {
    const shell=ui.shell;
    const lift=ui.partial??{on:0,lift:1,off:2}[shell];
    const goal={lift,spread:lift<=1&&car.detachable?lift:0,drawer:ui.tab==='home'?0:1,door:ui.expanded&&ui.tab==='ext'&&phys.resolvedExternals.some(e=>e.type==='spring_paddle')?1:0};
    if(!desired||Object.keys(goal).some(k=>goal[k]!==desired[k])){
      tween.to(goal,desired&&desired.lift!==lift?lift===2||desired.lift===2?920:740:480);
      desired=goal;
    }
    const ids=new Set(ui.build.parts.map(p=>p.id));
    if(placed&&ui.selected&&ids.has(ui.selected)&&!placed.has(ui.selected)&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
      drop={id:ui.selected,time:performance.now()};
    placed=ids;
    buildTray(ui,phys);
    car.wheelMeshes.forEach((m,i)=>{
      const c=phys.wheelCraft[i];
      m.position.copy(basePositions[i]);
      m.position.y=m.position.y*c.diameterScale+c.liftUnits;
      car.fitWheel(i,c,identity);
    });
    discard(extras);
    for(const part of phys.resolvedExternals) {
      const obj=buildExternalPartMesh(part,{fit,previewOpen:true,showSpringHousing:shell!=='on'});
      obj.userData.openAngle=obj.userData.paddlePivot?.rotation.y;obj.position.y+=shellY;extras.add(obj);
    }
    redraw();
  }
  const project=v=>{
    const point=v.clone().project(cam);
    return [(1+point.x)*stage.clientWidth/2,(1-point.y)*stage.clientHeight/2];
  };
  function markers(ui,phys) {
    let html='',lines='';
    function pin(pt,text,key,active,css='') {
      const [x,y]=pt;
      html+='<button class="wb-pin '+css+(active?' active':'')+'" data-pin="'+key+'" style="left:'+x+'px;top:'+y+'px">'+text+'</button>';
    }
    function line(a,b,color='#ff932e') {
      lines+='<line x1="'+a[0]+'" y1="'+a[1]+'" x2="'+b[0]+'" y2="'+b[1]+'" stroke="'+color+'" stroke-width="2"/>';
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
        if(selected&&selected.type!=='damper'&&!ui.readOnly){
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
    if(ui.tab==='ext') {
      for(const [id,hp] of Object.entries(mounts)) {
        if(id.startsWith("under") && view!=="bottom")continue;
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
    if(!dirty || !car)return;
    dirty=false;
    const w=stage.clientWidth,h=stage.clientHeight;
    if(!w||!h)return;
    const size=renderer.getSize(new THREE.Vector2());
    if(size.x!==w||size.y!==h)renderer.setSize(w,h,false);
    const moving=tween.sample();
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
    const pixel=Math.max((depth+.75)/safeW,(scaledH+.42)/Math.max(80,safeH-(safeH>440?164:112)))/zoom;
    cam.left=-pixel*w/2;cam.right=-cam.left;cam.top=pixel*h/2;cam.bottom=-cam.top;
    cam.left+=(w-safeW)*pixel/2;cam.right+=(w-safeW)*pixel/2;
    cam.top-=((h-safeH)/2+12)*pixel;cam.bottom-=((h-safeH)/2+12)*pixel;
    const target=new V(0,tall*.48,0);
    cam.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(12).add(target);
    cam.up.set(0,Math.cos(pitch),-Math.sin(pitch)*Math.cos(yaw));
    if(Math.abs(pitch)<1.56)cam.up.set(0,1,0);
    cam.lookAt(target);cam.updateProjectionMatrix();cam.updateMatrixWorld();
    car.rootGroup.visible=lift<2;
    car.rootGroup.position.set(0,shellY+rise,0);
    if(away)car.rootGroup.position.addScaledVector(new V(0,1,0).applyQuaternion(cam.quaternion),away*(safeH*pixel+3));
    const clear=renderer.getClearColor(new THREE.Color()),alpha=renderer.getClearAlpha();
    renderer.setClearColor(0x15181d,0);
    renderer.render(scene,cam);
    renderer.setClearColor(clear,alpha);
    pins.hidden=moving||ui.scrubbing;
    if(!pins.hidden)markers(ui,phys);
  }
  function pick(e,level) {
    const r=stage.getBoundingClientRect();
    ray.setFromCamera({x:(e.clientX-r.left)*2/r.width-1,y:1-(e.clientY-r.top)*2/r.height},cam);
    const hit=ray.intersectObjects(tray.children,false).find(h=>h.object.userData.part);
    const point=ray.ray.intersectPlane(new THREE.Plane(new V(0,1,0),-(shellY+level*G.cellY+.02)),new V());
    const wheel=ray.intersectObjects(car.wheelMeshes,true)[0]?.object;
    return {pixel:(cam.right-cam.left)/r.width,body:car.rootGroup.visible&&ray.intersectObject(car.rootGroup,true).length>0,id:hit?.object.userData.part,wheel:car.wheelMeshes.findIndex(w=>w===wheel||w.getObjectById(wheel?.id)),
      ix:point?Math.round((point.x/fit.x-G.originX)/G.cellX):-1,
      iz:point?Math.round((point.z/fit.z-G.originZ)/G.cellZ):-1};
  }
  function close() {
    resize.disconnect();car.dispose();car=null;world.free();world=null;
    discard(tray);discard(extras);pins.replaceChildren();
    home.appendChild(renderer.domElement);
    renderer.setSize(home.clientWidth,home.clientHeight,false);
    home=null;
  }
  return {open,close,render,refresh,pick,resetView,get view(){return view},get detachable(){return car.detachable},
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
