import * as THREE from 'three';

// The dome and glossy bodywork use the same world direction and clock.
// Only the upper hemisphere is stored. The atmosphere hides the lower edge.
export const skyShader=/* glsl */`
uniform sampler2D skylineTexture;
uniform float skyTime, skyNight, skyTokyo, skyReady;
vec2 skyUV(vec3 d){
  return vec2(atan(d.z,d.x)*0.1591549431+.5,asin(clamp(d.y,-1.,1.))*.6366197724);
}
vec3 citySkyColor(vec2 uv,float blur){
  float h=max(uv.y,0.);
  float wind=.267+.008*sin(skyTime*.042);
  vec2 coord=vec2(uv.x+wind+.0015*sin(6.*h+skyTime*.08),h);
  vec3 c=texture2D(skylineTexture,coord,blur).rgb;
  if(skyNight<.5){
    c*=vec3(1.06,1.17,1.29);
    c+=vec3(.64,.59,.5)*smoothstep(.58,1.,c.r);
    return mix(vec3(.72,.79,.87)*(.67+.33*smoothstep(-.55,0.,uv.y)),c,smoothstep(.0,.12,h));
  }
  // Scattered city light catches low cloud bases, fading toward the zenith.
  float haze=exp(-abs(uv.y)*6.);
  float cover=smoothstep(.18,.84,c.r)*smoothstep(.0,.09,h);
  vec3 glow=mix(vec3(.079,.048,.032),vec3(.041,.052,.064),skyTokyo);
  vec3 air=vec3(.0025,.005,.012)+vec3(.005,.009,.015)*exp(-h*3.);
  return air+glow*(haze+.42*cover*exp(-h*1.7));
}
`;

export function createCitySky(parent,renderer,mobile,redraw,fallback){
  const loader=new THREE.TextureLoader();
  const width=mobile||renderer.capabilities.maxTextureSize<4096?2048:4096;
  const uniforms={
    skylineTexture:{value:null},skyMask:{value:null},
    skyTime:{value:0},skyNight:{value:0},skyTokyo:{value:0},skyReady:{value:0},
  };
  const material=new THREE.ShaderMaterial({
    uniforms,depthWrite:false,depthFunc:THREE.LessEqualDepth,side:THREE.BackSide,
    vertexShader:`varying vec3 direction;
      void main(){
        direction=position;
        vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position=p.xyww;
      }`,
    fragmentShader:skyShader+`
      varying vec3 direction;
      void main(){
        vec2 uv=skyUV(normalize(direction));
        gl_FragColor=vec4(citySkyColor(uv,0.),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const dome=new THREE.Mesh(new THREE.SphereGeometry(1,40,24),material);
  dome.name='City sky';dome.frustumCulled=false;
  // Draw after opaque geometry so buildings and the road reject hidden pixels.
  dome.renderOrder=1000;dome.visible=false;parent.add(dome);
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  const slots=new Map();
  function set(slot,file,color=false){
    const old=slots.get(slot);
    if(old?.file===file)return;
    old?.texture.dispose();slots.delete(slot);
    uniforms[slot].value=null;
    if(!file)return;
    const texture=loader.load('./assets/sky/'+file,map=>{
      if(slots.get(slot)?.texture!==map)return;
      uniforms[slot].value=map;
      refresh();
    },undefined,()=>{
      if(slots.get(slot)?.texture!==texture)return;
      slots.delete(slot);
      if(file.endsWith('4096.webp'))set(slot,file.replace('4096','2048'),color);
    });
    if(color)texture.colorSpace=THREE.SRGBColorSpace;
    if(slot!=='skyMask')texture.wrapS=THREE.RepeatWrapping;
    slots.set(slot,{file,texture});
  }
  function refresh(){
    dome.visible=!!uniforms.skylineTexture.value;
    fallback.visible=!dome.visible;
    uniforms.skyReady.value=Number(dome.visible&&!!uniforms.skyMask.value);
    redraw();
  }
  function select(id,night){
    uniforms.skyTokyo.value=Number(id==='tokyo');
    uniforms.skyNight.value=Number(night);
    set('skyMask',id?id+'.png':null);
    set('skylineTexture',id?'clouds-'+width+'.webp':null,true);
    refresh();
  }
  function tick(dt){
    if(!dome.visible||reduced.matches)return;
    uniforms.skyTime.value+=Math.min(.25,dt);
  }
  return {uniforms,select,tick};
}
