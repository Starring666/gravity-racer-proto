import * as THREE from 'three';

/**
 * Tokyo Metropolitan Grand Prix — Museum-Grade Condensed Urban Metropolis (src/tokyoCity.js)
 * Built on the craft discipline of src/pitSuite.js & src/vegasCity.js:
 *  - High-resolution 1024px procedural PBR CanvasTextures (albedo + bump + night emissive maps)
 *  - Unified InstancedMesh architectural batcher with exact 3D quaternion orientation
 *  - Guaranteed 4×-car-width (hw up to 4.2m) structural clearance everywhere along the 900m circuit
 *  - 6 Iconic Tokyo Landmarks: Tokyo Tower (86m), Tokyo Skytree (112m), Odaiba Rainbow Bridge,
 *    Zōjō-ji Vermilion Five-Story Pagoda & Torii Gate, Tokyo Metropolitan Gov. Twin Towers,
 *    and Tokyo Bay Waterfront with animated 48m Odaiba Ferris Wheel + Sakura Boulevards!
 *  - Seamless Day / Night mode lighting integration via tracks.js `nightPitGlows`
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

function makeSeededRand(seedInit = 20260900) {
  let s = seedInit >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Procedural PBR Material & Texture Kit tailored for Authentic Modern + Traditional Tokyo
 */
