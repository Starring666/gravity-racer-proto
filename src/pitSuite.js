import * as THREE from 'three';

function canvasMap(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'));
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

export function baySign({ carIdx, name, paintColor }) {
  return canvasMap(1200, 200, ctx => {
    const color = '#' + new THREE.Color(paintColor).getHexString();
    const bg = ctx.createLinearGradient(0, 0, 0, 200);
    bg.addColorStop(0, '#252d38');
    bg.addColorStop(1, '#0a1017');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1200, 200);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 18, 200);
    ctx.fillRect(189, 32, 5, 136);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#bac7d5';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText('BOX', 105, 49);
    ctx.font = 'italic 900 97px sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText(String(carIdx + 1).padStart(2, '0'), 102, 124);
    // Fit long imported file names without cropping either end.
    const font = n => '800 ' + n + 'px system-ui, sans-serif';
    ctx.font = font(119);
    ctx.font = font(Math.max(58, Math.min(119, 119 * 912 / Math.max(1, ctx.measureText(name).width))));
    ctx.fillText(name, 675, 94, 912);
    ctx.fillStyle = color;
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.translate(1140 + 15 * i, 151);
      ctx.transform(1, 0, -0.37, 1, 0, 0);
      ctx.fillRect(0, 0, 9, 26);
      ctx.restore();
    }
  });
}

// Fixed, decorative engineering display. The map uses the current circuit's centreline.
function raceDisplay(spline) {
  return canvasMap(1024, 384, ctx => {
    ctx.fillStyle = '#091320';
    ctx.fillRect(0, 0, 1024, 384);
    const line = (x, y, w, h, color) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };
    for (let x = 16; x < 1024; x += 32) line(x, 78, 1, 278, '#223344');
    for (let y = 78; y < 370; y += 32) line(15, y, 987, 1, '#223344');
    ctx.font = 'bold 31px sans-serif';
    ctx.fillStyle = '#eef7ff';
    ctx.fillText('GRAVITY   /   STRATEGY', 26, 51);
    ctx.fillStyle = '#4de8cc';
    ctx.fillText(spline.id.toUpperCase(), 729, 51, 256);
    line(21, 66, 977, 3, '#58dcd3');
    const box = new THREE.Box3();
    for (const p of spline.pts) box.expandByPoint(p.pos);
    const mid = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    const scale = Math.min(383 / size.x, 224 / size.z);
    ctx.beginPath();
    for (const { pos } of spline.pts) ctx.lineTo(222 + (pos.x-mid.x)*scale, 219 + (pos.z-mid.z)*scale);
    ctx.closePath();
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#e4f9ff';
    ctx.stroke();
    ['#46e2ba', '#ffbc66', '#76baff'].forEach((color, row) => {
      ctx.beginPath();
      for (let x = 0; x < 500; x++) {
        const p = spline.pts[Math.floor(x / 500 * spline.pts.length)];
        const v = [p.pos.y / Math.max(1, size.y), p.bank, p.curvature * 15][row];
        ctx.lineTo(470 + x, 139 + row * 87 - 32 * Math.tanh(v));
      }
      ctx.lineWidth = 4;
      ctx.strokeStyle = color;
      ctx.stroke();
    });
  });
}

