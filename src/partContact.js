import {Vector2,Vector3,ShapeUtils,Quaternion} from 'three';
import {probes,plateGroups} from './undertray.js?v=233';

// Effective contact properties in the game's chassis units. Flex is the
// available elastic travel before the part starts carrying chassis weight.
const materials={
  carbon:[.18,.015], alu:[.26,.009], brass:[.31,.007],
  pc:[.21,.025], plastic:[.24,.033], rubber:[.74,.057],
  ptfe:[.08,.018], mild:[.42,.06], hard:[.78,.04]
};
function profile(p){
  const [mu,flex]=materials[p.sheet?.mat||p.material]||materials.alu;
  // Sheets and spring doors share the shell's rail lubrication. Surface
  // friction still applies to the deck and to other cars.
  if(p.sheet?.roller)return {mu:.08,wall:({alu:.0012,plastic:.0018,rubber:.003})[p.sheet.mat],flex};
  const wall=p.sheet||p.type==='spring_paddle' ? null : p.wallFric;
  return {mu,wall,flex};
}

// Each convex piece shares the original centre of mass as its local origin.
// Split only concave blanks, keeping cut-outs clear of phantom collision faces.
function pieces(p){
  const points=probes(p),outline=p.sheet.points.map(([x,y])=>new Vector2(x,y));
  const sign=Math.sign(ShapeUtils.area(outline));
  const convex=outline.every((b,i)=>{
    const a=outline[(i+outline.length-1)%outline.length],c=outline[(i+1)%outline.length];
    return sign*((b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x))>=-1e-9;
  });
  if(convex)return [{points,weight:1}];
  const area=ShapeUtils.area(outline);
  return ShapeUtils.triangulateShape(outline,[]).map(face=>({
    points:face.flatMap(i=>[points[i*2],points[i*2+1]]),
    weight:Math.abs(ShapeUtils.area(face.map(i=>outline[i]))/area)
  }));
}
function hull(RAPIER,points,center,material){
  const vertices=new Float32Array(points.length*3);
  points.forEach((p,i)=>{
    vertices[3*i]=p.x-center.x;vertices[3*i+1]=p.y-center.y;vertices[3*i+2]=p.z-center.z;
  });
  const shape=RAPIER.ColliderDesc.convexHull(vertices);
  if(!shape)return null;
  shape.setCollisionGroups(plateGroups).setFriction(material.mu).setRestitution(.01);
  return shape;
}
function box(mesh){
  if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
  const {min,max}=mesh.geometry.boundingBox,points=[];
  for(const x of [min.x,max.x])for(const y of [min.y,max.y])for(const z of [min.z,max.z])
    points.push(new Vector3(x,y,z).applyMatrix4(mesh.matrixWorld));
  return points;
}

export function mountContacts(world,body,RAPIER,part,mesh,pads){
  const material=profile(part),cols=[],a=part.sheet?.action;
  const driven=a&&!a.reverse&&['swing','extend'].includes(a.motion);
  const center=new Vector3(part.x,part.y,part.z);
  function add(points,pivot=null,mass=0){
    const shape=hull(RAPIER,points,center,material);
    if(!shape)return;
    const col=world.createCollider(shape.setTranslation(center.x,center.y,center.z).setMass(mass),body);
    cols.push(col);
    const pad={points,part,material,driven,pivot,col,center};
    if(pivot){
      pad.initial=pivot.rotation.y;
      pad.rot=new Quaternion();
    }
    pads.push(pad);
  }
  // Bake before parenting the visual to the world-space chassis.
  mesh.updateMatrixWorld(true);
  if(part.sheet){
    for(const poly of pieces(part))add(poly.points,null,part.rapierMass*poly.weight);
    if(!cols.length)add(box(mesh.children[0]),null,part.rapierMass);
    for(const piece of mesh.children)if(piece.userData.hardware)add(box(piece));
  }else{
    const pivot=mesh.userData.paddlePivot;
    mesh.traverseVisible(o=>{
      if(!o.isMesh||o.geometry.type==='TorusGeometry')return;
      add(box(o),o.parent===pivot?pivot:null);
    });
  }
  return cols;
}

