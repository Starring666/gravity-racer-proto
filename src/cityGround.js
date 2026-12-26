import * as THREE from 'three';

/**
 * Shared Museum-Grade Miniature Urban Groundscape & Street-Life Kit (src/cityGround.js)
 * Transforms bare ground planes & empty terrace slabs into living miniature dioramas:
 *  - High-res 2048px procedural City Street-Grid + Sidewalk + Crosswalk + Night Streetlight Emissive PBR map
 *  - Terrace-level avenues, zebra crosswalks, pocket parks, reflecting ponds, fountains & arched footbridges
 *  - InstancedMesh street micro-furniture (traffic lights, bus shelters, benches, umbrellas, bollards, parked cars)
 *  - Animated miniature city traffic cars (headlights + taillights gliding smoothly in 1 InstancedMesh!)
 *  - Low-rise surrounding city blocks so the metropolis blends organically into real neighborhoods (zero barren void!)
 */

function makeCanvasTex(width, height, draw, repeatX = 1, repeatY = 1) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  draw(c.getContext('2d'), width, height);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  return tex;
}

function makeSeededRand(seedInit = 77742) {
  let s = seedInit >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * 2048px High-Detail Procedural Urban Street-Grid, Sidewalk, Crosswalk & Night Streetlight PBR Material
 * Replaces flat barren desert/grey base planes with crisp city blocks, multi-lane roads, parks & crosswalks!
 */
export function createDetailedUrbanGroundMat(theme, nightPitGlows, repeat = 9) {
  const isTokyo = theme === 'tokyo';
  const rand = makeSeededRand(isTokyo ? 109109 : 777888);
  const W = 1024, H = 1024;

  const albC = document.createElement('canvas');
  albC.width = W; albC.height = H;
  const ctx = albC.getContext('2d');

  const emiC = document.createElement('canvas');
  emiC.width = W; emiC.height = H;
  const eCtx = emiC.getContext('2d');
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, W, H);

  // 1) Base warm-granite (Vegas) or crisp Japanese paving (Tokyo) sidewalk deck
  ctx.fillStyle = isTokyo ? '#7f8792' : '#bfb39e';
  ctx.fillRect(0, 0, W, H);

  // Subtle paving stone noise
  for (let i = 0; i < 6500; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.04)' : 'rgba(20,24,30,0.05)';
    ctx.fillRect(rand() * W, rand() * H, 2 + rand() * 3, 2 + rand() * 3);
  }

  // Divide 1024x1024 tile into a realistic varied 6x6 miniature city-block grid (avoids loud repeating carpet patterns!)
  const cols = 6;
  const step = W / cols;
  const roadW = 34;
  const swW = 9;

  // Draw varied, realistic miniature city block interiors (mostly subtle paved plazas, roofs & parking, with selective parks!)
  const blockTypes = [
    1, 2, 4, 1, 0, 2,
    4, 1, 2, 4, 1, 4,
    2, 0, 1, 2, 4, 1,
    1, 4, 2, 1, 2, 0,
    4, 2, 1, 4, 1, 2,
    0, 1, 4, 2, 4, 1,
  ];
  for (let gy = 0; gy < cols; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const bx = gx * step + roadW * 0.5 + swW;
      const by = gy * step + roadW * 0.5 + swW;
      const bw = step - roadW - swW * 2;
      const bh = step - roadW - swW * 2;
      const kind = blockTypes[gy * cols + gx];

      // Raised sidewalk border & subtle drop shadow
      ctx.fillStyle = isTokyo ? '#aeb6c1' : '#d5c9b6';
      ctx.fillRect(bx - swW, by - swW, bw + swW * 2, bh + swW * 2);
      ctx.strokeStyle = 'rgba(25,28,34,0.34)';
      ctx.lineWidth = 2;
      ctx.strokeRect(bx - swW, by - swW, bw + swW * 2, bh + swW * 2);

      if (kind === 0) {
        // Selective Manicured Pocket Park (muted natural sage green + stone walking paths + subtle water basin)
        ctx.fillStyle = isTokyo ? '#466f4d' : '#658059';
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeStyle = isTokyo ? '#c6ccd4' : '#d7cbb7';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(bx, by + bh * 0.5); ctx.lineTo(bx + bw, by + bh * 0.5);
        ctx.moveTo(bx + bw * 0.5, by); ctx.lineTo(bx + bw * 0.5, by + bh);
        ctx.stroke();
        ctx.fillStyle = isTokyo ? '#2a6073' : '#2d7a8c';
        ctx.beginPath(); ctx.arc(bx + bw * 0.5, by + bh * 0.5, bw * 0.16, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#ddd8cc'; ctx.lineWidth = 2; ctx.stroke();
      } else if (kind === 1) {
        // Paved Architectural Plaza & Fine Granite Tile Courtyard + subtle tree planters
        ctx.fillStyle = isTokyo ? '#949ba5' : '#c6b8a2';
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeStyle = 'rgba(38,42,50,0.20)';
        ctx.lineWidth = 1.2;
        for (let t = 14; t < bw; t += 14) {
          ctx.beginPath(); ctx.moveTo(bx + t, by); ctx.lineTo(bx + t, by + bh); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(bx, by + t); ctx.lineTo(bx + bw, by + t); ctx.stroke();
        }
        ctx.fillStyle = isTokyo ? '#4a6e50' : '#687d59';
        ctx.fillRect(bx + 9, by + 9, 20, 20);
        ctx.fillRect(bx + bw - 29, by + bh - 29, 20, 20);
      } else if (kind === 2) {
        // Realistic Striped Urban Parking Lot / Service Courtyard
        ctx.fillStyle = '#3a3f48';
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeStyle = 'rgba(232,238,244,0.38)';
        ctx.lineWidth = 1.2;
        for (let py = by + 10; py < by + bh - 8; py += 12) {
          ctx.beginPath(); ctx.moveTo(bx + 7, py); ctx.lineTo(bx + bw * 0.40, py); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(bx + bw * 0.60, py); ctx.lineTo(bx + bw - 7, py); ctx.stroke();
        }
      } else {
        // Low-rise urban block footprint with varied muted roofs & warm inner courtyard
        ctx.fillStyle = isTokyo ? '#7d8590' : '#b8aa95';
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = isTokyo ? '#5c6470' : '#9c8f7b';
        ctx.fillRect(bx + 8, by + 8, bw * 0.44, bh * 0.46);
        ctx.fillStyle = isTokyo ? '#67707d' : '#a89a85';
        ctx.fillRect(bx + bw * 0.56, by + bh * 0.48, bw * 0.36, bh * 0.44);
        ctx.fillStyle = isTokyo ? '#4b7152' : '#6e835f';
        ctx.fillRect(bx + bw * 0.56, by + 10, bw * 0.34, bh * 0.30);
      }
    }
  }

  // Draw crisp multi-lane dark asphalt street grid OVER edges!
  ctx.fillStyle = '#272b33';
  for (let i = 0; i < cols; i++) {
    const pos = i * step;
    ctx.fillRect(0, pos - roadW * 0.5, W, roadW);
    if (pos === 0) ctx.fillRect(0, H - roadW * 0.5, W, roadW);
    ctx.fillRect(pos - roadW * 0.5, 0, roadW, H);
    if (pos === 0) ctx.fillRect(W - roadW * 0.5, 0, roadW, H);
  }

  // Crisp road markings: double yellow centerlines & white dashed lanes
  for (let i = 0; i < cols; i++) {
    const pos = i * step;
    const drawH = (yPos) => {
      ctx.fillStyle = isTokyo ? 'rgba(250, 204, 21, 0.72)' : 'rgba(245, 190, 56, 0.80)';
      ctx.fillRect(0, yPos - 1.8, W, 1.4);
      ctx.fillRect(0, yPos + 0.6, W, 1.4);
      ctx.fillStyle = 'rgba(241, 245, 249, 0.52)';
      for (let x = 0; x < W; x += 20) {
        if ((x % step) < 28 || (x % step) > step - 28) continue;
        ctx.fillRect(x, yPos - 9, 10, 1.3);
        ctx.fillRect(x, yPos + 8, 10, 1.3);
      }
    };
    const drawV = (xPos) => {
      ctx.fillStyle = isTokyo ? 'rgba(250, 204, 21, 0.72)' : 'rgba(245, 190, 56, 0.80)';
      ctx.fillRect(xPos - 1.8, 0, 1.4, H);
      ctx.fillRect(xPos + 0.6, 0, 1.4, H);
      ctx.fillStyle = 'rgba(241, 245, 249, 0.52)';
      for (let y = 0; y < H; y += 20) {
        if ((y % step) < 28 || (y % step) > step - 28) continue;
        ctx.fillRect(xPos - 9, y, 1.3, 10);
        ctx.fillRect(xPos + 8, y, 1.3, 10);
      }
    };
    drawH(pos); if (pos === 0) drawH(H);
    drawV(pos); if (pos === 0) drawV(W);
  }

  // Zebra Crosswalks & Warm Streetlight Pools at EVERY Intersection!
  for (let iy = 0; iy < cols; iy++) {
    for (let ix = 0; ix < cols; ix++) {
      const cx = ix * step;
      const cy = iy * step;
      ctx.fillStyle = '#252930';
      ctx.fillRect(cx - roadW * 0.5, cy - roadW * 0.5, roadW, roadW);
      if (ix === 0) ctx.fillRect(W - roadW * 0.5, cy - roadW * 0.5, roadW, roadW);
      if (iy === 0) ctx.fillRect(cx - roadW * 0.5, H - roadW * 0.5, roadW, roadW);

      ctx.fillStyle = 'rgba(246, 249, 252, 0.80)';
      for (let k = -12; k <= 12; k += 5) {
        ctx.fillRect(cx + 20, cy + k - 1.1, 9, 2.5);
        ctx.fillRect((cx - 29 + W) % W, cy + k - 1.1, 9, 2.5);
        ctx.fillRect(cx + k - 1.1, cy + 20, 2.5, 9);
        ctx.fillRect(cx + k - 1.1, (cy - 29 + H) % H, 2.5, 9);
      }

      const drawGlow = (gx, gy) => {
        const g = eCtx.createRadialGradient(gx, gy, 2, gx, gy, 34);
        g.addColorStop(0, isTokyo ? 'rgba(220, 240, 255, 0.72)' : 'rgba(255, 218, 145, 0.78)');
        g.addColorStop(0.55, isTokyo ? 'rgba(148, 200, 255, 0.25)' : 'rgba(255, 185, 95, 0.27)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        eCtx.fillStyle = g;
        eCtx.beginPath(); eCtx.arc(gx, gy, 34, 0, Math.PI * 2); eCtx.fill();
      };
      drawGlow(cx, cy);
      if (ix === 0) drawGlow(W, cy);
      if (iy === 0) drawGlow(cx, H);
      drawGlow(cx + step * 0.5, cy);
      drawGlow(cx, cy + step * 0.5);
    }
  }

  const map = new THREE.CanvasTexture(albC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeat, repeat);
  map.anisotropy = 8;

  const emiMap = new THREE.CanvasTexture(emiC);
  emiMap.colorSpace = THREE.SRGBColorSpace;
  emiMap.wrapS = emiMap.wrapT = THREE.RepeatWrapping;
  emiMap.repeat.set(repeat, repeat);
  emiMap.anisotropy = 8;

  const mat = new THREE.MeshStandardMaterial({
    map, bumpMap: map, bumpScale: 0.025,
    emissiveMap: emiMap, emissive: 0xffffff, emissiveIntensity: 0.0,
    roughness: 0.84, metalness: 0.06,
  });
  nightPitGlows.push({ mat, dayIntensity: 0.0, nightIntensity: 0.92 });
  return mat;
}