// Plank seams, lengthwise fibres and grain variation repeat across the lounge.
function timber() {
  let seed = 354;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const map = canvasMap(512, 512, ctx => {
    ctx.fillStyle = '#986643';
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 32) {
      ctx.fillStyle = 'rgba(241,190,135,' + random() * .42 + ')';
      ctx.fillRect(0, y, 512, 31);
      ctx.fillStyle = '#734728';
      ctx.fillRect(0, y, 512, 1);
      ctx.fillRect(Math.floor(random() * 512), y, 1, 32);
      for (let j = 0; j < 155; j++) {
        ctx.fillStyle = j % 2 ? '#612f191e' : '#fff3c81c';
        ctx.fillRect(random() * 632 - 120, y + random() * 31, 12 + random() * 146, .75);
      }
    }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  return map;
}

// One small atlas per bay. Refresh only on a visible data change, not every frame.
function statusPanel(bay) {
  const map = canvasMap(512, 384, () => {});
  const material = new THREE.MeshBasicMaterial({ map, toneMapped: false });
  const ctx = map.image.getContext('2d');
  let lastCompound, lastLife, lastStatus, lastColor;
  function update(entity, status) {
    const compound = entity?.getWheelType() || 'standard';
    const life = Math.round((entity?.getTireWear() ?? 1) * 100);
    if (compound === lastCompound && life === lastLife && status === lastStatus && bay.paintColor === lastColor) return;
    lastCompound = compound;
    lastLife = life;
    lastStatus = status;
    lastColor = bay.paintColor;
    const [code, color] = ({ ceramic: ['S', '#ff6267'], monster: ['H', '#eaefff'] })[compound] || ['M', '#ffce50'];
    ctx.fillStyle = '#08111e';
    ctx.fillRect(0, 0, 512, 384);
    ctx.fillStyle = '#253342';
    ctx.fillRect(0, 192, 512, 4);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#99b3c9';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText('TYRE LIFE', 202, 46);
    ctx.fillText('PIT    /    BOX   0' + (bay.carIdx + 1), 88, 243);
    ctx.strokeStyle = '#39445a';
    ctx.lineWidth = 15;
    ctx.beginPath();
    ctx.arc(96, 96, 64, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.arc(96, 96, 64, -Math.PI/2, Math.PI*(life/50-.5));
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 82px sans-serif';
    ctx.fillText(life + '%', 203, 125);
    ctx.textAlign = 'center';
    ctx.fillText(code, 96, 101);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#' + new THREE.Color(bay.paintColor).getHexString();
    ctx.fillRect(22, 220, 37, 142);
    ctx.fillStyle = status === 'SERVICE' ? '#ff5948' : status === 'INBOUND' ? '#ffc55a' : '#3ee2ba';
    ctx.fillText(status, 83, 322, 400);
    map.needsUpdate = true;
  }
  update(null, 'READY');
  return { material, update };
}

function glassFinish() {
  return canvasMap(1024, 256, ctx => {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, 'rgba(35,64,77,.87)');
    grad.addColorStop(.28, 'rgba(116,163,192,.41)');
    grad.addColorStop(.55, 'rgba(144,179,197,.28)');
    grad.addColorStop(1, 'rgba(50,86,111,.76)');
    ctx.fillStyle = grad;
    ctx.fillRect(0,0,1024,256);
    ctx.save();
    ctx.transform(1,0,-.54,1,0,0);
    ctx.fillStyle = '#dbf5ff1a';
    for (const x of [99, 606, 960]) {
      ctx.fillRect(x,0,62,256);
      ctx.fillRect(x+66,0,10,256);
    }
    ctx.restore();
    ctx.fillStyle = '#eaf9ffbe';
    for (let x = 3; x < 1024; x += 7) ctx.fillRect(x, 158, 3, 2);
  });
}

function shadowMaterial() {
  const map = canvasMap(64, 64, ctx => {
    const grad = ctx.createRadialGradient(32,32,1,32,32,32);
    grad.addColorStop(0, '#0b0804da');
    grad.addColorStop(.49, '#100d0962');
    grad.addColorStop(1, '#100d0900');
    ctx.fillStyle = grad;
    ctx.fillRect(0,0,64,64);
  });
  return new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false });
}

