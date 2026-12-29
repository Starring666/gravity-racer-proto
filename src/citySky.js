import * as THREE from 'three';

// The dome and glossy bodywork use the same world direction and clock.
// Only the upper hemisphere is stored. The atmosphere hides the lower edge.
export const skyShader=/* glsl */`
uniform sampler2D skylineTexture, polarCurtain;
uniform float skyTime, skyNight, skyTokyo, skyReady;
uniform vec4 meteor;
vec2 skyUV(vec3 d){
  return vec2(atan(d.z,d.x)*0.1591549431+.5,asin(clamp(d.y,-1.,1.))*.6366197724);
}
vec3 citySkyColor(vec2 uv,float blur){
  float h=max(uv.y,0.);
  if(skyNight<.5){
    float wind=.267+.012*sin(skyTime*.061);
    vec2 coord=vec2(uv.x+wind+.003*sin(6.*h+skyTime*.125),h);
    vec3 c=texture2D(skylineTexture,coord,blur).rgb;
    c*=vec3(1.1,1.32,1.58);
    c+=vec3(1.35,1.17,.98)*smoothstep(.48,1.05,c.r);
    return mix(vec3(.78,.86,.98)*(.67+.33*smoothstep(-.55,0.,uv.y)),c,smoothstep(.0,.135,h));
  }
  float angle=uv.x*6.2831853;
  vec2 stars=vec2(uv.x+mix(.006,.06,skyTokyo),h);
  vec3 c=texture2D(skylineTexture,stars,blur).rgb;
  float wink=sin(skyTime*2.2+411.*c.g+sin(angle*8.)*13.);
  c*=mix(vec3(1.65,.82,1.14),vec3(.91,1.12,1.6),skyTokyo);
  c*=1.7+.32*wink*smoothstep(.18,.65,c.b);
  if(skyTokyo>.5){
    float wave=sin(angle*3.+skyTime*.19);
    vec2 pos=vec2(uv.x+.009*skyTime+.017*wave+.014*h,
      h+.026*wave+.012*sin(angle*7.-skyTime*.31));
    vec3 veil=texture2D(polarCurtain,pos,blur).rgb;
    float rays=veil.g*veil.g;
    float violet=max(0.,veil.b-veil.g*.74);
    c+=(vec3(.055,.95,.68)*rays+vec3(.35,.07,.95)*violet*.74+
       vec3(.46,.1,.3)*veil.r*veil.r)*(.84+.28*sin(angle*4.+skyTime*.53));
  }
  if(meteor.w>0.){
    vec2 p=vec2(fract(uv.x-meteor.x+.5)-.5,h-meteor.y);
    float trail=p.x*meteor.z;
    float falloff=abs(p.y-1.85*trail);
    c+=vec3(.56,.8,1.)*meteor.w*(1.-smoothstep(.0,.0038,falloff))*
      smoothstep(-.002,.001,trail)*(1.-smoothstep(.0,.055,trail));
  }
  vec3 horizon=mix(vec3(.38,.105,.046),vec3(.118,.052,.23),skyTokyo);
  return c*smoothstep(.0,.065,h)+horizon*exp(-abs(uv.y)*10.)+vec3(.004,.009,.026);
}
`;

export function createCitySky(parent,renderer,mobile,redraw,fallback){
  const loader=new THREE.TextureLoader();
  const width=mobile||renderer.capabilities.maxTextureSize<4096?2048:4096;
  const uniforms={
    skylineTexture:{value:null},polarCurtain:{value:null},skyMask:{value:null},
    skyTime:{value:0},skyNight:{value:0},skyTokyo:{value:0},skyReady:{value:0},
    meteor:{value:new THREE.Vector4(0,0,1,0)}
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
    set('polarCurtain',night&&id==='tokyo'?'curtain-2048.webp':null);
    set('skylineTexture',id?(night?'galaxy-':'clouds-')+width+'.webp':null,true);
    refresh();
  }
  function tick(dt){
    if(!dome.visible||reduced.matches)return;
    const t=uniforms.skyTime.value+=Math.min(.25,dt);
    const cycle=Math.floor(t/19),p=(t%19-5)/.87;
    const sign=cycle%2?1:-1;
    uniforms.meteor.value.set((.57+.382*cycle)%1-sign*p*.124,.39+.16*Math.sin(cycle*17)-p*.229,
      sign,p>0&&p<1?1.8*Math.sin(Math.PI*p):0);
  }
  return {uniforms,select,tick};
}
