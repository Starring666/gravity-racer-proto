import assert from 'node:assert/strict';
import {harvest,capacity,assistedKick} from '../src/harvest.js?v=248';
import {cloneWorkbenchBuild,encodeBlueprint,decodeBlueprint} from '../src/workbenchData.js?v=261';
import {newSheet} from '../src/sheetData.js?v=244';
import {action} from '../src/actionData.js?v=238';

let v={x:50,y:0,z:0};
const body={linvel:()=>({...v}),setLinvel:w=>v=w};
const axis={x:1,y:0,z:0,dot:a=>a.x},mass=6;
const tick=(bank,on=true,y=0,n=4)=>bank.step(1/120,on,body,mass,axis,n,{T:{x:1,y}});
const spring=harvest([{type:'winder',release:'rise'}]);
tick(spring,true,0,0);
assert.equal(spring.cells[0].energy,0);
tick(spring);
assert.ok(Math.abs((2500-v.x*v.x)*60/50-.04704)<1e-9);
const credit=.2016/.04704;
assert.ok(Math.abs(spring.cells[0].energy-mass*.2016*50*.72/120)<1e-9);
let ticks=1;
while(spring.cells[0].energy<capacity&&ticks<3000){tick(spring);ticks++}
const fillSeconds=(50-Math.sqrt(2500-2*capacity/(mass*.72*credit)))/.04704;
assert.ok(Math.abs(ticks/120-fillSeconds)<1/120);
assert.equal(spring.cells[0].energy,capacity);
const full=v.x;
assert.ok(Math.abs((2500-full**2)*mass*.5*.72*credit-capacity)<1e-6);
tick(spring);
assert.equal(v.x,full);
tick(spring,true,.2);
assert.ok(v.x>full);
assert.ok(spring.cells[0].remaining>0);
for(let i=1;i<48;i++)tick(spring);
assert.equal(spring.cells[0].energy,0);
assert.ok(Math.abs(.5*mass*(v.x*v.x-full*full)-.85*capacity)<1e-6);

for(const key of ['x','y','z']){
  const rotor=harvest([{type:'rotor',release:'rise'}]);
  v={x:0,y:0,z:0};tick(rotor);
  v[key]=10;tick(rotor);
  assert.ok(v[key]<10&&v[key]>9);
  const cell=rotor.cells[0],saved=cell.energy;
  assert.ok(Math.abs(saved-2*.72*mass*100*.062)<1e-8);
  v[key]=90;tick(rotor,false);
  v[key]=-80;tick(rotor,false);
  v[key]=50;tick(rotor);
  assert.equal(saved,cell.energy);
  v[key]=-60;tick(rotor);assert.equal(cell.energy,capacity);
  v[key]=35;tick(rotor);assert.equal(v[key],35);
  for(let i=0;i<48;i++)tick(rotor,true,.1);
  assert.equal(cell.energy,0);
  tick(rotor);assert.equal(cell.energy,0);
}
const panel=newSheet('p_test','carbon','rect',{at:[0,.18,.75],n:[0,0,1]});
panel.action=action();
const part={id:'p_a',ix:4,iy:0,iz:2,type:'winder',target:panel.id,release:'assist'};
const copy=decodeBlueprint(encodeBlueprint(cloneWorkbenchBuild({parts:[part],sheets:[panel]})));
assert.equal(copy.parts[0].target,part.target);
assert.equal(copy.parts[0].release,'assist');
const motors=[0,1].map(()=>({id:part.target,a:panel.action,j:{q:0},elapsed:-1,cooldown:0}));
const bank=harvest(copy.parts,{actuators:motors});
bank.cells[0].energy=capacity-1;
motors[0].elapsed=0;bank.begin();
assert.equal(bank.cells[0].energy,capacity-1);
assert.ok(!motors[0].extra);
bank.cells[0].energy=capacity;
bank.begin(); // Filling during an earlier action must not retroactively boost it.
assert.equal(bank.cells[0].energy,capacity);
motors[0].elapsed=-1;
tick(bank);assert.equal(motors[0].elapsed,-1);
motors[0].elapsed=0;bank.begin();
assert.ok(bank.cells[0].remaining>0);
for(let i=0;i<29;i++)tick(bank);
assert.equal(bank.cells[0].energy,0);
assert.ok(motors.every(m=>m.extra>0));
assert.ok(assistedKick(motors[0],12,mass,0)>12);
const fire=harvest([{...part,release:'full'}],{actuators:motors});
motors[0].elapsed=-1;
fire.cells[0].energy=capacity;tick(fire);
assert.ok(motors.every(m=>m.elapsed===0));

