import * as THREE from 'three';

// Six tapered streamlines in one static mesh. Only the phase and the actual
// tow strength change per frame. All dimensions are local to the car.
export function createDraftFlow(root, profile, carIndex) {
  const { length, width, height, centerX, centerZ, minY } = profile;
  const positions = [], tangents = [], coords = [], settings = [], indices = [];
  const steps = 18;
  function ribbon(side, layer, points, radius, weight) {
    const curve = new THREE.CatmullRomCurve3(points.map(([x,y,z]) =>
      new THREE.Vector3(centerX + x * length, minY + y * height, centerZ + side * z * width * 0.5)));
    const path = curve.getPoints(steps);
    const tangent = new THREE.Vector3();
    const seed = layer * 0.37 + side * 0.07;
    for (let i = 0; i <= steps; i++) {
      const base = positions.length / 3;
      tangent.subVectors(path[Math.min(steps, i+1)], path[Math.max(0, i-1)]).normalize();
      for (const edge of [-1, 1]) {
        positions.push(path[i].x,path[i].y,path[i].z);
        tangents.push(tangent.x,tangent.y,tangent.z);
        coords.push(i / steps,edge);
        settings.push(radius,weight,seed);
      }
      if (i < steps) indices.push(base,base+1,base+2,base+2,base+1,base+3);
    }
  }
  for (const side of [-1,1]) {
    // Split the oncoming flow around the fenders, then lift it over the rear wing.
    ribbon(side, 0, [[.92,.44,.65],[.48,.52,1.00],[.12,.64,1.14],[-.36,.65,1.15],[-.69,.71,1.07],[-1.02,.91,1.20]], .078, 1);
    ribbon(side, 1, [[.76,.50,.39],[.38,.76,.54],[.05,1.07,.60],[-.30,1.12,.64],[-.54,1.14,.72],[-.90,1.02,.88]], .060, .95);
    ribbon(side, 2, [[.69,.31,.99],[.37,.33,1.15],[-.10,.37,1.21],[-.48,.42,1.28],[-.84,.61,1.19]], .045, .75);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('tangentDir', new THREE.Float32BufferAttribute(tangents,3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(coords,2));
  geometry.setAttribute('strand', new THREE.Float32BufferAttribute(settings,3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += 0.18;

  const uniforms = { strength: {value: 0}, phase: {value: carIndex * .23} };
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, toneMapped: false,
    side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: `
      attribute vec3 tangentDir;
      attribute vec3 strand;
      uniform float phase;
      varying vec3 flow;
      void main() {
        float t = uv.x;
        float travel = t - phase + strand.z;
        vec3 p = position;
        p.y += (0.009 + 0.045*t*t) * sin(6.283185 * (travel + t));
        vec3 eye = (modelViewMatrix * vec4(p,1.0)).xyz;
        vec3 tangent = mat3(modelViewMatrix) * tangentDir;
        vec3 across = cross(eye,tangent);
        across *= inversesqrt(max(dot(across,across),0.00001));
        float taper = 4.0*t*(1.0-t);
        eye += across * uv.y * strand.x * (0.45 + 0.55*taper);
        gl_Position = projectionMatrix * vec4(eye,1.0);
        flow = vec3(travel,uv.y,taper*strand.y);
      }`,
    fragmentShader: `
      uniform float strength;
      varying vec3 flow;
      void main() {
        float sweep = abs(fract(flow.x) - 0.5);
        float pulse = 1.0 - smoothstep(0.02,0.34,sweep);
        float edge = abs(flow.y);
        float core = 1.0 - smoothstep(0.035,0.36,edge);
        float halo = (1.0-edge)*(1.0-edge);
        float alpha = strength * flow.z * (0.35 + 0.65*pulse) * (0.67*core + 0.42*halo);
        gl_FragColor = vec4(mix(vec3(0.4,0.84,1.0),vec3(0.94,0.995,1.0),core),min(alpha,1.0));
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'DraftFlow';
  mesh.visible = false;
  root.add(mesh);

  return function update(dt, target, kmh) {
    if (!mesh.visible && target < 0.01) return;
    const strength = uniforms.strength;
    strength.value += (target - strength.value) * (1 - Math.exp(-dt * 15));
    mesh.visible = strength.value >= 0.01;
    if (mesh.visible) uniforms.phase.value = (uniforms.phase.value + dt * (0.75 + kmh * 0.008)) % 1;
  };
}
