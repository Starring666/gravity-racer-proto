import * as THREE from 'three';
import {cutSides} from './shellCutData.js?v=261';

// Use the stock shell's actual triangles. All output geometry is in chassis
// coordinates, including the normals, UVs and vertex colors.
export function prepareShell(root,anchors,parts=root.children) {
  root.updateMatrixWorld(true);
  const inverse=root.matrixWorld.clone().invert();
  const bounds=new THREE.Box3(), sources=[];
  for(const part of parts)part.traverse(mesh=>{
    if(!mesh.isMesh || !mesh.geometry.attributes.position)return;
    const matrix=inverse.clone().multiply(mesh.matrixWorld);
    const normalMatrix=new THREE.Matrix3().getNormalMatrix(matrix);
    const attrs=mesh.geometry.attributes;
    const point=new THREE.Vector3(), normal=new THREE.Vector3();
    const vertices=Array.from({length:attrs.position.count},(_,i)=>{
      point.fromBufferAttribute(attrs.position,i).applyMatrix4(matrix);
      bounds.expandByPoint(point);
      if(attrs.normal)normal.fromBufferAttribute(attrs.normal,i).applyNormalMatrix(normalMatrix);
      else normal.set(0,1,0);
      const uv=attrs.uv, color=attrs.color;
      return [point.x,point.y,point.z,normal.x,normal.y,normal.z,
        uv?.getX(i)??0,uv?.getY(i)??0,color?.getX(i)??1,color?.getY(i)??1,color?.getZ(i)??1];
    });
    const indices=mesh.geometry.index?.array;
    const count=indices?.length??vertices.length;
    const groups=Array.isArray(mesh.material)?mesh.geometry.groups:[{start:0,count,materialIndex:0}];
    for(const group of groups){
      const material=Array.isArray(mesh.material)?mesh.material[group.materialIndex]:mesh.material;
      if(material)sources.push({mesh,material,vertices,indices,start:group.start,end:Math.min(count,group.start+group.count)});
    }
  });
  function limits(side){
    const {axis,sign}=cutSides[side];
    const edge=(sign>0?bounds.max:bounds.min).getComponent(axis);
    const mount=Math.max(...anchors.map(a=>sign*a.getComponent(axis)));
    // Keep the wheel mount and a short bridge of shell around it.
    const distance=Math.max(0,sign*edge-mount-.10);
    return {axis,sign,edge,distance};
  }
  return {bounds,sources,limits,meshes:[...new Set(sources.map(s=>s.mesh))]};
}

function triangleArea(a,b,c){
  const x=b[0]-a[0], y=b[1]-a[1], z=b[2]-a[2];
  const u=c[0]-a[0], v=c[1]-a[1], w=c[2]-a[2];
  return Math.hypot(y*w-z*v,z*u-x*w,x*v-y*u)*.5;
}

function addGeometry(group,data,material,source){
  if(!data.length)return;
  const p=[],n=[],uv=[],rgb=[];
  for(const v of data){
    p.push(v[0],v[1],v[2]);n.push(v[3],v[4],v[5]);
    uv.push(v[6],v[7]);rgb.push(v[8],v[9],v[10]);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  const mesh=new THREE.Mesh(geometry,material);
  mesh.castShadow=source?.castShadow??true;
  mesh.receiveShadow=source?.receiveShadow??true;
  if(source?.userData.facetShared)mesh.userData.facetShared=true;
  group.add(mesh);
}

function outline(points,axis){
  const cross=(a,b,c)=>(b[1]-a[1])*(c[2-axis]-a[2-axis])-(b[2-axis]-a[2-axis])*(c[1]-a[1]);
  points.sort((a,b)=>a[1]-b[1]||a[2-axis]-b[2-axis]);
  function half(order){
    const out=[];
    for(const point of order){
      while(out.length>1 && cross(out.at(-2),out.at(-1),point)<=1e-9)out.pop();
      out.push(point);
    }
    return out.slice(0,-1);
  }
  return half(points).concat(half(points.slice().reverse()));
}

export function splitShell(shell,side,depth,capMaterial) {
  const {axis,sign,edge,distance}=shell.limits(side);
  if(distance<=0.005 || depth<=0)return null;
  const plane=edge-sign*distance*depth;
  const keep=new THREE.Group(), piece=new THREE.Group();
  const seam=[];
  let cutArea=0,totalArea=0;
  for(const source of shell.sources){
    const kept=[], cut=[];
    for(let i=source.start;i+2<source.end;i+=3){
      const v=[0,1,2].map(j=>source.vertices[source.indices?.[i+j]??i+j]);
      const d=v.map(p=>sign*(p[axis]-plane));
      const area=triangleArea(...v);
      totalArea+=area;
      if(d.every(x=>x<=0)){kept.push(...v);continue}
      if(d.every(x=>x>=0)){cut.push(...v);cutArea+=area;continue}
      const inner=[],outer=[];
      for(let j=0;j<3;j++){
        const k=(j+1)%3;
        if(d[j]<=0)inner.push(v[j]);
        if(d[j]>=0)outer.push(v[j]);
        if(d[j]*d[k]<0){
          const t=d[j]/(d[j]-d[k]);
          const at=v[j].map((a,index)=>a+(v[k][index]-a)*t);
          inner.push(at);outer.push(at);seam.push(at);
        }
      }
      for(let j=1;j+1<inner.length;j++)kept.push(inner[0],inner[j],inner[j+1]);
      for(let j=1;j+1<outer.length;j++){
        cut.push(outer[0],outer[j],outer[j+1]);
        cutArea+=triangleArea(outer[0],outer[j],outer[j+1]);
      }
    }
    addGeometry(keep,kept,source.material,source.mesh);
    addGeometry(piece,cut,source.material,source.mesh);
  }
  if(!keep.children.length||!piece.children.length){
    disposeCutGeometry(keep,piece);
    return null;
  }
  // A planar bulkhead closes the outer cross-section of this first version.
  const loop=outline(seam,axis);
  function cap(group,direction){
    const verts=direction*(axis===0?1:-1)>0?loop:loop.slice().reverse();
    const flat=verts.map(v=>{
      const n=[0,0,0];n[axis]=direction;
      return [v[0],v[1],v[2],...n,0,0,1,1,1];
    });
    const data=[];
    for(let i=1;i+1<flat.length;i++)data.push(flat[0],flat[i],flat[i+1]);
    addGeometry(group,data,capMaterial);
  }
  cap(keep,sign);cap(piece,-sign);
  return {keep,piece,plane,axis,sign,ratio:cutArea/Math.max(totalArea,1e-6)};
}

export function disposeCutGeometry(...groups){
  for(const group of groups){
    group.removeFromParent();
    group.traverse(obj=>obj.geometry?.dispose());
  }
}
