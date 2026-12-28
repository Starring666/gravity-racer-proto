import {Matrix4, Vector3} from 'three';

// Orthographic pressure model. X is forward, Y up, Z right. All meshes
// enter the same two depth buffers. Internal faces never earn extra load.
const W=144,H=88,S=32, P=24,L=128,B=108;
const area=.01/(S*S), planArea=.01/(P*P); // 1:10 model, square metres
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
function projection(w,h,scale,origin){
  const layer=()=>new Float32Array(w*h);
  return {w,h,scale,origin,left:w,right:-1,top:-1,bottom:h,near:layer().fill(-Infinity),far:layer().fill(Infinity),
    upper:layer(),lower:layer()};
}
function grid(){
  return [projection(W,H,S,S),projection(B,L,P,L/2)];
}
function raster(g,az,ay,ax,bz,by,bx,cz,cy,cx,plan){
  const u=bz-az,v=by-ay,r=cz-az,t=cy-ay,d=u*t-v*r;
  if(Math.abs(d)<1e-10)return;
  const dz=((bx-ax)*t-(cx-ax)*v)/d,dy=((cx-ax)*u-(bx-ax)*r)/d;
  // Front view stores nx². Plan view stores signed nx*ny, independent
  // of vertex winding (including negatively scaled mirrored panels).
  const pressure=(plan?-dy:1)/(1+dz*dz+dy*dy);
  const {w,h,scale,origin,near,far,upper,lower}=g;
  const left=Math.max(0,Math.ceil(Math.min(az,bz,cz)*scale+w/2-.5));
  const right=Math.min(w-1,Math.floor(Math.max(az,bz,cz)*scale+w/2-.5));
  if(right<left)return;
  const top=Math.min(h-1,Math.floor(Math.max(ay,by,cy)*scale+origin-.5));
  const bottom=Math.max(0,Math.ceil(Math.min(ay,by,cy)*scale+origin-.5));
  if(top<bottom)return;
  g.left=Math.min(g.left,left);g.right=Math.max(g.right,right);
  g.bottom=Math.min(g.bottom,bottom);g.top=Math.max(g.top,top);
  for(let j=bottom;j<=top;j++){
    const y=(j+.5-origin)/scale-ay;
    for(let i=left;i<=right;i++){
      const z=(i+.5-w/2)/scale-az;
      const a=(z*t-y*r)/d,b=(y*u-z*v)/d;
      if(a< -1e-7||b< -1e-7||a+b>1.0000001)continue;
      const n=j*w+i,x=ax+dz*z+dy*y;
      if(x>near[n]){near[n]=x;upper[n]=pressure}
      if(x<far[n]){far[n]=x;lower[n]=pressure}
    }
  }
}
const a=new Vector3(),b=new Vector3(),c=new Vector3();
// Compose chassis-local transforms without updating or inverting the
// render scene. One reusable matrix per depth, including mirrored nodes.
const stack=[];
function draw(g,o,pose,parent,depth=0){
  if(!o.visible||o.name==='CompoundBand')return;
  const m=stack[depth]??=new Matrix4();
  if(pose)m.compose(pose.pos,pose.rot,o.scale);
  else{
    if(o.matrixAutoUpdate)o.updateMatrix();
    if(parent)m.multiplyMatrices(parent,o.matrix);
    else m.copy(o.matrix);
  }
  if(o.isMesh){
    const p=o.geometry.attributes.position,index=o.geometry.index;
    for(let i=0;i<(index||p).count-2;i+=3){
      a.fromBufferAttribute(p,index?index.getX(i):i).applyMatrix4(m);
      b.fromBufferAttribute(p,index?index.getX(i+1):i+1).applyMatrix4(m);
      c.fromBufferAttribute(p,index?index.getX(i+2):i+2).applyMatrix4(m);
      raster(g[0],a.z,a.y,a.x,b.z,b.y,b.x,c.z,c.y,c.x,false);
      raster(g[1],a.z,a.x,a.y,b.z,b.x,b.y,c.z,c.x,c.y,true);
    }
  }
  for(const child of o.children)draw(g,child,null,m,depth+1);
}

