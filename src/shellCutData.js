export const cutSides = {
  rear: {axis:0, sign:-1, label:'车尾'},
  front:{axis:0, sign:1, label:'车头'},
  left: {axis:2, sign:-1, label:'左侧'},
  right:{axis:2, sign:1, label:'右侧'},
};

export function readShellCut(value) {
  if (!value || !['remove','release'].includes(value.mode)) return null;
  const trigger=value.trigger==='speed'?'speed':'time';
  const min=trigger==='speed'?5:0.5, max=trigger==='speed'?300:120;
  const threshold=Number.isFinite(value.threshold)?value.threshold:5;
  const base={mode:value.mode,trigger,threshold:Math.min(max,Math.max(min,threshold))};
  if(value.path){
    const vector=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<=32);
    if(!vector(value.q,4)||Math.abs(Math.hypot(...value.q)-1)>.001||
      !Array.isArray(value.path)||value.path.length<3||value.path.length>48||
      !value.path.every(p=>vector(p,2)))return null;
    return {...base,q:value.q.slice(),path:value.path.map(p=>p.slice()),flip:!!value.flip,
      through:!!value.through,mirror:!!value.mirror};
  }
  if(!Object.hasOwn(cutSides,value.side)||!Number.isFinite(value.depth))return null;
  return {...base,side:value.side,depth:Math.max(.01,Math.min(1,value.depth))};
}
