import * as THREE from 'three';
import {prepareShell,splitShell,addGeometry,disposeCutGeometry,inLoop} from './shellCut.js?v=265';

const length=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const vertKey=p=>Math.round(p[0]*1e4)+'/'+Math.round(p[1]*1e4)+'/'+Math.round(p[2]*1e4);
const dot3=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub3=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const add3=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const scale3=(a,k)=>[a[0]*k,a[1]*k,a[2]*k];
const cross3=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm3=v=>{const l=Math.hypot(v[0],v[1],v[2])||1;return [v[0]/l,v[1]/l,v[2]/l]};

function triGeom(pts){
  const a=pts[0],b=pts[1],c=pts[2];
  const cr=cross3(sub3(b,a),sub3(c,a));
  const len=Math.hypot(cr[0],cr[1],cr[2]);
  return {normal:len>1e-10?[cr[0]/len,cr[1]/len,cr[2]/len]:[0,1,0],area:len*.5};
}

// Split convex triangle cells by a finite or infinite 3D plane {n:[nx,ny,nz], w, span?}
function partitionTris(tris,plane){
  const {n,w,span}=plane;
  const out=[];
  for(const t of tris){
    if(span&&!span(t.points)){out.push(t);continue}
    const pts=t.points;
    const d0=dot3(n,pts[0])+w, d1=dot3(n,pts[1])+w, d2=dot3(n,pts[2])+w;
    if(Math.min(d0,d1,d2)>=-1e-7||Math.max(d0,d1,d2)<=1e-7){out.push(t);continue}
    const d=[d0,d1,d2], pos=[], neg=[];
    for(let i=0;i<3;i++){
      const j=(i+1)%3, vi=pts[i], vj=pts[j];
      if(d[i]>=0)pos.push(vi);
      if(d[i]<=0)neg.push(vi);
      if(d[i]*d[j]<0){
        const u=d[i]/(d[i]-d[j]);
        const h=vi.map((v,k)=>v+u*(vj[k]-v));
        pos.push(h);neg.push(h);
      }
    }
    for(const poly of [pos,neg]){
      for(let k=1;k+1<poly.length;k++){
        const tp=[poly[0],poly[k],poly[k+1]];
        const g=triGeom(tp);
        if(g.area>1e-9)out.push({source:t.source,points:tp,normal:g.normal,area:g.area});
      }
    }
  }
  return out;
}

// Build an orthonormal 3D frame (U, V, N) from a unit normal N
function basisFromNormal(N){
  const ref=Math.abs(N[1])<.9?[0,1,0]:[1,0,0];
  const U=norm3(cross3(ref,N));
  const V=norm3(cross3(N,U));
  return {U,V,N};
}

