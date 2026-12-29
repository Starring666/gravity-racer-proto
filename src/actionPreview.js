import * as THREE from 'three';


const V=THREE.Vector3;
const clamp=n=>Math.max(0,Math.min(1,n));
const smooth=t=>t*t*(3-2*t);

// Only the incoming object moves. Borrow the actual car geometry, never its
// materials or physics state. Decorations are owned by this short-lived scene.
export function previewScene(scene,stage,car,panels,trigger,side,target,fire,reduced,source,camera){
  const root=new THREE.Group(),materials=[],owned=[];
  const impact=['front','rear','left','right','hit','wall','ground'].includes(trigger);
  const start=performance.now(),duration=impact ? .53 : trigger==="follow" ? .34 : .78;
  let fired=false;
  const box=new THREE.BoxGeometry(1,1,1);
  owned.push(box);scene.add(root);
  function material(color,opacity){
    const m=new THREE.MeshBasicMaterial({color,transparent:true,opacity,depthWrite:false});
    materials.push([m,opacity]);return m;
  }
  const accent=material(0xff8646,.96),ice=material(0x80e4ff,.9),stone=material(0x8795ab,.72);
  function block(x,y,z,w,h,d,m){
    const part=new THREE.Mesh(box,m);
    part.position.set(x,y,z);part.scale.set(w,h,d);root.add(part);
    return part;
  }
  const a=car.halfL,b=car.halfW,h=car.rootGroup.position.y;
  const normal=new V(),contact=new V(0,h,0);
  const effects=new THREE.Group();
  scene.add(effects);
  const animate=instrument(effects,car,panels,trigger,contact,impact,camera,owned,materials);
  let link;
  let distance=0;
  if(trigger==='wall'){
    contact.x=Math.max(-a,Math.min(a,target.x));
    normal.z=side;contact.z=b*side;
    block(0,.24,0,2*a+.45,.48,.085,stone);
    block(0,.49,0,2*a+.45,.035,.10,accent);
    for(let i=-5;i<=5;i++)block(i*a/5,.27,-side*.05,.06,.29,.012,ice).rotation.z=-.36;
    distance=b+.04;
  }else if(trigger==='ground'){
    normal.y=-1;contact.y=.02;
    block(0,-.035,0,2*a+.5,.07,2*b+.4,stone);
    for(const z of [-b,b])block(0,.01,z,2*a+.5,.02,.035,accent);
  }else if(impact){
    if(trigger==='front'||trigger==='rear')normal.x=trigger==='front'?1:-1;
    else normal.z=trigger==='left'?-1:trigger==='right'?1:side;
    const radius=normal.x?a:b;
    contact.addScaledVector(normal,radius);
    const ghost=new THREE.Group();
    const body=new THREE.MeshStandardMaterial({
      color:0x61b7e5,roughness:.35,metalness:.26,flatShading:true,
      emissive:0x103347,transparent:true,opacity:.85
    });
    materials.push([body,.85]);
    const glass=material(0x18394f,.84);
    for(const group of [car.rootGroup,...car.wheelMeshes]){
      group.updateMatrixWorld(true);
      group.traverseVisible(obj=>{
        if(!obj.isMesh||obj.userData.hardware)return;
        for(let parent=obj;parent;parent=parent.parent)if(parent===panels)return;
        const mesh=new THREE.Mesh(obj.geometry,group===car.rootGroup&&obj.material?.opacity!==0&&!(obj.material?.transparent&&obj.material.opacity<.9)?body:glass);
        mesh.matrixAutoUpdate=false;mesh.matrix.copy(obj.matrixWorld);ghost.add(mesh);
      });
    }
    ghost.scale.setScalar(.58);root.add(ghost);
    distance=radius*1.58;
    block(-normal.x*.58*a,.22,-normal.z*.58*b,normal.x ? .035 : a*1.05,.045,normal.x ? b*1.05 : .035,accent);
  }else{
    contact.copy(target);
    if(trigger==='inertia')normal.z=side;
    else normal.x=1;
    if(trigger==='follow'){
      const from=source||new V(-a*.74,h,b*side);
      const vector=target.clone().sub(from),length=vector.length();
      const arrow=block(0,0,0,length,.012,.012,ice);
      arrow.position.lerpVectors(from,target,.5);
      if(length)arrow.quaternion.setFromUnitVectors(new V(1,0,0),vector.normalize());
      const pulse=block(0,0,0,.13,.13,.13,accent);
      link=k=>pulse.position.lerpVectors(from,target,k);
    }
  }
  function update(project,w,hSafe){
    const t=reduced?duration+.13:(performance.now()-start)/1000;
    const before=1-smooth(clamp(t/duration)),after=Math.max(0,t-duration);
    if(!fired&&t>=duration){fired=true;fire()}
    link?.(1-before);
    const fade=1-smooth(clamp((after-.14)/.45));
    for(const [m,o] of materials)m.opacity=o*fade;
    if(impact){
      const away=smooth(clamp((after-.08)/.5));
      root.position.copy(normal).multiplyScalar(distance+before*.96+away*(trigger==='wall'?1.4:.64));
      if(trigger==='wall')root.rotation.y=side*away*.11;
    }
    animate(t,after,fade,fired);
    return !reduced&&after<.61;
  }
  return {update,dispose(){
    root.removeFromParent();effects.removeFromParent();
    for(const geo of owned)geo.dispose();
    for(const [m] of materials)m.dispose();
  }};
}

