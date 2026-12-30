// Simplified projections of buildTrackSpline samples. No geometry build or
// WebGL readback is needed to show the incoming circuit before the switch.
const layouts = {
  "energy": [
    200,
    "M25,178 46,174 67,174 108,180 126,179 167,169 230,159 316,139 397,133 434,128 615,84"
  ],
  "hotwheels": [
    274,
    "M256,22 284,34 318,43 340,47 370,46 395,52 414,67 418,76 418,87 413,99 393,116 259,170 237,182 223,199 222,214 226,223 235,232 245,237 266,242 298,241 388,226"
  ],
  "coaster": [
    424,
    "M139,22 253,77 262,79 279,78 303,66 315,51 315,42 309,36 298,36 289,40 278,52 276,65 279,73 284,77 294,81 306,81 345,74 368,74 389,79 408,92 414,107 413,116 408,127 388,143 330,170 312,188 310,204 314,213 326,223 349,227 361,223 366,218 368,213 367,205 351,181 349,172 355,162 369,156 387,157 408,168 416,178 439,225 450,235 465,241 486,241 497,235 500,231 501,221 499,215 489,199"
  ],
  "spiral": [
    274,
    "M342,23 380,37 389,35 395,30 395,26 391,23 373,23 357,31 348,42 343,54 334,97 319,207 315,219 309,228 302,234 287,241 268,242 261,240 252,235 245,224 245,213 259,152"
  ],
  "serpent": [
    274,
    "M276,22 315,37 340,43 358,46 388,44 409,48 418,52 430,63 435,76 433,87 422,101 403,113 263,165 223,184 207,201 205,210 207,220 216,231 224,236 246,242 290,241 299,238 373,232"
  ],
  "mega2k": [
    2000,
    "M313,22 352,40 369,38 377,29 376,27 372,26 366,31 366,38 373,41 395,36 409,37 421,41 426,47 426,51 423,57 416,62 399,62 390,56 375,35 363,32 351,36 332,60 324,64 315,65 307,62 304,57 304,51 316,33 314,28 307,24 285,27 268,33 257,40 254,46 255,50 264,57 277,56 280,54 281,48 277,44 269,42 260,44 254,53 260,62 269,65 300,61 317,62 326,72 325,80 317,91 285,116 272,121 264,120 261,118 261,114 266,107 272,108 273,111 267,117 241,125 230,131 224,136 221,143 224,153 234,160 252,160 263,155 282,133 300,125 318,128 324,134 326,140 324,147 316,156 300,163 274,170 265,168 260,163 262,158 268,154 329,144 341,141 350,135 347,130 336,132 304,157 284,166 276,165 274,162 276,155 283,152 285,157 275,164 231,176 222,176 215,172 215,164 222,161 231,161 241,168 241,175 235,181 222,183 215,179 215,171 225,166 247,162 260,161 269,163 273,165 278,175 276,182 244,232 230,241 218,242 215,240 233,233 241,220 242,211 240,217 240,225 242,226 253,213 267,207 280,210 290,222"
  ],
  "f1circuit": [
    600,
    "M282,88 439,51 453,46 467,33 468,27 466,24 459,22 451,25 445,31 442,39 444,46 450,51 463,53 491,46 520,43 540,48 550,56 553,62 553,71 550,77 539,87 479,105 458,118 450,132 443,156 438,164 425,175 412,181 376,191 340,196 274,218 167,242 150,242 134,239 116,230 109,223 101,210 87,172 88,156 97,143 109,134 140,123 282,88"
  ],
  "f1gravity": [
    600,
    "M288,43 313,37 342,36 392,48 408,49 435,41 445,29 445,25 442,22 436,22 426,30 423,41 429,48 441,50 473,43 493,44 511,53 517,63 517,71 505,87 442,114 435,121 429,133 420,164 410,175 399,182 280,225 233,239 195,242 181,240 160,232 143,216 137,205 128,176 123,153 123,139 130,122 148,105 209,72 256,51 288,43"
  ],
  "vegas": [
    600,
    "M339,45 432,25 456,22 477,22 496,25 506,29 520,39 534,60 540,82 540,99 537,113 525,137 512,151 489,167 470,176 442,185 415,190 326,189 316,191 293,199 234,231 212,239 196,242 169,240 145,229 121,205 107,179 100,150 101,131 106,120 116,108 134,97 157,89 339,45"
  ],
  "tokyo": [
    1416,
    "M324,51 395,35 403,27 403,24 397,22 390,26 386,34 387,38 391,41 442,31 462,36 472,44 477,52 479,59 477,68 468,75 460,77 451,77 440,71 438,67 440,60 450,54 462,54 475,60 479,67 480,80 484,91 513,114 517,122 517,131 509,145 493,158 459,172 423,176 377,169 353,169 330,176 313,189 291,218 276,229 260,236 231,242 213,242 190,237 179,230 173,222 172,215 182,187 182,180 172,170 136,154 129,148 123,137 123,127 130,115 159,96 207,79 324,51"
  ],
  "silverstone": [
    800,
    "M268,109 324,101 346,107 359,115 377,121 404,124 419,129 426,138 425,162 429,172 443,179 461,176 480,166 488,155 497,110 499,71 497,65 488,57 448,47 433,39 432,33 440,24 459,22 485,30 498,44 501,54 511,136 505,147 494,155 445,176 429,195 417,205 407,209 372,213 363,217 341,236 326,241 199,241 183,237 169,225 155,201 131,181 130,169 133,164 141,159 209,126 268,109"
  ]
};
const names = {
  hotwheels:'SWITCHBACK', coaster:'LOOP', spiral:'SPIRAL', serpent:'SERPENT', energy:'DUAL LINE',
  tokyo:'TOKYO', vegas:'LAS VEGAS', silverstone:'SILVERSTONE',
  mega2k:'MEGA 2000', f1circuit:'GRAND PRIX', f1gravity:'GRAVITY GP',
};
const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));