// Each direction stores drag area, drag centre, signed normal load area
// and first moments, then the near-ground part and its moments separately.
export const STRIDE=10;
function step(depth,k,f){
  return Number.isFinite(depth[k])?Math.min(1,Math.abs(f-depth[k])*3):1;
}
function integrate([face,plan],ground){
  const data=new Float64Array(1+2*STRIDE);
  const {near,far,upper,lower}=face;
  for(let dir=0;dir<2;dir++){
    const off=1+dir*STRIDE,sign=dir?-1:1;
    const inlet=dir?far:near,nose=dir?lower:upper,tail=dir?upper:lower;
    let drag=0,x=0,y=0,z=0;
    for(let i=face.left;i<=face.right;i++){
      const lateral=(i+.5-W/2)/S;
      let bottom=true;
      for(let j=face.bottom;j<=face.top;j++){
        const k=j*W+i,f=inlet[k];
        if(!Number.isFinite(f))continue;
        const height=(j+.5-face.origin)/S;
        if(height<ground)continue;
        const edge=(step(inlet,k-1,f)+step(inlet,k+1,f)+step(inlet,k-W,f)+step(inlet,k+W,f))*.25;
        const gap=bottom?Math.min(1,(height-ground)/.24):0;
        const w=area*(.16+.61*nose[k]+.18*edge+.10*tail[k]+gap*.55);
        if(!dir)data[0]+=area;
        bottom=false;drag+=w;x+=w*f;y+=w*height;z+=w*lateral;
      }
    }
    let down=0,mx=0,mz=0,floor=0,fx=0,fz=0;
    for(let i=plan.left;i<=plan.right;i++){
      const lateral=(i+.5-B/2)/P;
      let run=0;
      for(let j=plan.bottom;j<=plan.top;j++){
        const row=dir?j:plan.top+plan.bottom-j,k=row*B+i;
        const top=plan.near[k],under=plan.far[k];
        if(top<ground){run=0;continue}
        const pos=(row+.5-L/2)/P,depth=top-under;
        const upperSlope=sign*plan.upper[k],lowerSlope=sign*plan.lower[k];
        // A thin section with parallel surfaces deflects flow on both
        // faces. Thick bodywork has partial recovery on the lee side.
        const thin=clamp((.20-depth)/.13,0,1);
        const height=(top+.5/S-ground);
        const wi=Math.floor(lateral*S+W/2),hj=Math.floor(top*S+face.origin);
        const upstream=inlet[hj*W+wi];
        const sheltered=Number.isFinite(upstream)&&sign*(upstream-pos)>.36;
        const exposure=sheltered ? .42 : 1;
        const slope=(upperSlope+lowerSlope)*.5;
        const foil=clamp(4.1*slope,-1.18,1.18);
        const body=.67*upperSlope+.29*lowerSlope;
        const cl=exposure*(body+(foil-body)*thin);
        const load=cl*planArea;
        down+=load;mx+=pos*load;mz+=lateral*load;
        // Finite-span lift costs energy, even with little frontal area.
        const induced=.10*cl*cl*planArea;
        drag+=induced;x+=induced*pos;y+=induced*top;z+=induced*lateral;
        // Only a continuous, open passage can sustain underfloor suction.
        // Pinching the passage shut or lifting off removes this term.
        const gap=under-ground;
        if(gap<=.003||gap>=.28||height<=.01){run=0;continue}
        run+=1/P;
        const channel=Math.min(1,run/.55)*Math.min(1,(gap-.003)/.045)*(1-gap/.28);
        const suction=planArea*channel*(.18+.65*Math.max(0,lowerSlope));
        floor+=suction;fx+=pos*suction;fz+=lateral*suction;
      }
    }
    data.set([drag,x/(drag||1),y/(drag||1),z/(drag||1),down,mx,mz,floor,fx,fz],off);
  }
  return data;
}

