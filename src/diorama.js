import * as THREE from 'three';

export function createCityBatcher(parent) {
  const batches = new Map();
  const pose = new THREE.Object3D();
  const tmpM = new THREE.Matrix4();
  const tmpS = new THREE.Vector3();
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 14);
  const octGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
  const coneGeo = new THREE.ConeGeometry(0.5, 1, 4);
  const coneRoundGeo = new THREE.ConeGeometry(0.5, 1, 16);
  const sphereGeo = new THREE.IcosahedronGeometry(0.5, 0);
  const planeGeo = new THREE.PlaneGeometry(1, 1);

  // Curved multi-segment 3D palm frond (pivoted at crown base)
  const frondGeo = new THREE.BufferGeometry();
  frondGeo.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0,
    -0.36, 0.34, 0.25,  0, 0.42, 0.28,   0.36, 0.34, 0.25,
    -0.44, 0.44, 0.68,  0, 0.52, 0.72,   0.44, 0.44, 0.68,
    -0.28, 0.24, 1.18,  0, 0.30, 1.22,   0.28, 0.24, 1.18,
    0, -0.10, 1.62,
  ], 3));
  frondGeo.setIndex([
    0, 2, 1,  0, 3, 2,
    1, 2, 4,  2, 5, 4,  2, 3, 5,  3, 6, 5,
    4, 5, 7,  5, 8, 7,  5, 6, 8,  6, 9, 8,
    7, 8, 10, 8, 9, 10,
  ]);
  frondGeo.computeVertexNormals();

  function pushMatrix(geo, castShad, mat, matrix, color) {
    if (!mat) throw new Error("Missing city material");
    if (!batches.has(mat)) batches.set(mat, new Map());
    const byGeo = batches.get(mat);
    const key = geo.id*2 + Number(castShad);
    if (!byGeo.has(key)) byGeo.set(key, {geo, list: [], castShad});
    byGeo.get(key).list.push([matrix.clone(), new THREE.Color(color)]);
  }

  function addKind(geo, castShad = true) {
    return (mat, x, y, z, sx, sy, sz, color = 0xffffff, yaw = 0, pitch = 0, roll = 0) => {
      pose.position.set(x, y, z);
      pose.scale.set(sx, sy, sz);
      pose.rotation.set(pitch, yaw, roll, 'YXZ');
      pose.updateMatrix();
      pushMatrix(geo, castShad, mat, pose.matrix, color);
    };
  }

  // Exact 3D basis-aligned box: X along axisX, Y along axisY, Z along axisZ!
  function boxBasis(mat, pos, sx, sy, sz, axisX, axisY, axisZ, color = 0xffffff, castShad = true) {
    tmpM.makeBasis(axisX, axisY, axisZ);
    tmpS.set(sx, sy, sz);
    tmpM.scale(tmpS);
    tmpM.setPosition(pos);
    pushMatrix(boxGeo, castShad, mat, tmpM, color);
  }

  // Exact 3D basis-aligned single plane (zero double-box overdraw for transparent FIA catch fences!)
  function patchBasis(mat, pos, sx, sy, axisX, axisY, axisZ, color = 0xffffff) {
    tmpM.makeBasis(axisX, axisY, axisZ);
    tmpS.set(sx, sy, 1);
    tmpM.scale(tmpS);
    tmpM.setPosition(pos);
    pushMatrix(planeGeo, false, mat, tmpM, color);
  }

  function finish() {
    for (const [mat, byGeo] of batches) {
      for (const {geo,list:items,castShad} of byGeo.values()) {
        // Only partition dense batches. A single lamp material can stay shared
        // across town, but thousands of storefront details cull by district.
        const regions = new Map();
        for (const item of items) {
          const e=item[0].elements;
          const cell=items.length<1000 ? 0 : Math.floor(e[12]/140)*16 + Math.floor(e[14]/140);
          if (!regions.has(cell)) regions.set(cell,[]);
          regions.get(cell).push(item);
        }
        for (const list of regions.values()) {
          const mesh = new THREE.InstancedMesh(geo, mat, list.length);
          for (let i = 0; i < list.length; i++) {
            mesh.setMatrixAt(i, list[i][0]);
            mesh.setColorAt(i, list[i][1]);
          }
          mesh.instanceMatrix.needsUpdate = true;
          if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
          mesh.castShadow = castShad && !mat.transparent;
          mesh.receiveShadow = !mat.transparent;
          mesh.computeBoundingSphere();
          parent.add(mesh);
        }
      }
    }
    batches.clear();
  }

  return {
    box: addKind(boxGeo, true),
    boxNoCast: addKind(boxGeo, false),
    boxBasis,
    patchBasis,
    cyl: addKind(cylGeo, true),
    oct: addKind(octGeo, true),
    cone: addKind(coneGeo, true),
    coneRound: addKind(coneRoundGeo, true),
    blossom: addKind(sphereGeo, true),
    frond: addKind(frondGeo, true),
    patch: addKind(planeGeo, false),
    finish,
  };
}

