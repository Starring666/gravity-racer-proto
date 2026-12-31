import * as THREE from 'three';
import {cutSides} from './shellCutData.js?v=274';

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

// Identify the downward-facing skin near the chassis floor in model space.
export function isUnderfloor(shell,triangle,source,index){
  if(!shell.protectFloor)return false;
  if(source?.mesh.userData.floorFaces?.includes(index/3))return true;
  const [a,b,c]=triangle;
  const height=(a[1]+b[1]+c[1])/3;
  if(height>shell.bounds.min.y+(shell.bounds.max.y-shell.bounds.min.y)*.40)return false;
  const normal=new THREE.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2])
    .cross(new THREE.Vector3(c[0]-a[0],c[1]-a[1],c[2]-a[2]));
  return Math.abs(normal.y)>.65*normal.length();
}

function triangleArea(a,b,c){
  const x=b[0]-a[0], y=b[1]-a[1], z=b[2]-a[2];
  const u=c[0]-a[0], v=c[1]-a[1], w=c[2]-a[2];
  return Math.hypot(y*w-z*v,z*u-x*w,x*v-y*u)*.5;
}

export function addGeometry(group,data,material,source){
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
  if(source?.userData.cutRim!=null)mesh.userData.cutRim=source.userData.cutRim;
  group.add(mesh);
}

// A freehand loop becomes a prism in the drawing camera's coordinate frame.
// Split only faces touched by each finite edge, then classify the resulting
// convex cells. This also handles concave loops and interpolates paint/UVs.
export function partition(cells,plane){
  const {x,y,z,w,span}=plane;
  const next=[];
  for(const cell of cells){
    if(span&&!span(cell)){next.push(cell);continue}
    const dist=cell.map(v=>x*v[0]+y*v[1]+z*v[2]+w);
    if(Math.min(...dist)>=-1e-8||Math.max(...dist)<=1e-8){next.push(cell);continue}
    const a=[],b=[];
    cell.forEach((v,i)=>{
      const j=(i+1)%cell.length;
      if(dist[i]>=0)a.push(v);
      if(dist[i]<=0)b.push(v);
      if(dist[i]*dist[j]<0){
        const t=dist[i]/(dist[i]-dist[j]);
        const h=v.map((n,k)=>n+t*(cell[j][k]-n));
        a.push(h);b.push(h);
      }
    });
    next.push(a,b);
  }
  return next;
}

const dot=(v,p)=>v.x*p[0]+v.y*p[1]+v.z*p[2];
// Bin projected faces once per view. A cut cell belongs to the visible skin
// if no other face covers its centre from the drawing direction.
function exposure(shell,u,v,front){
  const bins=new Map(),cache=new Map();
  const size=24/shell.bounds.getSize(new THREE.Vector3()).length();
  const grid=x=>Math.floor(x*size);
  for(const src of shell.sources){
    if(!cache.has(src.vertices))cache.set(src.vertices,src.vertices.map(p=>[dot(u,p),dot(v,p),dot(front,p)]));
    const verts=cache.get(src.vertices);
    for(let i=src.start;i+2<src.end;i+=3){
      const [a,b,c]=[0,1,2].map(j=>verts[src.indices?.[i+j]??i+j]);
      const dx=b[0]-a[0],dy=b[1]-a[1],ex=c[0]-a[0],ey=c[1]-a[1],det=dx*ey-dy*ex;
      if(Math.abs(det)<1e-10)continue;
      const face={a,dx,dy,ex,ey,det,z1:b[2]-a[2],z2:c[2]-a[2]};
      for(let x=grid(Math.min(a[0],b[0],c[0]));x<=grid(Math.max(a[0],b[0],c[0]));x++){
        for(let y=grid(Math.min(a[1],b[1],c[1]));y<=grid(Math.max(a[1],b[1],c[1]));y++){
          const key=64*x+y;
          if(!bins.has(key))bins.set(key,[]);
          bins.get(key).push(face);
        }
      }
    }
  }
  return (x,y,z)=>{
    const faces=bins.get(64*grid(x)+grid(y));
    if(!faces)return false;
    for(const f of faces){
      const X=x-f.a[0],Y=y-f.a[1];
      const i=(X*f.ey-Y*f.ex)/f.det,j=(Y*f.dx-X*f.dy)/f.det;
      if(i>=-1e-6&&j>=-1e-6&&i+j<=1.000001&&f.a[2]+i*f.z1+j*f.z2>z+.016)return false;
    }
    return true;
  };
}