// Classify & cut ANY multi-part car shell (including separate wings, glass, louvers & T-junctions!)
// using either:
//  1) An OPEN cross-body cut (2+ points spanning across the car -> cleanly slices off tail/nose/side!)
//  2) A CLOSED 3D surface loop (3+ points -> cleanly cuts roof/hood/door/patch OR wraps around an end!)
function sliceShellByPlan(baseFaces,bounds,loopPts,loopNormals,open,flip=false){
  if(!loopPts||loopPts.length<(open?2:3))return null;
  const shellCenter=bounds.getCenter(new THREE.Vector3()).toArray();
  const shellSize=bounds.getSize(new THREE.Vector3()).toArray();

  if(open){
    // OPEN CROSS-BODY CUT: Build a continuous ribbon of vertical/normal-aligned cutting planes
    // through each consecutive segment of the open geodesic path, extending cleanly past both ends!
    // First compute average outward normal of the open stroke so we know the "cut plane" orientation.
    let nAvg=[0,0,0];
    for(const n of loopNormals)nAvg=add3(nAvg,n);
    const nLen=Math.hypot(nAvg[0],nAvg[1],nAvg[2]);
    // For a cut arching left-to-right over the roof/rear, nAvg points roughly UP (+Y).
    const cutUp=nLen>.15?scale3(nAvg,1/nLen):[0,1,0];
    const start=loopPts[0], end=loopPts.at(-1);
    const chord=sub3(end,start);
    const chordLen=Math.hypot(chord[0],chord[1],chord[2]);
    if(chordLen<.05)return null;

    // Build clean planar / multi-segment extruded cut sheet along the open path!
    // Project every triangle into the (along-chord, across-cut) 2D plane perpendicular to cutUp.
    const tangent=norm3(sub3(chord,scale3(cutUp,dot3(chord,cutUp))));
    const across=norm3(cross3(cutUp,tangent));
    // Project polyline into 2D (t = along tangent, s = along across)
    const poly2=loopPts.map(p=>[dot3(p,tangent),dot3(p,across)]);
    // Ensure poly2 is ordered by increasing t so we can partition smoothly
    if(poly2[0][0]>poly2.at(-1)[0])poly2.reverse();

    // Slice triangles by each segment's plane (extruded along cutUp)
    let tris=baseFaces;
    for(let i=0;i+1<poly2.length;i++){
      const [t0,s0]=poly2[i], [t1,s1]=poly2[i+1];
      const dt=t1-t0, ds=s1-s0, l=Math.hypot(dt,ds);
      if(l<1e-5)continue;
      const nx=-ds/l, ns=dt/l;
      const n3=add3(scale3(tangent,nx),scale3(across,ns));
      const w=-(nx*t0+ns*s0);
      const isFirst=i===0, isLast=i===poly2.length-2;
      const tMin=Math.min(t0,t1)-1e-5, tMax=Math.max(t0,t1)+1e-5;
      const span=(isFirst&&isLast)?null:pts=>{
        const ts=pts.map(p=>dot3(p,tangent));
        const mn=Math.min(...ts), mx=Math.max(...ts);
        if(!isFirst&&mx<tMin)return false;
        if(!isLast&&mn>tMax)return false;
        return true;
      };
      tris=partitionTris(tris,{n:n3,w,span});
    }

    // Classify every resulting triangle: which side of the piecewise cut line is its centroid on?
    function cutSAt(tVal){
      if(tVal<=poly2[0][0])return poly2[0][1];
      if(tVal>=poly2.at(-1)[0])return poly2.at(-1)[1];
      for(let i=0;i+1<poly2.length;i++){
        const [t0,s0]=poly2[i],[t1,s1]=poly2[i+1];
        if((tVal>=t0&&tVal<=t1)||(tVal>=t1&&tVal<=t0)){
          const u=Math.abs(t1-t0)<1e-6?.5:(tVal-t0)/(t1-t0);
          return s0+u*(s1-s0);
        }
      }
      return poly2[0][1];
    }

    const sideA=[], sideB=[];
    let areaA=0, areaB=0;
    for(const t of tris){
      const c=[(t.points[0][0]+t.points[1][0]+t.points[2][0])/3,
               (t.points[0][1]+t.points[1][1]+t.points[2][1])/3,
               (t.points[0][2]+t.points[1][2]+t.points[2][2])/3];
      const ct=dot3(c,tangent), cs=dot3(c,across);
      if(cs>=cutSAt(ct)){sideA.push(t);areaA+=t.area}
      else {sideB.push(t);areaB+=t.area}
    }
    if(areaA<1e-5||areaB<1e-5)return null;
    const smallerIsA=areaA<=areaB;
    const takeA=flip?!smallerIsA:smallerIsA;
    return {cutTris:takeA?sideA:sideB, keptTris:takeA?sideB:sideA};
  }

  // CLOSED 3D SURFACE LOOP CUT (roof cutout, hood vent, door panel, OR wrap-around loop!):
  // 1) Compute loop centroid & robust outward surface normal (blend vertex normals + Newell loop normal).
  const loopCenter=[0,0,0];
  for(const p of loopPts){loopCenter[0]+=p[0];loopCenter[1]+=p[1];loopCenter[2]+=p[2]}
  loopCenter[0]/=loopPts.length;loopCenter[1]/=loopPts.length;loopCenter[2]/=loopPts.length;

  let nSum=[0,0,0];
  for(const n of loopNormals)nSum=add3(nSum,n);
  // Newell polygon normal for the 3D loop itself
  const newell=[0,0,0];
  for(let i=0;i<loopPts.length;i++){
    const a=loopPts[i], b=loopPts[(i+1)%loopPts.length];
    newell[0]+=(a[1]-b[1])*(a[2]+b[2]);
    newell[1]+=(a[2]-b[2])*(a[0]+b[0]);
    newell[2]+=(a[0]-b[0])*(a[1]+b[1]);
  }
  const outward=sub3(loopCenter,shellCenter);
  let N=Math.hypot(nSum[0],nSum[1],nSum[2])>.15?norm3(nSum):norm3(newell);
  if(Math.hypot(outward[0],outward[1],outward[2])>.02&&dot3(N,outward)<0)N=scale3(N,-1);

  const {U,V}=basisFromNormal(N);
  const poly2=loopPts.map(p=>[dot3(p,U),dot3(p,V)]);
  const loopD=loopPts.map(p=>dot3(p,N));
  const minD=Math.min(...loopD), maxD=Math.max(...loopD);
  // Check whether this is a local skin cutout (on one side of car, e.g. roof/hood) vs a full wrap-around loop!
  const normalSpread=loopNormals.reduce((m,n)=>Math.min(m,dot3(n,N)),1);
  const depthCutoff=normalSpread>-.15?(minD-.12):(-Infinity);

  // 2) Partition every triangle by every finite edge wall of the 3D loop prism!
  let tris=baseFaces;
  for(let i=0;i<poly2.length;i++){
    const [x0,y0]=poly2[i], [x1,y1]=poly2[(i+1)%poly2.length];
    const dx=x1-x0, dy=y1-y0, len=Math.hypot(dx,dy);
    if(len<1e-6)continue;
    const ux=dx/len, uy=dy/len;
    const nx=-uy, ny=ux;
    const n3=add3(scale3(U,nx),scale3(V,ny));
    const w=-(nx*x0+ny*y0);
    const along3=add3(scale3(U,ux),scale3(V,uy));
    const startA=ux*x0+uy*y0;
    const span=pts=>{
      let lo=Infinity, hi=-Infinity;
      for(const p of pts){const a=dot3(along3,p);if(a<lo)lo=a;if(a>hi)hi=a}
      return hi>=startA-1e-6&&lo<=startA+len+1e-6;
    };
    tris=partitionTris(tris,{n:n3,w,span});
  }

  // 3) Classify each cleanly sliced triangle as inside vs outside the cutout!
  const cutTris=[], keptTris=[];
  let cutArea=0, keptArea=0;
  for(const t of tris){
    const c=[(t.points[0][0]+t.points[1][0]+t.points[2][0])/3,
             (t.points[0][1]+t.points[1][1]+t.points[2][1])/3,
             (t.points[0][2]+t.points[1][2]+t.points[2][2])/3];
    const u=dot3(c,U), v=dot3(c,V), d=dot3(c,N);
    const onThisSide=d>=depthCutoff&&(normalSpread<-.15||dot3(t.normal,N)>-.45);
    const inside=inLoop(poly2,u,v)&&onThisSide;
    const take=flip?!inside:inside;
    if(take){cutTris.push(t);cutArea+=t.area}
    else {keptTris.push(t);keptArea+=t.area}
  }
  if(cutArea<1e-5||keptArea<1e-5)return null;
  return {cutTris,keptTris};
}

