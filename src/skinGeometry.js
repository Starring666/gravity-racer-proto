import {Vector3,Triangle,Group,MeshStandardMaterial,DoubleSide,FrontSide} from 'three';
import {minHeap} from './skinHeap.js?v=275';
import {addGeometry,partition,prepareShell,splitShell,disposeCutGeometry,isUnderfloor} from './shellCut.js?v=275';

const metal=new MeshStandardMaterial({color:0xa9afb4,metalness:.90,roughness:.23,side:DoubleSide});
const V=a=>new Vector3().fromArray(a);
const key=v=>[v.x,v.y,v.z].map(n=>Math.round(n*1e5)).join('/');
const middle=(a,b)=>a.clone().lerp(b,.5);

// Adjacent faces share a portal even when paint seams duplicate their vertices.
export function makeSkin(shell){
  const faces=[],edges=new Map(),byMesh=new Map(),paths=new Map();
  for(const source of shell.sources){
    if(!byMesh.has(source.mesh))byMesh.set(source.mesh,new Map());
    for(let i=source.start;i+2<source.end;i+=3){
      const attrs=[0,1,2].map(j=>source.vertices[source.indices?.[i+j]??i+j]);
      const vertices=attrs.map(V),triangle=new Triangle(...vertices);
      if(triangle.getArea()<1e-10)continue;
      const id=faces.length,face={id,attrs,source,triangle,center:triangle.getMidpoint(new Vector3()),locked:isUnderfloor(shell,attrs,source,i),neighbors:[]};
      faces.push(face);byMesh.get(source.mesh).set(i/3,id);
      vertices.forEach((a,j)=>{
        const b=vertices[(j+1)%3],k=[key(a),key(b)].sort().join('|');
        const list=edges.get(k)||[];
        for(const other of list){
          face.neighbors.push({face:other,a,b});faces[other].neighbors.push({face:id,a,b});
        }
        list.push(id);edges.set(k,list);
      });
    }
  }
  const normals=new Map();
  for(const f of faces){
    const normal=f.triangle.getNormal(new Vector3()).multiplyScalar(f.triangle.getArea());
    for(const p of f.attrs){
      const k=key(V(p));if(!normals.has(k))normals.set(k,new Vector3());
      normals.get(k).add(normal);
    }
  }
  for(const n of normals.values())n.normalize();
  const depth=Math.min(.021,shell.bounds.getSize(new Vector3()).length()*.005);
  for(const f of faces){
    f.inset=f.attrs.map(p=>V(p).addScaledVector(normals.get(key(V(p))),-depth));
    f.creases=[];
    const normal=f.triangle.getNormal(new Vector3());
    const verts=f.attrs.map(V);
    verts.forEach((a,i)=>{
      const b=verts[(i+1)%3],adjacent=edges.get([key(a),key(b)].sort().join('|'));
      if(adjacent.length===1||adjacent.some(j=>faces[j].source.material!==f.source.material||
        normal.dot(faces[j].triangle.getNormal(new Vector3()))<.94))f.creases.push([a,b]);
    });
  }
  function route(a,b){
    const cacheKey=JSON.stringify([a,b]);
    if(paths.has(cacheKey))return paths.get(cacheKey);
    const A=faces[a.face],B=faces[b.face];if(!A||!B||A.locked||B.locked)return null;
    const start=A.triangle.closestPointToPoint(V(a.at),new Vector3()),end=B.triangle.closestPointToPoint(V(b.at),new Vector3());
    const prev=new Map(),cost=new Map([[A.id,0]]),queue=minHeap();queue.push(0,A.id);
    while(queue.size){
      const id=queue.pop();if(id===B.id)break;
      const f=faces[id];
      for(const e of f.neighbors){
        const n=faces[e.face];if(n.locked)continue;
        const d=cost.get(id)+f.center.distanceTo(n.center);
        if(d>=(cost.get(n.id)??Infinity))continue;
        cost.set(n.id,d);prev.set(n.id,{from:id,...e});queue.push(d+n.center.distanceTo(B.center),n.id);
      }
    }
    if(!cost.has(B.id))return null;
    const portals=[],ids=[B.id];
    for(let i=B.id;i!==A.id;){const e=prev.get(i);portals.unshift(e);ids.unshift(e.from);i=e.from}
    const p=[start,...portals.map(e=>middle(e.a,e.b)),end];
    // Minimise path length across each shared edge by unfolding its two
    // adjacent triangles around that edge. Repeat until crossings settle.
    for(let pass=0;pass<32;pass++){
      let moved=0;
      for(let n=0;n<portals.length;n++){
        const j=pass%2?portals.length-1-n:n,{a,b}=portals[j],axis=b.clone().sub(a),len=axis.length();
        axis.divideScalar(len);
        const l=p[j].clone().sub(a),r=p[j+2].clone().sub(a),x=l.dot(axis),y=r.dot(axis);
        const h=l.addScaledVector(axis,-x).length(),k=r.addScaledVector(axis,-y).length();
        const t=Math.max(.00001,Math.min(.99999,(k*x+h*y)/((h+k||1)*len)));
        const next=a.clone().lerp(b,t);moved=Math.max(moved,p[j+1].distanceTo(next));p[j+1]=next;
      }
      if(moved<.00002)break;
    }
    const result=ids.map((face,i)=>({face,a:p[i],b:p[i+1]})).filter(s=>s.a.distanceToSquared(s.b)>1e-12);
    if(paths.size>350)paths.clear();paths.set(cacheKey,result);return result;
  }
  return {faces,byMesh,route};
}

