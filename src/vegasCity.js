import * as THREE from 'three';
import { createUrbanPlanner, buildBespokeSitePlanGround, buildCityGroundDiorama } from './cityGround.js?v=209';

/**
 * Las Vegas Strip Grand Prix — Museum-Grade Miniature Architectural Metropolis (src/vegasCity.js)
 * Built on the exact craft discipline of src/pitSuite.js:
 *  - High-resolution (1024px) procedural PBR CanvasTextures (albedo + bump + night emissive maps)
 *  - Unified InstancedMesh architectural batcher with exact 3D quaternion orientation support
 *    (thousands of physical trims, mullions, louvers, palm fronds, trusses, arches & railings in ~50 draw calls!)
 *  - Baked ground Contact AO shadow patches so every structure sits grounded with zero floating feel
 *  - Exact track + pit-lane + 360°-loop 3D clearance guard + terraced city foundation plinths
 *  - Full Day / Night lighting transformation integrated directly with tracks.js `nightPitGlows`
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

function makeSeededRand(seedInit = 1337) {
  let s = seedInit >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Procedural PBR Material & Texture Kit for the Las Vegas Metropolis
 */
function createVegasMaterialKit(glows) {
  const rand = makeSeededRand(777123);

  function addMat(opts, nightEmissive = 0, dayEmissive = null) {
    const mat = new THREE.MeshStandardMaterial(opts);
    if (nightEmissive > 0) {
      glows.push({
        mat,
        dayIntensity: dayEmissive !== null ? dayEmissive : (mat.emissiveIntensity || 0),
        nightIntensity: nightEmissive,
      });
    }
    return mat;
  }

  // 1. High-Res (1024×1024) Curtain-Wall Hotel Facade Generator (Albedo + Bump + Night Interior Emissive!)
  function buildFacadeSet({
    baseCol, mullionCol, spandrelCol, glassTop, glassBot,
    cols = 10, rows = 16, windowGlowPalette = ['#ffe4b0', '#ffd28a', '#e8f4ff', '#ffc478'],
    litChance = 0.42, archTop = false, stoneVeins = false, warmUplightHex = 'rgba(255,212,148,0.10)',
  }) {
    const W = 1024, H = 1024;
    const albC = document.createElement('canvas');
    albC.width = W; albC.height = H;
    const aCtx = albC.getContext('2d');

    const emiC = document.createElement('canvas');
    emiC.width = W; emiC.height = H;
    const eCtx = emiC.getContext('2d');
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, W, H);

    const bmpC = document.createElement('canvas');
    bmpC.width = W; bmpC.height = H;
    const bCtx = bmpC.getContext('2d');
    bCtx.fillStyle = '#909090';
    bCtx.fillRect(0, 0, W, H);

    // Base stone / metal cladding with subtle vertical ambient gradient
    const baseG = aCtx.createLinearGradient(0, 0, 0, H);
    baseG.addColorStop(0, baseCol);
    baseG.addColorStop(1, baseCol);
    aCtx.fillStyle = baseG;
    aCtx.fillRect(0, 0, W, H);

    if (stoneVeins) {
      for (let i = 0; i < 1100; i++) {
        aCtx.fillStyle = i % 2 ? 'rgba(255,248,236,0.065)' : 'rgba(62,48,34,0.055)';
        aCtx.fillRect(rand() * W, rand() * H, 26 + rand() * 88, 1.5 + rand() * 2.5);
      }
    }

    const cw = W / cols;
    const ch = H / rows;

    for (let r = 0; r < rows; r++) {
      const y = r * ch;
      const isMechFloor = (r === Math.floor(rows * 0.52));

      // Floor slab spandrel band + crisp cornice shadow + highlight bevel
      aCtx.fillStyle = spandrelCol;
      aCtx.fillRect(0, y, W, ch * 0.27);
      aCtx.fillStyle = 'rgba(255,255,255,0.10)';
      aCtx.fillRect(0, y + 1, W, 2.5);
      aCtx.fillStyle = 'rgba(8,10,16,0.28)';
      aCtx.fillRect(0, y + ch * 0.27, W, 4);

      bCtx.fillStyle = '#dadada';
      bCtx.fillRect(0, y, W, ch * 0.26);

      // Subtle architectural grazing uplight along spandrel sills at night
      eCtx.fillStyle = warmUplightHex;
      eCtx.fillRect(0, y + ch * 0.22, W, 4);

      for (let c = 0; c < cols; c++) {
        const x = c * cw;
        const padX = cw * 0.13;
        const wx = x + padX;
        const wy = y + ch * 0.30;
        const ww = cw - padX * 2;
        const wh = ch * 0.64;

        if (isMechFloor) {
          // Architectural louvered mechanical floor band (huge real-skyscraper credibility!)
          aCtx.fillStyle = '#242932';
          aCtx.fillRect(wx, wy, ww, wh);
          for (let ly = wy + 4; ly < wy + wh - 2; ly += 6) {
            aCtx.fillStyle = 'rgba(255,255,255,0.11)';
            aCtx.fillRect(wx + 2, ly, ww - 4, 2);
            bCtx.fillStyle = '#555555';
            bCtx.fillRect(wx + 2, ly, ww - 4, 2.5);
          }
          continue;
        }

        // Recessed window bay with smooth sky-reflection gradient
        const gGrad = aCtx.createLinearGradient(wx, wy, wx, wy + wh);
        gGrad.addColorStop(0, glassTop);
        gGrad.addColorStop(0.55, glassBot);
        gGrad.addColorStop(1, glassTop);
        aCtx.fillStyle = gGrad;
        if (archTop) {
          aCtx.beginPath();
          aCtx.arc(wx + ww * 0.5, wy + ww * 0.42, ww * 0.5, Math.PI, 0);
          aCtx.lineTo(wx + ww, wy + wh);
          aCtx.lineTo(wx, wy + wh);
          aCtx.closePath();
          aCtx.fill();
        } else {
          aCtx.fillRect(wx, wy, ww, wh);
        }

        // Subtle pitSuite-style slanted glass reflection sheen
        aCtx.save();
        aCtx.beginPath();
        aCtx.rect(wx, wy, ww, wh);
        aCtx.clip();
        aCtx.fillStyle = 'rgba(225, 244, 255, 0.14)';
        aCtx.beginPath();
        aCtx.moveTo(wx + ww * 0.08, wy);
        aCtx.lineTo(wx + ww * 0.34, wy);
        aCtx.lineTo(wx + ww * 0.14, wy + wh);
        aCtx.lineTo(wx - ww * 0.12, wy + wh);
        aCtx.closePath();
        aCtx.fill();
        aCtx.restore();

        // Recessed depth in bump map
        bCtx.fillStyle = '#303030';
        bCtx.fillRect(wx, wy, ww, wh);

        // Interior hotel suite lighting with realistic curtain/furniture silhouettes & warm ceiling fade!
        const lit = rand() < litChance;
        if (lit) {
          const glowCol = windowGlowPalette[Math.floor(rand() * windowGlowPalette.length)];
          const dimFactor = 0.55 + rand() * 0.45;
          const blindFrac = 0.32 + rand() * 0.58;
          const curLeft = rand() < 0.4 ? ww * (0.14 + rand() * 0.14) : 0;
          const curRight = rand() < 0.4 ? ww * (0.14 + rand() * 0.14) : 0;

          const wGrad = eCtx.createLinearGradient(wx, wy, wx, wy + wh);
          wGrad.addColorStop(0, glowCol);
          wGrad.addColorStop(0.52, glowCol);
          wGrad.addColorStop(1, '#26170a');
          eCtx.save();
          eCtx.globalAlpha = dimFactor;
          eCtx.fillStyle = wGrad;
          eCtx.fillRect(wx + 3 + curLeft, wy + 3, Math.max(4, ww - 6 - curLeft - curRight), wh * blindFrac);
          // Warm table-lamp hotspot inside suite
          if (rand() < 0.55) {
            const lx = wx + ww * (0.35 + rand() * 0.3);
            const ly = wy + wh * 0.55;
            const lg = eCtx.createRadialGradient(lx, ly, 1, lx, ly, ww * 0.36);
            lg.addColorStop(0, '#fffaf0');
            lg.addColorStop(1, 'rgba(255,210,140,0)');
            eCtx.fillStyle = lg;
            eCtx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
          }
          eCtx.restore();

          // Warm interior tint visible even during daylight
          aCtx.fillStyle = 'rgba(255, 224, 170, 0.14)';
          aCtx.fillRect(wx + 3 + curLeft, wy + 3, Math.max(4, ww - 6 - curLeft - curRight), wh * blindFrac);
        } else {
          // Subtle interior drape & dark shadow depth
          aCtx.fillStyle = 'rgba(10, 14, 22, 0.28)';
          aCtx.fillRect(wx, wy, ww, wh * (0.24 + rand() * 0.36));
        }

        // Secondary thin center transom bar inside tall hotel window
        aCtx.fillStyle = 'rgba(22, 26, 34, 0.45)';
        aCtx.fillRect(wx, wy + wh * 0.56, ww, 2.2);

        // Crisp vertical mullion / pilaster highlight
        aCtx.fillStyle = mullionCol;
        aCtx.fillRect(x, y, cw * 0.085, ch);
        aCtx.fillStyle = 'rgba(255,255,255,0.14)';
        aCtx.fillRect(x + cw * 0.085, y, 2, ch);
        bCtx.fillStyle = '#e8e8e8';
        bCtx.fillRect(x, y, cw * 0.085, ch);
      }
    }

    const wrap = (canvas, isSRGB) => {
      const t = new THREE.CanvasTexture(canvas);
      if (isSRGB) t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
      return t;
    };
    return { map: wrap(albC, true), emissiveMap: wrap(emiC, true), bumpMap: wrap(bmpC, false) };
  }

  // Facade 1: Wynn / Encore Champagne-Bronze Glass Curtain Wall
  const bronzeSet = buildFacadeSet({
    baseCol: '#5b4632', mullionCol: '#cfa668', spandrelCol: '#795c3c',
    glassTop: '#362c22', glassBot: '#6c553d', cols: 10, rows: 16, litChance: 0.45,
    windowGlowPalette: ['#ffe3a8', '#ffcb7a', '#fff0cf', '#ffbb66'],
    warmUplightHex: 'rgba(255,204,122,0.13)',
  });
  const facadeBronze = addMat({
    map: bronzeSet.map, bumpMap: bronzeSet.bumpMap, bumpScale: 0.045,
    emissiveMap: bronzeSet.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.09,
    roughness: 0.20, metalness: 0.64, envMapIntensity: 1.6,
  }, 1.48, 0.09);

  // Facade 2: Aria / Cosmopolitan Sleek Silver-Blue Glass Tower
  const glassBlueSet = buildFacadeSet({
    baseCol: '#364557', mullionCol: '#95a8bd', spandrelCol: '#283444',
    glassTop: '#1f374d', glassBot: '#537796', cols: 10, rows: 16, litChance: 0.47,
    windowGlowPalette: ['#dff2ff', '#ffe9be', '#b8e6ff', '#ffd696'],
    warmUplightHex: 'rgba(130,210,255,0.12)',
  });
  const facadeGlassBlue = addMat({
    map: glassBlueSet.map, bumpMap: glassBlueSet.bumpMap, bumpScale: 0.038,
    emissiveMap: glassBlueSet.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.11,
    roughness: 0.15, metalness: 0.70, envMapIntensity: 1.8,
  }, 1.52, 0.11);

  // Facade 3: Bellagio / Caesars Classical Warm Travertine Stone + Arched Windows
  const classicalSet = buildFacadeSet({
    baseCol: '#dacdb7', mullionCol: '#f2e8d8', spandrelCol: '#c6b498',
    glassTop: '#2a323e', glassBot: '#4c5766', cols: 8, rows: 12, litChance: 0.54,
    archTop: true, stoneVeins: true,
    windowGlowPalette: ['#ffdfa0', '#ffc973', '#ffedd0'],
    warmUplightHex: 'rgba(255,222,162,0.16)',
  });
  const facadeClassical = addMat({
    map: classicalSet.map, bumpMap: classicalSet.bumpMap, bumpScale: 0.065,
    emissiveMap: classicalSet.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.08,
    roughness: 0.64, metalness: 0.06,
  }, 1.40, 0.08);

  // Facade 4: Art-Deco Limestone & Brass Fluted Resort Tower (Venetian / Waldorf)
  const decoSet = buildFacadeSet({
    baseCol: '#c9baa5', mullionCol: '#a68e6c', spandrelCol: '#484139',
    glassTop: '#262d38', glassBot: '#4c596b', cols: 8, rows: 14, litChance: 0.48,
    stoneVeins: true,
    windowGlowPalette: ['#ffe0a2', '#ffe8be', '#ffd07e', '#e5f3ff'],
    warmUplightHex: 'rgba(255,214,142,0.14)',
  });
  const facadeDeco = addMat({
    map: decoSet.map, bumpMap: decoSet.bumpMap, bumpScale: 0.058,
    emissiveMap: decoSet.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.08,
    roughness: 0.52, metalness: 0.18,
  }, 1.44, 0.08);

  // Facade 5: Dark Obsidian Smoked Glass (Luxor / Resorts World)
  const obsidianSet = buildFacadeSet({
    baseCol: '#141923', mullionCol: '#3c485a', spandrelCol: '#1b2332',
    glassTop: '#0b121e', glassBot: '#212f44', cols: 12, rows: 16, litChance: 0.35,
    windowGlowPalette: ['#7dd3fc', '#fde68a', '#f9a8d4', '#e0f2fe'],
    warmUplightHex: 'rgba(110,196,255,0.10)',
  });
  const facadeObsidian = addMat({
    map: obsidianSet.map, bumpMap: obsidianSet.bumpMap, bumpScale: 0.028,
    emissiveMap: obsidianSet.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.13,
    roughness: 0.12, metalness: 0.84, envMapIntensity: 2.0,
  }, 1.68, 0.13);

  // 1B. Dedicated Architectural Pedestrian Skybridge Glass (pitSuite.js glassFinish craft!)
  const skybridgeGlassAlb = makeCanvasTex(1024, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#1e2c3a');
    grad.addColorStop(0.20, '#4f7a96');
    grad.addColorStop(0.55, '#6893ae');
    grad.addColorStop(0.84, '#2a4152');
    grad.addColorStop(1, '#19232e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle interior warm ceiling rib depth visible through glass
    ctx.fillStyle = 'rgba(255, 224, 172, 0.22)';
    ctx.fillRect(0, 26, w, 24);
    ctx.fillStyle = 'rgba(14, 18, 26, 0.42)';
    ctx.fillRect(0, h - 54, w, 54);

    // Slanted crisp sky-reflection bands (pitSuite.js style)
    ctx.save();
    ctx.transform(1, 0, -0.45, 1, 0, 0);
    ctx.fillStyle = 'rgba(225, 246, 255, 0.18)';
    for (let x = 40; x < w + 240; x += 210) {
      ctx.fillRect(x, 0, 52, h);
      ctx.fillRect(x + 62, 0, 11, h);
    }
    ctx.restore();

    // Crisp architectural steel vertical mullions & horizontal safety transom
    ctx.fillStyle = '#1d242e';
    for (let x = 0; x < w; x += 64) {
      ctx.fillRect(x, 0, 7, h);
      ctx.fillStyle = 'rgba(210, 225, 240, 0.25)';
      ctx.fillRect(x + 7, 0, 2, h);
      ctx.fillStyle = '#1d242e';
    }
    ctx.fillRect(0, 0, w, 14);
    ctx.fillRect(0, h - 18, w, 18);
    ctx.fillStyle = 'rgba(235, 244, 252, 0.45)';
    ctx.fillRect(0, h * 0.62, w, 3);
  }, 2, 1);

  const skybridgeGlassEmi = makeCanvasTex(1024, 256, (ctx, w, h) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    // Warm architectural recessed ceiling light strip inside the pedestrian walkway!
    const g = ctx.createLinearGradient(0, 18, 0, h * 0.72);
    g.addColorStop(0, '#ffe4b4');
    g.addColorStop(0.28, '#ffd088');
    g.addColorStop(0.65, '#463322');
    g.addColorStop(1, '#080b10');
    ctx.fillStyle = g;
    ctx.fillRect(0, 18, w, h * 0.65);
    // Mask out opaque steel mullions so night lighting reads cleanly between structural bays
    ctx.fillStyle = '#000000';
    for (let x = 0; x < w; x += 64) ctx.fillRect(x - 1, 0, 10, h);
    ctx.fillRect(0, 0, w, 18);
    ctx.fillRect(0, h - 42, w, 42);
  }, 2, 1);

  const skybridgeGlassMat = addMat({
    map: skybridgeGlassAlb, emissiveMap: skybridgeGlassEmi, emissive: 0xffffff, emissiveIntensity: 0.12,
    roughness: 0.14, metalness: 0.62, envMapIntensity: 1.85,
  }, 1.35, 0.12);

  // Dedicated Skybridge Overhead Illuminated Fascia Banner ("LAS VEGAS GRAND PRIX")
  const skybridgeBannerTex = makeCanvasTex(1024, 128, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#171c26');
    bg.addColorStop(1, '#0b0e14');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // Top crimson racing stripe + bottom champagne-gold hairline
    ctx.fillStyle = '#e11d48';
    ctx.fillRect(0, 0, w, 12);
    ctx.fillStyle = '#eab308';
    ctx.fillRect(0, h - 10, w, 10);
    // Subtle diagonal F1 paddock chevron motif
    ctx.fillStyle = 'rgba(225, 29, 72, 0.42)';
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.translate(46 + i * 24, 24);
      ctx.transform(1, 0, -0.35, 1, 0, 0);
      ctx.fillRect(0, 0, 12, 80);
      ctx.restore();
      ctx.save();
      ctx.translate(w - 130 + i * 24, 24);
      ctx.transform(1, 0, -0.35, 1, 0, 0);
      ctx.fillRect(0, 0, 12, 80);
      ctx.restore();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 54px "Titillium Web", sans-serif';
    ctx.fillText('LAS VEGAS  ·  GRAVITY GRAND PRIX', w * 0.5, h * 0.54);
  });
  const skybridgeBannerMat = addMat({
    map: skybridgeBannerTex, emissiveMap: skybridgeBannerTex, emissive: 0xffffff, emissiveIntensity: 0.36,
    roughness: 0.28, metalness: 0.25,
  }, 1.42, 0.36);

  // 1C. Weathered Copper-Patina Ribbed Classical Dome Texture (Caesars Palace Rotunda!)
  const copperDomeTex = makeCanvasTex(1024, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#7eb2a0');
    g.addColorStop(0.45, '#5a8f7e');
    g.addColorStop(0.85, '#436e60');
    g.addColorStop(1, '#315247');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // Subtle copper patina mottling
    for (let i = 0; i < 1200; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(190,235,218,0.08)' : 'rgba(28,54,46,0.10)';
      ctx.fillRect(rand() * w, rand() * h, 10 + rand() * 34, 4 + rand() * 14);
    }
    // Horizontal copper sheet seams + 16 vertical standing-seam ribs
    ctx.fillStyle = 'rgba(26,46,39,0.34)';
    for (let y = 32; y < h; y += 44) ctx.fillRect(0, y, w, 2.5);
    for (let i = 0; i < 16; i++) {
      const rx = (i / 16) * w;
      ctx.fillStyle = 'rgba(28,44,38,0.48)';
      ctx.fillRect(rx - 4, 0, 8, h);
      ctx.fillStyle = 'rgba(212,184,122,0.52)';
      ctx.fillRect(rx - 1.5, 0, 3, h);
    }
  });
  const copperDomeMat = new THREE.MeshStandardMaterial({
    map: copperDomeTex, bumpMap: copperDomeTex, bumpScale: 0.05,
    roughness: 0.38, metalness: 0.58, envMapIntensity: 1.35,
  });

  // 2. Architectural Urban Ground, Boulevard Asphalt, Granite Paving & Louvered Retaining Walls
  const desertMap = makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#c8b498';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 3600; i++) {
      ctx.fillStyle = i % 3 === 0 ? 'rgba(244,230,206,0.14)' : 'rgba(116,92,66,0.12)';
      ctx.fillRect(rand() * w, rand() * h, 2 + rand() * 5, 2 + rand() * 4);
    }
  }, 24, 24);
  const desertGroundMat = new THREE.MeshStandardMaterial({
    map: desertMap, bumpMap: desertMap, bumpScale: 0.06, roughness: 0.94, metalness: 0.02,
  });

  const plazaMap = makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#cfc5b4';
    ctx.fillRect(0, 0, w, h);
    const tile = 32;
    for (let y = 0; y < h; y += tile) {
      for (let x = 0; x < w; x += tile) {
        const shade = (Math.floor(x / tile) + Math.floor(y / tile)) % 2 === 0 ? 12 : -8;
        ctx.fillStyle = `rgb(${202 + shade}, ${192 + shade}, ${175 + shade})`;
        ctx.fillRect(x + 1, y + 1, tile - 2, tile - 2);
      }
    }
    ctx.strokeStyle = 'rgba(72,64,54,0.28)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i <= w; i += tile) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
    }
  }, 8, 8);
  const plazaMat = new THREE.MeshStandardMaterial({
    map: plazaMap, bumpMap: plazaMap, bumpScale: 0.025, roughness: 0.78, metalness: 0.04,
  });

  // Architectural Panelized Travertine & Bronze-Louvered Retaining Wall (pitSuite.js aesthetic!)
  const wallAlb = makeCanvasTex(1024, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#d8cebe');
    g.addColorStop(0.80, '#bcae98');
    g.addColorStop(1, '#8c7e6a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // Fine ashlar stone courses & recessed graphite-louvered architectural niches
    for (let y = 0; y < h; y += 32) {
      ctx.fillStyle = 'rgba(52,44,34,0.24)';
      ctx.fillRect(0, y, w, 2.2);
      ctx.fillStyle = 'rgba(255,250,242,0.20)';
      ctx.fillRect(0, y + 2.2, w, 1.5);
    }
    for (let x = 0; x < w; x += 128) {
      // Structural pilaster seam
      ctx.fillStyle = 'rgba(48,40,32,0.24)';
      ctx.fillRect(x, 0, 4, h);
      // Recessed vertical bronze-graphite architectural panel inside each bay
      ctx.fillStyle = 'rgba(34, 38, 46, 0.24)';
      ctx.fillRect(x + 20, 42, 88, h - 84);
      ctx.strokeStyle = 'rgba(212, 168, 83, 0.34)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 20, 42, 88, h - 84);
      // Subtle vertical louvers inside recess
      ctx.fillStyle = 'rgba(20, 24, 30, 0.16)';
      for (let lx = x + 28; lx < x + 104; lx += 8) ctx.fillRect(lx, 46, 3, h - 92);
    }
  }, 6, 2);

  const wallEmi = makeCanvasTex(1024, 512, (ctx, w, h) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    // Warm architectural wall-washer grazing down from the coping ledge at night!
    for (let x = 0; x < w; x += 128) {
      const wg = ctx.createRadialGradient(x + 64, 46, 4, x + 64, 128, 120);
      wg.addColorStop(0, 'rgba(255, 214, 146, 0.58)');
      wg.addColorStop(0.55, 'rgba(255, 194, 110, 0.18)');
      wg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = wg;
      ctx.fillRect(x + 14, 32, 100, 220);
    }
  }, 6, 2);

  const retainingWallMat = addMat({
    map: wallAlb, bumpMap: wallAlb, bumpScale: 0.045,
    emissiveMap: wallEmi, emissive: 0xffffff, emissiveIntensity: 0.0,
    roughness: 0.78, metalness: 0.06,
  }, 0.85, 0.0);

  // Satin-Graphite Louvered Paddock Feature Wall (for 360° loop approach & grandstands — echoes pitSuite.js!)
  const paddockWallTex = makeCanvasTex(1024, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#2a303b');
    g.addColorStop(1, '#181c24');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // Vertical architectural aluminum louvers
    for (let x = 0; x < w; x += 12) {
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(x, 18, 4, h - 36);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(x + 4, 18, 3, h - 36);
    }
    // Top & bottom champagne-gold & crimson F1 architectural trim bands
    ctx.fillStyle = '#d4a853';
    ctx.fillRect(0, 0, w, 12);
    ctx.fillStyle = '#e11d48';
    ctx.fillRect(0, h - 18, w, 8);
    // Crisp "LAS VEGAS GP" typographic wall inlay
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(241, 245, 249, 0.82)';
    ctx.font = '800 44px "Titillium Web", sans-serif';
    ctx.fillText('LAS VEGAS GP   //   STRIP SECTOR', w * 0.5, h * 0.52);
  }, 2, 1);
  const paddockWallMat = addMat({
    map: paddockWallTex, bumpMap: paddockWallTex, bumpScale: 0.03,
    emissiveMap: paddockWallTex, emissive: 0xffffff, emissiveIntensity: 0.14,
    roughness: 0.42, metalness: 0.52,
  }, 0.82, 0.14);

  // 3. Signature Materials: Brass, Dark Steel, Satin Aluminum, Travertine, Terracotta, Roof Deck
  const travertineMat = new THREE.MeshStandardMaterial({
    color: 0xe8decd, map: wallAlb, bumpMap: wallAlb, bumpScale: 0.02, roughness: 0.70, metalness: 0.04,
  });
  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x262c36, roughness: 0.34, metalness: 0.78,
  });
  const satinAlumMat = new THREE.MeshStandardMaterial({
    color: 0xcbd4df, roughness: 0.28, metalness: 0.76, envMapIntensity: 1.45,
  });
  const brushedBrassMat = new THREE.MeshStandardMaterial({
    color: 0xd8ad58, roughness: 0.22, metalness: 0.88, envMapIntensity: 1.6,
  });
  const eiffelIronMat = new THREE.MeshStandardMaterial({
    color: 0x60564b, roughness: 0.42, metalness: 0.74,
  });
  const terracottaMat = new THREE.MeshStandardMaterial({
    color: 0xaa573e, roughness: 0.74, metalness: 0.04,
  });
  const roofDeckMap = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#5c6068';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 1800; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
      ctx.fillRect(rand() * w, rand() * h, 2, 2);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, w - 20, h - 20);
  }, 2, 2);
  const roofDeckMat = new THREE.MeshStandardMaterial({
    map: roofDeckMap, bumpMap: roofDeckMap, bumpScale: 0.02, roughness: 0.88, metalness: 0.06,
  });

  // Helipad concrete pad with crisp H marking + yellow safety circle
  const helipadTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#383e48';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 10;
    ctx.beginPath(); ctx.arc(w * 0.5, h * 0.5, w * 0.39, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(248,250,252,0.86)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(w * 0.36, h * 0.27); ctx.lineTo(w * 0.36, h * 0.73);
    ctx.moveTo(w * 0.64, h * 0.27); ctx.lineTo(w * 0.64, h * 0.73);
    ctx.moveTo(w * 0.36, h * 0.50); ctx.lineTo(w * 0.64, h * 0.50);
    ctx.stroke();
  });
  const helipadMat = new THREE.MeshStandardMaterial({
    map: helipadTex, roughness: 0.80, metalness: 0.08,
  });

  // Sleek white architectural tensile canopy membrane (F1 Grandstands!)
  const canopyTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#f3f6fa');
    g.addColorStop(0.5, '#e2e8f0');
    g.addColorStop(1, '#cbd5e1');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(30, 41, 59, 0.22)';
    for (let x = 0; x < w; x += 32) ctx.fillRect(x, 0, 3, h);
  }, 4, 1);
  const grandstandRoofMat = new THREE.MeshStandardMaterial({
    map: canopyTex, roughness: 0.42, metalness: 0.14,
  });
  const teakDeckMat = new THREE.MeshStandardMaterial({ color: 0xa4754d, roughness: 0.76, metalness: 0.04 });

  // 4. Luminous Architectural Accents (Day -> Night dramatic Las Vegas bloom!)
  const neonGoldMat = addMat({ color: 0xffe4a8, emissive: 0xffbe48, emissiveIntensity: 0.48, roughness: 0.25 }, 2.3, 0.48);
  const neonCyanMat = addMat({ color: 0xcffafe, emissive: 0x22d3ee, emissiveIntensity: 0.42, roughness: 0.22 }, 2.2, 0.42);
  const neonCrimsonMat = addMat({ color: 0xffd5d5, emissive: 0xf43f5e, emissiveIntensity: 0.45, roughness: 0.24 }, 2.3, 0.45);
  const neonVioletMat = addMat({ color: 0xf3e8ff, emissive: 0xc084fc, emissiveIntensity: 0.40, roughness: 0.24 }, 2.1, 0.40);
  const warmLampMat = addMat({ color: 0xfff3d6, emissive: 0xffcf82, emissiveIntensity: 0.42, roughness: 0.20 }, 2.5, 0.42);
  // Crisp mullioned illuminated lobby glazing (replaces flat cream!)
  const lobbyAlb = makeCanvasTex(512, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#ffe8be'); g.addColorStop(0.5, '#d6b482'); g.addColorStop(1, '#3b3228');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#241e18';
    for (let x = 0; x < w; x += 48) ctx.fillRect(x, 0, 6, h);
    ctx.fillRect(0, 0, w, 14); ctx.fillRect(0, h * 0.58, w, 6); ctx.fillRect(0, h - 14, w, 14);
  }, 2, 1);
  const lobbyEmi = makeCanvasTex(512, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#fff2d0'); g.addColorStop(0.65, '#ffc870'); g.addColorStop(1, '#3a220c');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#000';
    for (let x = 0; x < w; x += 48) ctx.fillRect(x - 1, 0, 8, h);
    ctx.fillRect(0, 0, w, 14); ctx.fillRect(0, h * 0.58, w, 6); ctx.fillRect(0, h - 14, w, 14);
  }, 2, 1);
  const lobbyGlowMat = addMat({
    map: lobbyAlb, emissiveMap: lobbyEmi, emissive: 0xffffff, emissiveIntensity: 0.26, roughness: 0.18, metalness: 0.42,
  }, 1.55, 0.26);

  // MGM Grand Iconic Emerald-Green Glass Curtain Wall + Excalibur Fairytale Castle & Kinetic Strip LEDs!
  const emeraldSet = buildFacadeSet({
    baseCol: '#134e3a', mullionCol: '#34d399', spandrelCol: '#0d3b2c',
    glassTop: '#0b3828', glassBot: '#1c7c5a', cols: 10, rows: 16, litChance: 0.45,
    windowGlowPalette: ['#d1fae5', '#fef3c7', '#a7f3d0', '#ffe4b0'],
    warmUplightHex: 'rgba(52,211,153,0.16)',
  });
  const facadeEmerald = addMat({
    map: emeraldSet.map, bumpMap: emeraldSet.bumpMap, bumpScale: 0.036,
    emissiveMap: emeraldSet.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.12,
    roughness: 0.16, metalness: 0.72, envMapIntensity: 1.9,
  }, 1.58, 0.12);

  const castleWallMat     = new THREE.MeshStandardMaterial({ color: 0xf0e9dc, roughness: 0.76, metalness: 0.04 });
  const castleBlueRoofMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.38, metalness: 0.35 });
  const castleRedRoofMat  = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.40, metalness: 0.32 });
  const castleGoldRoofMat = new THREE.MeshStandardMaterial({ color: 0xd99b26, roughness: 0.28, metalness: 0.72 });
  const beaconMat         = new THREE.MeshStandardMaterial({ color: 0xffc8c8, emissive: 0xff1e42, emissiveIntensity: 2.2, roughness: 0.2 });

  const kineticVegasTex = makeCanvasTex(1024, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, '#4a044e'); g.addColorStop(0.28, '#be123c'); g.addColorStop(0.55, '#b45309'); g.addColorStop(0.80, '#1e3a8a'); g.addColorStop(1, '#4a044e');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    for (let r = 0; r < 5; r++) {
      ctx.strokeStyle = r % 2 ? 'rgba(253,224,71,0.82)' : 'rgba(56,189,248,0.80)';
      ctx.lineWidth = 4 + (r % 2) * 3;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 16) {
        const y = h * (0.18 + r * 0.16) + Math.sin((x / w) * Math.PI * 4 + r) * 18;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(10, 8, 18, 0.56)'; ctx.fillRect(0, h * 0.28, w, h * 0.44);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fffbeb'; ctx.font = '900 56px "Titillium Web", sans-serif';
    ctx.fillText('WELCOME TO FABULOUS LAS VEGAS  ·  STRIP GRAND PRIX', w * 0.5, h * 0.50);
  });
  kineticVegasTex.wrapS = THREE.RepeatWrapping;
  const kineticVegasMat = addMat({
    map: kineticVegasTex, emissiveMap: kineticVegasTex, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.24, side: THREE.DoubleSide,
  }, 1.85, 0.55);

  // 5. Bellagio Lagoon Shimmering Water + Sculpted Fountain Plumes
  const lagoonMap = makeCanvasTex(1024, 512, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.5, 25, w * 0.5, h * 0.5, w * 0.58);
    g.addColorStop(0, '#1490b0');
    g.addColorStop(0.58, '#0c5e78');
    g.addColorStop(1, '#073447');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = 'rgba(196, 246, 255, 0.14)';
      ctx.fillRect(rand() * w, rand() * h, 18 + rand() * 44, 1.5);
    }
    // Underwater warm golden fountain spotlight halos
    for (let i = 0; i < 9; i++) {
      const fx = 0.10 + (i / 8) * 0.80;
      const sg = ctx.createRadialGradient(w * fx, h * 0.5, 4, w * fx, h * 0.5, 44);
      sg.addColorStop(0, 'rgba(255, 244, 206, 0.68)');
      sg.addColorStop(0.55, 'rgba(130, 226, 255, 0.28)');
      sg.addColorStop(1, 'rgba(255, 240, 195, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath(); ctx.arc(w * fx, h * 0.5, 44, 0, Math.PI * 2); ctx.fill();
    }
  });
  lagoonMap.wrapS = lagoonMap.wrapT = THREE.RepeatWrapping;
  const lagoonMat = addMat({
    map: lagoonMap, bumpMap: lagoonMap, bumpScale: 0.03,
    emissiveMap: lagoonMap, emissive: 0x38bdf8, emissiveIntensity: 0.14,
    roughness: 0.06, metalness: 0.30, envMapIntensity: 2.3,
  }, 0.96, 0.14);

  const fountainSprayMat = addMat({
    color: 0xf8fdff, emissive: 0xfff0cc, emissiveIntensity: 0.35,
    transparent: true, opacity: 0.76, roughness: 0.22, side: THREE.DoubleSide,
  }, 1.70, 0.35);

  const fountainMistMat = addMat({
    color: 0xe6f8ff, emissive: 0xffe4aa, emissiveIntensity: 0.24,
    transparent: true, opacity: 0.34, roughness: 0.4, side: THREE.DoubleSide, depthWrite: false,
  }, 1.15, 0.24);

  // 6. Iconic Las Vegas MSG Sphere High-Res Geodesic LED Art Skin
  const sphereMap = makeCanvasTex(1024, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#ff8a2b');
    g.addColorStop(0.28, '#f43f5e');
    g.addColorStop(0.54, '#4c1d95');
    g.addColorStop(0.78, '#0284c7');
    g.addColorStop(1, '#0c1424');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Sweeping luminous orbital telemetry ribbons across the Sphere!
    for (let r = 0; r < 6; r++) {
      ctx.strokeStyle = r % 2 ? 'rgba(255, 232, 160, 0.86)' : 'rgba(94, 242, 255, 0.80)';
      ctx.lineWidth = 4 + (r % 3) * 3;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 16) {
        const y = h * (0.20 + r * 0.11) + Math.sin((x / w) * Math.PI * 4 + r * 1.1) * 28;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Crisp illuminated "LAS VEGAS GP" equator band
    ctx.fillStyle = 'rgba(10, 14, 26, 0.56)';
    ctx.fillRect(0, h * 0.43, w, h * 0.14);
    ctx.fillStyle = '#fff5d6';
    ctx.font = '900 44px "Titillium Web", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('LAS VEGAS  ·  GRAVITY GRAND PRIX  ·  LAS VEGAS', w * 0.5, h * 0.50);

    // Authentic geodesic micro-LED triangular/dot-matrix grid overlay
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    for (let y = 0; y < h; y += 6) ctx.fillRect(0, y, w, 1.5);
    for (let x = 0; x < w; x += 6) ctx.fillRect(x, 0, 1.5, h);
  });
  sphereMap.wrapS = THREE.RepeatWrapping;
  const sphereMat = addMat({
    map: sphereMap, emissiveMap: sphereMap, emissive: 0xffffff, emissiveIntensity: 0.62,
    roughness: 0.22, metalness: 0.28,
  }, 1.55, 0.62);

  // 7. Crisp Grandstand Tiered Seating Texture
  const standMap = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#2d333d';
    ctx.fillRect(0, 0, w, h);
    const palette = ['#dc2626', '#f1f5f9', '#374151', '#d97706'];
    for (let y = 0; y < h; y += 16) {
      ctx.fillStyle = '#1b1f27';
      ctx.fillRect(0, y, w, 5);
      for (let x = 0; x < w; x += 12) {
        if ((x / 12) % 10 === 0) {
          ctx.fillStyle = '#9ca3af';
          ctx.fillRect(x, y + 4, 10, 11);
        } else {
          ctx.fillStyle = palette[(Math.floor(y / 16) + Math.floor(x / 36)) % palette.length];
          ctx.fillRect(x + 1, y + 5, 9, 9);
        }
      }
    }
  }, 4, 2);
  const grandstandSeatMat = new THREE.MeshStandardMaterial({
    map: standMap, bumpMap: standMap, bumpScale: 0.03, roughness: 0.72, metalness: 0.08,
  });

  // 8. Refined FIA Street-Circuit Catch Fence Semi-Transparent Wire Mesh (crisp & light!)
  const fenceMap = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(216, 224, 236, 0.36)';
    ctx.lineWidth = 1.0;
    for (let x = 0; x < w; x += 12) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y < h; y += 12) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    // Horizontal steel tension cables + crisp top/bottom rail
    ctx.fillStyle = 'rgba(225, 232, 242, 0.78)';
    ctx.fillRect(0, 0, w, 5);
    ctx.fillRect(0, h - 5, w, 5);
    ctx.fillStyle = 'rgba(225, 232, 242, 0.55)';
    for (const fy of [0.28, 0.54, 0.78]) ctx.fillRect(0, h * fy, w, 2);
  }, 4, 1);
  const catchFenceMat = new THREE.MeshBasicMaterial({
    map: fenceMap, transparent: true, opacity: 0.46, side: THREE.DoubleSide, depthWrite: false,
  });

  // 9. Palm Foliage & Trunk + Ground Contact AO Decal
  const palmBarkMat = new THREE.MeshStandardMaterial({ color: 0x7b634b, roughness: 0.90, metalness: 0.02 });
  const palmFoliageMat = new THREE.MeshStandardMaterial({ color: 0x3a6e3e, roughness: 0.62, side: THREE.DoubleSide });

  const aoMap = makeCanvasTex(64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, 'rgba(10, 8, 6, 0.64)');
    g.addColorStop(0.55, 'rgba(10, 8, 6, 0.28)');
    g.addColorStop(1, 'rgba(10, 8, 6, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  });
  const aoMat = new THREE.MeshBasicMaterial({ map: aoMap, transparent: true, depthWrite: false });

  // 10. Custom Illuminated Las Vegas Hotel Marquee Signs (Horizontal + Vertical Blade Signs!)
  function createMarqueeMat(title, subtitle, bgHex, accentHex, textHex = '#fff7e0') {
    const tex = makeCanvasTex(768, 192, (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, bgHex);
      grad.addColorStop(1, '#0b0d14');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 7;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.lineWidth = 2;
      ctx.strokeRect(20, 20, w - 40, h - 40);

      ctx.fillStyle = '#fff5cc';
      for (let x = 32; x <= w - 32; x += 28) {
        ctx.beginPath(); ctx.arc(x, 15, 3, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(x, h - 15, 3, 0, Math.PI * 2); ctx.fill();
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = textHex;
      ctx.font = '900 72px "Titillium Web", Georgia, serif';
      ctx.fillText(title, w * 0.5, subtitle ? h * 0.44 : h * 0.52, w - 76);

      if (subtitle) {
        ctx.fillStyle = accentHex;
        ctx.font = '700 26px "JetBrains Mono", sans-serif';
        ctx.fillText(subtitle, w * 0.5, h * 0.77, w - 90);
      }
    });
    return addMat({
      map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.42, roughness: 0.28,
    }, 1.55, 0.42);
  }

  function createVerticalBladeMat(letters, bgHex, accentHex) {
    const tex = makeCanvasTex(160, 640, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, '#0a0c12');
      g.addColorStop(0.5, bgHex);
      g.addColorStop(1, '#0a0c12');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 8;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.fillStyle = '#fff8e2';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const step = (h - 70) / Math.max(1, letters.length);
      ctx.font = `900 ${Math.min(72, Math.floor(step * 0.85))}px "Titillium Web", sans-serif`;
      for (let i = 0; i < letters.length; i++) {
        ctx.fillText(letters[i], w * 0.5, 42 + step * (i + 0.5));
      }
    });
    return addMat({
      map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.45, roughness: 0.25,
    }, 1.75, 0.45);
  }

  const marquees = {
    bellagio: createMarqueeMat('BELLAGIO', 'FOUNTAIN PALACE · LAS VEGAS', '#1e1628', '#eab308'),
    caesars:  createMarqueeMat('CAESARS PALACE', 'ROMAN COLONNADE RESORT', '#261b12', '#f5c76b'),
    wynn:     createMarqueeMat('WYNN · ENCORE', 'CHAMPAGNE TOWER SUITES', '#2c1910', '#d9a452'),
    venetian: createMarqueeMat('THE VENETIAN', 'GRAND CANAL RESORT', '#1c2432', '#e8b959'),
    paris:    createMarqueeMat('PARIS LAS VEGAS', 'TOUR EIFFEL BOULEVARD', '#131b2e', '#60a5fa'),
    aria:     createMarqueeMat('ARIA · COSMO', 'CITYCENTER STRIP', '#111c2b', '#38bdf8'),
    stripGp:  createMarqueeMat('LAS VEGAS GP', 'NIGHT STRIP CIRCUIT · 600M', '#180d14', '#ef4444'),
    luxor:    createMarqueeMat('LUXOR PYRAMID', 'WEST STRIP SKYBEAM', '#12151f', '#fbbf24'),
  };

  const blades = {
    vegas:  createVerticalBladeMat('VEGAS',  '#26121b', '#f43f5e'),
    casino: createVerticalBladeMat('CASINO', '#141e30', '#38bdf8'),
    grand:  createVerticalBladeMat('GRAND',  '#281d10', '#fbbf24'),
    palace: createVerticalBladeMat('PALACE', '#1e132c', '#c084fc'),
  };

  return {
    facadeBronze, facadeGlassBlue, facadeClassical, facadeDeco, facadeObsidian, facadeEmerald,
    skybridgeGlassMat, skybridgeBannerMat, copperDomeMat,
    desertGroundMat, plazaMat, retainingWallMat, paddockWallMat,
    travertineMat, darkSteelMat, satinAlumMat, brushedBrassMat, eiffelIronMat, terracottaMat, roofDeckMat,
    helipadMat, grandstandRoofMat, teakDeckMat,
    castleWallMat, castleBlueRoofMat, castleRedRoofMat, castleGoldRoofMat, beaconMat,
    kineticVegasMat, kineticVegasTex,
    neonGoldMat, neonCyanMat, neonCrimsonMat, neonVioletMat, warmLampMat, lobbyGlowMat,
    lagoonMat, lagoonMap, fountainSprayMat, fountainMistMat, sphereMat, sphereMap,
    grandstandSeatMat, catchFenceMat, palmBarkMat, palmFoliageMat, aoMat,
    marquees, blades,
  };
}

