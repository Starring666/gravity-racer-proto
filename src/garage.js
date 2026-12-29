// Keep the original studio database read-only. Switching presets never
// discards the user's last imported file or overwrites a legacy car.
function storage(name,record){
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open(name,1);
    open.onupgradeneeded=()=>open.result.createObjectStore('cars');
    open.onerror=open.onblocked=()=>reject(Error('本地车库无法打开'));
    open.onsuccess=()=>{
      const db=open.result,tx=db.transaction('cars',record?'readwrite':'readonly');
      const store=tx.objectStore('cars');
      const request=record?store.put(record,record.slot):store.getAll();
      tx.oncomplete=()=>resolve(request.result);
      tx.onabort=()=>reject(Error('未能保存，请检查本地存储空间'));
      db.close();
    };
  });
}
const database='gravity-lab-models-v1';
const cleanName=s=>String(s||'我的赛车').replace(/[^\p{L}\p{N} ._()-]/gu,'').trim().slice(0,22)||'我的赛车';
let w11;
async function prepare(record){
  if(record.kind==='stock')return null;
  const {prepareFacetCar}=await import('./facetCar.js?v=230');
  if(record.kind==='w11'){
    if(!w11){
      const response=await fetch(new URL('../assets/w11.glb?v=230',import.meta.url));
      if(!response.ok)throw Error('W11 模型加载失败，请重试');
      w11=await response.arrayBuffer();
    }
    return prepareFacetCar(w11);
  }
  return prepareFacetCar(record.buffer,record);
}

export async function loadGarage(cars,labels){
  const models=new Map(),original=cars.map(c=>({...c})),names=labels.slice();
  const slots=cars.map((_,slot)=>({slot,kind:'stock'}));
  const records=await Promise.all(['gravity-lab-facets-v1',database].map(name=>storage(name).catch(()=>[])));
  for(const old of records[0]){
    if(slots[old.slot])Object.assign(slots[old.slot],{kind:'legacy',legacy:{...old,legacy:true,kind:'legacy'}});
  }
  for(const r of records[1])if(slots[r.slot])Object.assign(slots[r.slot],r);
  function assign(i,record,template){
    const meta=cars[i],old=models.get(i);
    Object.assign(meta,original[i],{pitName:original[i].pitName});
    labels[i]=names[i];
    if(template){
      models.set(i,template);
      const builtin=record.kind==='w11';
      const name=builtin?'奔驰 W11':cleanName(record.name);
      meta.name=labels[i]=name.slice(0,14);
      meta.pitName=builtin?'Mercedes W11':name;
      meta.code=builtin?'W11':'V4'+(i+1);
      const color=builtin?'#00bda9':record.settings?.color;
      if(/^#[0-9a-f]{6}$/i.test(color)){
        meta.colorCss=color;meta.paintColor=parseInt(color.slice(1),16);
      }
    }else models.delete(i);
    document.querySelector('#car-tune-selector [data-car="'+i+'"]').textContent=labels[i];
    if(i>0)document.getElementById('btn-car'+(i+1)).textContent='+'+(i+1)+(template?meta.code:'');
    const mobile=document.querySelector('[data-mcar="'+(i+1)+'"]');
    if(mobile)mobile.textContent='+'+(i+1)+' '+labels[i];
    if(old&&old!==template)old.dispose();
  }
  const url=new URL(location.href);
  const demo=url.searchParams.get('model')==='w11';
  for(const s of slots){
    if(!s.slot&&demo)s.kind='w11';
    const record=s[s.kind]||s;
    if(s.kind==='stock')continue;
    try{assign(s.slot,record,await prepare(record))}
    catch(error){s.kind='stock';console.warn('车型加载失败',error)}
  }
  return {
    get:i=>models.get(i),
    async open(i,renderer,apply,allowed){
      const {chooseModel}=await import('./modelPicker.js?v=244');
      chooseModel(slots[i],original[i],renderer,prepare,async(record,template)=>{
        if(!allowed())throw Error('请回到单机车库再更换车型');
        const s=slots[i],kind=record.kind,custom=kind==='custom'?record:s.custom;
        await storage(database,{slot:i,kind,custom});
        s.kind=kind;s.custom=custom;
        if(i===0&&demo){
          url.searchParams.delete('model');
          history.replaceState(null,'',url);
        }
        assign(i,record,template);
        apply();
      });
    }
  };
}
