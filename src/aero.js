import {Vector3 as V,Vector2,ShapeUtils,Matrix4} from 'three';
import {probes} from './undertray.js?v=227';

// Orthographic pressure estimate in chassis space (+X forward). One first
// and last surface per ray. Simulation lengths use a 1:10 display scale.
const W=160,H=96,S=32,N=W*H,cell=.01/S**2;
function grid(){
  return {front:new Float32Array(N).fill(-Infinity),back:new Float32Array(N).fill(Infinity),
    slope:new Float32Array(N),tail:new Float32Array(N),owner:new Int16Array(N),exit:new Int16Array(N)};
}
function triangle(g,a,b,c,id){
  const u=b.z-a.z,v=b.y-a.y,r=c.z-a.z,t=c.y-a.y,d=u*t-v*r;
  if(Math.abs(d)<1e-9)return;
  const dz=((b.x-a.x)*t-(c.x-a.x)*v)/d,dy=((c.x-a.x)*u-(b.x-a.x)*r)/d;
  const pressure=1/(1+dz*dz+dy*dy);
  const left=Math.max(0,Math.ceil(Math.min(a.z,b.z,c.z)*S+W/2-.5));
  const right=Math.min(W-1,Math.floor(Math.max(a.z,b.z,c.z)*S+W/2-.5));
  const top=Math.min(H-1,Math.floor(Math.max(a.y,b.y,c.y)*S+S-.5));
  for(let j=Math.max(0,Math.ceil(Math.min(a.y,b.y,c.y)*S+S-.5));j<=top;j++){
    const y=(j+.5)/S-1-a.y;
    for(let i=left;i<=right;i++){
      const z=(i+.5-W/2)/S-a.z;
      const h=(z*t-y*r)/d,k=(y*u-z*v)/d;
      if(h< -1e-7||k< -1e-7||h+k>1.0000001)continue;
      const n=j*W+i,x=a.x+dz*z+dy*y;
      if(x>g.front[n]){g.front[n]=x;g.slope[n]=pressure;g.owner[n]=id}
      if(x<g.back[n]){g.back[n]=x;g.tail[n]=pressure;g.exit[n]=id}
    }
  }
}
function mesh(g,root,inv,id){
  root.updateWorldMatrix(true,true);
  const a=new V(),b=new V(),c=new V(),m=new Matrix4();
  root.traverseVisible(o=>{
    if(!o.isMesh)return;
    m.multiplyMatrices(inv,o.matrixWorld);
    const p=o.geometry.attributes.position,index=o.geometry.index;
    const point=(v,i)=>v.fromBufferAttribute(p,index?index.getX(i):i).applyMatrix4(m);
    for(let i=0;i<(index||p).count-2;i+=3)triangle(g,point(a,i),point(b,i+1),point(c,i+2),id);
  });
}
export function bodyGrid(root){
  const g=grid();
  root.updateWorldMatrix(true,false);
  mesh(g,root,root.matrixWorld.clone().invert(),0);
  return g;
}
function plate(part,rig){
  const p=part.sheet,node=rig?.nodes.get(p.id+':'+part.mirror);
  const points=probes(part),vertices=points.map(v=>v.clone());
  const triangles=[];
  for(const face of ShapeUtils.triangulateShape(p.points.map(x=>new Vector2(...x)),[])){
    for(const h of [0,1])triangles.push(face.map(i=>2*i+h));
  }
  for(let i=0;i<points.length;i+=2){
    const j=(i+2)%points.length;
    triangles.push([i,j,i+1],[j,j+1,i+1]);
  }
  const normal=new V(...part.n);
  if(part.mirror)normal.z*=-1;
  return (g,id)=>{
    if(node)points.forEach((v,i)=>vertices[i].copy(v).applyQuaternion(node.rot).add(node.pos));
    for(const [a,b,c] of triangles)triangle(g,vertices[a],vertices[b],vertices[c],id);
    const n=node?node.n.clone().applyQuaternion(node.rot):normal;
    const area=node?.area??part.area;
    return {lift:.012*area*n.x*n.y,projected:area*Math.abs(n.x)};
  };
}
function integrate(g,ground,panels){
  const seen=new Float32Array(panels.length+1);
  let cells=0,drag=0,y=0,z=0,x=0;
  const step=(f,l)=>Number.isFinite(g.front[l])?Math.min(1,Math.abs(f-g.front[l])*3):1;
  for(let i=0;i<W;i++){
    let bottom=true;
    for(let j=0;j<H;j++){
      const k=j*W+i,f=g.front[k];
      if(!Number.isFinite(f))continue;
      const h=(j+.5)/S-1;
      if(h<ground)continue;
      const edge=(step(f,k-1)+step(f,k+1)+step(f,k-W)+step(f,k+W))*.25;
      const gap=bottom?Math.min(1,(h-ground)/.24):0;
      // Pressure, abrupt steps, blunt wake and air admitted under the nose.
      const w=.22+.44*g.slope[k]+.18*edge+.09*g.tail[k]+gap*.85;
      bottom=false;cells++;
      drag+=w;x+=w*f;y+=w*h;z+=w*(i+.5-W/2)/S;
      seen[g.owner[k]]++;
      if(g.exit[k]!==g.owner[k])seen[g.exit[k]]+=.32;
    }
  }
  const loads=panels.map(({lift,projected},i)=>lift*Math.min(1,seen[i+1]/Math.max(1,projected*S*S)));
  return [cells*cell,drag*cell,x/(drag||1),y/(drag||1),z/(drag||1),...loads];
}