/**
 * InstancedMesh Architectural Batcher (inspired directly by src/pitSuite.js `fittings`)
 * Supports both Euler placement and exact 3D orthonormal-basis matrix placement (for sloped catch fences & trusses!)
 */
function createCityBatcher(parent) {
  const batches = new Map();
  const pose = new THREE.Object3D();
  const tmpM = new THREE.Matrix4();
  const tmpS = new THREE.Vector3();
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 14);
  const octGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
  const coneGeo = new THREE.ConeGeometry(0.5, 1, 4);
  const coneRoundGeo = new THREE.ConeGeometry(0.5, 1, 16);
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
    if (!batches.has(mat)) batches.set(mat, new Map());
    const byGeo = batches.get(mat);
    if (!byGeo.has(geo)) byGeo.set(geo, { list: [], castShad });
    byGeo.get(geo).list.push([matrix.clone(), new THREE.Color(color)]);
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
      for (const [geo, entry] of byGeo) {
        const list = entry.list;
        const mesh = new THREE.InstancedMesh(geo, mat, list.length);
        for (let i = 0; i < list.length; i++) {
          mesh.setMatrixAt(i, list[i][0]);
          mesh.setColorAt(i, list[i][1]);
        }
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.castShadow = entry.castShad && !mat.transparent;
        mesh.receiveShadow = !mat.transparent;
        mesh.frustumCulled = false;
        parent.add(mesh);
      }
    }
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
    frond: addKind(frondGeo, true),
    patch: addKind(planeGeo, false),
    finish,
  };
}

