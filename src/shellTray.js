import * as THREE from 'three';
import {BAY_GRID as G, WORKBENCH_PARTS as stock, cellToLocalCenter, isBayCellValid,
  getReservedBayCellsFromExternals,cellKey} from './workbenchData.js?v=266';

const V=THREE.Vector3;
export function fillTray(tray,ui,phys,fit,basePositions,shellY){
    const local=(x,y,z)=>new V(x*fit.x,shellY+y,z*fit.z);
    const cube=new THREE.BoxGeometry(), mats=new Map();
    function box(pos,w,h,d,col) {
      if(!mats.has(col))mats.set(col,new THREE.MeshStandardMaterial({color:col,metalness:.32,roughness:.43,envMapIntensity:.08}));
      const mesh=new THREE.Mesh(cube,mats.get(col));
      mesh.position.copy(pos);mesh.scale.set(w,h,d);
      tray.add(mesh);return mesh;
    }
    const deck=ui.level;
    // Recess the wheel wells and carry the spindle ends on collars. The
    // mounting rails follow the model's measured wheelbase and track width.
    box(local(0,-.035,0),2.56*fit.x,.073,.82*fit.z,0x20262e);
    const axleGeo=new THREE.CylinderGeometry(1,1,1,24);
    for(const side of [-1,1]) {
      box(local(0,-.035,side*.54),1.41*fit.x,.073,.26*fit.z,0x20262e);
      box(local(0,.012,side*.66),1.42*fit.x,.06,.035,0x48505b);
      box(local(side*1.265,.012,0),.04,.064,.80*fit.z,0x48505b);
    }
    for(const [i,p] of basePositions.entries()) {
      const sign=i%2?1:-1;
      const start=.35*fit.z, span=Math.max(.08,Math.abs(p.z)-start);
      for(const [r,length,z,col] of [[.032,span,start+span/2,0xa1abb7],[.075,.094,start+.068,0x282e36],[.058,.023,start+.122,0xc49851]]) {
        const mesh=box(new V(p.x,p.y*phys.wheelCraft[i].diameterScale+phys.wheelCraft[i].liftUnits,sign*z),r,length,r,col);
        mesh.geometry=axleGeo;mesh.rotation.x=Math.PI/2;
      }
    }
    // Machined side rails with brass inserts and recessed hex fasteners.
    if(ui.tab!=='mass'){
      const socket=new THREE.CylinderGeometry(1,1,1,6);
      for(const side of [-1,1]){
        box(local(0,.008,.49*side),1.36*fit.x,.019,.22*fit.z,0x12161a);
        for(let i=-3;i<=3;i++)
          box(local(.133*i,.019,.49*side),.077*fit.x,.009,.13*fit.z,0x303a44).rotation.y=.35*side;
        box(local(0,.015,.326*side),2.32*fit.x,.035,.025*fit.z,0x8d9398);
        for(const end of [-1,1]){
          const x=end*1.135,z=side*.204;
          box(local(x,.009,z),.17*fit.x,.016,.17*fit.z,0x12161a);
          box(local(x,.021,z),.06,.018,.06,0xb79c69).geometry=axleGeo;
          box(local(x,.032,z),.03,.006,.03,0x171b20).geometry=socket;
        }
      }
      for(let i=-3;i<=3;i++){
        box(local(i*.268,.005,0),.247*fit.x,.007,.55*fit.z,0x10151b);
        box(local(i*.268,.010,0),.218*fit.x,.005,.516*fit.z,0x28303a);
        for(const side of [-1,1])
          box(local(i*.268,.015,.142*side),.026,.008,.026,0x0b0d11).geometry=socket;
      }
    }
    const reserved=getReservedBayCellsFromExternals(ui.build.externals);
    if(ui.tab==='mass') for(let x=0;x<G.nx;x++) for(let z=0;z<G.nz;z++) {
      if(!isBayCellValid(x,deck,z))continue;
      const c=cellToLocalCenter(x,deck,z);
      const blocked=reserved.has(cellKey(x,deck,z));
      box(local(c.x,c.y-.071,c.z),.253*fit.x,.015,.235*fit.z,blocked?0xb33c28:0x515d69);
      if(!blocked)box(local(c.x,c.y-.061,c.z),.024,.005,.024,0xbdc7ce);
    }
    for(const p of phys.resolvedParts) {
      const source=ui.build.parts.find(a=>a.id===p.id);
      if(ui.tab==='mass' && p.type!=='damper' && source.iy!==deck)continue;
      const pos=new V(p.x,shellY+p.y,p.z);
      const m=box(pos,p.wx,p.wy,p.wz,stock[p.type].colorHex);
      m.userData.part=p.id;
      const top=pos.y+p.wy/2;
      box(new V(pos.x,top+.002,pos.z),p.wx*.85,.006,p.wz*.85,ui.selected===p.id?0xee5536:0xa7afb9).userData.part=p.id;
      box(new V(pos.x,top+.006,pos.z),p.wx*.71,.005,p.wz*.71,stock[p.type].colorHex).userData.part=p.id;
      if(stock[p.type].device){
        const r=Math.min(p.wx,p.wz)*.42;
        const disc=(radius,h,col)=>{
          const d=box(new V(pos.x,top+h,pos.z),radius,.006,radius,col);
          d.geometry=axleGeo;d.userData.part=p.id;
        };
        disc(r,.012,0x19222a);
        if(p.type==='winder'){
          for(let i=0;i<3;i++){
            disc(r*(.88-i*.22),.017+i*.006,0xe6b475);
            disc(r*(.77-i*.22),.020+i*.006,0x28201a);
          }
        }else{
          for(let i=0;i<3;i++){
            const a=i*Math.PI*2/3;
            const spoke=box(new V(pos.x+r*.45*Math.cos(a),top+.018,pos.z+r*.45*Math.sin(a)),r*.85,.01,r*.36,0x88c5e0);
            spoke.rotation.y=-a;spoke.userData.part=p.id;
          }
        }
        disc(r*.2,.032,0xe3e9ed);
      }
      if(p.type==='damper')box(pos.clone().add(new V(0,p.wy/2,0)),.08,.048,.08,0xdde2ec).userData.part=p.id;
      if(ui.selected===p.id) {
        const edges=new THREE.LineSegments(new THREE.EdgesGeometry(cube),new THREE.LineBasicMaterial({color:0xff583f}));
        edges.scale.copy(m.scale).multiplyScalar(1.02);edges.position.copy(pos);tray.add(edges);
      }
    }
  }

