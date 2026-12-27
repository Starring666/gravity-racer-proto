import {sheets,blanks,dimensions,resolveSheet,MAX_POINTS,MAX_SHEETS,validOutline} from './sheetData.js?v=217';
export const current=ui=>ui.build.sheets?.find(p=>p.id===ui.sheetId);
const forms={rect:'方板',taper:'梯形',tri:'三角',oval:'圆片'};
const hex=mat=>'#'+sheets[mat][2].toString(16).padStart(6,'0');
export function makePanel(ui,{button,toggles,range}){
  const parts=ui.build.sheets||[],p=current(ui);
  const palette=mat=>'<div class="sheet-materials">'+Object.entries(sheets).map(([key,[name]])=>
    button('fabMat:'+key,'<i style="--metal:'+hex(key)+'"></i>'+name,mat===key?'active':'')).join('')+'</div>';
  const list=parts.length?'<select aria-label="选择板件" id="sheet-list"><option value="">已安装 · '+parts.length+' 件</option>'+
    parts.map((v,i)=>'<option value="'+v.id+'" '+(p===v&&!ui.placing?'selected':'')+'> '+(i+1)+'　'+sheets[v.mat][0]+(v.mirror?'　× 2':'')+'</option>').join('')+'</select>':'';
  if(ui.placing||!p){
    return '<small>FABRICATION　 /　 '+parts.length+' OF '+MAX_SHEETS+'</small><h2>自由制造</h2>'+
      (ui.copy?'<p>在车上点一下，放置所选板件的副本。</p>':
      '<p>选一种材料，再点车身或已装好的板件。按住材料也可以直接拖到车上。</p>'+
      palette(ui.sheetMat)+'<b>起始轮廓</b><div class="sheet-forms">'+Object.entries(forms).map(([k,v])=>
      button('fabForm:'+k,'<svg viewBox="-60 -60 120 120"><polygon points="'+blanks[k].map(([x,y])=>[x*100,-y*100].join(',')).join(' ')+'"/></svg>'+v,ui.form===k?'active':'')).join('')+'</div>'+
      '<p>安装后可加点裁切、翻转或镜像。默认使用原车漆面。</p>')+
      (parts.length?button('fabPick','返回选择板件'):'')+list;
  }
  return '<small>FABRICATION　 /　 '+(parts.indexOf(p)+1)+'</small>'+
    '<div class="wb-line"><h2>'+sheets[p.mat][0]+'</h2><b id="sheet-mass"></b></div>'+
    '<div class="wb-row">'+button('fabNew','＋ 加一块','hot')+button('fabMirror','左右镜像',p.mirror?'active':'')+button('fabCopy','复制')+'</div>'+
    '<div class="wb-row">'+button('fabCenter','车身居中')+button('fabLock',p.locked?'位置已锁定':'锁定位置',p.locked?'active':'')+button('fabDelete','删除板件','danger')+'</div>'+
    '<div id="sheet-compass"><span>随视角裁切</span><b></b></div>'+
    '<svg id="sheet-drawing" viewBox="0 0 280 154" aria-label="自由裁切轮廓"></svg>'+
    '<p>青点与车上同角对应。拖白环换安装点，点边线加点。</p>'+
    '<div class="wb-row">'+button('fabStand','沿底边立起')+button('fabReset','平贴')+button('fabRemovePoint','删点')+'</div>'+
    dimensions.slice(0,3).map(f=>range(f,p[f[0]])).join('')+
    '<b>表面处理</b>'+toggles('fabFinish',{body:'原车漆',raw:'原材料',color:'调色'},p.finish)+
    (p.finish==='color'?'<input type="color" aria-label="板件颜色" id="sheet-color" value="'+p.color+'">':'')+
    palette(p.mat)+'<b>方向</b>'+dimensions.slice(3,6).map(f=>range(f,p[f[0]])).join('')+
    '<b>安装位置</b>'+range(['standoff','支柱高度',0,.75,.005,'mm'],Math.hypot(p.dx,p.dy,p.dz))+
    '<p>沿表面微调，或拖动换面。支柱沿安装面垂直伸出，归零即贴合。</p>'+
    '<div class="wb-row">'+button('nudge:left','←')+button('nudge:up','↑')+button('nudge:down','↓')+button('nudge:right','→')+'</div>'+
    list+
    '<p>拖动板件会重新贴到所指的面。相互贴合的板件独立保存，镜像副本随原件同步。</p>';
}
export function drawing(ui,root){
  const p=current(ui),svg=root.querySelector('#sheet-drawing');
  if(!svg||!p)return;
  const {grams}=resolveSheet(p);
  root.querySelector('#sheet-mass').textContent=(grams*(p.mirror?2:1)).toFixed(2)+' g'+(p.mirror?' / 对':'');
  const [a,b,c,d]=drawingSize(p,ui.orientation);
  const pos=(x,y)=>[140+x*a+y*c,77+x*b+y*d];
  const pts=p.points.map(([x,y])=>pos(x,y));
  svg.dataset.axes=[a,b,c,d].join(',');
  const compass=root.querySelector('#sheet-compass b');
  if(compass)compass.innerHTML=ui.orientation?.front||'车头 →';
  const xy=pts.map(a=>a.join(',')).join(' ');
  const fill=p.finish==='color'?p.color:p.finish==='raw'?hex(p.mat):ui.paint;
  let html='<polygon points="'+xy+'" fill="'+fill+'" stroke="#ffac59" stroke-width="1.5"/>';
  if(ui.snap)for(const [x,y] of [[a,b],[c,d]])html+='<line x1="'+(140-x*.54)+'" y1="'+(77-y*.54)+'" x2="'+(140+x*.54)+'" y2="'+(77+y*.54)+'" stroke="#e6faff" stroke-dasharray="4 4" opacity=".7" pointer-events="none"/>';
  pts.forEach(([x,y],i)=>{
    const [a,b]=pts[(i+1)%pts.length];
    html+='<line data-edge="'+i+'" x1="'+x+'" y1="'+y+'" x2="'+a+'" y2="'+b+'" stroke="transparent" stroke-width="18"/>';
    if(Math.hypot(x-a,y-b)>45)html+='<text x="'+(x+a)/2+'" y="'+((y+b)/2+4)+'" text-anchor="middle" pointer-events="none" fill="white">＋</text>';
  });
  pts.forEach(([x,y],i)=>{
    html+='<g data-vertex="'+i+'"><circle cx="'+x+'" cy="'+y+'" r="12" fill="transparent"/><circle cx="'+x+'" cy="'+y+'" r="5.5" fill="'+(ui.vertex===i?'white':i===0?'#6affe9':'#ff993d')+'" stroke="#2c1f13"/></g>';
  });
  const [px,py]=pos(...p.pivot);
  html+='<g data-pivot transform="translate('+px+' '+py+')"><circle r="12" fill="transparent"/><circle r="8" fill="#181f27" stroke="white" stroke-width="2"/><circle r="2.5" fill="white"/></g>';
  svg.innerHTML=html;
  root.querySelector('[data-do=fabRemovePoint]').disabled=ui.readOnly||p.locked||p.points.length<=3||!p.points[ui.vertex];
}
// Keep narrow pieces large enough to edit using touch.
function drawingSize(p,orientation){
  const ratio=Math.min(4,Math.max(.45,p.length/p.width));
  const [ux,uy,vx,vy]=orientation?.axes||[1,0,0,-1];
  const scale=Math.min(240/(ratio*Math.abs(ux)+Math.abs(vx)),116/(ratio*Math.abs(uy)+Math.abs(vy)));
  return [ux*scale*ratio,uy*scale*ratio,vx*scale,vy*scale];
}
export function drawingPoint(svg,e,p,snap=false,index=null){
  const [a,b,c,d]=svg.dataset.axes.split(',').map(Number);
  const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
  const x=pt.x-140,y=pt.y-77,det=a*d-b*c;
  const distance=snap&&!e.altKey?6*280/svg.getBoundingClientRect().width:0;
  function coord(v,len,i){
    v=Math.max(-.5,Math.min(.5,Math.round(v*200)/200));
    const refs=p.points.flatMap((pt,k)=>k===index?[]:[pt[i],-pt[i]]);
    const match=[0,-.5,.5,-.25,.25,...refs].sort((a,b)=>Math.abs(a-v)-Math.abs(b-v))[0];
    return Math.abs(v-match)*len<distance?match:v;
  }
  return [coord((d*x-c*y)/det,Math.hypot(a,b),0),coord((a*y-b*x)/det,Math.hypot(c,d),1)];
}
export function addVertex(p,i){
  if(p.points.length>=MAX_POINTS)return false;
  const points=p.points.slice(),a=points[i],b=points[(i+1)%points.length];
  points.splice(i+1,0,[(a[0]+b[0])/2,(a[1]+b[1])/2]);
  return validOutline(points)?points:null;
}

// Closest point on the outline if the finger goes outside, including concave cutouts.
export function onSheet(points,[x,y]){
  let inside=false,best=Infinity,result;
  points.forEach(([a,b],i)=>{
    const [c,d]=points[(i+1)%points.length];
    if((b>y)!==(d>y)&&x<a+(c-a)*(y-b)/(d-b))inside=!inside;
    const t=Math.max(0,Math.min(1,((x-a)*(c-a)+(y-b)*(d-b))/((c-a)**2+(d-b)**2)));
    const u=a+(c-a)*t,v=b+(d-b)*t,dist=(u-x)**2+(v-y)**2;
    if(dist<best){best=dist;result=[u,v]}
  });
  return inside?[x,y]:result;
}
