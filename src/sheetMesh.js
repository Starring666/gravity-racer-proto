import * as THREE from 'three';
import {sheets} from './sheetData.js?v=214';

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
  if(selected){
    const border=new THREE.LineSegments(new THREE.EdgesGeometry(geometry,10),
      new THREE.LineBasicMaterial({color:0xffa54c,depthTest:false,transparent:true,opacity:.92}));
    border.renderOrder=8;border.raycast=()=>{};mesh.add(border);
  }
  return root;
}