// A single reusable stream of tinted strokes per demonstration.
function instrument(group,car,panels,mode,contact,impact,camera,owned,materials){
  if(mode==='follow')return ()=>{};
  const geo=new THREE.BufferGeometry(),size=4096;
  const buffer=()=>new THREE.BufferAttribute(new Float32Array(size*3),3).setUsage(THREE.DynamicDrawUsage);
  const xyz=buffer(),rgb=buffer();
  geo.setAttribute('position',xyz);geo.setAttribute('color',rgb);
  const ink=new THREE.LineBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,
    depthTest:!impact&&mode!=='inertia',blending:THREE.AdditiveBlending,toneMapped:false});
  const strokes=new THREE.LineSegments(geo,ink);
  strokes.frustumCulled=false;strokes.renderOrder=22;group.add(strokes);owned.push(geo);materials.push([ink,1]);
  const white=new THREE.Color(0xfff8dc),gold=new THREE.Color(0xff932d),mint=new THREE.Color(0x60ffe2),blue=new THREE.Color(0x42aaff);
  const right=new V(1,0,0).applyQuaternion(camera.quaternion),up=new V(0,1,0).applyQuaternion(camera.quaternion);
  const a=car.halfL,b=car.halfW,h=car.rootGroup.position.y;
  const p=new V(),q=new V();
  let count=0,draw;
  function vertex(v,color,k){
    xyz.setXYZ(count,v.x,v.y,v.z);
    rgb.setXYZ(count++,k*color.r,k*color.g,k*color.b);
  }
  function line(u,v,color,k,end=k,to=color){
    vertex(u,color,k);vertex(v,to,end);
  }
  function screen(v,center,angle,r){
    return v.copy(center).addScaledVector(right,Math.sin(angle)*r).addScaledVector(up,-Math.cos(angle)*r);
  }
  if(impact){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
    const ctx=canvas.getContext('2d'),light=ctx.createRadialGradient(64,64,0,64,64,64);
    for(const [x,c] of [[0,'#ffffff'],[.08,'#fff2c1'],[.22,'#ffaf4b99'],[.6,'#fc530f22'],[1,'#ff511000']])light.addColorStop(x,c);
    ctx.fillStyle=light;ctx.fillRect(0,0,128,128);
    const map=new THREE.CanvasTexture(canvas);
    const glow=new THREE.SpriteMaterial({map,blending:THREE.AdditiveBlending,depthTest:false,depthWrite:false});
    const flash=new THREE.Sprite(glow);flash.renderOrder=21;group.add(flash);owned.push(map);materials.push([glow,1]);
    draw=(t,age,fire)=>{
      flash.visible=fire;
      if(!fire)return;
      flash.position.copy(contact);flash.scale.setScalar(.95+age*1.7);glow.opacity=Math.exp(-10*age);
      const wave=1-Math.exp(-7*age);
      for(let j=0;j<72;j++){
        const x=j*Math.PI/36,k=Math.pow(Math.cos(3*x+.7),4)*(1-wave);
        const r=.04+wave*.43;
        line(screen(p,contact,x,r),screen(q,contact,x+.088,r),white,k);
      }
      for(let i=0;i<46;i++){
        const angle=i*2.39996,life=.2+(i*13%31)*.011,u=clamp(age/life);
        const r=(.19+.65*(i*17%41)/41)*u*(2-u);
        const drop=age*age*1.7;
        screen(p,contact,angle,r*(.58+.39*u)).y-=drop*.77;
        screen(q,contact,angle,r).y-=drop;
        line(p,q,gold,.18*(1-u),2*(1-u),i%3?white:gold);
      }
    };
  }else if(mode==='air'){
    // Sample the actual roof once. Smooth the envelope along the wind direction.
    const roof=new Float32Array(41).fill(h+.04);
    car.rootGroup.updateMatrixWorld(true);
    car.rootGroup.traverseVisible(obj=>{
      const pos=obj.geometry?.attributes.position;
      if(!obj.isMesh||!pos||obj.userData.hardware||obj.userData.sheet||obj.material?.opacity===0)return;
      for(let i=0;i<pos.count;i+=Math.ceil(pos.count/2400)){
        p.fromBufferAttribute(pos,i).applyMatrix4(obj.matrixWorld);
        const j=Math.round((p.x/a+1)*20);
        if(j>=0&&j<=40)roof[j]=Math.max(p.y,roof[j]);
      }
    });
    const path=Array.from({length:73},(_,i)=>{
      const x=(1-i/36)*a*1.62;
      let y=h*.8;
      for(let j=0;j<=40;j++)y=Math.max(y,roof[j]-.74*(x-(j/20-1)*a)**2);
      return {x,y,width:b*(.47+.59*Math.exp(-Math.pow(x/a,6)))};
    });
    function point(v,i,j){
      const {x,y,width}=path[j];
      if(i<10)return v.set(x,y+.065+.086*(i%5),b*(i<5?-.41:.41));
      return v.set(x,h*.84+(i%3)*.078,(i%2?1:-1)*(width+.047+.068*((i-10)>>1)));
    }
    draw=t=>{
      for(let i=0;i<18;i++)for(let j=1;j<=72;j++){
        const phase=(t*1.59+i*.371-j/72+2)%1;
        const k=(.19+1.45*Math.exp(-phase*10))*clamp(Math.min(j,73-j)/10);
        line(point(p,i,j-1),point(q,i,j),i%3?mint:blue,k);
      }
    };
  }else if(mode==='inertia'){
    const pivot=new V(0,h+.06,0).addScaledVector(up,.54);
    const bob=new THREE.MeshStandardMaterial({color:0xffac40,metalness:.64,roughness:.23,
      emissive:0x773612,transparent:true,depthTest:false,depthWrite:false});
    const sphere=new THREE.SphereGeometry(.086,24,16),weight=new THREE.Mesh(sphere,bob);
    owned.push(sphere);materials.push([bob,1]);group.add(weight);weight.renderOrder=24;
    const swing=t=>1.12*Math.sin(9*Math.max(0,t-.12))*Math.exp(-1.45*Math.max(0,t-.29));
    draw=t=>{
      for(let i=-26;i<=26;i++){
        const x=i*.046;
        line(screen(p,pivot,x,.76),screen(q,pivot,x,i%5?.785:.83),white,i%5?.38:.91);
      }
      for(let i=0;i<36;i++)line(screen(p,pivot,swing(t-i*.009),.68),screen(q,pivot,swing(t-(i+1)*.009),.68),gold,1-i/36);
      screen(weight.position,pivot,swing(t),.68);
      for(const d of [-.045,.045])line(p.copy(pivot).addScaledVector(right,d),weight.position,white,.85);
    };
  }else{
    draw=t=>{
      const travel=.22*t+1.54*t*t;
      for(const side of [-1,1]){
        for(let i=0;i<4;i++){
          const z=side*(b+.08+i*.094);
          line(p.set(-a*1.65,.016,z),q.set(a*1.65,.016,z),blue,.21);
          for(let k=0;k<6;k++){
            const x=a*3.3*((k/6+i*.217+8-travel)%1-.5);
            const length=(.11+.49*clamp(t))*(1+i*.1);
            for(let j=0;j<3;j++){
              const y=.021+j*.006;
              line(p.set(x+length,y,z),q.set(x,y,z),gold,.03,1.45,i%2?white:gold);
            }
          }
        }
        for(let k=0;k<5;k++){
          const x=a*3.3*((k/5+8-travel)%1-.5);
          for(const d of [-1,1])line(p.set(x,.023,side*(b+.52)),q.set(x+.128,.023,side*(b+.52+d*.082)),white,.91);
        }
      }
    };
  }
  return (t,age,fade,fire)=>{
    count=0;draw(t,age,fire);
    geo.setDrawRange(0,count);xyz.needsUpdate=rgb.needsUpdate=true;ink.opacity=fade;
  };
}