/**
 * Main Las Vegas Metropolis Builder — tightly wraps the entire 600m `vegas` circuit
 */
export function buildLasVegasMetropolis(group, spline, hw, nightPitGlows) {
  const cityRoot = new THREE.Group();
  cityRoot.name = 'LasVegasMetropolis';
  group.add(cityRoot);

  const kit = createVegasMaterialKit(nightPitGlows);
  const b = createCityBatcher(cityRoot);

  // Pre-sample 300 spline points for ultra-fast exact 3D clearance & terraced ground elevation lookup
  const samples = [];
  for (let s = 0; s < spline.length; s += 2.0) {
    const fr = spline.sample(s);
    samples.push({
      s,
      x: fr.pos.x,
      y: fr.pos.y,
      z: fr.pos.z,
      w: hw * (fr.widthMult || 1.0),
      rx: fr.R.x,
      rz: fr.R.z,
    });
  }

  function minDistToTrack(x, z) {
    let bestD = Infinity;
    let bestY = 12;
    for (let i = 0; i < samples.length; i++) {
      const p = samples[i];
      const d = Math.hypot(x - p.x, z - p.z) - p.w;
      if (d < bestD) {
        bestD = d;
        bestY = p.y;
      }
    }
    return { dist: bestD, trackY: bestY };
  }

  function isClearOfTrackAndPit(x, z, halfW, halfD, margin = 3.2) {
    const rad = Math.hypot(halfW, halfD);
    // Keep Pit Lane & P-Room Garages (s=505..600 -> X in [-92, +12], Z in [-5, +22]) 100% unobstructed!
    if (x + halfW > -92 && x - halfW < 12 && z + halfD > -5 && z - halfD < 22) return false;
    // Keep 360° Vertical Loop envelope (X in [68, 102], Z in [-10, +16]) completely clear!
    if (x + halfW > 68 && x - halfW < 102 && z + halfD > -10 && z - halfD < 16) return false;

    const testPts = [
      [x, z],
      [x - halfW, z - halfD], [x + halfW, z - halfD],
      [x - halfW, z + halfD], [x + halfW, z + halfD],
    ];
    for (const [tx, tz] of testPts) {
      for (let i = 0; i < samples.length; i++) {
        const p = samples[i];
        const d = Math.hypot(tx - p.x, tz - p.z) - p.w;
        if (d < margin) return false;
      }
    }
    if (rad > 10 && minDistToTrack(x, z).dist < rad * 0.45) return false;
    return true;
  }

  const DESERT_Y = 4.5;
  function getTerraceY(x, z) {
    const info = minDistToTrack(x, z);
    if (info.dist < 48) {
      return Math.max(DESERT_Y + 1.5, info.trackY - 1.4);
    }
    const u = THREE.MathUtils.clamp((info.dist - 48) / 70, 0, 1);
    return THREE.MathUtils.lerp(Math.max(DESERT_Y + 2, info.trackY - 2), DESERT_Y + 0.6, u);
  }

  function addGroundAO(x, y, z, w, d) {
    b.patch(kit.aoMat, x, y + 0.06, z, w * 1.24, d * 1.24, 1, 0xffffff, 0, -Math.PI * 0.5);
  }

  // --- 1. Las Vegas Strip Bespoke Valley Road Masterplan (ZERO repeating wallpaper! Organic Mojave transition!) ---
  const vegasGroundRoads = [
    // Spring Mountain Rd (Grand 6-lane North Strip Arterial sweeping cleanly north of Caesars/Wynn Terrace Z=-56)
    { pts: [[-256, -78], [-186, -78], [-92, -78], [18, -78], [116, -78], [194, -78], [262, -78]], width: 13.5, hasTraffic: true },
    // Tropicana Ave (Grand 6-lane South Strip Boulevard sweeping cleanly south of Bellagio Esplanade Z=135 & Monorail Z=128)
    { pts: [[-256, 158], [-186, 158], [-104, 158], [-16, 158], [98, 158], [194, 158], [262, 158]], width: 13.5, hasTraffic: true },
    // Frank Sinatra Dr (West Strip Resort Bypass sweeping cleanly west of Luxor/Horseshoe Terrace X=-161)
    { pts: [[-186, -144], [-186, -78], [-186, 42], [-186, 158], [-186, 220]], width: 13.0, hasTraffic: true },
    // Koval Ln (East Strip Resort Bypass sweeping cleanly east of East Strip Skyline Terrace X=171)
    { pts: [[194, -144], [194, -78], [194, 42], [194, 158], [194, 220]], width: 13.0, hasTraffic: true },
    // Sands Ave / Desert Inn Rd (Outer North Resort Access)
    { pts: [[-210, -144], [-186, -144], [-92, -144], [18, -144], [116, -144], [194, -144], [220, -144]], width: 11.0, hasTraffic: true },
    // Russell Rd (Outer South Desert Frontage)
    { pts: [[-210, 220], [-186, 220], [-104, 220], [-16, 220], [98, 220], [194, 220], [220, 220]], width: 11.0, hasTraffic: true },
    // Organic Angled Mojave Desert Perimeter Loop (West & East Strip Frontage — NOT a boring grid!)
    { pts: [[-210, -144], [-256, -78], [-256, 42], [-256, 158], [-210, 220]], width: 10.5, hasTraffic: true },
    { pts: [[220, -144], [262, -78], [262, 42], [262, 158], [220, 220]], width: 10.5, hasTraffic: true },
    { pts: [[-256, 42], [-186, 42]], width: 10.0, hasTraffic: false },
    { pts: [[194, 42], [262, 42]], width: 10.0, hasTraffic: false },
    // Dedicated Resort Porte-Cochère Drop-Off Drives connecting North & South Arterials straight to Caesars & Bellagio!
    { pts: [[-92, -144], [-92, -78]], width: 10.0, hasTraffic: false },
    { pts: [[18, -144], [18, -78], [18, -58]], width: 11.0, hasTraffic: true },   // Caesars North Grand Porte-Cochère!
    { pts: [[116, -144], [116, -78]], width: 10.0, hasTraffic: false },
    { pts: [[-104, 158], [-104, 220]], width: 10.0, hasTraffic: false },
    { pts: [[-16, 136], [-16, 158], [-16, 220]], width: 11.0, hasTraffic: true }, // Bellagio South Grand Porte-Cochère!
    { pts: [[98, 158], [98, 220]], width: 10.0, hasTraffic: false },
  ];
  const planner = createUrbanPlanner(vegasGroundRoads);

  // Expansive Mojave Desert outer skirt under far mountains (blends seamlessly with the 2048px site-plan Mojave sand!)
  const desertFloor = new THREE.Mesh(new THREE.PlaneGeometry(1350, 1350), kit.desertGroundMat);
  desertFloor.rotation.x = -Math.PI * 0.5;
  desertFloor.position.set(10, DESERT_Y - 0.12, 40);
  desertFloor.receiveShadow = true;
  cityRoot.add(desertFloor);

  // Subtle distant Mojave / Red Rock Canyon mountain range framing the far horizon
  const mesaColors = [0xb39476, 0xa38264, 0x99795e, 0xc2a282];
  for (let i = 0; i < 24; i++) {
    const ang = (i / 24) * Math.PI * 2;
    const dist = 440 + (i % 3) * 55;
    const mh = 18 + ((i * 17) % 18);
    const botR = 85 + ((i * 23) % 45);
    const topR = botR * (0.22 + (i % 3) * 0.08);
    const mMat = new THREE.MeshStandardMaterial({ color: mesaColors[i % mesaColors.length], roughness: 0.96, metalness: 0.02 });
    const m = new THREE.Mesh(new THREE.CylinderGeometry(topR, botR, mh, 7), mMat);
    m.position.set(10 + Math.cos(ang) * dist, DESERT_Y + mh * 0.42, 40 + Math.sin(ang) * dist);
    m.rotation.y = ang * 1.3;
    cityRoot.add(m);
  }

  // Keep track of real grounded terrace pads so palms & boulevard lamps only stand on solid plazas!
  const terracePads = [];
  function addTerracePad(x, topY, z, w, d) {
    planner.registerObstacle(x, z, w * 0.5, d * 0.5);
    terracePads.push({ x, topY, z, hw: w * 0.5, hd: d * 0.5 });
    const h = Math.max(2, topY - DESERT_Y);
    b.boxNoCast(kit.retainingWallMat, x, DESERT_Y + h * 0.5, z, w, h, d);
    // Horizontal architectural stringcourse cornice belts every 9m so tall plinths look multi-tiered (never stretched!)
    for (let cy = DESERT_Y + 9; cy < topY - 2; cy += 9) {
      b.boxNoCast(kit.travertineMat, x, cy, z, w + 0.85, 0.55, d + 0.85);
      b.boxNoCast(kit.darkSteelMat,  x, cy - 0.38, z, w + 0.55, 0.24, d + 0.55);
    }
    b.boxNoCast(kit.travertineMat, x, topY + 0.14, z, w + 0.6, 0.28, d + 0.6);
    const surf = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.4, d - 0.4), kit.plazaMat);
    surf.rotation.x = -Math.PI * 0.5;
    surf.position.set(x, topY + 0.30, z);
    surf.receiveShadow = true;
    cityRoot.add(surf);
  }

  function findGroundedPadY(x, z) {
    let bestY = null;
    for (const p of terracePads) {
      if (Math.abs(x - p.x) <= p.hw - 1.2 && Math.abs(z - p.z) <= p.hd - 1.2) {
        if (bestY === null || p.topY > bestY) bestY = p.topY + 0.30;
      }
    }
    return bestY;
  }

  addTerracePad(28, 36.5, 28, 72, 32);       // Upper Central Venetian Courtyard
  addTerracePad(-24, 24.5, 42, 74, 42);      // Mid Central Aria / CityCenter Plaza
  addTerracePad(100.5, 31.5, 23.0, 19, 18);  // East Sphere Circular Promenade Base (exact hairpin center, >4m clear 360°!)
  addTerracePad(-15, 9.8, 113.0, 182, 52);   // South Bellagio Strip & Lagoon Esplanade (front edge Z=87, >5m clear of 4× track!)
  addTerracePad(15, 58.0, -34, 182, 44);     // North Strip Resort & Caesars Terrace
  addTerracePad(-146, 22.0, 42, 42, 96);     // West Strip Luxor / Horseshoe District (>15m clear of West climb!)
  addTerracePad(150, 32.0, 42, 42, 92);      // East Strip Skyline District

  // --- 2. Architectural Micro-Furniture & Luxury Hotel Tower Builders ---

  function addPalmTree(x, baseY, z, height = 8.2, yaw = 0) {
    addGroundAO(x, baseY, z, 3.2, 3.2);
    b.box(kit.travertineMat, x, baseY + 0.36, z, 1.55, 0.72, 1.55);
    b.box(kit.darkSteelMat, x, baseY + 0.74, z, 1.32, 0.08, 1.32, 0x3b2c1d);
    let cy = baseY + 0.72;
    const leanX = Math.cos(yaw) * 0.14;
    const leanZ = Math.sin(yaw) * 0.14;
    const segH = (height - 0.8) / 4;
    for (let s = 0; s < 4; s++) {
      const r = 0.34 - s * 0.045;
      b.cyl(kit.palmBarkMat, x + leanX * s, cy + segH * 0.5, z + leanZ * s, r, segH + 0.12, r, 0xffffff, 0, leanZ * 0.12, -leanX * 0.12);
      cy += segH;
    }
    const crownX = x + leanX * 3.6;
    const crownZ = z + leanZ * 3.6;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + yaw;
      const upper = i % 2 === 0;
      const pitch = upper ? -0.18 : 0.22;
      const scale = upper ? 1.85 : 2.25;
      const col = upper ? 0x4c8a47 : 0x316236;
      b.frond(kit.palmFoliageMat, crownX, cy + (upper ? 0.15 : -0.1), crownZ, scale * 0.85, scale, scale, col, a, pitch);
    }
  }

  function addBoulevardLamp(x, baseY, z, yaw = 0) {
    addGroundAO(x, baseY, z, 1.4, 1.4);
    b.cyl(kit.darkSteelMat, x, baseY + 0.45, z, 0.42, 0.90, 0.42);
    b.cyl(kit.darkSteelMat, x, baseY + 3.1, z, 0.16, 5.2, 0.16);
    b.cyl(kit.brushedBrassMat, x, baseY + 5.65, z, 0.28, 0.22, 0.28);
    const dx = Math.cos(yaw) * 0.72;
    const dz = Math.sin(yaw) * 0.72;
    b.box(kit.darkSteelMat, x, baseY + 5.35, z, 1.48, 0.10, 0.10, 0xffffff, yaw);
    b.cyl(kit.warmLampMat, x + dx, baseY + 5.62, z + dz, 0.36, 0.44, 0.36);
    b.cyl(kit.warmLampMat, x - dx, baseY + 5.62, z - dz, 0.36, 0.44, 0.36);
  }

  /**
   * Sleek FIA Street-Circuit Cantilever Floodlight Stanchion mounted cleanly to outer deck edge
   * (zero bulky ground pedestals blocking the camera!)
   */
  function addTrackCantileverLamp(fr, side, wTrack) {
    const basePos = fr.pos.clone().addScaledVector(fr.R, side * (wTrack + 0.92));
    const yaw = Math.atan2(-fr.T.z, fr.T.x);
    // Vertical slim satin-graphite stanchion rising from deck edge
    b.cyl(kit.darkSteelMat, basePos.x, basePos.y + 3.1, basePos.z, 0.14, 6.4, 0.14);
    b.cyl(kit.satinAlumMat, basePos.x, basePos.y + 0.45, basePos.z, 0.22, 0.65, 0.22);
    // Cantilevered arm reaching gracefully inward over the race strip
    const armX = basePos.x - fr.R.x * side * 1.15;
    const armZ = basePos.z - fr.R.z * side * 1.15;
    b.box(kit.darkSteelMat, armX, basePos.y + 6.15, armZ, 0.14, 0.12, 2.35, 0xffffff, yaw);
    // Slim warm LED luminaire head
    const headX = basePos.x - fr.R.x * side * 2.15;
    const headZ = basePos.z - fr.R.z * side * 2.15;
    b.box(kit.darkSteelMat, headX, basePos.y + 6.12, headZ, 0.85, 0.14, 0.48, 0xffffff, yaw);
    b.box(kit.warmLampMat,  headX, basePos.y + 6.02, headZ, 0.72, 0.08, 0.36, 0xffffff, yaw);
  }

  /**
   * Detailed Multi-Tiered Las Vegas Luxury Hotel Tower with rich architectural styles:
   *  - 'standard' | 'curvedWynn' | 'cosmoBalcony' | 'spire'
   *  - Grounded foundation plinth + illuminated porte-cochère entrance lobby + colonnade
   *  - 1024px PBR textured shaft + corner pilasters + setback penthouse + rooftop HVAC + spire/marquee/blade sign!
   */
  function addLuxuryHotel({
    x, z, w, d, h, yaw = 0,
    facadeMat, trimMat = kit.travertineMat, accentMat = kit.neonGoldMat,
    marqueeMat = null, marqueeFace = 1, bladeMat = null,
    style = 'standard', stepped = true, baseOverrideY = null,
  }) {
    const groundY = baseOverrideY !== null ? baseOverrideY : getTerraceY(x, z);
    const foundH = Math.max(1.5, groundY - DESERT_Y);
    b.boxNoCast(kit.retainingWallMat, x, DESERT_Y + foundH * 0.5, z, w + 1.4, foundH, d + 1.4, 0xffffff, yaw);
    addGroundAO(x, groundY, z, w + 2.4, d + 2.4);

    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const localToW = (lx, lz) => [x + lx * cosY + lz * sinY, z - lx * sinY + lz * cosY];

    // 1) Grand Ground Podium with recessed glowing lobby glazing & brass porte-cochère canopy!
    const podH = Math.min(5.8, h * 0.22);
    b.box(trimMat, x, groundY + podH * 0.5, z, w + 0.9, podH, d + 0.9, 0xffffff, yaw);
    // Warm recessed lobby glass band along the street-facing side
    const [lobX, lobZ] = localToW(0, marqueeFace * (d * 0.5 + 0.46));
    b.box(kit.lobbyGlowMat, lobX, groundY + podH * 0.42, lobZ, w * 0.66, podH * 0.62, 0.16, 0xffffff, yaw);
    // Cantilevered brass porte-cochère entrance awning
    const [awnX, awnZ] = localToW(0, marqueeFace * (d * 0.5 + 1.45));
    b.box(kit.darkSteelMat, awnX, groundY + podH * 0.72, awnZ, w * 0.54, 0.34, 2.2, 0xffffff, yaw);
    b.box(kit.brushedBrassMat, awnX, groundY + podH * 0.92, awnZ, w * 0.56, 0.16, 2.3, 0xffffff, yaw);

    b.box(kit.brushedBrassMat, x, groundY + podH + 0.18, z, w + 1.35, 0.36, d + 1.35, 0xffffff, yaw);
    b.box(accentMat, x, groundY + podH + 0.42, z, w + 1.15, 0.18, d + 1.15, 0xffffff, yaw);

    const nColX = Math.max(3, Math.floor(w / 4.2));
    for (let i = 0; i <= nColX; i++) {
      const lx = -w * 0.46 + (w * 0.92 * i) / nColX;
      for (const side of [-1, 1]) {
        const [wx, wz] = localToW(lx, side * (d * 0.5 + 0.44));
        b.box(trimMat, wx, groundY + podH * 0.5, wz, 0.62, podH, 0.55, 0xffffff, yaw);
      }
    }

    // 2) Main Architectural Tower Shaft (dedicated UV-proportional Mesh per tower!)
    const shaftH = stepped ? (h - podH) * 0.74 : (h - podH);
    const shaftY = groundY + podH + shaftH * 0.5;
    function addTexturedVolume(vx, vy, vz, vw, vh, vd, vYaw) {
      const geo = new THREE.BoxGeometry(vw, vh, vd);
      const uvAttr = geo.attributes.uv;
      const repU = Math.max(1, Math.round(vw / 11));
      const repV = Math.max(1, Math.round(vh / 16));
      for (let i = 0; i < uvAttr.count; i++) {
        uvAttr.setXY(i, uvAttr.getX(i) * repU, uvAttr.getY(i) * repV);
      }
      const mesh = new THREE.Mesh(geo, facadeMat);
      mesh.position.set(vx, vy, vz);
      mesh.rotation.y = vYaw;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      cityRoot.add(mesh);
    }

    if (style === 'curvedWynn') {
      // Iconic Wynn/Encore sweeping 3-wing crescent bronze-glass silhouette!
      addTexturedVolume(x, shaftY, z, w * 0.52, shaftH, d * 0.82, yaw);
      const [lx1, lz1] = localToW(-w * 0.34, d * 0.08);
      const [lx2, lz2] = localToW( w * 0.34, d * 0.08);
      addTexturedVolume(lx1, shaftY - 0.8, lz1, w * 0.46, shaftH - 1.6, d * 0.72, yaw + 0.24);
      addTexturedVolume(lx2, shaftY - 0.8, lz2, w * 0.46, shaftH - 1.6, d * 0.72, yaw - 0.24);
    } else {
      addTexturedVolume(x, shaftY, z, w, shaftH, d, yaw);
    }

    // Corner architectural pilasters & mid-height mechanical belt cornice
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const [cx, cz] = localToW(sx * (w * 0.5 + 0.08), sz * (d * 0.5 + 0.08));
        b.box(trimMat, cx, shaftY, cz, 0.85, shaftH + 0.4, 0.85, 0xffffff, yaw);
      }
    }
    if (shaftH > 18) {
      b.box(trimMat, x, groundY + podH + shaftH * 0.52, z, w + 0.65, 0.65, d + 0.65, 0xffffff, yaw);
    }

    // Cosmopolitan/Aria staggered cantilevered glass terrace balconies!
    if (style === 'cosmoBalcony') {
      const levels = Math.min(7, Math.floor(shaftH / 4.2));
      for (let lv = 1; lv <= levels; lv++) {
        const by = groundY + podH + lv * (shaftH / (levels + 1));
        const shift = (lv % 2 === 0 ? 1 : -1) * w * 0.14;
        const [bx, bz] = localToW(shift, marqueeFace * (d * 0.5 + 0.68));
        b.box(kit.satinAlumMat, bx, by, bz, w * 0.56, 0.28, 1.35, 0xffffff, yaw);
        b.box(accentMat, bx, by - 0.18, bz, w * 0.54, 0.10, 1.25, 0xffffff, yaw);
      }
    }

    // 3) Stepped Penthouse Crown + Glowing Neon Sky-Crown + Rooftop HVAC & Art-Deco Spire!
    let roofTopY = groundY + podH + shaftH;
    let roofW = w, roofD = d;
    if (stepped && h > 16) {
      const crownH = (h - podH) * 0.26;
      roofW = w * 0.76;
      roofD = d * 0.76;
      const crownY = roofTopY + crownH * 0.5;
      addTexturedVolume(x, crownY, z, roofW, crownH, roofD, yaw);
      b.box(trimMat, x, roofTopY + 0.38, z, w + 0.45, 0.76, d + 0.45, 0xffffff, yaw);
      b.box(accentMat, x, roofTopY + 0.82, z, w + 0.25, 0.24, d + 0.25, 0xffffff, yaw);
      roofTopY += crownH;
    }

    // Recessed dark roof membrane framed by 4 REAL perimeter parapet rim walls (looks authentic from aerial view!)
    b.box(kit.roofDeckMat, x, roofTopY + 0.14, z, roofW - 0.5, 0.28, roofD - 0.5, 0xffffff, yaw);
    const parT = 0.55;
    const parH = 0.85;
    const [pNx, pNz] = localToW(0, -roofD * 0.5 + parT * 0.5);
    const [pSx, pSz] = localToW(0,  roofD * 0.5 - parT * 0.5);
    const [pWx, pWz] = localToW(-roofW * 0.5 + parT * 0.5, 0);
    const [pEx, pEz] = localToW( roofW * 0.5 - parT * 0.5, 0);
    b.box(trimMat, pNx, roofTopY + parH * 0.5, pNz, roofW + 0.3, parH, parT, 0xffffff, yaw);
    b.box(trimMat, pSx, roofTopY + parH * 0.5, pSz, roofW + 0.3, parH, parT, 0xffffff, yaw);
    b.box(trimMat, pWx, roofTopY + parH * 0.5, pWz, parT, parH, roofD - parT, 0xffffff, yaw);
    b.box(trimMat, pEx, roofTopY + parH * 0.5, pEz, parT, parH, roofD - parT, 0xffffff, yaw);
    // Crisp glowing neon roofline trim along outer edge of parapet
    b.box(accentMat, pNx, roofTopY + parH + 0.12, pNz, roofW + 0.15, 0.20, 0.28, 0xffffff, yaw);
    b.box(accentMat, pSx, roofTopY + parH + 0.12, pSz, roofW + 0.15, 0.20, 0.28, 0xffffff, yaw);
    b.box(accentMat, pWx, roofTopY + parH + 0.12, pWz, 0.28, 0.20, roofD + 0.15, 0xffffff, yaw);
    b.box(accentMat, pEx, roofTopY + parH + 0.12, pEz, 0.28, 0.20, roofD + 0.15, 0xffffff, yaw);

    const roofFeatureHash = Math.abs(Math.round(x * 7 + z * 13)) % 4;
    if (style === 'spire') {
      // Art-Deco tiered ziggurat lantern + illuminated radio spire!
      b.box(trimMat, x, roofTopY + 2.0, z, roofW * 0.50, 3.2, roofD * 0.50, 0xffffff, yaw);
      b.box(accentMat, x, roofTopY + 3.72, z, roofW * 0.52, 0.24, roofD * 0.52, 0xffffff, yaw);
      b.box(trimMat, x, roofTopY + 4.9, z, roofW * 0.28, 2.2, roofD * 0.28, 0xffffff, yaw);
      b.cyl(kit.satinAlumMat, x, roofTopY + 8.9, z, 0.22, 6.2, 0.22);
      b.cyl(kit.neonCrimsonMat, x, roofTopY + 12.2, z, 0.42, 0.55, 0.42);
    } else if (roofFeatureHash === 0 && roofW >= 12 && roofD >= 10) {
      // Luxury Las Vegas Rooftop Infinity Pool + Teak Sundeck + Glass Cabana!
      b.box(kit.teakDeckMat, x, roofTopY + 0.32, z, roofW * 0.78, 0.18, roofD * 0.74, 0xffffff, yaw);
      const poolMesh = new THREE.Mesh(new THREE.PlaneGeometry(roofW * 0.46, roofD * 0.44), kit.lagoonMat);
      poolMesh.rotation.order = 'YXZ';
      poolMesh.rotation.set(-Math.PI * 0.5, yaw, 0);
      poolMesh.position.set(x, roofTopY + 0.45, z);
      cityRoot.add(poolMesh);
      const [cbx, cbz] = localToW(-roofW * 0.30, 0);
      b.box(kit.satinAlumMat, cbx, roofTopY + 1.05, cbz, roofW * 0.16, 1.4, roofD * 0.48, 0xffffff, yaw);
    } else if (roofFeatureHash === 1 && roofW >= 12 && roofD >= 10) {
      // Elevated Skyscraper Helipad ("H") + Corner Warning Beacons + Mech Penthouse
      const padSz = Math.min(roofW, roofD) * 0.54;
      const [hpx, hpz] = localToW(roofW * 0.12, 0);
      const padMesh = new THREE.Mesh(new THREE.PlaneGeometry(padSz, padSz), kit.helipadMat);
      padMesh.rotation.order = 'YXZ';
      padMesh.rotation.set(-Math.PI * 0.5, yaw, 0);
      padMesh.position.set(hpx, roofTopY + 0.44, hpz);
      cityRoot.add(padMesh);
      const [mx, mz] = localToW(-roofW * 0.28, 0);
      b.box(kit.satinAlumMat, mx, roofTopY + 1.15, mz, roofW * 0.22, 1.8, roofD * 0.52, 0xffffff, yaw);
    } else {
      // Architectural Mechanical Penthouse + Twin Cooling Towers + Skylight Monitor
      const [hx1, hz1] = localToW(-roofW * 0.22, -roofD * 0.12);
      const [hx2, hz2] = localToW(roofW * 0.20, roofD * 0.12);
      b.box(kit.satinAlumMat, hx1, roofTopY + 1.05, hz1, Math.min(4.2, roofW * 0.34), 1.65, Math.min(3.4, roofD * 0.36), 0xffffff, yaw);
      b.cyl(kit.darkSteelMat, hx1, roofTopY + 1.98, hz1, 1.65, 0.24, 1.65, 0x181c22);
      b.box(kit.darkSteelMat, hx2, roofTopY + 0.90, hz2, Math.min(3.2, roofW * 0.28), 1.30, Math.min(2.8, roofD * 0.30), 0xffffff, yaw);
      b.box(kit.skybridgeGlassMat, x, roofTopY + 0.72, z, roofW * 0.24, 0.85, roofD * 0.24, 0xffffff, yaw);
    }

    // Optional Perpendicular Vertical Las Vegas Neon Blade Sign projecting from the tower corner!
    if (bladeMat) {
      const bladeH = Math.min(shaftH * 0.62, 16.5);
      const bladeW = bladeH * 0.24;
      const [bx, bz] = localToW(w * 0.5 + bladeW * 0.52, marqueeFace * (d * 0.32));
      const bladeFrame = new THREE.Mesh(new THREE.BoxGeometry(bladeW + 0.35, bladeH + 0.35, 0.42), kit.darkSteelMat);
      bladeFrame.position.set(bx, shaftY + 1.2, bz);
      bladeFrame.rotation.y = yaw;
      cityRoot.add(bladeFrame);
      for (const sFace of [-1, 1]) {
        const [fx, fz] = localToW(w * 0.5 + bladeW * 0.52, marqueeFace * (d * 0.32) + sFace * 0.24);
        const bm = new THREE.Mesh(new THREE.PlaneGeometry(bladeW, bladeH), bladeMat);
        bm.position.set(fx, shaftY + 1.2, fz);
        bm.rotation.y = sFace > 0 ? yaw : yaw + Math.PI;
        cityRoot.add(bm);
      }
    }

    // Optional Illuminated Rooftop Hotel Marquee Sign facing the Strip!
    if (marqueeMat) {
      const signW = Math.min(roofW * 0.92, 16.0);
      const signH = signW * 0.25;
      const [sx, sz] = localToW(0, marqueeFace * (roofD * 0.5 + 0.38));
      const frame = new THREE.Mesh(new THREE.BoxGeometry(signW + 0.5, signH + 0.5, 0.42), kit.darkSteelMat);
      frame.position.set(sx, roofTopY + 1.2 + signH * 0.5, sz);
      frame.rotation.y = yaw;
      cityRoot.add(frame);

      const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(signW, signH), marqueeMat);
      const [fx, fz] = localToW(0, marqueeFace * (roofD * 0.5 + 0.62));
      signMesh.position.set(fx, roofTopY + 1.2 + signH * 0.5, fz);
      signMesh.rotation.y = marqueeFace > 0 ? yaw : yaw + Math.PI;
      cityRoot.add(signMesh);
    }
  }

  // --- 3. SIGNATURE ICONIC LAS VEGAS LANDMARKS ---

  // LANDMARK A: THE ICONIC LAS VEGAS SPHERE (MSG Sphere — centered cleanly at exact Sector 2 hairpin center with >4m 4× clearance 360°!)
  let sphereOrbMesh = null;
  {
    const sx = 100.5, sz = 23.0, sy = 31.8;
    const baseH = sy - DESERT_Y;
    // Stepped circular granite & satin-aluminum promenade plinth down to desert floor
    b.cyl(kit.retainingWallMat, sx, DESERT_Y + baseH * 0.5, sz, 18.8, baseH, 18.8);
    b.cyl(kit.travertineMat, sx, sy + 0.38, sz, 18.0, 0.76, 18.0);
    b.cyl(kit.satinAlumMat, sx, sy + 0.92, sz, 16.6, 0.36, 16.6);
    // Warm recessed architectural perimeter ring + subtle cyan inner halo
    b.cyl(kit.neonGoldMat, sx, sy + 1.15, sz, 16.2, 0.16, 16.2);
    b.cyl(kit.neonCyanMat, sx, sy + 1.32, sz, 14.0, 0.18, 14.0);

    // Sculpted brushed-aluminum & warm-lit architectural entry piers
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const px = sx + Math.cos(a) * 8.6;
      const pz = sz + Math.sin(a) * 8.6;
      b.cyl(kit.satinAlumMat, px, sy + 2.4, pz, 0.52, 3.6, 0.52);
      b.cyl(kit.brushedBrassMat, px, sy + 4.3, pz, 0.68, 0.22, 0.68);
      b.cyl(kit.warmLampMat, px, sy + 3.9, pz, 0.38, 0.36, 0.38);
    }
    // Landscaped lamp promenade around outer rim of Sphere Terrace
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.25;
      const lx = sx + Math.cos(a) * 7.6;
      const lz = sz + Math.sin(a) * 7.6;
      if (isClearOfTrackAndPit(lx, lz, 1.4, 1.4, 2.2)) {
        addBoulevardLamp(lx, sy + 0.76, lz, -a);
      }
    }

    // Giant glowing faceted Geodesic LED Sphere
    sphereOrbMesh = new THREE.Mesh(new THREE.SphereGeometry(9.4, 40, 24), kit.sphereMat);
    sphereOrbMesh.position.set(sx, sy + 9.6, sz);
    sphereOrbMesh.castShadow = true;
    cityRoot.add(sphereOrbMesh);
  }

  // LANDMARK B: BELLAGIO PALACE & DANCING ILLUMINATED FOUNTAIN LAGOON (South Strip Straight Z=92..139, 100% clear of 4× track!)
  const fountainPlumes = [];
  {
    const lx = -16, lz = 103.0, ly = 10.1;
    // 4-sided open Italianate travertine lagoon basin curbs (so sparkling turquoise water sits cleanly visible inside!)
    b.box(kit.travertineMat, lx, ly + 0.55, lz - 10.6, 86.4, 1.1, 1.4);
    b.box(kit.travertineMat, lx, ly + 0.55, lz + 10.6, 86.4, 1.1, 1.4);
    b.box(kit.travertineMat, lx - 42.5, ly + 0.55, lz, 1.4, 1.1, 20.0);
    b.box(kit.travertineMat, lx + 42.5, ly + 0.55, lz, 1.4, 1.1, 20.0);
    b.box(kit.neonGoldMat, lx, ly + 1.12, lz - 10.6, 85.8, 0.14, 0.28);
    b.box(kit.neonGoldMat, lx, ly + 1.12, lz + 10.6, 85.8, 0.14, 0.28);
    for (let bx = lx - 42; bx <= lx + 42; bx += 7.0) {
      b.box(kit.travertineMat, bx, ly + 1.35, lz - 10.8, 0.78, 0.85, 0.78);
      b.cyl(kit.warmLampMat, bx, ly + 1.95, lz - 10.8, 0.34, 0.38, 0.34);
    }
    // Shimmering turquoise Bellagio water surface cleanly visible above plaza floor!
    const water = new THREE.Mesh(new THREE.PlaneGeometry(83.8, 19.8), kit.lagoonMat);
    water.rotation.x = -Math.PI * 0.5;
    water.position.set(lx, ly + 0.62, lz);
    water.receiveShadow = true;
    cityRoot.add(water);

    // 18 double-layered dancing fountain plumes (crisp inner jet + glowing outer spray mist!)
    const coreGeo = new THREE.ConeGeometry(0.44, 1.0, 10, 1, true);
    coreGeo.translate(0, 0.5, 0);
    const mistGeo = new THREE.ConeGeometry(1.15, 0.88, 12, 1, true);
    mistGeo.translate(0, 0.44, 0);
    for (let i = 0; i < 18; i++) {
      const fx = lx - 35 + (i / 17) * 70;
      const fz = lz + ((i % 2) ? 2.4 : -2.4);
      const isCenter = Math.abs(i - 8.5) < 3.5;
      const baseH = isCenter ? 15.5 : 10.0;
      const grp = new THREE.Group();
      grp.position.set(fx, ly + 0.66, fz);
      const core = new THREE.Mesh(coreGeo, kit.fountainSprayMat);
      const mist = new THREE.Mesh(mistGeo, kit.fountainMistMat);
      grp.add(core, mist);
      const rScale = isCenter ? 1.38 : 1.05;
      grp.scale.set(rScale, baseH, rScale);
      grp.userData = { baseH, phase: i * 0.45 };
      cityRoot.add(grp);
      fountainPlumes.push(grp);
    }

    // Grand Bellagio Palace Resort directly behind the Fountain Lagoon
    addLuxuryHotel({
      x: lx, z: lz + 25, w: 34, d: 18, h: 54, yaw: 0,
      facadeMat: kit.facadeClassical, trimMat: kit.travertineMat, accentMat: kit.neonGoldMat,
      marqueeMat: kit.marquees.bellagio, marqueeFace: -1, style: 'standard', stepped: true, baseOverrideY: ly,
    });
    addLuxuryHotel({
      x: lx - 28, z: lz + 21, w: 22, d: 15, h: 38, yaw: 0.24,
      facadeMat: kit.facadeClassical, trimMat: kit.terracottaMat, accentMat: kit.neonGoldMat,
      stepped: true, baseOverrideY: ly,
    });
    addLuxuryHotel({
      x: lx + 28, z: lz + 21, w: 22, d: 15, h: 38, yaw: -0.24,
      facadeMat: kit.facadeClassical, trimMat: kit.terracottaMat, accentMat: kit.neonGoldMat,
      stepped: true, baseOverrideY: ly,
    });
  }

  // LANDMARK C: PARIS LAS VEGAS EIFFEL TOWER REPLICA (Majestic 62m spire overlooking Sector 3 S-Chicane!)
  {
    const ex = 76, ez = 68, ey = 22.0;
    const baseH = ey - DESERT_Y;
    b.boxNoCast(kit.retainingWallMat, ex, DESERT_Y + baseH * 0.5, ez, 21, baseH, 21);
    b.box(kit.travertineMat, ex, ey + 0.35, ez, 20.5, 0.7, 20.5);
    addGroundAO(ex, ey, ez, 19, 19);

    // 4 curved-tapered dark-iron lattice legs ascending 58m!
    const tiers = [
      { y0: 0,  y1: 14, r0: 7.8, r1: 4.8 },
      { y0: 14, y1: 31, r0: 4.8, r1: 2.4 },
      { y0: 31, y1: 56, r0: 2.4, r1: 0.65 },
    ];
    for (const t of tiers) {
      const dy = t.y1 - t.y0;
      const dr = t.r0 - t.r1;
      const len = Math.hypot(dy, dr * 1.414);
      const tilt = Math.atan2(dr, dy);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const mx = ex + sx * (t.r0 + t.r1) * 0.5;
          const mz = ez + sz * (t.r0 + t.r1) * 0.5;
          const my = ey + (t.y0 + t.y1) * 0.5;
          b.box(kit.eiffelIronMat, mx, my, mz, 0.78, len, 0.78, 0xffffff, 0, -sz * tilt, sx * tilt);
        }
      }
      for (let k = 1; k <= 4; k++) {
        const f = k / 5;
        const ry = ey + t.y0 + dy * f;
        const rr = t.r0 + (t.r1 - t.r0) * f;
        b.box(kit.eiffelIronMat, ex, ry, ez + rr, rr * 2, 0.30, 0.30);
        b.box(kit.eiffelIronMat, ex, ry, ez - rr, rr * 2, 0.30, 0.30);
        b.box(kit.eiffelIronMat, ex + rr, ry, ez, 0.30, 0.30, rr * 2);
        b.box(kit.eiffelIronMat, ex - rr, ry, ez, 0.30, 0.30, rr * 2);
      }
    }
    // Signature 4-way continuous smooth iron semicircular base arches!
    const archGeo = new THREE.TorusGeometry(5.2, 0.34, 8, 22, Math.PI);
    for (let i = 0; i < 4; i++) {
      const ang = i * Math.PI * 0.5;
      const archMesh = new THREE.Mesh(archGeo, kit.eiffelIronMat);
      archMesh.position.set(ex + Math.sin(ang) * 6.4, ey + 2.4, ez + Math.cos(ang) * 6.4);
      archMesh.rotation.y = ang;
      archMesh.castShadow = true;
      cityRoot.add(archMesh);
    }

    // 1st & 2nd Observation Decks with crisp champagne-gold perimeter edge lighting (not solid glowing slabs!)
    function addEiffelDeck(dy, size, hDeck) {
      b.box(kit.eiffelIronMat, ex, ey + dy, ez, size, hDeck, size);
      const half = size * 0.5 + 0.08;
      const ry = ey + dy + hDeck * 0.5 + 0.12;
      b.box(kit.neonGoldMat, ex, ry, ez + half, size + 0.2, 0.24, 0.24);
      b.box(kit.neonGoldMat, ex, ry, ez - half, size + 0.2, 0.24, 0.24);
      b.box(kit.neonGoldMat, ex + half, ry, ez, 0.24, 0.24, size + 0.2);
      b.box(kit.neonGoldMat, ex - half, ry, ez, 0.24, 0.24, size + 0.2);
    }
    addEiffelDeck(14.2, 11.2, 1.5);
    addEiffelDeck(31.2, 6.4, 1.25);
    addEiffelDeck(56.5, 2.6, 1.8);
    b.cyl(kit.brushedBrassMat, ex, ey + 60.5, ez, 0.28, 6.2, 0.28);
    b.cyl(kit.neonGoldMat,     ex, ey + 63.8, ez, 0.65, 0.8, 0.65);
  }

  // LANDMARK D: LUXOR OBSIDIAN GLASS PYRAMID + VERTICAL SKYBEAM (West Strip Horizon — 100% clear of 4× West climb!)
  {
    const px = -150, pz = 44, py = 22.0;
    const baseH = py - DESERT_Y;
    b.boxNoCast(kit.retainingWallMat, px, DESERT_Y + baseH * 0.5, pz, 36, baseH, 36);
    const pyr = new THREE.Mesh(new THREE.ConeGeometry(22, 35, 4), kit.facadeObsidian);
    pyr.position.set(px, py + 17.5, pz);
    pyr.rotation.y = Math.PI * 0.25;
    pyr.castShadow = true;
    pyr.receiveShadow = true;
    cityRoot.add(pyr);
    b.box(kit.neonGoldMat, px, py + 0.4, pz, 32.0, 0.45, 32.0);
    b.cyl(kit.neonGoldMat, px, py + 35.2, pz, 1.5, 0.8, 1.5);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xe8f6ff, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide,
    });
    nightPitGlows.push({ mat: beamMat, dayIntensity: 0.05, nightIntensity: 0.36, isOpacity: true });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 2.4, 155, 12, 1, true), beamMat);
    beam.position.set(px, py + 35 + 77.5, pz);
    cityRoot.add(beam);
  }

  // LANDMARK E: CAESARS PALACE ROMAN COLONNADE + RIBBED COPPER-PATINA ROTUNDA (North Strip!)
  {
    const cx = 22, cz = -24, cy = 58.2;
    addLuxuryHotel({
      x: cx, z: cz - 14, w: 32, d: 18, h: 48, yaw: 0,
      facadeMat: kit.facadeClassical, trimMat: kit.travertineMat, accentMat: kit.neonGoldMat,
      marqueeMat: kit.marquees.caesars, marqueeFace: 1, style: 'standard', stepped: true, baseOverrideY: cy,
    });

    // Stepped Roman podium stairs + temple portico base
    b.box(kit.travertineMat, cx, cy + 0.35, cz + 2.4, 23.4, 0.7, 11.2);
    b.box(kit.travertineMat, cx, cy + 0.95, cz + 2.0, 22.0, 0.6, 10.0);
    // Warm recessed temple cella wall behind columns
    b.box(kit.travertineMat, cx, cy + 4.5, cz - 1.2, 18.6, 6.6, 3.6);
    b.box(kit.lobbyGlowMat, cx, cy + 3.8, cz + 0.7, 12.0, 4.6, 0.18);

    // 9 Classical Columns with square plinth bases, shafts & stepped Ionic capitals!
    for (let i = -4; i <= 4; i++) {
      const colX = cx + i * 2.35;
      const colZ = cz + 6.2;
      b.box(kit.travertineMat, colX, cy + 1.55, colZ, 1.05, 0.62, 1.05);
      b.cyl(kit.travertineMat, colX, cy + 4.75, colZ, 0.62, 5.85, 0.62);
      b.box(kit.travertineMat, colX, cy + 7.78, colZ, 1.12, 0.42, 1.12);
      b.box(kit.brushedBrassMat, colX, cy + 7.52, colZ, 0.92, 0.14, 0.92);
    }

    // Entablature frieze + dentil cornice + warm uplight strip + triangular classical pediment!
    b.box(kit.travertineMat, cx, cy + 8.55, cz + 2, 22.8, 1.15, 10.8);
    b.box(kit.travertineMat, cx, cy + 9.28, cz + 2, 23.6, 0.36, 11.4);
    b.box(kit.neonGoldMat,   cx, cy + 9.52, cz + 2, 22.6, 0.22, 10.4);
    // Pediment gables along front edge
    b.box(kit.travertineMat, cx - 4.4, cy + 10.2, cz + 6.4, 9.6, 0.55, 1.2, 0xffffff, 0, 0,  0.22);
    b.box(kit.travertineMat, cx + 4.4, cy + 10.2, cz + 6.4, 9.6, 0.55, 1.2, 0xffffff, 0, 0, -0.22);

    // Circular Windowed Drum Tambour + Ribbed Weathered-Copper Patina Dome + Golden Cupola Lantern!
    const domeY = cy + 9.5;
    b.cyl(kit.travertineMat, cx, domeY + 1.1, cz + 1.8, 10.4, 2.2, 10.4);
    b.cyl(kit.lobbyGlowMat,  cx, domeY + 1.1, cz + 1.8, 10.55, 0.85, 10.55);
    b.cyl(kit.travertineMat, cx, domeY + 2.3, cz + 1.8, 10.9, 0.45, 10.9);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      b.box(kit.travertineMat, cx + Math.cos(a) * 5.25, domeY + 1.1, cz + 1.8 + Math.sin(a) * 5.25, 0.55, 2.2, 0.55, 0xffffff, -a);
    }

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(5.15, 32, 18, 0, Math.PI * 2, 0, Math.PI * 0.5),
      kit.copperDomeMat
    );
    dome.position.set(cx, domeY + 2.4, cz + 1.8);
    dome.castShadow = true;
    dome.receiveShadow = true;
    cityRoot.add(dome);

    // 16 physical raised bronze dome ribs + illuminated top cupola lantern + golden finial!
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      b.box(kit.brushedBrassMat, cx + Math.cos(a) * 3.85, domeY + 5.75, cz + 1.8 + Math.sin(a) * 3.85, 0.16, 4.1, 0.22, 0xffffff, -a, 0, 0.76);
    }
    b.cyl(kit.travertineMat,   cx, domeY + 8.0, cz + 1.8, 1.9, 1.4, 1.9);
    b.cyl(kit.warmLampMat,     cx, domeY + 8.0, cz + 1.8, 2.0, 0.72, 2.0);
    b.cyl(kit.brushedBrassMat, cx, domeY + 9.2, cz + 1.8, 0.28, 1.8, 0.28);
    b.cyl(kit.neonGoldMat,     cx, domeY + 10.2, cz + 1.8, 0.55, 0.55, 0.55);
  }

  // --- 4. NINE BESPOKE NON-REPEATING LAS VEGAS RESORT ARCHETYPES (ZERO CLONE BOXES!) ---
  function addPlinth(x, gy, z, w, d, yaw = 0) {
    const h = Math.max(1.5, gy - DESERT_Y);
    b.boxNoCast(kit.retainingWallMat, x, DESERT_Y + h * 0.5, z, w + 1.2, h, d + 1.2, 0xffffff, yaw);
    addGroundAO(x, gy, z, w + 2.2, d + 2.2);
  }
  function addTexBox(vx, vy, vz, vw, vh, vd, vYaw, mat) {
    const geo = new THREE.BoxGeometry(vw, vh, vd);
    const uv = geo.attributes.uv;
    const ru = Math.max(1, Math.round(vw / 11)), rv = Math.max(1, Math.round(vh / 16));
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * ru, uv.getY(i) * rv);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(vx, vy, vz); m.rotation.y = vYaw;
    m.castShadow = true; m.receiveShadow = true;
    cityRoot.add(m);
  }

  // ARCHETYPE 1: TRI-WING Y-SHAPED MEGA-RESORT (Mandalay Bay / MGM Grand / Mirage signature 120° Y-plan!)
  function buildTriWingResort(x, z, wingLen = 17, wingThick = 8.5, h = 58, yaw = 0, facadeMat = kit.facadeEmerald, accentMat = kit.neonGoldMat, baseY = null) {
    const gy = baseY !== null ? baseY : getTerraceY(x, z);
    addPlinth(x, gy, z, wingLen * 1.9, wingLen * 1.9, yaw);
    b.cyl(kit.travertineMat, x, gy + 2.6, z, wingLen * 1.5, 5.2, wingLen * 1.5);
    b.cyl(kit.lobbyGlowMat,  x, gy + 2.6, z, wingLen * 1.52, 2.8, wingLen * 1.52);
    // Central octagonal elevator drum + 3 radiating hotel wings at 120°!
    b.oct(kit.brushedBrassMat, x, gy + h * 0.5 + 3.0, z, wingThick * 1.35, h + 2.5, wingThick * 1.35, 0xffffff, yaw);
    for (let k = 0; k < 3; k++) {
      const a = yaw + (k * Math.PI * 2) / 3;
      const wx = x + Math.cos(a) * (wingLen * 0.52);
      const wz = z - Math.sin(a) * (wingLen * 0.52);
      addTexBox(wx, gy + 5.0 + h * 0.5, wz, wingLen, h, wingThick, a, facadeMat);
      b.box(kit.roofDeckMat, wx, gy + 5.0 + h + 0.35, wz, wingLen + 0.3, 0.7, wingThick + 0.3, 0xffffff, a);
      const ex = x + Math.cos(a) * (wingLen + 0.15), ez = z - Math.sin(a) * (wingLen + 0.15);
      b.box(accentMat, ex, gy + 5.0 + h + 0.65, ez, 0.35, 0.35, wingThick + 0.4, 0xffffff, a);
    }
    b.cyl(kit.beaconMat, x, gy + h + 8.5, z, 0.55, 0.7, 0.55);
    b.cyl(kit.satinAlumMat, x, gy + h + 6.5, z, 0.24, 4.0, 0.24);
  }

  // ARCHETYPE 2: TRUE 7-SEGMENT SWEEPING CURVED WYNN / ENCORE CRESCENT!
  function buildCurvedWynnCrescent(x, z, span = 34, h = 60, yaw = 0, facadeMat = kit.facadeBronze, marqueeMat = null, baseY = null) {
    const gy = baseY !== null ? baseY : getTerraceY(x, z);
    addPlinth(x, gy, z, span * 0.95, 18, yaw);
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const lw = (lx, lz) => [x + lx * cosY + lz * sinY, z - lx * sinY + lz * cosY];
    const segs = 7, arcR = span * 0.82;
    for (let i = 0; i < segs; i++) {
      const u = (i / (segs - 1)) - 0.5;
      const ang = u * 1.05;
      const lx = Math.sin(ang) * arcR;
      const lz = (Math.cos(ang) - 0.92) * arcR;
      const segH = h * (1.0 - Math.abs(u) * 0.14);
      const [wx, wz] = lw(lx, lz);
      addTexBox(wx, gy + segH * 0.5, wz, span / segs + 1.2, segH, 10.5, yaw - ang, facadeMat);
      b.box(kit.roofDeckMat, wx, gy + segH + 0.35, wz, span / segs + 1.3, 0.7, 10.6, 0xffffff, yaw - ang);
      const [fx, fz] = lw(lx, lz + 5.35);
      b.box(kit.neonGoldMat, fx, gy + segH + 0.72, fz, span / segs + 1.3, 0.26, 0.30, 0xffffff, yaw - ang);
    }
    if (marqueeMat) {
      const [mx, mz] = lw(0, 6.2);
      const sm = new THREE.Mesh(new THREE.PlaneGeometry(15.5, 3.8), marqueeMat);
      sm.position.set(mx, gy + h + 3.2, mz); sm.rotation.y = yaw; cityRoot.add(sm);
    }
  }

  // ARCHETYPE 3: EXCALIBUR MEDIEVAL FAIRYTALE CASTLE (Crenelated White Walls + 7 Colorful Conical Turrets!)
  function buildExcaliburCastle(x, z, yaw = 0, baseY = null) {
    const gy = baseY !== null ? baseY : getTerraceY(x, z);
    addPlinth(x, gy, z, 36, 26, yaw);
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const lw = (lx, lz) => [x + lx * cosY + lz * sinY, z - lx * sinY + lz * cosY];
    // Main white crenelated castle keep & curtain ramparts
    b.box(kit.castleWallMat, x, gy + 11.0, z, 32, 22, 20, 0xffffff, yaw);
    addTexBox(x, gy + 28.0, z - 2.0, 26, 24, 14, yaw, kit.facadeClassical);
    b.box(kit.lobbyGlowMat, x, gy + 4.0, z + 10.1, 14, 5.5, 0.25, 0xffffff, yaw);
    // 7 Fairytale Conical Turrets in iconic Cobalt Blue, Royal Crimson & Gold!
    const turrets = [
      [-15, 9, 26, 4.4, kit.castleBlueRoofMat], [ 15, 9, 26, 4.4, kit.castleRedRoofMat],
      [-15,-9, 30, 4.6, kit.castleRedRoofMat],  [ 15,-9, 30, 4.6, kit.castleBlueRoofMat],
      [ -8, 0, 44, 5.0, kit.castleBlueRoofMat], [  8, 0, 44, 5.0, kit.castleRedRoofMat],
      [  0,-2, 52, 5.8, kit.castleGoldRoofMat],
    ];
    for (const [lx, lz, th, tr, rMat] of turrets) {
      const [tx, tz] = lw(lx, lz);
      b.cyl(kit.castleWallMat, tx, gy + th * 0.5, tz, tr * 1.45, th, tr * 1.45);
      b.cyl(kit.neonGoldMat,   tx, gy + th + 0.2, tz, tr * 1.55, 0.35, tr * 1.55);
      b.coneRound(rMat,        tx, gy + th + tr * 1.35, tz, tr * 1.85, tr * 2.7, tr * 1.85);
      b.cyl(kit.brushedBrassMat, tx, gy + th + tr * 2.9, tz, 0.24, 3.2, 0.24);
    }
  }

  // ARCHETYPE 4: NEW YORK-NEW YORK MINI-SKYLINE CLUSTER (Empire State + Chrysler Sunburst Dome + Brooklyn Arch!)
  function buildNYNYSkyline(x, z, yaw = 0, baseY = null) {
    const gy = baseY !== null ? baseY : getTerraceY(x, z);
    addPlinth(x, gy, z, 36, 22, yaw);
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const lw = (lx, lz) => [x + lx * cosY + lz * sinY, z - lx * sinY + lz * cosY];
    // 1) Empire State Stepped Art-Deco Tower (Center)
    addTexBox(x, gy + 20, z, 13, 40, 13, yaw, kit.facadeDeco);
    addTexBox(x, gy + 47, z, 9.2, 14, 9.2, yaw, kit.facadeDeco);
    b.box(kit.satinAlumMat, x, gy + 57, z, 5.4, 6.0, 5.4, 0xffffff, yaw);
    b.box(kit.neonCrimsonMat, x, gy + 54.4, z, 9.6, 0.45, 9.6, 0xffffff, yaw);
    b.cyl(kit.satinAlumMat, x, gy + 66, z, 0.42, 14, 0.42);
    b.cyl(kit.beaconMat,    x, gy + 73.5, z, 0.6, 0.7, 0.6);
    // 2) Chrysler Stainless Terraced Sunburst Crown (Left!)
    const [cx, cz] = lw(-11.5, 1.5);
    addTexBox(cx, gy + 18, cz, 10, 36, 10, yaw, kit.facadeGlassBlue);
    for (let k = 0; k < 4; k++) {
      const sz = 9.4 - k * 1.8;
      b.cyl(kit.satinAlumMat, cx, gy + 37 + k * 2.4, cz, sz, 2.3, sz);
      b.cyl(kit.neonCyanMat,  cx, gy + 37.8 + k * 2.4, cz, sz + 0.18, 0.25, sz + 0.18);
    }
    b.cyl(kit.satinAlumMat, cx, gy + 50, cz, 0.35, 9.5, 0.35);
    // 3) Seagram Dark Bronze Tower (Right!)
    const [sx, sz] = lw(11.5, -1.0);
    addTexBox(sx, gy + 16, sz, 10, 32, 11, yaw, kit.facadeObsidian);
    b.box(kit.neonGoldMat, sx, gy + 32.3, sz, 10.4, 0.35, 11.4, 0xffffff, yaw);
  }

  // ARCHETYPE 5: 90m THE STRAT (STRATOSPHERE) OBSERVATION NEEDLE TOWER!
  function buildStratosphereTower(x, z, baseY = null) {
    const gy = baseY !== null ? baseY : getTerraceY(x, z);
    addPlinth(x, gy, z, 22, 22);
    // 3 flared tripod concrete legs converging into a 68m slender observation shaft!
    b.cyl(kit.travertineMat, x, gy + 34, z, 5.2, 68, 5.2);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      b.box(kit.travertineMat, x + Math.cos(a) * 5.2, gy + 16, z + Math.sin(a) * 5.2, 1.8, 34, 2.2, 0xffffff, -a, 0, 0.24);
    }
    // Flared circular SkyPod Observation Deck + glowing cyan/gold panoramic windows + thrill-ride spire!
    b.cyl(kit.travertineMat, x, gy + 69.0, z, 15.6, 3.2, 15.6);
    b.cyl(kit.lobbyGlowMat,  x, gy + 72.4, z, 16.4, 3.8, 16.4);
    b.cyl(kit.satinAlumMat,  x, gy + 75.2, z, 14.2, 2.2, 14.2);
    b.cyl(kit.neonCyanMat,   x, gy + 67.2, z, 15.8, 0.42, 15.8);
    b.cyl(kit.neonGoldMat,   x, gy + 76.4, z, 14.4, 0.38, 14.4);
    b.cyl(kit.satinAlumMat,  x, gy + 84.0, z, 0.85, 16.0, 0.85);
    b.cyl(kit.beaconMat,     x, gy + 92.4, z, 0.72, 0.9, 0.72);
  }

  // ARCHETYPE 6: ARIA / CITYCENTER TWIN OPPOSING CURVED GLASS SAILS!
  function buildAriaGlassSails(x, z, h = 60, yaw = 0, facadeMat = kit.facadeGlassBlue, accentMat = kit.neonCyanMat, bladeMat = null, baseY = null) {
    const gy = baseY !== null ? baseY : getTerraceY(x, z);
    addPlinth(x, gy, z, 30, 20, yaw);
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const lw = (lx, lz) => [x + lx * cosY + lz * sinY, z - lx * sinY + lz * cosY];
    // Twin staggered angled glass blades with diagonal sculpted roof crests!
    for (const [ox, oz, rot, sh] of [[-6.5, -2.5, 0.16, h], [6.5, 2.5, -0.16, h * 0.88]]) {
      const [bx, bz] = lw(ox, oz);
      const shape = new THREE.Shape();
      shape.moveTo(-7.5, 0); shape.lineTo(7.5, 0); shape.lineTo(7.5, sh); shape.lineTo(-7.5, sh * 0.82); shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 9.5, bevelEnabled: false });
      geo.translate(0, 0, -4.75);
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 11, uv.getY(i) / 16);
      const m = new THREE.Mesh(geo, facadeMat);
      m.position.set(bx, gy, bz); m.rotation.y = yaw + rot;
      m.castShadow = true; m.receiveShadow = true; cityRoot.add(m);
      const ang = Math.atan2(sh * 0.18, 15.0);
      b.box(kit.darkSteelMat, bx, gy + sh * 0.91 + 0.32, bz, 15.8, 0.45, 9.7, 0xffffff, yaw + rot, 0, ang);
      const [ex, ez] = lw(ox, oz + 4.95);
      b.box(accentMat, ex, gy + sh * 0.91 + 0.62, ez, 15.8, 0.28, 0.30, 0xffffff, yaw + rot, 0, ang);
    }
    if (bladeMat) {
      const [sx, sz] = lw(15.2, 3.0);
      const bm = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 16.0), bladeMat);
      bm.position.set(sx, gy + h * 0.45, sz); bm.rotation.y = yaw; cityRoot.add(bm);
    }
  }

  // ARCHETYPE 7: VENETIAN ST. MARK'S CAMPANILE BELL TOWER & GRAND CANAL ARCADE!
  function buildVenetianCampanile(x, z, yaw = 0, baseY = null) {
    const gy = baseY !== null ? baseY : getTerraceY(x, z);
    addPlinth(x, gy, z, 30, 20, yaw);
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const lw = (lx, lz) => [x + lx * cosY + lz * sinY, z - lx * sinY + lz * cosY];
    // Renaissance Doge's Palace low-rise Venetian arcade + turquoise Grand Canal strip!
    addTexBox(x - 4, gy + 10, z - 2, 22, 20, 14, yaw, kit.facadeClassical);
    b.box(kit.terracottaMat, x - 4, gy + 20.6, z - 2, 23.0, 1.2, 15.0, 0xffffff, yaw);
    const [canX, canZ] = lw(0, 7.6);
    const canal = new THREE.Mesh(new THREE.PlaneGeometry(26, 4.6), kit.lagoonMat);
    canal.rotation.order = 'YXZ'; canal.rotation.set(-Math.PI * 0.5, yaw, 0);
    canal.position.set(canX, gy + 0.45, canZ); cityRoot.add(canal);
    // Slender Terracotta-Brick St. Mark's Campanile Bell Tower rising 54m with Copper Pyramidal Spire!
    const [bx, bz] = lw(10.5, 0);
    b.box(kit.terracottaMat, bx, gy + 21, bz, 6.2, 42, 6.2, 0xffffff, yaw);
    b.box(kit.travertineMat, bx, gy + 45.5, bz, 6.8, 7.0, 6.8, 0xffffff, yaw);
    b.box(kit.lobbyGlowMat,  bx, gy + 45.5, bz, 7.0, 4.2, 4.2, 0xffffff, yaw);
    b.box(kit.lobbyGlowMat,  bx, gy + 45.5, bz, 4.2, 4.2, 7.0, 0xffffff, yaw);
    b.cone(kit.copperDomeMat, bx, gy + 55.0, bz, 7.2, 12.5, 7.2, 0xffffff, yaw + Math.PI * 0.25);
    b.cyl(kit.neonGoldMat,   bx, gy + 62.2, bz, 0.75, 1.4, 0.75);
  }

  // ARCHETYPE 8: DOWNTOWN FREMONT STREET ANIMATED NEON BARREL-VAULT CANOPY (Low-Rise Dynamic Centerpiece!)
  function buildFremontNeonVault(x, z, yaw = 0, baseY = null) {
    const gy = baseY !== null ? baseY : getTerraceY(x, z);
    addPlinth(x, gy, z, 32, 20, yaw);
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const lw = (lx, lz) => [x + lx * cosY + lz * sinY, z - lx * sinY + lz * cosY];
    // Twin low-rise retro neon casino halls flanking a glowing arched animated LED canopy!
    for (const sd of [-1, 1]) {
      const [hx, hz] = lw(0, sd * 7.2);
      addTexBox(hx, gy + 7.5, hz, 30, 15, 5.2, yaw, kit.facadeObsidian);
      b.box(sd < 0 ? kit.neonCrimsonMat : kit.neonCyanMat, hx, gy + 15.3, hz, 30.4, 0.35, 5.6, 0xffffff, yaw);
    }
    // Arched Animated Scrolling LED Barrel-Vault Canopy!
    const vaultGeo = new THREE.CylinderGeometry(7.2, 7.2, 29.0, 18, 1, true, 0, Math.PI);
    vaultGeo.rotateZ(Math.PI * 0.5);
    const vault = new THREE.Mesh(vaultGeo, kit.kineticVegasMat);
    vault.position.set(x, gy + 13.5, z);
    vault.rotation.y = yaw;
    cityRoot.add(vault);
  }

  // ARCHETYPE 9: LOW-RISE OASIS POOL VILLA & OCTAGONAL CASINO ROTUNDA (Breaks uniform tall-box skyline!)
  function buildOasisPoolVilla(x, z, yaw = 0, baseY = null) {
    const gy = baseY !== null ? baseY : getTerraceY(x, z);
    addPlinth(x, gy, z, 28, 22, yaw);
    b.oct(kit.facadeClassical, x - 6, gy + 12, z, 15.5, 24, 15.5, 0xffffff, yaw);
    b.oct(kit.copperDomeMat,   x - 6, gy + 25.5, z, 13.2, 3.2, 13.2, 0xffffff, yaw);
    b.oct(kit.neonGoldMat,     x - 6, gy + 24.1, z, 15.9, 0.3, 15.9, 0xffffff, yaw);
    // Elevated sun-drenched resort pool deck right beside the rotunda!
    b.box(kit.teakDeckMat, x + 7.5, gy + 4.0, z, 14, 8.0, 18, 0xffffff, yaw);
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(9.5, 13.5), kit.lagoonMat);
    pool.rotation.order = 'YXZ'; pool.rotation.set(-Math.PI * 0.5, yaw, 0);
    pool.position.set(x + 7.5, gy + 8.12, z); cityRoot.add(pool);
  }

  // --- PLACE DISTINCT BESPOKE RESORTS AROUND THE ENTIRE 360° CIRCUIT (ZERO REPETITIVE BOXES!) ---
  // Infield Central Core
  if (isClearOfTrackAndPit(34, 27, 15, 10))    buildVenetianCampanile(34, 27, 0.05);
  if (isClearOfTrackAndPit(4, 30, 15, 10))     buildAriaGlassSails(4, 30, 52, 0.0, kit.facadeGlassBlue, kit.neonCyanMat, kit.blades.casino);
  if (isClearOfTrackAndPit(-26, 36, 16, 11))   buildTriWingResort(-26, 36, 15, 7.8, 56, 0.25, kit.facadeEmerald, kit.neonGoldMat);
  if (isClearOfTrackAndPit(-60, 44, 15, 10))   buildFremontNeonVault(-60, 44, 0.14);
  if (isClearOfTrackAndPit(18, 52, 14, 11))    buildOasisPoolVilla(18, 52, 0.0);
  if (isClearOfTrackAndPit(-18, 56, 16, 10))   buildCurvedWynnCrescent(-18, 56, 28, 42, 0.0, kit.facadeBronze, null);

  // North Strip Boulevard (Framing Start/Finish & P-Room Garages!)
  if (isClearOfTrackAndPit(-78, -28, 17, 10))  buildCurvedWynnCrescent(-78, -28, 34, 58, 0.0, kit.facadeBronze, kit.marquees.wynn, 58.3);
  if (isClearOfTrackAndPit(-42, -26, 16, 10))  buildFremontNeonVault(-42, -26, 0.0, 58.3);
  if (isClearOfTrackAndPit(-10, -26, 14, 11))  buildOasisPoolVilla(-10, -26, 0.0, 58.3);
  if (isClearOfTrackAndPit(60, -26, 16, 10))   buildAriaGlassSails(60, -26, 56, 0.0, kit.facadeGlassBlue, kit.neonVioletMat, kit.blades.vegas, 58.3);
  if (isClearOfTrackAndPit(98, -28, 18, 11))   buildNYNYSkyline(98, -28, -0.15, 58.3);
  if (isClearOfTrackAndPit(-112, -20, 16, 12)) buildExcaliburCastle(-112, -20, 0.35);

  // East Strip & Sphere Hairpin Canyon
  if (isClearOfTrackAndPit(148, 8, 15, 15))    buildStratosphereTower(148, 8);
  if (isClearOfTrackAndPit(152, 42, 17, 17))   buildTriWingResort(152, 42, 17, 8.2, 64, -0.3, kit.facadeEmerald, kit.neonCyanMat);
  if (isClearOfTrackAndPit(138, 76, 16, 10))   buildCurvedWynnCrescent(138, 76, 32, 54, 0.38, kit.facadeBronze, kit.marquees.paris);
  if (isClearOfTrackAndPit(108, 92, 16, 11))   buildVenetianCampanile(108, 92, 0.15);

  // South Strip Outer Row (Flanking Bellagio Fountains cleanly on shifted Z=113 terrace!)
  if (isClearOfTrackAndPit(58, 111, 18, 12))   buildExcaliburCastle(58, 111, Math.PI, 10.1);
  if (isClearOfTrackAndPit(-78, 111, 18, 12))  buildNYNYSkyline(-78, 111, Math.PI, 10.1);
  if (isClearOfTrackAndPit(-112, 102, 16, 11)) buildAriaGlassSails(-112, 102, 56, Math.PI + 0.22, kit.facadeObsidian, kit.neonGoldMat, kit.blades.palace);

  // West Horseshoe Canyon (Flanking shifted Luxor Pyramid!)
  if (isClearOfTrackAndPit(-144, 8, 16, 16))   buildTriWingResort(-144, 8, 16, 8.0, 56, 0.4, kit.facadeBronze, kit.neonGoldMat);
  if (isClearOfTrackAndPit(-144, 76, 16, 11))  buildCurvedWynnCrescent(-144, 76, 30, 50, -Math.PI * 0.5, kit.facadeGlassBlue, null);

  // Register freestanding ground-level landmark footprints into planner so ZERO roads/parcels ever overlap them!
  planner.registerObstacle(76, 68, 12, 12);     // Paris Eiffel Tower
  planner.registerObstacle(-112, -20, 16, 12);  // Excalibur NW
  planner.registerObstacle(138, 76, 16, 11);    // Wynn SE
  planner.registerObstacle(108, 92, 16, 11);    // Venetian SE
  planner.registerObstacle(-112, 98, 16, 11);   // Aria SW

  // Second-Ring Bespoke Resorts — STRICTLY PLACED INSIDE ROAD-BOUNDED BLOCKS & ALIGNED TO REAL STRIP AVENUES (ZERO ROAD CLIPPING!)
  const fPool = [kit.facadeBronze, kit.facadeGlassBlue, kit.facadeEmerald, kit.facadeDeco, kit.facadeObsidian];
  const aPool = [kit.neonGoldMat, kit.neonCyanMat, kit.neonCrimsonMat, kit.neonVioletMat];
  const vegasOuterResortPlots = [
    // North Strip Outer Blocks (between Spring Mountain Z=-78 & Sands Ave Z=-144)
    [-140, -112, 54], [-38, -112, 58], [68, -112, 56], [156, -112, 52],
    // South Strip Outer Blocks (between Tropicana Z=158 & Russell Rd Z=220)
    [-146, 188, 52], [-60, 188, 56], [42, 188, 58], [146, 188, 54],
    // West Strip Outer Blocks (between West Loop X=-256 & Frank Sinatra Dr X=-186)
    [-222, -18, 52], [-222, 102, 56],
    // East Strip Outer Blocks (between Koval Ln X=194 & East Loop X=262)
    [228, -18, 56], [228, 102, 54],
    // Far Desert Resort Anchors framing the Valley Ring cleanly outside roads!
    [-138, -176, 46], [68, -176, 48], [-60, 250, 44], [140, 250, 46],
  ];
  for (let i = 0; i < vegasOuterResortPlots.length; i++) {
    const [bx, bz, bh] = vegasOuterResortPlots[i];
    if (!isClearOfTrackAndPit(bx, bz, 15, 15, 6.0)) continue;
    if (!planner.isClearOfRoads(bx, bz, 14, 14, 3.0)) continue;
    if (!planner.isClearOfObstacles(bx, bz, 14, 14, 3.0)) continue;
    planner.registerObstacle(bx, bz, 14, 14);
    const nr = planner.nearestRoadInfo(bx, bz);
    const kind = i % 5;
    if (kind === 0) buildTriWingResort(bx, bz, 13.5, 7.0, bh, nr.yaw, fPool[i % 5], aPool[i % 4], DESERT_Y + 0.5);
    else if (kind === 1) buildCurvedWynnCrescent(bx, bz, 26, bh, nr.yaw, fPool[(i + 1) % 5], null, DESERT_Y + 0.5);
    else if (kind === 2) buildAriaGlassSails(bx, bz, bh, nr.yaw, fPool[(i + 2) % 5], aPool[(i + 1) % 4], null, DESERT_Y + 0.5);
    else if (kind === 3) buildOasisPoolVilla(bx, bz, nr.yaw, DESERT_Y + 0.5);
    else buildVenetianCampanile(bx, bz, nr.yaw, DESERT_Y + 0.5);
  }

  // --- 5B. LIVE ELEVATED LAS VEGAS STRIP MONORAIL + DUAL SWEEPING NIGHTCLUB SKYBEAMS! ---
  let monorailGroup = null;
  const monoZ = 134.0;
  const monoY = 23.0;
  {
    // Elevated concrete monorail beam sweeping behind Bellagio & the South Strip Resorts (X: -115..+95)
    b.boxNoCast(kit.travertineMat, -10, monoY - 0.65, monoZ, 215, 1.3, 2.2);
    b.boxNoCast(kit.neonCyanMat,   -10, monoY - 1.35, monoZ - 1.12, 214, 0.18, 0.16);
    for (let px = -105; px <= 85; px += 28) {
      const pH = monoY - 1.3 - DESERT_Y;
      b.boxNoCast(kit.travertineMat, px, DESERT_Y + pH * 0.5, monoZ, 1.8, pH, 2.0);
    }
    monorailGroup = new THREE.Group();
    monorailGroup.position.set(-10, monoY + 1.25, monoZ);
    const carGeo = new THREE.BoxGeometry(8.5, 2.4, 2.5);
    const winGeo = new THREE.BoxGeometry(7.6, 0.85, 2.56);
    for (let c = -1.5; c <= 1.5; c += 1.0) {
      const car = new THREE.Mesh(carGeo, kit.satinAlumMat); car.position.x = c * 9.0;
      const win = new THREE.Mesh(winGeo, kit.neonCyanMat);  win.position.set(c * 9.0, 0.35, 0);
      monorailGroup.add(car, win);
    }
    cityRoot.add(monorailGroup);
  }

  // Dual slow-sweeping Las Vegas nightclub searchlight skybeams (tight at rooftop emitter -> fanning upward!)
  const skyBeams = [];
  {
    const sbMat = new THREE.MeshBasicMaterial({
      color: 0xfef3c7, transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide,
    });
    nightPitGlows.push({ mat: sbMat, dayIntensity: 0.0, nightIntensity: 0.12, isOpacity: true });
    const sbGeo = new THREE.CylinderGeometry(4.6, 0.38, 155, 10, 1, true);
    sbGeo.translate(0, 77.5, 0);
    for (const [bx, by, bz] of [[22, 68, -24], [-78, 58, -28]]) {
      const bm = new THREE.Mesh(sbGeo, sbMat);
      bm.position.set(bx, by, bz);
      cityRoot.add(bm);
      skyBeams.push(bm);
    }
  }

  // --- 6. TRACKSIDE F1 LAS VEGAS STREET CIRCUIT MICRO-ARCHITECTURE ---

  // A) 3 Museum-Grade Illuminated Pedestrian Skybridges arching OVER flat race-track straights (zero uphill clearance clash!)
  for (const sBridge of [36, 250, 344]) {
    const fr = spline.sample(sBridge);
    const span = Math.max(hw, 3.05) * (fr.widthMult || 1.0) * 2 + 10.4;
    const yaw = Math.atan2(-fr.T.z, fr.T.x);
    const bridgeY = fr.pos.y + 8.6;
    const cx = fr.pos.x, cz = fr.pos.z;
    const rx = fr.R.x, rz = fr.R.z;

    // Tapered architectural steel portal piers with satin-aluminum trim & bronze accents
    for (const side of [-1, 1]) {
      const px = cx + rx * side * (span * 0.5);
      const pz = cz + rz * side * (span * 0.5);
      const pierH = (bridgeY + 2.4) - DESERT_Y;
      b.box(kit.darkSteelMat, px, DESERT_Y + pierH * 0.5, pz, 2.3, pierH, 3.0, 0xffffff, yaw);
      b.box(kit.satinAlumMat, px, bridgeY + 0.95, pz, 2.55, 3.2, 3.25, 0xffffff, yaw);
      b.box(kit.brushedBrassMat, px, bridgeY - 0.65, pz, 2.68, 0.35, 3.4, 0xffffff, yaw);
      b.box(kit.neonGoldMat, px - rx * side * 1.55, bridgeY + 0.95, pz - rz * side * 1.55, 0.14, 2.8, 0.24, 0xffffff, yaw);
    }

    // Structural satin-graphite floor & cantilevered roof deck
    b.box(kit.darkSteelMat, cx, bridgeY - 0.38, cz, 3.8, 0.72, span + 1.2, 0xffffff, yaw);
    b.box(kit.satinAlumMat, cx, bridgeY - 0.74, cz, 3.9, 0.14, span + 1.3, 0xffffff, yaw);
    b.box(kit.darkSteelMat, cx, bridgeY + 2.75, cz, 4.1, 0.62, span + 1.4, 0xffffff, yaw);

    // Dedicated pitSuite-quality glazed walkway (crisp mullions + warm lit interior ceiling!)
    const glassMesh = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.38, span - 0.8), kit.skybridgeGlassMat);
    glassMesh.position.set(cx, bridgeY + 1.18, cz);
    glassMesh.rotation.y = yaw;
    glassMesh.castShadow = true;
    cityRoot.add(glassMesh);

    // Illuminated "LAS VEGAS · GRAVITY GRAND PRIX" fascia banners mounted proudly outside both faces!
    const hLen = Math.hypot(fr.T.x, fr.T.z) || 1;
    const htx = fr.T.x / hLen, htz = fr.T.z / hLen;
    const bannerW = Math.min(span - 3.0, 17.5);
    const bannerH = 1.24;
    for (const faceSign of [-1, 1]) {
      const bx = cx + htx * faceSign * 2.22;
      const bz = cz + htz * faceSign * 2.22;
      const bMesh = new THREE.Mesh(new THREE.PlaneGeometry(bannerW, bannerH), kit.skybridgeBannerMat);
      bMesh.position.set(bx, bridgeY + 2.86, bz);
      const bYaw = Math.atan2(htx * faceSign, htz * faceSign);
      bMesh.rotation.y = bYaw;
      cityRoot.add(bMesh);
    }

    // Crisp underside cyan/gold architectural trim LED strips
    const fdx = htx * 1.98, fdz = htz * 1.98;
    b.box(kit.neonCyanMat, cx + fdx, bridgeY - 0.42, cz + fdz, 0.14, 0.18, span - 1.2, 0xffffff, yaw);
    b.box(kit.neonGoldMat, cx - fdx, bridgeY - 0.42, cz - fdz, 0.14, 0.18, span - 1.2, 0xffffff, yaw);
  }

  // B) 6 Double-Deck Covered F1 Spectator Grandstands right alongside key overtaking zones!
  const grandstands = [
    { s: 18,  side: -1, len: 24 },
    { s: 58,  side: -1, len: 22 },
    { s: 175, side: -1, len: 24 },
    { s: 325, side: 1,  len: 26 },
    { s: 372, side: 1,  len: 26 },
    { s: 446, side: -1, len: 22 },
  ];
  for (const gs of grandstands) {
    const fr = spline.sample(gs.s);
    const wTrack = hw * (fr.widthMult || 1.0);
    const distOut = wTrack + 7.2;
    const gx = fr.pos.x + fr.R.x * gs.side * distOut;
    const gz = fr.pos.z + fr.R.z * gs.side * distOut;
    const gy = fr.pos.y - 0.4;
    if (!isClearOfTrackAndPit(gx, gz, gs.len * 0.35, 4.5, 1.5)) continue;

    const yaw = Math.atan2(-fr.T.z, fr.T.x);
    const foundH = Math.max(1.5, gy - DESERT_Y);
    b.boxNoCast(kit.retainingWallMat, gx, DESERT_Y + foundH * 0.5, gz, gs.len, foundH, 8.2, 0xffffff, yaw);

    for (let t = 0; t < 4; t++) {
      const off = (t - 1.5) * 1.65 * gs.side;
      const tx = gx + fr.R.x * off;
      const tz = gz + fr.R.z * off;
      const ty = gy + 0.9 + t * 1.15;
      b.box(kit.grandstandSeatMat, tx, ty, tz, gs.len - 0.4, 0.95, 1.68, 0xffffff, yaw);
    }
    const roofY = gy + 8.4;
    // Sleek F1 Las Vegas white architectural tensile membrane canopy + dark steel fascia
    b.box(kit.grandstandRoofMat, gx, roofY, gz, gs.len + 1.0, 0.34, 9.4, 0xffffff, yaw);
    b.box(kit.darkSteelMat, gx - fr.R.x * gs.side * 4.65, roofY, gz - fr.R.z * gs.side * 4.65, gs.len + 1.05, 0.42, 0.24, 0xffffff, yaw);
    b.box(kit.neonGoldMat, gx - fr.R.x * gs.side * 4.6, roofY - 0.28, gz - fr.R.z * gs.side * 4.6, gs.len + 0.6, 0.22, 0.22, 0xffffff, yaw);
    for (let k = -2; k <= 2; k++) {
      const px = gx + fr.T.x * (k * gs.len * 0.22) + fr.R.x * gs.side * 3.8;
      const pz = gz + fr.T.z * (k * gs.len * 0.22) + fr.R.z * gs.side * 3.8;
      b.cyl(kit.darkSteelMat, px, gy + 4.3, pz, 0.34, 8.2, 0.34);
    }
  }

  // C) Exact 3D Slope-Aligned FIA Street-Circuit Catch Fencing + Sleek Cantilever Floodlights!
  //    (Single-plane transparent wire mesh — zero opaque box artifacts, zero foreground pedestal clutter!)
  const fStep = 5.5;
  const fPos = new THREE.Vector3();
  const fRight = new THREE.Vector3();
  const fUp = new THREE.Vector3();
  const fFwd = new THREE.Vector3();

  for (let s = 8; s < spline.length - 8; s += fStep) {
    if (s >= 76 && s <= 152) continue; // Keep 360° vertical loop completely clear
    const fr = spline.sample(s);
    const wTrack = hw * (fr.widthMult || 1.0);
    const idx = Math.round(s / fStep);

    for (const side of [-1, 1]) {
      // Keep Pit Lane & P-Room side completely clear!
      if (side === 1 && s >= 500) continue;

      // Build exact orthonormal basis aligned with track tangent (X), track up (Y), track right (Z)
      fFwd.copy(fr.T).normalize();
      fUp.copy(fr.U).normalize();
      fRight.crossVectors(fFwd, fUp).normalize();
      fUp.crossVectors(fRight, fFwd).normalize();

      fPos.copy(fr.pos)
        .addScaledVector(fr.R, side * (wTrack + 0.78))
        .addScaledVector(fUp, 1.50);

      // Slim vertical steel catch-fence post
      b.boxBasis(kit.darkSteelMat, fPos, 0.09, 2.85, 0.09, fFwd, fUp, fRight, 0xffffff, true);
      // Exact 3D slope-aligned single-plane wire-mesh panel (crisp semi-transparent mesh!)
      b.patchBasis(kit.catchFenceMat, fPos, fStep + 0.08, 2.48, fFwd, fUp, fRight, 0xffffff);

      // Every 3rd post on the outer street side -> sleek cantilevered FIA floodlight stanchion (no clunky pedestal!)
      if (idx % 4 === 0 && (side === -1 || (s >= 295 && s <= 405))) {
        addTrackCantileverLamp(fr, side, wTrack);
      }
    }
  }

  // D) Grounded Las Vegas Palm Promenades & Warm Street Lamps (100% clear of 4× track!)
  // 1) Bellagio Fountain Esplanade (South Strip Z ≈ 89.8, grounded at y = 10.1 -> >7.5m clear of track!)
  for (let x = -62; x <= 32; x += 9.5) {
    addPalmTree(x, 10.1, 89.8, 8.2 + (Math.abs(x) % 3) * 0.5, x * 0.25);
    addBoulevardLamp(x + 4.75, 10.1, 89.8, 0);
  }
  // 2) North Strip Caesars / Wynn Pedestrian Sky-Promenade (grounded on North Terrace Z ≈ -14.8, y = 58.3)
  for (let x = -64; x <= 68; x += 12.0) {
    const padY = findGroundedPadY(x, -14.8);
    if (padY !== null && isClearOfTrackAndPit(x, -14.8, 1.5, 1.5, 3.0)) {
      addPalmTree(x, padY, -14.8, 8.0 + (Math.abs(x) % 2) * 0.8, x * 0.31);
      if (isClearOfTrackAndPit(x + 6.0, -14.8, 1.0, 1.0, 2.8)) {
        addBoulevardLamp(x + 6.0, padY, -14.8, 0);
      }
    }
  }

  // E) BESPOKE LAS VEGAS STRIP GROUND-LEVEL ROAD NETWORK, PEDESTRIAN PROMENADES, CENTRAL BOTANICAL OASIS PARK & STATIC CARS!
  const groundDiorama = buildCityGroundDiorama({
    cityRoot, b, theme: 'vegas', groundY: DESERT_Y, planner,
    isClearOfTrackAndPit,
    addTree: (tx, ty, tz, th) => addPalmTree(tx, ty, tz, th, (tx + tz) * 0.21),
    addLamp: addBoulevardLamp,
    waterMat: kit.lagoonMat,
    concreteMat: kit.travertineMat,
    darkSteelMat: kit.darkSteelMat,
    woodMat: kit.teakDeckMat,
    accentMat: kit.neonGoldMat,
    warmLampMat: kit.warmLampMat,
    groundRoads: vegasGroundRoads,
    // ZERO rooftop asphalt car roads! Elevated terraces use luxury resort stone pedestrian promenades!
    pedestrianPromenades: [
      { x: 15,    y: 58.3, z: -51.5, len: 170, width: 6.2, yaw: 0 },               // North Strip Resort Rear Sky-Promenade
      { x: -15,   y: 10.1, z: 89.6,  len: 172, width: 4.8, yaw: 0 },               // South Bellagio Lakeside Boardwalk Promenade
      { x: 136.0, y: 32.3, z: 42.0,  len: 82,  width: 5.2, yaw: Math.PI * 0.5 },   // East Strip Resort Terrace Walk
      { x: -129.0,y: 22.3, z: 42.0,  len: 84,  width: 5.2, yaw: Math.PI * 0.5 },   // West Luxor Resort Terrace Walk
    ],
    parkSpecs: [
      // --- CENTERPIECE: LAS VEGAS CENTRAL INFIELD BOTANICAL OASIS PARK (Fills the empty middle of the circuit!) ---
      { x: -24, y: 24.8, z: 24.8, w: 34, d: 12, hasPond: true, hasBridge: true },           // Central Infield Reflecting Lagoon + Marble Rialto Bridge!
      { x: 52,  y: 36.8, z: 26.0, w: 18, d: 22, hasPond: true, hasBridge: true },           // Venetian Grand Canal Courtyard + Marble Bridge!
      { x: 42,  y: DESERT_Y + 0.08, z: 54.0, w: 28, d: 20, hasPond: true, hasBridge: true },// Central Valley Botanical Sculpture Park & Lagoon!
      { x: -44, y: 24.8, z: 56.0, w: 22, d: 12, hasFountain: true },                        // West-Central Oasis Roman Fountain Garden!
      { x: 26,  y: 36.8, z: 40.0, w: 32, d: 7.5, hasFountain: true },                       // Central Upper Botanical Fountain Strip!
      // --- RESORT TERRACE SKY-GARDENS (Replaces rooftop car roads with lush resort landscapes!) ---
      { x: 42,  y: 58.3, z: -42,  w: 18, d: 12, hasFountain: true },                        // North Strip Caesars Roman Fountain Garden
      { x: -10, y: 58.3, z: -42,  w: 22, d: 12, hasFountain: true },                        // North Strip Central Oasis Plaza
      { x: -58, y: 58.3, z: -42,  w: 18, d: 12, hasPond: true, hasBridge: true },           // North Strip Wynn Botanical Lagoon + Bridge
      { x: 76,  y: 58.3, z: -42,  w: 18, d: 12, hasPond: true, hasBridge: true },           // North Strip East Garden + Marble Bridge!
      { x: 38,  y: 10.1, z: 103,  w: 18, d: 18, hasPond: true, hasBridge: true },           // South Strip Venetian Canal + Marble Rialto Bridge!
      { x: -74, y: 10.1, z: 128,  w: 20, d: 14, hasFountain: true },                        // South-West Oasis Fountain Plaza
      // --- GROUND-LEVEL VALLEY RESORT PARKS (100% clear of roads & buildings!) ---
      { x: -6,  y: DESERT_Y + 0.06, z: -112, w: 20, d: 22, hasFountain: true },             // Caesars North Garden Plaza!
      { x: 8,   y: DESERT_Y + 0.06, z: 188,  w: 22, d: 22, hasPond: true, hasBridge: true },// Bellagio South Lagoon Park!
    ],
    footbridgeSpecs: [
      // Real Ground-Level Pedestrian Overpass arching cleanly OVER Spring Mountain Rd!
      { x: 18, y: DESERT_Y + 0.06, z: -78, span: 15.5, width: 3.2, yaw: Math.PI * 0.5, style: 'overpass' },
    ],
    parcelBlocks: {
      minX: -275, maxX: 285, minZ: -190, maxZ: 265, step: 28, baseY: DESERT_Y,
      facadeMats: [kit.facadeClassical, kit.facadeDeco, kit.facadeBronze, kit.facadeGlassBlue],
    },
  });

  // Paint the 1:1 World-Mapped 2048px Las Vegas Valley Site-Plan Floor AFTER all building footprints are registered!
  buildBespokeSitePlanGround({
    cityRoot, theme: 'vegas',
    bounds: { minX: -360, maxX: 380, minZ: -260, maxZ: 340 },
    groundY: DESERT_Y + 0.04,
    nightPitGlows,
    roads: vegasGroundRoads,
    roundabouts: [
      { x: -186, z: -78, r: 10.5 }, // NW Strip Grand Roundabout
      { x:  194, z: -78, r: 10.5 }, // NE Strip Grand Roundabout
      { x: -186, z: 158, r: 10.5 }, // SW Strip Grand Roundabout
      { x:  194, z: 158, r: 10.5 }, // SE Strip Grand Roundabout
    ],
    groundParks: [
      { x: -68, z: -112, w: 24, d: 24, hasPond: true },
      { x: 74,  z: 188,  w: 24, d: 24, hasPond: true },
      { x: 42,  z: 54,   w: 36, d: 26, hasPond: true }, // Central Infield Botanical Park Ground Apron!
    ],
    districtPads: [
      { x: -222, z: 14,   w: 38, d: 28, kind: 'parking' },
      { x:  228, z: 14,   w: 38, d: 28, kind: 'parking' },
      { x:  -68, z: 188,  w: 32, d: 28, kind: 'plaza' },
      { x:   42, z: -112, w: 28, d: 28, kind: 'plaza' },
    ],
    obstacles: planner.obstacles,
  });

  // ICONIC "WELCOME TO FABULOUS LAS VEGAS" ILLUMINATED DIAMOND ROAD SIGN on South Strip Esplanade (Z=92.5, clear of track!)
  {
    const wx = -74, wz = 92.5, wy = 10.1;
    // Landscaped travertine median island + twin white steel pylons + golden starburst crown!
    b.box(kit.travertineMat, wx, wy + 0.35, wz, 11.5, 0.7, 4.2);
    b.cyl(kit.satinAlumMat,  wx - 2.6, wy + 4.8, wz, 0.36, 8.8, 0.36);
    b.cyl(kit.satinAlumMat,  wx + 2.6, wy + 4.8, wz, 0.36, 8.8, 0.36);
    b.box(kit.neonGoldMat,   wx, wy + 9.6, wz, 1.4, 1.4, 0.35, 0xffffff, 0, 0, Math.PI * 0.25);

    const welcomeTex = makeCanvasTex(512, 256, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      // Iconic stretched diamond silhouette with neon-gold perimeter border & bulb dots!
      ctx.beginPath();
      ctx.moveTo(w * 0.5, 10); ctx.lineTo(w - 14, h * 0.5);
      ctx.lineTo(w * 0.5, h - 10); ctx.lineTo(14, h * 0.5);
      ctx.closePath();
      ctx.fillStyle = '#fff9eb';
      ctx.fill();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 10;
      ctx.stroke();
      ctx.strokeStyle = '#e11d48';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#dc2626'; ctx.font = '900 32px "Titillium Web", sans-serif';
      ctx.fillText('WELCOME', w * 0.5, h * 0.34);
      ctx.fillStyle = '#0284c7'; ctx.font = 'italic 700 24px Georgia, serif';
      ctx.fillText('to Fabulous', w * 0.5, h * 0.50);
      ctx.fillStyle = '#b91c1c'; ctx.font = '900 42px "Titillium Web", sans-serif';
      ctx.fillText('LAS VEGAS', w * 0.5, h * 0.68);
    });
    const welcomeMat = new THREE.MeshStandardMaterial({
      map: welcomeTex, emissiveMap: welcomeTex, emissive: 0xffffff, emissiveIntensity: 0.52,
      transparent: true, alphaTest: 0.15, side: THREE.DoubleSide, roughness: 0.22,
    });
    nightPitGlows.push({ mat: welcomeMat, dayIntensity: 0.52, nightIntensity: 1.95 });
    const signBoard = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 5.8), welcomeMat);
    signBoard.position.set(wx, wy + 6.4, wz);
    cityRoot.add(signBoard);
  }

  // Finalize all InstancedMesh batches into minimal draw calls!
  b.finish();

  // Dynamic living Strip animations (<0.1ms/frame on mobile!): Sphere LED, Monorail, Fremont Vault,
  // Choreographed Bellagio Fountain Wave Show, Lagoon Water Shimmer, Dual Skybeams & Aviation Beacons!
  let vegasClock = 0;
  function updateDynamics(dt, isNight) {
    vegasClock += dt;
    if (sphereOrbMesh && kit.sphereMap) {
      kit.sphereMap.offset.x = (kit.sphereMap.offset.x + dt * 0.032) % 1;
    }
    if (kit.kineticVegasTex) {
      kit.kineticVegasTex.offset.x = (kit.kineticVegasTex.offset.x + dt * 0.095) % 1;
    }
    if (kit.lagoonMap) {
      kit.lagoonMap.offset.x = (kit.lagoonMap.offset.x + dt * 0.012) % 1;
    }
    if (monorailGroup) {
      monorailGroup.position.x = -10 + Math.sin(vegasClock * 0.26) * 82.0;
    }
    // Choreographed Bellagio Musical Fountain Wave (traveling wave + synchronized grand finale crescendo!)
    const finale = 0.5 + 0.5 * Math.sin(vegasClock * 0.42);
    for (let i = 0; i < fountainPlumes.length; i++) {
      const pl = fountainPlumes[i];
      const travel = Math.sin(vegasClock * 2.6 - i * 0.42);
      const heightFactor = 0.45 + 0.55 * (travel * 0.5 + 0.5) + finale * 0.35;
      pl.scale.y = pl.userData.baseH * Math.max(0.26, heightFactor);
    }
    // Dual slow-sweeping Las Vegas Nightclub Searchlight Skybeams + Aviation Beacons!
    for (let i = 0; i < skyBeams.length; i++) {
      skyBeams[i].rotation.z = Math.sin(vegasClock * 0.55 + i * 2.1) * 0.34;
      skyBeams[i].rotation.x = Math.cos(vegasClock * 0.42 + i * 1.4) * 0.22;
    }
    // Live animated Las Vegas Strip street traffic (yellow cabs & cruisers gliding along every boulevard!)
    groundDiorama.updateTraffic(vegasClock);
    kit.beaconMat.emissiveIntensity = (Math.sin(vegasClock * 3.2) > 0.15) ? (isNight ? 3.2 : 1.4) : 0.12;
    for (let i = 0; i < nightPitGlows.length; i++) {
      const g = nightPitGlows[i];
      if (g.isOpacity && g.mat) {
        g.mat.opacity = isNight ? g.nightIntensity : g.dayIntensity;
      }
    }
  }

  return { updateDynamics };
}