/**
 * Detailed 512px Avenue Asphalt Strip Material (for overlaying crisp boulevards & crosswalks ON TOP of raised terraces!)
 */
export function createBoulevardRoadMat(isTokyo = true) {
  const rand = makeSeededRand(isTokyo ? 404 : 505);
  const tex = makeCanvasTex(512, 256, (ctx, w, h) => {
    // Raised light granite sidewalks along both top & bottom edges of the boulevard!
    ctx.fillStyle = isTokyo ? '#b8bfc9' : '#dfd2bc';
    ctx.fillRect(0, 0, w, 34);
    ctx.fillRect(0, h - 34, w, 34);
    // Sidewalk paving seams
    ctx.strokeStyle = 'rgba(40,44,52,0.28)';
    ctx.lineWidth = 1.5;
    for (let x = 0; x < w; x += 24) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 34); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, h - 34); ctx.lineTo(x, h); ctx.stroke();
    }
    // Crisp dark curb shadow
    ctx.fillStyle = '#1b1f26';
    ctx.fillRect(0, 34, w, 4);
    ctx.fillRect(0, h - 38, w, 4);

    // Asphalt carriageway
    ctx.fillStyle = '#292d35';
    ctx.fillRect(0, 38, w, h - 76);
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
      ctx.fillRect(rand() * w, 38 + rand() * (h - 76), 2, 2);
    }

    // Double yellow centerlines + dashed white lane lines
    ctx.fillStyle = 'rgba(248, 200, 62, 0.82)';
    ctx.fillRect(0, h * 0.5 - 4, w, 2.8);
    ctx.fillRect(0, h * 0.5 + 1.5, w, 2.8);
    ctx.fillStyle = 'rgba(244, 248, 252, 0.65)';
    for (let x = 18; x < w; x += 54) {
      ctx.fillRect(x, h * 0.30, 26, 2.5);
      ctx.fillRect(x, h * 0.70, 26, 2.5);
    }
    // Zebra crosswalk near x=0!
    ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
    for (let y = 46; y < h - 46; y += 14) {
      ctx.fillRect(6, y, 22, 7);
    }
  }, 1, 1);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return new THREE.MeshStandardMaterial({
    map: tex, bumpMap: tex, bumpScale: 0.02, roughness: 0.82, metalness: 0.06,
  });
}

