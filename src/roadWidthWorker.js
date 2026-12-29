import {solveWidth} from './roadWidth.js?v=250';

let template;
self.onmessage=({data})=>{
  if(data.seed){template=data.seed;return}
  const result=solveWidth(template,data.delta);
  self.postMessage({id:data.id,result},[result.physics.buffer,result.normals.buffer]);
};
