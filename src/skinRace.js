import * as THREE from 'three';
import {shellPieces} from './skinGeometry.js?v=275';
import {disposeCutGeometry} from './shellCut.js?v=275';

export function fitSkin(shell,plans,root,scene,world,RAPIER,legacy){
  if(!shell||!plans.length)return null;
  const baked=shellPieces(shell,plans,legacy);if(!baked)return null;
  const {keep,pieces}=baked;
  const originalVisibility=shell.meshes.map(m=>m.visible);
  root.add(keep);
  const panels=pieces.map(({plan,mesh,fraction})=>{
    const box=new THREE.Box3().setFromObject(mesh);
    const center=box.getCenter(new THREE.Vector3()),half=box.getSize(new THREE.Vector3()).multiplyScalar(.47);
    const mass=2.4*fraction;
    root.add(mesh);mesh.visible=plan.mode==='release';
    return {plan,mesh,center,half,mass,removed:!mesh.visible,body:null,collider:null,age:0};
  });
  function showReleasedCuts(){
    const cutOpen=panels.some(p=>p.removed);
    shell.meshes.forEach((m,i)=>m.visible=!cutOpen&&originalVisibility[i]);
    keep.visible=cutOpen;
    const showRim=m=>{
      const id=m.userData.cutRim;
      if(id!=null)m.visible=panels[id].removed;
    };
    keep.traverse(showRim);
    for(const p of panels){
      p.mesh.visible=p.mesh.parent===scene||(cutOpen&&!p.removed);
      p.mesh.traverse(showRim);
    }
  }
  showReleasedCuts();
  function drop(p,car){
    p.removed=true;p.age=0;
    if(!p.body){
      p.body=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCcdEnabled(true).setLinearDamping(.8).setAngularDamping(1.3));
      p.collider=world.createCollider(RAPIER.ColliderDesc.cuboid(...p.half.toArray().map(x=>Math.max(.008,x))).setMass(Math.max(.001,p.mass)).setFriction(.52),p.body);
    }
    const q=new THREE.Quaternion().copy(car.rotation()),offset=p.center.clone().applyQuaternion(q);
    const position=offset.clone().add(car.translation()),omega=new THREE.Vector3().copy(car.angvel());
    const v=omega.clone().cross(offset).add(car.linvel()).addScaledVector(offset.clone().normalize(),1.8);
    p.body.setEnabled(true);p.collider.setCollisionGroups(0);p.body.setTranslation(position,true);
    p.body.setRotation(q,true);p.body.setLinvel(v,true);p.body.setAngvel(omega,true);scene.add(p.mesh);
  }
  return {
    get loss(){return panels.reduce((m,p)=>m+(p.removed?p.mass:0),0)},
    shell(){
      const trees=new THREE.Group();
      for(const group of [keep,...panels.filter(p=>!p.removed).map(p=>p.mesh)]){
        const copy=group.clone();copy.visible=true;trees.add(copy);
      }
      return trees;
    },
    advance(dt,time,speed,canRelease,car,floor){
      let changed=false;
      for(const p of panels){
        if(!p.removed&&canRelease&&(p.plan.trigger==='speed'?speed:time)>=p.plan.threshold){drop(p,car);changed=true}
        if(!p.body?.isEnabled())continue;
        if(p.age<.09&&p.age+dt>=.09)p.collider.setCollisionGroups(0xffffffff);
        p.age+=dt;
        const pos=p.body.translation();
        if(Number.isFinite(floor)&&pos.y<floor){p.body.setTranslation({...pos,y:floor+p.half.y},true);p.body.sleep()}
      }
      if(changed)showReleasedCuts();
      return changed;
    },
    sync(){
      for(const p of panels)if(p.removed&&p.body?.isEnabled()){
        p.mesh.quaternion.copy(p.body.rotation());
        p.mesh.position.copy(p.center).applyQuaternion(p.mesh.quaternion).negate().add(p.body.translation());
      }
    },
    reset(){for(const p of panels){
      p.body?.setEnabled(false);p.removed=p.plan.mode==='remove';root.add(p.mesh);p.mesh.visible=!p.removed;
      p.mesh.position.set(0,0,0);p.mesh.quaternion.identity();
    }showReleasedCuts()},
    snapshot(){return panels.map(p=>p.mesh.parent===scene?[...p.mesh.position.toArray(),...p.mesh.quaternion.toArray()]:null)},
    remote(rows){
      if(!Array.isArray(rows))return false;
      let changed=false;
      panels.forEach((p,i)=>{
        if(p.plan.mode!=='release')return;
        const pose=rows[i],out=Array.isArray(pose)&&pose.length===7&&pose.every(Number.isFinite);
        if(p.removed!==out){p.removed=out;changed=true}
        if(out){scene.add(p.mesh);p.mesh.position.fromArray(pose);p.mesh.quaternion.fromArray(pose,3).normalize()}
        else if(p.mesh.parent!==root){root.add(p.mesh);p.mesh.position.set(0,0,0);p.mesh.quaternion.identity()}
      });
      if(changed)showReleasedCuts();
      return changed;
    },
    dispose(){for(const p of panels){if(p.body)world.removeRigidBody(p.body);disposeCutGeometry(p.mesh)}disposeCutGeometry(keep)}
  };
}
