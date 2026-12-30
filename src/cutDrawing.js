import {inLoop} from './shellCut.js?v=262';
import * as THREE from 'three';

const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const round=n=>Math.round(n*1e5)/1e5;
function closest(p,a,b){
  const x=b[0]-a[0],y=b[1]-a[1];
  const t=Math.max(0,Math.min(1,((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y||1)));
  return [a[0]+t*x,a[1]+t*y];
}
function simplify(points,tol){
  let far=tol,at=-1;
  for(let i=1;i<points.length-1;i++){
    const d=dist(points[i],closest(points[i],points[0],points.at(-1)));
    if(d>far){far=d;at=i}
  }
  if(at<0)return [points[0],points.at(-1)];
  return simplify(points.slice(0,at+1),tol).slice(0,-1).concat(simplify(points.slice(at),tol));
}

// Cache an orthographic depth image for touch hit tests, silhouette snapping
// and projecting the ink back onto the shell without GPU readbacks.
export function drawingFrame(shell,root,cam,stage){
  const width=stage.clientWidth,height=stage.clientHeight;
  const scale=width/(cam.right-cam.left),q=cam.quaternion.clone();
  const inv=q.clone().invert(),v=new THREE.Vector3();
  const origin=root.position.clone().project(cam);
  const ox=(1+origin.x)*width/2,oy=(1-origin.y)*height/2;
  const local=([x,y])=>[round((x-ox)/scale),round((oy-y)/scale)];
  const factor=Math.min(1,780/Math.max(width,height));
  const w=Math.ceil(width*factor),h=Math.ceil(height*factor);
  const depth=new Float32Array(w*h).fill(-Infinity);
  const sample=([x,y])=>x<0||x>=width||y<0||y>=height?-Infinity:depth[Math.floor(y*factor)*w+Math.floor(x*factor)];
  const features=[],cache=new Map();
  function project(p){
    v.fromArray(p).applyQuaternion(inv);
    return [ox+scale*v.x,oy-scale*v.y,v.z];
  }
  for(const src of shell.sources){
    if(!cache.has(src.vertices))cache.set(src.vertices,src.vertices.map(project));
    const verts=cache.get(src.vertices);
    for(let i=src.start;i+2<src.end;i+=3){
      const tri=[0,1,2].map(j=>verts[src.indices?.[i+j]??i+j]);
      const [a,b,c]=tri;
      const dx=b[0]-a[0],dy=b[1]-a[1],ex=c[0]-a[0],ey=c[1]-a[1],det=dx*ey-dy*ex;
      if(Math.abs(det)<.01)continue;
      const x0=Math.max(0,Math.floor(factor*Math.min(a[0],b[0],c[0])));
      const x1=Math.min(w-1,Math.ceil(factor*Math.max(a[0],b[0],c[0])));
      const y0=Math.max(0,Math.floor(factor*Math.min(a[1],b[1],c[1])));
      const y1=Math.min(h-1,Math.ceil(factor*Math.max(a[1],b[1],c[1])));
      for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
        const X=(x+.5)/factor-a[0],Y=(y+.5)/factor-a[1];
        const u=(X*ey-Y*ex)/det,t=(Y*dx-X*dy)/det;
        if(u>=0&&t>=0&&u+t<=1)depth[y*w+x]=Math.max(depth[y*w+x],a[2]+u*(b[2]-a[2])+t*(c[2]-a[2]));
      }
      for(let j=0;j<3;j++){
        const p=tri[j],r=tri[(j+1)%3];
        if(dist(p,r)>24&&(Math.abs(p[0]-r[0])<2||Math.abs(p[1]-r[1])<2))features.push([p,r]);
      }
    }
  }
  const lines=features.filter(([a,b])=>{
    const mid=a.map((n,i)=>(n+b[i])/2);
    return Math.abs(mid[2]-sample(mid))<.035;
  });
  const center=project(shell.bounds.getCenter(v).toArray());
  function snap(p){
    let best=p,min=4;
    for(const [a,b] of lines){
      const hit=closest(p,a,b),d=dist(hit,p);
      if(d<min){min=d;best=hit}
    }
    return best.map((n,i)=>Math.abs(p[i]-center[i])<6?center[i]:n);
  }
  function edge(p){
    if(!Number.isFinite(sample(p)))return p;
    for(let r=2;r<=10;r+=2)for(let i=0;i<16;i++){
      const a=i*Math.PI/8,t=[p[0]+r*Math.cos(a),p[1]+r*Math.sin(a)];
      if(!Number.isFinite(sample(t)))return t;
    }
    return null;
  }
  function trace(points,mirror=false){
    const paths=[];
    let path='';
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],count=Math.max(1,Math.ceil(dist(a,b)/2));
      for(let j=0;j<=count;j++){
        let p=a.map((n,k)=>n+(b[k]-n)*j/count);
        const z=sample(p);
        if(!Number.isFinite(z)){if(path)paths.push(path);path='';continue}
        if(mirror){
          v.set(...local(p),z).applyQuaternion(q);v.z*=-1;
          p=project(v.toArray());
        }
        path+=(path?'L':'M')+p[0].toFixed(1)+' '+p[1].toFixed(1);
      }
    }
    if(path)paths.push(path);
    return paths.join('');
  }
  function finish(points){
    let tol=2.4,stroke=simplify(points,tol);
    while(stroke.length>34)stroke=simplify(points,tol*=1.4);
    const loop=stroke.length>3&&dist(stroke[0],stroke.at(-1))<19;
    if(loop)stroke.pop();
    else{
      const start=edge(stroke[0]),end=edge(stroke.at(-1));
      if(!start||!end)return {gaps:[!start,!end]};
      stroke[0]=start;stroke[stroke.length-1]=end;
    }
    if(!trace(points))return {miss:true};
    const path=stroke.map(local);
    if(!loop){
      // Continue open ends outside the silhouette, closing around the outside
      // of a circle enclosing the whole chassis.
      const extend=(a,b)=>{
        const theta=Math.atan2(a[1]-b[1],a[0]-b[0]);
        return [a[0]+10*Math.cos(theta),a[1]+10*Math.sin(theta)];
      };
      const first=extend(path[0],path[1]),last=extend(path.at(-1),path.at(-2));
      const angle=([x,y])=>Math.atan2(y,x);
      let end=angle(first);
      if(end<angle(last))end+=2*Math.PI;
      path.push(last);
      for(let a=angle(last)+Math.PI/3;a<end;a+=Math.PI/3)path.push([10*Math.cos(a),10*Math.sin(a)]);
      path.push(first);
    }
    if(loop)stroke.push(stroke[0]);
    return {plan:{path:path.map(p=>p.map(round)),q:q.toArray().map(round)},stroke};
  }
  function pick(p,path){
    if(!Number.isFinite(sample(p)))return null;
    return inLoop(path,...local(p));
  }
  function anchor(p){
    const z=sample(p);
    return new THREE.Vector3(...local(p),Number.isFinite(z)?z:0).applyQuaternion(q);
  }
  return {snap,finish,trace,pick,anchor,projectLocal:v=>project(v.toArray()).slice(0,2)};

}
