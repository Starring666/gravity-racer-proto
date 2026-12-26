import * as THREE from 'three';

// Control polygons in plan view. The last three spans share the pit straight.
const plans = {
  tokyo: [[0,0],[42,0],[150,0],[161,57],[139,89],[184,140],[130,192],
    [48,192],[2,136],[-61,136],[-103,198],[-192,198],[-237,139],
    [-166,92],[-248,54],[-225,0],[-147,0],[-80,0],[-32,0]],
  vegas: [[0,0],[35,0],[99,0],[105,56],[72,104],[0,104],[-36,62],
    [-109,103],[-151,66],[-147,0],[-102,0],[-52,0],[-26,0]],
};

export function cityPoints(id, n, ds) {
  const polygon = plans[id], count = polygon.length, length = n * ds;
  const plan = [], run = [0];
  // Periodic cubic B-spline keeps curvature continuous even at the tight esses.
  for (let i = 0; i <= n; i++) {
    const k = i * count / n, j = Math.floor(k), t = k - j;
    const weights = [(1-t)**3, 4-6*t*t+3*t**3, 1+3*t+3*t*t-3*t**3, t**3];
    const p = new THREE.Vector3();
    weights.forEach((weight, m) => {
      const [x,z] = polygon[(j+m-1+count)%count];
      p.x += x * weight / 6;
      p.z += z * weight / 6;
    });
    plan.push(p);
    if (i) run.push(run[i-1] + p.distanceTo(plan[i-1]));
  }
  const tokyo = id === 'tokyo', drop = tokyo ? 56 : 32;
  const ramp = t => .5 - .5 * Math.cos(Math.PI * THREE.MathUtils.clamp(t,0,1));
  const origin = plan[0].x;
  for (let i = 0; i <= n; i++) {
    const u = run[i] / run[n];
    plan[i].x -= origin;
    plan[i].y = 6 + drop * (1 - ramp(u/.61) + ramp((u-.62)/(tokyo ? .29 : .22)));
  }
  // Solve horizontal scale for a fixed 3D lap length, then sample in true metres.
  const arc = [0];
  let scale = length/run[n];
  for (let pass=0; pass<5; pass++) {
    for (let i=1; i<=n; i++) arc[i] = arc[i-1] + Math.hypot(
      (run[i]-run[i-1])*scale, plan[i].y-plan[i-1].y);
    if (pass<4) scale *= length / arc[n];
  }
  const path = [];
  for (let i=0, j=1; i<n; i++) {
    const s = i*ds;
    while (arc[j] < s) j++;
    const p = plan[j-1].clone().lerp(plan[j], (s-arc[j-1])/(arc[j]-arc[j-1]));
    p.x *= scale;
    p.z *= scale;
    path.push(p);
  }
  const tangent = i => path[(i+1+n)%n].clone().sub(path[(i-1+n)%n]).normalize();
  return Array.from({length:n+1}, (_, i) => {
    const T = tangent(i), yaw = Math.atan2(T.z,T.x);
    const a = tangent(i-12), b = tangent(i+12);
    const curvature = Math.atan2(a.x*b.z-a.z*b.x, a.x*b.x+a.z*b.z)/(24*ds);
    const bank = -.64*Math.tanh(11*curvature);
    const R = new THREE.Vector3(-T.z,0,T.x).normalize().applyAxisAngle(T,-bank);
    const U = R.clone().cross(T);
    return {s:i*ds,pos:path[i%n].clone(),T,R,U,yaw,slope:T.y,curvature,bank,isGap:false,widthMult:1};
  });
}