// Batch the fittings within each bay. Hundreds of pieces share a small number
// of draw calls and are frustum culled with their own garage.
function fittings(parent) {
  const batches = new Map();
  const pose = new THREE.Object3D();
  const cube = new THREE.BoxGeometry();
  const plane = new THREE.PlaneGeometry();
  // Folded, tapered leaves, pivoted at the base.
  const leaf = new THREE.BufferGeometry();
  leaf.setAttribute('position', new THREE.Float32BufferAttribute([
    0,0,0, -.46,.35,.10, 0,.47,.05, .46,.35,.10, -.32,.78,.28, .32,.78,.28, 0,.94,.52,
  ], 3));
  leaf.setIndex([0,2,1, 0,3,2, 1,2,4, 2,3,5, 2,5,4, 4,5,6]);
  leaf.computeVertexNormals();
  const tube = new THREE.CylinderGeometry(.5, .5, 1, 18);
  const cushion = new THREE.BoxGeometry(1, 1, 1, 5, 5, 5);
  const { position, normal } = cushion.attributes;
  const point = new THREE.Vector3(), nearest = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    nearest.copy(point).clampScalar(-.40, .40);
    point.sub(nearest).normalize();
    normal.setXYZ(i, ...point);
    position.setXYZ(i, ...point.multiplyScalar(.10).add(nearest));
  }
  function part(geometry) {
    return (material, x, y, z, w, h, d, color = 0xffffff, yaw = 0, tilt = 0, roll = 0) => {
      if (!batches.has(material)) batches.set(material, new Map());
      const kinds = batches.get(material);
      if (!kinds.has(geometry)) kinds.set(geometry, []);
      pose.position.set(x, y, z);
      pose.scale.set(w, h, d);
      pose.rotation.set(tilt, yaw, roll, 'YXZ');
      pose.updateMatrix();
      kinds.get(geometry).push([pose.matrix.clone(), new THREE.Color(color)]);
    };
  }
  function finish() {
    for (const [material, kinds] of batches) for (const [geometry, parts] of kinds) {
      const batch = new THREE.InstancedMesh(geometry, material, parts.length);
      parts.forEach(([matrix, color], i) => {
        batch.setMatrixAt(i, matrix);
        batch.setColorAt(i, color);
      });
      batch.receiveShadow = true;
      parent.add(batch);
    }
  }
  return { blade: part(leaf), patch: part(plane), box: part(cube), round: part(cushion), cyl: part(tube), finish };
}

export function createPitSuiteKit(spline, glows) {
  function material(options, night = 0) {
    const mat = new THREE.MeshStandardMaterial(options);
    if (night) glows.push({ mat, dayIntensity: mat.emissiveIntensity, nightIntensity: night });
    return mat;
  }
  // Satin graphite with punched vents and a soft wash from the upper rail.
  const panelMap = canvasMap(384, 512, ctx => {
    const wash = ctx.createLinearGradient(0, 0, 0, 512);
    wash.addColorStop(0, '#36404c');
    wash.addColorStop(.05, '#8896a3');
    wash.addColorStop(.34, '#475261');
    wash.addColorStop(.83, '#343d49');
    wash.addColorStop(1, '#161e28');
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, 384, 512);
    for (let y = 0; y < 512; y += 2) {
      ctx.fillStyle = y % 6 ? '#e3f1ff0a' : '#08142017';
      ctx.fillRect(0, y, 384, 1);
    }
    for (let y = 74; y < 437; y += 13) {
      for (let x = 16; x < 374; x += 13) {
        ctx.fillStyle = '#a9bac9';
        ctx.fillRect(x, y + 1, 5, 5);
        ctx.fillStyle = '#17202b';
        ctx.fillRect(x, y, 5, 5);
      }
    }
  });
  const graphite = material({
    map: panelMap, bumpMap: panelMap, bumpScale: .008, roughness: .52, metalness: .45,
    emissiveMap: panelMap, emissive: 0xd7e6fb, emissiveIntensity: .13,
  }, .54);
  const woodMap = timber();
  const wood = material({ map: woodMap, roughness: .48, bumpMap: woodMap, bumpScale: .004,
    emissiveMap: woodMap, emissive: 0xffdcbd, emissiveIntensity: .07 }, .56);
  const foliage = material({ roughness: .64, side: THREE.DoubleSide });
  const ao = shadowMaterial();
  const weave = canvasMap(128,128,ctx => {
    ctx.fillStyle = '#f8f7f4';
    ctx.fillRect(0,0,128,128);
    ctx.fillStyle = '#54403334';
    for (let i=0; i<128; i+=3) {
      ctx.fillRect(0,i,128,1);
      ctx.fillRect(i,0,1,128);
    }
  });
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping;
  weave.repeat.set(5,5);
  const textile = material({ map: weave, bumpMap: weave, bumpScale: .006, roughness: .88 });
  const glass = material({
    map: glassFinish(), roughness: .085, metalness: .29, envMapIntensity: 1.38,
    transparent: true, opacity: .49, depthWrite: false, side: THREE.DoubleSide,
  });
  glass.forceSinglePass = true;
  const display = raceDisplay(spline);
  const lcd = material({ map: display, roughness: .38, emissive: 0xffffff,
    emissiveMap: display, emissiveIntensity: .68 }, 1.1);
  const warm = material({ color: 0xffe0ac, emissive: 0xffbf75, emissiveIntensity: .78 }, 2.3);
  const enamel = material({ color: 0xffffff, roughness: .32, metalness: .17 });
  const diffused = material({ color: 0xfbf3e5, roughness: .69,
    emissive: 0xffba7c, emissiveIntensity: .04 }, .42);
  return { wood, textile, glass, lcd, warm, enamel, diffused, ao, foliage, graphite };
}