const axis=new Vector3(0,1,0);
export function updatePads(pads,rig){
  for(const pad of pads){
    const {part,points,pivot}=pad;
    if(!pad.local){
      pad.node=part.sheet&&rig?.nodes.get(part.sheet.id+':'+part.mirror);
      pad.local=points.map(p=>p.clone());
    }
    // Retracted doors behave as ordinary bodywork. While driven, the
    // swept stroke and centred impulse own the response, never both.
    if(pad.driven){
      const powered=Math.abs(pad.node?.joint?.q||0)>.0001;
      if(powered!==pad.powered){
        pad.col.setSolverGroups(powered?0:0xffffffff);
        pad.powered=powered;
      }
    }
    if(pivot){
      const angle=pivot.rotation.y-pad.initial;
      if(angle===pad.angle)continue;
      pad.angle=angle;
      pad.rot.setFromAxisAngle(axis,angle);
      pad.col.setRotationWrtParent(pad.rot);
      for(let i=0;i<points.length;i++)pad.local[i].subVectors(points[i],pad.center).applyQuaternion(pad.rot).add(pad.center);
    }else if(pad.node?.path.length){
      for(let i=0;i<points.length;i++)pad.local[i].copy(points[i]).applyQuaternion(pad.node.rot).add(pad.node.pos);
    }
  }
}

// Reduce each convex piece to its outermost contacts in the two longitudinal
// halves. Clip vertical edges to rail height so a tall plate cannot straddle it.
export function railTips(pads){
  const tips=Array.from({length:pads.length*4},()=>({point:new Vector3()}));
  const point=new Vector3(),other=new Vector3();
  const output={tips,count:0};
  let count,first;
  function consider(pad,p,lateral){
    const slot=(lateral>0?2:0)+(p.dot(tangent)>0?1:0);
    const t=tips[first+slot];
    if(Math.abs(lateral)>t.reach){
      t.reach=Math.abs(lateral);t.point.copy(p);t.pad=pad;
    }
  }
  let tangent;
  return function collect(rotation,frame,center,height,hw,rail,pitExtra,pit){
    count=0;tangent=frame.T;
    for(const pad of pads){
      first=count;
      for(let i=0;i<4;i++)tips[first+i].reach=-1;
      let below=Infinity,above=-Infinity;
      for(const v of pad.local){
        point.copy(v).applyQuaternion(rotation);
        const y=height+point.dot(frame.U);
        below=Math.min(below,y);above=Math.max(above,y);
        if(y>=-.01&&y<=rail+.005)consider(pad,point,point.dot(frame.R));
      }
      if(below>rail+.005||above<-.01)continue;
      if(above>rail||below<0){
        // All chords lie inside a convex piece, including every real edge.
        for(const a of pad.local){
          point.copy(a).applyQuaternion(rotation);
          const y=height+point.dot(frame.U);
          if(y>=0&&y<=rail)continue;
          const target=y<0?0:rail;
          for(const b of pad.local){
            other.copy(b).applyQuaternion(rotation);
            const end=height+other.dot(frame.U);
            if((y-target)*(end-target)>=0)continue;
            other.lerp(point,(target-end)/(y-end));
            consider(pad,other,other.dot(frame.R));
          }
        }
      }
      for(let i=0;i<4;i++){
        const t=tips[first+i];
        if(t.reach<0)continue;
        const lat=center+t.point.dot(frame.R);
        if(!pit&&lat>-hw+.5&&lat<hw+pitExtra-.5)continue;
        tips[first+i]=tips[count];tips[count++]=t;
      }
    }
    output.count=count;return output;
  };
}