// An early edge is ignored, not queued for the moment the spring fills.
for(const target of ['wheels',part.target]){
  for(const m of motors){m.elapsed=-1;m.extra=0;m.cooldown=0}
  const b=harvest([{...part,target,release:'rise'}],{actuators:motors});
  v={x:20,y:0,z:0};
  b.cells[0].energy=capacity-2;
  tick(b);tick(b,true,.1);
  assert.ok(b.cells[0].energy>capacity-2&&b.cells[0].energy<capacity);
  assert.equal(motors[0].elapsed,-1);
  for(let i=0;i<80;i++)tick(b,true,.1);
  assert.equal(b.cells[0].energy,capacity);
  tick(b);tick(b,true,.1);
  assert.ok(b.cells[0].remaining>0);
  for(let i=1;i<(target==='wheels'?48:29);i++)tick(b);
  assert.equal(b.cells[0].energy,0);
  if(target==='wheels')assert.ok(v.x>20);
  else assert.equal(motors[0].elapsed,0);
}
const source={id:'p_switch',j:{q:0}};
for(const release of ['doors','spring','slope_brake','p_switch']){
  const cfg={...part,release,target:'wheels'};
  const bp=decodeBlueprint(encodeBlueprint(cloneWorkbenchBuild({parts:[cfg]})));
  assert.equal(bp.parts[0].release,release);
  source.j.q=0;
  const b=harvest(bp.parts,{actuators:[source]}),c=b.cells[0];
  function signal(high,enabled=true,n=4){
    source.j.q=high ? .1 : 0;
    b.step(1/120,enabled,body,mass,axis,n,null,{[release]:high});
  }
  signal(true);
  c.energy=capacity;
  signal(true);
  assert.equal(c.remaining,0);
  signal(false);signal(true);
  assert.ok(c.remaining>0);
  const left=c.energy;
  signal(true,false);signal(true,true,0);
  assert.equal(c.energy,left);
  for(let i=1;i<48;i++)signal(true);
  assert.equal(c.energy,0);
}
function gain(type,kmh,classic,hz,load=mass){
  const b=harvest([{type,release:'full'}],null,classic);
  b.cells[0].energy=capacity;
  v={x:kmh/3.6,y:0,z:0};
  for(let i=0;i<hz*.4;i++)b.step(1/hz,true,body,load,axis,4,null);
  assert.equal(b.cells[0].energy,0);
  return Math.abs(v.x*3.6-kmh);
}
for(const type of ['rotor','winder'])for(const [grams,target] of [[40.8,30],[80,22],[115,17]]){
  const load=4.4+(grams-38)*.14;
  const high=target/gain(type,160,false,120,load);
  for(const speed of [80,100,130,160,220,-180]){
    const ratio=Math.abs(speed)<=100?1:speed===130?(1+high)/2:high;
    const base=gain(type,speed,false,120,load);
    for(const hz of [60,120,240]){
      const delta=gain(type,speed,true,hz,load);
      assert.ok(Math.abs(delta/base-ratio)<1e-8);
      if(speed===160)assert.ok(Math.abs(delta-target)<1e-8);
    }
  }
}
console.log('harvest passed');
