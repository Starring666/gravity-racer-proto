import {sensors,motions,edges,sliding,canFollow,actuatorMass} from './actionData.js?v=225';

const presets=[
  ['front','swing','碰撞弹开','车头受撞，门板向外翻','M3 17h18M4 16l13-11M13 4h5v5'],
  ['hit','retract','碰撞收回','接触对手，向内收起','M4 4v16m16-8H8m5-5-5 5 5 5'],
  ['hit','buffer','弹性缓冲','随碰撞力度压缩','M3 5v14M21 5v14M3 12h4l2-5 5 10 2-5h5'],
  ['hit','gate','单向活动','只向一侧让行','M5 20V4l13 10M11 20a8 8 0 0 0 8-8'],
  ['speed','swing','速度展开','达到车速自动展开','M3 17a9 9 0 1 1 18 0M12 15l5-6'],
  ['inertia','swing','惯性摆动','随加减速和过弯摆动','M4 5h16M12 5l5 11a3 3 0 1 1-4 1M5 15l2 3'],
  ['air','swing','风压驱动','迎风越强，展开越多','M3 8h11a3 3 0 1 0-3-3M3 12h16M3 16h9a3 3 0 1 1-3 3'],
  ['ground','retract','落地收缩','落地后收起，自动复位','M4 20h16M12 3v12m-5-5 5 5 5-5'],
  ['wall','extend','护栏伸缩','擦墙时沿板面法线伸出','M4 4v16M20 4v16M8 12h8m-3-3 3 3-3 3'],
  ['follow','swing','联动板件','跟随另一块活动板','M9 15l6-6M7 10l-3 3a5 5 0 0 0 7 7l3-3M10 7l3-3a5 5 0 0 1 7 7l-3 3']
];
export function starter(button){
  return button('actDoor','<svg viewBox="0 0 70 44"><path d="M22 12h25l10 5v10l-10 5H22l-9-4V16zM24 13v18m19-18v18"/><path stroke="var(--orange)" d="M43 12 25 2m18 30L25 42"/></svg><span>试做超车门<em>自动贴合两侧 · 可拆开编辑</em></span>＋','act-start');
}
const artwork={
  front:'M4 9H17L22 13V23L17 27H4ZM10 10V26M15 13V23 M40 18H26m5-5-5 5 5 5',
  rear:'M23 9H36L41 13V23L36 27H23ZM29 10V26M34 13V23 M3 18H19m-5-5 5 5-5 5',
  left:'M10 17H31L36 21V27L31 31H10ZM17 18V30M26 19V29 M22 2V14m-5-5 5 5 5-5',
  right:'M10 5H31L36 9V15L31 19H10ZM17 6V18M26 7V17 M22 34V22m-5 5 5-5 5 5',
  hit:'M13 13H28L31 16V20L28 23H13ZM22 2V9M22 27V34M2 18H9M35 18H42M6 5L11 10M38 5L33 10M6 31L11 26M38 31L33 26',
  wall:'M5 6H40M7 2L12 6M18 2L23 6M29 2L34 6M8 19H31L36 23V30H8ZM22 17V9m-4 4 4-4 4 4',
  ground:'M4 30H40M22 3V14m-5-5 5 5 5-5M7 24V19L14 16H27L36 20V24ZM15 25a2 2 0 1 0 0 .1M32 25a2 2 0 1 0 0 .1',
  speed:'M5 27A17 17 0 1 1 39 27M22 23L34 12M10 19H13M16 11L18 14M24 8V11M22 23a2 2 0 1 1 0 .1',
  air:'M4 10H24C32 10 32 3 25 4M4 17H36C43 17 43 10 37 10M4 24H22C30 24 30 32 23 31',
  inertia:'M5 6H39M22 6L32 23M34 23a4 4 0 1 1-1 0M8 16A16 16 0 0 0 23 30M8 16L5 22M8 16L14 19',
  follow:'M18 22L26 14M16 15L20 11A7 7 0 1 1 30 21L26 25M28 21L24 25A7 7 0 1 1 14 15L18 11',
  swing:'M6 29H37M6 29L23 5M34 23Q33 15 26 11M27 17L26 11L32 10M8 29a2 2 0 1 1 0-.1',
  extend:'M6 30H38M9 6H35M22 26V10m-5 5 5-5 5 5M13 17V29M31 17V29',
  retract:'M6 30H38M9 6H35M22 10V25m-5-5 5 5 5-5M13 17V29M31 17V29',
  buffer:'M5 31H39M8 13H36M22 2V10m-4-4 4 4 4-4M22 13L15 17L29 21L15 25L22 31',
  gate:'M6 8H37M10 8L28 29M9 10V29M36 22Q36 17 29 14M29 19V14H34'
};
const diagram=k=>'<svg aria-hidden="true" viewBox="0 0 44 36"><path d="'+artwork[k]+'"/></svg>';
function picker(name,title,values,selected){
  return '<fieldset class="act-options '+name+'"><legend>'+title+'</legend>'+Object.entries(values).map(([id,label])=>
    '<button type="button" data-choice="'+name+'" data-value="'+id+'" aria-pressed="'+(id===selected)+'">'+
    '<span>'+label+'</span>'+(name==='edge'?'':diagram(id))+'</button>').join('')+'</fieldset>';
}
const select=(kind,label,items,value)=>'<label>'+label+'<select data-act="'+kind+'" aria-label="'+label+'">'+Object.entries(items).map(([k,v])=>'<option value="'+k+'" '+(k===value?'selected':'')+'>'+v+'</option>').join('')+'</select></label>';
export function actionPanel(ui,p,{button,range,resetTime='4 s'}){
  const a=p.action;
  const others=Object.fromEntries(ui.build.sheets.flatMap((t,i)=>canFollow(ui.build.sheets,p.id,t.id)?[[t.id,'板件 '+(i+1)+' · '+sensors[t.action.trigger]+' → '+motions[t.action.motion]]]:[]));
  const header='<div class="wb-line">'+button('actBack','‹ 板件造型')+'<small>板件 '+(ui.build.sheets.indexOf(p)+1)+(p.mirror?'　× 2':'')+'</small></div>';
  if(!a||ui.actionEdit==='pick')return header+'<h2>添加动作</h2><p>选一个起点，装好就能在车上试。触发条件和动作都可以换。</p><div class="act-grid">'+presets.map(([t,m,title,sub,path])=>
    button('actPick:'+t,'<svg viewBox="0 0 24 24"><path d="'+path+'"/></svg>'+title+'<em>'+sub+'</em>',a?.trigger===t?'active':'')).join('')+'</div>';
  const slide=sliding(a);
  const test={speed:'模拟加速',air:'模拟迎风',ground:'模拟落地',wall:'模拟擦墙',inertia:'模拟摆动',follow:'测试联动'}[a.trigger]||'模拟碰撞';
  return header+'<div class="act-summary"><small>动作　＋'+actuatorMass(a).toFixed(2)+' g / 件</small><h2>'+sensors[a.trigger]+' → '+motions[a.motion]+'</h2>'+
    '<p>悬停预演，点击选用。拖橙点设定'+(slide?'行程':'角度')+'，松手回放。</p><div class="wb-row">'+button('actTry','▶ '+test,'hot')+button('actRest','复位')+'</div></div>'+
    picker('trigger','什么时候',sensors,a.trigger)+
    (a.trigger==='follow'?select('source','跟随哪一块',others,a.source):'')+
    picker('motion','怎么动',motions,a.motion)+
    (slide?'':picker('edge','绕哪一边转',edges,a.edge))+
    (['front','rear'].includes(a.trigger)?'<p>只在正'+(a.trigger==='front'?'前':'后')+'方的窄区触发，斜侧擦碰不会触发。</p>':'')+
    (['front','rear','left','right','hit'].includes(a.trigger)?range(['act_impact','最低碰撞速度差',0,30,1,' km/h'],a.impact):'')+
    (['air','speed'].includes(a.trigger)?range(['act_threshold',a.trigger==='air'?'正迎风全开速度':'展开速度',10,300,5,' km/h'],a.threshold):'')+
    '<div class="wb-row">'+button('actFlip','反向',a.reverse?'active':'')+button('fabMirror','左右镜像',p.mirror?'active':'')+'</div>'+
    (slide?range(['act_travel','行程',.03,1.2,.005,'mm'],a.travel):range(['act_angle','最大角度',5,150,1,'°'],a.angle))+
    range(['act_power','弹力',1,100,1,' / 100'],a.power)+
    range(['act_reset','保持与回弹',.15,3,.05,' s'],a.reset)+range(['act_delay','触发延迟',0,2,.05,' s'],a.delay)+
    '<p>弹力越大，机构越重。展开后会影响风阻，也会和对手碰撞。'+(a.motion==='swing'?'侧板碰车或擦墙可借力。车头或车尾触发时，弹力 65 对应成品门推力，变道冷却 '+resetTime+'。护栏会限制门板展开。':'')+'</p>';
}
export function presetFor(trigger){
  return presets.find(p=>p[0]===trigger)?.[1];
}