function createTokyoMaterialKit(glows) {
  const rand = makeSeededRand(888901);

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

  // 1. High-Res (1024×1024) Authentic Tokyo Curtain-Wall & Japanese Architectural Tile Facade Builder
  function buildTokyoFacade({
    baseCol, mullionCol, spandrelCol, glassTop, glassBot,
    cols = 10, rows = 18, officeClusterChance = 0.44,
    glowPalette = ['#e6f4ff', '#fff2cc', '#c7e9ff', '#ffe4b5'],
    tileLines = false, diagBrace = false, uplightHex = 'rgba(185,225,255,0.11)',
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

    aCtx.fillStyle = baseCol;
    aCtx.fillRect(0, 0, W, H);

    // Subtle Japanese ceramic micro-tile / architectural concrete panel grain
    if (tileLines) {
      for (let i = 0; i < 950; i++) {
        aCtx.fillStyle = i % 2 ? 'rgba(255,255,255,0.045)' : 'rgba(30,36,44,0.05)';
        aCtx.fillRect(rand() * W, rand() * H, 18 + rand() * 52, 2);
      }
    }

    const cw = W / cols;
    const ch = H / rows;

    for (let r = 0; r < rows; r++) {
      const y = r * ch;
      const isMech = r === Math.floor(rows * 0.50);
      // Tokyo late-night office floors often glow in coherent horizontal strips!
      const floorBusy = rand() < 0.42;

      aCtx.fillStyle = spandrelCol;
      aCtx.fillRect(0, y, W, ch * 0.28);
      aCtx.fillStyle = 'rgba(255,255,255,0.11)';
      aCtx.fillRect(0, y + 1, W, 2);
      aCtx.fillStyle = 'rgba(8,12,20,0.28)';
      aCtx.fillRect(0, y + ch * 0.28, W, 3.5);
      bCtx.fillStyle = '#dadada';
      bCtx.fillRect(0, y, W, ch * 0.27);

      eCtx.fillStyle = uplightHex;
      eCtx.fillRect(0, y + ch * 0.22, W, 3.5);

      for (let c = 0; c < cols; c++) {
        const x = c * cw;
        const padX = cw * 0.11;
        const wx = x + padX;
        const wy = y + ch * 0.31;
        const ww = cw - padX * 2;
        const wh = ch * 0.63;

        if (isMech) {
          aCtx.fillStyle = '#242a34';
          aCtx.fillRect(wx, wy, ww, wh);
          for (let ly = wy + 3; ly < wy + wh - 2; ly += 5) {
            aCtx.fillStyle = 'rgba(255,255,255,0.11)';
            aCtx.fillRect(wx + 2, ly, ww - 4, 1.8);
            bCtx.fillStyle = '#525252';
            bCtx.fillRect(wx + 2, ly, ww - 4, 2);
          }
          continue;
        }

        const gGrad = aCtx.createLinearGradient(wx, wy, wx, wy + wh);
        gGrad.addColorStop(0, glassTop);
        gGrad.addColorStop(0.58, glassBot);
        gGrad.addColorStop(1, glassTop);
        aCtx.fillStyle = gGrad;
        aCtx.fillRect(wx, wy, ww, wh);

        // Crisp pitSuite-style slanted specular sky sheen across office glazing
        aCtx.save();
        aCtx.beginPath();
        aCtx.rect(wx, wy, ww, wh);
        aCtx.clip();
        aCtx.fillStyle = 'rgba(232, 246, 255, 0.15)';
        aCtx.beginPath();
        aCtx.moveTo(wx + ww * 0.10, wy);
        aCtx.lineTo(wx + ww * 0.36, wy);
        aCtx.lineTo(wx + ww * 0.15, wy + wh);
        aCtx.lineTo(wx - ww * 0.10, wy + wh);
        aCtx.closePath();
        aCtx.fill();
        aCtx.restore();

        bCtx.fillStyle = '#303030';
        bCtx.fillRect(wx, wy, ww, wh);

        // Coherent Tokyo corporate office / Shibuya apartment lighting!
        const litProb = floorBusy ? Math.min(0.82, officeClusterChance + 0.34) : officeClusterChance * 0.48;
        if (rand() < litProb) {
          const glowCol = glowPalette[Math.floor(rand() * glowPalette.length)];
          const dim = 0.56 + rand() * 0.44;
          const blind = 0.40 + rand() * 0.52;
          const wGrad = eCtx.createLinearGradient(wx, wy, wx, wy + wh);
          wGrad.addColorStop(0, glowCol);
          wGrad.addColorStop(0.55, glowCol);
          wGrad.addColorStop(1, '#1a202c');
          eCtx.save();
          eCtx.globalAlpha = dim;
          eCtx.fillStyle = wGrad;
          eCtx.fillRect(wx + 2, wy + 2, ww - 4, wh * blind);
          // Ceiling fluorescent strip bar inside Tokyo office
          eCtx.fillStyle = '#ffffff';
          eCtx.fillRect(wx + 4, wy + 4, ww - 8, 3);
          eCtx.restore();

          aCtx.fillStyle = 'rgba(240, 248, 255, 0.14)';
          aCtx.fillRect(wx + 2, wy + 2, ww - 4, wh * blind);
        } else {
          aCtx.fillStyle = 'rgba(10, 14, 24, 0.26)';
          aCtx.fillRect(wx, wy, ww, wh * (0.28 + rand() * 0.35));
        }

        // Thin aluminum mullion + highlight edge
        aCtx.fillStyle = mullionCol;
        aCtx.fillRect(x, y, cw * 0.08, ch);
        aCtx.fillStyle = 'rgba(255,255,255,0.14)';
        aCtx.fillRect(x + cw * 0.08, y, 1.8, ch);
        bCtx.fillStyle = '#e6e6e6';
        bCtx.fillRect(x, y, cw * 0.08, ch);
      }
    }

    // Optional architectural steel diagrid bracing overlay (Mode Gakuen / Toranomon aesthetic!)
    if (diagBrace) {
      aCtx.strokeStyle = 'rgba(220, 232, 246, 0.42)';
      aCtx.lineWidth = 10;
      for (let k = -4; k <= 8; k++) {
        aCtx.beginPath(); aCtx.moveTo(k * 256, 0); aCtx.lineTo(k * 256 + 1024, 1024); aCtx.stroke();
        aCtx.beginPath(); aCtx.moveTo(k * 256 + 1024, 0); aCtx.lineTo(k * 256, 1024); aCtx.stroke();
      }
      eCtx.strokeStyle = '#000000';
      eCtx.lineWidth = 10;
      for (let k = -4; k <= 8; k++) {
        eCtx.beginPath(); eCtx.moveTo(k * 256, 0); eCtx.lineTo(k * 256 + 1024, 1024); eCtx.stroke();
        eCtx.beginPath(); eCtx.moveTo(k * 256 + 1024, 0); eCtx.lineTo(k * 256, 1024); eCtx.stroke();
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

  // Facade 1: Marunouchi / Roppongi Sleek Silver-Slate Corporate Glass Tower
  const marunouchiSet = buildTokyoFacade({
    baseCol: '#384654', mullionCol: '#a8b7c7', spandrelCol: '#293440',
    glassTop: '#1f364c', glassBot: '#537794', cols: 10, rows: 18, officeClusterChance: 0.48,
    glowPalette: ['#e6f4ff', '#fff3cf', '#cbeeff', '#ffe6b8'],
    uplightHex: 'rgba(148,215,255,0.12)',
  });
  const facadeMarunouchi = addMat({
    map: marunouchiSet.map, bumpMap: marunouchiSet.bumpMap, bumpScale: 0.036,
    emissiveMap: marunouchiSet.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.11,
    roughness: 0.16, metalness: 0.68, envMapIntensity: 1.85,
  }, 1.55, 0.11);

  // Facade 2: Shinjuku Metropolitan Granite & Micro-Tile Grid Tower (Tochō aesthetic!)
  const shinjukuSet = buildTokyoFacade({
    baseCol: '#cfd3d8', mullionCol: '#e8ecf0', spandrelCol: '#9ea6b0',
    glassTop: '#24303e', glassBot: '#46586b', cols: 10, rows: 16, officeClusterChance: 0.46,
    tileLines: true,
    glowPalette: ['#fff4d4', '#e0f2fe', '#ffe4b0'],
    uplightHex: 'rgba(255,232,190,0.14)',
  });
  const facadeShinjuku = addMat({
    map: shinjukuSet.map, bumpMap: shinjukuSet.bumpMap, bumpScale: 0.055,
    emissiveMap: shinjukuSet.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.09,
    roughness: 0.56, metalness: 0.14,
  }, 1.45, 0.09);

  // Facade 3: Shibuya / Shiodome Diagrid Smoked Glass Skyscraper (Cocoon / Toranomon style!)
  const diagridSet = buildTokyoFacade({
    baseCol: '#1b2432', mullionCol: '#64768c', spandrelCol: '#222d3e',
    glassTop: '#101d2e', glassBot: '#294563', cols: 12, rows: 18, officeClusterChance: 0.42,
    diagBrace: true,
    glowPalette: ['#7dd3fc', '#fef3c7', '#f9a8d4', '#e0f2fe'],
    uplightHex: 'rgba(100,205,255,0.14)',
  });
  const facadeDiagrid = addMat({
    map: diagridSet.map, bumpMap: diagridSet.bumpMap, bumpScale: 0.04,
    emissiveMap: diagridSet.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.13,
    roughness: 0.14, metalness: 0.78, envMapIntensity: 2.0,
  }, 1.65, 0.13);

  // Facade 4: Ginza Luxury Champagne-Timber & Limestone Boutique Tower
  const ginzaSet = buildTokyoFacade({
    baseCol: '#c6baa8', mullionCol: '#9e8462', spandrelCol: '#594b3c',
    glassTop: '#2a2e36', glassBot: '#535e6c', cols: 8, rows: 14, officeClusterChance: 0.50,
    tileLines: true,
    glowPalette: ['#ffe3a8', '#fff0cf', '#ffcf80'],
    uplightHex: 'rgba(255,216,154,0.15)',
  });
  const facadeGinza = addMat({
    map: ginzaSet.map, bumpMap: ginzaSet.bumpMap, bumpScale: 0.05,
    emissiveMap: ginzaSet.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.09,
    roughness: 0.48, metalness: 0.22,
  }, 1.46, 0.09);

  // Facade 5: Akihabara / Kabukicho Dark Charcoal Neon Commercial Building
  const akibaSet = buildTokyoFacade({
    baseCol: '#1c2028', mullionCol: '#454e5e', spandrelCol: '#282e3a',
    glassTop: '#121824', glassBot: '#263448', cols: 10, rows: 16, officeClusterChance: 0.52,
    glowPalette: ['#f9a8d4', '#67e8f9', '#fde68a', '#c4b5fd', '#ffffff'],
    uplightHex: 'rgba(244,114,182,0.14)',
  });
  const facadeAkiba = addMat({
    map: akibaSet.map, bumpMap: akibaSet.bumpMap, bumpScale: 0.032,
    emissiveMap: akibaSet.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.14,
    roughness: 0.24, metalness: 0.62, envMapIntensity: 1.7,
  }, 1.72, 0.14);

  // 2. Shuto Expressway Bilingual Overhead Highway Gantry Signs & Skybridge Glazing
  function createExpresswaySignMat(jpText, enText, routeCode, accentHex = '#22c55e') {
    const tex = makeCanvasTex(1024, 160, (ctx, w, h) => {
      // Classic authentic Japanese Shuto Expressway deep emerald-green sign board!
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#0a5c36');
      bg.addColorStop(1, '#064026');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 8;
      ctx.strokeRect(10, 10, w - 20, h - 20);

      // Left route badge (e.g. C1 / B / 11)
      ctx.fillStyle = accentHex;
      ctx.fillRect(28, 28, 124, h - 56);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.strokeRect(28, 28, 124, h - 56);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 54px "Titillium Web", sans-serif';
      ctx.fillText(routeCode, 90, h * 0.52);

      // Bilingual Japanese + English destination typography
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 56px "Noto Sans JP", "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(jpText, 182, h * 0.42);
      ctx.fillStyle = '#d1fae5';
      ctx.font = '700 32px "Titillium Web", sans-serif';
      ctx.fillText(enText, 184, h * 0.78);

      // Right downward lane arrows
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 58px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('↓  ↓', w - 102, h * 0.54);
    });
    return addMat({
      map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.36,
      roughness: 0.28, metalness: 0.15,
    }, 1.40, 0.36);
  }

  const expressSigns = {
    ginza:    createExpresswaySignMat('銀座 · 渋谷',     'GINZA  ·  SHIBUYA  ·  TOKYO GP', 'C1', '#0ea5e9'),
    shinjuku: createExpresswaySignMat('新宿 · 東京タワー', 'SHINJUKU  ·  TOKYO TOWER',       '4',  '#ef4444'),
    odaiba:   createExpresswaySignMat('お台場 · 湾岸線',  'ODAIBA  ·  WANGAN BAYFRONT',     'B',  '#3b82f6'),
    rainbow:  createExpresswaySignMat('レインボーブリッジ', 'RAINBOW BRIDGE  ·  MARUNOUCHI',  '11', '#f59e0b'),
  };

  // Authentic Japanese Vertical Kanji / Katakana Neon Blade Signs!
  function createKanjiBladeMat(chars, bgHex, borderHex, textHex = '#ffffff') {
    const tex = makeCanvasTex(160, 640, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, '#090b12');
      g.addColorStop(0.5, bgHex);
      g.addColorStop(1, '#090b12');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = borderHex;
      ctx.lineWidth = 9;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.fillStyle = textHex;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const step = (h - 60) / Math.max(1, chars.length);
      ctx.font = `900 ${Math.min(82, Math.floor(step * 0.80))}px "Noto Sans JP", "PingFang SC", "Microsoft YaHei", sans-serif`;
      for (let i = 0; i < chars.length; i++) {
        ctx.fillText(chars[i], w * 0.5, 36 + step * (i + 0.5));
      }
    });
    return addMat({
      map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.48, roughness: 0.22,
    }, 1.85, 0.48);
  }

  const kanjiBlades = {
    tokyo:    createKanjiBladeMat(['東', '京', 'G', 'P'],       '#280d18', '#f43f5e', '#fff5f7'),
    shinjuku: createKanjiBladeMat(['新', '宿', '大', '通'],      '#0d1d36', '#38bdf8', '#f0f9ff'),
    shibuya:  createKanjiBladeMat(['渋', '谷', '駅', '前'],      '#2a142c', '#f472b6', '#fdf2f8'),
    ginza:    createKanjiBladeMat(['銀', '座', '中', '央'],      '#261c0e', '#fbbf24', '#fffbeb'),
    wangan:   createKanjiBladeMat(['湾', '岸', '高', '速'],      '#0b242a', '#2dd4bf', '#f0fdfa'),
    akiba:    createKanjiBladeMat(['秋', '葉', '原'],           '#221032', '#c084fc', '#faf5ff'),
  };

  // Shibuya / Ginza Glowing Corner Media Billboards!
  function createMediaScreenMat(title, subtitle, c1, c2, accent) {
    const tex = makeCanvasTex(768, 256, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, c1);
      g.addColorStop(1, c2);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      // Dynamic Japanese cyberpunk / F1 diagonal accent slashes
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, w, 12);
      ctx.fillRect(0, h - 12, w, 12);
      for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.translate(32 + i * 24, 28);
        ctx.transform(1, 0, -0.35, 1, 0, 0);
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.fillRect(0, 0, 12, h - 56);
        ctx.restore();
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 72px "Noto Sans JP", "Titillium Web", sans-serif';
      ctx.fillText(title, w * 0.5, h * 0.42, w - 80);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 30px "Titillium Web", sans-serif';
      ctx.fillText(subtitle, w * 0.5, h * 0.76, w - 90);
      // Subtle LED pixel scanlines
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      for (let y = 0; y < h; y += 5) ctx.fillRect(0, y, w, 1.5);
    });
    return addMat({
      map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.48, roughness: 0.24,
    }, 1.65, 0.48);
  }

  const billboards = {
    shibuya: createMediaScreenMat('渋谷 · TOKYO GP', 'SHIBUYA SCRAMBLE · 900M CIRCUIT', '#4c1d95', '#be185d', '#38bdf8'),
    ginza:   createMediaScreenMat('GINZA GRAND PRIX', '丸の内 · 銀座 · 首都高 C1', '#111827', '#1e3a5f', '#f59e0b'),
    wangan:  createMediaScreenMat('東京湾岸 · ODAIBA', 'RAINBOW BRIDGE NIGHT SECTOR', '#0c4a6e', '#1e1b4b', '#22d3ee'),
    tower:   createMediaScreenMat('TOKYO TOWER', '芝公園 · 増上寺 · SHIBA SECTOR', '#450a0a', '#7c2d12', '#fbbf24'),
  };

  // 3. Tokyo Bay Shimmering Waterfront, Shibuya Scramble Asphalt & Urban Granite Paving
  const tokyoBayTex = makeCanvasTex(1024, 1024, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#0c5270');
    g.addColorStop(0.5, '#0a435e');
    g.addColorStop(1, '#072d42');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2400; i++) {
      ctx.fillStyle = i % 3 === 0 ? 'rgba(186,236,255,0.14)' : 'rgba(6,24,38,0.16)';
      ctx.fillRect(rand() * w, rand() * h, 16 + rand() * 52, 1.8);
    }
    // Subtle city-skyline water shimmer reflections
    for (let i = 0; i < 14; i++) {
      const rx = (i + 0.5) * (w / 14);
      const rg = ctx.createRadialGradient(rx, h * 0.28, 6, rx, h * 0.28, 86);
      rg.addColorStop(0, i % 2 ? 'rgba(255,214,148,0.22)' : 'rgba(125,211,252,0.22)');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(rx - 86, 0, 172, h * 0.65);
    }
  }, 4, 3);
  const tokyoBayMat = addMat({
    map: tokyoBayTex, bumpMap: tokyoBayTex, bumpScale: 0.035,
    emissiveMap: tokyoBayTex, emissive: 0x38bdf8, emissiveIntensity: 0.06,
    roughness: 0.08, metalness: 0.34, envMapIntensity: 2.2,
  }, 0.65, 0.06);

  // Crisp Japanese Urban Granite Plaza & Asphalt City Ground
  const cityGroundTex = makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#363b44';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 3600; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
      ctx.fillRect(rand() * w, rand() * h, 2, 2);
    }
    // Clean Tokyo avenue grid markings
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.14)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= w; i += 64) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
    }
  }, 16, 16);
  const cityGroundMat = new THREE.MeshStandardMaterial({
    map: cityGroundTex, bumpMap: cityGroundTex, bumpScale: 0.025, roughness: 0.86, metalness: 0.06,
  });

  // Shibuya Scramble Diagonal Zebra Crossing Texture!
  const scrambleTex = makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#2b303a';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
      ctx.fillRect(rand() * w, rand() * h, 2, 2);
    }
    ctx.fillStyle = 'rgba(248, 250, 252, 0.86)';
    // 4 perimeter crosswalks + iconic central X diagonal scramble stripes!
    for (let x = 80; x < 432; x += 26) {
      ctx.fillRect(x, 34, 14, 52);
      ctx.fillRect(x, h - 86, 14, 52);
      ctx.fillRect(34, x, 52, 14);
      ctx.fillRect(w - 86, x, 52, 14);
    }
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    for (const rot of [Math.PI * 0.25, -Math.PI * 0.25]) {
      ctx.save();
      ctx.rotate(rot);
      for (let d = -180; d <= 180; d += 26) {
        ctx.fillRect(d - 6, -24, 13, 48);
      }
      ctx.restore();
    }
    ctx.restore();
  });
  const scrambleMat = new THREE.MeshStandardMaterial({
    map: scrambleTex, roughness: 0.82, metalness: 0.05,
  });

  const plazaTex = makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#b9bcc2';
    ctx.fillRect(0, 0, w, h);
    const tile = 32;
    for (let y = 0; y < h; y += tile) {
      for (let x = 0; x < w; x += tile) {
        const sh = (Math.floor(x / tile) + Math.floor(y / tile)) % 2 === 0 ? 10 : -8;
        ctx.fillStyle = `rgb(${182 + sh}, ${186 + sh}, ${192 + sh})`;
        ctx.fillRect(x + 1, y + 1, tile - 2, tile - 2);
      }
    }
  }, 8, 8);
  const plazaMat = new THREE.MeshStandardMaterial({
    map: plazaTex, bumpMap: plazaTex, bumpScale: 0.02, roughness: 0.76, metalness: 0.06,
  });

  // Architectural Japanese Concrete & Stone Retaining Wall (with Imperial Moat / Shuto Express panels!)
  const wallAlb = makeCanvasTex(1024, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#c8ccd2');
    g.addColorStop(0.82, '#9fa6b0');
    g.addColorStop(1, '#717882');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) {
      ctx.fillStyle = 'rgba(30,36,44,0.22)';
      ctx.fillRect(0, y, w, 2);
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(0, y + 2, w, 1.5);
    }
    for (let x = 0; x < w; x += 128) {
      ctx.fillStyle = 'rgba(26,32,40,0.26)';
      ctx.fillRect(x, 0, 4, h);
      ctx.fillStyle = 'rgba(24, 30, 38, 0.20)';
      ctx.fillRect(x + 20, 44, 88, h - 88);
      for (let lx = x + 28; lx < x + 104; lx += 8) {
        ctx.fillStyle = 'rgba(15,20,28,0.15)';
        ctx.fillRect(lx, 48, 3, h - 96);
      }
    }
  }, 6, 2);
  const wallEmi = makeCanvasTex(1024, 512, (ctx, w, h) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 128) {
      const wg = ctx.createRadialGradient(x + 64, 48, 4, x + 64, 130, 115);
      wg.addColorStop(0, 'rgba(215, 236, 255, 0.52)');
      wg.addColorStop(0.6, 'rgba(148, 200, 255, 0.16)');
      wg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = wg;
      ctx.fillRect(x + 14, 32, 100, 220);
    }
  }, 6, 2);
  const retainingWallMat = addMat({
    map: wallAlb, bumpMap: wallAlb, bumpScale: 0.04,
    emissiveMap: wallEmi, emissive: 0xffffff, emissiveIntensity: 0.0,
    roughness: 0.78, metalness: 0.08,
  }, 0.78, 0.0);

  // 4. Signature Materials (Tokyo Tower Vermilion/White, Skytree White, Pagoda Kawara Slate, Sakura, Helipad)
  const concreteTrimMat = new THREE.MeshStandardMaterial({
    color: 0xdce1e8, map: wallAlb, bumpMap: wallAlb, bumpScale: 0.015, roughness: 0.68, metalness: 0.08,
  });
  const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x242a34, roughness: 0.34, metalness: 0.78 });
  const satinAlumMat = new THREE.MeshStandardMaterial({ color: 0xd0d8e2, roughness: 0.26, metalness: 0.78, envMapIntensity: 1.5 });
  const towerRedMat = new THREE.MeshStandardMaterial({ color: 0xe63b24, roughness: 0.36, metalness: 0.45 });
  const towerWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.34, metalness: 0.38 });
  const skytreeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xeaf1f7, roughness: 0.28, metalness: 0.52, envMapIntensity: 1.4 });
  const vermilionWoodMat = new THREE.MeshStandardMaterial({ color: 0xc83222, roughness: 0.52, metalness: 0.08 });
  const pagodaPlasterMat = new THREE.MeshStandardMaterial({ color: 0xf2ede4, roughness: 0.80, metalness: 0.02 });
  const kawaraRoofMat = new THREE.MeshStandardMaterial({ color: 0x2f3640, roughness: 0.58, metalness: 0.22 });
  const brushedGoldMat = new THREE.MeshStandardMaterial({ color: 0xe2b755, roughness: 0.22, metalness: 0.88, envMapIntensity: 1.6 });

  const roofDeckTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#4e545e';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 1600; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
      ctx.fillRect(rand() * w, rand() * h, 2, 2);
    }
  }, 2, 2);
  const roofDeckMat = new THREE.MeshStandardMaterial({ map: roofDeckTex, roughness: 0.88, metalness: 0.06 });

  const helipadTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#343b46';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 10;
    ctx.beginPath(); ctx.arc(w * 0.5, h * 0.5, w * 0.39, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(w * 0.36, h * 0.27); ctx.lineTo(w * 0.36, h * 0.73);
    ctx.moveTo(w * 0.64, h * 0.27); ctx.lineTo(w * 0.64, h * 0.73);
    ctx.moveTo(w * 0.36, h * 0.50); ctx.lineTo(w * 0.64, h * 0.50);
    ctx.stroke();
  });
  const helipadMat = new THREE.MeshStandardMaterial({ map: helipadTex, roughness: 0.78, metalness: 0.08 });

  const canopyTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#f4f7fb');
    g.addColorStop(0.5, '#e2e8f0');
    g.addColorStop(1, '#cbd5e1');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(30,41,59,0.22)';
    for (let x = 0; x < w; x += 32) ctx.fillRect(x, 0, 3, h);
  }, 4, 1);
  const grandstandRoofMat = new THREE.MeshStandardMaterial({ map: canopyTex, roughness: 0.40, metalness: 0.14 });

  const standTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#2b313c';
    ctx.fillRect(0, 0, w, h);
    const pal = ['#e11d48', '#f8fafc', '#1e293b', '#0ea5e9'];
    for (let y = 0; y < h; y += 16) {
      ctx.fillStyle = '#181c24';
      ctx.fillRect(0, y, w, 5);
      for (let x = 0; x < w; x += 12) {
        ctx.fillStyle = ((x / 12) % 10 === 0) ? '#9ca3af' : pal[(Math.floor(y / 16) + Math.floor(x / 36)) % pal.length];
        ctx.fillRect(x + 1, y + 5, 9, 9);
      }
    }
  }, 4, 2);
  const grandstandSeatMat = new THREE.MeshStandardMaterial({ map: standTex, roughness: 0.72, metalness: 0.08 });

  // Single-plane semi-transparent FIA Catch Fence
  const fenceTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(218, 226, 238, 0.36)';
    ctx.lineWidth = 1.0;
    for (let x = 0; x < w; x += 12) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y < h; y += 12) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    ctx.fillStyle = 'rgba(232, 238, 246, 0.78)';
    ctx.fillRect(0, 0, w, 5);
    ctx.fillRect(0, h - 5, w, 5);
    ctx.fillStyle = 'rgba(232, 238, 246, 0.52)';
    for (const fy of [0.28, 0.54, 0.78]) ctx.fillRect(0, h * fy, w, 2);
  }, 4, 1);
  const catchFenceMat = new THREE.MeshBasicMaterial({
    map: fenceTex, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false,
  });

  // Sakura Cherry-Blossom Canopy, Ginkgo Green & Bark + Ground Contact AO Decal
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x4f3e33, roughness: 0.90, metalness: 0.02 });
  const sakuraMat = new THREE.MeshStandardMaterial({ color: 0xf7b8cc, roughness: 0.72, metalness: 0.02 });
  const parkGreenMat = new THREE.MeshStandardMaterial({ color: 0x3b7a48, roughness: 0.76, metalness: 0.02 });

  const aoTex = makeCanvasTex(64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, 'rgba(8, 10, 14, 0.62)');
    g.addColorStop(0.55, 'rgba(8, 10, 14, 0.26)');
    g.addColorStop(1, 'rgba(8, 10, 14, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  });
  const aoMat = new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, depthWrite: false });

  // 5. Luminous Tokyo Neon & Landmark Night Illumination Accents
  const neonCyanMat    = addMat({ color: 0xcffafe, emissive: 0x38bdf8, emissiveIntensity: 0.45, roughness: 0.22 }, 2.3, 0.45);
  const neonSakuraMat  = addMat({ color: 0xfce7f3, emissive: 0xf472b6, emissiveIntensity: 0.44, roughness: 0.24 }, 2.3, 0.44);
  const neonCrimsonMat = addMat({ color: 0xffe4e6, emissive: 0xf43f5e, emissiveIntensity: 0.46, roughness: 0.24 }, 2.4, 0.46);
  const neonAmberMat   = addMat({ color: 0xfff3c4, emissive: 0xffa726, emissiveIntensity: 0.46, roughness: 0.24 }, 2.4, 0.46);
  const neonVioletMat  = addMat({ color: 0xf3e8ff, emissive: 0xa855f7, emissiveIntensity: 0.42, roughness: 0.24 }, 2.2, 0.42);
  const warmLampMat    = addMat({ color: 0xfff5dc, emissive: 0xffd28a, emissiveIntensity: 0.42, roughness: 0.20 }, 2.5, 0.42);
  // Crisp Architectural Illuminated Lobby & Observation Deck Glazing (replaces flat solid cream blocks!)
  const lobbyGlassAlb = makeCanvasTex(512, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#ffe8be');
    g.addColorStop(0.5, '#d6b482');
    g.addColorStop(1, '#3b3228');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1f252f';
    for (let x = 0; x < w; x += 48) ctx.fillRect(x, 0, 6, h);
    ctx.fillRect(0, 0, w, 14);
    ctx.fillRect(0, h * 0.58, w, 6);
    ctx.fillRect(0, h - 14, w, 14);
  }, 2, 1);
  const lobbyGlassEmi = makeCanvasTex(512, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#fff2d0');
    g.addColorStop(0.65, '#ffc870');
    g.addColorStop(1, '#3a220c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#000000';
    for (let x = 0; x < w; x += 48) ctx.fillRect(x - 1, 0, 8, h);
    ctx.fillRect(0, 0, w, 14);
    ctx.fillRect(0, h * 0.58, w, 6);
    ctx.fillRect(0, h - 14, w, 14);
  }, 2, 1);
  const lobbyGlowMat = addMat({
    map: lobbyGlassAlb, emissiveMap: lobbyGlassEmi, emissive: 0xffffff, emissiveIntensity: 0.25,
    roughness: 0.16, metalness: 0.48,
  }, 1.55, 0.25);

  return {
    facadeMarunouchi, facadeShinjuku, facadeDiagrid, facadeGinza, facadeAkiba,
    expressSigns, kanjiBlades, billboards,
    tokyoBayMat, tokyoBayTex, cityGroundMat, scrambleMat, plazaMat, retainingWallMat,
    concreteTrimMat, darkSteelMat, satinAlumMat, towerRedMat, towerWhiteMat, skytreeWhiteMat,
    vermilionWoodMat, pagodaPlasterMat, kawaraRoofMat, brushedGoldMat,
    roofDeckMat, helipadMat, grandstandRoofMat, grandstandSeatMat, catchFenceMat,
    barkMat, sakuraMat, parkGreenMat, aoMat,
    neonCyanMat, neonSakuraMat, neonCrimsonMat, neonAmberMat, neonVioletMat, warmLampMat, lobbyGlowMat,
  };
}

