import {skyShader} from './citySky.js?v=253';
import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

// Baked from the city and its sky at 1.5%, 26.5%, 51.5% and 76.5% of a lap.
// No cars, pit boxes or road deck in the capture.
const stops=4;
const sample='textureCubeUV( envMap, envMapRotation * reflectVec, roughness )';
// Four visibility masks, captured with the same cube cameras as the
// reflection probes. Replace only sky pixels, before blending districts.
const radiance=THREE.ShaderChunk.envmap_physical_pars_fragment.replace(sample,
  'districtRadiance(reflectVec,roughness)');
const skyPatch=skyShader+`
uniform sampler2D skyMask,cityA,cityB;
uniform float cityBlend;
uniform vec4 maskCells;
#ifdef ENVMAP_TYPE_CUBE_UV
vec4 districtRadiance(vec3 ray,float rough){
  vec3 a=textureCubeUV(cityA,ray,rough).rgb;
  vec3 b=textureCubeUV(cityB,ray,rough).rgb;
  vec3 c=mix(a,b,cityBlend);
  if(skyReady>.5&&ray.y>0.&&rough<.38){
    vec2 uv=skyUV(ray);
    vec2 local=clamp(vec2(uv.x,.5+.5*uv.y),vec2(.005),vec2(.995))*.5;
    float ma=texture2D(skyMask,local+maskCells.xy).r;
    float mb=texture2D(skyMask,local+maskCells.zw).r;
    float visibility=mix(ma,mb,cityBlend)*smoothstep(0.,.045,ray.y)*(1.-smoothstep(.15,.38,rough));
    if(visibility>.005){
      vec3 sky=citySkyColor(uv,1.+rough*12.);
      c+=visibility*sky-mix(ma*a,mb*b,cityBlend)*smoothstep(0.,.045,ray.y)*(1.-smoothstep(.15,.38,rough));
    }
  }
  return vec4(c,1.);
}
#endif
`;

export function cityReflections(scene,renderer,redraw,sky){
  const loader=new RGBELoader(),cache=new Map(),cars=new WeakMap();
  let current=null;
  function environment(){
    scene.environment=current.maps.find(Boolean)?.texture??null;
    scene.environmentIntensity=current.night ? .86 : .92;
  }
  function load(set,index){
    const url='./assets/env/city/'+set.key+'-'+index+'.hdr';
    loader.load(url,texture=>{
      // Spread convolution work across frames, outside the render pass.
      set.queue.push({index,texture});
      if(set.queue.length===1)requestAnimationFrame(()=>filter(set));
    },undefined,()=>console.warn('City reflection unavailable',url));
  }
  function filter(set){
    const {index,texture}=set.queue[0];
    if(cache.get(set.key)===set){
      const generator=new THREE.PMREMGenerator(renderer);
      try{
        const rt=generator.fromEquirectangular(texture);
        rt.texture.name=set.key+'-'+index;
        set.maps[index]=rt;
      }finally{generator.dispose()}
      if(current===set){environment();redraw()}
    }
    texture.dispose();
    set.queue.shift();
    if(set.queue.length)requestAnimationFrame(()=>filter(set));
  }

  function select(id,night){
    if(id!=='tokyo'&&id!=='vegas'){
      current=null;
      return;
    }
    const key=id+(night?'-night':'-day');
    // Keep both lighting states for the current city. Other cities can
    // reload from the HTTP cache without retaining their GPU targets.
    for(const [k,set] of cache)if(set.id!==id){
      for(const rt of set.maps)rt?.dispose();
      cache.delete(k);
    }
    if(!cache.has(key)){
      const set={key,id,night,maps:Array(stops).fill(null),queue:[]};
      cache.set(key,set);
      for(let i=0;i<stops;i++)load(set,i);
    }
    current=cache.get(key);
    environment();
  }

  function bind(car,shared){
    if(!current||cars.has(car))return;
    const uniforms={...sky,maskCells:{value:new THREE.Vector4()},cityA:{value:null},cityB:{value:null},cityBlend:{value:0}};
    cars.set(car,uniforms);
    const materials=new Map();
    function paint(material){
      if(!material?.isMeshStandardMaterial)return material;
      if(materials.has(material))return materials.get(material);
      // Imported models share a template with the workshop. Keep uniforms
      // private to this racer and leave the template unchanged.
      const local=shared?material.clone():material;
      local.onBeforeCompile=shader=>{
        Object.assign(shader.uniforms,uniforms);
        shader.fragmentShader=shader.fragmentShader.replace('#include <envmap_physical_pars_fragment>',skyPatch+radiance);
      };
      local.customProgramCacheKey=()=> 'city-road-reflections-v2';
      materials.set(material,local);
      return local;
    }
    car.rootGroup.traverse(obj=>{
      if(obj.isMesh)obj.material=Array.isArray(obj.material)?obj.material.map(paint):paint(obj.material);
    });
  }

  function update(entities,distances,length){
    if(!current||!scene.environment)return;
    for(let i=0;i<entities.length;i++){
      const u=cars.get(entities[i]);
      if(!u)continue;
      const x=(distances[i]/length-.015)*stops,base=Math.floor(x),t=x-base;
      const j=(base%stops+stops)%stops;
      const next=(j+1)%stops;
      u.maskCells.value.set((j%2)*.5,j<2?.5:0,(next%2)*.5,next<2?.5:0);
      u.cityA.value=current.maps[j]?.texture??scene.environment;
      u.cityB.value=current.maps[next]?.texture??scene.environment;
      u.cityBlend.value=t*t*(3-2*t);
    }
  }
  return {select,bind,update};
}