// One block of asphalt. The tile boundary runs down the middle of each street.
function asphalt(tokyo, rand) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const c = canvas.getContext('2d');
  c.fillStyle = tokyo ? '#414958' : '#514d50';
  c.fillRect(0,0,1024,1024);
  for (let i=0;i<56000;i++) {
    c.fillStyle = rand()<.5 ? '#ffffff12' : '#00000018';
    c.fillRect(rand()*1024,rand()*1024,2,2);
  }
  c.translate(512,512);
  c.scale(25.6,25.6);
  for (let i=0;i<4;i++) {
    c.fillStyle = '#e3b864';
    c.fillRect(-12.6,-19.91,25.2,.09);
    c.fillStyle = '#e0e1de';
    for (let x=-11;x<12;x+=4) c.fillRect(x,-17.7,2,.1);
    c.fillRect(-13,-15.65,26,.1);
    for (const side of [-1,1]) {
      for (let j=0;j<7;j++) c.fillRect(13*side-.85,-19.85+j*.61,1.7,.33);
      if (side === (tokyo ? -1 : 1)) {
        c.fillRect(side*11.6,-19.94,.16,4.45);
        for (const y of [-18.82,-16.65]) {
          c.fillRect(side*8-1,y-.07,2,.14);
          c.beginPath();
          c.moveTo(side*9.4,y);
          c.lineTo(side*8.6,y-.35);
          c.lineTo(side*8.6,y+.35);
          c.fill();
        }
      }
    }
    c.fillStyle = '#282a31';
    for (const x of [-10,10]) {
      c.beginPath(); c.arc(x,-16.1,.26,0,Math.PI*2); c.fill();
    }
    c.rotate(Math.PI/2);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function lightPool(glows) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d'), g = ctx.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,'#fff'); g.addColorStop(.42,'#ffffff65'); g.addColorStop(1,'#ffffff00');
  ctx.fillStyle = g;
  ctx.fillRect(0,0,64,64);
  const mat = new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),transparent:true,
    opacity:0,depthWrite:false,blending:THREE.AdditiveBlending});
  glows.push({mat,isOpacity:true,dayIntensity:0,nightIntensity:.38});
  return mat;
}

