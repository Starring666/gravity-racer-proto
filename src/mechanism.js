import * as THREE from 'three';
import {linkage} from './linkage.js?v=244';
import {sheets} from './sheetData.js?v=244';
import {sheetKey} from './jointData.js?v=244';

const V=THREE.Vector3,up=new V(0,1,0);

class Coil extends THREE.Curve{
  getPoint(t,p=new V()){
    const a=t*Math.PI*16;
    return p.set(.036*Math.cos(a),t-.5,.036*Math.sin(a));
  }
}

export function mechanism(build,parts,root,activeId){
  const bindings=new Map();
  for(const entry of parts){
    const p=entry.part;
    bindings.set(sheetKey(p.sheet.id,p.mirror),{...entry,density:sheets[p.sheet.mat][1]});
  }
  const rig=linkage(build,bindings);
  const hardware=new THREE.Group();
  root.add(hardware);
  const steel=new THREE.MeshStandardMaterial({color:0xa9b3bf,roughness:.22,metalness:.85});
  const graphite=new THREE.MeshStandardMaterial({color:0x242930,roughness:.32,metalness:.6});
  const gold=new THREE.MeshStandardMaterial({color:0xdf9b49,roughness:.32,metalness:.72});
  const highlight=new THREE.MeshStandardMaterial({color:0xff922f,emissive:0xb8460a,emissiveIntensity:.8,metalness:.38,roughness:.3});
  const cylinder=new THREE.CylinderGeometry(1,1,1,12),ball=new THREE.SphereGeometry(1,10,8);
  let coil;
  const line=new V(),base=new V();
  let linkId;
  function piece(geometry,material){
    const mesh=new THREE.Mesh(geometry,material);
    mesh.userData.hardware=true;
    mesh.userData.link=linkId;
    hardware.add(mesh);return mesh;
  }
  function along(obj,center,dir,r,h){
    obj.position.copy(center);obj.scale.set(r,h,r);
    obj.quaternion.setFromUnitVectors(up,dir);
  }
  const update=rig.links.filter(l=>!l.conf.seat).map(l=>{
    linkId=l.conf.id;
    const {kind}=l.conf,spring=kind==='spring',rail=kind==='slide',rotary=kind==='hinge'||kind==='bearing';
    const selected=l.conf.id===activeId,metal=selected?highlight:steel;
    const bridge=piece(spring?(coil??=new THREE.TubeGeometry(new Coil(),96,.007,5,false)):cylinder,spring&&!selected?gold:metal);
    const capA=piece(ball,selected?highlight:graphite),capB=piece(ball,metal);
    capA.scale.setScalar(.034);capB.scale.setScalar(.031);
    const spindle=rail||rotary?piece(cylinder,metal):null;
    const sleeve=rail||rotary?piece(cylinder,selected?highlight:graphite):null;
    return ()=>{
      capA.position.copy(l.A);capB.position.copy(l.B);
      const end=rail||l.conf.action?l.pivot:l.A;
      line.subVectors(end,l.B);
      const length=line.length();
      bridge.visible=length>.002;
      if(bridge.visible){
        base.lerpVectors(l.B,end,.5);
        along(bridge,base,line.normalize(),spring?1:.017,length);
      }
      if(spindle){
        if(rail&&l.conf.action){
          base.lerpVectors(l.A,l.pivot,.5);
          along(spindle,base,l.axis,.018,Math.abs(l.q)+.09);
        }else along(spindle,l.pivot,l.axis,.018,rail?2*l.max+.09:.185);
        along(sleeve,l.A,l.axis,kind==='bearing'?.066:.043,rail?.092:.104);
      }
    };
  });
  function draw(){rig.draw();for(const fn of update)fn()}
  draw();
  return {...rig,draw,setPose(){rig.setPose();draw()},dispose(){
    rig.reset();hardware.removeFromParent();
    for(const resource of [steel,graphite,gold,highlight,cylinder,ball,coil])resource?.dispose();
  }};
}
