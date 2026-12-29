// Import in a browser after Rapier initialization.
import * as THREE from 'three';
import RAPIER from 'rapier3d';
import {buildTrackEntities} from '../src/tracks.js?v=250';

const scene=new THREE.Scene(),world=new RAPIER.World({x:0,y:-42,z:0});
const cars=[0,1,2,3,4].map(idx=>({idx,code:'C'+idx,name:'Car '+idx}));
const build=(list,width=2.64)=>buildTrackEntities('silverstone',width,.58,scene,world,RAPIER,list);
const track=build(cars.slice(0,2)),handle=track.trackCollider.handle;
function same(a,b,label){
  if(a.length!==b.length||a.some((value,i)=>Math.abs(value-b[i])>.00001))
    throw new Error('Pit update differs from fresh build: '+label);
}
export const results=[];
try{
  for(const list of [cars,[cars[0],cars[2],cars[4]],cars.slice(0,2)]){
    track.updateRoster(list,true);
    const fresh=build(list);
    try{
      const actual=track.trackCollider;
      if(actual.handle!==handle||!actual.isValid())throw new Error('Lost suspension collider');
      same(actual.vertices(),fresh.trackCollider.vertices(),'deck');
      same(actual.indices(),fresh.trackCollider.indices(),'triangles');
      same(track.group.children[0].geometry.index.array,fresh.group.children[0].geometry.index.array,'rail openings');
      if(JSON.stringify(track.spline.pitZone)!==JSON.stringify(fresh.spline.pitZone))throw new Error('Pit routing mismatch');
      for(const {idx} of cars){
        const bay=track.group.getObjectByName('PitBay-'+idx);
        const ref=fresh.group.getObjectByName('PitBay-'+idx);
        if(!!bay!==!!ref||bay&&bay.position.distanceTo(ref.position)>.00001)throw new Error('Bay '+idx);
      }
      results.push(list.length);
    }finally{fresh.dispose()}
  }
  const geo=track.group.children[0].geometry;
  for(const width of [1.15,4,2.64]){
    track.resize(2.2,cars,false);
    track.advanceWidth(0);
    track.advanceWidth(80);
    track.resize(width,cars,true);
    track.advanceWidth(100);
    track.advanceWidth(250);
    track.finishWidth();
    const fresh=build(cars,width);
    try{
      if(track.resizing||track.trackCollider.handle!==handle||track.group.children[0].geometry!==geo)throw Error('Road replaced');
      same(track.trackCollider.vertices(),fresh.trackCollider.vertices(),'resized deck');
      same(track.trackCollider.indices(),fresh.trackCollider.indices(),'resized indices');
      for(const key of ['position','normal','uv']){
        same(geo.attributes[key].array,fresh.group.children[0].geometry.attributes[key].array,key);
      }
      results.push(width);
    }finally{fresh.dispose()}
  }
}finally{track.dispose();world.free()}
