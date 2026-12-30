import * as THREE from 'three';
import {prepareShell,splitShell,addGeometry,disposeCutGeometry} from './shellCut.js?v=264';

const length=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const edgeKey=(a,b)=>a<b?a+','+b:b+','+a;
const vertKey=p=>Math.round(p[0]*1e4)+'/'+Math.round(p[1]*1e4)+'/'+Math.round(p[2]*1e4);
const dot3=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub3=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const cross3=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm3=v=>{const l=Math.hypot(v[0],v[1],v[2])||1;return [v[0]/l,v[1]/l,v[2]/l]};

function distToSeg3(p,a,b){
  const ab=sub3(b,a), ap=sub3(p,a);
  const lenSq=dot3(ab,ab)||1e-12;
  const t=Math.max(0,Math.min(1,dot3(ap,ab)/lenSq));
  return Math.hypot(ap[0]-ab[0]*t,ap[1]-ab[1]*t,ap[2]-ab[2]*t);
}

// Compute triangle 3D normal & area
function triGeom(pts){
  const a=pts[0],b=pts[1],c=pts[2];
  const cr=cross3(sub3(b,a),sub3(c,a));
  const len=Math.hypot(cr[0],cr[1],cr[2]);
  return {normal:len>1e-10?[cr[0]/len,cr[1]/len,cr[2]/len]:[0,1,0],area:len*.5};
}