// Rasterize fixed geometry once per setup. Only new pose samples touch
// the scratch buffers. The steady-state lookup allocates no arrays.
export function makeAero({build,rig,panels=[],doors,paddles=[],ice,piston}){
  const joints=rig?.joints||[],axes=[],dynamic=[],fixed=[];
  const axis=(o,k,s)=>axes.push({o,k,s});
  for(const j of joints)axis(j,'q',j.slide ? .04 : Math.PI/24);
  if(doors)for(const p of doors.children)axis(p.rotation,'y',Math.PI/24);
  for(const {pivot} of paddles)axis(pivot.rotation,'y',Math.PI/24);
  if(ice)axis(ice.scale,'x',.125);
  if(piston)axis(piston.position,'x',.02);
  for(const {part,mesh} of panels){
    const node=part.sheet&&rig?.nodes.get(part.sheet.id+':'+part.mirror);
    if(node?.path.length)dynamic.push({node,mesh});
    else if(part.type==='spring_paddle')dynamic.push({mesh});
    else fixed.push(mesh);
  }
  const cache=new Map(),last=new Float64Array(axes.length);
  const coords=new Int32Array(axes.length),result=new Float64Array(1+2*STRIDE);
  let base,scratch,ground,dirty=true;
  const copy=(to,from)=>{
    for(let i=0;i<2;i++){
      for(const k of ['origin','left','right','top','bottom'])to[i][k]=from[i][k];
      for(const k of ['near','far','upper','lower'])to[i][k].set(from[i][k]);
    }
  };
  let flags=-1;
  function sample(){
    const key=flags+':'+coords.join(',');
    if(cache.has(key))return cache.get(key);

    for(let i=0;i<axes.length;i++){
      const {o,k,s}=axes[i];o[k]=coords[i]*s;
    }
    rig?.samplePose();
    const moving=dynamic.length||doors?.visible||ice?.visible||piston?.visible;
    if(moving){
      if(!scratch)scratch=grid();
      copy(scratch,base);
    }
    for(const {node,mesh} of dynamic)draw(scratch,mesh,node);
    if(doors?.visible&&doors.children.some(p=>p.rotation.y!==0))draw(scratch,doors);
    if(ice?.visible&&ice.scale.x>0){
      ice.scale.setScalar(ice.scale.x);
      draw(scratch,ice);
    }
    if(piston?.visible)draw(scratch,piston);
    const data=integrate(moving?scratch:base,ground);
    if(cache.size>=64)cache.delete(cache.keys().next().value);
    cache.set(key,data);
    return data;
  }
  function reset(){
    dirty=true;cache.clear();base=grid();
    // Align the front pixels to the belt. Translating an imported car
    // and its wheels up together must leave the silhouette unchanged.
    ground=build(root=>draw(base,root),floor=>{base[0].origin=-floor*S});
    for(const mesh of fixed)draw(base,mesh);
  }
  function read(){
    if(!base)reset();
    const visible=(ice?.visible?1:0)+(piston?.visible?2:0);
    if(!dirty&&flags===visible){
      let same=true;
      for(let i=0;i<axes.length;i++){
        const {o,k}=axes[i];
        if(last[i]!==o[k]){same=false;break}
      }
      if(same)return result;
    }
    dirty=false;flags=visible;
    const order=[];
    for(let i=0;i<axes.length;i++){
      const {o,k,s}=axes[i],q=(last[i]=o[k])/s;
      coords[i]=Math.floor(q);
      const f=q-coords[i];
      if(f>=1-1e-6)coords[i]++;
      else if(f>1e-6)order.push({i,f});
    }
    order.sort((a,b)=>b.f-a.f);
    // Bound misses for rigs with many independently moving degrees of
    // freedom. Synchronized panels always share one interpolation step.
    if(order.length>4){
      for(const item of order)item.f=Math.round(item.f*4)/4;
    }
    try{
      let prev=sample();
      result.set(prev);
      for(let i=0;i<order.length;){
        const f=order[i].f;
        if(!f)break;
        do{coords[order[i++].i]++}while(i<order.length&&f-order[i].f<1e-6);
        const next=sample();
        for(let k=0;k<result.length;k++)result[k]+=f*(next[k]-prev[k]);
        prev=next;
      }
    }finally{
      for(let i=0;i<axes.length;i++){
        const {o,k}=axes[i];o[k]=last[i];
      }
      if(ice)ice.scale.setScalar(ice.scale.x);
      rig?.samplePose();
    }
    return result;
  }
  return {read,reset};
}
