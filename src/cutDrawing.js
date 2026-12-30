import * as THREE from 'three';

const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const round=n=>Math.round(n*1e5)/1e5;
function closest(p,a,b){
  const x=b[0]-a[0],y=b[1]-a[1];
  const t=Math.max(0,Math.min(1,((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y||1)));
  return [a[0]+t*x,a[1]+t*y];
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
  const edges=new Map(),cache=new Map();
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
        if(dist(p,r)<7)continue;
        const id=v=>v.map(n=>Math.round(n*1000)).join(',');
        const key=[id(p),id(r)].sort().join('/');
        const normal=new THREE.Vector3(dx/scale,-dy/scale,b[2]-a[2]).cross(
          new THREE.Vector3(ex/scale,-ey/scale,c[2]-a[2])).normalize();
        const prior=edges.get(key);
        if(!prior)edges.set(key,{a:p,b:r,normal,material:src.material,feature:true});
        else prior.feature=prior.material!==src.material||Math.abs(prior.normal.dot(normal))<.85;

      }
    }
  }
  const visible=p=>Number.isFinite(sample(p));
  const lines=[...edges.values()].filter(({a,b,feature})=>{
    const mid=a.map((n,i)=>(n+b[i])/2);
    return feature&&Math.abs(mid[2]-sample(mid))<.04;
  });
  const center=project(shell.bounds.getCenter(v).toArray());
  const corners=[];
  for(const x of [shell.bounds.min.x,shell.bounds.max.x])
    for(const z of [shell.bounds.min.z,shell.bounds.max.z])
      corners.push(project([x,0,z]));
  const mask=document.createElement('canvas');
  mask.width=w;mask.height=h;
  const ctx=mask.getContext('2d'),pixels=ctx.createImageData(w,h);
  for(let i=0;i<depth.length;i++)if(Number.isFinite(depth[i]))pixels.data[4*i+3]=255;
  ctx.putImageData(pixels,0,0);
  const bounds={left:w,right:0,top:h,bottom:0};
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(Number.isFinite(depth[y*w+x])){
    bounds.left=Math.min(bounds.left,x);bounds.right=Math.max(bounds.right,x);
    bounds.top=Math.min(bounds.top,y);bounds.bottom=Math.max(bounds.bottom,y);
  }
  const rails=[];
  for(const z of [shell.bounds.min.z,0,shell.bounds.max.z])
    rails.push([project([shell.bounds.min.x,0,z]),project([shell.bounds.max.x,0,z])]);
  let latch=null;
  function snap(p){
    const candidates=[{p:[center[0],p[1]],name:'中心纵线'},{p:[p[0],center[1]],name:'中心横线'}];
    for(const [a,b] of rails)candidates.push({p:closest(p,a,b),name:'纵向基准'});
    for(const t of [.25,.75]){
      candidates.push({p:[(bounds.left+(bounds.right-bounds.left)*t)/factor,p[1]],name:'四分线'});
      candidates.push({p:[p[0],(bounds.top+(bounds.bottom-bounds.top)*t)/factor],name:'四分线'});
    }
    for(const {a,b} of lines){
      const near=closest(p,a,b);
      if(dist(near,p)<16&&visible(near))candidates.push({p:near,name:'车身棱线'});
      for(const end of [a,b])if(dist(p,end)<14)candidates.push({p:end.slice(0,2),name:'端点'});
    }
    for(let r=1;r<=10;r+=2){
      let found=false;
      for(let j=0;j<12;j++){
        const a=j*Math.PI/6,d=[Math.cos(a),Math.sin(a)],inside=p.map((n,i)=>n+r*d[i]);
        if(visible(inside)&&!visible(inside.map((n,i)=>n+3*d[i]))){
          candidates.push({p:inside,name:'车壳边缘'});found=true;break;
        }
      }
      if(found)break;
    }
    if(latch?.name){
      const retained=candidates.filter(c=>c.name===latch.name&&dist(c.p,latch.p)<14&&visible(c.p))
        .sort((a,b)=>dist(a.p,p)-dist(b.p,p))[0];
      if(retained&&dist(retained.p,p)<10)return latch=retained;
    }
    const best=candidates.filter(c=>visible(c.p)).sort((a,b)=>dist(a.p,p)-dist(b.p,p))[0];
    return latch=best&&dist(best.p,p)<7?best:{p,name:''};
  }
  function nearest(p){
    if(visible(p))return p;
    let best=null,d=Infinity;
    for(let y=0;y<h;y+=2)for(let x=0;x<w;x+=2){
      if(!Number.isFinite(depth[y*w+x]))continue;
      const a=[(x+.5)/factor,(y+.5)/factor],k=dist(p,a);
      if(k<d){best=a;d=k}
    }
    return best;
  }
  let reflected;
  function mirrorMask(poly,through){
    if(!reflected){
      reflected=[];
      for(let y=bounds.top;y<=bounds.bottom;y++)for(let x=bounds.left;x<=bounds.right;x++){
        const i=y*w+x,z=depth[i];
        if(!Number.isFinite(z))continue;
        v.set(...local([(x+.5)/factor,(y+.5)/factor]),z).applyQuaternion(q);v.z*=-1;
        const pos=project(v.toArray());
        const opposite=sample(pos);
        reflected.push([i,pos[0],pos[1],Number.isFinite(opposite)&&Math.abs(opposite-pos[2])<.04]);
      }
    }
    const layer=document.createElement('canvas');layer.width=w;layer.height=h;
    const context=layer.getContext('2d'),pix=context.createImageData(w,h);
    for(const [i,x,y,visible] of reflected){
      if(!through&&!visible)continue;
      let inside=false;
      for(let j=0,k=poly.length-1;j<poly.length;k=j++){
        const a=poly[j],b=poly[k];
        if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;
      }
      if(inside){const at=i*4;pix.data.set([255,176,98,80],at)}
    }
    context.putImageData(pix,0,0);return layer;
  }
  const axis=corners[2].map((n,i)=>n-corners[0][i]);
  return {mask,mirrorMask,width,height,scale,center,axis,nearest,snap,visible,plan:poly=>({
    path:poly.map(local),q:q.toArray().map(round)
  })};
}
