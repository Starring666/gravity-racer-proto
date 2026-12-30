import * as THREE from 'three';

// Only during a covered track change. Compile with the game's lights, fog,
// tone mapping and shadow settings, then touch vertex buffers and textures.
export async function warmTrack(renderer,scene,track,stage){
  const gl=renderer.getContext();
  const camera=new THREE.PerspectiveCamera(82,1,.2,2200);
  const {spline}=track;
  const city=spline.id==='tokyo'||spline.id==='vegas';
  await stage('编译光影',city?32:26);
  if(gl.isContextLost())return;
  if(renderer.extensions.has("KHR_parallel_shader_compile"))await renderer.compileAsync(scene,camera);
  else renderer.compile(scene,camera);

  const textures=new Set(), materials=new Set();
  track.group.traverseVisible(node=>{
    if(!node.isMesh)return;
    if(Array.isArray(node.material))for(const m of node.material)materials.add(m);
    else materials.add(node.material);
  });
  for(const material of materials){
    if(!material?.visible)continue;
    for(const tex of Object.values(material)){
      if(tex?.isTexture && !tex.isRenderTargetTexture && tex.image?.width && tex.image.complete!==false)
        textures.add(tex);
    }
  }
  // Yield between uploads on slower devices. Shared maps count only once.
  let uploaded=0, start=0;
  for(const tex of textures){
    if(gl.isContextLost())return;
    if(!uploaded || performance.now()-start>6 || uploaded%8===0){
      await stage('载入纹理',48+Math.floor(22*uploaded/textures.size));
      start=performance.now();
    }
    renderer.initTexture(tex);
    uploaded++;
  }

  // Use the default framebuffer to exercise exactly the race shader variants.
  // The tiny viewport limits fragment work; never change the game camera,
  // drawing buffer size, race clock or car poses.
  const viewport=new THREE.Vector4(),scissor=new THREE.Vector4();
  function draw(){
    renderer.getViewport(viewport);
    renderer.getScissor(scissor);
    const test=renderer.getScissorTest();
    try{
      renderer.setViewport(0,0,4,4);
      renderer.setScissor(0,0,4,4);
      renderer.setScissorTest(true);
      renderer.render(scene,camera);
    }finally{
      renderer.setViewport(viewport);
      renderer.setScissor(scissor);
      renderer.setScissorTest(test);
    }
  }
  const views=spline.id==='tokyo' ? [[126,'大回环'],[344,'绕塔弯'],[948,'鸟居弯']] :
              spline.id==='vegas' ? [[90,'大道'],[360,'城区']] : [];
  await stage('预热全景',70);
  if(gl.isContextLost())return;
  const bounds=new THREE.Box3();
  for(const point of spline.pts)bounds.expandByPoint(point.pos);
  const center=bounds.getCenter(new THREE.Vector3());
  const span=bounds.getSize(new THREE.Vector3());
  camera.position.copy(center);
  camera.position.y=bounds.max.y+Math.max(span.x,span.z)*.76+24;
  camera.up.set(0,0,-1);
  camera.lookAt(center);
  draw();
  for(const [i,[s,label]] of views.entries()){
    await stage('预热'+label,70+Math.round(22*(i+1)/(views.length+1)));
    if(gl.isContextLost())return;
    const {pos,T,U}=spline.sample(s);
    camera.position.copy(pos).addScaledVector(T,-6).addScaledVector(U,2.6);
    camera.up.copy(U);
    camera.lookAt(pos.clone().addScaledVector(T,6));
    draw();
  }
}
