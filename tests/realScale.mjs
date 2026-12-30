// Import in the game after Rapier has initialized.
import * as THREE from 'three';
import RAPIER from 'rapier3d';
import {buildRapierCar} from '../src/car.js?v=261';
import * as units from '../src/scale.js?v=237';

const V=THREE.Vector3,T=new V(Math.sqrt(.75),-.5,0),U=new V(.5,Math.sqrt(.75),0),R=new V(0,0,1);
const spline={sample:s=>({s,pos:T.clone().multiplyScalar(s),T,U,R}),findNearestS:p=>p.dot(T),finishS:10000};

function descend(weightMass){
  const world=new RAPIER.World({x:0,y:-units.gravity,z:0}),dt=world.timestep=1/120;
  const cfg={realPhysics:true,wheel:'standard',mods:[],weightMass,comX:0,comY:.05,comZ:0};
  const car=buildRapierCar(cfg,spline.sample(0),new THREE.Scene(),world,RAPIER,0,{carIdx:0,model:'f40'});
  const motion={position:new V(),velocity:new V()};
  try{
    const mass=car.getMass()*units.grams;
    if(Math.abs(mass-38-weightMass*units.grams)>.05)throw Error('mass '+mass);
    const a=car.measureAero(15/3.6/units.velocity);
    if(!(a.drag>0&&Math.abs(a.drag*units.newton-.6125*a.area*a.cd*(15/3.6)**2)<1e-8))throw Error('drag');
    for(let i=0;i<600;i++){
      motion.position.copy(car.body.translation());
      motion.velocity.copy(car.body.linvel());
      const h=-motion.position.y*units.metre;
      if(h>=1){
        const speed=motion.velocity.dot(T)*units.velocity;
        if(!(speed>4&&speed<Math.sqrt(2*9.81*h)))throw Error('speed '+speed);
        return {mass,speed,time:i*dt*units.second};
      }
      car.applyForces(dt,i*dt,{fired:false},spline.sample(motion.position.dot(T)),3,.6,spline,motion,[],false);
      world.step();
    }
    throw Error('did not descend');
  }finally{car.dispose();world.free()}
}
if(Math.abs(units.gravity*units.metre/units.second**2-9.81)>1e-10)throw Error('gravity');
export const results=[descend(0),descend(3)];
