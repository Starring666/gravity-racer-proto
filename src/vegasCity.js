import * as THREE from 'three';
import { cityRoadKit, createCityBatcher, buildDistrict, beam } from './diorama.js?v=249';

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
    skybridgeGlassMat, skybridgeBannerMat,
    plazaMat, retainingWallMat,
    travertineMat, darkSteelMat, satinAlumMat, brushedBrassMat, eiffelIronMat, terracottaMat, roofDeckMat,
    helipadMat, teakDeckMat,
    castleWallMat, castleBlueRoofMat, castleRedRoofMat, castleGoldRoofMat, beaconMat,
    kineticVegasMat, kineticVegasTex,
    neonGoldMat, neonCyanMat, neonCrimsonMat, neonVioletMat, warmLampMat, lobbyGlowMat,
    lagoonMat, lagoonMap, fountainSprayMat, fountainMistMat, sphereMat, sphereMap,
    palmBarkMat, palmFoliageMat, aoMat,
    marquees, blades,
  };
}
export function buildLasVegasMetropolis(group, spline, hw, nightPitGlows) {
  const cityRoot = new THREE.Group();
  cityRoot.name = 'LasVegasMetropolis';
  group.add(cityRoot);

  const kit = createVegasMaterialKit(nightPitGlows);
  const b = createCityBatcher(cityRoot);
  const getTerraceY = () => 0.85;
  function addGroundAO(x, y, z, w, d) {
    b.patch(kit.aoMat, x, 0.245, z, w * 1.35, d * 1.35, 1, 0xffffff, 0, -Math.PI/2);
  }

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
  function addPlinth(x, gy, z, w, d, yaw = 0) {
    const h = gy - 0.22;
    b.boxNoCast(kit.retainingWallMat, x, 0.22 + h * 0.5, z, w + 1.2, h, d + 1.2, 0xffffff, yaw);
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
      b.box(kit.brushedBrassMat,mx,gy+h+2,mz-.42,15.8,4.35,.72);
      sm.position.set(mx, gy + h + 3.2, mz); sm.rotation.y = yaw; cityRoot.add(sm);
    }
  }

  // ARCHETYPE 3: EXCALIBUR MEDIEVAL FAIRYTALE CASTLE (Crenelated White Walls + 7 Colorful Conical Turrets!)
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
    b.cone(kit.brushedBrassMat, bx, gy + 55.0, bz, 7.2, 12.5, 7.2, 0xffffff, yaw + Math.PI * 0.25);
    b.cyl(kit.neonGoldMat,   bx, gy + 62.2, bz, 0.75, 1.4, 0.75);
  }

  const jets=[];
  // The High Roller sits broadside to the approach, above a ticket hall.
  function wheel() {
    const x=-40,z=120,y=29;
    b.box(kit.facadeDeco,x,2.25,z,23,4.1,13);
    b.box(kit.neonGoldMat,x,4.26,z,23.3,.21,13.3);
    for(const side of [-1,1]) {
      const hub=new THREE.Vector3(x+side*1.7,y,z);
      for(const sign of [-1,1]) {
        beam(b,kit.satinAlumMat,hub,new THREE.Vector3(x+side*8,.23,z+sign*6),1.08);
      }
      let prev;
      for(let i=0;i<=32;i++) {
        const a=i*Math.PI/16;
        const rim=new THREE.Vector3(hub.x,y+22*Math.sin(a),z+22*Math.cos(a));
        if(prev) beam(b,side===1?kit.neonCyanMat:kit.neonVioletMat,prev,rim,.34);
        prev=rim;
        if(i===32) continue;
        beam(b,kit.satinAlumMat,hub,rim,.088);
        if(side===1) {
          b.box(kit.satinAlumMat,x,rim.y,rim.z,3.7,.24,.24);
          if(i%2===0) {
            b.box(kit.darkSteelMat,x,rim.y-.99,rim.z,3.1,1.92,2.8);
            b.box(kit.lobbyGlowMat,x,rim.y-.89,rim.z,3.22,1.15,2.92);
            b.box(kit.neonGoldMat,x,rim.y-1.79,rim.z,3.21,.18,2.91);
          }
        }
      }
    }
    b.cyl(kit.brushedBrassMat,x,y,z,3.2,5,3.2,0xffffff,0,0,Math.PI/2);
  }
  function lagoon() {
    const x=-80,z=40;
    b.box(kit.travertineMat,x,.46,z,27,.48,26);
    b.box(kit.lagoonMat,x,.71,z,25.8,.13,24.8);
    // Stepped hotel terraces form the backdrop on the far side of the water.
    for(let wing=-2;wing<=2;wing++) {
      const px=x+wing*5.5, pz=z-12.1+.46*wing*wing, h=22-2*Math.abs(wing);
      b.box(kit.facadeClassical,px,h/2+.25,pz,5.5,h,4.35);
      b.box(kit.travertineMat,px,h+.38,pz,5.65,.46,4.62);
      b.box(kit.neonGoldMat,px,h+.68,pz,5.68,.15,4.66);
      for(const q of [-1,1]) b.box(kit.travertineMat,px+q*2.5,h/2,pz+2.23,.38,h,.45);
      b.box(kit.lobbyGlowMat,px,2.5,pz+2.35,4.5,3.58,.2);
    }
    b.box(kit.brushedBrassMat,x,18,z-9,15.5,3.8,1.8);
    b.patch(kit.marquees.bellagio,x,18,z-8.07,15,3.46,1);
    for (let i=0;i<24;i++) {
      const a=Math.PI*i/12, px=x+Math.cos(a)*10, pz=z+Math.sin(a)*8.6;
      b.cyl(i%2?kit.neonGoldMat:kit.neonCyanMat,px,.78,pz,.94,.12,.94);
      jets.push([px,pz,a]);
    }
    b.cyl(kit.brushedBrassMat,x,1,z,8,.65,8);
    b.cyl(kit.lagoonMat,x,1.4,z,7.6,.2,7.6);
    for(const q of [-1,1]) addPalmTree(x+q*13,.22,z+13,8);
  }
  function theatre() {
    const x=120,z=40;
    b.cyl(kit.facadeObsidian,x,4.8,z,28,9.2,28);
    for (let i=1;i<=3;i++) b.cyl(kit.neonGoldMat,x,i*2.4,z,28.3,.22,28.3);
    const globe=new THREE.Mesh(new THREE.SphereGeometry(15,48,32),kit.sphereMat);
    globe.position.set(x,18,z);
    cityRoot.add(globe);
    for(let i=0;i<20;i++) {
      const a=i*Math.PI/10;
      b.box(kit.brushedBrassMat,x+14*Math.cos(a),4,z-14*Math.sin(a),.65,7.6,.44,0xffffff,a);
    }
  }
  const landmarks=new Map([
    ['-40,120',wheel],
    ['120,40',theatre],['-80,40',lagoon],
    ['40,40',()=>buildTriWingResort(40,40,14,7.6,53,.5)],
    ['-40,40',()=>buildCurvedWynnCrescent(-40,40,29,54,0,kit.facadeBronze,kit.marquees.wynn)],
    ['-120,120',()=>buildAriaGlassSails(-120,120,51,Math.PI,kit.facadeGlassBlue,kit.neonCyanMat,kit.blades.grand)],
    ['-160,80',()=>buildStratosphereTower(-160,80)],
    ['0,120',()=>buildVenetianCampanile(0,120,Math.PI)],
  ]);
  const roadDetails=buildDistrict({cityRoot,spline,hw,b,kit,glows:nightPitGlows,landmarks,rand:makeSeededRand(21036),tree:addPalmTree});

  const resize=cityRoadKit(cityRoot,(b,hw)=>{
    roadDetails(b,hw);
    // A sequence of fluted brass fins follows the banking through the low bend.
    for(let s=324;s<=366;s+=3) {
      const {pos,T,R,U}=spline.sample(s);
      const lift=6.9+1.3*Math.cos((s-324)*Math.PI/21);
      const span=hw+1.35;
      const sill=pos.clone().addScaledVector(U,-.48);
      b.boxBasis(kit.brushedBrassMat,sill,.58,.39,2*span+.56,T,U,R);
      for(const side of [-1,1]) {
        const center=sill.clone().addScaledVector(U,lift/2).addScaledVector(R,side*span);
        b.boxBasis(kit.brushedBrassMat,center,.52,lift,.52,T,U,R);
        center.addScaledVector(R,-side*.26);
        b.boxBasis(kit.neonGoldMat,center,.19,lift,.13,T,U,R);
      }
      const top=sill.clone().addScaledVector(U,lift);
      b.boxBasis(kit.brushedBrassMat,top,.56,.56,2*span+.56,T,U,R);
      top.addScaledVector(U,-.32);
      b.boxBasis(s%2?kit.neonVioletMat:kit.neonGoldMat,top,.29,.14,2*span,T,U,R);
    }
  });
  resize(hw);
  b.finish();
  // Each nozzle describes a parabolic arc. The same mesh is scaled with
  // the water pressure, keeping both ends of every stream at water level.
  const curve=new THREE.QuadraticBezierCurve3(new THREE.Vector3(),new THREE.Vector3(2,2,0),new THREE.Vector3(4,0,0));
  const spray=new THREE.InstancedMesh(new THREE.TubeGeometry(curve,14,.094,5,false),kit.fountainSprayMat,jets.length);
  spray.frustumCulled=false;
  cityRoot.add(spray);
  const pose=new THREE.Object3D();
  let time=0, elapsed=0;
  function updateDynamics(dt) {
    time+=dt; elapsed+=dt;
    if (elapsed<1/24) return;
    elapsed=0;
    for(let i=0;i<jets.length;i++) {
      const [x,z,a]=jets[i];
      const h=4.8+2.4*Math.sin(3*a+time*2.6)+1.6*Math.sin(5*a-time*1.8);
      pose.position.set(x,.78,z);
      pose.rotation.y=Math.PI-a;
      pose.scale.set(1,h,1);
      pose.updateMatrix();
      spray.setMatrixAt(i,pose.matrix);
    }
    spray.instanceMatrix.needsUpdate=true;
    kit.sphereMap.offset.x=time*.018%1;
    kit.kineticVegasTex.offset.x=time*.075%1;
  }
  updateDynamics(.05);
  return {resize,updateDynamics};
}
