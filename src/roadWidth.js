// Re-evaluate from the original cross sections, never from the previous
// slider setting. This avoids accumulating drift over repeated edits.
export function offsetVertices(out,base,direction,delta){
  for(let i=0;i<base.length;i++)out[i]=base[i]+direction[i]*delta;
}

export function solveWidth({positions,offsets,indices,deck,deckOffsets},delta){
  const physics=new Float32Array(deck.length),v=new Float64Array(positions.length);
  offsetVertices(physics,deck,deckOffsets,delta);
  offsetVertices(v,positions,offsets,delta);
  // Same face-area-squared weighting as the initial welded road.
  const sums=new Float64Array(v.length);
  for(let i=0;i<indices.length;i+=3){
    const a=3*indices[i],b=3*indices[i+1],c=3*indices[i+2];
    const x=v[b]-v[a],y=v[b+1]-v[a+1],z=v[b+2]-v[a+2];
    const u=v[c]-v[a],w=v[c+1]-v[a+1],h=v[c+2]-v[a+2];
    const nx=y*h-z*w,ny=z*u-x*h,nz=x*w-y*u;
    const area=Math.sqrt(nx*nx+ny*ny+nz*nz);
    if(area<1e-8)continue;
    for(let j=i;j<i+3;j++){
      const k=indices[j]*3;
      sums[k]+=nx*area;sums[k+1]+=ny*area;sums[k+2]+=nz*area;
    }
  }
  const normals=new Float32Array(v.length);
  for(let i=0;i<v.length;i+=3){
    const length=Math.hypot(sums[i],sums[i+1],sums[i+2])||1;
    for(let j=i;j<i+3;j++)normals[j]=sums[j]/length;
  }
  return {physics,normals};
}

// One worker per edited track. Coalesce input while a job runs. Race start
// can explicitly finish the latest job without depending on a worker reply.
export function widthSolver(seed){
  let worker,serial=0,busy=false,target=null;
  function stop(){
    worker?.terminate();
    worker=null;
    busy=false;
  }
  function finish(){
    const t=target;
    if(!t)return;
    target=null;
    t.apply(solveWidth(seed,t.delta));
  }
  function post(){
    if(!worker||busy||!target)return;
    busy=true;
    worker.postMessage({id:target.id,delta:target.delta});
  }
  try{
    worker=new Worker(new URL('./roadWidthWorker.js?v=250',import.meta.url),{type:'module'});
    worker.onmessage=({data})=>{
      busy=false;
      if(target?.id===data.id){
        const {apply}=target;
        target=null;
        apply(data.result);
      }
      post();
    };
    worker.onerror=e=>{e.preventDefault();stop();finish()};
    worker.postMessage({seed});
  }catch{stop()}
  return {
    request(delta,apply){
      target={id:++serial,delta,apply};
      if(worker)post();else finish();
    },
    finish,
    dispose(){target=null;stop()}
  };
}
