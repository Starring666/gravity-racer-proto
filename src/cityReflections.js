import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

// Baked from the city and its sky at 1.5%, 26.5%, 51.5% and 76.5% of a lap.
// No cars, pit boxes or road deck in the capture.
const stops=4;
const sample='textureCubeUV( envMap, envMapRotation * reflectVec, roughness )';
const radiance=THREE.ShaderChunk.envmap_physical_pars_fragment.replace(sample,
  'mix(textureCubeUV(cityA, reflectVec, roughness),textureCubeUV(cityB, reflectVec, roughness),cityBlend)');

export function cityReflections(scene,renderer,redraw){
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
    const uniforms={cityA:{value:null},cityB:{value:null},cityBlend:{value:0}};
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
        shader.fragmentShader='uniform sampler2D cityA,cityB;\nuniform float cityBlend;\n'+
          shader.fragmentShader.replace('#include <envmap_physical_pars_fragment>',radiance);
      };
      local.customProgramCacheKey=()=> 'city-road-reflections-v1';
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
      u.cityA.value=current.maps[j]?.texture??scene.environment;
      u.cityB.value=current.maps[(j+1)%stops]?.texture??scene.environment;
      u.cityBlend.value=t*t*(3-2*t);
    }
  }
  return {select,bind,update};
}
