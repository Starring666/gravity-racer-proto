import * as THREE from 'three';

const PI = Math.PI, smooth = THREE.MathUtils.smoothstep;
const graphite = 0x22252a, basalt = 0x101216, onyx = 0x21252c, steel = 0x464b53;
// A small bevel catches the environment on the edges of each broad face.
// Profiles are in the XY plane, with their depth centred on the spindle.
function shell(outline, depth, bevel) {
  const shape = new THREE.Shape(outline.map(([x,y]) => new THREE.Vector2(x,y)));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: depth-2*bevel, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1,
  });
  return geo.translate(0,0,bevel-depth/2);
}

// Loft closed cross-sections with narrow polished arrises. Each adjacent
// pair uses exactly the same edge vertices, including on mirrored arms.
function cutMetal(sections, bevel) {
  const points = [];
  let centre = new THREE.Vector3();
  const rings = sections.map(section => {
    const corners = section.map(v => new THREE.Vector3(...v));
    const ring = [];
    corners.forEach((v,i) => {
      centre.add(v);
      for (const j of [-1,1]) {
        const adjacent = corners[(i+j+corners.length)%corners.length];
        ring.push(v.clone().lerp(adjacent,Math.min(0.23,bevel/v.distanceTo(adjacent))));
      }
    });
    return ring;
  });
  centre.divideScalar(sections.length*sections[0].length);
  const mid = centre.clone();
  const face = (a,b,c) => {
    const normal = THREE.Triangle.getNormal(a,b,c,new THREE.Vector3());
    if (normal.dot(a.clone().sub(centre))<0) [b,c] = [c,b];
    points.push(...a,...b,...c);
  };
  for (let k=1;k<rings.length;k++) {
    const lower = rings[k-1], upper = rings[k];
    centre = new THREE.Vector3();
    for (const ring of [lower,upper]) for (const point of ring) centre.add(point);
    centre.divideScalar(2*lower.length);
    for (let i=0;i<lower.length;i++) {
      const next = (i+1)%lower.length;
      face(lower[i],lower[next],upper[next]);
      face(upper[next],upper[i],lower[i]);
    }
  }
  centre = mid;
  for (const ring of [rings[0],rings[rings.length-1]]) {
    for (let i=2;i<ring.length;i++) face(ring[0],ring[i-1],ring[i]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  geo.computeVertexNormals();
  return geo;
}

function makeTools(bay) {
  const pose = new THREE.Object3D(), tint = new THREE.Color();
  const satin = new THREE.MeshStandardMaterial({ metalness: 0.48, roughness: 0.32 });
  const metal = new THREE.MeshPhysicalMaterial({
    metalness: 0.94, roughness: 0.105, clearcoat: 1, clearcoatRoughness: 0.045,
    envMapIntensity: 1.9,
  });
  // The gallery HDR doesn't include the strip lights under the pit canopy.
  // Reflect those in bay coordinates so highlights travel with the viewpoint.
  const inverse = new THREE.Matrix3().setFromMatrix4(
    new THREE.Matrix4().makeRotationFromQuaternion(bay.quaternion)).transpose();
  metal.onBeforeCompile = shader => {
    shader.uniforms.pitInverse = { value: inverse };
    shader.uniforms.pitOrigin = { value: bay.position };
    shader.fragmentShader = 'uniform mat3 pitInverse; uniform vec3 pitOrigin;\n' + shader.fragmentShader.replace(
      '#include <opaque_fragment>', `
      vec3 V = normalize(vViewPosition);
      vec3 ray = pitInverse * inverseTransformDirection(reflect(-V, normal), viewMatrix);
      float grazing = pow(clamp(1.0 - abs(dot(V,normal)),0.0,1.0), 3.0);
      vec3 point = pitInverse * (cameraPosition - pitOrigin - (vec4(vViewPosition,0.0) * viewMatrix).xyz);
      // Narrow skylights and a broad falloff around the overhead work lights.
      float light = abs(fract((abs(point.x) + 0.48*ray.x*sign(point.x) + 0.25*ray.y + 0.37*point.y - 0.32) / 0.92) - 0.5);
      float reflection = (0.58*(1.0-smoothstep(0.012,0.028,light)) + 0.42*exp(-light*12.0))
                       * smoothstep(-0.15, 0.38, ray.y);
      float roof = smoothstep(0.05, 0.85, ray.y);
      float window = abs(fract(atan(ray.x,ray.z)*1.45 + 0.18)-0.5);
      float strip = (1.0-smoothstep(0.026,0.055,window)) * smoothstep(-0.55,0.25,ray.y);
      float rim = 1.0-smoothstep(0.018,0.065,abs(ray.y-0.38));
      float soft = pow(max(0.0,1.0-abs(ray.y-0.46)),5.0);
      float fill = 0.009 + 0.035*roof + 0.049*soft + 0.39*strip + 0.32*rim + reflection;
      vec3 neutral = vec3(0.82,0.90,1.0);
      outgoingLight = mix(outgoingLight, vec3(dot(outgoingLight,vec3(0.21,0.72,0.07))), 0.8)
        + neutral * (fill*(0.65+grazing)+0.24*grazing);
      #include <opaque_fragment>`);
  };
  // A triangular footprint, a single raised ridge and a truncated point
  // over the rotary axis. The spindle sits behind the point of the arm.
  const spike = side => cutMetal([
    [[0.60,-1,-0.055*side],[1.17,-1,-0.055*side],[0.90,-1,0.10*side]],
    [[-0.064,0.018,-0.045*side],[0.085,0.018,-0.045*side],[0.002,0.018,0.048*side]],
    [[-0.048,0.055,-0.036*side],[0.03,0.055,-0.036*side],[-0.03,0.055,0.014*side]],
  ],0.015);
  const section = (x,h,z,cut) => [
    [-x+cut,h,-z],[x-cut,h,-z],[x,h,-z+cut],[x,h,z-cut],
    [x-cut,h,z],[-x+cut,h,z],[-x,h,z-cut],[-x,h,-z+cut],
  ];
  const plinth = cutMetal([
    section(0.52,0,0.39,0.15),section(0.35,0.78,0.31,0.10),
    section(0.48,1,0.38,0.14),
  ],0.009);
  const plate = shell([
    [-0.50,-0.29],[-0.40,-0.46],[0.40,-0.46],[0.50,-0.29],
    [0.50,0.29],[0.40,0.46],[-0.40,0.46],[-0.50,0.29],
  ],1,0.025).rotateX(-PI/2);
  const carrier = shell([
    [-1,-0.042],[0,-0.086],[1,-0.042],
    [1,0.042],[0,0.086],[-1,0.042],
  ],0.056,0.009);
  const batches = [];
  function batch(geo, mat, capacity) {
    const mesh = new THREE.InstancedMesh(geo, mat, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.name = 'Pit tooling';
    // Fixed envelope in bay space covers the full range of motion.
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0,0.55,0),3.7);
    bay.add(mesh);
    batches.push(mesh);
    return (x,y,z, w,h,d, color, angle = 0, flip = false) => {
      pose.position.set(x,y,z);
      pose.rotation.set(0,flip ? PI : 0,angle);
      pose.scale.set(w,h,d);
      pose.updateMatrix();
      mesh.setMatrixAt(mesh.count, pose.matrix);
      mesh.setColorAt(mesh.count++, tint.set(color));
    };
  }
  return {
    box: batch(new THREE.BoxGeometry(), satin, 20),
    spikes: [batch(spike(1), metal, 2),batch(spike(-1), metal, 2)],
    plate: batch(plate, satin, 3),
    plinth: batch(plinth, metal, 1),
    carrier: batch(carrier, metal, 4),
    disc: batch(new THREE.CylinderGeometry(1,1,1,40).rotateX(PI/2), metal, 64),
    lock: batch(new THREE.CylinderGeometry(1,1,1,6).rotateX(PI/2), metal, 12),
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

// Measure once per service, in chassis space. Only the footprint under
// the saddle is relevant, so baked wheels and low splitters cannot set its height.
function underbody(root) {
  root.updateWorldMatrix(true,true);
  const inverse = root.matrixWorld.clone().invert();
  const local = new THREE.Matrix4(), point = new THREE.Vector3();
  let low = Infinity;
  root.traverseVisible(obj => {
    if (!obj.isMesh) return;
    const positions = obj.geometry.attributes.position;
    local.multiplyMatrices(inverse,obj.matrixWorld);
    for (let i=0; i<positions.count; i++) {
      point.fromBufferAttribute(positions,i).applyMatrix4(local);
      if (Math.abs(point.x)<0.69 && Math.abs(point.z)<0.4) low = Math.min(low,point.y);
    }
  });
  return Number.isFinite(low) ? low : -0.15;
}

export function createServiceRig(bay) {
  const tools = makeTools(bay);
  const { box, spikes, plate, plinth, carrier, disc, lock } = tools;
  const dock = new THREE.Vector3();
  const spareRack = new THREE.Group();
  let owner = null, parked = false, saved = null, floorY = 0;

  // Rendering may borrow a car for the garage preview. Never write the service
  // position into Rapier, interpolation history, ghost recording or follow cam.
  function prepare(car) {
    if (owner !== car) {
      owner = car;
      floorY = underbody(car.rootGroup);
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

  function deck(open, height) {
    // One recessed lift, with the hydraulics fully enclosed below the saddle.
    plate(0,0.027,0, 1.39,0.012,0.83, basalt);
    if (height > 0) {
      plinth(0,0.028,0, 1.13,height,0.85, onyx);
    }
    plate(0,0.018+height,0, 1.33,0.057,0.8, graphite);
    plate(0,0.055+height,0, 1.26,0.018,0.76, basalt);

    for (const end of [-1,1]) {
      for (const side of [-1,1]) {
        const x = end * 1.52, z = side * 1.075;
        box(x,0.026,z, 1.90,0.012,0.48, basalt);
        // The two flush panels slide apart, leaving a single shadow line.
        const width = 0.23 - 0.22*open;
        for (const edge of [-1,1]) {
          box(x,0.033,z+edge*(0.233-width/2), 1.88,0.009,width, graphite);
        }
      }
    }
  }

  function park() {
    if (parked) return;
    owner = saved = null;
    parked = true;
    spareRack.clear();
    tools.begin();
    deck(0,0);
    tools.end();
  }
  park();

  function arm(x,y,z,end,side) {
    if (y <= 0) return;
    const run = Math.max(0.40,2.22-Math.abs(x));
    const offset = 0.096;
    disc(x,y,z+side*0.046,0.055,0.055,0.064,basalt);
    const spike = spikes[end===side ? 0 : 1];
    spike(x,y,z+side*offset,run,y,1,onyx,0,end<0);
  }

  function head(x,y,face,side,r,spin,closed,axisZ) {
    // Coaxial coupler and captive centre lock. Nothing crosses the tyre face.
    const reach = Math.abs(axisZ-face);
    disc(x,y,face+side*reach/2,0.047,0.047,reach,steel);
    const radius = closed ? r : r*0.39;
    disc(x,y,face-side*0.023,radius,radius,closed ? 0.11 : 0.085,graphite);
    disc(x,y,axisZ,0.076,0.076,0.073,basalt);
    lock(x,y,axisZ+side*0.039,0.039,0.039,0.013,steel,spin);
  }

  function draw(car, shot) {
    const { t, preview, from, to } = shot;
    const ramp = (a,b) => smooth(t,a,b);
    // Stay docked through the final frame. The live mesh still represents
    // the discarded wheel until the simulation commits the new compound.
    const weight = preview ? 1 : ramp(0,0.20);
    // At the midpoint of a turn, the lower tyre must clear the floor.
    let travel = 0.43;
    for (let i=0;i<4;i++) {
      const old = car.wheelSize(i,from).radius, fresh = car.wheelSize(i,to).radius;
      travel = Math.max(travel, Math.max(old,fresh)+fresh-old+0.12);
    }
    const lift = travel*ramp(0.015,0.24)*(1-ramp(1.65,1.87));
    const rebound = t>1.87 ? -0.021*Math.sin((t-1.87)*PI*2/0.13)*(1-ramp(1.87,2)) : 0;
    const deploy = ramp(0.075,0.33)*(1-ramp(1.68,1.90));
    const engage = ramp(0.30,0.415)*(1-ramp(1.59,1.70));
    const out = ramp(0.615,0.85)*(1-ramp(1.15,1.40));
    const turn = PI*ramp(0.85,1.15);
    const spin = 16*PI*(ramp(0.41,0.61)-ramp(1.4,1.59));
    prepare(car);
    bay.add(spareRack);
    tools.begin();
    const resize = ramp(1.62,1.86);
    const delta = car.wheelSize(0,to).radius-car.wheelSize(0,from).radius;
    const ride = car.serviceHeight(from);
    const heightChange = car.serviceHeight(to)-ride;
    // Raise the chassis ahead of a larger tyre, lower it after a smaller one seats.
    const clearance = heightChange * (heightChange>0 ? ramp(0.8,1.15) : resize);
    const contact = THREE.MathUtils.clamp(ride+floorY+0.025,0.064,0.48);
    const padTravel = (contact-0.064+clearance)*ramp(0,0.05)*(1-ramp(1.87,1.97));
    deck(ramp(0,0.12)*(1-ramp(1.88,1.98)),Math.max(0,lift+padTravel));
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
      const rail = side*Math.max(0.92,0.81+w,Math.abs(z)+2*w+0.025);
      const axisZ = rail+side*(w+0.078);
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
        // The waiting wheel can be a different compound from the one on the car.
        spare.getObjectByName('CompoundBand').material = car.bandMaterial(to);
        spare.position.set(nx,ny,nz);
        spare.rotation.set(0,0,end*(PI-turn));
        const scale = wheel.scale;
        spare.scale.set(scale.x*fresh.radius/old.radius,scale.y*fresh.radius/old.radius,scale.z*fresh.half/old.half);
        spare.visible = ny > -r;
        if (oy < -r) wheel.visible = false;
        if (out>0) {
          disc(x,y,z-side*0.12,r*0.28,r*0.28,0.24,graphite);
          disc(x,y,z,0.59*r,0.59*r,0.043,steel);
          disc(x,y,z+side*0.022,0.32*r,0.32*r,0.054,basalt);
          lock(x,y,z+side*0.056,0.13*r,0.13*r,0.025,steel);
        }
      }
      if (deploy <= 0) continue;
      arm(cx,cy,axisZ,end,side);
      if (car.detachable) {
        carrier(cx,cy,axisZ,gap,1,1,graphite,-end*turn);
        head(cx+dx,cy-dy,newFace,side,fresh.radius,spin,false,axisZ);
      }
      head(cx-dx,cy+dy,oldFace,side,old.radius,spin,!car.detachable,axisZ);
    }
    tools.end();
  }
  return { bay, draw, park, restore };
}