function trisToGroup(tris){
  const group=new THREE.Group(), buffers=new Map();
  for(const t of tris){
    if(!buffers.has(t.source))buffers.set(t.source,[]);
    buffers.get(t.source).push(...t.points);
  }
  for(const [s,data] of buffers)addGeometry(group,data,s.material,s.mesh);
  return group;
}

// Build a proximity-bridged surface graph across ALL sub-meshes of the car shell
// (bridges tiny panel/glass/wing seams so geodesic shortest paths flow freely everywhere!)
export function surfaceGraph(shell){
  const nodes=[],links=[],faces=[],baseFaces=[],lookup=new Map(),nodeNormals=[];
  const triCount=Math.max(1,shell.sources.reduce((sum,s)=>sum+(s.end-s.start)/3,0));
  const steps=Math.max(1,Math.min(10,Math.floor(Math.sqrt(36000/triCount))));

  function vertex(p){
    const k=vertKey(p);
    if(!lookup.has(k)){
      lookup.set(k,nodes.length);
      nodes.push(p.slice(0,3));
      links.push(new Map());
      nodeNormals.push([0,0,0]);
    }
    return lookup.get(k);
  }
  function addFace(source,points){
    const ids=points.map(v=>v.id);
    if(new Set(ids).size<3)return;
    const g=triGeom(points.map(p=>nodes[p.id]));
    if(g.area<1e-10)return;
    for(let i=0;i<3;i++){
      const a=ids[i], b=ids[(i+1)%3];
      const d=length(nodes[a],nodes[b]);
      if(!links[a].has(b)||d<links[a].get(b)){links[a].set(b,d);links[b].set(a,d)}
      nodeNormals[a][0]+=g.normal[0]*g.area;
      nodeNormals[a][1]+=g.normal[1]*g.area;
      nodeNormals[a][2]+=g.normal[2]*g.area;
    }
    faces.push({source,points:points.map(p=>p.v),ids,area:g.area,normal:g.normal});
  }

  for(const source of shell.sources)for(let i=source.start;i+2<source.end;i+=3){
    const [a,b,c]=[0,1,2].map(j=>source.vertices[source.indices?.[i+j]??i+j]);
    const g0=triGeom([a,b,c]);
    if(g0.area>1e-10)baseFaces.push({source,points:[a,b,c],normal:g0.normal,area:g0.area});
    const rows=[];
    for(let j=0;j<=steps;j++){
      const row=[];
      for(let k=0;k<=steps-j;k++){
        const v=a.map((n,h)=>n+((b[h]-n)*j+(c[h]-n)*k)/steps);
        row.push({id:vertex(v),v});
      }
      rows.push(row);
    }
    for(let j=0;j<steps;j++)for(let k=0;k<steps-j;k++){
      addFace(source,[rows[j][k],rows[j+1][k],rows[j][k+1]]);
      if(k+1<steps-j)addFace(source,[rows[j+1][k],rows[j+1][k+1],rows[j][k+1]]);
    }
  }
  for(let i=0;i<nodeNormals.length;i++)nodeNormals[i]=norm3(nodeNormals[i]);

  // Bridge disconnected sub-meshes (separate wings, windshields, louvers, lights)
  // via a lightweight 3D spatial hash so A* shortest path NEVER gets stuck at a seam!
  const comp=new Int32Array(nodes.length).fill(-1);
  let numComps=0;
  for(let i=0;i<nodes.length;i++)if(comp[i]<0){
    const q=[i];comp[i]=numComps;
    for(let k=0;k<q.length;k++)for(const nb of links[q[k]].keys())if(comp[nb]<0){comp[nb]=numComps;q.push(nb)}
    numComps++;
  }
  if(numComps>1){
    const cell=.10, grid=new Map();
    const gKey=(x,y,z)=>x+','+y+','+z;
    for(let i=0;i<nodes.length;i++){
      const p=nodes[i];
      const k=gKey(Math.floor(p[0]/cell),Math.floor(p[1]/cell),Math.floor(p[2]/cell));
      if(!grid.has(k))grid.set(k,[]);
      grid.get(k).push(i);
    }
    for(let i=0;i<nodes.length;i++){
      const p=nodes[i], cx=Math.floor(p[0]/cell), cy=Math.floor(p[1]/cell), cz=Math.floor(p[2]/cell);
      for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(let dz=-1;dz<=1;dz++){
        const list=grid.get(gKey(cx+dx,cy+dy,cz+dz));
        if(!list)continue;
        for(const j of list){
          if(j<=i||comp[j]===comp[i])continue;
          const d=length(p,nodes[j]);
          if(d<.11){links[i].set(j,d*1.05);links[j].set(i,d*1.05)}
        }
      }
    }
  }

  function nearest(p){
    let best=-1,min=Infinity;
    for(let i=0;i<nodes.length;i++){
      const n=nodes[i],d=(n[0]-p[0])**2+(n[1]-p[1])**2+(n[2]-p[2])**2;
      if(d<min){min=d;best=i}
    }
    return best;
  }

  const routes=new Map();
  function route(start,end){
    if(start===end)return [start];
    const cache=start+'/'+end;
    if(routes.has(cache))return routes.get(cache);
    const costs=new Map([[start,0]]),prev=new Map(),heap=[];
    function push(entry){
      let i=heap.length;heap.push(entry);
      while(i){const p=(i-1)>>1;if(heap[p][0]<=entry[0])break;heap[i]=heap[p];i=p}
      heap[i]=entry;
    }
    function pop(){
      const first=heap[0],last=heap.pop();
      if(heap.length){
        let i=0;while(i*2+1<heap.length){
          let j=i*2+1;if(j+1<heap.length&&heap[j+1][0]<heap[j][0])j++;
          if(heap[j][0]>=last[0])break;heap[i]=heap[j];i=j;
        }heap[i]=last;
      }return first;
    }
    push([0,start,0]);
    while(heap.length){
      const [,a,c]=pop();if(costs.get(a)!==c)continue;
      if(a===end){
        const path=[end];while(path.at(-1)!==start)path.push(prev.get(path.at(-1)));
        path.reverse();if(routes.size>768)routes.clear();routes.set(cache,path);return path;
      }
      for(const [b,d] of links[a])if(c+d<(costs.get(b)??Infinity)){
        costs.set(b,c+d);prev.set(b,a);push([c+d+length(nodes[b],nodes[end]),b,c+d]);
      }
    }
    // Even if two completely floating parts have a wider gap, connect directly so cutting never dead-ends!
    const direct=[start,end];
    routes.set(cache,direct);
    return direct;
  }

  // Smooth zig-zag mesh edges into crisp surface-hugging 3D geodesic polylines!
  function smoothSegment(path){
    if(!path||path.length<2)return [];
    const pts=path.map(id=>nodes[id].slice());
    const norms=path.map(id=>nodeNormals[id].slice());
    // Step 1: Light Laplacian relaxation along surface (removes diagonal mesh stair-steps!)
    for(let iter=0;iter<3;iter++){
      const next=pts.map(p=>p.slice());
      for(let i=1;i<pts.length-1;i++){
        // Only relax strongly when neighboring surface normals are similar (flat/smooth panel)
        const nDot=dot3(norms[i-1],norms[i+1]);
        const w=nDot>.85?.45:.18;
        const mid=[(pts[i-1][0]+pts[i+1][0])*.5,(pts[i-1][1]+pts[i+1][1])*.5,(pts[i-1][2]+pts[i+1][2])*.5];
        const delta=sub3(mid,pts[i]);
        // Project movement onto local tangent plane so line NEVER sinks into curved body!
        const dn=dot3(delta,norms[i]);
        next[i]=[
          pts[i][0]+(delta[0]-norms[i][0]*dn)*w,
          pts[i][1]+(delta[1]-norms[i][1]*dn)*w,
          pts[i][2]+(delta[2]-norms[i][2]*dn)*w,
        ];
      }
      for(let i=1;i<pts.length-1;i++)pts[i]=next[i];
    }
    // Step 2: Normal-safe 3D Douglas-Peucker (laser-straight sideways, NEVER dips below convex panels!)
    const keep=[0,pts.length-1];
    function dp(i0,i1){
      const a=pts[i0], b=pts[i1], ab=sub3(b,a), lSq=dot3(ab,ab)||1e-12;
      let worst=-1, maxScore=0;
      for(let i=i0+1;i<i1;i++){
        const ap=sub3(pts[i],a), t=Math.max(0,Math.min(1,dot3(ap,ab)/lSq));
        const off=[ap[0]-ab[0]*t,ap[1]-ab[1]*t,ap[2]-ab[2]*t];
        const dN=Math.abs(dot3(off,norms[i]));
        const dTotal=Math.hypot(off[0],off[1],off[2]);
        const bend=1-Math.max(0,dot3(norms[i],norms[i0]));
        const score=Math.max(dN/.0055, dTotal/(bend>.12?.014:.042));
        if(score>maxScore){maxScore=score;worst=i}
      }
      if(worst>i0&&worst<i1&&maxScore>1){
        keep.push(worst);dp(i0,worst);dp(worst,i1);
      }
    }
    dp(0,pts.length-1);
    keep.sort((a,b)=>a-b);
    const out=[];
    for(let i=0;i+1<keep.length;i++){
      const ia=keep[i], ib=keep[i+1];
      const n=norm3(add3(norms[ia],norms[ib]));
      out.push({a:pts[ia],b:pts[ib],normal:n});
    }
    return out;
  }

  function outline(ids,closed){
    const paths=[];
    if(!ids?.length)return paths;
    const nSeg=closed?ids.length:ids.length-1;
    for(let i=0;i<nSeg;i++){
      const path=route(ids[i],ids[(i+1)%ids.length]);
      if(!path)return null;
      paths.push(path);
    }
    return paths;
  }

  function smoothPaths(paths){
    return (paths||[]).map((p,edgeIndex)=>smoothSegment(p).map(s=>({...s,edgeIndex})));
  }

  // Detect whether an open chain spans from one outer side of the car to the opposite outer side
  // (e.g. left rear fender -> across rear deck -> right rear fender, OR across front hood!)
  const spanSize=shell.bounds.getSize(new THREE.Vector3());
  const bMin=shell.bounds.min, bMax=shell.bounds.max;
  function spansAcrossCar(ids){
    if(!ids||ids.length<2)return false;
    const a=nodes[ids[0]], b=nodes[ids.at(-1)];
    const nearLeft=p=>Math.abs(p[2]-bMin.z)<.24;
    const nearRight=p=>Math.abs(p[2]-bMax.z)<.24;
    const nearFront=p=>Math.abs(p[0]-bMax.x)<.24;
    const nearRear=p=>Math.abs(p[0]-bMin.x)<.24;
    const nearBottom=p=>Math.abs(p[1]-bMin.y)<.22;
    // Across width (left <-> right -> cuts rear tail or front nose!)
    if((nearLeft(a)&&nearRight(b))||(nearRight(a)&&nearLeft(b)))return true;
    // Across length (front <-> rear -> cuts left or right side!)
    if((nearFront(a)&&nearRear(b))||(nearRear(a)&&nearFront(b)))return true;
    // Corner-to-side (e.g. rear bumper corner to side skirt)
    if((nearRear(a)||nearFront(a))&&(nearLeft(b)||nearRight(b))&&length(a,b)>.42)return true;
    if((nearRear(b)||nearFront(b))&&(nearLeft(a)||nearRight(a))&&length(a,b)>.42)return true;
    // Both endpoints touch the lower rocker rim and arch over the body!
    if(nearBottom(a)&&nearBottom(b)&&length(a,b)>spanSize.z*.58)return true;
    return false;
  }
  function canOpenSlice(ids){
    if(!ids||ids.length<2)return false;
    if(spansAcrossCar(ids))return true;
    const a=nodes[ids[0]], b=nodes[ids.at(-1)];
    return Math.abs(a[2]-b[2])>spanSize.z*.45||Math.abs(a[0]-b[0])>spanSize.x*.35;
  }

  function cutPart(ids,open,flip=false,remainingTris=baseFaces){
    const paths=outline(ids,!open);
    if(!paths?.length)return null;
    const segsByEdge=smoothPaths(paths);
    const orderedPts=[], orderedNorms=[];
    for(const segs of segsByEdge){
      for(const s of segs){
        if(!orderedPts.length||length(orderedPts.at(-1),s.a)>1e-5){
          orderedPts.push(s.a);orderedNorms.push(s.normal);
        }
      }
    }
    if(open&&segsByEdge.length){
      const lastSeg=segsByEdge.at(-1).at(-1);
      if(lastSeg){orderedPts.push(lastSeg.b);orderedNorms.push(lastSeg.normal)}
    }
    const res=sliceShellByPlan(remainingTris,shell.bounds,orderedPts,orderedNorms,open,flip);
    if(!res)return null;
    const direction=new THREE.Box3();
    for(const t of res.cutTris)for(const p of t.points)direction.expandByPoint(new THREE.Vector3(p[0],p[1],p[2]));
    const center=direction.getCenter(new THREE.Vector3());
    const dir=center.clone().sub(shell.bounds.getCenter(new THREE.Vector3()));
    if(dir.lengthSq()<.001)dir.set(0,1,0);
    dir.normalize();
    return {
      paths,segsByEdge,
      tris:res.cutTris,
      keptTris:res.keptTris,
      direction:dir,
      area:res.cutTris.reduce((s,t)=>s+t.area,0),
    };
  }

  return {
    bounds:shell.bounds,
    nearest,snapNode:nearest,
    isBoundary:id=>{
      const p=nodes[id];
      return Math.abs(p[2]-bMin.z)<.16||Math.abs(p[2]-bMax.z)<.16||
             Math.abs(p[0]-bMin.x)<.16||Math.abs(p[0]-bMax.x)<.16||
             Math.abs(p[1]-bMin.y)<.16;
    },
    spansAcrossCar,canOpenSlice,
    route,smoothSegment,smoothPaths,
    nodes,nodeNormals,faces,baseFaces,outline,
    cutPart,meshTris:trisToGroup,
  };
}

export function assembleCuts(shell,legacy,plans){
  const first=legacy&&splitShell(shell,legacy);
  if(!plans?.length)return first?{keep:first.keep,items:[{...first,plan:legacy}]}:null;
  const base=first?prepareShell(first.keep,[]):shell;
  const graph=surfaceGraph(base);
  const items=first?[{...first,plan:legacy}]:[];
  const total=graph.baseFaces.reduce((s,f)=>s+f.area,0)||1;
  let remaining=graph.baseFaces.slice();

  for(const plan of plans){
    const ids=plan.nodes.map(p=>graph.nearest(p));
    const res=graph.cutPart(ids,!!plan.open,!!plan.flip,remaining);
    if(!res||!res.tris.length||!res.keptTris.length)continue;
    remaining=res.keptTris;
    const piece=trisToGroup(res.tris);
    items.push({
      piece,
      direction:res.direction,
      plan,
      ratio:(res.area/total)*(1-(first?.ratio||0)),
    });
  }
  if(!items.length)return null;
  const keep=trisToGroup(remaining);
  if(first)disposeCutGeometry(first.keep);
  return {keep,items};
}
