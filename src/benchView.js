import * as THREE from 'three';
import RAPIER from 'rapier3d';
import {buildRapierCar} from './car.js?v=212';
import {buildExternalPartMesh} from './workbenchExternalsMesh.js?v=212';
import {BAY_GRID as G, WORKBENCH_PARTS as stock, EXTERNAL_HARDPOINTS as mounts,
  cellToLocalCenter, isBayCellValid, getReservedBayCellsFromExternals, cellKey} from './workbenchData.js?v=212';

const V=THREE.Vector3, identity=new THREE.Quaternion();
const origin={pos:new V(),T:new V(1,0,0),R:new V(0,0,1),U:new V(0,1,0)};
const views={orbit:[.67,.38],top:[0,Math.PI/2],front:[Math.PI/2,.015],rear:[-Math.PI/2,.015],side:[0,.04],bottom:[0,-Math.PI/2]};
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
  scene.background=new THREE.Color(0xe9edf0);
  scene.add(new THREE.HemisphereLight(0xffffff,0xaab3be,1.48));
  for(const [x,y,z,p] of [[5,7,3,2.75],[-4,6,-5,3.5],[-3,2,5,1.1]]) {
    const l=new THREE.DirectionalLight(0xffffff,p);
    l.position.set(x,y,z); scene.add(l);
  }
  const grid=new THREE.GridHelper(26,104,0xc6cdd4,0xc6cdd4);
  grid.material.transparent=true;grid.material.opacity=.27;grid.material.depthWrite=false;
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d'),g=ctx.createRadialGradient(64,64,0,64,64,64);
  g.addColorStop(0,'#152131bb');g.addColorStop(.56,'#17233070');g.addColorStop(1,'#17233000');
  ctx.fillStyle=g;ctx.fillRect(0,0,128,128);
  const shadow=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({
    map:new THREE.CanvasTexture(canvas),transparent:true,depthWrite:false}));
  shadow.rotation.x=-Math.PI/2;shadow.position.y=.008;
  const tray=new THREE.Group(),extras=new THREE.Group();
  scene.add(grid,shadow,tray,extras);
  let car,world,shellY,fit,bounds,basePositions,home,view='orbit',yaw,pitch,zoom,dirty=true;
  const ray=new THREE.Raycaster();
  const pins=stage.querySelector('#wb-pins');
  const redraw=()=>{dirty=true;requestFrame()};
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
    resetView('orbit');
    return fit;
  }
  function resetView(name) {
    view=name;[yaw,pitch]=views[name];zoom=1;redraw();
  }
  function buildTray(ui,phys) {
    discard(tray);
    const cube=new THREE.BoxGeometry(), mats=new Map();
    function box(pos,w,h,d,col) {
      if(!mats.has(col))mats.set(col,new THREE.MeshStandardMaterial({color:col,metalness:.45,roughness:.38}));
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
        const mesh=box(new V(p.x,p.y+phys.wheelCraft[i].liftUnits,sign*z),r,length,r,col);
        mesh.geometry=axleGeo;mesh.rotation.x=Math.PI/2;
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
    car.rootGroup.visible=shell!=='off';
    car.rootGroup.position.y=shellY+(shell==='lift'?Math.max(.87,bounds.max.y+.24):0);
    tray.visible=shell!=='on';
    if(tray.visible)buildTray(ui,phys);
    car.wheelMeshes.forEach((m,i)=>{
      const c=phys.wheelCraft[i];
      m.position.copy(basePositions[i]);
      m.position.y=m.position.y*c.diameterScale+c.liftUnits;
      car.fitWheel(i,c,identity);
    });
    discard(extras);
    for(const part of phys.resolvedExternals) {
      const obj=buildExternalPartMesh(part,{fit,previewOpen:ui.expanded&&ui.tab==='ext',showSpringHousing:shell!=='on'});
      obj.position.y+=shellY;extras.add(obj);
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
    function line(a,b,color='#d72e22') {
      lines+='<line x1="'+a[0]+'" y1="'+a[1]+'" x2="'+b[0]+'" y2="'+b[1]+'" stroke="'+color+'" stroke-width="2"/>';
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
        pt[0]=THREE.MathUtils.clamp(pt[0],26,stage.clientWidth-26);
        pt[1]=THREE.MathUtils.clamp(pt[1],48,stage.clientHeight-(stage.clientHeight>440?120:92));
        line(center,pt,active?'#d72e22':'#919ca6');
        pin(pt,['左前','右前','左后','右后'][i],'wheel'+i,active);
      });
    }
    if(ui.tab==='mass' && ui.shell!=='on') {
      if(view==='top') {
        const nose=project(local(1.41,.1,0));
        lines+='<text x="'+nose[0]+'" y="'+nose[1]+'" text-anchor="middle" fill="#525d69" font-size="12">车头 ›</text>';
      }
      const p=project(new V(phys.com.x,shellY+.32,phys.com.z));
      lines+='<circle cx="'+p[0]+'" cy="'+p[1]+'" r="8" stroke="white" fill="#db3025" stroke-width="2"/>';
    }
    if(ui.tab==='ext') {
      for(const [id,hp] of Object.entries(mounts)) {
        if(id.startsWith("under") && view!=="bottom")continue;
        if(!id.startsWith("under") && view==="bottom")continue;
        const pt=project(local(...hp.pos));
        pt[0]=THREE.MathUtils.clamp(pt[0],45,stage.clientWidth-45);
        const placed=ui.build.externals.some(e=>e.mountId===id);
        if(view==='top')pt[1]+=Math.sign(hp.pos[2])*(placed?53:25);
        pt[1]=THREE.MathUtils.clamp(pt[1],54,stage.clientHeight-86);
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
    const lift=ui.shell==='lift'?Math.max(.87,bounds.max.y+.24):0;
    const tall=ui.shell==='off'?.56:bounds.max.y+lift;
    const depth=2*(Math.abs(Math.sin(yaw))*car.halfW+Math.abs(Math.cos(yaw))*car.halfL);
    const along=2*(Math.abs(Math.cos(yaw))*car.halfW+Math.abs(Math.sin(yaw))*car.halfL);
    const scaledH=Math.abs(Math.cos(pitch))*tall+Math.abs(Math.sin(pitch))*along;
    const pixel=Math.max((depth+.7)/w, (scaledH+.44)/Math.max(80,h-(h>440?180:107)))/zoom;
    cam.left=-pixel*w/2;cam.right=-cam.left;cam.top=pixel*h/2;cam.bottom=-cam.top;
    const target=new V(0,tall*.48,0);
    cam.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(12).add(target);
    cam.up.set(0,Math.cos(pitch),-Math.sin(pitch)*Math.cos(yaw));
    if(Math.abs(pitch)<1.56)cam.up.set(0,1,0);
    cam.lookAt(target);cam.updateProjectionMatrix();cam.updateMatrixWorld();
    shadow.visible=grid.visible=pitch>=0;
    renderer.render(scene,cam);markers(ui,phys);
  }
  function pick(e,level) {
    const r=stage.getBoundingClientRect();
    ray.setFromCamera({x:(e.clientX-r.left)*2/r.width-1,y:1-(e.clientY-r.top)*2/r.height},cam);
    const hit=ray.intersectObjects(tray.children,false).find(h=>h.object.userData.part);
    const point=ray.ray.intersectPlane(new THREE.Plane(new V(0,1,0),-(shellY+level*G.cellY+.02)),new V());
    const wheel=ray.intersectObjects(car.wheelMeshes,true)[0]?.object;
    return {id:hit?.object.userData.part,wheel:car.wheelMeshes.findIndex(w=>w===wheel||w.getObjectById(wheel?.id)),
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
    orbit(dx,dy){view='custom';yaw+=dx*.009;pitch=THREE.MathUtils.clamp(pitch+dy*.009,-1.52,1.52);redraw()},
    zoom(f){zoom=THREE.MathUtils.clamp(zoom*f,.55,2.8);redraw()}};
}
