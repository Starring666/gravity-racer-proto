import * as THREE from 'three';
import {sheets} from './sheetData.js?v=244';

export function sheetMesh(piece,paint,selected=false){
  const {sheet:p,anchor,u,v,n,mirror}=piece;
  const shape=new THREE.Shape(p.points.map(([x,y])=>new THREE.Vector2(x*p.length,y*p.width)));
  const geometry=new THREE.ExtrudeGeometry(shape,{depth:p.thick,bevelEnabled:false,steps:1});
  geometry.translate(0,0,-p.thick*.02);
  const [,,color,metalness,roughness]=sheets[p.mat];
  const clear=p.mat==='pc'&&p.finish==='raw';
  const material=p.finish==='body'?paint:new THREE.MeshStandardMaterial({
    color:p.finish==='color'?p.color:color,metalness,roughness,flatShading:true,
    transparent:clear,opacity:clear?.56:1,depthWrite:!clear,side:THREE.DoubleSide
  });
  const root=new THREE.Group(),mesh=new THREE.Mesh(geometry,material);
  root.scale.z=mirror?-1:1;
  mesh.position.fromArray(anchor);
  const axis=a=>new THREE.Vector3().fromArray(a);
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(axis(u),axis(v),axis(n)));
  mesh.userData.sheet=p.id;mesh.userData.mirror=mirror;
  mesh.castShadow=true;root.add(mesh);
  if(p.roller){
    const r=p.length*.5;
    const steel=new THREE.MeshStandardMaterial({color:0xbcc6d0,metalness:.8,roughness:.23});
    const graphite=new THREE.MeshStandardMaterial({color:0x24282f,metalness:.5,roughness:.36});
    function bearing(geometry,material,z){
      const detail=new THREE.Mesh(geometry,material);
      detail.userData.sheet=p.id;detail.userData.mirror=mirror;
      detail.position.z=z;mesh.add(detail);return detail;
    }
    for(const side of [-1,1]){
      const z=p.thick*(.48+side*.5);
      const face=bearing(new THREE.RingGeometry(.22*r,.79*r,24),graphite,z+side*.001);
      if(side<0)face.rotation.x=Math.PI;
      bearing(new THREE.TorusGeometry(.39*r,.065*r,6,24),steel,z);
    }
    bearing(new THREE.CylinderGeometry(.21*r,.21*r,p.thick+.014,12),steel,p.thick*.48).rotation.x=Math.PI/2;
  }
  const offset=new THREE.Vector3(p.dx,p.dy,p.dz),height=offset.length();
  if(height>.0001&&!p.action){
    const metal=new THREE.MeshStandardMaterial({color:0x78828c,metalness:.74,roughness:.3});
    const radius=piece.postRadius;
    const post=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius*1.35,height,10),metal);
    post.position.fromArray(p.at).addScaledVector(offset,.5);
    post.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),offset.normalize());
    post.userData.sheet=p.id;post.userData.mirror=mirror;post.userData.hardware=true;
    post.castShadow=true;root.add(post);
  }
  if(selected){
    const ref=selected==='reference';
    const border=new THREE.LineSegments(new THREE.EdgesGeometry(geometry,10),
      new THREE.LineBasicMaterial({color:ref?0xc6f9ff:0xffa54c,depthTest:ref,transparent:true,opacity:ref?.64:.92}));
    border.renderOrder=8;border.raycast=()=>{};mesh.add(border);
  }
  return root;
}
