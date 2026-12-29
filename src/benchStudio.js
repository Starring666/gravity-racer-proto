import * as THREE from 'three';

// Bake the lathe finish, index marks and softbox reflections once per studio.
export function makeStudio(scene) {
  const plate=new THREE.Group();
  scene.add(plate);
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1536;
  const c=canvas.getContext('2d');
  c.translate(768,768);
  const light=c.createLinearGradient(-200,-750,250,750);
  ['#69717a','#4d545d','#363c44','#2b3037'].forEach((v,i)=>light.addColorStop(i/3,v));
  c.fillStyle=light;c.fillRect(-768,-768,1536,1536);
  function ring(r,color,width=1) {
    c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.stroke();
  }
  for(let r=1;r<768;r+=2)ring(r,'rgba(255,255,255,'+(.014+.018*Math.sin(r*77))+')');
  ring(766,'#acafb2',4);ring(750,'#11161c',4);ring(746,'#909599',2);
  ring(670,'#d6e2ea60',2);ring(664,'#00000044',2);
  c.font='500 19px monospace';c.textAlign='center';
  for(let i=0;i<360;i++){
    const major=i%10===0;
    c.fillStyle=i%90===0?'#ff9c42':major?'#ffffffab':'#ffffff52';
    c.fillRect(-1,-735,major?3:1.5,major?32:i%5?10:20);
    if(i%30===0)c.fillText(String(i).padStart(3,'0'),0,-679);
    c.rotate(Math.PI/180);
  }
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
  const top=new THREE.Mesh(new THREE.CircleGeometry(1,160),new THREE.MeshBasicMaterial({map}));
  top.rotation.x=-Math.PI/2;plate.add(top);
  for(const [y,h,r,color] of [[-.035,.068,1,0x424850],[-.078,.018,.995,0x14171a],[-.094,.014,.995,0x807e7a],[-.15,.096,.983,0x21242a]]){
    const rim=new THREE.Mesh(new THREE.CylinderGeometry(r,r,h,160,1,true),new THREE.MeshStandardMaterial({color,metalness:.68,roughness:.34}));
    rim.position.y=y;plate.add(rim);
  }
  const shafts=new THREE.Group();scene.add(shafts);
  const rod=new THREE.CylinderGeometry(.016,.016,1,16);
  const steel=new THREE.MeshStandardMaterial({color:0xb3bec9,metalness:.74,roughness:.25});
  for(let i=0;i<4;i++){
    const m=new THREE.Mesh(rod,steel);m.rotation.x=Math.PI/2;shafts.add(m);
  }
  const guides=new THREE.Group();scene.add(guides);
  const marker=new THREE.MeshBasicMaterial({color:0xffad62});
  const path=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),new THREE.Vector3(0,1,0)]);
  const dash=new THREE.LineDashedMaterial({color:0xffc58c,dashSize:.045,gapSize:.04,transparent:true,opacity:.8});
  for(let i=0;i<4;i++){
    const post=new THREE.Line(path,dash);post.computeLineDistances();
    const collar=new THREE.Mesh(new THREE.CylinderGeometry(.039,.039,.018,20),marker);
    post.add(collar);guides.add(post);
  }
  return {plate,guides,shafts};
}

const ease=t=>t*t*t*(10+t*(-15+6*t));
export function motion(redraw){
  const still=matchMedia('(prefers-reduced-motion: reduce)');
  const pose={inspect:0,yaw:0,pitch:0,zoom:1,lift:0,spread:0,drawer:0,door:0};
  let start,finish,time,ms;
  function sample(){
    if(!finish)return false;
    const t=Math.min(1,(performance.now()-time)/ms);
    for(const k in finish){
      let phase=t;
      // A shell leaving the frame clears the wheels before the camera goes overhead.
      if(finish.lift===2 && start.lift<1.1 && k==='pitch')phase=Math.max(0,(t-.34)/.66);
      if(start.lift===2 && finish.lift===0 && k==='pitch')phase=Math.min(1,t*1.55);
      if(k==='spread')phase=finish.spread?Math.max(0,(t-.22)/.78):Math.min(1,t*1.55);
      pose[k]=start[k]+(finish[k]-start[k])*ease(phase);
    }
    if(t>=1){finish=null;return false}
    redraw();return true;
  }
  function to(goal,duration){
    sample();
    start={...pose};finish={...finish,...goal};
    if('yaw' in goal)start.yaw-=Math.round((start.yaw-goal.yaw)/(2*Math.PI))*2*Math.PI;
    time=performance.now();ms=still.matches?0:duration;
    if(!ms||Object.keys(finish).every(k=>Math.abs(start[k]-finish[k])<.00001)){
      Object.assign(pose,finish);finish=null;
    }
    redraw();
  }
  return {pose,to,sample,get goal(){return finish||pose},
    set(key,val){pose[key]=val;if(finish)delete finish[key];redraw()}};
}
