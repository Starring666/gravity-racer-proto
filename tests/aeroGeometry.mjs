// node tests/aeroGeometry.mjs /path/to/three.module.js
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {pathToFileURL} from 'node:url';
import {newSheet,resolveSheet} from '../src/sheetData.js';
if(process.argv[2])registerHooks({resolve(id,ctx,next){
  if(id==='three')return {url:pathToFileURL(process.argv[2]).href,shortCircuit:true};
  return next(id,ctx);
}});
const {Mesh,BoxGeometry,Group}=await import('three');
const {sheetMesh}=await import('../src/sheetMesh.js');
const {makeAero,STRIDE}=await import('../src/aero.js');
const sheet=newSheet('reference','carbon','rect',{at:[-1.7,.65,0],n:[0,1,0]});
Object.assign(sheet,{length:.42,width:1.24,tilt:14});
const part=resolveSheet(sheet),mesh=sheetMesh(part);
const shell=new Mesh(new BoxGeometry(2.6,.5,1.4));
let builds=0;
function setup(mode){
  const car=new Group().add(shell.clone()),wing=mesh.clone();
  car.position.set(73,121,19);car.rotation.y=2;
  if(mode==='stock')car.add(wing);
  return makeAero({build(draw,align){
    builds++;align(-.32);
    for(const child of car.children)draw(child);
    if(mode==='upgrade'||mode==='duplicate')draw(wing);
    return -.32;
  },panels:['sheet','duplicate'].includes(mode)?[{part,mesh:wing}]:[]});
}
const baseline=setup('none').read(),car=setup('stock'),stock=car.read();
for(const mode of ['upgrade','sheet','duplicate'])assert.deepEqual(setup(mode).read(),stock);
assert.ok(stock[1]>baseline[1]&&stock[5]>baseline[5]&&stock[6]<0);
assert.ok(stock[5+STRIDE]<0&&stock[8]>0);
assert.ok(Math.abs(stock[4])<1e-6&&Math.abs(stock[7])<1e-6);
const count=builds;
for(let i=0;i<10000;i++)assert.equal(car.read(),stock);
assert.equal(builds,count);
car.reset();assert.equal(builds,count+1);
assert.deepEqual(car.read(),setup('sheet').read());
