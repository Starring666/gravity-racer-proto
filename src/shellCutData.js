export const cutSides = {
  rear: {axis:0, sign:-1, label:'车尾'},
  front:{axis:0, sign:1, label:'车头'},
  left: {axis:2, sign:-1, label:'左侧'},
  right:{axis:2, sign:1, label:'右侧'},
};

export function readShellCut(value) {
  if (!value || !Object.hasOwn(cutSides,value.side) || !Number.isFinite(value.depth) ||
      !['remove','release'].includes(value.mode)) return null;
  const trigger=value.trigger==='speed'?'speed':'time';
  const min=trigger==='speed'?5:0.5, max=trigger==='speed'?300:120;
  const threshold=Number.isFinite(value.threshold)?value.threshold:5;
  return {
    side:value.side,
    depth:Math.max(0.01,Math.min(1,value.depth)),
    mode:value.mode,
    trigger,
    threshold:Math.min(max,Math.max(min,threshold)),
  };
}