// The in-race chassis is static relative to the shell. Batch the workshop
// hardware into one draw call, preserving the exact layout and colours.
export function raceTray(build,phys,fit,anchors){
  const group=new THREE.Group();
  fillTray(group,{tab:'cut',build},phys,fit,anchors,0);
  const positions=[],normals=[],colors=[],v=new V();
  const geometries=new Set(),materials=new Set();
  for(const mesh of group.children){
    mesh.updateMatrix();
    const normal=new THREE.Matrix3().getNormalMatrix(mesh.matrix);
    const g=mesh.geometry,attrs=g.attributes;
    geometries.add(g);materials.add(mesh.material);
    for(let i=0;i<(g.index?.count??attrs.position.count);i++){
      const j=g.index?.getX(i)??i;
      v.fromBufferAttribute(attrs.position,j).applyMatrix4(mesh.matrix);
      positions.push(v.x,v.y,v.z);
      v.fromBufferAttribute(attrs.normal,j).applyNormalMatrix(normal);
      normals.push(v.x,v.y,v.z);
      const c=mesh.material.color;
      colors.push(c.r,c.g,c.b);
    }
  }
  for(const item of [...geometries,...materials])item.dispose();
  const geo=new THREE.BufferGeometry();
  for(const [key,values] of Object.entries({position:positions,normal:normals,color:colors}))
    geo.setAttribute(key,new THREE.Float32BufferAttribute(values,3));
  return new THREE.Mesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,metalness:.32,roughness:.43,envMapIntensity:.08}));
}