/**
 * Diorama Streetscape & Living Ground Traffic Builder!
 * Builds pocket parks, arched pedestrian footbridges, fountains, traffic signals, bus shelters,
 * sidewalk cafés, parked cars, outer-ring low-rise neighborhood blocks, AND animated moving street traffic!
 */
export function buildCityGroundDiorama({
  cityRoot, b, theme, groundY, nightPitGlows,
  isClearOfTrackAndPit, addTree, addLamp,
  waterMat, concreteMat, darkSteelMat, woodMat, accentMat, warmLampMat,
  boulevardSpecs = [],   // [{ x, y, z, len, width, yaw, hasTraffic }]
  parkSpecs = [],        // [{ x, y, z, w, d, yaw, hasPond, hasBridge, hasFountain }]
  footbridgeSpecs = [],  // [{ x, y, z, span, width, yaw, style: 'arch' | 'modern' | 'torii' }]
  neighborhoodRing = null, // { cx, cz, rx, rz, count, baseY, facadeMats }
}) {
  const isTokyo = theme === 'tokyo';
  const rand = makeSeededRand(isTokyo ? 6102026 : 7102026);
  const roadMat = createBoulevardRoadMat(isTokyo);

  const grassMat = new THREE.MeshStandardMaterial({
    color: isTokyo ? 0x3e7d4a : 0x578c4f, roughness: 0.84, metalness: 0.02,
  });
  const pathStoneMat = new THREE.MeshStandardMaterial({
    color: isTokyo ? 0xd2d6dc : 0xe4d6be, roughness: 0.78, metalness: 0.04,
  });
  const glassCanopyMat = new THREE.MeshStandardMaterial({
    color: 0x9bd0e8, roughness: 0.16, metalness: 0.45, transparent: true, opacity: 0.72,
  });
  const umbrellaMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 });
  const trafficGreenMat = new THREE.MeshStandardMaterial({ color: 0x86efac, emissive: 0x22c55e, emissiveIntensity: 1.8 });
  const trafficRedMat   = new THREE.MeshStandardMaterial({ color: 0xfca5a5, emissive: 0xef4444, emissiveIntensity: 1.8 });
  const headlightMat    = new THREE.MeshStandardMaterial({ color: 0xfff8dc, emissive: 0xffe9a8, emissiveIntensity: 2.2 });
  const taillightMat    = new THREE.MeshStandardMaterial({ color: 0xffb4b4, emissive: 0xff1e38, emissiveIntensity: 2.2 });
  const trafficBodyMat  = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.28, metalness: 0.65 });
  const drumRailMat     = new THREE.MeshStandardMaterial({ color: 0xc83222, roughness: 0.48 });

  // Helper: Sculpted Pedestrian Arch Footbridge (Marble Rialto / Vermilion Drum Bridge / Street Overpass 歩道橋!)
  function addFootbridge({ x, y, z, span = 16, width = 3.4, yaw = 0, style = 'arch' }) {
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const lw = (lx, lz) => [x + lx * cosY + lz * sinY, z - lx * sinY + lz * cosY];
    if (style === 'overpass') {
      // Authentic Elevated Pedestrian Street Overpass (歩道橋 / Las Vegas Strip Pedestrian Skywalk) spanning OVER a boulevard!
      const deckH = 4.6;
      b.box(concreteMat, x, y + deckH, z, span + 1.2, 0.48, width, 0xffffff, yaw);
      for (const sd of [-1, 1]) {
        const [rx, rz] = lw(0, sd * (width * 0.5 - 0.14));
        b.box(darkSteelMat, rx, y + deckH + 0.82, rz, span + 1.0, 1.05, 0.16, 0xffffff, yaw);
        b.box(accentMat,    rx, y + deckH + 0.18, rz, span + 1.1, 0.14, 0.18, 0xffffff, yaw);
      }
      // Twin stair towers & landing piers on both sides of the street!
      for (const ex of [-1, 1]) {
        const [px, pz] = lw(ex * (span * 0.5 + 0.4), 0);
        b.box(concreteMat, px, y + deckH * 0.5, pz, 1.5, deckH, width, 0xffffff, yaw);
        // Sloped side staircase leading smoothly down to the sidewalk!
        const [sx, sz] = lw(ex * (span * 0.5 + 0.6), width * 0.5 + 3.0);
        b.box(concreteMat, sx, y + deckH * 0.5, sz, 1.7, 0.36, 6.8, 0xffffff, yaw, 0.62, 0);
        b.cyl(warmLampMat, px, y + deckH + 1.8, pz, 0.34, 0.42, 0.34);
      }
      return;
    }
    const deckMat = style === 'drum' ? woodMat : concreteMat;
    const railMat = style === 'drum' ? drumRailMat : (style === 'modern' ? darkSteelMat : concreteMat);
    const segs = 7;
    const archH = style === 'drum' ? 2.4 : 1.7;
    for (let i = 0; i < segs; i++) {
      const u0 = (i / segs) - 0.5;
      const u1 = ((i + 1) / segs) - 0.5;
      const um = (u0 + u1) * 0.5;
      const y0 = Math.cos(u0 * Math.PI) * archH;
      const y1 = Math.cos(u1 * Math.PI) * archH;
      const ym = (y0 + y1) * 0.5;
      const segLen = span / segs;
      const pitch = Math.atan2(y1 - y0, segLen);
      const [dx, dz] = lw(um * span, 0);
      b.box(deckMat, dx, y + ym + 0.18, dz, segLen + 0.25, 0.34, width, 0xffffff, yaw, 0, pitch);
      for (const sd of [-1, 1]) {
        const [rx, rz] = lw(um * span, sd * (width * 0.5 - 0.12));
        b.box(railMat, rx, y + ym + 0.85, rz, segLen + 0.18, 0.85, 0.16, 0xffffff, yaw, 0, pitch);
      }
    }
    // Bridge end lanterns & piers
    for (const ex of [-0.48, 0.48]) {
      for (const sd of [-1, 1]) {
        const [px, pz] = lw(ex * span, sd * (width * 0.5 - 0.1));
        b.box(railMat, px, y + 0.75, pz, 0.45, 1.5, 0.45, 0xffffff, yaw);
        b.cyl(warmLampMat, px, y + 1.72, pz, 0.34, 0.42, 0.34);
      }
    }
  }

  // Helper: Miniature Intersection Traffic Signal + Street Bus Shelter + Benches + Parked Cars!
  function addTrafficLight(x, y, z, yaw = 0) {
    b.cyl(darkSteelMat, x, y + 2.6, z, 0.16, 5.2, 0.16);
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const ax = x + cosY * 1.4, az = z - sinY * 1.4;
    b.box(darkSteelMat, ax, y + 4.95, az, 2.8, 0.14, 0.14, 0xffffff, yaw);
    b.box(darkSteelMat, x + cosY * 2.1, y + 4.82, z - sinY * 2.1, 0.95, 0.42, 0.28, 0xffffff, yaw);
    b.box(trafficGreenMat, x + cosY * 1.85, y + 4.82, z - sinY * 1.85, 0.22, 0.22, 0.32, 0xffffff, yaw);
    b.box(trafficRedMat,   x + cosY * 2.35, y + 4.82, z - sinY * 2.35, 0.22, 0.22, 0.32, 0xffffff, yaw);
  }

  function addBusShelter(x, y, z, yaw = 0) {
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const lw = (lx, lz) => [x + lx * cosY + lz * sinY, z - lx * sinY + lz * cosY];
    b.box(darkSteelMat, x, y + 2.45, z, 4.6, 0.18, 2.0, 0xffffff, yaw);
    b.box(accentMat,    x, y + 2.58, z, 4.4, 0.08, 1.8, 0xffffff, yaw);
    const [bx, bz] = lw(0, -0.85);
    b.box(glassCanopyMat, bx, y + 1.25, bz, 4.2, 2.3, 0.12, 0xffffff, yaw);
    const [snx, snz] = lw(0, -0.35);
    b.box(woodMat, snx, y + 0.52, snz, 3.2, 0.14, 0.52, 0xffffff, yaw);
    for (const sx of [-2.0, 2.0]) {
      const [px, pz] = lw(sx, -0.82);
      b.cyl(darkSteelMat, px, y + 1.25, pz, 0.12, 2.5, 0.12);
    }
  }

  function addParkedCar(x, y, z, yaw, colorHex) {
    b.box(trafficBodyMat, x, y + 0.48, z, 2.8, 0.62, 1.35, colorHex, yaw);
    b.box(darkSteelMat,   x, y + 0.92, z, 1.55, 0.44, 1.18, 0x1e293b, yaw);
  }

  // --- 1. BUILD STREET-LEVEL BOULEVARDS WITH SIDEWALKS, TRAFFIC SIGNALS, BUS SHELTERS & LIVE TRAFFIC! ---
  const trafficCars = []; // { cx, y, cz, halfLen, laneOff, yaw, speed, phase, dir, color }
  const carPalette = isTokyo
    ? [0xf8fafc, 0x1e293b, 0xfacc15, 0x38bdf8, 0xef4444, 0xcbd5e1] // White sedans, black crowns, yellow/blue Tokyo taxis!
    : [0xfacc15, 0xf8fafc, 0x111827, 0xdc2626, 0x2563eb, 0xf59e0b]; // Yellow Vegas cabs, limos, convertibles!

  for (const bv of boulevardSpecs) {
    const cosY = Math.cos(bv.yaw), sinY = Math.sin(bv.yaw);
    const lw = (lx, lz) => [bv.x + lx * cosY + lz * sinY, bv.z - lx * sinY + lz * cosY];

    // Asphalt + Sidewalk strip resting cleanly on the terrace/ground surface with undistorted UV repeat!
    const roadGeo = new THREE.PlaneGeometry(bv.len, bv.width);
    const rUv = roadGeo.attributes.uv;
    const tileRepeats = Math.max(1, Math.round(bv.len / Math.max(18, bv.width * 2.8)));
    for (let i = 0; i < rUv.count; i++) rUv.setX(i, rUv.getX(i) * tileRepeats);
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.rotation.order = 'YXZ';
    roadMesh.rotation.set(-Math.PI * 0.5, bv.yaw, 0);
    roadMesh.position.set(bv.x, bv.y + 0.09, bv.z);
    roadMesh.receiveShadow = true;
    cityRoot.add(roadMesh);

    // Physical 3D raised granite sidewalk curbs flanking both edges of every boulevard!
    const curbW = Math.min(1.15, bv.width * 0.13);
    for (const sd of [-1, 1]) {
      const [cx, cz] = lw(0, sd * (bv.width * 0.5 - curbW * 0.5));
      b.boxNoCast(pathStoneMat, cx, bv.y + 0.14, cz, bv.len, 0.22, curbW, 0xffffff, bv.yaw);
    }

    // Streetlamps, traffic lights, bus shelters, sidewalk planters & parked cars along both sidewalks!
    const sideOff = bv.width * 0.5 + 1.2;
    const nSteps = Math.max(2, Math.floor(bv.len / 20));
    for (let i = 0; i <= nSteps; i++) {
      const lx = -bv.len * 0.45 + (bv.len * 0.90 * i) / nSteps;
      for (const sd of [-1, 1]) {
        const [sx, sz] = lw(lx, sd * sideOff);
        if (!isClearOfTrackAndPit(sx, sz, 1.5, 1.5, 2.0)) continue;
        if (i === 0 || i === nSteps) {
          addTrafficLight(sx, bv.y, sz, bv.yaw + (sd > 0 ? Math.PI * 0.5 : -Math.PI * 0.5));
        } else if (i % 2 === 0) {
          addLamp(sx, bv.y, sz, bv.yaw);
          if (sd === 1 && i % 4 === 0 && isClearOfTrackAndPit(sx, sz, 2.6, 1.5, 2.2)) {
            addBusShelter(sx + sinY * 1.4, bv.y, sz + cosY * 1.4, bv.yaw);
          }
        } else if (i % 2 === 1 && isClearOfTrackAndPit(sx, sz, 2.0, 2.0, 2.2)) {
          addTree(sx, bv.y, sz, 6.4 + (i % 3) * 0.5, i % 3 !== 0);
        }
      }
    }

    // Spawn 4–6 Live Animated Miniature City Cars gliding in both directions along this boulevard!
    if (bv.hasTraffic !== false && bv.len >= 36) {
      const nCars = Math.min(8, Math.max(2, Math.floor(bv.len / 26)));
      for (let c = 0; c < nCars; c++) {
        const dir = c % 2 === 0 ? 1 : -1;
        const laneOff = dir * (bv.width * 0.19);
        trafficCars.push({
          cx: bv.x, y: bv.y + 0.52, cz: bv.z,
          halfLen: bv.len * 0.46,
          laneOff,
          yaw: bv.yaw,
          cosY, sinY,
          speed: 7.5 + (c % 3) * 2.2,
          phase: (c / nCars) * 2.0 - 1.0,
          dir,
          color: carPalette[(c + Math.round(Math.abs(bv.x))) % carPalette.length],
        });
      }
    }
  }

  // --- 2. BUILD LUSH MINIATURE URBAN POCKET PARKS, REFLECTING PONDS, FOUNTAINS & CAFE DECKS! ---
  const umbrellaCols = [0xef4444, 0x3b82f6, 0xf59e0b, 0xf8fafc, 0x10b981];
  for (const pk of parkSpecs) {
    const cosY = Math.cos(pk.yaw || 0), sinY = Math.sin(pk.yaw || 0);
    const lw = (lx, lz) => [pk.x + lx * cosY + lz * sinY, pk.z - lx * sinY + lz * cosY];

    // Raised granite park curb + lush lawn bed
    b.boxNoCast(pathStoneMat, pk.x, pk.y + 0.14, pk.z, pk.w + 0.9, 0.28, pk.d + 0.9, 0xffffff, pk.yaw || 0);
    b.boxNoCast(grassMat,     pk.x, pk.y + 0.30, pk.z, pk.w, 0.14, pk.d, 0xffffff, pk.yaw || 0);

    // Criss-crossing stone walking footpaths + circular central plaza!
    b.boxNoCast(pathStoneMat, pk.x, pk.y + 0.39, pk.z, pk.w - 0.6, 0.08, 2.4, 0xffffff, pk.yaw || 0);
    b.boxNoCast(pathStoneMat, pk.x, pk.y + 0.39, pk.z, 2.4, 0.08, pk.d - 0.6, 0xffffff, pk.yaw || 0);

    if (pk.hasPond) {
      // Shimmering Park Koi Pond / Resort Oasis Pool + Sculpted Arch Footbridge!
      const pw = pk.w * 0.52, pd = pk.d * 0.48;
      b.boxNoCast(pathStoneMat, pk.x, pk.y + 0.44, pk.z, pw + 1.0, 0.26, pd + 1.0, 0xffffff, pk.yaw || 0);
      const water = new THREE.Mesh(new THREE.PlaneGeometry(pw, pd), waterMat);
      water.rotation.order = 'YXZ';
      water.rotation.set(-Math.PI * 0.5, pk.yaw || 0, 0);
      water.position.set(pk.x, pk.y + 0.59, pk.z);
      cityRoot.add(water);
      if (pk.hasBridge) {
        addFootbridge({
          x: pk.x, y: pk.y + 0.56, z: pk.z,
          span: pd + 2.8, width: 2.6, yaw: (pk.yaw || 0) + Math.PI * 0.5,
          style: isTokyo ? 'drum' : 'arch',
        });
      }
    } else if (pk.hasFountain) {
      // Sculpted Tiered Stone Plaza Fountain + glowing turquoise water basin!
      const r = Math.min(pk.w, pk.d) * 0.24;
      b.cyl(pathStoneMat, pk.x, pk.y + 0.62, pk.z, r * 2.1, 0.65, r * 2.1);
      const fWater = new THREE.Mesh(new THREE.CircleGeometry(r * 0.94, 20), waterMat);
      fWater.rotation.x = -Math.PI * 0.5;
      fWater.position.set(pk.x, pk.y + 0.96, pk.z);
      cityRoot.add(fWater);
      b.cyl(pathStoneMat, pk.x, pk.y + 1.55, pk.z, r * 0.75, 0.42, r * 0.75);
      b.cyl(pathStoneMat, pk.x, pk.y + 2.25, pk.z, r * 0.35, 1.35, r * 0.35);
      b.cyl(warmLampMat,  pk.x, pk.y + 3.05, pk.z, 0.55, 0.65, 0.55);
    }

    // Perimeter trees, wooden park benches, lamps & colorful outdoor café umbrellas!
    const corners = [
      [-pk.w * 0.36, -pk.d * 0.34], [ pk.w * 0.36, -pk.d * 0.34],
      [-pk.w * 0.36,  pk.d * 0.34], [ pk.w * 0.36,  pk.d * 0.34],
    ];
    for (let i = 0; i < corners.length; i++) {
      const [tx, tz] = lw(corners[i][0], corners[i][1]);
      if (isClearOfTrackAndPit(tx, tz, 1.8, 1.8, 1.6)) {
        addTree(tx, pk.y + 0.36, tz, 6.2 + (i % 2) * 1.1, i % 2 === 0);
      }
      // Park bench facing the center
      const [bx, bz] = lw(corners[i][0] * 0.55, corners[i][1] * 0.85);
      b.box(woodMat, bx, pk.y + 0.68, bz, 2.2, 0.16, 0.62, 0xffffff, pk.yaw || 0);
      // Shaded café umbrella near corner
      if (i % 2 === 1) {
        const [ux, uz] = lw(corners[i][0] * 0.82, corners[i][1] * 0.42);
        b.cyl(darkSteelMat, ux, pk.y + 1.45, uz, 0.10, 2.2, 0.10);
        b.cyl(umbrellaMat,  ux, pk.y + 2.55, uz, 2.4, 0.36, 2.4, umbrellaCols[(i + Math.round(Math.abs(pk.x))) % umbrellaCols.length]);
      }
    }
  }

  // --- 3. DEDICATED ARCHITECTURAL PEDESTRIAN & CANAL FOOTBRIDGES ---
  for (const fb of footbridgeSpecs) {
    addFootbridge(fb);
  }

  // --- 4. OUTER LOW-RISE URBAN NEIGHBORHOOD BLOCKS (Eliminates barren empty void around skyline!) ---
  if (neighborhoodRing) {
    const { cx, cz, rx, rz, count, baseY, facadeMats } = neighborhoodRing;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + 0.04;
      // Keep Tokyo Bay South-West water clear for Tokyo!
      if (isTokyo && Math.sin(ang) > 0.42 && Math.cos(ang) < 0.32) continue;
      const distMult = 0.84 + (i % 4) * 0.14;
      const bx = cx + Math.cos(ang) * rx * distMult;
      const bz = cz + Math.sin(ang) * rz * distMult;
      const bw = 11 + (i % 4) * 3.5;
      const bd = 9 + ((i * 3) % 3) * 3.0;
      const bh = 7 + ((i * 7) % 14);
      if (!isClearOfTrackAndPit(bx, bz, bw * 0.5, bd * 0.5, 4.5)) continue;
      const mat = facadeMats[i % facadeMats.length];
      b.box(mat, bx, baseY + bh * 0.5, bz, bw, bh, bd, 0xffffff, -ang + Math.PI * 0.5);
      b.box(darkSteelMat, bx, baseY + bh + 0.25, bz, bw + 0.3, 0.5, bd + 0.3, 0xffffff, -ang + Math.PI * 0.5);
      if (i % 3 === 0) {
        addTree(bx + Math.cos(ang + 0.3) * (bw * 0.7), baseY, bz + Math.sin(ang + 0.3) * (bd * 0.7), 5.6, i % 2 === 0);
      } else if (i % 5 === 0) {
        addParkedCar(bx + Math.cos(ang - 0.3) * (bw * 0.7), baseY, bz + Math.sin(ang - 0.3) * (bd * 0.7), -ang, carPalette[i % carPalette.length]);
      }
    }
  }

  // --- 5. LIVE ANIMATED MINIATURE STREET TRAFFIC (1 InstancedMesh per part = 3 Draw Calls Total!) ---
  let trafficBodyIM = null, trafficHeadIM = null, trafficTailIM = null;
  const _pose = new THREE.Object3D();
  if (trafficCars.length > 0) {
    const nT = trafficCars.length;
    trafficBodyIM = new THREE.InstancedMesh(new THREE.BoxGeometry(2.8, 0.75, 1.35), trafficBodyMat, nT);
    trafficHeadIM = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 0.24, 1.05), headlightMat, nT);
    trafficTailIM = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 0.24, 1.05), taillightMat, nT);
    for (let i = 0; i < nT; i++) {
      trafficBodyIM.setColorAt(i, new THREE.Color(trafficCars[i].color));
    }
    if (trafficBodyIM.instanceColor) trafficBodyIM.instanceColor.needsUpdate = true;
    trafficBodyIM.castShadow = true;
    trafficBodyIM.frustumCulled = false;
    trafficHeadIM.frustumCulled = false;
    trafficTailIM.frustumCulled = false;
    cityRoot.add(trafficBodyIM, trafficHeadIM, trafficTailIM);
  }

  function updateTraffic(clock) {
    if (!trafficBodyIM) return;
    for (let i = 0; i < trafficCars.length; i++) {
      const c = trafficCars[i];
      // Smooth continuous wrap along boulevard length!
      const span = c.halfLen * 2;
      const raw = ((c.phase * c.halfLen + clock * c.speed * c.dir + c.halfLen) % span + span) % span - c.halfLen;
      const wx = c.cx + raw * c.cosY + c.laneOff * c.sinY;
      const wz = c.cz - raw * c.sinY + c.laneOff * c.cosY;
      const headingYaw = c.dir > 0 ? c.yaw : c.yaw + Math.PI;

      _pose.position.set(wx, c.y, wz);
      _pose.rotation.set(0, headingYaw, 0);
      _pose.scale.set(1, 1, 1);
      _pose.updateMatrix();
      trafficBodyIM.setMatrixAt(i, _pose.matrix);

      // Front headlights (+1.42 along travel direction)
      const fDir = c.dir;
      _pose.position.set(wx + fDir * 1.42 * c.cosY, c.y - 0.05, wz - fDir * 1.42 * c.sinY);
      _pose.updateMatrix();
      trafficHeadIM.setMatrixAt(i, _pose.matrix);

      // Rear ruby taillights (-1.42 along travel direction)
      _pose.position.set(wx - fDir * 1.42 * c.cosY, c.y - 0.05, wz + fDir * 1.42 * c.sinY);
      _pose.updateMatrix();
      trafficTailIM.setMatrixAt(i, _pose.matrix);
    }
    trafficBodyIM.instanceMatrix.needsUpdate = true;
    trafficHeadIM.instanceMatrix.needsUpdate = true;
    trafficTailIM.instanceMatrix.needsUpdate = true;
  }

  // Initialize traffic immediately at t=0 so frame 1 already shows cars on streets!
  updateTraffic(0);

  return { updateTraffic, addFootbridge, addParkedCar, addBusShelter, addTrafficLight };
}
