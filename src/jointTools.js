import {jointNames,newLink,sheetKey,primary} from './jointData.js?v=225';
import {assembly} from './alignment.js?v=225';
import {newSheet} from './sheetData.js?v=225';

export const activeLink=ui=>ui.build.links?.find(l=>l.id===ui.linkId);
const tools={
  hinge:'绕轴摆动',slide:'沿轨移动',spring:'拉伸回弹',rod:'传递推拉',bearing:'自由旋转',fixed:'一起运动'
};
const icons={
  hinge:'M4 17 12 10 20 17M4 10a8 8 0 0 1 16 0m-3-2 3 2 2-3M10 10h4',
  slide:'M2 9h6m8 0h6M2 15h6m8 0h6M8 6h8v12H8z',
  spring:'M1 12h3l2-7 3 14 3-14 3 14 3-14 2 7h3',
  rod:'M6 14 16 4m-8 16 10-10M8 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0M22 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  bearing:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  fixed:'M4 4h6v16H4zM14 4h6v16h-6zM2 12h20'
};
export function linkHint(ui){
  if(ui.kind)return ui.start?'再点车身或另一块板，确定第二端':'先点一块板，或从板上拖到另一端';
  return ui.build.links.length?'点连接选中 · 点板件编辑 · 拖动试装':'先选连接方式，再点两个位置';
}
function title(ui,key){
  if(key==='body')return '车身';
  const [id,mirror]=key.split(':'),i=ui.build.sheets.findIndex(s=>s.id===id);
  return (i+1)+'号板'+(mirror==='true'?'·镜':'');
}
const icon=kind=>'<svg viewBox="0 0 24 24"><path d="'+icons[kind]+'"/></svg>';
export function jointPanel(ui,{button,toggles,range}){
  const links=ui.build.links,p=activeLink(ui);
  let html='<small>MECHANISMS　/　'+links.length+'</small><h2>机械连接</h2>';
  if(!ui.build.sheets.length)return html+'<p>先在「制造」里做一块板，或者装上可拆改的双滑轨，直接拨动试试。</p>'+
    button('jointDemo','装上双滑轨示例','hot')+button('tab:make','自己做板件');
  if(ui.kind){
    return html+'<div class="joint-guide">'+icon(ui.kind)+'<strong>'+jointNames[ui.kind]+'</strong><p>'+
      (ui.start?'已选 '+title(ui,sheetKey(ui.start.sheet,ui.start.mirror))+'，点车身或另一块板完成连接。':'在要动的板上点一下，选第一个安装点。')+'</p></div>'+
      '<p>'+({hinge:'第一点是轴心。两点连线也可以用作转轴方向。',slide:'滑轨默认顺着两点连线，也可改成前后、左右或上下。',spring:'两端可以装在不同板件上。没有主连接时，第一块板会沿弹簧方向滑动。',bearing:'第一点是轴心。轴承不设角度限位。',rod:'建议先装两条滑轨或转轴。连杆会尽量保持两端间距。',fixed:'第一块板会跟着第二个部件一起运动。'})[ui.kind]+'</p>'+
      button('jointCancel','取消连接');
  }
  if(p){
    html+='<select id="joint-list" aria-label="已装连接">'+links.map((l,i)=>'<option value="'+l.id+'" '+(l===p?'selected':'')+'>'+(i+1)+' · '+jointNames[l.kind]+'　'+title(ui,l.a.key)+' → '+title(ui,l.b.key)+'</option>').join('')+'</select>';
    const group=assembly(links,p);
    const locked=ui.build.sheets.filter(v=>group.sheets.has(v.id)).every(v=>v.locked);
    if(ui.removing===p.id){
      return html+'<p>选中组包含 '+group.links.length+' 条连接和 '+group.sheets.size+' 块原板。其他独立机构会保留。</p>'+
        button('jointStrip','只拆这组连接，保留板件')+button('jointErase','连同这组板件一起拆','danger')+button('jointBack','取消');
    }
    html+='<div class="joint-actions">'+button('jointRemove','删除此连接','danger')+button('jointGroup','拆整组')+
      button('jointLock',locked?'位置已锁定':'锁定位置',locked?'active':'')+button('jointMirror',p.twin?'取消同步':'整组镜像',p.twin?'active':'')+'</div>'+
      '<div class="wb-row">'+button('jointPlay','拨一下','hot')+button('jointZero','复位')+button('jointRewire','重选两端')+'</div>';
    if(p.twin)html+='<p>左右参数同步。删除仅移除选中的一条连接。</p>';
  }
  html+='<div class="joint-grid">'+Object.keys(tools).map(k=>button('jointTool:'+k,icon(k)+'<b>'+jointNames[k]+'</b><span>'+tools[k]+'</span>')).join('')+'</div>';
  if(!links.length)return html+'<p>选连接方式，再从板件拖到车身或另一块板。完成后直接用手拨动。</p>'+button('jointDemo','添加双滑轨示例');
  if(!p)return html;
  const kind=p.kind;
  if(primary(kind)&&kind!=='fixed'){
    html+='<b>'+ (kind==='slide'?'滑动方向':'轴线方向')+'</b>'+toggles('jointAxis',{x:'前后',y:'上下',z:'左右',line:'两点连线',normal:'垂直板面'},p.axis);
    if(kind==='hinge')html+=range(['limit','单侧转角',5,180,1,'°'],p.limit);
    if(kind==='slide')html+=range(['travel','单侧行程',.03,1.2,.005,'mm'],p.travel);
  }
  if(kind==='spring')html+=range(['stiffness','弹簧硬度',1,100,1,''],p.stiffness)+range(['rest','自然长度比',.45,1.55,.01,'%'],p.rest);
  if(kind!=='fixed'&&kind!=='rod')html+=range(['damping','阻尼',0,100,1,''],p.damping);
  if(kind==='rod')html+='<p>连杆负责传力。两端都固定时，先给板件安装转轴或滑轨。</p>';
  return html;
}

// This is an ordinary editable assembly, including the two independent guides.
export function example(build,roof,id){
  const y=roof[1]+.11;
  const blank=(x,mat)=>{
    const p=newSheet(id(),mat,'rect',{at:[x,y,0],n:[0,1,0]});
    Object.assign(p,{length:.34,width:.54,thick:.065,finish:'raw'});
    return p;
  };
  const left=blank(-.39,'alu'),right=blank(.39,'brass');
  build.sheets.push(left,right);
  const pad=(p,x=0,z=0)=>({key:sheetKey(p.id,false),point:[x,z,1]});
  const body=x=>({key:'body',point:[x,roof[1],0]});
  for(const p of [left,right]){
    const joint=newLink(id(),'slide',pad(p),body(p.at[0]));
    Object.assign(joint,{axis:'x',travel:.26,damping:12});
    build.links.push(joint);
  }
  build.links.push(newLink(id(),'rod',pad(left,.45),pad(right,-.45)));
  build.links.push(newLink(id(),'spring',pad(right,.48),body(1.04)));
  return build.links.at(-1).id;
}
