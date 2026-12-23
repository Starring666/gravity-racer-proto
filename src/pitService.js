import * as THREE from 'three';

const PI = Math.PI, smooth = THREE.MathUtils.smoothstep;
const graphite = 0x212938, rubber = 0x10151c, steel = 0x96a9ba, pearl = 0xe4ebee;
const amber = 0xff9318, cyan = 0x60edff, green = 0x57ff97;
export const compounds = {
  ceramic: { letter: 'S', color: 0xff3648 },
  standard: { letter: 'M', color: 0xffcf26 },
  monster: { letter: 'H', color: 0xf7faff },
};

// One draw per finish/profile, independent of the number of moving parts.
function makeTools(bay) {
  const pose = new THREE.Object3D(), tint = new THREE.Color();
  const metal = new THREE.MeshStandardMaterial({ metalness: 0.64, roughness: 0.29 });
  const enamel = new THREE.MeshStandardMaterial({ metalness: 0.22, roughness: 0.28 });
  const lamp = new THREE.MeshBasicMaterial({ toneMapped: false, side: THREE.DoubleSide });
  const batches = [];
  function batch(geo, mat, capacity) {
    const mesh = new THREE.InstancedMesh(geo, mat, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.name = 'Pit tooling';
    // Fixed envelope in bay space covers the full range of motion.
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0,0.55,0),3.7);
    bay.add(mesh);
    batches.push(mesh);
    return (x,y,z, w,h,d, color, angle = 0) => {
      pose.position.set(x,y,z);
      pose.rotation.z = angle;
      pose.scale.set(w,h,d);
      pose.updateMatrix();
      mesh.setMatrixAt(mesh.count, pose.matrix);
      mesh.setColorAt(mesh.count++, tint.set(color));
    };
  }
  return {
    box: batch(new THREE.BoxGeometry(), enamel, 240),
    rod: batch(new THREE.CylinderGeometry(1,1,1,12), metal, 128),
    disc: batch(new THREE.CylinderGeometry(1,1,1,24).rotateX(PI/2), metal, 160),
    nut: batch(new THREE.CylinderGeometry(1,1,1,6).rotateX(PI/2), enamel, 40),
    led: batch(new THREE.BoxGeometry(), lamp, 64),
    ring: batch(new THREE.RingGeometry(0.94,1,48), lamp, 48),
    begin() { for (const m of batches) m.count = 0; },
    end() {
      for (const m of batches) {
        m.visible = !!m.count;
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }
    },
  };
}