/**
 * InstancedMesh Architectural Batcher (supporting Euler + Exact 3D Orthonormal-Basis Placement!)
 */
function createCityBatcher(parent) {
  const batches = new Map();
  const pose = new THREE.Object3D();
  const tmpM = new THREE.Matrix4();
  const tmpS = new THREE.Vector3();
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 14);
  const sphereGeo = new THREE.IcosahedronGeometry(0.5, 1);
  const planeGeo = new THREE.PlaneGeometry(1, 1);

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

  function boxBasis(mat, pos, sx, sy, sz, axisX, axisY, axisZ, color = 0xffffff, castShad = true) {
    tmpM.makeBasis(axisX, axisY, axisZ);
    tmpS.set(sx, sy, sz);
    tmpM.scale(tmpS);
    tmpM.setPosition(pos);
    pushMatrix(boxGeo, castShad, mat, tmpM, color);
  }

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
    blossom: addKind(sphereGeo, true),
    patch: addKind(planeGeo, false),
    finish,
  };
}

/**
 * Main Tokyo Metropolitan Grand Prix Builder — tightly wraps the entire 900m `tokyo` circuit
 * Strictly respects MAX 4× car width (hw up to 4.2m) + Pit Lane & P-Room Garage envelope!
 */
export function buildTokyoMetropolis(group, spline, hw, nightPitGlows) {
  const cityRoot = new THREE.Group();
  cityRoot.name = 'TokyoMetropolis';
  group.add(cityRoot);

  const kit = createTokyoMaterialKit(nightPitGlows);
  const b = createCityBatcher(cityRoot);

  // Enforce clearance assuming AT LEAST 4× car width (CAR_WIDTH=1.5 -> max base hw=3.0m) so widening to 4× NEVER clips!
  const safeBaseHW = Math.max(hw, 3.05);

  const samples = [];
  for (let s = 0; s < spline.length; s += 2.0) {
    const fr = spline.sample(s);
    samples.push({
      s,
      x: fr.pos.x,
      y: fr.pos.y,
      z: fr.pos.z,
      w: safeBaseHW * (fr.widthMult || 1.0),
    });
  }

  function minDistToTrack(x, z) {
    let bestD = Infinity;
    let bestY = 14;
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
    // Keep 900m Pit Lane & 5 P-Room Garages (s=806..900 -> X in [-98, +10], Z in [-6, +26]) 100% clear even at 4× width!
    if (x + halfW > -98 && x - halfW < 10 && z + halfD > -6 && z - halfD < 26) return false;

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

  const GROUND_Y = 5.0;
  const BAY_Y = 6.2;

  function getTerraceY(x, z) {
    const info = minDistToTrack(x, z);
    if (info.dist < 54) {
      return Math.max(GROUND_Y + 2.0, info.trackY - 1.5);
    }
    const u = THREE.MathUtils.clamp((info.dist - 54) / 72, 0, 1);
    return THREE.MathUtils.lerp(Math.max(GROUND_Y + 2.5, info.trackY - 2.0), GROUND_Y + 1.5, u);
  }

  function addGroundAO(x, y, z, w, d) {
    b.patch(kit.aoMat, x, y + 0.06, z, w * 1.24, d * 1.24, 1, 0xffffff, 0, -Math.PI * 0.5);
  }

  // --- 1. Tokyo Urban Ground Plane + Shimmering Tokyo Bay Waterfront + Stepped City Terraces ---
  const urbanBase = new THREE.Mesh(new THREE.PlaneGeometry(1300, 1300), kit.cityGroundMat);
  urbanBase.rotation.x = -Math.PI * 0.5;
  urbanBase.position.set(25, GROUND_Y, 60);
  urbanBase.receiveShadow = true;
  cityRoot.add(urbanBase);

  // Shimmering Tokyo Bay extending seamlessly across South & South-West waterfront (ZERO plane overlap!)
  const baySouth = new THREE.Mesh(new THREE.PlaneGeometry(1300, 440), kit.tokyoBayMat);
  baySouth.rotation.x = -Math.PI * 0.5;
  baySouth.position.set(20, BAY_Y, 378);
  baySouth.receiveShadow = true;
  cityRoot.add(baySouth);

  const bayWest = new THREE.Mesh(new THREE.PlaneGeometry(360, 218), kit.tokyoBayMat);
  bayWest.rotation.x = -Math.PI * 0.5;
  bayWest.position.set(-290, BAY_Y, 49);
  bayWest.receiveShadow = true;
  cityRoot.add(bayWest);

  // Concrete seawall promenade separating Tokyo Bay from the South Odaiba Track Esplanade
  b.boxNoCast(kit.concreteTrimMat, 25, GROUND_Y + 2.2, 160, 420, 4.4, 3.6);
  b.boxNoCast(kit.neonCyanMat,     25, GROUND_Y + 4.45, 161.6, 418, 0.20, 0.22);

  // Subtle distant Mount Fuji silhouette on the far Western horizon (iconic Tokyo clear-day postcard touch!)
  {
    const fujiBase = new THREE.Mesh(
      new THREE.CylinderGeometry(24, 165, 92, 16),
      new THREE.MeshStandardMaterial({ color: 0x6c7c94, roughness: 0.94, metalness: 0.02 })
    );
    fujiBase.position.set(-465, GROUND_Y + 42, -165);
    cityRoot.add(fujiBase);
    const fujiSnow = new THREE.Mesh(
      new THREE.CylinderGeometry(23.5, 58, 28, 16),
      new THREE.MeshStandardMaterial({ color: 0xeef4fb, roughness: 0.85, metalness: 0.02 })
    );
    fujiSnow.position.set(-465, GROUND_Y + 76, -165);
    cityRoot.add(fujiSnow);
  }

  // Real Grounded Terraced Urban Pads (with horizontal cornice belts so tall walls never stretch!)
  const terracePads = [];
  function addTerracePad(x, topY, z, w, d, customMat = null) {
    terracePads.push({ x, topY, z, hw: w * 0.5, hd: d * 0.5 });
    const h = Math.max(2, topY - GROUND_Y);
    b.boxNoCast(kit.retainingWallMat, x, GROUND_Y + h * 0.5, z, w, h, d);
    for (let cy = GROUND_Y + 9; cy < topY - 2; cy += 9) {
      b.boxNoCast(kit.concreteTrimMat, x, cy, z, w + 0.85, 0.52, d + 0.85);
      b.boxNoCast(kit.darkSteelMat,    x, cy - 0.36, z, w + 0.55, 0.22, d + 0.55);
    }
    b.boxNoCast(kit.concreteTrimMat, x, topY + 0.14, z, w + 0.6, 0.28, d + 0.6);
    const surf = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.4, d - 0.4), customMat || kit.plazaMat);
    surf.rotation.x = -Math.PI * 0.5;
    surf.position.set(x, topY + 0.30, z);
    surf.receiveShadow = true;
    cityRoot.add(surf);
  }

  // Terraces tightly filling Tokyo's Infield & Perimeter Districts (clear of all 900m track grades!)
  addTerracePad(15,  55.0, -48, 225, 42);             // North Marunouchi & Tochō Government Plaza
  addTerracePad(85,  42.0, 48,  106, 52);             // Central-East Roppongi Hills Courtyard
  addTerracePad(-18, 30.0, 68,  122, 66);             // Central-West Akasaka / Imperial Garden Terrace
  addTerracePad(96,  23.5, 102, 86,  42, kit.parkGreenMat); // Shiba Park & Zōjō-ji Temple / Tokyo Tower Park!
  addTerracePad(218, 36.0, 56,  52,  148);            // East Shinjuku & Skytree Skyline Terrace
  addTerracePad(-182, 34.0, 52, 48,  120);            // West Imperial / Wangan Horizon Terrace
  // Shibuya Scramble Crossing Plaza right beside the Ginza/Shibuya North-East corner!
  addTerracePad(122, 54.0, -44, 34, 34, kit.scrambleMat);
  // Odaiba Island Waterfront Promenade (home of the Giant Ferris Wheel!)
  addTerracePad(-92, 9.2, 182, 86, 44);
  addTerracePad(48,  9.2, 184, 118, 42);

  // --- 2. Sculpted Tokyo Micro-Architecture: Sakura Trees, Ginkgo Trees & Street Lamps ---

  function addSakuraTree(x, baseY, z, height = 7.4, isSakura = true) {
    addGroundAO(x, baseY, z, 3.8, 3.8);
    b.box(kit.concreteTrimMat, x, baseY + 0.32, z, 1.5, 0.64, 1.5);
    b.cyl(kit.barkMat, x, baseY + height * 0.34, z, 0.36, height * 0.56, 0.36);
    const mat = isSakura ? kit.sakuraMat : kit.parkGreenMat;
    const c1 = isSakura ? 0xfbcfe8 : 0x4d9458;
    const c2 = isSakura ? 0xf9a8d4 : 0x367342;
    const cy = baseY + height * 0.68;
    // Layered organic cloud canopy clusters (iconic blooming Japanese Sakura silhouette!)
    b.blossom(mat, x, cy + 0.85, z, 3.4, 2.3, 3.4, c1);
    b.blossom(mat, x + 1.35, cy + 0.15, z + 0.65, 2.7, 1.9, 2.7, c2);
    b.blossom(mat, x - 1.30, cy + 0.25, z + 0.80, 2.6, 1.8, 2.6, c1);
    b.blossom(mat, x + 0.35, cy + 0.20, z - 1.35, 2.7, 1.9, 2.7, c2);
    b.blossom(mat, x - 0.95, cy - 0.10, z - 1.05, 2.3, 1.6, 2.3, c1);
  }

  function addTokyoStreetLamp(x, baseY, z, yaw = 0) {
    addGroundAO(x, baseY, z, 1.3, 1.3);
    b.cyl(kit.darkSteelMat, x, baseY + 0.45, z, 0.36, 0.90, 0.36);
    b.cyl(kit.darkSteelMat, x, baseY + 3.0, z, 0.14, 5.1, 0.14);
    b.box(kit.satinAlumMat, x, baseY + 5.55, z, 1.45, 0.12, 0.14, 0xffffff, yaw);
    const dx = Math.cos(yaw) * 0.66;
    const dz = Math.sin(yaw) * 0.66;
    b.box(kit.warmLampMat, x + dx, baseY + 5.45, z + dz, 0.42, 0.12, 0.22, 0xffffff, yaw);
    b.box(kit.warmLampMat, x - dx, baseY + 5.45, z - dz, 0.42, 0.12, 0.22, 0xffffff, yaw);
  }

  // Sleek F1 Street-Circuit Cantilever Floodlight Stanchion mounted cleanly to outer deck edge!
  function addTrackCantileverLamp(fr, side, wTrack) {
    const basePos = fr.pos.clone().addScaledVector(fr.R, side * (wTrack + 0.92));
    const yaw = Math.atan2(-fr.T.z, fr.T.x);
    b.cyl(kit.darkSteelMat, basePos.x, basePos.y + 3.1, basePos.z, 0.13, 6.4, 0.13);
    b.cyl(kit.satinAlumMat, basePos.x, basePos.y + 0.45, basePos.z, 0.21, 0.65, 0.21);
    const armX = basePos.x - fr.R.x * side * 1.15;
    const armZ = basePos.z - fr.R.z * side * 1.15;
    b.box(kit.darkSteelMat, armX, basePos.y + 6.15, armZ, 0.14, 0.12, 2.35, 0xffffff, yaw);
    const headX = basePos.x - fr.R.x * side * 2.15;
    const headZ = basePos.z - fr.R.z * side * 2.15;
    b.box(kit.darkSteelMat, headX, basePos.y + 6.12, headZ, 0.85, 0.14, 0.48, 0xffffff, yaw);
    b.box(kit.warmLampMat,  headX, basePos.y + 6.02, headZ, 0.72, 0.08, 0.36, 0xffffff, yaw);
  }

  /**
   * Detailed Multi-Tiered Tokyo High-Rise Skyscraper Builder:
   *  - Grounded plinth with cornice bands + illuminated retail podium & awning
   *  - 1024px PBR textured curtain-wall shaft (supports 'standard' | 'setback' | 'spire' | 'twin')
   *  - 4 real perimeter parapet rim walls revealing recessed dark roof membrane + helipads / rooftop gardens / chillers
   *  - Optional Vertical Japanese Kanji Neon Blade Sign & Glowing Media Billboard!
   */
  function addTokyoSkyscraper({
    x, z, w, d, h, yaw = 0,
    facadeMat, trimMat = kit.concreteTrimMat, accentMat = kit.neonCyanMat,
    bladeMat = null, billboardMat = null, faceSign = 1,
    style = 'setback', baseOverrideY = null,
  }) {
    const groundY = baseOverrideY !== null ? baseOverrideY : getTerraceY(x, z);
    const foundH = Math.max(1.5, groundY - GROUND_Y);
    b.boxNoCast(kit.retainingWallMat, x, GROUND_Y + foundH * 0.5, z, w + 1.2, foundH, d + 1.2, 0xffffff, yaw);
    addGroundAO(x, groundY, z, w + 2.2, d + 2.2);

    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const localToW = (lx, lz) => [x + lx * cosY + lz * sinY, z - lx * sinY + lz * cosY];

    // 1) Illuminated Tokyo Retail Podium & Recessed Glass Lobby Entrance
    const podH = Math.min(5.6, h * 0.20);
    b.box(trimMat, x, groundY + podH * 0.5, z, w + 0.8, podH, d + 0.8, 0xffffff, yaw);
    const [lobX, lobZ] = localToW(0, faceSign * (d * 0.5 + 0.42));
    b.box(kit.lobbyGlowMat, lobX, groundY + podH * 0.44, lobZ, w * 0.72, podH * 0.64, 0.16, 0xffffff, yaw);
    const [awnX, awnZ] = localToW(0, faceSign * (d * 0.5 + 1.35));
    b.box(kit.darkSteelMat, awnX, groundY + podH * 0.78, awnZ, w * 0.62, 0.28, 2.0, 0xffffff, yaw);
    b.box(accentMat, x, groundY + podH + 0.22, z, w + 1.0, 0.16, d + 1.0, 0xffffff, yaw);

    // 2) Main Architectural Curtain-Wall Shaft (UV-proportional per building!)
    function addTexturedBox(vx, vy, vz, vw, vh, vd, vYaw) {
      const geo = new THREE.BoxGeometry(vw, vh, vd);
      const uv = geo.attributes.uv;
      const repU = Math.max(1, Math.round(vw / 10.5));
      const repV = Math.max(1, Math.round(vh / 16.5));
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * repU, uv.getY(i) * repV);
      const m = new THREE.Mesh(geo, facadeMat);
      m.position.set(vx, vy, vz);
      m.rotation.y = vYaw;
      m.castShadow = true;
      m.receiveShadow = true;
      cityRoot.add(m);
    }

    const shaftH = style === 'setback' || style === 'spire' ? (h - podH) * 0.74 : (h - podH);
    const shaftY = groundY + podH + shaftH * 0.5;
    addTexturedBox(x, shaftY, z, w, shaftH, d, yaw);

    // Structural vertical corner fins & mechanical belt band
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const [cx, cz] = localToW(sx * (w * 0.5 + 0.06), sz * (d * 0.5 + 0.06));
        b.box(trimMat, cx, shaftY, cz, 0.75, shaftH + 0.3, 0.75, 0xffffff, yaw);
      }
    }
    if (shaftH > 20) {
      b.box(kit.darkSteelMat, x, groundY + podH + shaftH * 0.52, z, w + 0.55, 0.60, d + 0.55, 0xffffff, yaw);
    }

    // 3) Stepped Upper Crown / Penthouse + Real 4-Wall Recessed Parapet Rooftop!
    let roofTopY = groundY + podH + shaftH;
    let roofW = w, roofD = d;
    if ((style === 'setback' || style === 'spire') && h > 18) {
      const crownH = (h - podH) * 0.26;
      roofW = w * 0.76;
      roofD = d * 0.76;
      addTexturedBox(x, roofTopY + crownH * 0.5, z, roofW, crownH, roofD, yaw);
      b.box(trimMat, x, roofTopY + 0.34, z, w + 0.4, 0.68, d + 0.4, 0xffffff, yaw);
      b.box(accentMat, x, roofTopY + 0.74, z, w + 0.22, 0.20, d + 0.22, 0xffffff, yaw);
      roofTopY += crownH;
    }

    // Recessed dark roof deck + 4 real parapet walls + neon rim
    b.box(kit.roofDeckMat, x, roofTopY + 0.14, z, roofW - 0.5, 0.28, roofD - 0.5, 0xffffff, yaw);
    const parT = 0.52, parH = 0.84;
    const [pNx, pNz] = localToW(0, -roofD * 0.5 + parT * 0.5);
    const [pSx, pSz] = localToW(0,  roofD * 0.5 - parT * 0.5);
    const [pWx, pWz] = localToW(-roofW * 0.5 + parT * 0.5, 0);
    const [pEx, pEz] = localToW( roofW * 0.5 - parT * 0.5, 0);
    b.box(trimMat, pNx, roofTopY + parH * 0.5, pNz, roofW + 0.28, parH, parT, 0xffffff, yaw);
    b.box(trimMat, pSx, roofTopY + parH * 0.5, pSz, roofW + 0.28, parH, parT, 0xffffff, yaw);
    b.box(trimMat, pWx, roofTopY + parH * 0.5, pWz, parT, parH, roofD - parT, 0xffffff, yaw);
    b.box(trimMat, pEx, roofTopY + parH * 0.5, pEz, parT, parH, roofD - parT, 0xffffff, yaw);
    b.box(accentMat, pNx, roofTopY + parH + 0.11, pNz, roofW + 0.14, 0.18, 0.24, 0xffffff, yaw);
    b.box(accentMat, pSx, roofTopY + parH + 0.11, pSz, roofW + 0.14, 0.18, 0.24, 0xffffff, yaw);
    b.box(accentMat, pWx, roofTopY + parH + 0.11, pWz, 0.24, 0.18, roofD + 0.14, 0xffffff, yaw);
    b.box(accentMat, pEx, roofTopY + parH + 0.11, pEz, 0.24, 0.18, roofD + 0.14, 0xffffff, yaw);

    // Authentic Tokyo Rooftop Variety: Helipads (R!), Rooftop Zen Gardens, Broadcast Spires & Cooling Units!
    const rHash = Math.abs(Math.round(x * 11 + z * 17)) % 4;
    if (style === 'spire') {
      b.box(kit.satinAlumMat, x, roofTopY + 1.8, z, roofW * 0.44, 2.8, roofD * 0.44, 0xffffff, yaw);
      b.cyl(kit.satinAlumMat, x, roofTopY + 7.2, z, 0.24, 8.2, 0.24);
      b.cyl(kit.neonCrimsonMat, x, roofTopY + 11.4, z, 0.45, 0.55, 0.45);
    } else if (rHash === 0 && roofW >= 12 && roofD >= 10) {
      // Japanese Skyscraper Red-Circle Emergency Helipad!
      const padSz = Math.min(roofW, roofD) * 0.58;
      const padMesh = new THREE.Mesh(new THREE.PlaneGeometry(padSz, padSz), kit.helipadMat);
      padMesh.rotation.order = 'YXZ';
      padMesh.rotation.set(-Math.PI * 0.5, yaw, 0);
      padMesh.position.set(x, roofTopY + 0.42, z);
      cityRoot.add(padMesh);
    } else if (rHash === 1 && roofW >= 12 && roofD >= 10) {
      // Japanese Urban Rooftop Park / Green Terrace + Glass Skylight
      b.box(kit.parkGreenMat, x, roofTopY + 0.34, z, roofW * 0.72, 0.20, roofD * 0.68, 0xffffff, yaw);
      const [gx, gz] = localToW(-roofW * 0.22, 0);
      b.box(kit.satinAlumMat, gx, roofTopY + 1.05, gz, roofW * 0.22, 1.4, roofD * 0.44, 0xffffff, yaw);
    } else {
      const [hx1, hz1] = localToW(-roofW * 0.22, -roofD * 0.12);
      const [hx2, hz2] = localToW(roofW * 0.20, roofD * 0.12);
      b.box(kit.satinAlumMat, hx1, roofTopY + 1.05, hz1, Math.min(4.0, roofW * 0.32), 1.6, Math.min(3.2, roofD * 0.34), 0xffffff, yaw);
      b.cyl(kit.darkSteelMat, hx1, roofTopY + 1.92, hz1, 1.5, 0.22, 1.5);
      b.box(kit.darkSteelMat, hx2, roofTopY + 0.92, hz2, Math.min(3.0, roofW * 0.26), 1.3, Math.min(2.6, roofD * 0.28), 0xffffff, yaw);
    }

    // Optional Perpendicular Vertical Japanese Kanji Neon Blade Sign!
    if (bladeMat) {
      const bladeH = Math.min(shaftH * 0.65, 17.5);
      const bladeW = bladeH * 0.25;
      const [bx, bz] = localToW(w * 0.5 + bladeW * 0.54, faceSign * (d * 0.28));
      const frame = new THREE.Mesh(new THREE.BoxGeometry(bladeW + 0.35, bladeH + 0.35, 0.44), kit.darkSteelMat);
      frame.position.set(bx, shaftY + 1.0, bz);
      frame.rotation.y = yaw;
      cityRoot.add(frame);
      for (const sf of [-1, 1]) {
        const [fx, fz] = localToW(w * 0.5 + bladeW * 0.54, faceSign * (d * 0.28) + sf * 0.25);
        const bm = new THREE.Mesh(new THREE.PlaneGeometry(bladeW, bladeH), bladeMat);
        bm.position.set(fx, shaftY + 1.0, fz);
        bm.rotation.y = sf > 0 ? yaw : yaw + Math.PI;
        cityRoot.add(bm);
      }
    }

    // Optional Glowing Shibuya / Ginza Media Billboard mounted on the lower/mid facade!
    if (billboardMat) {
      const bw = Math.min(w * 0.88, 17.0);
      const bh = bw * 0.33;
      const [sx, sz] = localToW(0, faceSign * (d * 0.5 + 0.34));
      const bFrame = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.5, bh + 0.5, 0.40), kit.darkSteelMat);
      bFrame.position.set(sx, groundY + podH + bh * 0.55 + 1.6, sz);
      bFrame.rotation.y = yaw;
      cityRoot.add(bFrame);
      const bScreen = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), billboardMat);
      const [fx, fz] = localToW(0, faceSign * (d * 0.5 + 0.58));
      bScreen.position.set(fx, groundY + podH + bh * 0.55 + 1.6, fz);
      bScreen.rotation.y = faceSign > 0 ? yaw : yaw + Math.PI;
      cityRoot.add(bScreen);
    }
  }

  // --- 3. SIX ICONIC TOKYO LANDMARKS ---

  // LANDMARK 1: TOKYO TOWER (東京タワー — 86m tall iconic red-and-white lattice spire in Shiba Park!)
  {
    const tx = 116, tz = 102, ty = 24.0;
    const baseH = ty - GROUND_Y;
    b.boxNoCast(kit.retainingWallMat, tx, GROUND_Y + baseH * 0.5, tz, 24, baseH, 24);
    b.box(kit.concreteTrimMat, tx, ty + 0.35, tz, 23.2, 0.7, 23.2);
    // FootTown base pavilion building tucked between Tokyo Tower's 4 legs!
    b.box(kit.pagodaPlasterMat, tx, ty + 2.6, tz, 11.4, 4.2, 11.4);
    b.box(kit.lobbyGlowMat,     tx, ty + 2.4, tz, 11.6, 1.8, 11.6);
    addGroundAO(tx, ty, tz, 22, 22);

    // 6 alternating international-orange/red & crisp-white tapered steel lattice tiers!
    const tiers = [
      { y0: 0,  y1: 14, r0: 9.2, r1: 6.4, mat: kit.towerRedMat },
      { y0: 14, y1: 28, r0: 6.4, r1: 4.2, mat: kit.towerWhiteMat },
      { y0: 28, y1: 42, r0: 4.2, r1: 2.7, mat: kit.towerRedMat },
      { y0: 42, y1: 56, r0: 2.7, r1: 1.6, mat: kit.towerWhiteMat },
      { y0: 56, y1: 68, r0: 1.6, r1: 0.9, mat: kit.towerRedMat },
      { y0: 68, y1: 78, r0: 0.9, r1: 0.45, mat: kit.towerWhiteMat },
    ];
    for (const t of tiers) {
      const dy = t.y1 - t.y0;
      const dr = t.r0 - t.r1;
      const len = Math.hypot(dy, dr * 1.414);
      const tilt = Math.atan2(dr, dy);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const mx = tx + sx * (t.r0 + t.r1) * 0.5;
          const mz = tz + sz * (t.r0 + t.r1) * 0.5;
          const my = ty + (t.y0 + t.y1) * 0.5;
          b.box(t.mat, mx, my, mz, 0.85, len, 0.85, 0xffffff, 0, -sz * tilt, sx * tilt);
        }
      }
      for (let k = 1; k <= 3; k++) {
        const f = k / 4;
        const ry = ty + t.y0 + dy * f;
        const rr = t.r0 + (t.r1 - t.r0) * f;
        b.box(t.mat, tx, ry, tz + rr, rr * 2, 0.34, 0.34);
        b.box(t.mat, tx, ry, tz - rr, rr * 2, 0.34, 0.34);
        b.box(t.mat, tx + rr, ry, tz, 0.34, 0.34, rr * 2);
        b.box(t.mat, tx - rr, ry, tz, 0.34, 0.34, rr * 2);
      }
    }

    // 4 smooth continuous semicircular red steel base arches!
    const archGeo = new THREE.TorusGeometry(6.4, 0.38, 8, 22, Math.PI);
    for (let i = 0; i < 4; i++) {
      const ang = i * Math.PI * 0.5;
      const am = new THREE.Mesh(archGeo, kit.towerRedMat);
      am.position.set(tx + Math.sin(ang) * 7.8, ty + 3.2, tz + Math.cos(ang) * 7.8);
      am.rotation.y = ang;
      am.castShadow = true;
      cityRoot.add(am);
    }

    // Main Deck (2-story glazed observation gallery with Tokyo Tower warm amber illumination!)
    b.box(kit.towerRedMat,   tx, ty + 28.8, tz, 11.4, 1.4, 11.4);
    b.box(kit.lobbyGlowMat,  tx, ty + 30.8, tz, 10.6, 2.4, 10.6);
    b.box(kit.towerWhiteMat, tx, ty + 32.6, tz, 11.2, 1.1, 11.2);
    // Warm amber perimeter edge lights on Main Deck & Top Deck
    for (const [dy, sz] of [[28.0, 11.6], [33.2, 11.4], [56.8, 5.4]]) {
      const h = sz * 0.5;
      b.box(kit.neonAmberMat, tx, ty + dy, tz + h, sz, 0.26, 0.26);
      b.box(kit.neonAmberMat, tx, ty + dy, tz - h, sz, 0.26, 0.26);
      b.box(kit.neonAmberMat, tx + h, ty + dy, tz, 0.26, 0.26, sz);
      b.box(kit.neonAmberMat, tx - h, ty + dy, tz, 0.26, 0.26, sz);
    }
    // Top Deck + Broadcast Antenna + Crimson Aviation Beacon
    b.box(kit.towerRedMat,   tx, ty + 56.0, tz, 5.2, 1.8, 5.2);
    b.box(kit.lobbyGlowMat,  tx, ty + 57.5, tz, 4.6, 1.3, 4.6);
    b.box(kit.towerWhiteMat, tx, ty + 58.6, tz, 5.0, 0.8, 5.0);
    b.cyl(kit.towerRedMat,   tx, ty + 81.5, tz, 0.34, 7.5, 0.34);
    b.cyl(kit.towerWhiteMat, tx, ty + 87.0, tz, 0.22, 4.2, 0.22);
    b.cyl(kit.neonCrimsonMat, tx, ty + 89.5, tz, 0.65, 0.85, 0.65);
  }

  // LANDMARK 2: TOKYO SKYTREE (東京スカイツリー — 112m sleek white diagrid spire on East Skyline!)
  {
    const kx = 222, kz = 42, ky = 36.4;
    const baseH = ky - GROUND_Y;
    b.cyl(kit.retainingWallMat, kx, GROUND_Y + baseH * 0.5, kz, 22, baseH, 22);
    b.cyl(kit.concreteTrimMat,  kx, ky + 0.4, kz, 21.5, 0.8, 21.5);
    // Tapered Skytree White tubular-lattice core + 3 tripod super-columns
    b.cyl(kit.skytreeWhiteMat, kx, ky + 28, kz, 6.2, 56, 6.2);
    b.cyl(kit.skytreeWhiteMat, kx, ky + 70, kz, 3.6, 36, 3.6);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      b.box(kit.skytreeWhiteMat, kx + Math.cos(a) * 6.4, ky + 24, kz + Math.sin(a) * 6.4, 1.4, 52, 1.4, 0xffffff, -a, 0, 0.14);
    }
    // Tembo Deck (+56m) with glowing Iki electric-cyan LED rings!
    b.cyl(kit.skytreeWhiteMat, kx, ky + 56.0, kz, 11.8, 3.4, 11.8);
    b.cyl(kit.lobbyGlowMat,    kx, ky + 56.2, kz, 12.0, 1.4, 12.0);
    b.cyl(kit.neonCyanMat,     kx, ky + 54.0, kz, 12.2, 0.45, 12.2);
    b.cyl(kit.neonVioletMat,   kx, ky + 58.1, kz, 11.6, 0.42, 11.6);
    // Tembo Galleria (+76m) + tall white broadcast mast!
    b.cyl(kit.skytreeWhiteMat, kx, ky + 76.0, kz, 7.6, 2.8, 7.6);
    b.cyl(kit.neonCyanMat,     kx, ky + 76.0, kz, 7.9, 0.55, 7.9);
    b.cyl(kit.skytreeWhiteMat, kx, ky + 95.0, kz, 1.1, 36.0, 1.1);
    b.cyl(kit.neonCrimsonMat,  kx, ky + 113.5, kz, 0.72, 1.0, 0.72);
  }

  // LANDMARK 3: ZŌJŌ-JI VERMILION FIVE-STORY PAGODA (五重塔) & GRAND TORII GATE (大鳥居) in Shiba Park!
  {
    const px = 76, pz = 102, py = 23.8;
    // Stone stepped temple foundation platform
    b.box(kit.concreteTrimMat, px, py + 0.65, pz, 15.6, 1.3, 15.6);
    b.box(kit.concreteTrimMat, px, py + 1.55, pz, 13.8, 0.6, 13.8);
    addGroundAO(px, py, pz, 17, 17);

    // 5 Progressive Traditional Japanese Pagoda Stories with flared dark-slate Kawara eaves!
    let curY = py + 1.85;
    for (let lv = 0; lv < 5; lv++) {
      const coreW = 9.4 - lv * 1.15;
      const storyH = 3.55 - lv * 0.20;
      const eaveW = coreW + 4.4 - lv * 0.35;
      // White plaster wall + vermilion corner columns + warm shoji window glow
      b.box(kit.pagodaPlasterMat, px, curY + storyH * 0.5, pz, coreW, storyH, coreW);
      b.box(kit.lobbyGlowMat,     px, curY + storyH * 0.48, pz, coreW + 0.08, storyH * 0.42, coreW * 0.44);
      b.box(kit.lobbyGlowMat,     px, curY + storyH * 0.48, pz, coreW * 0.44, storyH * 0.42, coreW + 0.08);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          b.cyl(kit.vermilionWoodMat, px + sx * (coreW * 0.5), curY + storyH * 0.5, pz + sz * (coreW * 0.5), 0.42, storyH, 0.42);
        }
      }
      // Vermilion bracket complex (Tokyō) + flared stepped dark-slate Kawara roof!
      b.box(kit.vermilionWoodMat, px, curY + storyH + 0.22, pz, coreW + 1.2, 0.44, coreW + 1.2);
      b.box(kit.kawaraRoofMat,    px, curY + storyH + 0.68, pz, eaveW, 0.48, eaveW);
      b.box(kit.kawaraRoofMat,    px, curY + storyH + 1.18, pz, eaveW * 0.84, 0.55, eaveW * 0.84);
      // Warm temple eave uplight accent
      b.box(kit.neonAmberMat, px, curY + storyH + 0.42, pz, coreW + 1.3, 0.14, coreW + 1.3);
      curY += storyH + 1.32;
    }
    // Gleaming golden Sōrin spire finial crowning the Five-Story Pagoda!
    b.box(kit.kawaraRoofMat,  px, curY + 0.55, pz, 2.4, 1.1, 2.4);
    b.cyl(kit.brushedGoldMat, px, curY + 3.6, pz, 0.36, 5.4, 0.36);
    for (let r = 0; r < 5; r++) {
      b.cyl(kit.brushedGoldMat, px, curY + 2.2 + r * 0.68, pz, 1.1 - r * 0.12, 0.16, 1.1 - r * 0.12);
    }

    // Grand Vermilion Torii Gate (大鳥居) framing Shiba Park facing the South Bayfront Straight!
    const gx = 76, gz = 117, gy = 23.8;
    b.cyl(kit.darkSteelMat,     gx - 4.4, gy + 0.9, gz, 1.25, 1.8, 1.25);
    b.cyl(kit.darkSteelMat,     gx + 4.4, gy + 0.9, gz, 1.25, 1.8, 1.25);
    b.cyl(kit.vermilionWoodMat, gx - 4.4, gy + 6.4, gz, 0.85, 10.6, 0.85);
    b.cyl(kit.vermilionWoodMat, gx + 4.4, gy + 6.4, gz, 0.85, 10.6, 0.85);
    b.box(kit.vermilionWoodMat, gx, gy + 9.4, gz, 12.2, 0.85, 0.85); // Nuki tie beam
    b.box(kit.vermilionWoodMat, gx, gy + 11.4, gz, 14.4, 0.95, 1.15); // Shimaki lintel
    b.box(kit.kawaraRoofMat,    gx, gy + 12.15, gz, 15.2, 0.55, 1.38); // Black Kasagi cap
    b.box(kit.brushedGoldMat,   gx, gy + 10.4, gz, 1.45, 1.65, 0.95); // Center gold Gakuzuka tablet
  }

  // LANDMARK 4: ODAIBA RAINBOW BRIDGE (レインボーブリッジ — Twin White Suspension Towers & Catenary Cables!)
  {
    // Straddles the West Bayfront Climb Straight around s = 682 and s = 742 (X ≈ -135, Z: +92 -> +32)
    // Guaranteed 4×-width safe span = safeBaseHW * 2 + 12m!
    const towerSamples = [spline.sample(684), spline.sample(740)];
    const bridgeSpan = safeBaseHW * 1.24 * 2 + 11.0; // >= 18.6m clear portal opening!
    const towerTops = [];

    for (const fr of towerSamples) {
      const yaw = Math.atan2(-fr.T.z, fr.T.x);
      const cx = fr.pos.x, cz = fr.pos.z, deckY = fr.pos.y;
      const topY = deckY + 38.0;
      const leftPos = new THREE.Vector3(cx - fr.R.x * (bridgeSpan * 0.5), topY, cz - fr.R.z * (bridgeSpan * 0.5));
      const rightPos = new THREE.Vector3(cx + fr.R.x * (bridgeSpan * 0.5), topY, cz + fr.R.z * (bridgeSpan * 0.5));
      towerTops.push([leftPos, rightPos, fr]);

      // Twin monumental white steel H-frame suspension legs anchored down to Tokyo Bay!
      for (const side of [-1, 1]) {
        const lx = cx + fr.R.x * side * (bridgeSpan * 0.5);
        const lz = cz + fr.R.z * side * (bridgeSpan * 0.5);
        const legH = topY - GROUND_Y;
        b.box(kit.towerWhiteMat, lx, GROUND_Y + legH * 0.5, lz, 3.0, legH, 2.8, 0xffffff, yaw);
        // Illuminated vertical light strips along the suspension tower faces!
        b.box(kit.warmLampMat, lx, deckY + 19.0, lz, 3.16, 33.0, 0.34, 0xffffff, yaw);
      }
      // Upper & Mid H-frame horizontal white steel crossbeams (well above track clearance!)
      b.box(kit.towerWhiteMat, cx, topY - 2.2, cz, 2.6, 2.8, bridgeSpan + 2.4, 0xffffff, yaw);
      b.box(kit.towerWhiteMat, cx, deckY + 17.5, cz, 2.2, 2.2, bridgeSpan + 1.6, 0xffffff, yaw);
      b.box(kit.neonCyanMat,   cx, topY - 0.6, cz, 2.75, 0.36, bridgeSpan + 2.6, 0xffffff, yaw);
      b.box(kit.neonSakuraMat, cx, deckY + 18.8, cz, 2.35, 0.30, bridgeSpan + 1.8, 0xffffff, yaw);
    }

    // Sweeping catenary main suspension cables & vertical hanger rods connecting the twin towers!
    const [L0, R0] = towerTops[0];
    const [L1, R1] = towerTops[1];
    const cablePtsPairs = [[L0, L1], [R0, R1]];
    for (const [pA, pB] of cablePtsPairs) {
      const segs = 16;
      const pts = [];
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const p = new THREE.Vector3().lerpVectors(pA, pB, u);
        // Graceful suspension parabola staying cleanly above mid crossbeam!
        p.y -= Math.sin(Math.PI * u) * 16.0;
        pts.push(p);
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const cableMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.42, 8, false), kit.towerWhiteMat);
      cableMesh.castShadow = true;
      cityRoot.add(cableMesh);

      // Glowing rainbow accent beads & slender vertical suspender cables down to deck level!
      for (let i = 2; i <= segs - 2; i += 2) {
        const p = pts[i];
        const sSample = 684 + (740 - 684) * (i / segs);
        const deckY = spline.sample(sSample).pos.y;
        const hLen = Math.max(2, p.y - (deckY - 1.2));
        b.cyl(kit.satinAlumMat, p.x, p.y - hLen * 0.5, p.z, 0.12, hLen, 0.12);
        const beadMat = [kit.neonCyanMat, kit.neonSakuraMat, kit.neonAmberMat][i % 3];
        b.cyl(beadMat, p.x, p.y, p.z, 0.65, 0.65, 0.65);
      }
    }
    // Back-stay anchor cables sweeping tightly along the straight bridge approaches to deck level!
    const frBack0 = spline.sample(664);
    const frBack1 = spline.sample(758);
    for (const [sideIdx, side] of [[0, -1], [1, 1]]) {
      const a0 = new THREE.Vector3(frBack0.pos.x + frBack0.R.x * side * (bridgeSpan * 0.5), frBack0.pos.y + 1.0, frBack0.pos.z + frBack0.R.z * side * (bridgeSpan * 0.5));
      const a1 = new THREE.Vector3(frBack1.pos.x + frBack1.R.x * side * (bridgeSpan * 0.5), frBack1.pos.y + 1.0, frBack1.pos.z + frBack1.R.z * side * (bridgeSpan * 0.5));
      const c0 = new THREE.LineCurve3(a0, towerTops[0][sideIdx]);
      const c1 = new THREE.LineCurve3(towerTops[1][sideIdx], a1);
      cityRoot.add(new THREE.Mesh(new THREE.TubeGeometry(c0, 10, 0.36, 8, false), kit.towerWhiteMat));
      cityRoot.add(new THREE.Mesh(new THREE.TubeGeometry(c1, 10, 0.36, 8, false), kit.towerWhiteMat));
    }
  }

  // LANDMARK 5: TOKYO METROPOLITAN GOVERNMENT BUILDING (東京都庁 — Twin Split Crown Towers facing Start!)
  {
    const gx = 34, gz = -48, gy = 55.3;
    // Shared grand monumental podium + lower body
    addTokyoSkyscraper({
      x: gx, z: gz, w: 38, d: 20, h: 36, yaw: 0,
      facadeMat: kit.facadeShinjuku, trimMat: kit.concreteTrimMat, accentMat: kit.neonCyanMat,
      billboardMat: kit.billboards.ginza, faceSign: 1, style: 'standard', baseOverrideY: gy,
    });
    // Iconic Twin Split Gothic-Modernist Observation Towers rising to +68m!
    addTokyoSkyscraper({
      x: gx - 11.5, z: gz, w: 14, d: 17, h: 34, yaw: 0,
      facadeMat: kit.facadeShinjuku, trimMat: kit.concreteTrimMat, accentMat: kit.neonCyanMat,
      style: 'spire', baseOverrideY: gy + 34,
    });
    addTokyoSkyscraper({
      x: gx + 11.5, z: gz, w: 14, d: 17, h: 34, yaw: 0,
      facadeMat: kit.facadeShinjuku, trimMat: kit.concreteTrimMat, accentMat: kit.neonVioletMat,
      style: 'spire', baseOverrideY: gy + 34,
    });
  }

  // LANDMARK 6: ODAIBA GIANT ILLUMINATED FERRIS WHEEL (パレットタウン大観覧車 — Animated in updateDynamics!)
  let ferrisWheelGroup = null;
  {
    const fx = -92, fz = 182, fy = 9.6;
    const wheelR = 23.5;
    const hubY = fy + wheelR + 4.5;
    // Twin angled A-frame white steel support legs
    for (const sz of [-1, 1]) {
      b.box(kit.towerWhiteMat, fx - 5.5, fy + (hubY - fy) * 0.5, fz + sz * 3.8, 1.3, hubY - fy + 2.5, 1.3, 0xffffff, 0, 0, -0.22);
      b.box(kit.towerWhiteMat, fx + 5.5, fy + (hubY - fy) * 0.5, fz + sz * 3.8, 1.3, hubY - fy + 2.5, 1.3, 0xffffff, 0, 0,  0.22);
    }
    b.cyl(kit.satinAlumMat, fx, hubY, fz, 2.8, 9.2, 2.8, 0xffffff, 0, Math.PI * 0.5);

    ferrisWheelGroup = new THREE.Group();
    ferrisWheelGroup.position.set(fx, hubY, fz);
    // Double glowing neon outer rims + structural inner ring
    const outerRim = new THREE.Mesh(new THREE.TorusGeometry(wheelR, 0.55, 10, 48), kit.neonSakuraMat);
    const innerRim = new THREE.Mesh(new THREE.TorusGeometry(wheelR * 0.86, 0.38, 8, 48), kit.neonCyanMat);
    const hubGlow  = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.45, 8, 24), kit.neonAmberMat);
    ferrisWheelGroup.add(outerRim, innerRim, hubGlow);

    // 24 spokes + 24 illuminated passenger gondolas around the wheel!
    const spokeGeo = new THREE.CylinderGeometry(0.14, 0.14, wheelR * 2, 6);
    const cabGeo = new THREE.BoxGeometry(1.8, 2.0, 2.2);
    const cabMats = [kit.neonCyanMat, kit.neonSakuraMat, kit.neonAmberMat, kit.neonVioletMat];
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI;
      const sp = new THREE.Mesh(spokeGeo, kit.satinAlumMat);
      sp.rotation.z = ang;
      ferrisWheelGroup.add(sp);
    }
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2;
      const cab = new THREE.Mesh(cabGeo, cabMats[i % cabMats.length]);
      cab.position.set(Math.cos(ang) * wheelR, Math.sin(ang) * wheelR, 0);
      ferrisWheelGroup.add(cab);
    }
    cityRoot.add(ferrisWheelGroup);
  }

  // --- 4. DENSE 360° CURATED TOKYO METROPOLITAN SKYLINE & INFIELD DISTRICTS ---
  const curatedTowers = [
    // --- CENTRAL INFIELD: ROPPONGI HILLS / AKASAKA / TORANOMON (X: -85..+145, Z: 32..110) ---
    { x: 42,  z: 46,  w: 24, d: 18, h: 56, yaw: 0.0,   mat: kit.facadeMarunouchi, acc: kit.neonCyanMat,    blade: kit.kanjiBlades.tokyo,    bill: kit.billboards.ginza,   fs: -1, style: 'setback' },
    { x: 76,  z: 46,  w: 22, d: 18, h: 48, yaw: 0.04,  mat: kit.facadeDiagrid,    acc: kit.neonSakuraMat,  blade: kit.kanjiBlades.shinjuku, bill: null,                   fs: 1,  style: 'spire' },
    { x: 112, z: 46,  w: 24, d: 18, h: 60, yaw: -0.04, mat: kit.facadeShinjuku,   acc: kit.neonAmberMat,   blade: kit.kanjiBlades.ginza,    bill: null,                   fs: 1,  style: 'setback' },
    { x: 8,   z: 52,  w: 22, d: 18, h: 50, yaw: 0.0,   mat: kit.facadeGinza,      acc: kit.neonAmberMat,   blade: kit.kanjiBlades.wangan,   bill: null,                   fs: 1,  style: 'setback' },
    { x: -24, z: 58,  w: 24, d: 18, h: 54, yaw: 0.05,  mat: kit.facadeMarunouchi, acc: kit.neonCyanMat,    blade: kit.kanjiBlades.akiba,    bill: null,                   fs: 1,  style: 'spire' },
    { x: -58, z: 62,  w: 22, d: 18, h: 46, yaw: -0.06, mat: kit.facadeAkiba,      acc: kit.neonSakuraMat,  blade: kit.kanjiBlades.shibuya,  bill: kit.billboards.wangan,  fs: 1,  style: 'setback' },
    { x: -92, z: 64,  w: 20, d: 18, h: 42, yaw: 0.08,  mat: kit.facadeDiagrid,    acc: kit.neonCyanMat,    blade: null,                     bill: null,                   fs: -1, style: 'standard' },
    { x: 26,  z: 86,  w: 22, d: 18, h: 44, yaw: 0.0,   mat: kit.facadeShinjuku,   acc: kit.neonCyanMat,    blade: null,                     bill: kit.billboards.tower,   fs: 1,  style: 'setback' },
    { x: -12, z: 90,  w: 22, d: 18, h: 40, yaw: -0.05, mat: kit.facadeGinza,      acc: kit.neonAmberMat,   blade: kit.kanjiBlades.tokyo,    bill: null,                   fs: 1,  style: 'standard' },
    { x: -52, z: 92,  w: 22, d: 16, h: 38, yaw: 0.04,  mat: kit.facadeMarunouchi, acc: kit.neonVioletMat,  blade: null,                     bill: null,                   fs: 1,  style: 'setback' },
    { x: -88, z: 94,  w: 20, d: 16, h: 36, yaw: 0.0,   mat: kit.facadeAkiba,      acc: kit.neonCrimsonMat, blade: null,                     bill: null,                   fs: 1,  style: 'standard' },

    // --- NORTH MARUNOUCHI / GINZA / SHIBUYA BOULEVARD (Z < -26, framing Start/Finish & Pit Straight!) ---
    { x: -86, z: -38, w: 26, d: 18, h: 58, yaw: 0.0,   mat: kit.facadeMarunouchi, acc: kit.neonCyanMat,    blade: kit.kanjiBlades.tokyo,    bill: null,                   fs: 1,  style: 'setback' },
    { x: -48, z: -38, w: 24, d: 18, h: 50, yaw: 0.0,   mat: kit.facadeGinza,      acc: kit.neonAmberMat,   blade: kit.kanjiBlades.ginza,    bill: kit.billboards.ginza,   fs: 1,  style: 'spire' },
    { x: -12, z: -38, w: 24, d: 18, h: 46, yaw: 0.0,   mat: kit.facadeDiagrid,    acc: kit.neonSakuraMat,  blade: kit.kanjiBlades.shibuya,  bill: null,                   fs: 1,  style: 'setback' },
    { x: 78,  z: -48, w: 24, d: 18, h: 52, yaw: 0.0,   mat: kit.facadeAkiba,      acc: kit.neonSakuraMat,  blade: kit.kanjiBlades.shibuya,  bill: kit.billboards.shibuya, fs: 1,  style: 'setback' },
    { x: 158, z: -48, w: 24, d: 18, h: 56, yaw: -0.15, mat: kit.facadeDiagrid,    acc: kit.neonCyanMat,    blade: kit.kanjiBlades.shinjuku, bill: kit.billboards.shibuya, fs: 1,  style: 'spire' },
    { x: -126, z: -32, w: 24, d: 18, h: 52, yaw: 0.25, mat: kit.facadeShinjuku,   acc: kit.neonCyanMat,    blade: null,                     bill: null,                   fs: 1,  style: 'setback' },

    // --- EAST SHINJUKU / KABUKICHO SKYSCRAPER CANYON (X > 205) ---
    { x: 204, z: -18, w: 24, d: 20, h: 62, yaw: -0.20, mat: kit.facadeShinjuku,   acc: kit.neonCyanMat,    blade: kit.kanjiBlades.shinjuku, bill: null,                   fs: -1, style: 'spire' },
    { x: 214, z: 12,  w: 24, d: 20, h: 56, yaw: 0.0,   mat: kit.facadeAkiba,      acc: kit.neonSakuraMat,  blade: kit.kanjiBlades.akiba,    bill: kit.billboards.shibuya, fs: -1, style: 'setback' },
    { x: 222, z: 82,  w: 26, d: 20, h: 66, yaw: 0.05,  mat: kit.facadeDiagrid,    acc: kit.neonCyanMat,    blade: kit.kanjiBlades.tokyo,    bill: null,                   fs: -1, style: 'spire' },
    { x: 224, z: 118, w: 24, d: 20, h: 54, yaw: 0.12,  mat: kit.facadeMarunouchi, acc: kit.neonAmberMat,   blade: kit.kanjiBlades.ginza,    bill: kit.billboards.tower,   fs: -1, style: 'setback' },
    { x: 206, z: 156, w: 24, d: 18, h: 48, yaw: 0.35,  mat: kit.facadeGinza,      acc: kit.neonCrimsonMat, blade: null,                     bill: null,                   fs: -1, style: 'standard' },

    // --- SOUTH ODAIBA BAYFRONT ISLAND RESORTS (Across Tokyo Bay Canal Z ≈ 182!) ---
    { x: 90,  z: 184, w: 26, d: 18, h: 46, yaw: 0.0,   mat: kit.facadeMarunouchi, acc: kit.neonCyanMat,    blade: kit.kanjiBlades.wangan,   bill: kit.billboards.wangan,  fs: -1, style: 'setback' },
    { x: 48,  z: 186, w: 26, d: 18, h: 54, yaw: 0.0,   mat: kit.facadeDiagrid,    acc: kit.neonSakuraMat,  blade: null,                     bill: null,                   fs: -1, style: 'spire' },
    { x: 8,   z: 184, w: 24, d: 18, h: 44, yaw: 0.0,   mat: kit.facadeShinjuku,   acc: kit.neonAmberMat,   blade: kit.kanjiBlades.tokyo,    bill: null,                   fs: -1, style: 'setback' },
    { x: -132, z: 182, w: 24, d: 18, h: 48, yaw: 0.15, mat: kit.facadeAkiba,      acc: kit.neonCyanMat,    blade: kit.kanjiBlades.wangan,   bill: null,                   fs: -1, style: 'setback' },

    // --- WEST IMPERIAL / WANGAN SKYLINE (X < -165) ---
    { x: -178, z: 8,   w: 24, d: 20, h: 56, yaw: 0.10, mat: kit.facadeMarunouchi, acc: kit.neonCyanMat,    blade: kit.kanjiBlades.tokyo,    bill: null,                   fs: 1,  style: 'spire' },
    { x: -182, z: 46,  w: 24, d: 20, h: 62, yaw: 0.0,  mat: kit.facadeShinjuku,   acc: kit.neonAmberMat,   blade: kit.kanjiBlades.ginza,    bill: kit.billboards.wangan,  fs: 1,  style: 'setback' },
    { x: -180, z: 88,  w: 24, d: 20, h: 52, yaw: -0.08, mat: kit.facadeDiagrid,   acc: kit.neonSakuraMat,  blade: kit.kanjiBlades.wangan,   bill: null,                   fs: 1,  style: 'setback' },
    { x: -172, z: 128, w: 24, d: 18, h: 44, yaw: -0.22, mat: kit.facadeGinza,     acc: kit.neonCyanMat,    blade: null,                     bill: null,                   fs: 1,  style: 'standard' },
  ];

  for (const h of curatedTowers) {
    if (isClearOfTrackAndPit(h.x, h.z, h.w * 0.5, h.d * 0.5, 2.8)) {
      addTokyoSkyscraper({
        x: h.x, z: h.z, w: h.w, d: h.d, h: h.h, yaw: h.yaw,
        facadeMat: h.mat, accentMat: h.acc, bladeMat: h.blade, billboardMat: h.bill,
        faceSign: h.fs, style: h.style,
      });
    }
  }

  // --- 5. SECOND-RING TOKYO METROPOLITAN HORIZON FILLER BLOCKS (Unbroken 360° Urban Horizon!) ---
  const facadePool = [kit.facadeMarunouchi, kit.facadeShinjuku, kit.facadeDiagrid, kit.facadeGinza, kit.facadeAkiba];
  const accentPool = [kit.neonCyanMat, kit.neonSakuraMat, kit.neonAmberMat, kit.neonVioletMat];
  const stylePool = ['setback', 'spire', 'standard', 'setback'];
  for (let i = 0; i < 42; i++) {
    const ang = (i / 42) * Math.PI * 2 + 0.06;
    // Leave South Bayfront open water vista slightly lighter so Tokyo Bay shines through!
    if (Math.sin(ang) > 0.62 && Math.cos(ang) > -0.55 && Math.cos(ang) < 0.55) continue;
    const rx = 258 + (i % 3) * 28;
    const rz = 134 + ((i * 7) % 3) * 24;
    const bx = 26 + Math.cos(ang) * rx;
    const bz = 58 + Math.sin(ang) * rz;
    const bw = 20 + (i % 4) * 5;
    const bd = 16 + ((i * 3) % 3) * 4;
    const bh = 30 + ((i * 13) % 44);
    if (isClearOfTrackAndPit(bx, bz, bw * 0.5, bd * 0.5, 5.0)) {
      addTokyoSkyscraper({
        x: bx, z: bz, w: bw, d: bd, h: bh, yaw: -ang + Math.PI * 0.5,
        facadeMat: facadePool[i % facadePool.length],
        accentMat: accentPool[i % accentPool.length],
        style: stylePool[i % stylePool.length],
        baseOverrideY: GROUND_Y + 0.5,
      });
    }
  }

  // --- 6. TRACKSIDE TOKYO STREET-CIRCUIT MICRO-ARCHITECTURE (100% 4×-WIDTH SAFE!) ---

  // A) 4 Authentic Japanese Shuto Expressway Bilingual Overhead Highway Gantries!
  const gantrySpecs = [
    { s: 34,  mat: kit.expressSigns.ginza },
    { s: 260, mat: kit.expressSigns.shinjuku },
    { s: 416, mat: kit.expressSigns.odaiba },
    { s: 602, mat: kit.expressSigns.rainbow },
  ];
  for (const gs of gantrySpecs) {
    const fr = spline.sample(gs.s);
    // Span ALWAYS accommodates MAX 4× car width cleanly!
    const span = safeBaseHW * (fr.widthMult || 1.0) * 2 + 8.6;
    const yaw = Math.atan2(-fr.T.z, fr.T.x);
    const bridgeY = fr.pos.y + 7.4;
    const cx = fr.pos.x, cz = fr.pos.z;
    const hLen = Math.hypot(fr.T.x, fr.T.z) || 1;
    const htx = fr.T.x / hLen, htz = fr.T.z / hLen;

    // Tapered satin-silver Japanese expressway portal piers anchored cleanly to ground
    for (const side of [-1, 1]) {
      const px = cx + fr.R.x * side * (span * 0.5);
      const pz = cz + fr.R.z * side * (span * 0.5);
      const pierH = (bridgeY + 2.4) - GROUND_Y;
      b.box(kit.satinAlumMat, px, GROUND_Y + pierH * 0.5, pz, 1.4, pierH, 1.8, 0xffffff, yaw);
      b.box(kit.darkSteelMat, px, bridgeY + 1.0, pz, 1.65, 2.8, 2.05, 0xffffff, yaw);
    }

    // Overhead tubular steel truss beam
    b.box(kit.satinAlumMat, cx, bridgeY + 0.2, cz, 1.1, 0.45, span + 1.0, 0xffffff, yaw);
    b.box(kit.satinAlumMat, cx, bridgeY + 2.2, cz, 1.1, 0.45, span + 1.0, 0xffffff, yaw);
    b.box(kit.darkSteelMat, cx, bridgeY + 1.2, cz, 0.85, 2.1, span - 1.2, 0xffffff, yaw);

    // Crisp Bilingual Shuto Expressway Green Signboards mounted proudly outside both faces!
    const signW = Math.min(span - 3.6, 15.6);
    const signH = 2.35;
    for (const faceSign of [-1, 1]) {
      const bx = cx + htx * faceSign * 0.72;
      const bz = cz + htz * faceSign * 0.72;
      const sm = new THREE.Mesh(new THREE.PlaneGeometry(signW, signH), gs.mat);
      sm.position.set(bx, bridgeY + 1.22, bz);
      sm.rotation.y = Math.atan2(htx * faceSign, htz * faceSign);
      cityRoot.add(sm);
    }
  }

  // B) 6 Covered White-Tensile-Canopy F1 Tokyo Spectator Grandstands (clear of 4× track width!)
  const grandstands = [
    { s: 12,  side: -1, len: 24 },
    { s: 145, side: -1, len: 24 },
    { s: 332, side: -1, len: 24 },
    { s: 444, side: 1,  len: 26 },
    { s: 564, side: 1,  len: 26 },
    { s: 775, side: -1, len: 24 },
  ];
  for (const gs of grandstands) {
    const fr = spline.sample(gs.s);
    const wTrack = safeBaseHW * (fr.widthMult || 1.0);
    const distOut = wTrack + 7.2;
    const gx = fr.pos.x + fr.R.x * gs.side * distOut;
    const gz = fr.pos.z + fr.R.z * gs.side * distOut;
    const gy = fr.pos.y - 0.4;
    if (!isClearOfTrackAndPit(gx, gz, gs.len * 0.35, 4.5, 1.6)) continue;

    const yaw = Math.atan2(-fr.T.z, fr.T.x);
    const foundH = Math.max(1.5, gy - GROUND_Y);
    b.boxNoCast(kit.retainingWallMat, gx, GROUND_Y + foundH * 0.5, gz, gs.len, foundH, 8.2, 0xffffff, yaw);
    for (let t = 0; t < 4; t++) {
      const off = (t - 1.5) * 1.65 * gs.side;
      b.box(kit.grandstandSeatMat, gx + fr.R.x * off, gy + 0.9 + t * 1.15, gz + fr.R.z * off, gs.len - 0.4, 0.95, 1.68, 0xffffff, yaw);
    }
    const roofY = gy + 8.4;
    b.box(kit.grandstandRoofMat, gx, roofY, gz, gs.len + 1.0, 0.34, 9.4, 0xffffff, yaw);
    b.box(kit.darkSteelMat, gx - fr.R.x * gs.side * 4.65, roofY, gz - fr.R.z * gs.side * 4.65, gs.len + 1.05, 0.42, 0.24, 0xffffff, yaw);
    b.box(kit.neonCyanMat,  gx - fr.R.x * gs.side * 4.60, roofY - 0.28, gz - fr.R.z * gs.side * 4.60, gs.len + 0.6, 0.22, 0.22, 0xffffff, yaw);
    for (let k = -2; k <= 2; k++) {
      const px = gx + fr.T.x * (k * gs.len * 0.22) + fr.R.x * gs.side * 3.8;
      const pz = gz + fr.T.z * (k * gs.len * 0.22) + fr.R.z * gs.side * 3.8;
      b.cyl(kit.darkSteelMat, px, gy + 4.3, pz, 0.34, 8.2, 0.34);
    }
  }

  // C) Exact 3D Slope-Aligned Single-Plane FIA Catch Fencing + Sleek Cantilever Floodlights!
  //    (Follows actual runtime track width `hw` so fence hugs the guardrail seamlessly at any width 1×..4×!)
  const fStep = 6.0;
  const fPos = new THREE.Vector3();
  const fRight = new THREE.Vector3();
  const fUp = new THREE.Vector3();
  const fFwd = new THREE.Vector3();

  for (let s = 6; s < spline.length - 6; s += fStep) {
    const fr = spline.sample(s);
    const wTrack = hw * (fr.widthMult || 1.0);
    const idx = Math.round(s / fStep);

    for (const side of [-1, 1]) {
      // Keep 900m Pit Lane & P-Room Garage side (s >= 800) completely clear!
      if (side === 1 && s >= 798) continue;

      fFwd.copy(fr.T).normalize();
      fUp.copy(fr.U).normalize();
      fRight.crossVectors(fFwd, fUp).normalize();
      fUp.crossVectors(fRight, fFwd).normalize();

      fPos.copy(fr.pos)
        .addScaledVector(fr.R, side * (wTrack + 0.78))
        .addScaledVector(fUp, 1.48);

      b.boxBasis(kit.darkSteelMat, fPos, 0.09, 2.82, 0.09, fFwd, fUp, fRight, 0xffffff, true);
      b.patchBasis(kit.catchFenceMat, fPos, fStep + 0.08, 2.45, fFwd, fUp, fRight, 0xffffff);

      if (idx % 4 === 0 && (side === -1 || (s >= 380 && s <= 610))) {
        addTrackCantileverLamp(fr, side, wTrack);
      }
    }
  }

  // D) Blooming Sakura Cherry-Blossom & Ginkgo Boulevards (ONLY on solid grounded terraces!)
  // 1) Shiba Park & Zōjō-ji Temple Sakura Grove surrounding Tokyo Tower & Five-Story Pagoda!
  const sakuraSpots = [
    [60, 23.8, 92, true], [60, 23.8, 112, true], [94, 23.8, 88, true], [94, 23.8, 114, true],
    [130, 23.8, 90, true], [130, 23.8, 115, true], [68, 23.8, 117, true], [84, 23.8, 117, true],
    // North Marunouchi & Imperial Moat Sakura Promenade
    [-68, 55.3, -29, true], [-32, 55.3, -29, true], [4, 55.3, -29, true], [62, 55.3, -32, true],
    // Central Roppongi / Akasaka Plazas
    [62, 42.3, 66, false], [96, 42.3, 66, true], [-4, 30.3, 74, true], [-42, 30.3, 76, false],
    // Odaiba Bayfront Waterfront Promenade!
    [-64, 9.5, 165, true], [-120, 9.5, 165, true], [26, 9.5, 166, true], [70, 9.5, 166, false],
  ];
  for (let i = 0; i < sakuraSpots.length; i++) {
    const [px, py, pz, isSak] = sakuraSpots[i];
    if (isClearOfTrackAndPit(px, pz, 2.2, 2.2, 2.2)) {
      addSakuraTree(px, py, pz, 7.2 + (i % 3) * 0.7, isSak);
      if (isClearOfTrackAndPit(px + 4.4, pz, 1.0, 1.0, 2.0)) {
        addTokyoStreetLamp(px + 4.4, py, pz, i * 0.4);
      }
    }
  }

  // Finalize all InstancedMesh batches into minimal draw calls!
  b.finish();

  // Gentle live animation for the Odaiba Giant Ferris Wheel & Tokyo Bay reflections
  function updateDynamics(dt, isNight) {
    if (ferrisWheelGroup) {
      ferrisWheelGroup.rotation.z += dt * 0.14;
    }
    if (kit.tokyoBayTex) {
      kit.tokyoBayTex.offset.x = (kit.tokyoBayTex.offset.x + dt * 0.008) % 1;
    }
    for (let i = 0; i < nightPitGlows.length; i++) {
      const g = nightPitGlows[i];
      if (g.isOpacity && g.mat) {
        g.mat.opacity = isNight ? g.nightIntensity : g.dayIntensity;
      }
    }
  }

  return { updateDynamics };
}