export function contour(skin,points,closed){
  const sides=[];
  for(let i=1;i<points.length+(closed&&points.length>=3?1:0);i++){
    const line=skin.route(points[i-1],points[i%points.length]);if(!line)return null;
    sides.push(line);
  }
  return sides;
}

// Split only traversed triangles. Join cells across coincident edge intervals,
// including material boundaries and subdivided edges on neighbouring faces.
export function carve(skin,loops){
  const cuts=new Map(),cells=[],lines=new Map(),pairs=[],boundary=loops.map(()=>new Set());
  loops.forEach((sides,id)=>{for(const s of sides.flat()){
    if(!cuts.has(s.face))cuts.set(s.face,[]);
    cuts.get(s.face).push({...s,id});
  }});
  for(const face of skin.faces){
    const seams=cuts.get(face.id)||[],normal=face.triangle.getNormal(new Vector3());
    let polys=[face.attrs];
    for(const s of seams){
      const n=s.b.clone().sub(s.a).cross(normal).normalize();n.w=-n.dot(s.a);
      polys=partition(polys,n);
    }
    for(const attrs of polys){
      const verts=attrs.map(V),id=cells.length;
      const area=verts.slice(2).reduce((sum,v,i)=>sum+new Triangle(verts[0],verts[i+1],v).getArea(),0);
      if(area<1e-12)continue;
      cells.push({attrs,source:face.source,area,face:face.id});
      verts.forEach((a,j)=>{
        const b=verts[(j+1)%verts.length],axis=b.clone().sub(a),len=axis.length();if(len<1e-7)return;
        axis.divideScalar(len);
        const dominant=['x','y','z'].sort((i,j)=>Math.abs(axis[j])-Math.abs(axis[i]))[0];
        if(axis[dominant]<0)axis.negate();
        const lineKey=key(axis)+'|'+key(a.clone().cross(axis));
        const x=a.dot(axis),y=b.dot(axis),mid=middle(a,b);
        const seam=seams.find(s=>{
          const ab=s.b.clone().sub(s.a),d=mid.clone().sub(s.a),t=d.dot(ab)/ab.lengthSq();
          return t>=-1e-6&&t<=1.000001&&d.addScaledVector(ab,-t).lengthSq()<1e-13;
        });
        const spans=lines.get(lineKey)||[];
        spans.push({id,lo:Math.min(x,y),hi:Math.max(x,y),bar:seam?.id});lines.set(lineKey,spans);
      });
    }
  }
  for(const spans of lines.values()){
    spans.sort((a,b)=>a.lo-b.lo);
    for(let i=0;i<spans.length;i++){
      const a=spans[i];
      for(let j=i+1;j<spans.length&&spans[j].lo<a.hi-1e-7;j++){
        const b=spans[j];if(a.id===b.id)continue;
        const bar=a.bar??b.bar;pairs.push([a.id,b.id,bar]);
        if(bar!=null){boundary[bar].add(a.id);boundary[bar].add(b.id)}
      }
    }
  }
  const owners=new Int32Array(cells.length).fill(-1);
  for(let id=0;id<loops.length;id++){
    const parent=Int32Array.from(cells,(_,i)=>i);
    function find(i){while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}return i}
    for(const [a,b,bar] of pairs)if(bar!==id)parent[find(a)]=find(b);
    const regions=new Map([...boundary[id]].map(i=>[find(i),0]));
    if(regions.size!==2)return null;
    cells.forEach((c,i)=>{const k=find(i);if(regions.has(k))regions.set(k,regions.get(k)+c.area)});
    const protectedRegions=new Set();
    cells.forEach((c,i)=>{if(skin.faces[c.face].locked)protectedRegions.add(find(i))});
    const candidates=[...regions].filter(([root])=>!protectedRegions.has(root)).sort((a,b)=>a[1]-b[1]);
    if(!candidates.length)return null;
    const picked=candidates[0][0];
    for(let i=0;i<cells.length;i++)if(find(i)===picked){
      if(owners[i]>=0)return null;
      owners[i]=id;
    }
  }
  const groups=Array.from({length:loops.length+1},()=>new Map()),areas=groups.map(()=>0);
  cells.forEach((cell,i)=>{
    const index=owners[i]+1,g=groups[index],buf=g.get(cell.source)||[];
    for(let k=1;k+1<cell.attrs.length;k++)buf.push(cell.attrs[0],cell.attrs[k],cell.attrs[k+1]);
    g.set(cell.source,buf);areas[index]+=cell.area;
  });
  function build(index,solid=true){
    const group=new Group();
    for(const [source,data] of groups[index])addGeometry(group,data,source.material,source.mesh);
    if(solid){
      const lining=[];
      function inner(face,p){
        const w=face.triangle.getBarycoord(p,new Vector3());
        return face.inset[0].clone().multiplyScalar(w.x).addScaledVector(face.inset[1],w.y).addScaledVector(face.inset[2],w.z);
      }
      function triangle(a,b,c){
        const n=new Triangle(a,b,c).getNormal(new Vector3()).toArray();
        for(const p of [a,b,c])lining.push([...p.toArray(),...n,0,0,1,1,1]);
      }
      // Double-sided paint and glazing already have a visible reverse face.
      // Give single-sided surfaces a recessed back using their own finish.
      const backs=new Map();
      cells.forEach((cell,i)=>{
        if(owners[i]+1!==index||cell.source.material.side!==FrontSide)return;
        const face=skin.faces[cell.face],buf=backs.get(cell.source)||[];
        const verts=cell.attrs.map(attr=>[...inner(face,V(attr)).toArray(),-attr[3],-attr[4],-attr[5],...attr.slice(6)]);
        for(let j=1;j+1<verts.length;j++)buf.push(verts[0],verts[j+1],verts[j]);
        backs.set(cell.source,buf);
      });
      for(const [source,data] of backs)addGeometry(group,data,source.material,source.mesh);
      loops.forEach((sides,id)=>{
        if(index&&index!==id+1)return;
        lining.length=0;
        for(const {a,b,face} of sides.flat()){
          const c=inner(skin.faces[face],b),d=inner(skin.faces[face],a);
          triangle(a,b,c);triangle(a,c,d);
        }
        if(lining.length){
          addGeometry(group,lining,metal);
          group.children.at(-1).userData.cutRim=id;
        }
      });
    }
    return group;
  }
  return {build,areas};
}

// Stock cutouts from v2.63 remain separate pieces. Apply the stock cut to
// the remaining shell so material can only belong to one detachable piece.
export function shellPieces(shell,plans,legacy){
  const skin=makeSkin(shell),accepted=[],loops=[];
  let layout=null;
  for(const plan of plans){
    const loop=contour(skin,plan.points,true);
    const next=loop&&carve(skin,[...loops,loop]);
    if(!next)continue;
    accepted.push(plan);loops.push(loop);layout=next;
  }
  if(!layout)return null;
  let keep=layout.build(0);
  const total=layout.areas.reduce((a,b)=>a+b,0);
  const pieces=accepted.map((plan,i)=>({plan,mesh:layout.build(i+1),fraction:layout.areas[i+1]/total}));
  if(legacy){
    const rest=prepareShell(keep,[]);rest.limits=shell.limits;rest.protectFloor=shell.protectFloor;
    const split=splitShell(rest,legacy);
    if(split){disposeCutGeometry(keep);keep=split.keep;pieces.push({plan:legacy,mesh:split.piece,fraction:split.ratio*layout.areas[0]/total})}
  }
  return {keep,pieces};
}
