import * as units from './scale.js?v=237';
import {roadGroups} from './undertray.js?v=233';
import * as THREE from 'three';
import RAPIER from 'rapier3d';
import {buildRapierCar} from './car.js?v=246';

// Two fresh, isolated releases. No races, replays, leaderboard or AI state
// are mutated. Copy only the collision mesh, never the city or its materials.
export async function trial(track,meta,model,cfg,build,live,full,report) {
  const world=new RAPIER.World({x:0,y:-units.gravity,z:0});
  const dt=1/120;
  let car;
  try {
    world.timestep=dt;
    world.integrationParameters.numSolverIterations=12;
    world.integrationParameters.numAdditionalFrictionIterations=4;
    const collider=track.trackCollider;
    const flags=RAPIER.TriMeshFlags;
    const desc=RAPIER.ColliderDesc.trimesh(collider.vertices(),collider.indices(),
      flags?flags.ORIENTED|flags.FIX_INTERNAL_EDGES:undefined);
    const road=world.createCollider(desc.setCollisionGroups(roadGroups).setFriction(.05).setRestitution(0),world.createRigidBody(RAPIER.RigidBodyDesc.fixed()));
    const spline=track.spline;
    let s=spline.startS;
    car=buildRapierCar({...cfg,realPhysics:track.realPhysics,workbenchBuild:build},spline.sample(s),new THREE.Scene(),world,RAPIER,road.handle,
      {...meta,carIdx:meta.idx,facetCar:model});
    const motion={position:new THREE.Vector3(),velocity:new THREE.Vector3()},spring={fired:false};
    const goal=full?spline.finishS:spline.startS+150;
    let previous=s;
    for(let i=0;i<(full?14400:2400);i++) {
      if(i%80===0){
        await new Promise(resolve=>setTimeout(resolve,0));
        if(!live())return null;
        report(Math.max(0,Math.floor((s-spline.startS)/(goal-spline.startS)*100)));
      }
      motion.position.copy(car.body.translation());
      motion.velocity.copy(car.body.linvel());
      s=spline.findNearestS(motion.position,s);
      if(spline.isLoop && previous>spline.length-20 && s<20)s+=spline.length;
      if(Math.abs(s-previous)>40)return null;
      if(s>=goal)return (i-(s-goal)/(s-previous))*dt*(track.realPhysics?units.second:1);
      const fr=spline.sample(s);
      if(motion.position.distanceTo(fr.pos)>15)return null;
      car.applyForces(dt,i*dt,spring,fr,track.hw,track.railH,spline,motion,[],false);
      world.step();previous=s;
    }
    return null;
  } finally {
    car?.dispose();world.free();
  }
}
