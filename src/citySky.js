import * as THREE from 'three';

// The dome and glossy bodywork use the same world direction and clock.
// Only the upper hemisphere is stored. The atmosphere hides the lower edge.
export const skyShader=/* glsl */`
uniform sampler2D skylineTexture, starMap, polarCurtain;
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
  float haze=exp(-abs(uv.y)*10.);
  float cover=smoothstep(.18,.84,c.r)*smoothstep(.0,.09,h);
  vec3 glow=mix(vec3(.024,.014,.007),vec3(.007,.011,.018),skyTokyo);
  vec3 air=vec3(.0009,.0016,.0037)+vec3(.0013,.002,.0036)*exp(-h*3.);
  vec3 sky=air+glow*haze+vec3(.004,.006,.009)*cover*exp(-h*1.7);
  // Keep the star map's luminance detail without the baked magenta tint.
  vec2 stars=vec2(uv.x+mix(.006,.06,skyTokyo),h);
  float light=dot(texture2D(starMap,stars,blur).rgb,vec3(.213,.715,.072));
  vec3 distant=mix(vec3(.14,.34,.86),vec3(.78,.88,1.),smoothstep(.24,.82,light))*light*(.31+.46*light);
  if(skyTokyo>.5){
    float a=uv.x*6.2831853;
    float wave=sin(3.*a+skyTime*.105);
    vec2 pos=vec2(uv.x+.003*skyTime+.017*wave+.014*h,
                  h+.026*wave+.012*sin(7.*a-skyTime*.16));
    float veil=texture2D(polarCurtain,pos,blur).g;
    distant+=vec3(.041,.112,.074)*veil*veil*(.9+.1*sin(4.*a+skyTime*.25));
  }
  return sky+1.25*distant*smoothstep(.0,.15,h)*(1.-.92*cover);
}
`;

export function createCitySky(parent,renderer,mobile,redraw,fallback){
  const loader=new THREE.TextureLoader();
  const width=mobile||renderer.capabilities.maxTextureSize<4096?2048:4096;
  const uniforms={
    skylineTexture:{value:null},starMap:{value:null},polarCurtain:{value:null},skyMask:{value:null},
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
    set('starMap',night&&id?'galaxy-'+width+'.webp':null,true);
    set('polarCurtain',night&&id==='tokyo'?'curtain-2048.webp':null);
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