export function buildDistrict({cityRoot, spline, hw, b, kit:k, glows, landmarks, tree, rand}) {
  const tokyo = spline.id === 'tokyo';
  const stone = tokyo ? k.concreteTrimMat : k.travertineMat;
  const metal = tokyo ? k.satinAlumMat : k.brushedBrassMat;
  const gold = tokyo ? k.neonAmberMat : k.neonGoldMat;
  const pool = lightPool(glows);
  const glass = tokyo ? [k.facadeMarunouchi,k.facadeShinjuku,k.facadeAkiba,k.facadeGinza]
    : [k.facadeClassical,k.facadeBronze,k.facadeGlassBlue,k.facadeDeco,k.facadeObsidian];
  const accents = tokyo ? [k.neonCyanMat,k.neonSakuraMat,k.neonCrimsonMat,gold]
    : [gold,k.neonCyanMat,k.neonVioletMat,k.neonCrimsonMat];
  const blades = Object.values(tokyo ? k.kanjiBlades : k.blades);
  const pick = a => a[Math.floor(rand()*a.length)];
  const box = b.boxNoCast;
  const patch = (mat,x,y,z,w,d,color) => b.patch(mat,x,y,z,w,d,1,color,0,-Math.PI/2);
  const samples = spline.pts.filter((_,i)=>i%4===0);
  // Reserve the widest track, pit building and an extra metre at cutting corners.
  function clear(x,z,w,d,h=Infinity) {
    if (x+w/2>-92 && x-w/2<1 && z+d/2>0 && z-d/2<26 && h>spline.pts[0].pos.y-2) return false;
    return !samples.some(({pos:p})=>p.y<h+2.5 && Math.abs(p.x-x)<w/2+4.6 && Math.abs(p.z-z)<d/2+4.6);
  }
  const [left,right,north,south] = tokyo ? [-8,6,-2,7] : [-5,4,-2,5];
  const cols=right-left+1, rows=south-north+1, cx=20*(left+right), cz=20*(north+south);
  const road = asphalt(tokyo,rand);
  road.repeat.set(cols,rows);
  const base = new THREE.MeshStandardMaterial({map:road,roughness:.78});
  b.box(base,cx,-1.5,cz,40*cols,3,40*rows);
  b.box(k.darkSteelMat,cx,-3.7,cz,40*cols+1.5,1.4,40*rows+1.5);
  box(gold,cx,-3.05,cz,40*cols+1.6,.14,40*rows+1.6);

  // The start straight cuts through an occupied sky lobby, with a glazed lower
  // transfer floor below the deck and a transverse concourse above the cars.
  function gateway() {
    const x=40, y=spline.sample(x).pos.y, top=y+(tokyo?24:17);
    const wall = tokyo ? k.facadeMarunouchi : k.facadeBronze;
    const light = tokyo ? k.neonCyanMat : gold;
    for (const sign of [-1,1]) {
      const z=sign*10, h=top+sign*3;
      b.box(wall,x,.22+h/2,z,22,h,9);
      box(stone,x,h+.45,z,22.8,.65,9.6);
      for (const edge of [-1,1]) {
        box(metal,x+edge*10.98,h/2,z,1,h,9.25);
        box(light,x+edge*11.52,h/2,z+sign*4,.09,h,.22);

      }
      box(k.roofDeckMat,x,h+1.5,z,14,1.5,6);
      box(k.lobbyGlowMat,x,2.45,z,22.5,3.6,9.4);
      for (let i=1;i<8;i++) box(metal,x-11+i*2.75,y/2,z, .27,y,9.4);
    }
    b.box(wall,x,(y-2)/2,0,19,y-2,11.1);
    b.box(tokyo ? k.facadeGinza : k.skybridgeGlassMat,x,y+10,0,21,7.6,11.2);
    for (const dy of [-2,6.25,13.8]) {
      box(metal,x,y+dy,0,22.5,.65,29);
      for(const front of [-1,1]) box(light,x+front*11.3,y+dy,0,.12,.14,29);
    }
    for(const side of [-1,1]) {
      box(k.lobbyGlowMat,x,y+1.6,side*5.45,21,2.75,.22);
      box(light,x,y-.25,side*5.36,21,.09,.2);
    }
    for (let i=-10;i<=10;i+=2) {
      box(k.darkSteelMat,x+i,y+5.83,0,.46,.28,11.4);
      box(i%6===0 ? light : k.warmLampMat,x+i,y+5.65,0,.18,.09,10.8);
      for (const sign of [-1,1]) box(metal,x+i,y+1.85,sign*5.4,.4,7.9,.46);
    }
    b.patch(tokyo?k.expressSigns.gate:k.skybridgeBannerMat,x-11.55,y+8.55,0,18,3.4,1,0xffffff,-Math.PI/2);
    box(k.darkSteelMat,x-11.23,y+8.55,0,.57,3.8,18.4);
  }
  gateway();

  // Select piers on pavement, leaving road junctions and the rail viaduct clear.
  const curb = v => Math.abs(v-40*Math.round(v/40)) < 14;
  const bearings=[],saddles=[];
  for (let s=8;s<spline.length-3;s+=2) {
    const {pos:p,yaw,T,U,R}=spline.sample(s);
    if (tokyo && ((s>1236&&s<1314) || (s>76 && s<158) || (s>247 && s<313))) continue;
    if (!curb(p.x)||!curb(p.z)||(p.x>26&&p.x<54&&Math.abs(p.z)<12)) continue;
    const h=p.y-1.7;
    b.box(stone,p.x,h/2,p.z,1.7,h,1.45,0xffffff,-yaw);
    saddles.push({p,T,U,R});
    box(k.darkSteelMat,p.x,h/2,p.z,1.05,h,1.52,0xffffff,-yaw);
    box(stone,p.x,.6,p.z,2.8,1.2,2.6);
    bearings.push(p);
    s+=14;
  }
  function street(x,z) {
    // Parked vehicles have no update callbacks, rigid bodies or point lights.
    for (const sign of [-1,1]) {
      const ax=x+sign*9, az=z+14.55;
      if (clear(ax,az,.4,.4,5.2)) {
        box(k.darkSteelMat,ax,2.65,az,.14,5,.14);
        box(metal,ax,5.12,az,.19,.14,1.9);
        box(k.warmLampMat,ax,5,az+.74,.38,.14,.85);
        patch(pool,ax,.068,az+2.8,10,8,tokyo?0xffdfbc:0xffbd75);
      }
      const px=x+sign*(2+rand()*6), pz=z+20+sign*3.2;
      if (rand()<.65) {
        const paint=pick([0xe4e3de,0x384054,0xd09543,0x81929f,0xa53d40]);
        box(stone,px,.56,pz,3.9,.65,1.65,paint);
        box(k.darkSteelMat,px,.99,pz,2.45,.63,1.55);
        box(stone,px,1.34,pz,2.12,.1,1.52,paint);
        for(const end of [-1,1]) box(k.darkSteelMat,px+end*1.22,.3,pz,.58,.6,1.74);
        patch(k.aoMat,px,.04,pz,6,3);
      }
    }
    // Signal mast and pedestrian rail at each corner.
    box(k.darkSteelMat,x-14.6,2,z-14.6,.16,3.8,.16);
    box(k.darkSteelMat,x-14.6,3.85,z-14.6,1.2,.48,.36);
    box(k.neonCrimsonMat,x-14.93,3.85,z-14.6,.23,.24,.39);
    for (const dx of [11,14]) box(metal,x+dx,.78,z-14.8,.09,1.1,.09);
    box(metal,x+12.5,1.3,z-14.8,3.18,.09,.1);
  }

  // Narrow retail plots: alternate shop signs, fabric awnings, service doors
  // and glazed entry bays instead of a single bright strip at pavement level.
  function frontage(x,z,w,d,h,front,style,stripe) {
    const depth=z+front*(d/2+.5), pitch=w/3;
    const canvas=tokyo ? [0x394e71,0xaf3c38,0x295f62] : [0x782941,0x9e6129,0x1b514c];
    const tone=canvas[Math.floor(style*3)];
    for(let i=-1;i<=1;i++) {
      const a=x+i*pitch;
      box(metal,a+pitch*.46,2.22,depth,.25,4.1,.28);
      box(stone,a,3.41,depth+front*.6,pitch*.92,.13,1.6,tone,0,front*.22);
      box(stone,a,3.22,depth+front*1.38,pitch*.92,.28,.12,tone);
      box(k.darkSteelMat,a,.56,depth,pitch*.9,.67,.19);
    }
    for(const q of [-1,1]) {
      box(k.darkSteelMat,x+q*w*.31,.57,depth+front*2,1.8,.68,.86);
      box(stone,x+q*w*.31,1.1,depth+front*2,1.65,.59,.78,0x397251);
    }
    box(stripe,x,4.1,depth,w*.9,.11,.26);
    if(!tokyo && h>32) {
      for(const q of [-1,1]) {
        box(gold,x+q*(w/2-.32),4.42+h*.35,z,.17,.7*h,d+.53);
        box(metal,x+q*w*.21,h+5.8,z,.55,2.65,d*.62);
      }
    }
  }

  function tower(x,z,w,d,h,near) {
    const wall=pick(glass), stripe=pick(accents), trim=pick([metal,stone,k.darkSteelMat]);
    const y=.22, eave=y+4.2;
    patch(k.aoMat,x,.25,z,w+7,d+7);
    b.box(k.lobbyGlowMat,x,y+2,z,w+.65,4,d+.65);
    box(trim,x,eave,z,w+1.2,.55,d+1.2);
    const inset=h>39 && rand()<.7 ? 2.4 : 0;
    const mid=eave+.7*h;
    b.box(wall,x,eave+.35*h,z,w,h*.7,d);
    box(trim,x,mid,z,w+.45,.48,d+.45);
    b.box(wall,x,mid+.15*h,z,w-inset,.3*h,d-inset);
    const roof=eave+h, rw=w-inset, rd=d-inset;
    box(k.roofDeckMat,x,roof,z,rw+.55,.56,rd+.55);
    box(stripe,x,roof-.36,z,rw+.2,.17,rd+.2);
    box(trim,x-rw*.17,roof+1.23,z,rw*.47,2,rd*.52);
    for (const q of [-1,1]) {
      box(trim,x+q*(w/2-.32),eave+.35*h,z,.58,.7*h,d+.44);
      box(stone,x+q*w*.34,2.4,z,.36,4,d+1.1);
      box(metal,x,roof+.54,z+q*rd/2,rw+.4,.52,.17);
      box(k.darkSteelMat,x+rw*.26,roof+.64,z+q*rd*.2,rw*.21,.82,rd*.29);
      box(stone,x+rw*.26,roof+1.1,z+q*rd*.2,rw*.23,.11,rd*.3);
    }
    if (!near) return;
    const front=rand()<.5?1:-1;
    const yaw=front>0?0:Math.PI;
    // Recessed storefront, awning, illuminated fascia and rooftop equipment.


    patch(pool,x,.28,z+front*(d/2+1),w,5,tokyo?0x8cdbff:0xffc685);
    for(let i=-2;i<=2;i++) box(k.darkSteelMat,x+i*w*.14,1.95,z+front*(d/2+.37),.12,3.4,.16);
    for (const q of [-1,1]) {
      for(let j=-1;j<=1;j++) box(metal,x+rw*.26,roof+1.17,z+q*rd*.2+j*.36,rw*.2,.06,.14);
      box(trim,x+q*rw/2,roof+.56,z,.15,.55,rd);
    }
    const style=rand();
    frontage(x,z,w,d,h,front,style,stripe);
    if(style<.36) {
      for(let i=1;i<.7*h/3.3;i++) {
        box(stone,x,eave+i*3.3,z+front*d/2,w*.88,.21,1.6);
        box(metal,x,eave+i*3.3+.45,z+front*(d/2+.74),w*.88,.82,.1);
      }
    } else if (style<.73) {
      for(let i=-2;i<=2;i++) box(trim,x+i*w*.144,eave+h*.35,z,.22,h*.7,d+.3);
    } else {
      box(k.lobbyGlowMat,x,eave+h*.53,z,w+.16,1.65,d+.16);
      box(metal,x,roof+3.5,z,.15,6,.15);
      box(k.beaconMat,x,roof+6.6,z,.32,.42,.32);
    }
    if (w>12 && h>27 && rand()<.42) {
      const sz=Math.min(12,w*.8);
      box(k.darkSteelMat,x,mid-4,z+front*(d/2+.58),sz,.45*sz,1.1);
      b.patch(tokyo?k.kineticScreenMat:k.kineticVegasMat,x,mid-4,z+front*(d/2+1.15),sz-.3,sz*.45-.3,1,0xffffff,yaw);
    } else {
      const sx=x+.36*w, sy=eave+Math.min(7,h*.37);
      box(k.darkSteelMat,sx,sy,z+front*(d/2+.59),1.94,8.6,1.14);
      b.patch(pick(blades),sx,sy,z+front*(d/2+1.19),1.8,8.35,1,0xffffff,yaw);
    }
  }

  // Selected pairs of blocks share pedestrian forecourts. Only close a road
  // between junctions. Keep through traffic on the perpendicular avenues.
  const promenades=tokyo
    ? new Set(['-160,120','-120,120','-80,80','80,80','120,80','-240,40'])
    : new Set(['-120,40','-80,40','-40,40','40,40','80,40','40,120']);
  function promenade(x,z) {
    box(k.plazaMat,x,.105,z,30.2,.21,10);
    for(const q of [-1,1]) {
      box(metal,x,.23,z+q*3.62,30,.04,.14);
      for (const offset of [-10,0,10]) {
        const a=x+offset,c=z+q*2.74;
        box(stone,a,.46,c,6,.52,1.84);
        box(stone,a,.77,c,5.86,.21,1.66,0x496d45);
        box(k.warmLampMat,a,.52,c-q*.94,5.75,.12,.09);
        if(clear(a,c,5,5,9)) {
          if(tokyo) tree(a,.87,c,5.3);
          else tree(a,.87,c,7.3);
        }
      }
      for(let n=-2;n<=2;n++) box(k.darkSteelMat,x+q*14.75,.64,z+n*1.65,.24,.87,.24);
    }
  }

  for(let ix=left;ix<=right;ix++) for(let iz=north;iz<=south;iz++) {
    const x=ix*40,z=iz*40;
    b.box(k.plazaMat,x,.11,z,30.2,.22,30.2);
    const key=x+','+z;
    if(tokyo && z===0 && (x===-120||x===-160)) continue;
    if(tokyo && (x===120||x===160) && (z===40||z===80)) continue;
    if(promenades.has(key)) promenade(x,z+20);
    else if(iz<south) street(x,z);
    if(x===40 && z===0) continue;
    if(landmarks.has(key)) {
      landmarks.get(key)();
      continue;
    }
    const near=samples.some(({pos:p})=>Math.abs(p.x-x)<58 && Math.abs(p.z-z)<58);
    const perimeter=ix===left||ix===right||iz===north||iz===south;
    const high=(tokyo ? z<70 : x>0) && !perimeter;
    if(clear(x,z,29,29) && (rand()<.59 || !near)) {
      const height=perimeter?9+rand()*19:high?35+rand()*50:16+rand()*37;
      tower(x,z,15+rand()*9,12+rand()*10,height,near);
      for (const q of [-1,1]) tree(x+q*11.8,.22,z+12.9,5+rand()*2);
    } else {
      for(const u of [-7,7]) for (const v of [-7,7]) {
        const a=x+u,c=z+v;
        const h=high ? 12+rand()*43 : 7+rand()*19;
        if(clear(a,c,13,13,h+11)) {
          tower(a,c,8+rand()*2,8+rand()*2,h,near);
        } else if(!bearings.some(p=>Math.hypot(p.x-a,p.z-c)<6)) {
          box(stone,a,.43,c,9,.42,7);
          box(stone,a,.67,c,8.6,.13,6.6,0x54815e);
          if(clear(a,c,5,5,7)) tree(a,.74,c,5);
          else {
            for(const q of [-1,1]) {
              box(stone,a+q*2,.99,c,3.8,.61,5.9,0x385e3b);
              box(stone,a+q*2,1.35,c,3.55,.25,5.6,tokyo?0xa75b78:0xc77335);
              box(k.warmLampMat,a+q*4.26,.8,c,.08,.12,6.1);
            }
          }
          for (const q of [-1,1]) {
            box(k.darkSteelMat,a+q*2,.52,c+4.2,2.7,.55,.66);
            box(metal,a+q*2,.82,c+4.2,2.8,.1,.7);
          }
        }
      }
    }
  }
  return function roadDetails(b,hw) {
    for(const {p,T,U,R} of saddles)
      b.boxBasis(metal,p.clone().addScaledVector(U,-.96),2.2,1.32,hw*1.6,T,U,R);
    // Reflectors sit below the deck lip so the original race surface stays clear.
    for(let s=2;s<spline.length;s+=5) {
      const {pos,T,U,R}=spline.sample(s);
      for(const side of [-1,1]) {
        if(side===1 && s>spline.length-90) continue;
        const p=pos.clone().addScaledVector(R,side*(hw+.18)).addScaledVector(U,-.12);
        b.boxBasis(tokyo?k.neonCyanMat:gold,p,1.75,.085,.065,T,U,R,0xffffff,false);
      }
    }
  };

}

// Beam along a world-space segment. Keep an orthogonal basis even for verticals.
export function beam(b,mat,a,c,width) {
  const axis=c.clone().sub(a);
  const length=axis.length();
  axis.normalize();
  const up=Math.abs(axis.y)>.98 ? new THREE.Vector3(1,0,0) : new THREE.Vector3(0,1,0);
  const side=axis.clone().cross(up).normalize();
  b.boxBasis(mat,a.clone().lerp(c,.5),length,width,width,axis,side.clone().cross(axis),side,0xffffff,false);
}

// Only the structures attached to the track depend on its width. Their
// instance buffers are replaceable, while materials belong to the city.
export function cityRoadKit(root,build) {
  const details=new THREE.Group();
  details.name='Road attachments';
  root.add(details);
  let width;
  return hw=>{
    if(hw===width)return;
    const geometries=new Set();
    for(const mesh of details.children){
      mesh.dispose();
      geometries.add(mesh.geometry);
    }
    for(const g of geometries)g.dispose();
    details.clear();
    const b=createCityBatcher(details);
    build(b,hw);
    b.finish();
    width=hw;
  };
}