export function createTrackIntro(){
  const panel=document.createElement('dialog');
  panel.className='circuit-intro';
  panel.setAttribute('aria-labelledby','circuit-heading');
  panel.innerHTML=`
    <div class="ci-content">
      <header><span class="ci-brand"><i></i>GRAVITY LAB</span><span class="ci-code"></span></header>
      <div class="ci-map" role="progressbar" aria-label="赛道加载进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
        <svg aria-hidden="true" viewBox="0 0 640 274" fill="none" stroke-linejoin="round" stroke-linecap="round">
          <path class="ci-depth" stroke="#0e1218" stroke-width="9"/>
          <path stroke="#566271" stroke-width="4.5"/>
          <path class="ci-road" pathLength="100" stroke="#e2e8ed" stroke-width="4.5" stroke-dasharray="100 100"/>
          <path class="ci-tip" pathLength="100" stroke="#ff503e" stroke-width="5"/>
          <circle class="ci-start" r="4.3" fill="#141922" stroke="#c4cbd2" stroke-width="1.7"/>
          <g class="ci-runner"><circle r="10" fill="#ff503e" opacity=".18"/><circle r="4.3" fill="#fff" stroke="#ff503e" stroke-width="2.6"/></g>
        </svg>
      </div>
      <div class="ci-title"><h2 id="circuit-heading"></h2><span class="ci-distance"></span></div>
      <footer><span role="status"></span><span class="ci-readout"><span class="ci-mode"></span><b></b></span></footer>
    </div>`;
  panel.addEventListener('cancel',event=>event.preventDefault());
  document.body.appendChild(panel);
  const find=selector=>panel.querySelector(selector);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const status=find('[role=status]');
  const bar=find('.ci-map'),road=find('.ci-road'),tip=find('.ci-tip');
  const runner=find('.ci-runner'),number=find('.ci-readout b');
  let routeLength=0;
  let exit;
  // Weighted milestones, not a timer. The final segment stays reserved
  // for the first visible frame, even if uploads take longer than expected.
  function progress(label,value){
    if(status.textContent!==label)status.textContent=label;
    bar.setAttribute('aria-valuenow',String(value));
    road.setAttribute('stroke-dashoffset',100-value);
    road.style.opacity=value===0?'0':'1';
    const tail=Math.min(6,value);
    tip.setAttribute('stroke-dasharray',tail+' 101');
    tip.setAttribute('stroke-dashoffset',tail-value);
    tip.style.opacity=value===0?'0':'1';
    const point=road.getPointAtLength(routeLength*value/100);
    runner.setAttribute('transform','translate('+point.x+' '+point.y+')');
    number.textContent=value+'%';
  }
  async function enter(id,title,metres,night){
    exit?.cancel();
    const [,route]=layouts[id];
    const [x,y]=route.slice(1).split(' ')[0].split(',');
    for(const path of panel.querySelectorAll('path'))path.setAttribute('d',route);
    find('.ci-start').setAttribute('transform','translate('+x+' '+y+')');
    find('.ci-code').textContent=names[id];
    find('#circuit-heading').textContent=title.replace(/\s*[(（].*$/,'');
    find('.ci-distance').textContent=metres;
    find('.ci-mode').textContent=night?'NIGHT':'DAY';
    if(!panel.open)panel.showModal();
    routeLength=road.getTotalLength();
    progress('铺设赛道',0);
    if(!reduced.matches){
      // Opacity and transform keep running on the compositor during builds.
      const curtain=panel.animate([{opacity:0},{opacity:1}],{duration:135,easing:'ease-out'});
      await curtain.finished;
    }
    if(reduced.matches)await frame();
    await frame();
  }
  async function stage(label,value){
    progress(label,value);
    await frame();
  }
  async function present(gl){
    // Poll without blocking the main thread. Never hold the UI indefinitely
    // on devices that throttle WebGL or lose the context during a switch.
    progress('准备发车区',96);
    const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
    let ready=false;
    if(fence){
      gl.flush();
      const deadline=performance.now()+1800;
      try {
        do {
          await frame();
          if(gl.isContextLost())return;
          const result=gl.clientWaitSync(fence,0,0);
          if(result===gl.WAIT_FAILED)break;
          ready=result!==gl.TIMEOUT_EXPIRED;
        }while(!ready && performance.now()<deadline);
      } finally {
        gl.deleteSync(fence);
      }
    }
    if(!gl.isContextLost()){
      progress(ready?'赛道就绪':'首帧已提交',100);
      await frame();
    }
  }
  function leave(){
    if(!panel.open)return;
    if(reduced.matches){panel.close();return}
    exit=panel.animate([{opacity:1},{opacity:0}],{duration:220,easing:'ease-out'});
    exit.onfinish=()=>panel.close();
  }
  return {get open(){return panel.open},length:id=>layouts[id][0],supports:id=>Object.hasOwn(layouts,id),enter,stage,present,leave};
}
