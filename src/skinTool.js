import {makeSkin,contour,carve} from './skinGeometry.js?v=274';
import {skinPlans} from './shellCutData.js?v=274';

const d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const button=(key,label,active='')=>'<button data-do="cut:'+key+'" class="'+active+'">'+label+'</button>';
export function skinTool({stage,dock,view,state,change,toast}){
  let skin,plans=[],index=-1,points=[],draft=false,pointer,open=false,loops=[],layout;
  const controls=dock.querySelector('.wb-cut-sides'),settings=dock.querySelector('.wb-cut-buttons'),hint=dock.querySelector('[role=status]');
  const controlTarget=target=>target instanceof Element&&!!target.closest('.wb-cut-dock,button,select,input');
  function ui(){
    dock.dataset.phase=!points.length?'start':index<0?'trace':'selected';
    const p=plans[index],closed=!!p;
    hint.textContent=!skin?'此车壳不能切割':!points.length?(plans.length?'点切块编辑 · 点其他壳面新建 · 拖空白转车':'点车壳开始切割 · 拖空白转车'):
      !closed?(points.length<3?'点下一处，沿车壳连线':'点起点闭合，或继续加点'):
      '轻点边加点 · 按住边再拖动 · 拖圆点微调';
    controls.innerHTML=(!closed&&points.length>=3?button('close','闭合切块','hot'):'')+(closed?button('new','＋ 新切块'):'')+
      (points.length?button('delete',closed?'删除此块':'取消'):'');
    settings.innerHTML=closed?'<label>切块 '+(index+1)+' <select data-skin-mode><option value="remove">赛前取下</option><option value="time">定时脱离</option><option value="speed">按车速脱离</option></select>'+
      (p.mode==='release'?'<input type="number" data-skin-value step="any" value="'+p.threshold+'">'+(p.trigger==='speed'?'km/h':'秒'):'')+'</label>':'';
    if(closed)settings.querySelector('select').value=p.mode==='remove'?'remove':p.trigger;
    if(state().readOnly){controls.innerHTML='';settings.querySelectorAll('input,select').forEach(el=>el.disabled=true);hint.textContent='拖空白转车 · 点选切块查看'}
  }
  function draw(flash=false,prospect=false,updateControls=true){
    if(!skin)return;
    const all=plans.map(p=>p.points);if(index>=0)all[index]=points;
    loops=all.map(p=>contour(skin,p,true));
    let openLine=null;
    if(index<0&&points.length)openLine=contour(skin,points,false);
    if(loops.some(p=>!p)||(index<0&&points.length&&!openLine))return false;
    const candidate=index<0&&prospect&&points.length>=3?contour(skin,points,true):null;
    const preview=candidate&&carve(skin,[...loops,candidate]);
    layout=preview||(loops.length?carve(skin,loops):null);
    if(loops.length&&!layout)return false;
    view.skinOverlay({loops,openLine,layout:preview||layout,index:preview?loops.length:index,points,flash,separate:index>=0});
    if(updateControls)ui();return true;
  }
  function clear(){open=false;endGesture();delete stage.dataset.cutCursor;view.clearSkin();skin=null;points=[];plans=[];index=-1;draft=false}
  function load(){
    clear();open=true;
    const source=view.skinSource();skin=source&&makeSkin(source);
    const saved=skin?skinPlans(state().build.skin):[],accepted=[];
    plans=[];
    for(const plan of saved){
      const loop=contour(skin,plan.points,true);
      if(loop&&carve(skin,[...accepted,loop])){plans.push(plan);accepted.push(loop)}
    }
    if(plans.length<saved.length)toast('无法闭合的旧切块已停用');
    draw();ui();
  }
  function persist(){
    change(()=>{state().build.skin=skinPlans(plans)});draft=false;
  }
  function revise(next,updateControls=true){
    const before=points;points=next;
    if(!draw(true,true,updateControls)){points=before;draw(false,false,updateControls);return false}
    draft=true;return true;
  }
  function finish(){
    if(!draft)return true;
    if(index<0){toast('点起点或「闭合切块」保存这块车壳');return false}
    plans[index]={...plans[index],points};persist();return true;
  }
  function command(k){
    if(state().readOnly)return;
    if(k==='close'){
      if(points.length<3)return;
      plans.push({points,mode:'remove',trigger:'time',threshold:5});index=plans.length-1;
      if(!draw(true)){plans.pop();index=-1;draw(false,true);toast('边界未分开壳面，请调整交叉或重叠的边');return}
      persist();
    }else if(k==='delete'){
      if(index>=0)plans.splice(index,1);
      index=-1;points=[];persist();draw();
    }else if(k==='new'){if(!finish())return;index=-1;points=[];draw()}

  }
  settings.addEventListener('change',e=>{
    if(index<0||state().readOnly)return;
    const p=plans[index];
    if(e.target.matches('[data-skin-mode]')){
      const val=e.target.value;p.mode=val==='remove'?'remove':'release';
      if(val!=='remove'&&val!==p.trigger){p.trigger=val;p.threshold=val==='speed'?50:5}
    }else if(e.target.matches('[data-skin-value]')){
      if(!Number.isFinite(e.target.valueAsNumber))return ui();
      p.threshold=Math.max(p.trigger==='speed'?5:.5,Math.min(p.trigger==='speed'?300:120,e.target.valueAsNumber));
    }else return;
    persist();ui();
  });
  const xy=e=>[e.clientX,e.clientY];
  function hit(x,y){
    const h=view.skinHit(x,y);if(!h)return null;
    const face=skin?.byMesh.get(h.mesh)?.get(h.face);
    return face==null||skin.faces[face].locked?null:{face,at:h.at};
  }
  // Project guides onto the hit triangle so snapping cannot move a pin into space.
  function snap(h,mouse,skip=[],sticky){
    const face=skin.faces[h.face],tri=face.triangle,p=tri.a.clone().fromArray(h.at);
    let best=null;
    function candidate(q,label,id){
      if(!tri.containsPoint(q)&&tri.closestPointToPoint(q,tri.a.clone()).distanceTo(q)>1e-6)return;
      const at=q.toArray(),distance=d(view.skinPixel(at),mouse),held=sticky===id;
      if(distance>(held?13:7))return;
      const score=distance-(held?5:0);
      if(!best||score<best.score)best={score,id,label,point:{face:h.face,at}};
    }
    for(const [i,[a,b]] of face.creases.entries()){
      const ab=b.clone().sub(a),t=Math.max(0,Math.min(1,p.clone().sub(a).dot(ab)/ab.lengthSq()));
      candidate(a.clone().lerp(b,t),'壳面棱线','edge'+h.face+'/'+i);
    }
    const normal=tri.getNormal(tri.a.clone());
    function guide(axis,value,label){
      const v=tri.a.clone().set(0,0,0);v[axis]=1;v.addScaledVector(normal,-normal[axis]);
      if(v.lengthSq()<.015)return;
      candidate(p.clone().addScaledVector(v,(value-p[axis])/v[axis]),label,axis+value);
    }
    guide('z',0,'车身中线');
    points.forEach((other,i)=>{
      if(skip.includes(i))return;
      guide('x',other.at[0],'前后对齐');guide('z',other.at[2],'横向对齐');
      guide('z',-other.at[2],'镜像对齐');
    });
    return best;
  }
  function target(mouse,point){
    if(!point)return {type:'orbit'};
    const close=(v)=>Math.hypot(...v.map((n,i)=>n-point.at[i]))<.27;
    let best=17,target={type:'surface'};
    points.forEach((p,i)=>{
      const pos=view.skinPixel(p.at),n=d(pos,mouse);
      const neighbors=[points[i-1]||(index>=0&&points.at(-1)),points[i+1]||(index>=0&&points[0])].filter(Boolean);
      const radius=Math.max(4,Math.min(11,...neighbors.map(q=>.38*d(pos,view.skinPixel(q.at)))));
      if(close(p.at)&&n<best&&n<radius){best=n;target={type:'node',i}}
    });
    if(target.type==='node')return target;
    const sides=index>=0?loops[index]:contour(skin,points,false);
    (sides||[]).forEach((side,i)=>side.forEach(seg=>{
      const a=view.skinPixel(seg.a.toArray()),b=view.skinPixel(seg.b.toArray()),dx=b[0]-a[0],dy=b[1]-a[1];
      const t=Math.max(0,Math.min(1,((mouse[0]-a[0])*dx+(mouse[1]-a[1])*dy)/(dx*dx+dy*dy||1)));
      const n=d(mouse,[a[0]+dx*t,a[1]+dy*t]);
      if(n<best&&close(seg.a.clone().lerp(seg.b,t).toArray())){best=n;target={type:'edge',i,point:{face:seg.face,at:seg.a.clone().lerp(seg.b,t).toArray()}}}
    }));
    return target;
  }
  stage.addEventListener('pointerdown',e=>{
    if(!open||!skin||controlTarget(e.target)||e.button!==0)return;
    if(pointer)return;
    const start=xy(e),point=hit(...start),t=target(start,point);
    pointer={since:performance.now(),snaps:[],id:e.pointerId,start,last:start,point,t,pixels:points.map(p=>view.skinPixel(p.at)),original:points.slice()};
    if(t.type==='edge'&&!state().readOnly){
      const g=pointer;
      g.hold=setTimeout(()=>{
        if(pointer!==g)return;
        stage.dataset.cutCursor='drag';hint.textContent='拖动整条边 · 松手固定';
      },220);
    }
  });
  stage.addEventListener('pointermove',e=>{
    const g=pointer;
    if(!g){
      if(!open||!skin)return;
      if(controlTarget(e.target)){delete stage.dataset.cutCursor;return}
      const now=xy(e),t=target(now,hit(...now));
      stage.dataset.cutCursor=t.type==='orbit'||state().readOnly?'orbit':
        t.type==='node'||t.type==='edge'?'move':'point';
      return;
    }
    if(g.id!==e.pointerId)return;
    const now=xy(e);if(!g.moved&&d(now,g.start)<4)return;
    if(g.t.type==='edge'&&!state().readOnly&&performance.now()-g.since<220){g.slid=true;return}
    if(!g.moved){
      if(controlTarget(e.target)){endGesture();return}
      if(stage.hasPointerCapture(e.pointerId)===false){
        try{stage.setPointerCapture(e.pointerId)}catch{}
      }
      stage.dataset.cutCursor='drag';
    }
    const movable=!state().readOnly&&(g.t.type==='node'||g.t.type==='edge');
    if(movable){
      g.moved=true;
      const indices=g.t.type==='node'?[g.t.i]:[g.t.i,(g.t.i+1)%points.length],next=g.original.slice();
      for(const i of indices){
        const p=g.pixels[i],h=hit(p[0]+now[0]-g.start[0],p[1]+now[1]-g.start[1]);if(!h)return;
        const snapped=snap(h,[p[0]+now[0]-g.start[0],p[1]+now[1]-g.start[1]],indices,g.snaps[i]);
        g.snaps[i]=snapped?.id;next[i]=snapped?.point||h;
        if(snapped)hint.textContent=snapped.label;

      }
      g.pending=next;
      if(!g.raf)g.raf=requestAnimationFrame(()=>{g.raf=0;if(pointer===g&&g.pending){revise(g.pending,false);g.pending=null}});
    }else view.orbit(now[0]-g.last[0],now[1]-g.last[1]);
    g.last=now;g.moved=true;
  });
  function endGesture(){
    const g=pointer;pointer=null;
    if(g?.raf)cancelAnimationFrame(g.raf);
    if(g?.hold){clearTimeout(g.hold);if(open)ui()}
    if(g&&stage.hasPointerCapture(g.id))stage.releasePointerCapture(g.id);
    delete stage.dataset.cutCursor;
    return g;
  }
  stage.addEventListener('pointerup',e=>{
    const g=pointer;if(!g||e.pointerId!==g.id)return;
    endGesture();
    if(g.pending)revise(g.pending,false);
    if(g.moved){if(index>=0&&draft)finish();else ui();return}
    if(controlTarget(e.target))return;
    if(g.slid||!g.point&&view.skinPick(...g.start)<0)return;
    if(!state().readOnly){
      if(g.t.type==='node'&&g.t.i===0&&index<0&&points.length>=3)return command('close');
      if(g.t.type==='node')return;
      if(g.t.type==='edge'){
        const next=points.slice();next.splice(g.t.i+1,0,g.t.point);
        if(revise(next)&&index>=0)finish();return;
      }
    }
    const picked=view.skinPick(...g.start);
    if(picked>=0&&(index>=0||!points.length)){
      index=picked;points=plans[index].points.slice();draft=false;draw(true);return;
    }
    if(index<0&&!state().readOnly&&points.length<100)
      if(!revise([...points,snap(g.point,g.start)?.point||g.point]))toast('两点之间没有相连的壳面');
  });
  function cancelGesture(e){
    if(pointer?.id!==e.pointerId)return;
    endGesture();if(index>=0&&draft)finish();
  }
  stage.addEventListener('pointercancel',cancelGesture);
  stage.addEventListener('lostpointercapture',cancelGesture);
  stage.addEventListener('pointerleave',e=>{
    if(!pointer||!stage.hasPointerCapture(e.pointerId))cancelGesture(e);
    if(!pointer)delete stage.dataset.cutCursor;
  });
  window.addEventListener('pointerup',e=>{if(!stage.contains(e.target))cancelGesture(e)});
  window.addEventListener('blur',()=>{if(pointer)cancelGesture({pointerId:pointer.id})});
  return {load,clear,ui,command,finish};
}