// Coordinates are relative to the front of the ground-floor garage, +Z inward.
export function buildPitSuite(bay, kit, layout, finishes) {
  const { width, depth, front, floor, height, first, last } = layout;
  const { wood, textile, glass, lcd, warm, enamel, diffused, ao, foliage } = kit;
  const { metal, carbon, team, cool, wall } = finishes;
  const root = new THREE.Group();
  root.name = 'PitSuite';
  root.position.z = front;
  bay.add(root);
  const { box, round, cyl, finish, blade, patch } = fittings(root);
  const live = statusPanel(layout.bay);
  function shadow(x,y,z,w,d) {
    patch(ao, x, y, z, w, d, 1, 0xffffff, 0, -Math.PI/2);
  }
  const edge = width / 2, roof = floor + height, middle = floor + height / 2;
  const black = 0x17202a, steel = 0x526171, ivory = 0xf6e9d2;
  function pane(x, z, w, yaw) {
    const window = new THREE.Mesh(new THREE.PlaneGeometry(w, height - .13), glass);
    window.position.set(x, middle, z);
    window.rotation.y = yaw;
    window.renderOrder = 2;
    root.add(window);
  }
  function screen(x, y, z, w, row = -1) {
    const h = w * .375;
    box(enamel, x, y, z, w + .085, h + .085, .105, black);
    const geo = new THREE.PlaneGeometry(w,h);
    if (row !== -1) {
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setY(i, (uv.getY(i) + 1 - row) * .5);
    }
    const panel = new THREE.Mesh(geo, row === -1 ? lcd : live.material);
    panel.position.set(x, y, z - .054);
    panel.rotation.y = Math.PI;
    root.add(panel);
  }

  // Wraparound curtain wall, recessed gaskets and continuous head/sill rails.
  pane(0, -.18, width - .14, Math.PI);
  for (const y of [floor + .06, roof - .06]) {
    box(carbon, 0, y, -.18, width, .12, .19);
    box(metal, 0, y, -.285, width, .032, .023);
  }
  for (let i = -3; i <= 3; i++) {
    const x = i * (edge - .086) / 3;
    box(carbon, x, middle, -.18, .097, height, .15);
    box(metal, x, middle, -.27, .052, height, .04);
  }
  box(carbon, 0, roof-.37, -.20, width, .044, .067);
  for (const s of [-1, 1]) {
    const outside = s < 0 ? first : last;
    const border = s * (edge - .09);
    if (outside) {
      pane(border, 1.19, 2.74, s * Math.PI / 2);
      for (const y of [floor + .06, roof - .06, roof - .37])
        box(carbon, border, y, 1.19, .16, .093, 2.75);
      for (const z of [1.18, 2.53]) box(metal, border, middle, z, .19, height, .078);
      box(wall, border, middle, (depth+2.56)/2, .18, height, depth-2.56);
      for (let i = 0; i < 22; i++) {
        box(metal, s*(edge+.016), middle, 2.62+i*.168, .084, height-.12, .047, 0x8f9ea9);
      }
      box(team, s*(edge+.065), floor+.16, 4.43, .042, .09, 3.74);
      for (let j = 0; j < 8; j++) box(metal, s*(edge+.018), 1.78, .48+j*.76, .034, 3.5, .041);
    } else {
      box(wall, border, middle, (depth-.18)/2, .18, height, depth+.18);
    }
    // Solid reveals, wood lining and low skirting on the inner walls.
    box(wood, s*(edge-.208), middle, 4.32, .065, height, 3.56);
    box(carbon, s*(edge-.25), floor+.075, 4.32, .035, .15, 3.56);
    box(metal, s*(edge-.09), middle, 2.51, .20, height, .08);
  }
  box(wood, 0, floor+.018, depth/2-.20, width-.30, .036, depth+.02);
  box(wood, 0, middle, depth-.29, width-.32, height, .078);
  box(diffused, 0, roof-.042, 2.93, width-.31, .084, 6.35);
  for (let i = 0; i < 26; i++) box(wood, 1.43+i*.129, middle, depth-.38, .065, height, .12);
  for (const z of [.46, 2.78, 5.50]) {
    box(carbon, 0, roof-.097, z, width-.45, .035, .17);
    box(warm, 0, roof-.119, z, width-.59, .016, .063);
  }
  // Cantilevered soffit, warm downlights, parapet and roof-mounted air handlers.
  for (let i = 0; i < 9; i++) box(wood, 0, roof-.035, -.38-i*.123, width, .067, .099);
  for (let i = -3; i <= 3; i++) cyl(warm, i*1.48, roof-.078, -.88, .14, .028, .14);
  box(warm, 0, roof-.037, -1.47, width-.05, .037, .04);
  box(metal, 0, roof+.075, -1.53, width+.06, .046, .055);
  for (const s of [-1, 1]) {
    box(metal, s*edge, roof+.34, 2.48, .08, .096, 7.9);
    box(metal, s*edge, floor-.02, 2.68, .08, .084, 7.48);
    const x = s * 3.55;
    box(metal, x, roof+.57, 4.86, 1.83, .42, 1.45);
    cyl(carbon, x, roof+.79, 4.86, 1.12, .026, 1.12);
    for (let i = -5; i <= 5; i++) {
      box(metal, x, roof+.812, 4.86+i*.09, 1.08, .023, .026);
      box(carbon, x+i*.143, roof+.58, 4.127, .081, .26, .025);
    }
  }

  // Lounge: stitched sectional, low oval table, reading material and pendant lights.
  const y = floor + .04;
  box(textile, 2.5, y+.012, 2.44, 4.30, .023, 3.68, 0x655547);
  box(textile, 2.5, y+.025, 2.44, 4.14, .011, 3.51, 0x998475);
  function sofa(x, z, count, yaw) {
    const length = count * .90;
    const unit = (dy, dz, l, h, d, color, offset = 0, tilt = 0) => {
      round(textile, x + Math.sin(yaw)*dz + Math.cos(yaw)*offset, y + dy,
        z + Math.cos(yaw)*dz - Math.sin(yaw)*offset, l,h,d,color,yaw,tilt);
    };
    unit(.155, 0, length+.16, .24, .86, black);
    unit(.31, 0, length+.24, .28, .97, 0xc2a586);
    for (let i = 0; i < count; i++) {
      const dx = (i-(count-1)/2)*.9;
      unit(.46, -.08, .887, .22, .81, ivory, dx);
      unit(.77, .32, .886, .68, .24, ivory, dx, .13);
      if (i===0 || i===count-1) unit(.76, .08, .45, .40, .155, steel, dx, .22);
    }
    for (const side of [-1,1]) unit(.55, 0, .15, .47, .96, 0xe6c5a4, side*(length/2+.075));
  }
  shadow(2.44,y+.041,3.63,4.38,1.80);
  shadow(4.09,y+.041,1.65,1.56,1.90);
  shadow(.99,y+.041,1.65,1.56,1.90);
  shadow(2.52,y+.041,2.03,2.47,1.64);
  shadow(-2.32,y+.013,2.34,6.28,2.22);
  sofa(2.44, 3.66, 3, 0);
  sofa(4.09, 1.65, 1, Math.PI/2);
  sofa(.99, 1.65, 1, -Math.PI/2);
  cyl(carbon, 2.52, y+.265, 2.03, .94, .47, .64);
  cyl(wood, 2.52, y+.543, 2.03, 1.77, .094, 1.08);
  box(enamel, 2.26, y+.61, 2, .43, .044, .28, ivory, .22);
  box(team, 2.26, y+.636, 2, .42, .012, .27, 0xffffff, .22);
  for (const x of [2.68, 2.97]) {
    cyl(diffused, x, y+.68, 2.09, .14, .18, .14);
    cyl(textile, x, y+.772, 2.09, .115, .006, .115, 0x452717);
  }
  for (const x of [1.73, 2.52, 3.31]) {
    cyl(carbon, x, roof-.34, 2.04, .019, .52, .019);
    cyl(metal, x, roof-.625, 2.04, .35, .16, .35, 0xc08e56);
    cyl(warm, x, roof-.725, 2.04, .304, .046, .304);
  }
  // Rimmed planters with two layers of angled leaves.
  for (const [x,z] of [[4.46,.47],[-4.44,.48],[.06,3.94]]) {
    cyl(enamel, x,y+.30,z,.51,.60,.51,black);
    cyl(metal, x,y+.59,z,.535,.047,.535);
    cyl(textile,x,y+.616,z,.47,.015,.47,0x241a11);
    shadow(x,y+.014,z,1.21,1.21);
    for (let i = 0; i < 19; i++) {
      const a = i * 2.4, spread = -.29 + .59 * (i%4)/3, length = .63+.16*(i%3);
      blade(foliage,x,y+.58,z,.15,length,.46,i%2 ? 0x286545 : 0x709048,a,spread);
    }
  }

  // Service door to the rear gallery, with a recessed steel frame and key reader.
  box(metal, 0, y+1.13, 6.04, 1.01, 2.26, .085);
  box(carbon, 0, y+1.1, 5.99, .917, 2.20, .042);
  box(metal, 0, y+.128, 5.96, .90, .236, .025);
  box(metal, .32, y+1.05, 5.948, .047, .40, .07);
  box(enamel, -.62, y+1.06, 6.01, .11, .17, .11, black);
  box(cool, -.62, y+1.1, 5.95, .06, .017, .022);
  box(warm, 0, y+2.35, 6.04, .70, .043, .13);

  // Timing desk and padded task chairs. Screens face the pit lane.
  screen(-2.29, y+1.52, 5.94, 3.9);
  box(carbon,-2.29,y+.395,5.71,4.50,.77,.56);
  box(warm,-2.29,y+.78,5.414,4.46,.033,.019);
  box(wood,-2.34,y+.94,2.31,4.35,.13,1.01);
  for (const x of [-4.31,-.38]) box(carbon,x,y+.47,2.31,.14,.93,.88);
  box(enamel,-2.34,y+.63,2.05,3.93,.45,.08,black);
  box(team,-2.34,y+.71,1.99,3.93,.075,.057);
  for (const x of [-3.73,-2.34,-.95]) {
    box(metal,x,y+1.15,2.44,.075,.33,.08);
    screen(x,y+1.40,2.40,1.14, x < -3 ? 0 : x > -2 ? 1 : -1);
    shadow(x,y+.018,3.31,1.30,1.28);
    box(carbon,x,y+1.03,2.04,.68,.05,.23);
    cyl(carbon,x,y+.081,3.31,.56,.106,.56);
    cyl(metal,x,y+.31,3.31,.095,.44,.095);
    round(textile,x,y+.55,3.31,.68,.16,.68,black);
    round(textile,x,y+1.015,3.57,.63,1.015,.19,steel,0,.11);
    round(textile,x,y+1.49,3.61,.41,.25,.17,black);
  }
  box(wood,2.59,y+.52,5.67,4.12,1.04,.64);
  box(diffused,2.59,y+1.065,5.67,4.18,.075,.72);
  for (const x of [1.15,2.59,4.03]) {
    box(metal,x,y+1.23,5.66,.041,.29,.043);
    cyl(warm,x,y+1.485,5.66,.32,.27,.32);
  }

  // Workshop below: roller-door runners, lined inspection pad, rolling tool
  // chests with brushed pulls, wall displays and flush inspection strips.
  for (const s of [-1,1]) {
    box(metal,s*4.17,1.76,-.07,.085,3.52,.12);
    box(cool,s*4.26,2.76,-.091,.028,1.31,.028);
    box(team,s*4.63,.54,-.091,.69,.111,.032);
    box(metal,s*4.63,.193,-.096,.86,.35,.032);
    box(carbon,s*4.763,1.29,3.40,.055,.62,5.81);
    box(team,s*4.724,1.55,3.40,.05,.104,5.82);
    box(cool,s*4.67,2.93,3.4,.058,.08,5.24);
    for (let j = 0; j < 9; j++) box(metal,s*4.72,2.35,.76+j*.63,.071,1.31,.035);
    const x = s*3.36;
    box(carbon,x,.664,3.86,1.74,1.045,.82);
    box(metal,x,1.214,3.86,1.84,.072,.91);
    for (let j = 0; j < 5; j++) {
      box(j===4 ? team : enamel,x,.276+j*.194,3.43,1.60,.165,.047, j===4 ? 0xffffff : steel);
      box(metal,x,.315+j*.194,3.394,1.09,.031,.041);
    }
    for (const dx of [-.69,.69]) for (const dz of [-.28,.28])
      cyl(carbon,x+dx,.107,3.86+dz,.18,.095,.18,0xffffff,0,Math.PI/2);
    box(metal,x,1.594,4.03,.09,.695,.082);
    screen(x,1.96,3.978,1.54,s<0 ? 0 : 1);
    shadow(x,.021,3.86,2.9,1.93);
    box(cool,s*1.89,.023,2.92,.05,.009,5.48);
    box(carbon,s*2.51,3.42,2.90,.49,.14,5.64);
    box(cool,s*2.51,3.341,2.90,.34,.022,5.45);
    for (const z of [1.05,2.94,4.83]) box(metal,s*2.51,3.322,z,.45,.027,.048);
  }
  // Fire bottle and clips just inside the shutter, behind the open apron.
  cyl(enamel,3.86,.441,2.12,.29,.83,.29,0xc91c0a);
  cyl(enamel,3.86,.845,2.12,.18,.08,.18,0xb91608);
  cyl(metal,3.86,.923,2.12,.072,.10,.072);
  box(carbon,3.86,.999,2.12,.23,.058,.084);
  cyl(enamel,3.86,.526,2.12,.295,.185,.295,0xfff2da);
  for (const h of [.19,.70]) cyl(carbon,3.86,h,2.12,.298,.046,.298);
  shadow(3.86,.023,2.12,.76,.67);
  box(carbon,0,.026,2.87,3.62,.014,5.41);
  for (const x of [-1.69,1.69]) box(team,x,.036,2.87,.063,.008,5.21);
  for (const z of [.6,5.14]) for (const x of [-1.45,1.45]) box(enamel,x,.037,z,.36,.007,.082);
  // Rear workbench faces -Z. Keep the cabinet run inside the side partitions
  // and use the same team material as the ribbons wrapping around the corners.
  const rear = depth - .25;
  const span = width - .56;
  const upper = layout.garageHeight;
  const pitch = span / 6;
  box(carbon, 0, 1.84, rear - .023, span, 3.38, .058);
  box(carbon, 0, .58, rear - .35, span, 1.11, .68);
  box(metal, 0, 1.15, rear - .415, span, .082, .83);
  box(cool, 0, 1.09, rear - .786, span - .12, .025, .021);
  for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * pitch;
    box(kit.graphite, x, 2.30, rear - .075, pitch - .024, 2.21, .06);
    box(enamel, x, .585, rear - .705, pitch - .036, .94, .061, black);
    for (let j = 0; j < 4; j++) {
      const y = .244 + j * .227;
      box(enamel, x, y, rear - .752, pitch - .085, .211, .052, 0x394553);
      box(metal, x, y + .058, rear - .794, pitch - .34, .037, .045);
    }
  }
  box(carbon, 0, upper - .142, rear - .215, span, .268, .43);
  box(cool, 0, upper - .287, rear - .318, span - .16, .03, .117);
  box(carbon, 0, 2.12, rear - .151, 4.05, 1.73, .095);
  screen(0, 2.12, rear - .24, 3.71);
  for (const side of [-1, 1]) {
    const wing = span / 2 - 2.03;
    const mid = side * (2.03 + wing / 2);
    box(team, mid, 1.55, rear - .126, wing, .105, .052);
    box(metal, side * 2.035, 2.12, rear - .168, .035, 1.74, .068);
    // Recessed, louvred service columns at the two ends of the worktop.
    const column = side * (span / 2 - .49);
    box(carbon, column, 2.46, rear - .16, .79, 1.47, .15);
    for (let n = 0; n < 13; n++) {
      box(metal, column, 1.86 + n * .098, rear - .247, .66, .036, .082, 0x93a0ae, 0, -.32);
    }
    box(team, side * 1.981, 2.12, rear - .209, .039, 1.59, .03);
  }
  finish();
  return live.update;
}