export function inLoop(path,x,y){
  let hit=false;
  for(let i=0,j=path.length-1;i<path.length;j=i++){
    const [a,b]=path[i],[c,d]=path[j];
    if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)hit=!hit;
  }
  return hit;
}

function stencil(shell,plan,mirror){
  if(!plan.path){
    const {axis,sign,edge,distance}=shell.limits(plan.side);
    const plane=new THREE.Vector3().setComponent(axis,sign);
    plane.w=distance*plan.depth-sign*edge;
    return {planes:[plane],inside:p=>dot(plane,p)+plane.w>0};
  }
  const q=new THREE.Quaternion(...plan.q).normalize();
  const basis=(...xyz)=>{
    const v=new THREE.Vector3(...xyz).applyQuaternion(q);
    if(mirror)v.z*=-1;
    return v;
  };
  const u=basis(1,0,0),v=basis(0,1,0),front=basis(0,0,1);
  const visible=plan.through?null:exposure(shell,u,v,front);
  const planes=[],path=plan.path;
  path.forEach(([x,y],i)=>{
    const [a,b]=path[(i+1)%path.length],dx=a-x,dy=b-y;
    const len=Math.hypot(dx,dy);
    if(len<1e-7)return;
    const n=u.clone().multiplyScalar(-dy/len).addScaledVector(v,dx/len);
    n.w=(dy*x-dx*y)/len;
    const along=u.clone().multiplyScalar(dx/len).addScaledVector(v,dy/len);
    const start=(dx*x+dy*y)/len;
    n.span=cell=>cell.some(p=>dot(along,p)>=start-1e-7)&&cell.some(p=>dot(along,p)<=start+len+1e-7);
    planes.push(n);
  });
  function inside(p){
    const x=dot(u,p),y=dot(v,p);
    return inLoop(path,x,y)!==!!plan.flip&&(!visible||visible(x,y,dot(front,p)));
  }
  return {planes,inside};
}

export function splitShell(shell,plan){
  const keep=new THREE.Group(),piece=new THREE.Group();
  const masks=[stencil(shell,plan,false)];
  if(plan.mirror)masks.push(stencil(shell,plan,true));
  const planes=masks.flatMap(m=>m.planes);
  let cutArea=0,totalArea=0;
  for(const source of shell.sources){
    const kept=[],cut=[];
    for(let i=source.start;i+2<source.end;i+=3){
      const triangle=[0,1,2].map(j=>source.vertices[source.indices?.[i+j]??i+j]);
      totalArea+=triangleArea(...triangle);
      if(isUnderfloor(shell,triangle,source,i)){kept.push(...triangle);continue}
      let cells=[triangle];
      for(const plane of planes)cells=partition(cells,plane);
      for(const cell of cells){
        const center=[0,1,2].map(k=>cell.reduce((n,v)=>n+v[k],0)/cell.length);
        const removed=masks.some(m=>m.inside(center));
        for(let j=1;j+1<cell.length;j++){
          (removed?cut:kept).push(cell[0],cell[j],cell[j+1]);
          if(removed)cutArea+=triangleArea(cell[0],cell[j],cell[j+1]);
        }
      }
    }
    addGeometry(keep,kept,source.material,source.mesh);
    addGeometry(piece,cut,source.material,source.mesh);
  }
  if(cutArea<1e-6||totalArea-cutArea<1e-6){
    disposeCutGeometry(keep,piece);
    return null;
  }
  const center=group=>new THREE.Box3().setFromObject(group).getCenter(new THREE.Vector3());
  const direction=center(piece).sub(shell.bounds.getCenter(new THREE.Vector3()));
  if(direction.lengthSq()<.001)direction.set(0,1,0);
  direction.normalize();
  return {keep,piece,direction,ratio:cutArea/totalArea};
}

export function disposeCutGeometry(...groups){
  for(const group of groups){
    group.removeFromParent();
    group.traverse(obj=>obj.geometry?.dispose());
  }
}