// Cache joint-space samples. Interpolate over a simplex so n independent
// controls need at most n+1 samples, including synchronized mirrored pairs.
export function makeAero(base,root,parts,rig,extras,doors,angles,importedGrid=null){
  const g=grid(),cache=new Map(),inv=new Matrix4();
  const draws=parts.map(p=>p.sheet?plate(p,rig):(g,id)=>{
    const obj=extras.get(p);
    if(obj)mesh(g,obj,inv,id);
    return {lift:p.downforceCoef||0,projected:(p.span||0)*(p.chord||0)*Math.abs(Math.sin((p.aoaDeg||0)*Math.PI/180))};
  });
  const joints=rig?.joints||[];
  const axes=[...joints.map(j=>[j,'q',j.slide ? .04 : Math.PI/24]),...angles.map(o=>[o.rotation,'y',Math.PI/24])];
  let last=null,result,setup,ground,show;
  // Common case: a mirrored pair driven by a single actuator.
  // Warm its first samples while fitting the car, outside the race tick.
  const warm=joints.length>0&&joints.every(j=>j.motor?.id&&j.motor.id===joints[0].motor.id);
  function sample(coords){
    const key=coords.join(',');
    if(cache.has(key))return cache.get(key);
    axes.forEach(([o,k,s],i)=>o[k]=coords[i]*s);
    rig?.samplePose();
    for(const k in base)g[k].set(base[k]);
    if(extras.size||show){
      root.updateWorldMatrix(true,false);
      inv.copy(root.matrixWorld).invert();
      // The retracted assembly is inside the shell. Base this decision on
      // the sampled angle, independent of the current rendered frame.
      if(show&&doors.children.some(p=>p.rotation.y!==0))mesh(g,doors,inv,0);
    }
    const data=integrate(g,ground,draws.map((draw,i)=>draw(g,i+1)));
    if(cache.size>=64)cache.delete(cache.keys().next().value);
    cache.set(key,data);
    return data;
  }
  const shell=base;
  if(!importedGrid)base=grid();
  return function read(sizes,anchors,craft,spec,open){
    if(show!==open){show=open;cache.clear();last=null}
    if(setup!==sizes){
      setup=sizes;cache.clear();last=null;
      if(importedGrid){
        // The source mesh already contains tyres. Do not add a second,
        // rectangular set of wheels on top of the measured geometry.
        ground=-(spec.radius+spec.restLen*.65);
        base=importedGrid(ground);
      }else{
        for(const k in base)base[k].set(shell[k]);
        ground=Infinity;
        anchors.forEach((v,i)=>{
          const {radius,half}=sizes[i],r=radius*(craft?.[i].diameterScale??1),w=half*(craft?.[i].treadWidth??1);
          const y=v.y-spec.restLen*.65+radius-spec.radius;
          ground=Math.min(ground,y-r);
          for(const x of [v.x+r,v.x-r]){
            const a=new V(x,y-r,v.z-w),b=new V(x,y+r,v.z-w),c=new V(x,y+r,v.z+w),d=new V(x,y-r,v.z+w);
            triangle(base,a,b,c,0);triangle(base,a,c,d,0);
          }
        });
      }
    }
    if(!last&&warm){
      const saved=axes.map(([o,k])=>o[k]),coords=axes.map(()=>0);
      for(let i=0;i<=Math.min(12,Math.ceil(Math.abs(joints[0].motor.extent)/axes[0][2]));i++){
        joints.forEach((j,k)=>coords[k]=Math.sign(j.motor.extent)*i);
        sample(coords);
      }
      axes.forEach(([o,k],i)=>o[k]=saved[i]);
      rig.samplePose();
    }
    if(last&&axes.every(([o,k],i)=>last[i]===o[k]))return result;
    last=axes.map(([o,k])=>o[k]);
    const q=axes.map(([, ,s],i)=>last[i]/s),coords=q.map(Math.floor);
    const order=q.map((v,i)=>({i,f:v-coords[i]})).filter(a=>a.f>1e-7).sort((a,b)=>b.f-a.f);
    try{
      result=sample(coords).slice();
      let prev=result.slice();
      for(let i=0;i<order.length;){
        const f=order[i].f;
        do{coords[order[i++].i]++}while(i<order.length&&f-order[i].f<1e-7);
        const next=sample(coords);
        for(let k=0;k<result.length;k++)result[k]+=f*(next[k]-prev[k]);
        prev=next;
      }
    }finally{
      axes.forEach(([o,k],i)=>o[k]=last[i]);
      rig?.samplePose();
    }
    return result;
  };
}
