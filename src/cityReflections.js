import {preview} from './cityPreview.js?v=258';
import {skyShader} from './citySky.js?v=256';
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

// Expand to the native 128px-face CubeUV layout. The first frame and full
// probes use the same shader defines, including during a network failure.
function bootProbe(key) {
  const encoded=atob(preview[key]);
  const pixels=new Uint16Array(384*512*4);
  const linear=Uint16Array.from({length:256},(_,i)=>THREE.DataUtils.toHalfFloat((i/104)**2));
  for(let y=0;y<512;y++)for(let x=0;x<384;x++){
    const i=4*(y*384+x), p=3*((y>>3)*48+(x>>3));
    pixels[i]=linear[encoded.charCodeAt(p)];
    pixels[i+1]=linear[encoded.charCodeAt(p+1)];
    pixels[i+2]=linear[encoded.charCodeAt(p+2)];
    pixels[i+3]=0x3c00;
  }
  const map=new THREE.DataTexture(pixels,384,512,THREE.RGBAFormat,THREE.HalfFloatType);
  map.name=key+'-preview';
  map.mapping=THREE.CubeUVReflectionMapping;
  map.minFilter=map.magFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  return map;
}

export function cityReflections(scene,renderer,redraw,sky){
  const loader=new RGBELoader(),cache=new Map(),cars=new WeakMap();
  let current=null;
  function environment(){
    const full=current.maps.find(Boolean);
    if(full){
      current.preview?.dispose();
      current.preview=null;
    }else current.preview??=bootProbe(current.key);
    scene.environment=full?.texture??current.preview;
    scene.environmentIntensity=current.night ? .86 : .92;
  }

  // Keep the embedded probe until at least one full district is usable.
  // Re-read on retry, including when a stale HTTP cache returned a bad body.
  async function load(set,index,attempt=0){
    if(cache.get(set.key)!==set || renderer.getContext().isContextLost())return;
    const url='./assets/env/city/'+set.key+'-'+index+'.hdr';
    const controller=new AbortController();
    set.requests.add(controller);
    const timer=setTimeout(()=>controller.abort(),8000);
    try {
      const response=await fetch(url,{cache:attempt?'reload':'default',signal:controller.signal});
      if(!response.ok)throw Error('HTTP '+response.status);
      const bytes=await response.arrayBuffer();
      if(cache.get(set.key)!==set)return;
      set.queue.push({index,bytes,attempt});
      if(set.queue.length===1)set.frame=requestAnimationFrame(()=>filter(set));
    }catch(error){
      retry(set,index,attempt,error);
    }finally{
      clearTimeout(timer);
      set.requests.delete(controller);
    }
  }
  function retry(set,index,attempt,error){
    if(cache.get(set.key)!==set)return;
    if(attempt<2){
      set.retry[index]=setTimeout(()=>load(set,index,attempt+1),attempt?3500:450);
    }else{
      set.failed.add(index);
      console.warn('City reflection unavailable',set.key,index,error);
    }
  }
  function filter(set){
    if(cache.get(set.key)!==set)return;
    const {index,bytes,attempt}=set.queue.shift();
    let texture;
    try{
      // All shipped city probes have the same resolution and shader layout.
      const data=loader.parse(bytes);
      if(data.width!==512 || data.height!==256 || !data.data.some(v=>v!==0&&v!==0x3c00))
        throw Error('Invalid city probe');
      texture=new THREE.DataTexture(data.data,data.width,data.height,THREE.RGBAFormat,data.type);
      texture.colorSpace=THREE.LinearSRGBColorSpace;
      texture.minFilter=texture.magFilter=THREE.LinearFilter;
      texture.flipY=true;
      texture.needsUpdate=true;
      set.generator??=new THREE.PMREMGenerator(renderer);
      const rt=set.generator.fromEquirectangular(texture);
      rt.texture.name=set.key+'-'+index;
      set.maps[index]=rt;
      if(current===set){environment();redraw()}
    }catch(error){
      retry(set,index,attempt,error);
    }finally{
      texture?.dispose();
      if(set.queue.length)set.frame=requestAnimationFrame(()=>filter(set));
      else {set.generator?.dispose();set.generator=null}
    }
  }

  function release(set){
    cache.delete(set.key);
    cancelAnimationFrame(set.frame);
    for(const controller of set.requests)controller.abort();
    for(const timer of set.retry)clearTimeout(timer);
    set.queue.length=0;
    set.generator?.dispose();
    set.preview?.dispose();
    for(const rt of set.maps)rt?.dispose();
  }
  function reset(){
    current=null;
    for(const set of cache.values())release(set);
  }
  // Fetch the start straight while the transition enters. The remaining
  // districts wait for selection so old and new cities do not peak together.
  function prepare(id,night){
    const key=id+(night?'-night':'-day');
    if(!cache.has(key)){
      const set={key,id,night,maps:Array(stops).fill(null),queue:[],requests:new Set(),retry:[],failed:new Set()};
      cache.set(key,set);
      load(set,0);
    }
    return cache.get(key);
  }
  function recoverMissing(){
    if(!current)return;
    for(const index of current.failed)load(current,index);
    current.failed.clear();
  }
  window.addEventListener('online',recoverMissing);
  function select(id,night){
    for(const set of cache.values())if(set.id!==id)release(set);
    if(id!=='tokyo'&&id!=='vegas'){
      current=null;
      return;
    }
    current=prepare(id,night);
    recoverMissing();
    if(!current.started){
      current.started=true;
      for(let i=1;i<stops;i++)load(current,i);
    }
    environment();
  }

  function bind(car,shared){
    if(!current||cars.has(car))return;
    const uniforms={...sky,maskCells:{value:new THREE.Vector4()},cityA:{value:null},cityB:{value:null},cityBlend:{value:0}};
    const owned=new Set();
    cars.set(car,{uniforms,owned});
    const materials=new Map();
    function paint(material,fromTemplate){
      if(!material?.isMeshStandardMaterial)return material;
      if(materials.has(material))return materials.get(material);
      // Imported models share a template with the workshop. Keep uniforms
      // private to this racer and leave the template unchanged.
      const local=fromTemplate?material.clone():material;
      if(fromTemplate)owned.add(local);
      local.onBeforeCompile=shader=>{
        Object.assign(shader.uniforms,uniforms);
        shader.fragmentShader=shader.fragmentShader.replace('#include <envmap_physical_pars_fragment>',skyPatch+radiance);
      };
      local.customProgramCacheKey=()=> 'city-road-reflections-v2';
      materials.set(material,local);
      return local;
    }
    car.rootGroup.traverse(obj=>{
      if(!obj.isMesh)return;
      const clone=shared&&obj.userData.facetShared;
      obj.material=Array.isArray(obj.material)?obj.material.map(m=>paint(m,clone)):paint(obj.material,clone);
    });
  }

  // Template geometry/materials belong to the model library. Only the
  // per-racer reflection material on a shared mesh belongs to this binding.
  function unbind(car){
    const binding=cars.get(car);
    if(!binding)return;
    cars.delete(car);
    for(const mat of binding.owned)mat.dispose();
  }

  function update(entities,distances,length){
    if(!current||!scene.environment)return;
    for(let i=0;i<entities.length;i++){
      const u=cars.get(entities[i])?.uniforms;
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
  return {reset,prepare,select,bind,unbind,update};
}