export function createServiceRig(bay, team) {
  const tools = makeTools(bay);
  const { box, rod, disc, nut, led, ring } = tools;
  const dock = new THREE.Vector3();
  const spareRack = new THREE.Group();
  let owner = null, parked = false, saved = null;

  // Rendering may borrow a car for the garage preview. Never write the service
  // position into Rapier, interpolation history, ghost recording or follow cam.
  function prepare(car) {
    if (owner !== car) {
      owner = car;
      spareRack.clear();
      if (car.detachable) car.wheelMeshes.forEach(w => spareRack.add(w.clone()));
      saved = [car.rootGroup, ...car.wheelMeshes, car.contactShadowMesh].map(obj => ({
        obj, pos: new THREE.Vector3(), rot: new THREE.Quaternion(), visible: true,
      }));
    }
    for (const s of saved) {
      s.pos.copy(s.obj.position);
      s.rot.copy(s.obj.quaternion);
      s.visible = s.obj.visible;
    }
    parked = false;
  }
  function restore() {
    if (parked) return;
    for (const s of saved) {
      s.obj.position.copy(s.pos);
      s.obj.quaternion.copy(s.rot);
      s.obj.visible = s.visible;
    }
    // Clones share the car's resources. Keep them out of track disposal.
    spareRack.removeFromParent();
  }
  function place(obj, x,y,z, weight) {
    dock.set(x,y,z).applyQuaternion(bay.quaternion).add(bay.position);
    obj.position.lerp(dock, weight);
    obj.quaternion.slerp(bay.quaternion, weight);
  }
  function deck(open, height, status) {
    for (const end of [-1,1]) {
      const x = end * 0.76;
      box(x,0.026,0, 0.56,0.012,1.04, rubber);
      if (height > 0) {
        for (const side of [-1,1]) {
          const z = side * 0.34;
          rod(x,0.04+height*0.19,z, 0.124,0.08+height*0.38,0.124, graphite);
          rod(x,0.04+height*0.49,z, 0.081,0.04+height,0.081, steel);
          rod(x,0.04+height*0.36,z, 0.13,0.035,0.13, amber);
        }
      }
      box(x,0.033+height,0, 0.50,0.035,0.96, graphite);
      box(x,0.05+height,0, 0.36,0.03,0.86, rubber);
      for (const side of [-1,1]) {
        const X = end * 1.52, z = side * 1.065;
        box(X,0.026,z, 1.88,0.012,0.49, rubber);
        for (const edge of [-1,1]) {
          box(X,0.034,z+edge*(0.116+0.096*open), 1.82,0.014,0.224-0.19*open, graphite);
          box(X,0.042,z+edge*0.22, 1.72,0.01,0.018, steel);
          led(X+edge*0.74,0.047,z+edge*0.218, 0.22,0.012,0.022, status);
        }
        for (let j = 0; j < 3; j++) box(X+end*(0.68+0.07*j),0.043,z,0.032,0.006,0.32*(1-open)+0.005,amber);
      }
    }
  }

  function park() {
    if (parked) return;
    owner = saved = null;
    parked = true;
    spareRack.clear();
    tools.begin();
    deck(0,0,0x63768b);
    tools.end();
  }
  park();

  // Telescopic boom, parallel return line, braided supply hose and pivot caps.
  function arm(x,y,z, end, side, status) {
    const base = end * 2.29, elbow = end * 2.23, ey = y * 0.54 + 0.06;
    const rise = smooth(y,-0.22,0.18);
    const mount = 0.15*rise-0.092;
    box(base,mount,z-side*0.068,0.33,0.115,0.27,graphite);
    box(base,mount+0.058,z-side*0.068,0.292,0.027,0.24,steel);
    box(base,mount,z+side*0.074,0.20,0.048,0.018,rubber);
    led(base,mount,z+side*0.085,0.158,0.014,0.008,status);
    rod(base,mount+0.082,z,0.095,0.05,0.095,graphite);
    rod(base,mount+0.107,z,0.086,0.018,0.086,amber);
    const tube = (a,b,c,d,r,col,offset=0) =>
      rod((a+c)/2,(b+d)/2,z+side*offset,r,Math.hypot(c-a,d-b),r,col,Math.atan2(a-c,d-b));
    tube(base,0,elbow,ey,0.064,graphite);
    tube(base-end*0.105,0,elbow-end*0.105,ey,0.035,steel);
    const angle = Math.atan2(y-ey,x-elbow), len = Math.hypot(x-elbow,y-ey);
    const casing = (k,l,h,depth,c,off) =>
      box(elbow+(x-elbow)*k,ey+(y-ey)*k,z+off*side,len*l,h,depth,c,angle);
    tube(elbow,ey,x,y,0.047,steel);
    casing(0.34,0.63,0.139,0.102,pearl,0);
    casing(0.34,0.45,0.066,0.015,graphite,0.055);
    casing(0.28,0.24,0.029,0.018,team.color,0.064);
    for (let i=0;i<3;i++) casing(0.45+0.034*i,0.017,0.043,0.019,steel,0.063);
    let a = base+end*0.09, b = 0;
    for (let i=1;i<=9;i++) {
      const f=i/9, c=base+(x-base)*f*f+end*0.09*(1-f), d=y*f+0.18*Math.sin(PI*f);
      tube(a,b,c,d,0.014,rubber,-0.055);
      tube(a,b,c,d,0.007,amber,-0.032);
      a=c; b=d;
    }
    for (const [u,v] of [[elbow,ey],[x,y]]) {
      disc(u,v,z,0.105,0.105,0.15,graphite);
      disc(u,v,z+side*0.08,0.081,0.081,0.025,steel);
      nut(u,v,z+side*0.098,0.045,0.045,0.022,rubber,angle);
      ring(u,v,z+side*0.094,0.069,0.069,1,status);
    }
  }

  function head(x,y,z,side,r,angle,spin,status,closed,axisZ) {
    const out = n => z+side*n;
    const extension = Math.abs(axisZ-z);
    disc(x,y,out(extension/2),0.041,0.041,extension,steel);
    disc(x,y,axisZ,0.077,0.077,0.088,graphite);
    nut(x,y,axisZ+side*0.05,0.051,0.051,0.025,amber,spin);
    ring(x,y,axisZ+side*0.046,0.069,0.069,1,status);
    if (closed) {
      disc(x,y,out(-0.022),r,r,0.11,graphite);
      ring(x,y,out(0.036),r*0.93,r*0.93,1,status);
    }
    disc(x,y,out(-0.041),0.048,0.048,0.145,steel);
    disc(x,y,out(0.047),0.102,0.102,0.088,graphite);
    disc(x,y,out(0.094),0.075,0.075,0.02,steel);
    ring(x,y,out(0.105),0.073,0.073,1,status);
    nut(x,y,axisZ+side*0.065,0.029,0.029,0.02,rubber,spin);
    for (let j=0;j<3;j++) {
      const a = angle+j*PI*2/3, dx=Math.cos(a)*r, dy=Math.sin(a)*r;
      box(x+dx*0.54,y+dy*0.54,out(0.05), r*0.81,0.038,0.045,steel,a);
      box(x+dx*0.87,y+dy*0.87,out(0.02), r*0.32,0.072,0.09,pearl,a);
      box(x+dx*0.94,y+dy*0.94,out(-0.023), r*0.14,0.058,0.042,rubber,a);
      led(x+dx*0.86,y+dy*0.86,out(0.069), r*0.19,0.014,0.009,status,a);
    }
  }

  function draw(car, shot) {
    const { t, preview, from, to } = shot;
    const ramp = (a,b) => smooth(t,a,b);
    // Stay docked through the final frame. The live mesh still represents
    // the discarded wheel until the simulation commits the new compound.
    const weight = preview ? 1 : ramp(0,0.20);
    const lift = 0.53*ramp(0.015,0.24)*(1-ramp(1.65,1.87));
    const rebound = t>1.87 ? -0.021*Math.sin((t-1.87)*PI*2/0.13)*(1-ramp(1.87,2)) : 0;
    const deploy = ramp(0.075,0.33)*(1-ramp(1.68,1.90));
    const engage = ramp(0.30,0.415)*(1-ramp(1.59,1.70));
    const out = ramp(0.615,0.85)*(1-ramp(1.15,1.40));
    const turn = PI*ramp(0.85,1.15);
    const spin = 16*PI*(ramp(0.41,0.61)-ramp(1.4,1.59));
    const status = t>=1.59 ? green : t>=0.4 && t<1.4 ? cyan : amber;
    prepare(car);
    bay.add(spareRack);
    tools.begin();
    deck(ramp(0,0.12)*(1-ramp(1.88,1.98)),lift,status);
    const resize = ramp(1.62,1.86);
    const delta = car.wheelSize(0,to).radius-car.wheelSize(0,from).radius;
    const ride = car.serviceHeight(from);
    const heightChange = car.serviceHeight(to)-ride;
    // Raise the chassis ahead of a larger tyre, lower it after a smaller one seats.
    const clearance = heightChange * (heightChange>0 ? ramp(0.8,1.15) : resize);
    place(car.rootGroup,0,ride+0.025+lift+rebound+clearance,0,weight);
    if (preview) place(car.contactShadowMesh,0,0.052,0,1);
    for (let i=0;i<4;i++) {
      const {x,z} = car.wheelAnchors[i], end = Math.sign(x), side = Math.sign(z);
      const old = car.wheelSize(i,from), fresh = car.wheelSize(i,to);
      const r = Math.max(old.radius,fresh.radius), w = Math.max(old.half,fresh.half);
      const y = old.radius+0.034+lift+delta*resize;
      const gap = car.detachable ? r+0.064 : 0;
      const cx = x+end*gap, cy = (y+r+0.18)*deploy-r-0.18;
      const dx = end*gap*Math.cos(turn), dy = gap*Math.sin(turn);
      // Both hubs ride on the outer rail. Only the spindle aligned with
      // the axle extends inwards. The waiting tyre clears the bumper.
      const rail = side*Math.max(0.965,0.81+w,Math.abs(z)+2*w+0.034);
      const axisZ = rail+side*(w+0.098);
      const extend = engage*(car.detachable ? 1-out : 1);
      const oldStroke = (z-rail)*((t<0.85 || !car.detachable) ? extend : 0);
      const newStroke = (z-rail)*(t>1.15 ? extend : 0);
      const oldFace = rail+oldStroke+side*(old.half+0.022);
      const newFace = rail+newStroke+side*(fresh.half+0.022);
      if (car.detachable) {
        const wheel = car.wheelMeshes[i], spare = spareRack.children[i];
        const captured = t>=0.615;
        const ox = cx-dx, oy = captured ? cy+dy : y, oz = captured ? rail+oldStroke : z;
        const nx = cx+dx, ny = t>1.4 ? y : cy-dy, nz = t>1.4 ? z : rail+newStroke;
        place(wheel,ox,oy,oz,weight);
        if (captured) wheel.rotateZ(-end*turn);
        spare.position.set(nx,ny,nz);
        spare.rotation.set(0,0,end*(PI-turn));
        const scale = wheel.scale;
        spare.scale.set(scale.x*fresh.radius/old.radius,scale.y*fresh.radius/old.radius,scale.z*fresh.half/old.half);
        spare.visible = ny > -r;
        if (oy < -r) wheel.visible = false;
        if (weight === 1) {
          const used = new THREE.Color(compounds[from].color).multiplyScalar(0.35+0.55*car.getTireWear());
          ring(ox,oy,oz+side*(old.half+0.003),old.radius*0.79,old.radius*0.79,1,used);
          ring(nx,ny,nz+side*(fresh.half+0.003),fresh.radius*0.79,fresh.radius*0.79,1,compounds[to].color);
        }
        if (out>0) {
          disc(x,y,z-side*0.12,r*0.28,r*0.28,0.24,graphite);
          disc(x,y,z,0.59*r,0.59*r,0.043,steel);
          for (let j=0;j<10;j++) {
            const a = j*PI/5;
            disc(x+Math.cos(a)*0.47*r,y+Math.sin(a)*0.47*r,z+side*0.022,0.009,0.009,0.004,rubber);
          }
          disc(x,y,z+side*0.022,0.35*r,0.35*r,0.054,graphite);
          nut(x,y,z+side*0.056,0.13*r,0.13*r,0.046,steel);
          box(x-end*0.49*r,y,z+side*0.026,0.21*r,0.59*r,0.076,team.color);
        }
      }
      if (deploy <= 0) continue;
      arm(cx,cy,axisZ,end,side,status);
      if (car.detachable) {
        box(cx,cy,axisZ-side*0.05,2*gap,0.086,0.06,graphite,-end*turn);
        head(cx+dx,cy-dy,newFace,side,fresh.radius,PI-end*turn,spin,status,false,axisZ);
      }
      head(cx-dx,cy+dy,oldFace,side,old.radius,-end*turn,spin,status,!car.detachable,axisZ);
    }
    tools.end();
  }
  return { bay, draw, park, restore };
}