// Split a list of triangle objects ({source, points:[v0,v1,v2], normal, area})
// cleanly along exact 3D cutting planes of straightened geodesic segments, then
// flood-fill across non-cut edges to extract razor-straight cut pieces!
function sliceShellBySegments(baseFaces,segments,flip=false){
  if(!segments?.length)return null;
  // Clone working triangles
  let tris=baseFaces.map(f=>({source:f.source,points:f.points,normal:f.normal,area:f.area}));

  // 1) For each segment, split triangles intersecting the finite segment's exact plane!
  for(const seg of segments){
    const {a,b,normal:surfN}=seg;
    const ab=sub3(b,a), segLen=Math.hypot(ab[0],ab[1],ab[2]);
    if(segLen<1e-5)continue;
    const dir=[ab[0]/segLen,ab[1]/segLen,ab[2]/segLen];
    let pN=cross3(dir,surfN);
    const pLen=Math.hypot(pN[0],pN[1],pN[2]);
    if(pLen<1e-6)continue;
    pN=[pN[0]/pLen,pN[1]/pLen,pN[2]/pLen];
    const pW=-dot3(pN,a);

    const next=[];
    for(const t of tris){
      // Only slice triangles on the same local side of the car body & spanning this finite segment
      if(dot3(t.normal,surfN)<-.25){next.push(t);continue}
      const pts=t.points;
      const d0=dot3(pN,pts[0])+pW, d1=dot3(pN,pts[1])+pW, d2=dot3(pN,pts[2])+pW;
      const mn=Math.min(d0,d1,d2), mx=Math.max(d0,d1,d2);
      if(mn>=-1e-6||mx<=1e-6){next.push(t);continue}
      // Check longitudinal & 3D proximity to the finite segment [a, b]
      const al0=dot3(sub3(pts[0],a),dir), al1=dot3(sub3(pts[1],a),dir), al2=dot3(sub3(pts[2],a),dir);
      if(Math.max(al0,al1,al2)<-.008||Math.min(al0,al1,al2)>segLen+.008){next.push(t);continue}
      const ctr=[(pts[0][0]+pts[1][0]+pts[2][0])/3,(pts[0][1]+pts[1][1]+pts[2][1])/3,(pts[0][2]+pts[1][2]+pts[2][2])/3];
      if(distToSeg3(ctr,a,b)>Math.max(.18,segLen*.65)){next.push(t);continue}

      // Split triangle polygon into positive & negative halves
      const dist=[d0,d1,d2], pos=[], neg=[];
      for(let i=0;i<3;i++){
        const j=(i+1)%3, vi=pts[i], vj=pts[j];
        if(dist[i]>=0)pos.push(vi);
        if(dist[i]<=0)neg.push(vi);
        if(dist[i]*dist[j]<0){
          const u=dist[i]/(dist[i]-dist[j]);
          const h=vi.map((v,k)=>v+u*(vj[k]-v));
          pos.push(h);neg.push(h);
        }
      }
      for(const poly of [pos,neg]){
        for(let k=1;k+1<poly.length;k++){
          const tp=[poly[0],poly[k],poly[k+1]];
          const g=triGeom(tp);
          if(g.area>1e-9)next.push({source:t.source,points:tp,normal:g.normal,area:g.area});
        }
      }
    }
    tris=next;
  }

  // 2) Build exact edge adjacency on the sliced triangles & identify cut boundary edges
  const vLookup=new Map(), adj=new Map(), triEdges=[];
  const vid=p=>{
    const k=vertKey(p);
    if(!vLookup.has(k))vLookup.set(k,vLookup.size);
    return vLookup.get(k);
  };
  for(let fi=0;fi<tris.length;fi++){
    const pts=tris[fi].points;
    const ids=[vid(pts[0]),vid(pts[1]),vid(pts[2])];
    const es=[];
    for(let i=0;i<3;i++){
      const a=ids[i],b=ids[(i+1)%3],k=edgeKey(a,b);
      if(!adj.has(k))adj.set(k,{faces:[],pa:pts[i],pb:pts[(i+1)%3]});
      adj.get(k).faces.push(fi);
      es.push(k);
    }
    triEdges.push(es);
  }

  const cutEdges=new Set(), touch=new Set(), boundarySegs=[];
  const segPlanes=segments.map(seg=>{
    const ab=sub3(seg.b,seg.a), segLen=Math.hypot(ab[0],ab[1],ab[2]);
    if(segLen<1e-5)return null;
    const dir=[ab[0]/segLen,ab[1]/segLen,ab[2]/segLen];
    let pN=cross3(dir,seg.normal);
    const pLen=Math.hypot(pN[0],pN[1],pN[2]);
    if(pLen<1e-6)return null;
    pN=[pN[0]/pLen,pN[1]/pLen,pN[2]/pLen];
    return {...seg,dir,segLen,pN,pW:-dot3(pN,seg.a)};
  }).filter(Boolean);

  for(const [k,info] of adj){
    const mid=[(info.pa[0]+info.pb[0])/2,(info.pa[1]+info.pb[1])/2,(info.pa[2]+info.pb[2])/2];
    for(const sp of segPlanes){
      // Exact cutting-plane membership (allows convex curved roof/fender dome arch along surfN!)
      if(Math.abs(dot3(sp.pN,info.pa)+sp.pW)>.0045||Math.abs(dot3(sp.pN,info.pb)+sp.pW)>.0045)continue;
      const alM=dot3(sub3(mid,sp.a),sp.dir);
      if(alM<-.008||alM>sp.segLen+.008)continue;
      const proj=[sp.a[0]+sp.dir[0]*alM,sp.a[1]+sp.dir[1]*alM,sp.a[2]+sp.dir[2]*alM];
      const lift=Math.abs(dot3(sub3(mid,proj),sp.normal));
      if(lift>.16)continue;
      const okSide=info.faces.some(fi=>dot3(tris[fi].normal,sp.normal)>-.25);
      if(okSide){
        cutEdges.add(k);
        for(const fi of info.faces)touch.add(fi);
        boundarySegs.push({a:info.pa.slice(0,3),b:info.pb.slice(0,3),normal:sp.normal,edgeIndex:sp.edgeIndex??0});
        break;
      }
    }
  }
  if(!cutEdges.size)return null;

  // 3) Flood-fill connected components separated by the razor-sharp cut edges!
  const seen=new Set(), groups=[];
  for(const start of touch){
    if(seen.has(start))continue;
    const cells=[start];seen.add(start);let area=0;
    for(let i=0;i<cells.length;i++){
      const fi=cells[i];area+=tris[fi].area;
      for(const k of triEdges[fi])if(!cutEdges.has(k)){
        for(const n of adj.get(k).faces)if(!seen.has(n)){seen.add(n);cells.push(n)}
      }
    }
    groups.push({area,cells});
  }
  if(groups.length<2)return null;
  groups.sort((a,b)=>a.area-b.area);
  const cutIdx=new Set(flip?groups.slice(1).flatMap(g=>g.cells):groups[0].cells);
  const keptTris=[], cutTris=[];
  for(let i=0;i<tris.length;i++)(cutIdx.has(i)?cutTris:keptTris).push(tris[i]);
  return {keptTris,cutTris,boundarySegs};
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

// Weld paint/material seams in chassis space with adaptive edge-length
// subdivision (so broad flat roofs & louvers have smooth uniform routing!)
export function surfaceGraph(shell){
  const nodes=[],links=[],faces=[],baseFaces=[],lookup=new Map(),adj=new Map();
  const triCount=Math.max(1,shell.sources.reduce((sum,s)=>sum+(s.end-s.start)/3,0));
  const targetEdge=Math.max(.055,Math.min(.14,Math.sqrt(12/Math.max(1,triCount))*.45));

  function vertex(p){
    const k=vertKey(p);
    if(!lookup.has(k)){lookup.set(k,nodes.length);nodes.push(p.slice(0,3));links.push(new Map())}
    return lookup.get(k);
  }
  function addFace(source,points){
    const ids=points.map(v=>v.id);
    if(new Set(ids).size<3)return;
    const f=faces.length,edges=[];
    for(let i=0;i<3;i++){
      const a=ids[i],b=ids[(i+1)%3],k=edgeKey(a,b);
      if(!adj.has(k)){
        adj.set(k,[]);const d=length(nodes[a],nodes[b]);links[a].set(b,d);links[b].set(a,d);
      }
      adj.get(k).push(f);edges.push(k);
    }
    const g=triGeom(points.map(p=>nodes[p.id]));
    faces.push({source,points:points.map(p=>p.v),ids,edges,area:g.area,normal:g.normal});
  }

  for(const source of shell.sources)for(let i=source.start;i+2<source.end;i+=3){
    const [a,b,c]=[0,1,2].map(j=>source.vertices[source.indices?.[i+j]??i+j]);
    const g0=triGeom([a,b,c]);
    if(g0.area>1e-10)baseFaces.push({source,points:[a,b,c],normal:g0.normal,area:g0.area});
    // Uniform fine subdivision per triangle (keeps neighbor seams 100% conforming!)
    const maxStep=Math.max(1,Math.min(12,Math.floor(Math.sqrt(42000/triCount))));
    const steps=maxStep;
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

  // Open shell rim vertices (edges with 1 incident face) for border-to-border cuts!
  const boundarySet=new Set();
  for(const [k,fs] of adj)if(fs.length===1){
    const [a,b]=k.split(',').map(Number);
    boundarySet.add(a);boundarySet.add(b);
  }
  const boundaryList=[...boundarySet];

  const incident=nodes.map(()=>[]);
  faces.forEach((f,i)=>{for(const id of f.ids)incident[id].push(i)});

  function nearest(p){
    let best=-1,min=Infinity;
    for(let i=0;i<nodes.length;i++){
      const n=nodes[i],d=(n[0]-p[0])**2+(n[1]-p[1])**2+(n[2]-p[2])**2;
      if(d<min){min=d;best=i}
    }
    return best;
  }
  function nearestBoundary(p,maxDist=Infinity){
    let best=-1,min=maxDist*maxDist;
    for(const i of boundaryList){
      const n=nodes[i],d=(n[0]-p[0])**2+(n[1]-p[1])**2+(n[2]-p[2])**2;
      if(d<min){min=d;best=i}
    }
    return best;
  }
  function snapNode(p,borderRadius=.055){
    const b=nearestBoundary(p,borderRadius);
    return b>=0?b:nearest(p);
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
    return null;
  }

  // Pull a zig-zag mesh edge path taut into razor-straight geodesic surface segments!
  // Splits only where the curved 3D car body actually bends away from the plane (> 0.02m).
  function smoothSegment(path){
    if(!path||path.length<2)return [];
    const pts=path.map(id=>nodes[id]);
    // Compute average surface normal along this path's incident faces
    function avgNormal(i0,i1){
      const s=[0,0,0];
      for(let i=i0;i<=i1;i++)for(const fi of incident[path[i]]){
        const n=faces[fi].normal;s[0]+=n[0];s[1]+=n[1];s[2]+=n[2];
      }
      return norm3(s);
    }
    const out=[];
    function refine(i0,i1){
      const a=pts[i0], b=pts[i1], n=avgNormal(i0,i1);
      const ab=sub3(b,a), len=Math.hypot(ab[0],ab[1],ab[2]);
      if(len<1e-6)return;
      const dir=[ab[0]/len,ab[1]/len,ab[2]/len];
      // Check max normal-direction lift/bend of the car surface between i0 and i1!
      let worst=-1, maxLift=0;
      for(let i=i0+1;i<i1;i++){
        const ap=sub3(pts[i],a);
        const along=dot3(ap,dir);
        const proj=[a[0]+dir[0]*along,a[1]+dir[1]*along,a[2]+dir[2]*along];
        const lift=Math.abs(dot3(sub3(pts[i],proj),n));
        if(lift>maxLift){maxLift=lift;worst=i}
      }
      if(worst>i0&&worst<i1&&maxLift>.038){
        refine(i0,worst);refine(worst,i1);
      }else{
        out.push({a,b,normal:n});
      }
    }
    refine(0,pts.length-1);
    return out;
  }

  function outline(ids,closed){
    const paths=[];
    if(!ids?.length)return paths;
    const countSeg=closed?ids.length:ids.length-1;
    for(let i=0;i<countSeg;i++){
      const path=route(ids[i],ids[(i+1)%ids.length]);
      if(!path)return null;
      paths.push(path);
    }
    return paths;
  }

  // Returns clean straightened 3D geodesic display segments per user edge!
  function smoothPaths(paths){
    return (paths||[]).map((p,edgeIndex)=>smoothSegment(p).map(s=>({...s,edgeIndex})));
  }

  // Graph-based fallback region classification
  function graphRegion(paths,flip=false){
    if(!paths?.length)return null;
    const boundary=new Set(),touch=new Set();
    for(const path of paths)for(let i=1;i<path.length;i++){
      const k=edgeKey(path[i-1],path[i]);
      if(boundary.has(k))return null;
      boundary.add(k);
      for(const f of adj.get(k))touch.add(f);
    }
    const seen=new Set(),groups=[];
    for(const start of touch){
      if(seen.has(start))continue;
      const cells=[start];seen.add(start);let area=0;
      for(let i=0;i<cells.length;i++){
        const f=faces[cells[i]];area+=f.area;
        for(const k of f.edges)if(!boundary.has(k))for(const n of adj.get(k)){
          if(!seen.has(n)){seen.add(n);cells.push(n)}
        }
      }
      groups.push({area,cells});
    }
    if(groups.length<2)return null;
    groups.sort((a,b)=>a.area-b.area);
    return flip?groups.slice(1).flatMap(g=>g.cells):groups[0].cells;
  }

  // Exact razor-straight geodesic cut region! Falls back to graphRegion if an exotic mesh doesn't split cleanly.
  function cutPart(paths,flip=false){
    const segsByEdge=smoothPaths(paths);
    const flatSegs=segsByEdge.flat();
    const sliced=sliceShellBySegments(baseFaces,flatSegs,flip);
    if(sliced&&sliced.cutTris.length&&sliced.keptTris.length){
      // Group actual sliced surface intersection edges per user edge so the drawn line hugs convex roofs 100%!
      const surfaceSegs=segsByEdge.map(()=>[]);
      for(const bs of sliced.boundarySegs)if(surfaceSegs[bs.edgeIndex])surfaceSegs[bs.edgeIndex].push(bs);
      const displaySegs=surfaceSegs.map((arr,i)=>arr.length?arr:segsByEdge[i]);
      return {
        tris:sliced.cutTris,
        cells:graphRegion(paths,flip),
        segsByEdge:displaySegs,
        area:sliced.cutTris.reduce((s,t)=>s+t.area,0),
      };
    }
    const cells=graphRegion(paths,flip);
    if(!cells)return null;
    const tris=cells.map(i=>faces[i]);
    return {tris,cells,segsByEdge,area:tris.reduce((s,t)=>s+t.area,0)};
  }

  function mesh(indices){
    return trisToGroup(indices.map(i=>faces[i]));
  }
  function meshTris(tris){
    return trisToGroup(tris);
  }

  function faceAt(point,node){
    if(!point||node==null||node<0)return -1;
    const p=new THREE.Vector3(...point),q=new THREE.Vector3();let best=-1,min=Infinity;
    for(const i of incident[node]){
      const tri=new THREE.Triangle(...faces[i].points.map(v=>new THREE.Vector3(...v.slice(0,3))));
      const d=tri.closestPointToPoint(p,q).distanceToSquared(p);
      if(d<min){min=d;best=i}
    }
    return best;
  }

  return {
    nearest,nearestBoundary,snapNode,
    isBoundary:id=>boundarySet.has(id),
    route,smoothSegment,smoothPaths,
    nodes,faces,baseFaces,outline,
    region:graphRegion,cutPart,mesh,meshTris,faceAt,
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
    const ids=plan.nodes.map(p=>plan.open?graph.snapNode(p,.035):graph.nearest(p));
    const paths=graph.outline(ids,!plan.open);
    if(!paths?.length)continue;
    const segs=graph.smoothPaths(paths).flat();
    // Exact sequential razor-sharp planar slicing on the remaining uncut shell!
    const sliced=sliceShellBySegments(remaining,segs,!!plan.flip);
    if(sliced&&sliced.cutTris.length&&sliced.keptTris.length){
      remaining=sliced.keptTris;
      const piece=trisToGroup(sliced.cutTris);
      const area=sliced.cutTris.reduce((s,t)=>s+t.area,0);
      const direction=new THREE.Box3().setFromObject(piece).getCenter(new THREE.Vector3()).sub(shell.bounds.getCenter(new THREE.Vector3()));
      if(direction.lengthSq()<.001)direction.set(0,1,0);
      direction.normalize();
      items.push({piece,direction,plan,ratio:(area/total)*(1-(first?.ratio||0))});
    }
  }
  if(!items.length)return null;
  const keep=trisToGroup(remaining);
  if(first)disposeCutGeometry(first.keep);
  return {keep,items};
}
