import {copyAction,canFollow,actuatorMass} from './actionData.js?v=225';
// Lengths are in car-local units. Sheet coordinates are fractions of the blank.
export const MM=22.1, MAX_SHEETS=24, MAX_POINTS=20;
export const sheets={
  carbon:['碳纤维',1.55,0x303640,.48,.32],
  alu:['铝合金',2.7,0xb4c0c9,.88,.24],
  pc:['透明板',1.2,0xbfe8ff,.06,.16],
  rubber:['橡胶',1.1,0x17181a,.04,.78],
  brass:['黄铜',8.5,0xca9239,.78,.3],
  plastic:['塑料',1.04,0xece9df,.08,.36]
};
export const blanks={
  rect:[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]],
  taper:[[-.5,-.5],[.5,-.5],[.31,.5],[-.31,.5]],
  tri:[[-.5,-.5],[.5,-.5],[0,.5]],
  oval:Array.from({length:12},(_,i)=>[.5*Math.cos(i*Math.PI/6),.5*Math.sin(i*Math.PI/6)])
};
export const dimensions=[
  ['length','长',.06,3.6,.005,'mm'],['width','宽',.04,2.4,.005,'mm'],['thick','厚',.009,.25,.001,'mm'],
  ['spin','平面旋转',-180,180,1,'°'],['bend','绕长边翻转',-180,180,1,'°'],['tilt','绕短边翻转',-180,180,1,'°'],
  ['dx','前后',-2,2,.005,'mm'],['dy','高低',-1.5,1.5,.005,'mm'],['dz','左右',-2,2,.005,'mm']
];
export function newSheet(id,mat,blank,hit){
  return {id,mat,at:hit.at,n:hit.n,pivot:[0,0],points:blanks[blank].map(p=>p.slice()),length:.74,width:.31,thick:.033,
    spin:0,tilt:0,bend:0,dx:0,dy:0,dz:0,finish:'body',color:'#e33a25',mirror:false};
}
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=v=>v.map(x=>x/Math.hypot(...v));
const add=(a,b,k)=>a.map((x,i)=>x+b[i]*k);
const turn=(u,v,degrees)=>{
  const r=degrees*Math.PI/180,c=Math.cos(r),s=Math.sin(r);
  return [u.map((x,i)=>x*c+v[i]*s),v.map((x,i)=>x*c-u[i]*s)];
};
function polygon(points){
  let area=0,x=0,y=0;
  points.forEach(([a,b],i)=>{
    const [c,d]=points[(i+1)%points.length],k=a*d-b*c;
    area+=k;x+=(a+c)*k;y+=(b+d)*k;
  });
  return [area/2,x/(3*area),y/(3*area)];
}
function vector(v,n,limit){
  return Array.isArray(v)&&v.length===n&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<=limit);
}
export function validOutline(p){
  if(!Array.isArray(p)||p.length<3||p.length>MAX_POINTS||!p.every(v=>vector(v,2,.50001))||polygon(p)[0]<.01)return false;
  const side=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  for(let i=0;i<p.length;i++){
    const a=p[i],b=p[(i+1)%p.length];
    if(Math.hypot(b[0]-a[0],b[1]-a[1])<.035)return false;
    for(let j=i+2;j<p.length;j++){
      if(i===0&&j===p.length-1)continue;
      const c=p[j],d=p[(j+1)%p.length];
      if([0,1].some(k=>Math.max(a[k],b[k])<Math.min(c[k],d[k])||Math.min(a[k],b[k])>Math.max(c[k],d[k])))continue;
      if(side(a,b,c)*side(a,b,d)<=0&&side(c,d,a)*side(c,d,b)<=0)return false;
    }
  }
  return true;
}
export function copySheets(list){
  if(list==null)return [];
  if(!Array.isArray(list)||list.length>MAX_SHEETS)return null;
  const ids=new Set(),out=[];
  for(const p of list){
    if(!p||typeof p.id!=='string'||!/^p_[a-z0-9_]{1,48}$/.test(p.id)||ids.has(p.id)||
      !Object.hasOwn(sheets,p.mat)||typeof p.mat!=='string'||!vector(p.at,3,5)||!vector(p.n,3,1.001)||
      Math.abs(Math.hypot(...p.n)-1)>.001||!validOutline(p.points)||!vector(p.pivot,2,.50001)||typeof p.mirror!=='boolean'||
      !['body','raw','color'].includes(p.finish)||typeof p.color!=='string'||!/^#[a-f0-9]{6}$/i.test(p.color)||
      !dimensions.every(([key,,lo,hi])=>Number.isFinite(p[key])&&p[key]>=lo&&p[key]<=hi))return null;
    ids.add(p.id);
    const item={id:p.id,mat:p.mat,pivot:p.pivot.slice(),at:p.at.slice(),n:p.n.slice(),points:p.points.map(v=>v.slice()),mirror:p.mirror,finish:p.finish,color:p.color};
    for(const [key] of dimensions)item[key]=p[key];
    if(p.action!=null){
      item.action=copyAction(p.action);
      if(!item.action)return null;
    }
    if(p.locked)item.locked=true;
    out.push(item);
  }
  if(out.some(p=>p.action?.trigger==="follow"&&!canFollow(out,p.id,p.action.source)))return null;
  return out;
}
export function resolveSheet(p,mirror=false){
  let n=unit(p.n),v=unit(cross(n,Math.abs(n[0])>.96?[0,0,1]:[1,0,0])),u=cross(v,n);
  [u,v]=turn(u,v,p.spin);
  [v,n]=turn(v,n,p.bend);
  [n,u]=turn(n,u,p.tilt);
  const origin=add(p.at,[p.dx,p.dy,p.dz],1);
  const anchor=add(add(origin,u,-p.length*p.pivot[0]),v,-p.width*p.pivot[1]);
  const [fraction,x,y]=polygon(p.points);
  const center=add(add(add(anchor,u,p.length*x),v,p.width*y),n,p.thick*.48);
  const area=fraction*p.length*p.width;
  const plateGrams=area*p.thick*(MM/10)**3*sheets[p.mat][1];
  // Tapered aluminium spacer, with its wider end on the mounting surface.
  const postRadius=Math.min(.024,p.width*.22,p.length*.22);
  const r=1.35,height=Math.hypot(p.dx,p.dy,p.dz);
  const volume=Math.PI*postRadius**2*height*(1+r+r*r)/3;
  const grams=plateGrams+actuatorMass(p.action)+volume*(MM/10)**3*sheets.alu[1];
  if(height){
    const postCenter=add(p.at,[p.dx,p.dy,p.dz],(r*r+2*r+3)/(4*(r*r+r+1)));
    for(let i=0;i<3;i++)center[i]+=(postCenter[i]-center[i])*(1-plateGrams/grams);
  }
  // Estimate drag from the face and leading edges. Fixed to the car, no per-frame mesh sampling.
  const edge=p.thick*(p.width*Math.abs(u[0])+p.length*Math.abs(v[0]));
  return {type:'sheet',sheet:p,mirror,u,v,n,anchor,area,grams,postRadius,x:center[0],y:center[1],z:center[2]*(mirror?-1:1),
    dragDelta:area*(.013+.46*n[0]**2)+edge*.28,downforceCoef:.24*area*n[0]*n[1]};
}
