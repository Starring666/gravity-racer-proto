// Coordinates refer to the 1774px asset. Extend just the straight wall,
// leaving the metal lip, the lighting and the floor at their native aspect.
export function drawShell(canvas, image, car) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0,0,1774,1057);
  ctx.drawImage(image,0,0,1774,370,0,0,1774,370);
  ctx.drawImage(image,0,370,1774,135,0,370,1774,305);
  ctx.drawImage(image,0,505,1774,382,0,675,1774,382);
  const w = car.clientWidth / canvas.clientWidth * 1774;
  if (!w) return;
  const y=738;
  ctx.save();
  ctx.beginPath();
  ctx.rect(311,y,1152,19);
  ctx.clip();
  ctx.translate(887,y);
  ctx.scale(1,-.55);
  ctx.globalAlpha=.29;
  ctx.filter='blur(6px)';
  ctx.drawImage(car,-w/2,0,w,w*car.height/car.width);
  ctx.restore();
  const shade=ctx.createRadialGradient(0,0,0,0,0,1);
  shade.addColorStop(0,'#000');
  shade.addColorStop(1,'#0000');
  ctx.save();
  ctx.translate(887,y);
  ctx.scale(w*.57,13);
  ctx.fillStyle=shade;
  ctx.fillRect(-1,-1,2,2);
  ctx.restore();
}

// Build a smooth envelope from the actual orthographic side silhouette once
// per model. Extend it upstream and downstream, then advect wisps along it.
export function createFlow(canvas,{roof,width,height,cd}) {
  const ctx=canvas.getContext('2d');
  const start=(1152-width)/2, end=start+width;
  const samples=[];
  for(let x=0; x<=1152; x+=4) {
    const u=(x-start)/width;
    const wake=Math.max(0,x-end);
    let top=0;
    for(let j=0;j<roof.length;j+=3) {
      const d=(u-j/roof.length)*width;
      const spread=d>0 ? 195 : 120;
      top=Math.max(top,roof[j]*height*Math.exp(-d*d/(spread*spread)));
    }
    samples.push({x,top,wake:1-Math.exp(-((wake/97)**2))});
  }
  // Round off the join between the bonnet, cabin and wing envelopes.
  const heights=samples.map(s=>s.top);
  samples.forEach((s,i)=>{
    let sum=0, weights=0;
    for(let j=Math.max(0,i-22); j<=Math.min(i+22,heights.length-1); j++) {
      const weight=23-Math.abs(i-j);
      sum+=heights[j]*weight;
      weights+=weight;
    }
    s.top=sum/weights;
  });
  function draw(t,speed) {
    ctx.clearRect(0,0,1152,410);
    if (!speed) return;
    ctx.globalCompositeOperation='lighter';
    const strength=Math.sqrt(speed/120);
    for(let i=0;i<9;i++) {
      const f=(i+1)/10;
      const path=new Path2D(), eddy=new Path2D();
      for(const {x,top,wake} of samples) {
        const phase=x*.022-t*5+i*.7;
        const ripple=Math.sin(phase)*1.8+Math.sin(phase*.61+i)*1.4;
        const swirl=Math.sin(phase*2+i)*.52+Math.sin(phase*3.3-i)*.26+Math.sin(phase*.83)*.65;
        const turbulence=wake*strength*(.49+cd)*(1-f*.8);
        const level=top+f*(376-top)-turbulence*(height*.35-swirl*63);
        const y=410-level+ripple;
        path.lineTo(x,y);
        if (wake>0) eddy.lineTo(x,y+turbulence*42*Math.sin(phase*2.3+i));
      }
      for(const [thickness,opacity] of [[22,.024],[8,.085],[2.7,.32]]) {
        ctx.strokeStyle='rgba(217,228,245,'+opacity+')';
        ctx.lineWidth=thickness;
        ctx.stroke(path);
      }
      ctx.strokeStyle='rgba(212,222,240,.105)';
      ctx.lineWidth=7;
      ctx.stroke(eddy);
      ctx.strokeStyle='rgba(217,226,249,.2)';
      ctx.lineWidth=2;
      ctx.stroke(eddy);
      const offset=(t*340+i*119)%540;
      const glow=ctx.createLinearGradient(offset-540,0,offset+1080,0);
      for(let k=0;k<3;k++) {
        glow.addColorStop(k/3,'#ffffff00');
        glow.addColorStop((k+.38)/3,'#ffffff88');
        glow.addColorStop((k+.69)/3,'#ffffff00');
      }
      ctx.strokeStyle=glow;
      ctx.lineWidth=2.7;
      ctx.stroke(path);
    }
  }
  return draw;
}
