import * as THREE from 'three';
import { createUrbanPlanner, buildBespokeSitePlanGround, buildCityGroundDiorama } from './cityGround.js?v=209';

/**
 * Tokyo Metropolitan Grand Prix (1200m Figure-8 + 360° Loop) — Bespoke Living Metropolis (src/tokyoCity.js)
 * Zero generic box-clones: 14 genuinely distinct Japanese architectural archetypes, track-piercing
 * Gate Tower Skyscraper, Shuto Figure-8 Crossover Super-Piers, 6 Mega-Landmarks, and 6 ultra-light
 * mobile-friendly live animations (N700S Shinkansen Bullet Train, scrolling Shibuya 3D LED screens,
 * drifting Sakura petals, breathing Skytree/Tower light show, spinning Ferris Wheel & aviation beacons).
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

function makeSeededRand(seedInit = 20261200) {
  let s = seedInit >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createTokyoMaterialKit(glows) {
  const rand = makeSeededRand(991207);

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

  // 1024px Procedural Tokyo PBR Curtain-Wall & Japanese Architectural Tile Facade Builder
  function buildTokyoFacade({
    baseCol, mullionCol, spandrelCol, glassTop, glassBot,
    cols = 10, rows = 18, litChance = 0.44,
    glowPalette = ['#e6f4ff', '#fff2cc', '#c7e9ff', '#ffe4b5'],
    tileLines = false, diagBrace = false, amberMug = false, uplightHex = 'rgba(185,225,255,0.11)',
  }) {
    const W = 1024, H = 1024;
    const albC = document.createElement('canvas'); albC.width = W; albC.height = H;
    const aCtx = albC.getContext('2d');
    const emiC = document.createElement('canvas'); emiC.width = W; emiC.height = H;
    const eCtx = emiC.getContext('2d'); eCtx.fillStyle = '#000'; eCtx.fillRect(0, 0, W, H);
    const bmpC = document.createElement('canvas'); bmpC.width = W; bmpC.height = H;
    const bCtx = bmpC.getContext('2d'); bCtx.fillStyle = '#909090'; bCtx.fillRect(0, 0, W, H);

    if (amberMug) {
      // Asahi Beer Tower iconic golden amber glass graduating into white foam crown!
      const mg = aCtx.createLinearGradient(0, 0, 0, H);
      mg.addColorStop(0, '#f4f6f9');
      mg.addColorStop(0.16, '#ebe8df');
      mg.addColorStop(0.20, '#d99626');
      mg.addColorStop(1, '#a86510');
      aCtx.fillStyle = mg;
      aCtx.fillRect(0, 0, W, H);
    } else {
      aCtx.fillStyle = baseCol;
      aCtx.fillRect(0, 0, W, H);
    }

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
      const isMech = !amberMug && r === Math.floor(rows * 0.50);
      const floorBusy = rand() < 0.42;

      aCtx.fillStyle = amberMug ? 'rgba(120,66,12,0.28)' : spandrelCol;
      aCtx.fillRect(0, y, W, ch * 0.26);
      aCtx.fillStyle = 'rgba(255,255,255,0.11)';
      aCtx.fillRect(0, y + 1, W, 2);
      aCtx.fillStyle = 'rgba(8,12,20,0.26)';
      aCtx.fillRect(0, y + ch * 0.26, W, 3.5);
      bCtx.fillStyle = '#dadada';
      bCtx.fillRect(0, y, W, ch * 0.26);

      eCtx.fillStyle = uplightHex;
      eCtx.fillRect(0, y + ch * 0.22, W, 3.5);

      for (let c = 0; c < cols; c++) {
        const x = c * cw;
        const padX = cw * 0.11;
        const wx = x + padX, wy = y + ch * 0.30, ww = cw - padX * 2, wh = ch * 0.64;

        if (isMech) {
          aCtx.fillStyle = '#242a34';
          aCtx.fillRect(wx, wy, ww, wh);
          for (let ly = wy + 3; ly < wy + wh - 2; ly += 5) {
            aCtx.fillStyle = 'rgba(255,255,255,0.11)';
            aCtx.fillRect(wx + 2, ly, ww - 4, 1.8);
          }
          continue;
        }

        if (!amberMug) {
          const gGrad = aCtx.createLinearGradient(wx, wy, wx, wy + wh);
          gGrad.addColorStop(0, glassTop);
          gGrad.addColorStop(0.58, glassBot);
          gGrad.addColorStop(1, glassTop);
          aCtx.fillStyle = gGrad;
          aCtx.fillRect(wx, wy, ww, wh);
        }

        aCtx.save();
        aCtx.beginPath(); aCtx.rect(wx, wy, ww, wh); aCtx.clip();
        aCtx.fillStyle = 'rgba(232, 246, 255, 0.14)';
        aCtx.beginPath();
        aCtx.moveTo(wx + ww * 0.10, wy); aCtx.lineTo(wx + ww * 0.36, wy);
        aCtx.lineTo(wx + ww * 0.15, wy + wh); aCtx.lineTo(wx - ww * 0.10, wy + wh);
        aCtx.closePath(); aCtx.fill();
        aCtx.restore();

        bCtx.fillStyle = '#303030';
        bCtx.fillRect(wx, wy, ww, wh);

        const pLit = floorBusy ? Math.min(0.82, litChance + 0.34) : litChance * 0.48;
        if (rand() < pLit) {
          const glowCol = glowPalette[Math.floor(rand() * glowPalette.length)];
          const dim = 0.56 + rand() * 0.44;
          const blind = 0.42 + rand() * 0.50;
          const wGrad = eCtx.createLinearGradient(wx, wy, wx, wy + wh);
          wGrad.addColorStop(0, glowCol); wGrad.addColorStop(0.55, glowCol); wGrad.addColorStop(1, '#1a202c');
          eCtx.save();
          eCtx.globalAlpha = dim;
          eCtx.fillStyle = wGrad;
          eCtx.fillRect(wx + 2, wy + 2, ww - 4, wh * blind);
          eCtx.fillStyle = '#ffffff';
          eCtx.fillRect(wx + 4, wy + 4, ww - 8, 3);
          eCtx.restore();
          aCtx.fillStyle = 'rgba(240,248,255,0.14)';
          aCtx.fillRect(wx + 2, wy + 2, ww - 4, wh * blind);
        } else if (!amberMug) {
          aCtx.fillStyle = 'rgba(10,14,24,0.26)';
          aCtx.fillRect(wx, wy, ww, wh * (0.28 + rand() * 0.35));
        }

        aCtx.fillStyle = mullionCol;
        aCtx.fillRect(x, y, cw * 0.08, ch);
        bCtx.fillStyle = '#e6e6e6';
        bCtx.fillRect(x, y, cw * 0.08, ch);
      }
    }

    if (diagBrace) {
      aCtx.strokeStyle = 'rgba(236, 244, 252, 0.72)';
      aCtx.lineWidth = 14;
      for (let k = -4; k <= 8; k++) {
        aCtx.beginPath(); aCtx.moveTo(k * 256, 0); aCtx.lineTo(k * 256 + 1024, 1024); aCtx.stroke();
        aCtx.beginPath(); aCtx.moveTo(k * 256 + 1024, 0); aCtx.lineTo(k * 256, 1024); aCtx.stroke();
      }
      eCtx.strokeStyle = '#000000';
      eCtx.lineWidth = 14;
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

  const marunouchiSet = buildTokyoFacade({
    baseCol: '#384654', mullionCol: '#a8b7c7', spandrelCol: '#293440',
    glassTop: '#1f364c', glassBot: '#537794', cols: 10, rows: 18, litChance: 0.48,
    glowPalette: ['#e6f4ff', '#fff3cf', '#cbeeff', '#ffe6b8'],
  });
  const facadeMarunouchi = addMat({
    map: marunouchiSet.map, bumpMap: marunouchiSet.bumpMap, bumpScale: 0.036,
    emissiveMap: marunouchiSet.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.11,
    roughness: 0.16, metalness: 0.68, envMapIntensity: 1.85,
  }, 1.55, 0.11);

  const shinjukuSet = buildTokyoFacade({
    baseCol: '#cfd3d8', mullionCol: '#e8ecf0', spandrelCol: '#9ea6b0',
    glassTop: '#24303e', glassBot: '#46586b', cols: 10, rows: 16, litChance: 0.46, tileLines: true,
    glowPalette: ['#fff4d4', '#e0f2fe', '#ffe4b0'],
  });
  const facadeShinjuku = addMat({
    map: shinjukuSet.map, bumpMap: shinjukuSet.bumpMap, bumpScale: 0.055,
    emissiveMap: shinjukuSet.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.09,
    roughness: 0.56, metalness: 0.14,
  }, 1.45, 0.09);

  const cocoonSet = buildTokyoFacade({
    baseCol: '#1f2b3c', mullionCol: '#98adc4', spandrelCol: '#243347',
    glassTop: '#16283e', glassBot: '#395a7e', cols: 12, rows: 18, litChance: 0.46, diagBrace: true,
    glowPalette: ['#7dd3fc', '#fef3c7', '#e0f2fe'],
  });
  const facadeCocoon = addMat({
    map: cocoonSet.map, bumpMap: cocoonSet.bumpMap, bumpScale: 0.045,
    emissiveMap: cocoonSet.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.13,
    roughness: 0.16, metalness: 0.72, envMapIntensity: 1.95,
  }, 1.65, 0.13);

  const asahiSet = buildTokyoFacade({
    baseCol: '#c48118', mullionCol: '#f2ca7e', spandrelCol: '#a66810',
    glassTop: '#c48118', glassBot: '#e3a73b', cols: 10, rows: 16, litChance: 0.45, amberMug: true,
    glowPalette: ['#fff2b2', '#ffd166', '#ffffff'],
    uplightHex: 'rgba(255,215,110,0.18)',
  });
  const facadeAsahi = addMat({
    map: asahiSet.map, bumpMap: asahiSet.bumpMap, bumpScale: 0.03,
    emissiveMap: asahiSet.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.15,
    roughness: 0.14, metalness: 0.72, envMapIntensity: 1.95,
  }, 1.55, 0.15);

  const ginzaSet = buildTokyoFacade({
    baseCol: '#c6baa8', mullionCol: '#9e8462', spandrelCol: '#594b3c',
    glassTop: '#2a2e36', glassBot: '#535e6c', cols: 8, rows: 14, litChance: 0.50, tileLines: true,
    glowPalette: ['#ffe3a8', '#fff0cf', '#ffcf80'],
  });
  const facadeGinza = addMat({
    map: ginzaSet.map, bumpMap: ginzaSet.bumpMap, bumpScale: 0.05,
    emissiveMap: ginzaSet.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.09,
    roughness: 0.48, metalness: 0.22,
  }, 1.46, 0.09);

  const akibaSet = buildTokyoFacade({
    baseCol: '#1c2028', mullionCol: '#454e5e', spandrelCol: '#282e3a',
    glassTop: '#121824', glassBot: '#263448', cols: 10, rows: 16, litChance: 0.54,
    glowPalette: ['#f9a8d4', '#67e8f9', '#fde68a', '#c4b5fd', '#ffffff'],
  });
  const facadeAkiba = addMat({
    map: akibaSet.map, bumpMap: akibaSet.bumpMap, bumpScale: 0.032,
    emissiveMap: akibaSet.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.14,
    roughness: 0.24, metalness: 0.62, envMapIntensity: 1.7,
  }, 1.72, 0.14);

  // ANIMATED SCROLLING SHIBUYA / SHINJUKU 3D NEON MEDIA SCREEN (kinetic UV scroll!)
  const kineticScreenTex = makeCanvasTex(1024, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, '#3b0764');
    g.addColorStop(0.28, '#be185d');
    g.addColorStop(0.55, '#0369a1');
    g.addColorStop(0.80, '#4c1d95');
    g.addColorStop(1, '#3b0764');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Sweeping kinetic cyber-ribbons & speed chevrons
    for (let r = 0; r < 5; r++) {
      ctx.strokeStyle = r % 2 ? 'rgba(103,232,249,0.78)' : 'rgba(251,191,36,0.78)';
      ctx.lineWidth = 4 + (r % 2) * 3;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 16) {
        const y = h * (0.18 + r * 0.16) + Math.sin((x / w) * Math.PI * 4 + r) * 18;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(8, 12, 22, 0.56)';
    ctx.fillRect(0, h * 0.28, w, h * 0.44);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 58px "Noto Sans JP", "Titillium Web", sans-serif';
    ctx.fillText('渋谷 109  ·  TOKYO GRAND PRIX 1200M  ·  新宿', w * 0.5, h * 0.50);
    ctx.fillStyle = 'rgba(0,0,0,0.20)';
    for (let y = 0; y < h; y += 5) ctx.fillRect(0, y, w, 1.5);
  });
  kineticScreenTex.wrapS = THREE.RepeatWrapping;
  const kineticScreenMat = addMat({
    map: kineticScreenTex, emissiveMap: kineticScreenTex, emissive: 0xffffff, emissiveIntensity: 0.58,
    roughness: 0.22,
  }, 1.80, 0.58);

  // Shuto Expressway Bilingual Overhead Highway Gantry Signs
  function createExpresswaySignMat(jpText, enText, routeCode, accentHex = '#22c55e') {
    const tex = makeCanvasTex(1024, 160, (ctx, w, h) => {
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#0a5c36'); bg.addColorStop(1, '#064026');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 8; ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.fillStyle = accentHex; ctx.fillRect(28, 28, 124, h - 56);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4; ctx.strokeRect(28, 28, 124, h - 56);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff'; ctx.font = '900 54px "Titillium Web", sans-serif';
      ctx.fillText(routeCode, 90, h * 0.52);
      ctx.textAlign = 'left'; ctx.font = '900 56px "Noto Sans JP", "PingFang SC", sans-serif';
      ctx.fillText(jpText, 182, h * 0.42);
      ctx.fillStyle = '#d1fae5'; ctx.font = '700 32px "Titillium Web", sans-serif';
      ctx.fillText(enText, 184, h * 0.78);
      ctx.fillStyle = '#ffffff'; ctx.font = '900 58px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('↓  ↓', w - 102, h * 0.54);
    });
    return addMat({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.36, roughness: 0.28 }, 1.42, 0.36);
  }
  const expressSigns = {
    gate:     createExpresswaySignMat('丸の内 · ゲート貫通', 'GATE TOWER PORTAL · 360° LOOP', 'C1', '#ef4444'),
    shinjuku: createExpresswaySignMat('新宿 · 歌舞伎町',    'SHINJUKU · KABUKICHO ESSES',     '4',  '#f43f5e'),
    roppongi: createExpresswaySignMat('六本木 · 東京タワー', 'ROPPONGI · TOKYO TOWER',         '2',  '#f59e0b'),
    odaiba:   createExpresswaySignMat('お台場 · 湾岸線',    'ODAIBA · FUJI TV · WANGAN',      'B',  '#0ea5e9'),
    rainbow:  createExpresswaySignMat('レインボーブリッジ',  'RAINBOW BRIDGE · JCT OVERPASS', '11', '#10b981'),
  };

  function createKanjiBladeMat(chars, bgHex, borderHex, textHex = '#ffffff') {
    const tex = makeCanvasTex(160, 640, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, '#090b12'); g.addColorStop(0.5, bgHex); g.addColorStop(1, '#090b12');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = borderHex; ctx.lineWidth = 9; ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.fillStyle = textHex; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const step = (h - 60) / Math.max(1, chars.length);
      ctx.font = `900 ${Math.min(82, Math.floor(step * 0.80))}px "Noto Sans JP", "PingFang SC", sans-serif`;
      for (let i = 0; i < chars.length; i++) ctx.fillText(chars[i], w * 0.5, 36 + step * (i + 0.5));
    });
    return addMat({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.48, roughness: 0.22 }, 1.85, 0.48);
  }
  const kanjiBlades = {
    tokyo:    createKanjiBladeMat(['東', '京', 'G', 'P'],  '#280d18', '#f43f5e', '#fff5f7'),
    shinjuku: createKanjiBladeMat(['新', '宿', '大', '通'], '#0d1d36', '#38bdf8', '#f0f9ff'),
    shibuya:  createKanjiBladeMat(['渋', '谷', '1', '0', '9'], '#2a142c', '#f472b6', '#fdf2f8'),
    ginza:    createKanjiBladeMat(['銀', '座', '中', '央'], '#261c0e', '#fbbf24', '#fffbeb'),
    wangan:   createKanjiBladeMat(['湾', '岸', '高', '速'], '#0b242a', '#2dd4bf', '#f0fdfa'),
    akiba:    createKanjiBladeMat(['秋', '葉', '原'],      '#221032', '#c084fc', '#faf5ff'),
  };

  // Shimmering Tokyo Bay Waterfront (animated UV ripple!)
  const tokyoBayTex = makeCanvasTex(1024, 1024, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#0c5270'); g.addColorStop(0.5, '#0a435e'); g.addColorStop(1, '#072d42');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2400; i++) {
      ctx.fillStyle = i % 3 === 0 ? 'rgba(186,236,255,0.14)' : 'rgba(6,24,38,0.16)';
      ctx.fillRect(rand() * w, rand() * h, 16 + rand() * 52, 1.8);
    }
    for (let i = 0; i < 14; i++) {
      const rx = (i + 0.5) * (w / 14);
      const rg = ctx.createRadialGradient(rx, h * 0.28, 6, rx, h * 0.28, 86);
      rg.addColorStop(0, i % 2 ? 'rgba(255,214,148,0.22)' : 'rgba(125,211,252,0.22)');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg; ctx.fillRect(rx - 86, 0, 172, h * 0.65);
    }
  }, 4, 3);
  const tokyoBayMat = addMat({
    map: tokyoBayTex, bumpMap: tokyoBayTex, bumpScale: 0.035,
    emissiveMap: tokyoBayTex, emissive: 0x38bdf8, emissiveIntensity: 0.06,
    roughness: 0.08, metalness: 0.34, envMapIntensity: 2.2,
  }, 0.68, 0.06);

  const cityGroundTex = makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#363b44'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 3600; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
      ctx.fillRect(rand() * w, rand() * h, 2, 2);
    }
    ctx.strokeStyle = 'rgba(203,213,225,0.14)'; ctx.lineWidth = 2;
    for (let i = 0; i <= w; i += 64) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
    }
  }, 18, 18);
  const cityGroundMat = new THREE.MeshStandardMaterial({
    map: cityGroundTex, bumpMap: cityGroundTex, bumpScale: 0.025, roughness: 0.86, metalness: 0.06,
  });

  const scrambleTex = makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#2b303a'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(248,250,252,0.86)';
    for (let x = 80; x < 432; x += 26) {
      ctx.fillRect(x, 34, 14, 52); ctx.fillRect(x, h - 86, 14, 52);
      ctx.fillRect(34, x, 52, 14); ctx.fillRect(w - 86, x, 52, 14);
    }
    ctx.save(); ctx.translate(w * 0.5, h * 0.5);
    for (const rot of [Math.PI * 0.25, -Math.PI * 0.25]) {
      ctx.save(); ctx.rotate(rot);
      for (let d = -180; d <= 180; d += 26) ctx.fillRect(d - 6, -24, 13, 48);
      ctx.restore();
    }
    ctx.restore();
  });
  const scrambleMat = new THREE.MeshStandardMaterial({ map: scrambleTex, roughness: 0.82, metalness: 0.05 });

  const plazaTex = makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#b9bcc2'; ctx.fillRect(0, 0, w, h);
    const tile = 32;
    for (let y = 0; y < h; y += tile) for (let x = 0; x < w; x += tile) {
      const sh = (Math.floor(x / tile) + Math.floor(y / tile)) % 2 === 0 ? 10 : -8;
      ctx.fillStyle = `rgb(${182 + sh}, ${186 + sh}, ${192 + sh})`;
      ctx.fillRect(x + 1, y + 1, tile - 2, tile - 2);
    }
  }, 8, 8);
  const plazaMat = new THREE.MeshStandardMaterial({ map: plazaTex, bumpMap: plazaTex, bumpScale: 0.02, roughness: 0.76, metalness: 0.06 });

  const wallAlb = makeCanvasTex(1024, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#c8ccd2'); g.addColorStop(0.82, '#9fa6b0'); g.addColorStop(1, '#717882');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) {
      ctx.fillStyle = 'rgba(30,36,44,0.22)'; ctx.fillRect(0, y, w, 2);
      ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fillRect(0, y + 2, w, 1.5);
    }
    for (let x = 0; x < w; x += 128) {
      ctx.fillStyle = 'rgba(26,32,40,0.26)'; ctx.fillRect(x, 0, 4, h);
      ctx.fillStyle = 'rgba(24,30,38,0.20)'; ctx.fillRect(x + 20, 44, 88, h - 88);
    }
  }, 6, 2);
  const wallEmi = makeCanvasTex(1024, 512, (ctx, w, h) => {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 128) {
      const wg = ctx.createRadialGradient(x + 64, 48, 4, x + 64, 130, 115);
      wg.addColorStop(0, 'rgba(215,236,255,0.52)'); wg.addColorStop(0.6, 'rgba(148,200,255,0.16)'); wg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = wg; ctx.fillRect(x + 14, 32, 100, 220);
    }
  }, 6, 2);
  const retainingWallMat = addMat({
    map: wallAlb, bumpMap: wallAlb, bumpScale: 0.04,
    emissiveMap: wallEmi, emissive: 0xffffff, emissiveIntensity: 0.0, roughness: 0.78, metalness: 0.08,
  }, 0.78, 0.0);

  // Mullioned Illuminated Lobby / Observation Deck Glass (never flat cream!)
  const lobbyGlassAlb = makeCanvasTex(512, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#ffe8be'); g.addColorStop(0.5, '#d6b482'); g.addColorStop(1, '#3b3228');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1f252f';
    for (let x = 0; x < w; x += 48) ctx.fillRect(x, 0, 6, h);
    ctx.fillRect(0, 0, w, 14); ctx.fillRect(0, h * 0.58, w, 6); ctx.fillRect(0, h - 14, w, 14);
  }, 2, 1);
  const lobbyGlassEmi = makeCanvasTex(512, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#fff2d0'); g.addColorStop(0.65, '#ffc870'); g.addColorStop(1, '#3a220c');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#000';
    for (let x = 0; x < w; x += 48) ctx.fillRect(x - 1, 0, 8, h);
    ctx.fillRect(0, 0, w, 14); ctx.fillRect(0, h * 0.58, w, 6); ctx.fillRect(0, h - 14, w, 14);
  }, 2, 1);
  const lobbyGlowMat = addMat({
    map: lobbyGlassAlb, emissiveMap: lobbyGlassEmi, emissive: 0xffffff, emissiveIntensity: 0.25,
    roughness: 0.16, metalness: 0.48,
  }, 1.55, 0.25);

  const concreteTrimMat = new THREE.MeshStandardMaterial({ color: 0xdce1e8, map: wallAlb, bumpMap: wallAlb, bumpScale: 0.015, roughness: 0.68, metalness: 0.08 });
  const darkSteelMat    = new THREE.MeshStandardMaterial({ color: 0x242a34, roughness: 0.34, metalness: 0.78 });
  const satinAlumMat    = new THREE.MeshStandardMaterial({ color: 0xd0d8e2, roughness: 0.26, metalness: 0.78, envMapIntensity: 1.5 });
  const titaniumOrbMat  = new THREE.MeshStandardMaterial({ color: 0xd8e2ec, roughness: 0.14, metalness: 0.92, envMapIntensity: 2.1 });
  const cedarTimberMat  = new THREE.MeshStandardMaterial({ color: 0xbd8954, roughness: 0.68, metalness: 0.04 });
  const towerRedMat     = new THREE.MeshStandardMaterial({ color: 0xe63b24, roughness: 0.36, metalness: 0.45 });
  const towerWhiteMat   = new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.34, metalness: 0.38 });
  const skytreeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xeaf1f7, roughness: 0.28, metalness: 0.52, envMapIntensity: 1.4 });
  const vermilionWoodMat = new THREE.MeshStandardMaterial({ color: 0xc83222, roughness: 0.52, metalness: 0.08 });
  const pagodaPlasterMat = new THREE.MeshStandardMaterial({ color: 0xf2ede4, roughness: 0.80, metalness: 0.02 });
  const kawaraRoofMat   = new THREE.MeshStandardMaterial({ color: 0x2f3640, roughness: 0.58, metalness: 0.22 });
  const brushedGoldMat  = new THREE.MeshStandardMaterial({ color: 0xe6ba50, roughness: 0.18, metalness: 0.90, envMapIntensity: 1.8 });
  const shinkansenBlueMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.24, metalness: 0.55 });
  const roofDeckMat     = new THREE.MeshStandardMaterial({ color: 0x4b515c, roughness: 0.88, metalness: 0.06 });

  const helipadTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#343b46'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 10;
    ctx.beginPath(); ctx.arc(w * 0.5, h * 0.5, w * 0.39, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(w * 0.36, h * 0.27); ctx.lineTo(w * 0.36, h * 0.73);
    ctx.moveTo(w * 0.64, h * 0.27); ctx.lineTo(w * 0.64, h * 0.73);
    ctx.moveTo(w * 0.36, h * 0.50); ctx.lineTo(w * 0.64, h * 0.50);
    ctx.stroke();
  });
  const helipadMat = new THREE.MeshStandardMaterial({ map: helipadTex, roughness: 0.78, metalness: 0.08 });

  const canopyTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#f4f7fb'); g.addColorStop(0.5, '#e2e8f0'); g.addColorStop(1, '#cbd5e1');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(30,41,59,0.22)';
    for (let x = 0; x < w; x += 32) ctx.fillRect(x, 0, 3, h);
  }, 4, 1);
  const grandstandRoofMat = new THREE.MeshStandardMaterial({ map: canopyTex, roughness: 0.40, metalness: 0.14 });

  const standTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#2b313c'; ctx.fillRect(0, 0, w, h);
    const pal = ['#e11d48', '#f8fafc', '#1e293b', '#0ea5e9'];
    for (let y = 0; y < h; y += 16) {
      ctx.fillStyle = '#181c24'; ctx.fillRect(0, y, w, 5);
      for (let x = 0; x < w; x += 12) {
        ctx.fillStyle = ((x / 12) % 10 === 0) ? '#9ca3af' : pal[(Math.floor(y / 16) + Math.floor(x / 36)) % pal.length];
        ctx.fillRect(x + 1, y + 5, 9, 9);
      }
    }
  }, 4, 2);
  const grandstandSeatMat = new THREE.MeshStandardMaterial({ map: standTex, roughness: 0.72, metalness: 0.08 });

  const fenceTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(218,226,238,0.36)'; ctx.lineWidth = 1.0;
    for (let x = 0; x < w; x += 12) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y < h; y += 12) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    ctx.fillStyle = 'rgba(232,238,246,0.78)'; ctx.fillRect(0, 0, w, 5); ctx.fillRect(0, h - 5, w, 5);
    ctx.fillStyle = 'rgba(232,238,246,0.52)';
    for (const fy of [0.28, 0.54, 0.78]) ctx.fillRect(0, h * fy, w, 2);
  }, 4, 1);
  const catchFenceMat = new THREE.MeshBasicMaterial({ map: fenceTex, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });

  const barkMat = new THREE.MeshStandardMaterial({ color: 0x4f3e33, roughness: 0.90, metalness: 0.02 });
  const sakuraMat = new THREE.MeshStandardMaterial({ color: 0xf7b8cc, roughness: 0.72, metalness: 0.02 });
  const parkGreenMat = new THREE.MeshStandardMaterial({ color: 0x3b7a48, roughness: 0.76, metalness: 0.02 });

  const aoTex = makeCanvasTex(64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, 'rgba(8,10,14,0.62)'); g.addColorStop(0.55, 'rgba(8,10,14,0.26)'); g.addColorStop(1, 'rgba(8,10,14,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  });
  const aoMat = new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, depthWrite: false });

  // Dynamic Light-Show Emissive Materials (modulated smoothly in updateDynamics!)
  const neonCyanMat    = addMat({ color: 0xcffafe, emissive: 0x38bdf8, emissiveIntensity: 0.45, roughness: 0.22 }, 2.3, 0.45);
  const neonSakuraMat  = addMat({ color: 0xfce7f3, emissive: 0xf472b6, emissiveIntensity: 0.44, roughness: 0.24 }, 2.3, 0.44);
  const neonCrimsonMat = addMat({ color: 0xffe4e6, emissive: 0xf43f5e, emissiveIntensity: 0.46, roughness: 0.24 }, 2.4, 0.46);
  const neonAmberMat   = addMat({ color: 0xfff3c4, emissive: 0xffa726, emissiveIntensity: 0.46, roughness: 0.24 }, 2.4, 0.46);
  const neonVioletMat  = addMat({ color: 0xf3e8ff, emissive: 0xa855f7, emissiveIntensity: 0.42, roughness: 0.24 }, 2.2, 0.42);
  const warmLampMat    = addMat({ color: 0xfff5dc, emissive: 0xffd28a, emissiveIntensity: 0.42, roughness: 0.20 }, 2.5, 0.42);
  const beaconMat      = new THREE.MeshStandardMaterial({ color: 0xffc8c8, emissive: 0xff1e42, emissiveIntensity: 2.2, roughness: 0.2 });
  const skytreeRingMat = new THREE.MeshStandardMaterial({ color: 0xd8f3ff, emissive: 0x22d3ee, emissiveIntensity: 1.8, roughness: 0.2 });

  return {
    facadeMarunouchi, facadeShinjuku, facadeCocoon, facadeAsahi, facadeGinza, facadeAkiba,
    kineticScreenMat, kineticScreenTex, expressSigns, kanjiBlades,
    tokyoBayMat, tokyoBayTex, cityGroundMat, scrambleMat, plazaMat, retainingWallMat, lobbyGlowMat,
    concreteTrimMat, darkSteelMat, satinAlumMat, titaniumOrbMat, cedarTimberMat,
    towerRedMat, towerWhiteMat, skytreeWhiteMat, vermilionWoodMat, pagodaPlasterMat, kawaraRoofMat,
    brushedGoldMat, shinkansenBlueMat, roofDeckMat, helipadMat, grandstandRoofMat, grandstandSeatMat,
    catchFenceMat, barkMat, sakuraMat, parkGreenMat, aoMat,
    neonCyanMat, neonSakuraMat, neonCrimsonMat, neonAmberMat, neonVioletMat, warmLampMat, beaconMat, skytreeRingMat,
  };
}

function createCityBatcher(parent) {
  const batches = new Map();
  const pose = new THREE.Object3D();
  const tmpM = new THREE.Matrix4();
  const tmpS = new THREE.Vector3();
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 14);
  const octGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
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
    boxBasis, patchBasis,
    cyl: addKind(cylGeo, true),
    oct: addKind(octGeo, true),
    blossom: addKind(sphereGeo, true),
    patch: addKind(planeGeo, false),
    finish,
  };
}

export function buildTokyoMetropolis(group, spline, hw, nightPitGlows) {
  const cityRoot = new THREE.Group();
  cityRoot.name = 'TokyoMetropolis';
  group.add(cityRoot);

  const kit = createTokyoMaterialKit(nightPitGlows);
  const b = createCityBatcher(cityRoot);
  const safeBaseHW = Math.max(hw, 3.05); // Always clears MAX 4× car width!

  const samples = [];
  for (let s = 0; s < spline.length; s += 2.0) {
    const fr = spline.sample(s);
    samples.push({ s, x: fr.pos.x, y: fr.pos.y, z: fr.pos.z, w: safeBaseHW * (fr.widthMult || 1.0) });
  }

  function minDistToTrack(x, z) {
    let bestD = Infinity, bestY = 18;
    for (let i = 0; i < samples.length; i++) {
      const p = samples[i];
      const d = Math.hypot(x - p.x, z - p.z) - p.w;
      if (d < bestD) { bestD = d; bestY = p.y; }
    }
    return { dist: bestD, trackY: bestY };
  }

  function isClearOfTrackAndPit(x, z, halfW, halfD, margin = 3.2) {
    const rad = Math.hypot(halfW, halfD);
    // Keep 1200m Pit Lane & 5 P-Room Garages (s=1104..1200 -> X in [-100, +10], Z in [-6, +26]) 100% clear!
    if (x + halfW > -100 && x - halfW < 10 && z + halfD > -6 && z - halfD < 26) return false;
    // Keep 360° Vertical Loop envelope (s=92..156 -> X in [82, 128], Z in [-10, +24]) clear of random buildings!
    if (x + halfW > 82 && x - halfW < 128 && z + halfD > -10 && z - halfD < 24) return false;
    const testPts = [
      [x, z], [x - halfW, z - halfD], [x + halfW, z - halfD], [x - halfW, z + halfD], [x + halfW, z + halfD],
    ];
    for (const [tx, tz] of testPts) {
      for (let i = 0; i < samples.length; i++) {
        const p = samples[i];
        if (Math.hypot(tx - p.x, tz - p.z) - p.w < margin) return false;
      }
    }
    if (rad > 10 && minDistToTrack(x, z).dist < rad * 0.45) return false;
    return true;
  }

  const GROUND_Y = 6.0;
  const BAY_Y = 7.4;

  function getTerraceY(x, z) {
    const info = minDistToTrack(x, z);
    if (info.dist < 56) return Math.max(GROUND_Y + 2.0, info.trackY - 1.8);
    const u = THREE.MathUtils.clamp((info.dist - 56) / 76, 0, 1);
    return THREE.MathUtils.lerp(Math.max(GROUND_Y + 2.5, info.trackY - 2.0), GROUND_Y + 1.5, u);
  }
  function addGroundAO(x, y, z, w, d) {
    b.patch(kit.aoMat, x, y + 0.06, z, w * 1.24, d * 1.24, 1, 0xffffff, 0, -Math.PI * 0.5);
  }

  // --- 1. Tokyo Bespoke Road Masterplan (100% tailored to actual terraces & skyline — ZERO repeating template!) ---
  const tokyoGroundRoads = [
    // Uchibori-dōri (Outer North Grand Ring sweeping cleanly north of Marunouchi & Shibuya, curving west into Wangan!)
    { pts: [[-355, -24], [-265, -94], [-146, -94], [126, -94], [244, -94], [335, -94]], width: 13.5, hasTraffic: true },
    // Sotobori-dōri (Far-North Metropolitan Arterial)
    { pts: [[-355, -172], [-255, -172], [-146, -172], [-44, -172], [58, -172], [126, -172], [244, -172], [335, -172]], width: 12.0, hasTraffic: true },
    // Akasaka–Wangan Valley Avenue (threads cleanly between Marunouchi/Akasaka terraces and West Wangan Towers!)
    { pts: [[-146, -172], [-146, -94], [-146, 18], [-146, 146], [-104, 196]], width: 12.5, hasTraffic: true },
    // Shuto Underpass South-Central Boulevard (sweeps through the open canyon between Central Core and Shiba/Odaiba!)
    { pts: [[-260, 146], [-146, 146], [0, 146], [126, 146], [142, 146], [142, 198], [244, 198], [325, 198]], width: 13.0, hasTraffic: true },
    // Shinjuku–Roppongi Valley Arterial (threads cleanly between Roppongi Terrace and East Shinjuku Terrace!)
    { pts: [[126, -172], [126, -94], [126, 20], [126, 146]], width: 12.5, hasTraffic: true },
    // East Shinjuku Outer Ring & Branch Streets (east of Shinjuku Terrace X=215)
    { pts: [[244, -172], [244, -94], [244, 24], [244, 136], [244, 198]], width: 12.5, hasTraffic: true },
    { pts: [[244, 24], [335, 24]], width: 10.0, hasTraffic: true },
    { pts: [[244, 136], [335, 136]], width: 10.0, hasTraffic: true },
    // West Wangan Coastal Collector (threads cleanly between West Skyline X=-238 and Far-West Terrace X=-277!)
    { pts: [[-260, -94], [-260, 18], [-260, 146]], width: 11.5, hasTraffic: true },
    { pts: [[-355, -24], [-355, 18], [-355, 146], [-355, 212]], width: 11.5, hasTraffic: true },
    { pts: [[-355, 18], [-260, 18], [-146, 18]], width: 10.5, hasTraffic: true },
    // Organic Irregular North-Side Machiya & Ginza Cross-Streets (varied block widths, zero checkerboard!)
    { pts: [[-255, -240], [-255, -172], [-255, -94]], width: 9.5, hasTraffic: false },
    { pts: [[-44, -240], [-44, -172], [-44, -94]], width: 10.0, hasTraffic: true },
    { pts: [[58, -240], [58, -172], [58, -94]], width: 10.0, hasTraffic: true },
    { pts: [[-255, -240], [-44, -240], [58, -240], [244, -240]], width: 10.5, hasTraffic: false },
  ];
  const planner = createUrbanPlanner(tokyoGroundRoads);

  // Extended distant metropolitan base skirt under far fog (muted stone, ZERO repeating grid!)
  const farSkirt = new THREE.Mesh(
    new THREE.PlaneGeometry(1650, 1200),
    new THREE.MeshStandardMaterial({ color: 0x7a828d, roughness: 0.92, metalness: 0.03 })
  );
  farSkirt.rotation.x = -Math.PI * 0.5;
  farSkirt.position.set(-20, GROUND_Y - 0.14, -160);
  cityRoot.add(farSkirt);

  // Seamless L-shaped Tokyo Bay water across South & West Odaiba waterfront (extends cleanly past far horizon!)
  const baySouth = new THREE.Mesh(new THREE.PlaneGeometry(1650, 720), kit.tokyoBayMat);
  baySouth.rotation.x = -Math.PI * 0.5;
  baySouth.position.set(-40, BAY_Y, 562);
  baySouth.receiveShadow = true;
  cityRoot.add(baySouth);

  const bayWest = new THREE.Mesh(new THREE.PlaneGeometry(520, 460), kit.tokyoBayMat);
  bayWest.rotation.x = -Math.PI * 0.5;
  bayWest.position.set(-535, BAY_Y, 20);
  bayWest.receiveShadow = true;
  cityRoot.add(bayWest);

  // Distant Snow-Capped Mount Fuji on the West Horizon
  {
    const fuji = new THREE.Mesh(new THREE.CylinderGeometry(28, 185, 108, 18), new THREE.MeshStandardMaterial({ color: 0x677892, roughness: 0.94 }));
    fuji.position.set(-540, GROUND_Y + 48, -140);
    cityRoot.add(fuji);
    const snow = new THREE.Mesh(new THREE.CylinderGeometry(27.5, 66, 32, 18), new THREE.MeshStandardMaterial({ color: 0xf0f6fc, roughness: 0.85 }));
    snow.position.set(-540, GROUND_Y + 86, -140);
    cityRoot.add(snow);
  }

  function addTerracePad(x, topY, z, w, d, customMat = null) {
    planner.registerObstacle(x, z, w * 0.5, d * 0.5);
    const h = Math.max(2, topY - GROUND_Y);
    b.boxNoCast(kit.retainingWallMat, x, GROUND_Y + h * 0.5, z, w, h, d);
    for (let cy = GROUND_Y + 10; cy < topY - 2; cy += 10) {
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

  // Stepped Urban Terraces wrapping the 1200m Figure-8 footprint cleanly!
  addTerracePad(-10,  62.0, -48, 240, 44);                   // North Marunouchi & Government Plaza
  addTerracePad(158,  52.0, -28, 36,  36, kit.scrambleMat);  // Shibuya Scramble Crossing Plaza!
  addTerracePad(28,   38.0, 74,  126, 78);                   // Central-East Roppongi & Cocoon Courtyard
  addTerracePad(-64,  28.0, 68,  72,  66);                   // Central-West Akasaka / Edo Machiya Terrace
  addTerracePad(32,   26.0, 198, 128, 48, kit.parkGreenMat); // South Shiba Park (Tokyo Tower & Pagoda!)
  addTerracePad(-188, 26.0, 224, 128, 46);                   // South-West Odaiba Fuji-TV & Ferris Wheel Island!
  addTerracePad(188,  46.0, 62,  54,  160);                  // East Shinjuku & Skytree Skyline Terrace
  addTerracePad(-300, 32.0, 140, 46,  140);                  // Far-West Wangan Skyline Terrace

  // --- 2. Track-Piercing & Crossover Hero Architecture (True Interactive Track-City Integration!) ---

  // HERO A: GATE TOWER SKYSCRAPER PORTAL (The race track literally plunges THROUGH floors 4–7 at s=42..64!)
  {
    const fr = spline.sample(53);
    const cx = fr.pos.x, cy = fr.pos.y, cz = fr.pos.z;
    const yaw = Math.atan2(-fr.T.z, fr.T.x);
    const portalSpan = safeBaseHW * 1.15 * 2 + 6.4; // >= 13.5m clear opening (4× width safe!)
    const pierW = 24.0; // Length of building tunnel along track
    const colThick = 9.5;
    const upperStartY = cy + 12.0; // 12m generous headroom above track!
    const towerTopY = upperStartY + 34.0;

    // Twin massive flanking office tower legs straddling the track cleanly down to GROUND_Y
    for (const side of [-1, 1]) {
      const px = cx + fr.R.x * side * (portalSpan * 0.5 + colThick * 0.5);
      const pz = cz + fr.R.z * side * (portalSpan * 0.5 + colThick * 0.5);
      const legH = upperStartY - GROUND_Y;
      const legGeo = new THREE.BoxGeometry(pierW, legH, colThick);
      const uv = legGeo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * 4);
      const legMesh = new THREE.Mesh(legGeo, kit.facadeCocoon);
      legMesh.position.set(px, GROUND_Y + legH * 0.5, pz);
      legMesh.rotation.y = yaw;
      legMesh.castShadow = true; legMesh.receiveShadow = true;
      cityRoot.add(legMesh);
      // Warm glowing interior tunnel office windows looking onto the race cars!
      const ix = cx + fr.R.x * side * (portalSpan * 0.5 + 0.15);
      const iz = cz + fr.R.z * side * (portalSpan * 0.5 + 0.15);
      b.box(kit.lobbyGlowMat, ix, cy + 5.2, iz, pierW - 2.0, 5.2, 0.25, 0xffffff, yaw);
    }

    // Upper Skyscraper Bridge Volume spanning cleanly OVER the track (floors 8–18!)
    const totalD = portalSpan + colThick * 2;
    const upH = towerTopY - upperStartY;
    const upGeo = new THREE.BoxGeometry(pierW, upH, totalD);
    const uUv = upGeo.attributes.uv;
    for (let i = 0; i < uUv.count; i++) uUv.setXY(i, uUv.getX(i) * 3, uUv.getY(i) * 2);
    const upMesh = new THREE.Mesh(upGeo, kit.facadeCocoon);
    upMesh.position.set(cx, upperStartY + upH * 0.5, cz);
    upMesh.rotation.y = yaw;
    upMesh.castShadow = true; upMesh.receiveShadow = true;
    cityRoot.add(upMesh);

    // Sculpted tunnel portal steel ceiling ribs & glowing cyan/crimson speed strips inside the building!
    for (let k = -9; k <= 9; k += 4.5) {
      b.box(kit.darkSteelMat, cx + fr.T.x * k, upperStartY - 0.55, cz + fr.T.z * k, 0.8, 0.9, portalSpan + 0.6, 0xffffff, yaw);
      b.box(kit.neonCyanMat,  cx + fr.T.x * k, upperStartY - 1.05, cz + fr.T.z * k, 0.35, 0.22, portalSpan - 1.0, 0xffffff, yaw);
    }
    // Illuminated Gate Tower Rooftop Crown (dark architectural roof deck + crisp neon perimeter edge!)
    b.box(kit.roofDeckMat, cx, towerTopY + 0.5, cz, pierW + 0.4, 1.0, totalD + 0.4, 0xffffff, yaw);
    b.box(kit.neonCrimsonMat, cx + fr.T.x * (pierW * 0.5 + 0.15), towerTopY + 1.1, cz + fr.T.z * (pierW * 0.5 + 0.15), 0.36, 0.36, totalD + 0.6, 0xffffff, yaw);
    b.box(kit.neonCrimsonMat, cx - fr.T.x * (pierW * 0.5 + 0.15), towerTopY + 1.1, cz - fr.T.z * (pierW * 0.5 + 0.15), 0.36, 0.36, totalD + 0.6, 0xffffff, yaw);
    b.cyl(kit.beaconMat, cx, towerTopY + 5.5, cz, 0.55, 0.7, 0.55);
    b.cyl(kit.satinAlumMat, cx, towerTopY + 3.4, cz, 0.24, 4.2, 0.24);

    // Entry & Exit glowing Shuto Portal Signboard + Animated LED Ticker right above the tunnel mouth!
    const hLen = Math.hypot(fr.T.x, fr.T.z) || 1;
    const htx = fr.T.x / hLen, htz = fr.T.z / hLen;
    for (const faceSign of [-1, 1]) {
      const bx = cx + htx * faceSign * (pierW * 0.5 + 0.35);
      const bz = cz + htz * faceSign * (pierW * 0.5 + 0.35);
      const bYaw = Math.atan2(htx * faceSign, htz * faceSign);
      const sm = new THREE.Mesh(new THREE.PlaneGeometry(portalSpan + 4.0, 2.8), kit.expressSigns.gate);
      sm.position.set(bx, upperStartY + 2.2, bz);
      sm.rotation.y = bYaw;
      cityRoot.add(sm);
      const km = new THREE.Mesh(new THREE.PlaneGeometry(totalD - 4.0, 5.2), kit.kineticScreenMat);
      km.position.set(bx, upperStartY + 11.5, bz);
      km.rotation.y = bYaw;
      cityRoot.add(km);
    }
  }

  // HERO B: DOUBLE-DECK SHUTO FIGURE-8 CROSSOVER SUPER-PIERS (s1=580.5 Y=19.3m UNDER s2=957 Y=60.0m!)
  // 4 Corner Piers placed cleanly in the 4 DIAGONAL QUADRANTS outside BOTH lower & upper decks (ZERO track intrusion at 4× width!)
  {
    const frLow = spline.sample(580.5);
    const frHigh = spline.sample(957.0);
    const cx = frHigh.pos.x, cz = frHigh.pos.z;
    const spanLowHalf  = safeBaseHW * 1.28 + 5.8;
    const spanHighHalf = safeBaseHW * 1.24 + 5.6;
    const deckUnderY = Math.min(spline.sample(943).pos.y, spline.sample(971).pos.y) - 2.6;
    const pH = deckUnderY - GROUND_Y;
    for (const sLow of [-1, 1]) {
      for (const sHigh of [-1, 1]) {
        const px = cx + frLow.R.x * sLow * spanLowHalf + frHigh.R.x * sHigh * spanHighHalf;
        const pz = cz + frLow.R.z * sLow * spanLowHalf + frHigh.R.z * sHigh * spanHighHalf;
        b.box(kit.concreteTrimMat, px, GROUND_Y + pH * 0.5, pz, 2.8, pH, 2.8);
        b.box(kit.neonCyanMat,     px, frLow.pos.y + 16.0, pz, 2.98, 26.0, 0.28);
      }
    }
    // Structural steel cross-head box girders cleanly BELOW the climbing upper deck (ZERO intrusion!)
    const yawHigh = Math.atan2(-frHigh.T.z, frHigh.T.x);
    for (const sLow of [-1, 1]) {
      const gx = cx + frLow.R.x * sLow * spanLowHalf;
      const gz = cz + frLow.R.z * sLow * spanLowHalf;
      b.box(kit.darkSteelMat,  gx, deckUnderY - 0.5, gz, 2.4, 1.4, spanHighHalf * 2 + 2.8, 0xffffff, yawHigh);
      b.box(kit.neonSakuraMat, gx, deckUnderY - 1.3, gz, 2.0, 0.26, spanHighHalf * 2 + 2.0, 0xffffff, yawHigh);
    }
  }

  // HERO C: NEON HALO TRUSS FRAMING THE 360° VERTICAL LOOP (s=92..156, X≈104, Z≈5)
  {
    const lpMid = spline.sample(124);
    // Flanking Shinjuku curved media towers cleanly OUTSIDE the 360° loop envelope (Z=-22 & Z=+32)
    const loopWallZ = [-20, 32];
    for (const lz of loopWallZ) {
      const bx = 104;
      const by = 46;
      const sc = new THREE.Mesh(new THREE.PlaneGeometry(28, 8.5), kit.kineticScreenMat);
      sc.position.set(bx, by + 24, lz + (lz < 0 ? 5.6 : -5.6));
      sc.rotation.y = lz < 0 ? 0 : Math.PI;
      cityRoot.add(sc);
      b.box(kit.darkSteelMat, bx, GROUND_Y + (by + 28 - GROUND_Y) * 0.5, lz, 30, by + 28 - GROUND_Y, 10.5);
      b.box(kit.neonCyanMat,  bx, by + 29, lz, 30.4, 0.4, 10.9);
    }
    // Subtle overhead neon ring framing the top apex of the 360° loop!
    const halo = new THREE.Mesh(new THREE.TorusGeometry(13.5, 0.32, 8, 36), kit.neonSakuraMat);
    halo.position.set(lpMid.pos.x, lpMid.pos.y - 10.5, lpMid.pos.z);
    cityRoot.add(halo);
  }

  // --- 3. TWELVE BESPOKE NON-REPEATING TOKYO ARCHITECTURAL ARCHETYPES! ---

  function addSakuraTree(x, baseY, z, height = 7.2, isSakura = true) {
    addGroundAO(x, baseY, z, 3.6, 3.6);
    b.box(kit.concreteTrimMat, x, baseY + 0.30, z, 1.45, 0.60, 1.45);
    b.cyl(kit.barkMat, x, baseY + height * 0.34, z, 0.34, height * 0.56, 0.34);
    const mat = isSakura ? kit.sakuraMat : kit.parkGreenMat;
    const c1 = isSakura ? 0xfbcfe8 : 0x4d9458;
    const c2 = isSakura ? 0xf9a8d4 : 0x367342;
    const cy = baseY + height * 0.68;
    b.blossom(mat, x, cy + 0.85, z, 3.3, 2.2, 3.3, c1);
    b.blossom(mat, x + 1.3, cy + 0.15, z + 0.6, 2.6, 1.8, 2.6, c2);
    b.blossom(mat, x - 1.25, cy + 0.25, z + 0.75, 2.5, 1.8, 2.5, c1);
    b.blossom(mat, x + 0.35, cy + 0.20, z - 1.3, 2.6, 1.8, 2.6, c2);
  }

  function addStreetLamp(x, baseY, z, yaw = 0) {
    addGroundAO(x, baseY, z, 1.2, 1.2);
    b.cyl(kit.darkSteelMat, x, baseY + 0.45, z, 0.34, 0.90, 0.34);
    b.cyl(kit.darkSteelMat, x, baseY + 3.0, z, 0.13, 5.1, 0.13);
    b.box(kit.satinAlumMat, x, baseY + 5.55, z, 1.4, 0.12, 0.14, 0xffffff, yaw);
    const dx = Math.cos(yaw) * 0.64, dz = Math.sin(yaw) * 0.64;
    b.box(kit.warmLampMat, x + dx, baseY + 5.45, z + dz, 0.40, 0.12, 0.22, 0xffffff, yaw);
    b.box(kit.warmLampMat, x - dx, baseY + 5.45, z - dz, 0.40, 0.12, 0.22, 0xffffff, yaw);
  }

  function addPlinth(x, groundY, z, w, d, yaw = 0) {
    const h = Math.max(1.5, groundY - GROUND_Y);
    b.boxNoCast(kit.retainingWallMat, x, GROUND_Y + h * 0.5, z, w + 1.2, h, d + 1.2, 0xffffff, yaw);
    addGroundAO(x, groundY, z, w + 2.2, d + 2.2);
  }

  // ARCHETYPE 1: MODE GAKUEN COCOON TOWER (Sculpted Ellipsoidal White-Diagrid Cocoon Shell!)
  function buildCocoonTower(x, z, h = 72, rMax = 11.5, baseY = null) {
    const gy = baseY !== null ? baseY : getTerraceY(x, z);
    addPlinth(x, gy, z, rMax * 2.1, rMax * 2.1);
    const pts = [];
    for (let i = 0; i <= 14; i++) {
      const u = i / 14;
      const r = rMax * (0.58 + 0.44 * Math.sin(u * Math.PI * 0.92 + 0.14));
      pts.push(new THREE.Vector2(r, u * h));
    }
    const geo = new THREE.LatheGeometry(pts, 20);
    const m = new THREE.Mesh(geo, kit.facadeCocoon);
    m.position.set(x, gy, z);
    m.castShadow = true; m.receiveShadow = true;
    cityRoot.add(m);
    // Glowing vertical spine ribs + apex crown ring + blinking beacon
    b.cyl(kit.neonCyanMat, x, gy + h + 0.4, z, rMax * 1.15, 0.5, rMax * 1.15);
    b.cyl(kit.satinAlumMat, x, gy + h + 4.5, z, 0.28, 7.5, 0.28);
    b.cyl(kit.beaconMat, x, gy + h + 8.5, z, 0.55, 0.7, 0.55);
  }

  // ARCHETYPE 2: ASAHI BEER HALL & SCULPTED GOLDEN FLAME (アサヒビール吾妻橋!)
  function buildAsahiComplex(x, z, yaw = 0, baseY = null) {
    const gy = baseY !== null ? baseY : getTerraceY(x, z);
    addPlinth(x, gy, z, 36, 20, yaw);
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const lw = (lx, lz) => [x + lx * cosY + lz * sinY, z - lx * sinY + lz * cosY];

    // Golden Amber Beer-Mug Tower with white foam parapet!
    const [tx, tz] = lw(-8.5, 0);
    const mugGeo = new THREE.BoxGeometry(15, 48, 15);
    const mug = new THREE.Mesh(mugGeo, kit.facadeAsahi);
    mug.position.set(tx, gy + 24, tz);
    mug.rotation.y = yaw;
    mug.castShadow = true; mug.receiveShadow = true;
    cityRoot.add(mug);
    b.box(kit.towerWhiteMat, tx, gy + 49.2, tz, 15.8, 2.4, 15.8, 0xffffff, yaw);
    b.box(kit.neonAmberMat,  tx, gy + 47.8, tz, 16.0, 0.28, 16.0, 0xffffff, yaw);

    // Adjacent Black Granite Asahi Beer Hall crowned by the iconic sweeping Golden Flame!
    const [hx, hz] = lw(10.0, 0);
    b.box(kit.darkSteelMat, hx, gy + 10.0, hz, 16, 20, 16, 0xffffff, yaw);
    b.box(kit.lobbyGlowMat, hx, gy + 3.2, hz, 16.2, 4.2, 16.2, 0xffffff, yaw);
    const flamePts = [
      new THREE.Vector3(-4.5, 0.0, 0),
      new THREE.Vector3(-2.0, 3.8, 0),
      new THREE.Vector3( 3.2, 5.2, 0),
      new THREE.Vector3( 8.5, 3.6, 0),
      new THREE.Vector3(12.2, 6.4, 0),
    ];
    const fCurve = new THREE.CatmullRomCurve3(flamePts);
    const fGeo = new THREE.TubeGeometry(fCurve, 22, 1.85, 10, false);
    const fMesh = new THREE.Mesh(fGeo, kit.brushedGoldMat);
    fMesh.position.set(hx, gy + 21.2, hz);
    fMesh.rotation.y = yaw;
    fMesh.castShadow = true;
    cityRoot.add(fMesh);
  }

  // ARCHETYPE 3: SHIBUYA 109 CYLINDRICAL NEON DRUM TOWER (Animated Wrap-Around Media Facade!)
  function buildShibuya109(x, z, h = 44, r = 9.5, baseY = null) {
    const gy = baseY !== null ? baseY : getTerraceY(x, z);
    addPlinth(x, gy, z, r * 2.2, r * 2.2);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.04, h, 24), kit.facadeAkiba);
    body.position.set(x, gy + h * 0.5, z);
    body.castShadow = true; body.receiveShadow = true;
    cityRoot.add(body);
    // Wrap-around animated kinetic neon media band around the cylinder!
    const mediaRing = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.35, r + 0.35, 9.5, 28, 1, true), kit.kineticScreenMat);
    mediaRing.position.set(x, gy + h * 0.58, z);
    cityRoot.add(mediaRing);
    b.cyl(kit.neonSakuraMat, x, gy + h * 0.58 + 5.0, z, (r + 0.45) * 2, 0.42, (r + 0.45) * 2);
    b.cyl(kit.neonCyanMat,   x, gy + h * 0.58 - 5.0, z, (r + 0.45) * 2, 0.42, (r + 0.45) * 2);
    // Iconic rounded conical crown + beacon
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.35, r * 0.96, 7.5, 24), kit.satinAlumMat);
    cap.position.set(x, gy + h + 3.75, z);
    cityRoot.add(cap);
    b.cyl(kit.beaconMat, x, gy + h + 9.2, z, 0.5, 0.65, 0.5);
  }

  // ARCHETYPE 4: FUJI TV ODAIBA BUILDING (Twin Towers + Open Lattice Bridges + 18m Suspended Titanium Orb!)
  function buildFujiTVBuilding(x, z, yaw = 0, baseY = null) {
    const gy = baseY !== null ? baseY : getTerraceY(x, z);
    addPlinth(x, gy, z, 44, 22, yaw);
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const lw = (lx, lz) => [x + lx * cosY + lz * sinY, z - lx * sinY + lz * cosY];

    // Stepped podium base
    b.box(kit.concreteTrimMat, x, gy + 5.0, z, 42, 10, 20, 0xffffff, yaw);
    b.box(kit.lobbyGlowMat, x, gy + 4.5, z, 42.3, 4.5, 16, 0xffffff, yaw);

    // Twin open-frame glass towers flanking the central sky-void
    for (const sx of [-1, 1]) {
      const [tx, tz] = lw(sx * 14.5, 0);
      const tGeo = new THREE.BoxGeometry(12, 36, 18);
      const tMesh = new THREE.Mesh(tGeo, kit.facadeMarunouchi);
      tMesh.position.set(tx, gy + 10 + 18, tz);
      tMesh.rotation.y = yaw;
      tMesh.castShadow = true; tMesh.receiveShadow = true;
      cityRoot.add(tMesh);
    }
    // 3 iconic horizontal sky-corridors linking the twin towers!
    for (const cy of [18, 28, 38]) {
      b.box(kit.satinAlumMat, x, gy + cy, z, 20, 2.2, 5.2, 0xffffff, yaw);
      b.box(kit.neonCyanMat,  x, gy + cy + 1.25, z, 19.6, 0.25, 5.4, 0xffffff, yaw);
    }
    // Iconic gleaming 17m Titanium Geodesic Sphere ("Hachitama") suspended in the open center frame!
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(8.5, 2), kit.titaniumOrbMat);
    orb.position.set(x, gy + 31.5, z);
    orb.castShadow = true;
    cityRoot.add(orb);
    const orbRing = new THREE.Mesh(new THREE.TorusGeometry(8.7, 0.24, 8, 32), kit.neonCyanMat);
    orbRing.position.set(x, gy + 31.5, z);
    orbRing.rotation.x = Math.PI * 0.42;
    cityRoot.add(orbRing);
  }

  // ARCHETYPE 5: KENGO KUMA TIMBER-LATTICE PAVILION (Interlocking 3D Cedar Diagrid over Glowing Glass!)
  function buildKengoKumaPavilion(x, z, w = 22, d = 18, h = 34, yaw = 0, baseY = null) {
    const gy = baseY !== null ? baseY : getTerraceY(x, z);
    addPlinth(x, gy, z, w, d, yaw);
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const lw = (lx, lz) => [x + lx * cosY + lz * sinY, z - lx * sinY + lz * cosY];

    // Inner warm glowing glass core
    const core = new THREE.Mesh(new THREE.BoxGeometry(w - 1.6, h, d - 1.6), kit.facadeGinza);
    core.position.set(x, gy + h * 0.5, z);
    core.rotation.y = yaw;
    core.castShadow = true; core.receiveShadow = true;
    cityRoot.add(core);
    // Warm glowing timber-framed ground atrium
    b.box(kit.lobbyGlowMat, x, gy + 3.2, z, w - 0.8, 5.2, d - 0.8, 0xffffff, yaw);

    // 3D Interlocking Japanese Cedar-Timber Vertical & Horizontal Louver Cage!
    const nV = Math.floor(w / 2.6);
    for (let i = 0; i <= nV; i++) {
      const lx = -w * 0.48 + (w * 0.96 * i) / nV;
      for (const sd of [-1, 1]) {
        const [px, pz] = lw(lx, sd * (d * 0.5 + 0.15));
        b.box(kit.cedarTimberMat, px, gy + h * 0.5, pz, 0.42, h + 0.6, 0.55, 0xffffff, yaw);
      }
    }
    for (let ry = 5.5; ry < h; ry += 5.2) {
      b.box(kit.cedarTimberMat, x, gy + ry, z, w + 0.9, 0.42, d + 0.9, 0xffffff, yaw);
    }
    // Overhanging Japanese modern wooden eave roof + rooftop garden!
    b.box(kit.cedarTimberMat, x, gy + h + 0.45, z, w + 2.6, 0.55, d + 2.6, 0xffffff, yaw);
    b.box(kit.parkGreenMat,   x, gy + h + 0.85, z, w * 0.78, 0.25, d * 0.76, 0xffffff, yaw);
  }

  // ARCHETYPE 6: ROPPONGI HILLS MORI OCTAGONAL SUPER-TOWER (Chamfered 8-Sided Drum + Flared Sky-Deck!)
  function buildMoriOctagonTower(x, z, r = 13.5, h = 68, baseY = null) {
    const gy = baseY !== null ? baseY : getTerraceY(x, z);
    addPlinth(x, gy, z, r * 2.1, r * 2.1);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.94, r, h * 0.78, 8), kit.facadeMarunouchi);
    body.position.set(x, gy + h * 0.39, z);
    body.rotation.y = Math.PI / 8;
    body.castShadow = true; body.receiveShadow = true;
    cityRoot.add(body);
    // Flared octagonal sky-gallery crown & glowing rim
    b.oct(kit.satinAlumMat, x, gy + h * 0.80, z, r * 2.15, 2.2, r * 2.15, 0xffffff, Math.PI / 8);
    b.oct(kit.lobbyGlowMat, x, gy + h * 0.85, z, r * 1.92, 4.8, r * 1.92, 0xffffff, Math.PI / 8);
    b.oct(kit.satinAlumMat, x, gy + h * 0.90, z, r * 2.18, 2.0, r * 2.18, 0xffffff, Math.PI / 8);
    b.oct(kit.neonAmberMat, x, gy + h * 0.92, z, r * 2.20, 0.36, r * 2.20, 0xffffff, Math.PI / 8);
    // Rooftop red-circle helipad!
    const hp = new THREE.Mesh(new THREE.PlaneGeometry(r * 1.1, r * 1.1), kit.helipadMat);
    hp.rotation.x = -Math.PI * 0.5;
    hp.position.set(x, gy + h * 0.92 + 1.05, z);
    cityRoot.add(hp);
  }

  // ARCHETYPE 7: GINZA ORIGAMI SLANTED-CROWN GLASS PRISM TOWER (Dramatic 35° Diagonal Sliced Roof!)
  function buildOrigamiSlantTower(x, z, w = 22, d = 18, h = 58, yaw = 0, facadeMat = kit.facadeMarunouchi, accentMat = kit.neonCyanMat, bladeMat = null, baseY = null) {
    const gy = baseY !== null ? baseY : getTerraceY(x, z);
    addPlinth(x, gy, z, w, d, yaw);
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const lw = (lx, lz) => [x + lx * cosY + lz * sinY, z - lx * sinY + lz * cosY];

    // Custom slanted-crown prism BufferGeometry (extruded trapezoid profile along Z!)
    const shape = new THREE.Shape();
    shape.moveTo(-w * 0.5, 0);
    shape.lineTo( w * 0.5, 0);
    shape.lineTo( w * 0.5, h);
    shape.lineTo(-w * 0.5, h * 0.76);
    shape.closePath();
    const extrudeGeo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
    extrudeGeo.translate(0, 0, -d * 0.5);
    // Scale UVs cleanly so windows match 1:64 scale!
    const uv = extrudeGeo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 11.0, uv.getY(i) / 16.0);
    const m = new THREE.Mesh(extrudeGeo, facadeMat);
    m.position.set(x, gy, z);
    m.rotation.y = yaw;
    m.castShadow = true; m.receiveShadow = true;
    cityRoot.add(m);

    // Dark architectural slanted roof deck + crisp glowing neon edge ribs along front & back edges (not a solid glowing slab!)
    const slopeAng = Math.atan2(h * 0.24, w);
    const diagLen = Math.hypot(w, h * 0.24);
    b.box(kit.darkSteelMat, x, gy + h * 0.88 + 0.35, z, diagLen + 0.6, 0.55, d + 0.5, 0xffffff, yaw, 0, slopeAng);
    const [efx, efz] = lw(0,  d * 0.5 + 0.18);
    const [ebx, ebz] = lw(0, -d * 0.5 - 0.18);
    b.box(accentMat, efx, gy + h * 0.88 + 0.65, efz, diagLen + 0.5, 0.28, 0.30, 0xffffff, yaw, 0, slopeAng);
    b.box(accentMat, ebx, gy + h * 0.88 + 0.65, ebz, diagLen + 0.5, 0.28, 0.30, 0xffffff, yaw, 0, slopeAng);
    const [bx, bz] = lw(w * 0.45, 0);
    b.cyl(kit.satinAlumMat, bx, gy + h + 4.5, bz, 0.24, 9.0, 0.24);
    b.cyl(kit.beaconMat,    bx, gy + h + 9.2, bz, 0.50, 0.65, 0.50);

    if (bladeMat) {
      const bH = Math.min(h * 0.50, 17.0), bW = bH * 0.25;
      const [sx, sz] = lw(w * 0.5 + bW * 0.54, d * 0.24);
      const fr = new THREE.Mesh(new THREE.BoxGeometry(bW + 0.3, bH + 0.3, 0.4), kit.darkSteelMat);
      fr.position.set(sx, gy + h * 0.45, sz); fr.rotation.y = yaw; cityRoot.add(fr);
      for (const sf of [-1, 1]) {
        const [fx, fz] = lw(w * 0.5 + bW * 0.54, d * 0.24 + sf * 0.24);
        const bm = new THREE.Mesh(new THREE.PlaneGeometry(bW, bH), bladeMat);
        bm.position.set(fx, gy + h * 0.45, fz); bm.rotation.y = sf > 0 ? yaw : yaw + Math.PI; cityRoot.add(bm);
      }
    }
  }

  // ARCHETYPE 8: AZABUDAI STEPPED SKY-GARDEN TERRACE TOWER (Cascading Green & Sakura Terraces!)
  function buildSkyGardenTower(x, z, w = 26, d = 22, h = 48, yaw = 0, baseY = null) {
    const gy = baseY !== null ? baseY : getTerraceY(x, z);
    addPlinth(x, gy, z, w, d, yaw);
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const lw = (lx, lz) => [x + lx * cosY + lz * sinY, z - lx * sinY + lz * cosY];

    const steps = 6;
    const stepH = h / steps;
    for (let i = 0; i < steps; i++) {
      const curD = d * (1.0 - i * 0.11);
      const curW = w * (1.0 - i * 0.05);
      const zShift = -i * (d * 0.055);
      const [sx, sz] = lw(0, zShift);
      const geo = new THREE.BoxGeometry(curW, stepH, curD);
      const uv = geo.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 2, uv.getY(k));
      const m = new THREE.Mesh(geo, kit.facadeShinjuku);
      m.position.set(sx, gy + i * stepH + stepH * 0.5, sz);
      m.rotation.y = yaw; m.castShadow = true; m.receiveShadow = true;
      cityRoot.add(m);
      // Lush green garden strip + pink sakura clusters on every cascading terrace ledge!
      const [gx, gz] = lw(0, zShift + curD * 0.5 - 0.6);
      b.box(kit.parkGreenMat, gx, gy + (i + 1) * stepH + 0.18, gz, curW - 0.6, 0.36, 2.2, 0xffffff, yaw);
      if (i % 2 === 0) {
        const [blx, blz] = lw((i % 4 === 0 ? -1 : 1) * curW * 0.25, zShift + curD * 0.48);
        b.blossom(kit.sakuraMat, blx, gy + (i + 1) * stepH + 1.35, blz, 2.6, 1.8, 2.6, 0xfbcfe8);
      }
    }
  }

  // ARCHETYPE 9: NAKAGIN METABOLIST CAPSULE POD TOWER (Asymmetric Cantilevered White Pods!)
  function buildCapsuleTower(x, z, h = 46, yaw = 0, baseY = null) {
    const gy = baseY !== null ? baseY : getTerraceY(x, z);
    addPlinth(x, gy, z, 18, 18, yaw);
    // Exposed dark charcoal brutalist elevator core
    b.box(kit.darkSteelMat, x, gy + h * 0.5, z, 7.2, h, 7.2, 0xffffff, yaw);
    b.box(kit.neonCyanMat,  x, gy + h + 0.4, z, 7.6, 0.35, 7.6, 0xffffff, yaw);
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const lw = (lx, lz) => [x + lx * cosY + lz * sinY, z - lx * sinY + lz * cosY];
    // Staggered protruding modular white residential pods wrapping all 4 sides!
    for (let yOff = 4.5; yOff < h - 3; yOff += 4.2) {
      const idx = Math.round(yOff);
      const pods = [
        [-5.2, (idx % 2) ? 2.4 : -2.2],
        [ 5.2, (idx % 2) ? -2.4 : 2.2],
        [(idx % 3 === 0) ? 2.0 : -2.2, 5.2],
        [(idx % 3 === 0) ? -2.0 : 2.2, -5.2],
      ];
      for (let p = 0; p < pods.length; p++) {
        if ((idx + p) % 5 === 0) continue; // Deliberate voids = authentic Metabolist silhouette!
        const [px, pz] = lw(pods[p][0], pods[p][1]);
        b.box(kit.pagodaPlasterMat, px, gy + yOff, pz, 4.4, 3.2, 4.4, 0xffffff, yaw);
        b.cyl(kit.lobbyGlowMat, px, gy + yOff, pz + (pods[p][1] > 0 ? 2.24 : -2.24), 1.6, 0.14, 1.6, 0xffffff, 0, Math.PI * 0.5);
      }
    }
  }

  // ARCHETYPE 10: TRADITIONAL EDO KABUKI-ZA & MACHIYA LOW-RISE DISTRICT (Breaks skyline height monotony!)
  function buildEdoKabukiBlock(x, z, yaw = 0, baseY = null) {
    const gy = baseY !== null ? baseY : getTerraceY(x, z);
    addPlinth(x, gy, z, 32, 22, yaw);
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const lw = (lx, lz) => [x + lx * cosY + lz * sinY, z - lx * sinY + lz * cosY];

    // Main Kabuki-za white-plaster & vermilion timber theater hall + double tiered dark-slate Kawara gables!
    b.box(kit.pagodaPlasterMat, x, gy + 5.5, z, 28, 11, 18, 0xffffff, yaw);
    b.box(kit.vermilionWoodMat, x, gy + 11.4, z, 29.2, 0.8, 19.2, 0xffffff, yaw);
    b.box(kit.kawaraRoofMat,    x, gy + 12.6, z, 32.0, 1.6, 22.0, 0xffffff, yaw);
    b.box(kit.pagodaPlasterMat, x, gy + 15.8, z, 18, 5.2, 12, 0xffffff, yaw);
    b.box(kit.kawaraRoofMat,    x, gy + 19.2, z, 22.5, 1.8, 15.6, 0xffffff, yaw);
    b.box(kit.brushedGoldMat,   x, gy + 20.4, z, 19.0, 0.45, 0.55, 0xffffff, yaw);
    // Warm glowing theater entrance + row of glowing crimson Edo paper lanterns (提灯)!
    const [ex, ez] = lw(0, 9.15);
    b.box(kit.lobbyGlowMat, ex, gy + 3.2, ez, 16, 4.8, 0.25, 0xffffff, yaw);
    for (let lx = -10; lx <= 10; lx += 3.3) {
      const [px, pz] = lw(lx, 9.65);
      b.cyl(kit.neonCrimsonMat, px, gy + 6.4, pz, 0.85, 1.35, 0.85);
    }
  }

  // --- 4. SIX ICONIC TOKYO MEGA-LANDMARKS ---

  // MEGA-LANDMARK 1: 86m TOKYO TOWER (東京タワー) in Shiba Park (X=56, Z=198, Y=26.3)
  {
    const tx = 56, tz = 198, ty = 26.3;
    b.box(kit.concreteTrimMat, tx, ty + 0.35, tz, 23.2, 0.7, 23.2);
    b.box(kit.pagodaPlasterMat, tx, ty + 2.6, tz, 11.4, 4.2, 11.4);
    b.box(kit.lobbyGlowMat,     tx, ty + 2.4, tz, 11.6, 1.8, 11.6);
    addGroundAO(tx, ty, tz, 22, 22);

    const tiers = [
      { y0: 0,  y1: 14, r0: 9.2, r1: 6.4, mat: kit.towerRedMat },
      { y0: 14, y1: 28, r0: 6.4, r1: 4.2, mat: kit.towerWhiteMat },
      { y0: 28, y1: 42, r0: 4.2, r1: 2.7, mat: kit.towerRedMat },
      { y0: 42, y1: 56, r0: 2.7, r1: 1.6, mat: kit.towerWhiteMat },
      { y0: 56, y1: 68, r0: 1.6, r1: 0.9, mat: kit.towerRedMat },
      { y0: 68, y1: 78, r0: 0.9, r1: 0.45, mat: kit.towerWhiteMat },
    ];
    for (const t of tiers) {
      const dy = t.y1 - t.y0, dr = t.r0 - t.r1, len = Math.hypot(dy, dr * 1.414), tilt = Math.atan2(dr, dy);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        b.box(t.mat, tx + sx * (t.r0 + t.r1) * 0.5, ty + (t.y0 + t.y1) * 0.5, tz + sz * (t.r0 + t.r1) * 0.5, 0.85, len, 0.85, 0xffffff, 0, -sz * tilt, sx * tilt);
      }
      for (let k = 1; k <= 3; k++) {
        const f = k / 4, ry = ty + t.y0 + dy * f, rr = t.r0 + (t.r1 - t.r0) * f;
        b.box(t.mat, tx, ry, tz + rr, rr * 2, 0.34, 0.34);
        b.box(t.mat, tx, ry, tz - rr, rr * 2, 0.34, 0.34);
        b.box(t.mat, tx + rr, ry, tz, 0.34, 0.34, rr * 2);
        b.box(t.mat, tx - rr, ry, tz, 0.34, 0.34, rr * 2);
      }
    }
    const archGeo = new THREE.TorusGeometry(6.4, 0.38, 8, 22, Math.PI);
    for (let i = 0; i < 4; i++) {
      const ang = i * Math.PI * 0.5;
      const am = new THREE.Mesh(archGeo, kit.towerRedMat);
      am.position.set(tx + Math.sin(ang) * 7.8, ty + 3.2, tz + Math.cos(ang) * 7.8);
      am.rotation.y = ang; am.castShadow = true; cityRoot.add(am);
    }
    b.box(kit.towerRedMat,   tx, ty + 28.8, tz, 11.4, 1.4, 11.4);
    b.box(kit.lobbyGlowMat,  tx, ty + 30.8, tz, 10.6, 2.4, 10.6);
    b.box(kit.towerWhiteMat, tx, ty + 32.6, tz, 11.2, 1.1, 11.2);
    for (const [dy, sz] of [[28.0, 11.6], [33.2, 11.4], [56.8, 5.4]]) {
      const h = sz * 0.5;
      b.box(kit.neonAmberMat, tx, ty + dy, tz + h, sz, 0.26, 0.26);
      b.box(kit.neonAmberMat, tx, ty + dy, tz - h, sz, 0.26, 0.26);
      b.box(kit.neonAmberMat, tx + h, ty + dy, tz, 0.26, 0.26, sz);
      b.box(kit.neonAmberMat, tx - h, ty + dy, tz, 0.26, 0.26, sz);
    }
    b.box(kit.towerRedMat,   tx, ty + 56.0, tz, 5.2, 1.8, 5.2);
    b.box(kit.lobbyGlowMat,  tx, ty + 57.5, tz, 4.6, 1.3, 4.6);
    b.box(kit.towerWhiteMat, tx, ty + 58.6, tz, 5.0, 0.8, 5.0);
    b.cyl(kit.towerRedMat,   tx, ty + 81.5, tz, 0.34, 7.5, 0.34);
    b.cyl(kit.towerWhiteMat, tx, ty + 87.0, tz, 0.22, 4.2, 0.22);
    b.cyl(kit.beaconMat,     tx, ty + 89.5, tz, 0.65, 0.85, 0.65);
  }

  // MEGA-LANDMARK 2: 112m TOKYO SKYTREE (東京スカイツリー) with live color-cycling Tembo Rings!
  {
    const kx = 188, kz = 52, ky = 46.4;
    b.cyl(kit.concreteTrimMat,  kx, ky + 0.4, kz, 21.5, 0.8, 21.5);
    b.cyl(kit.skytreeWhiteMat,  kx, ky + 28, kz, 6.2, 56, 6.2);
    b.cyl(kit.skytreeWhiteMat,  kx, ky + 70, kz, 3.6, 36, 3.6);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      b.box(kit.skytreeWhiteMat, kx + Math.cos(a) * 6.4, ky + 24, kz + Math.sin(a) * 6.4, 1.4, 52, 1.4, 0xffffff, -a, 0, 0.14);
    }
    b.cyl(kit.skytreeWhiteMat, kx, ky + 56.0, kz, 11.8, 3.4, 11.8);
    b.cyl(kit.lobbyGlowMat,    kx, ky + 56.2, kz, 12.0, 1.4, 12.0);
    // Live breathing Iki / Miyabi animated rings!
    b.cyl(kit.skytreeRingMat,  kx, ky + 54.0, kz, 12.3, 0.52, 12.3);
    b.cyl(kit.skytreeRingMat,  kx, ky + 58.1, kz, 11.7, 0.46, 11.7);
    b.cyl(kit.skytreeWhiteMat, kx, ky + 76.0, kz, 7.6, 2.8, 7.6);
    b.cyl(kit.skytreeRingMat,  kx, ky + 76.0, kz, 8.0, 0.62, 8.0);
    b.cyl(kit.skytreeWhiteMat, kx, ky + 95.0, kz, 1.1, 36.0, 1.1);
    b.cyl(kit.beaconMat,       kx, ky + 113.5, kz, 0.72, 1.0, 0.72);
  }

  // MEGA-LANDMARK 3: ZŌJŌ-JI FIVE-STORY PAGODA (五重塔) & GRAND TORII GATE in Shiba Park!
  {
    const px = 12, pz = 198, py = 26.3;
    b.box(kit.concreteTrimMat, px, py + 0.65, pz, 15.6, 1.3, 15.6);
    b.box(kit.concreteTrimMat, px, py + 1.55, pz, 13.8, 0.6, 13.8);
    addGroundAO(px, py, pz, 17, 17);
    let curY = py + 1.85;
    for (let lv = 0; lv < 5; lv++) {
      const coreW = 9.4 - lv * 1.15, storyH = 3.55 - lv * 0.20, eaveW = coreW + 4.4 - lv * 0.35;
      b.box(kit.pagodaPlasterMat, px, curY + storyH * 0.5, pz, coreW, storyH, coreW);
      b.box(kit.lobbyGlowMat,     px, curY + storyH * 0.48, pz, coreW + 0.08, storyH * 0.42, coreW * 0.44);
      b.box(kit.lobbyGlowMat,     px, curY + storyH * 0.48, pz, coreW * 0.44, storyH * 0.42, coreW + 0.08);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        b.cyl(kit.vermilionWoodMat, px + sx * (coreW * 0.5), curY + storyH * 0.5, pz + sz * (coreW * 0.5), 0.42, storyH, 0.42);
      }
      b.box(kit.vermilionWoodMat, px, curY + storyH + 0.22, pz, coreW + 1.2, 0.44, coreW + 1.2);
      b.box(kit.kawaraRoofMat,    px, curY + storyH + 0.68, pz, eaveW, 0.48, eaveW);
      b.box(kit.kawaraRoofMat,    px, curY + storyH + 1.18, pz, eaveW * 0.84, 0.55, eaveW * 0.84);
      b.box(kit.neonAmberMat,     px, curY + storyH + 0.42, pz, coreW + 1.3, 0.14, coreW + 1.3);
      curY += storyH + 1.32;
    }
    b.box(kit.kawaraRoofMat,  px, curY + 0.55, pz, 2.4, 1.1, 2.4);
    b.cyl(kit.brushedGoldMat, px, curY + 3.6, pz, 0.36, 5.4, 0.36);
    for (let r = 0; r < 5; r++) b.cyl(kit.brushedGoldMat, px, curY + 2.2 + r * 0.68, pz, 1.1 - r * 0.12, 0.16, 1.1 - r * 0.12);

    const gx = 12, gz = 180, gy = 26.3;
    b.cyl(kit.darkSteelMat,     gx - 4.4, gy + 0.9, gz, 1.25, 1.8, 1.25);
    b.cyl(kit.darkSteelMat,     gx + 4.4, gy + 0.9, gz, 1.25, 1.8, 1.25);
    b.cyl(kit.vermilionWoodMat, gx - 4.4, gy + 6.4, gz, 0.85, 10.6, 0.85);
    b.cyl(kit.vermilionWoodMat, gx + 4.4, gy + 6.4, gz, 0.85, 10.6, 0.85);
    b.box(kit.vermilionWoodMat, gx, gy + 9.4, gz, 12.2, 0.85, 0.85);
    b.box(kit.vermilionWoodMat, gx, gy + 11.4, gz, 14.4, 0.95, 1.15);
    b.box(kit.kawaraRoofMat,    gx, gy + 12.15, gz, 15.2, 0.55, 1.38);
    b.box(kit.brushedGoldMat,   gx, gy + 10.4, gz, 1.45, 1.65, 0.95);
  }

  // MEGA-LANDMARK 4: ODAIBA RAINBOW BRIDGE spanning the Northbound Overpass Climb (s=976..1034)!
  {
    const towerSamples = [spline.sample(978), spline.sample(1032)];
    const bridgeSpan = safeBaseHW * 1.24 * 2 + 11.0;
    const towerTops = [];
    for (const fr of towerSamples) {
      const yaw = Math.atan2(-fr.T.z, fr.T.x);
      const cx = fr.pos.x, cz = fr.pos.z, deckY = fr.pos.y, topY = deckY + 38.0;
      const leftPos = new THREE.Vector3(cx - fr.R.x * (bridgeSpan * 0.5), topY, cz - fr.R.z * (bridgeSpan * 0.5));
      const rightPos = new THREE.Vector3(cx + fr.R.x * (bridgeSpan * 0.5), topY, cz + fr.R.z * (bridgeSpan * 0.5));
      towerTops.push([leftPos, rightPos, fr]);
      for (const side of [-1, 1]) {
        const lx = cx + fr.R.x * side * (bridgeSpan * 0.5), lz = cz + fr.R.z * side * (bridgeSpan * 0.5);
        const legH = topY - GROUND_Y;
        b.box(kit.towerWhiteMat, lx, GROUND_Y + legH * 0.5, lz, 3.0, legH, 2.8, 0xffffff, yaw);
        b.box(kit.warmLampMat,   lx, deckY + 19.0, lz, 3.16, 33.0, 0.34, 0xffffff, yaw);
      }
      b.box(kit.towerWhiteMat, cx, topY - 2.2, cz, 2.6, 2.8, bridgeSpan + 2.4, 0xffffff, yaw);
      b.box(kit.towerWhiteMat, cx, deckY + 17.5, cz, 2.2, 2.2, bridgeSpan + 1.6, 0xffffff, yaw);
      b.box(kit.neonCyanMat,   cx, topY - 0.6, cz, 2.75, 0.36, bridgeSpan + 2.6, 0xffffff, yaw);
      b.box(kit.neonSakuraMat, cx, deckY + 18.8, cz, 2.35, 0.30, bridgeSpan + 1.8, 0xffffff, yaw);
    }
    const [L0, R0] = towerTops[0], [L1, R1] = towerTops[1];
    for (const [pA, pB] of [[L0, L1], [R0, R1]]) {
      const segs = 16, pts = [];
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const p = new THREE.Vector3().lerpVectors(pA, pB, u);
        p.y -= Math.sin(Math.PI * u) * 16.0;
        pts.push(p);
      }
      cityRoot.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.42, 8, false), kit.towerWhiteMat));
      for (let i = 2; i <= segs - 2; i += 2) {
        const p = pts[i];
        const deckY = spline.sample(978 + 54 * (i / segs)).pos.y;
        const hLen = Math.max(2, p.y - (deckY - 1.2));
        b.cyl(kit.satinAlumMat, p.x, p.y - hLen * 0.5, p.z, 0.12, hLen, 0.12);
        b.cyl([kit.neonCyanMat, kit.neonSakuraMat, kit.neonAmberMat][i % 3], p.x, p.y, p.z, 0.65, 0.65, 0.65);
      }
    }
    const frB0 = spline.sample(952), frB1 = spline.sample(1054);
    for (const [si, side] of [[0, -1], [1, 1]]) {
      const a0 = new THREE.Vector3(frB0.pos.x + frB0.R.x * side * (bridgeSpan * 0.5), frB0.pos.y + 1.0, frB0.pos.z + frB0.R.z * side * (bridgeSpan * 0.5));
      const a1 = new THREE.Vector3(frB1.pos.x + frB1.R.x * side * (bridgeSpan * 0.5), frB1.pos.y + 1.0, frB1.pos.z + frB1.R.z * side * (bridgeSpan * 0.5));
      cityRoot.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(a0, towerTops[0][si]), 10, 0.36, 8, false), kit.towerWhiteMat));
      cityRoot.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(towerTops[1][si], a1), 10, 0.36, 8, false), kit.towerWhiteMat));
    }
  }

  // MEGA-LANDMARK 5: TOKYO METROPOLITAN GOVERNMENT TWIN TOWERS (東京都庁) facing Start/Finish!
  {
    const gx = -12, gz = -48, gy = 62.3;
    const baseGeo = new THREE.BoxGeometry(40, 32, 20);
    const uv = baseGeo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * 2);
    const baseM = new THREE.Mesh(baseGeo, kit.facadeShinjuku);
    baseM.position.set(gx, gy + 16, gz);
    baseM.castShadow = true; baseM.receiveShadow = true;
    cityRoot.add(baseM);
    // Iconic Split Twin Gothic-Modernist Observation Spires!
    for (const sx of [-1, 1]) {
      const twGeo = new THREE.BoxGeometry(14, 34, 16);
      const tw = new THREE.Mesh(twGeo, kit.facadeShinjuku);
      tw.position.set(gx + sx * 12.5, gy + 32 + 17, gz);
      tw.castShadow = true; tw.receiveShadow = true;
      cityRoot.add(tw);
      b.box(kit.roofDeckMat, gx + sx * 12.5, gy + 66.8, gz, 14.4, 1.6, 16.4);
      const rMat = sx < 0 ? kit.neonCyanMat : kit.neonVioletMat;
      b.box(rMat, gx + sx * 12.5, gy + 67.8, gz + 8.3, 14.8, 0.34, 0.32);
      b.box(rMat, gx + sx * 12.5, gy + 67.8, gz - 8.3, 14.8, 0.34, 0.32);
      b.cyl(kit.satinAlumMat, gx + sx * 12.5, gy + 74.0, gz, 0.25, 9.0, 0.25);
      b.cyl(kit.beaconMat,    gx + sx * 12.5, gy + 78.8, gz, 0.55, 0.7, 0.55);
    }
  }

  // MEGA-LANDMARK 6: 48m ANIMATED ODAIBA GIANT FERRIS WHEEL (パレットタウン大観覧車!)
  let ferrisWheelGroup = null;
  {
    const fx = -224, fz = 224, fy = 26.4;
    const wheelR = 24.0, hubY = fy + wheelR + 4.5;
    for (const sz of [-1, 1]) {
      b.box(kit.towerWhiteMat, fx - 5.5, fy + (hubY - fy) * 0.5, fz + sz * 3.8, 1.3, hubY - fy + 2.5, 1.3, 0xffffff, 0, 0, -0.22);
      b.box(kit.towerWhiteMat, fx + 5.5, fy + (hubY - fy) * 0.5, fz + sz * 3.8, 1.3, hubY - fy + 2.5, 1.3, 0xffffff, 0, 0,  0.22);
    }
    b.cyl(kit.satinAlumMat, fx, hubY, fz, 2.8, 9.2, 2.8, 0xffffff, 0, Math.PI * 0.5);
    ferrisWheelGroup = new THREE.Group();
    ferrisWheelGroup.position.set(fx, hubY, fz);
    ferrisWheelGroup.add(
      new THREE.Mesh(new THREE.TorusGeometry(wheelR, 0.55, 10, 48), kit.neonSakuraMat),
      new THREE.Mesh(new THREE.TorusGeometry(wheelR * 0.86, 0.38, 8, 48), kit.neonCyanMat),
      new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.45, 8, 24), kit.neonAmberMat)
    );
    const spokeGeo = new THREE.CylinderGeometry(0.14, 0.14, wheelR * 2, 6);
    const cabGeo = new THREE.BoxGeometry(1.8, 2.0, 2.2);
    const cabMats = [kit.neonCyanMat, kit.neonSakuraMat, kit.neonAmberMat, kit.neonVioletMat];
    for (let i = 0; i < 12; i++) {
      const sp = new THREE.Mesh(spokeGeo, kit.satinAlumMat);
      sp.rotation.z = (i / 12) * Math.PI;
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

  // --- 5. CURATED BESPOKE DISTRICT PLACEMENT (EVERY BLOCK HAS ITS OWN DISTINCT SILHOUETTE!) ---
  // Infield Central Core (Roppongi / Cocoon / Kengo Kuma / Mori / Edo Kabuki-za / Capsule / Asahi!)
  if (isClearOfTrackAndPit(48, 72, 14, 14))     buildMoriOctagonTower(48, 72, 13.5, 68, 38.3);
  if (isClearOfTrackAndPit(10, 74, 12, 12))     buildCocoonTower(10, 74, 70, 11.5, 38.3);
  if (isClearOfTrackAndPit(82, 74, 12, 10))     buildKengoKumaPavilion(82, 74, 24, 18, 34, 0.05, 38.3);
  if (isClearOfTrackAndPit(-34, 68, 15, 11))    buildEdoKabukiBlock(-34, 68, 0.0, 28.3);
  if (isClearOfTrackAndPit(-78, 68, 10, 10))    buildCapsuleTower(-78, 68, 48, 0.1, 28.3);
  if (isClearOfTrackAndPit(-42, 102, 12, 10))   buildSkyGardenTower(-42, 102, 24, 18, 42, 0.0, 28.3);
  if (isClearOfTrackAndPit(18, 106, 12, 10))    buildOrigamiSlantTower(18, 106, 22, 16, 48, 0.0, kit.facadeAkiba, kit.neonSakuraMat, kit.kanjiBlades.shibuya, 38.3);
  if (isClearOfTrackAndPit(62, 108, 10, 10))    buildShibuya109(62, 108, 42, 9.2, 38.3);

  // North Marunouchi / Ginza / Shibuya Boulevard (Z < -32)
  if (isClearOfTrackAndPit(-66, -46, 18, 11))   buildAsahiComplex(-66, -46, 0.0, 62.3);
  if (isClearOfTrackAndPit(38, -46, 12, 10))    buildOrigamiSlantTower(38, -46, 24, 18, 62, 0.0, kit.facadeMarunouchi, kit.neonCyanMat, kit.kanjiBlades.ginza, 62.3);
  if (isClearOfTrackAndPit(80, -46, 13, 11))    buildSkyGardenTower(80, -46, 26, 20, 52, 0.0, 62.3);
  if (isClearOfTrackAndPit(118, -44, 10, 10))   buildShibuya109(118, -44, 48, 10.0, 62.3);
  if (isClearOfTrackAndPit(-112, -40, 12, 12))  buildCocoonTower(-112, -40, 66, 11.0, 62.3);

  // East Shinjuku / Kabukicho Skyscraper Canyon (X > 165)
  if (isClearOfTrackAndPit(186, -8, 13, 11))    buildOrigamiSlantTower(186, -8, 24, 18, 64, -0.15, kit.facadeAkiba, kit.neonSakuraMat, kit.kanjiBlades.shinjuku, 46.3);
  if (isClearOfTrackAndPit(188, 104, 14, 14))   buildMoriOctagonTower(188, 104, 13.5, 64, 46.3);
  if (isClearOfTrackAndPit(168, 152, 12, 10))   buildKengoKumaPavilion(168, 152, 24, 18, 36, 0.25, 46.3);

  // South Odaiba Waterfront Island (Fuji TV Suspended Orb + Asahi + Sky-Garden + Capsule!)
  if (isClearOfTrackAndPit(-164, 224, 22, 12))  buildFujiTVBuilding(-164, 224, 0.0, 26.3);
  if (isClearOfTrackAndPit(-72, 198, 15, 11))   buildEdoKabukiBlock(-72, 198, Math.PI, 26.3);
  if (isClearOfTrackAndPit(108, 198, 13, 11))   buildSkyGardenTower(108, 198, 26, 20, 48, Math.PI, 26.3);
  if (isClearOfTrackAndPit(-28, 198, 10, 10))   buildCapsuleTower(-28, 198, 44, 0.0, 26.3);

  // West Wangan & Imperial Skyline (X < -165 & X < -280) — register ground-level freestanding footprints!
  if (isClearOfTrackAndPit(-188, 48, 14, 14))   { planner.registerObstacle(-188, 48, 14, 14); buildMoriOctagonTower(-188, 48, 13.0, 62); }
  if (isClearOfTrackAndPit(-184, 92, 12, 10))   { planner.registerObstacle(-184, 92, 12, 10); buildOrigamiSlantTower(-184, 92, 24, 18, 56, 0.0, kit.facadeMarunouchi, kit.neonCyanMat, kit.kanjiBlades.wangan); }
  if (isClearOfTrackAndPit(-238, 72, 12, 12))   { planner.registerObstacle(-238, 72, 12, 12); buildCocoonTower(-238, 72, 66, 11.0); }
  if (isClearOfTrackAndPit(-72, 198, 15, 11))   planner.registerObstacle(-72, 198, 15, 11);
  if (isClearOfTrackAndPit(108, 198, 13, 11))   planner.registerObstacle(108, 198, 13, 11);
  if (isClearOfTrackAndPit(168, 152, 12, 10))   planner.registerObstacle(168, 152, 12, 10);
  if (isClearOfTrackAndPit(-298, 112, 18, 11))  buildAsahiComplex(-298, 112, Math.PI * 0.5, 32.3);
  if (isClearOfTrackAndPit(-298, 168, 12, 10))  buildKengoKumaPavilion(-298, 168, 24, 18, 38, Math.PI * 0.5, 32.3);
  if (isClearOfTrackAndPit(-298, 212, 10, 10))  buildShibuya109(-298, 212, 46, 9.6, 32.3);

  // Second-Ring Bespoke Skyline Towers — STRICTLY PLACED INSIDE ROAD-BOUNDED BLOCKS & ALIGNED TO STREETS (ZERO ROAD CLIPPING!)
  const fPool = [kit.facadeMarunouchi, kit.facadeShinjuku, kit.facadeGinza, kit.facadeAkiba];
  const aPool = [kit.neonCyanMat, kit.neonSakuraMat, kit.neonAmberMat, kit.neonVioletMat];
  const tokyoOuterTowerPlots = [
    // North Marunouchi / Ginza Outer Blocks (between Uchibori Z=-94 & Sotobori Z=-172)
    [-204, -134, 52], [-100, -132, 60], [8, -134, 56], [92, -134, 58], [186, -134, 62], [286, -132, 48],
    // Far-North Skyline Row (Z=-206)
    [-196, -206, 46], [-94, -206, 52], [10, -206, 48], [110, -206, 50], [192, -206, 44],
    // East Shinjuku Outer Blocks (east of X=244)
    [288, -42, 62], [288, 76, 58], [288, 168, 48],
    // West Wangan Outer Blocks (between X=-355 & X=-260, north of Wangan Terrace)
    [-306, -42, 54], [-306, 48, 50], [-204, -46, 58], [-204, -12, 46],
    // South-East Shiba / Minato Outer Blocks (south of Z=198)
    [192, 232, 46], [286, 232, 42],
  ];
  for (let i = 0; i < tokyoOuterTowerPlots.length; i++) {
    const [bx, bz, bh] = tokyoOuterTowerPlots[i];
    if (!isClearOfTrackAndPit(bx, bz, 14, 14, 6.0)) continue;
    if (!planner.isClearOfRoads(bx, bz, 13, 13, 3.2)) continue;
    if (!planner.isClearOfObstacles(bx, bz, 13, 13, 3.2)) continue;
    planner.registerObstacle(bx, bz, 13, 13);
    const nr = planner.nearestRoadInfo(bx, bz);
    const kind = i % 5;
    if (kind === 0) buildOrigamiSlantTower(bx, bz, 22, 18, bh, nr.yaw, fPool[i % 4], aPool[i % 4], null, GROUND_Y + 0.5);
    else if (kind === 1) buildMoriOctagonTower(bx, bz, 11.5, bh + 8, GROUND_Y + 0.5);
    else if (kind === 2) buildSkyGardenTower(bx, bz, 24, 18, bh, nr.yaw, GROUND_Y + 0.5);
    else if (kind === 3) buildCocoonTower(bx, bz, bh + 12, 10.0, GROUND_Y + 0.5);
    else buildCapsuleTower(bx, bz, bh, nr.yaw, GROUND_Y + 0.5);
  }

  // --- 6. LIVE DYNAMIC N700S SHINKANSEN BULLET TRAIN VIADUCT! ---
  let shinkansenGroup = null;
  const shinkansenZ = 42.0;
  const shinkansenY = 50.5;
  {
    // Sleek elevated concrete Shinkansen viaduct running straight across the infield canyon (X: -95..+110)!
    const vLen = 210;
    const vCx = 8;
    b.boxNoCast(kit.concreteTrimMat, vCx, shinkansenY - 0.85, shinkansenZ, vLen, 1.5, 4.6);
    b.boxNoCast(kit.darkSteelMat,    vCx, shinkansenY + 0.15, shinkansenZ + 2.15, vLen, 0.9, 0.28);
    b.boxNoCast(kit.darkSteelMat,    vCx, shinkansenY + 0.15, shinkansenZ - 2.15, vLen, 0.9, 0.28);
    b.boxNoCast(kit.neonCyanMat,     vCx, shinkansenY - 1.5,  shinkansenZ + 2.35, vLen, 0.18, 0.16);
    for (let px = -85; px <= 95; px += 30) {
      const pH = shinkansenY - 1.5 - GROUND_Y;
      b.boxNoCast(kit.concreteTrimMat, px, GROUND_Y + pH * 0.5, shinkansenZ, 2.2, pH, 2.8);
    }

    // 5-Car Streamlined N700S Shinkansen Bullet Train (1 tiny Group translated smoothly each frame!)
    shinkansenGroup = new THREE.Group();
    shinkansenGroup.position.set(vCx, shinkansenY + 1.35, shinkansenZ);
    const carBodyGeo = new THREE.BoxGeometry(9.2, 2.35, 2.65);
    const stripeGeo  = new THREE.BoxGeometry(9.26, 0.28, 2.70);
    const winGeo     = new THREE.BoxGeometry(8.2, 0.68, 2.72);
    for (let c = -2; c <= 2; c++) {
      const cx = c * 9.8;
      const body = new THREE.Mesh(carBodyGeo, kit.towerWhiteMat); body.position.x = cx;
      const stripe = new THREE.Mesh(stripeGeo, kit.shinkansenBlueMat); stripe.position.set(cx, -0.35, 0);
      const win = new THREE.Mesh(winGeo, kit.lobbyGlowMat); win.position.set(cx, 0.35, 0);
      shinkansenGroup.add(body, stripe, win);
    }
    // Aerodynamic tapered nose cones + headlights at both ends!
    const noseGeo = new THREE.ConeGeometry(1.32, 4.4, 8);
    noseGeo.rotateZ(-Math.PI * 0.5);
    const noseF = new THREE.Mesh(noseGeo, kit.towerWhiteMat); noseF.position.set(26.5, -0.1, 0);
    const noseB = new THREE.Mesh(noseGeo, kit.towerWhiteMat); noseB.rotation.z = Math.PI; noseB.position.set(-26.5, -0.1, 0);
    const hlF = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.38, 1.4), kit.warmLampMat); hlF.position.set(28.5, -0.15, 0);
    const hlB = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.38, 1.4), kit.neonCrimsonMat); hlB.position.set(-28.5, -0.15, 0);
    shinkansenGroup.add(noseF, noseB, hlF, hlB);
    cityRoot.add(shinkansenGroup);
  }

  // --- 7. DRIFTING PINK SAKURA PETALS GPU PARTICLE SYSTEM (1 Draw Call, <0.05ms on Mobile!) ---
  const petalCount = 260;
  const petalPos = new Float32Array(petalCount * 3);
  const petalSeed = new Float32Array(petalCount);
  const pRand = makeSeededRand(555333);
  for (let i = 0; i < petalCount; i++) {
    // Cluster half over Shiba Park / Tokyo Tower and half over North Marunouchi Start Boulevard!
    const inPark = i < petalCount * 0.55;
    petalPos[i * 3 + 0] = inPark ? (-15 + pRand() * 110) : (-85 + pRand() * 150);
    petalPos[i * 3 + 1] = inPark ? (27 + pRand() * 24)   : (60 + pRand() * 22);
    petalPos[i * 3 + 2] = inPark ? (168 + pRand() * 52)  : (-38 + pRand() * 44);
    petalSeed[i] = pRand() * Math.PI * 2;
  }
  const petalGeo = new THREE.BufferGeometry();
  petalGeo.setAttribute('position', new THREE.BufferAttribute(petalPos, 3));
  const petalTex = makeCanvasTex(32, 32, (ctx) => {
    const g = ctx.createRadialGradient(16, 16, 2, 16, 16, 15);
    g.addColorStop(0, 'rgba(255,215,232,1)');
    g.addColorStop(0.65, 'rgba(249,168,212,0.88)');
    g.addColorStop(1, 'rgba(249,168,212,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 32, 32);
  });
  const petalMat = new THREE.PointsMaterial({
    map: petalTex, size: 1.05, transparent: true, opacity: 0.88, depthWrite: false,
  });
  const sakuraPetals = new THREE.Points(petalGeo, petalMat);
  cityRoot.add(sakuraPetals);

  // --- 8. TRACKSIDE SHUTO EXPRESSWAY GANTRIES, GRANDSTANDS, CATCH FENCING & SAKURA TREES ---
  const gantrySpecs = [
    { s: 230, mat: kit.expressSigns.shinjuku },
    { s: 410, mat: kit.expressSigns.roppongi },
    { s: 630, mat: kit.expressSigns.odaiba },
    { s: 942, mat: kit.expressSigns.rainbow },
  ];
  for (const gs of gantrySpecs) {
    const fr = spline.sample(gs.s);
    const span = safeBaseHW * (fr.widthMult || 1.0) * 2 + 8.6;
    const yaw = Math.atan2(-fr.T.z, fr.T.x);
    const bridgeY = fr.pos.y + 7.6;
    const cx = fr.pos.x, cz = fr.pos.z;
    const hLen = Math.hypot(fr.T.x, fr.T.z) || 1;
    const htx = fr.T.x / hLen, htz = fr.T.z / hLen;
    for (const side of [-1, 1]) {
      const px = cx + fr.R.x * side * (span * 0.5), pz = cz + fr.R.z * side * (span * 0.5);
      const pierH = (bridgeY + 2.4) - GROUND_Y;
      b.box(kit.satinAlumMat, px, GROUND_Y + pierH * 0.5, pz, 1.4, pierH, 1.8, 0xffffff, yaw);
      b.box(kit.darkSteelMat, px, bridgeY + 1.0, pz, 1.65, 2.8, 2.05, 0xffffff, yaw);
    }
    b.box(kit.satinAlumMat, cx, bridgeY + 0.2, cz, 1.1, 0.45, span + 1.0, 0xffffff, yaw);
    b.box(kit.satinAlumMat, cx, bridgeY + 2.2, cz, 1.1, 0.45, span + 1.0, 0xffffff, yaw);
    b.box(kit.darkSteelMat, cx, bridgeY + 1.2, cz, 0.85, 2.1, span - 1.2, 0xffffff, yaw);
    const signW = Math.min(span - 3.6, 15.6);
    for (const faceSign of [-1, 1]) {
      const sm = new THREE.Mesh(new THREE.PlaneGeometry(signW, 2.35), gs.mat);
      sm.position.set(cx + htx * faceSign * 0.72, bridgeY + 1.22, cz + htz * faceSign * 0.72);
      sm.rotation.y = Math.atan2(htx * faceSign, htz * faceSign);
      cityRoot.add(sm);
    }
  }

  // 6 White-Tensile-Canopy Grandstands (4×-width clear!)
  const grandstands = [
    { s: 12,  side: -1, len: 24 },
    { s: 218, side: -1, len: 22 },
    { s: 392, side: -1, len: 24 },
    { s: 540, side: 1,  len: 26 },
    { s: 825, side: 1,  len: 24 },
    { s: 1082, side: -1, len: 22 },
  ];
  for (const gs of grandstands) {
    const fr = spline.sample(gs.s);
    const wTrack = safeBaseHW * (fr.widthMult || 1.0);
    const gx = fr.pos.x + fr.R.x * gs.side * (wTrack + 7.2);
    const gz = fr.pos.z + fr.R.z * gs.side * (wTrack + 7.2);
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
      b.cyl(kit.darkSteelMat, gx + fr.T.x * (k * gs.len * 0.22) + fr.R.x * gs.side * 3.8, gy + 4.3, gz + fr.T.z * (k * gs.len * 0.22) + fr.R.z * gs.side * 3.8, 0.34, 8.2, 0.34);
    }
  }

  // Exact 3D Slope-Aligned Single-Plane FIA Catch Fencing + Cantilever Floodlights (skips 360° Loop & Pit Side!)
  const fStep = 6.0;
  const fPos = new THREE.Vector3(), fRight = new THREE.Vector3(), fUp = new THREE.Vector3(), fFwd = new THREE.Vector3();
  for (let s = 6; s < spline.length - 6; s += fStep) {
    if (s >= 84 && s <= 164) continue; // Keep 360° Vertical Loop 100% clear!
    const fr = spline.sample(s);
    const wTrack = hw * (fr.widthMult || 1.0);
    const idx = Math.round(s / fStep);
    for (const side of [-1, 1]) {
      if (side === 1 && s >= 1098) continue; // Keep 1200m Pit Lane & P-Room side clear!
      fFwd.copy(fr.T).normalize();
      fUp.copy(fr.U).normalize();
      fRight.crossVectors(fFwd, fUp).normalize();
      fUp.crossVectors(fRight, fFwd).normalize();
      fPos.copy(fr.pos).addScaledVector(fr.R, side * (wTrack + 0.78)).addScaledVector(fUp, 1.48);
      b.boxBasis(kit.darkSteelMat, fPos, 0.09, 2.82, 0.09, fFwd, fUp, fRight, 0xffffff, true);
      b.patchBasis(kit.catchFenceMat, fPos, fStep + 0.08, 2.45, fFwd, fUp, fRight, 0xffffff);
      if (idx % 5 === 0 && side === -1 && !(s >= 38 && s <= 68)) {
        const bp = fr.pos.clone().addScaledVector(fr.R, side * (wTrack + 0.92));
        const yaw = Math.atan2(-fr.T.z, fr.T.x);
        b.cyl(kit.darkSteelMat, bp.x, bp.y + 3.1, bp.z, 0.13, 6.4, 0.13);
        b.box(kit.darkSteelMat, bp.x - fr.R.x * side * 1.15, bp.y + 6.15, bp.z - fr.R.z * side * 1.15, 0.14, 0.12, 2.35, 0xffffff, yaw);
        b.box(kit.warmLampMat,  bp.x - fr.R.x * side * 2.15, bp.y + 6.02, bp.z - fr.R.z * side * 2.15, 0.72, 0.08, 0.36, 0xffffff, yaw);
      }
    }
  }

  // Grounded Sakura & Ginkgo Boulevards
  const sakuraSpots = [
    [-8, 26.3, 188, true], [32, 26.3, 186, true], [74, 26.3, 188, true], [34, 26.3, 212, true], [76, 26.3, 212, true],
    [-86, 62.3, -29, true], [-44, 62.3, -29, true], [8, 62.3, -29, true], [62, 62.3, -29, true],
    [28, 38.3, 56, false], [66, 38.3, 56, true], [-58, 28.3, 86, true],
    [-132, 26.3, 210, true], [-196, 26.3, 212, true],
  ];
  for (let i = 0; i < sakuraSpots.length; i++) {
    const [px, py, pz, isSak] = sakuraSpots[i];
    if (isClearOfTrackAndPit(px, pz, 2.2, 2.2, 2.2)) {
      addSakuraTree(px, py, pz, 7.2 + (i % 3) * 0.6, isSak);
      if (isClearOfTrackAndPit(px + 4.4, pz, 1.0, 1.0, 2.0)) addStreetLamp(px + 4.4, py, pz, i * 0.4);
    }
  }

  // --- 8B. ULTRA-DETAILED TOKYO BESPOKE SITE-PLAN, REAL ROAD NETWORK, KOI PARKS, DRUM BRIDGES, MARINA & LIVE TRAFFIC! ---
  const groundDiorama = buildCityGroundDiorama({
    cityRoot, b, theme: 'tokyo', groundY: GROUND_Y, planner,
    isClearOfTrackAndPit,
    addTree: addSakuraTree,
    addLamp: addStreetLamp,
    waterMat: kit.tokyoBayMat,
    concreteMat: kit.concreteTrimMat,
    darkSteelMat: kit.darkSteelMat,
    woodMat: kit.cedarTimberMat,
    accentMat: kit.neonCyanMat,
    warmLampMat: kit.warmLampMat,
    groundRoads: tokyoGroundRoads,
    // ZERO rooftop asphalt car roads! Elevated Tokyo terraces feature serene Japanese pedestrian sky-promenades & sakura alleys!
    pedestrianPromenades: [
      { x: -10,   y: 62.3, z: -31.0, len: 220, width: 6.4, yaw: 0 },               // North Marunouchi Front Sakura Promenade
      { x: -10,   y: 62.3, z: -64.2, len: 224, width: 6.2, yaw: 0 },               // North Marunouchi Rear Observation Walk
      { x: 32,    y: 38.3, z: 54.0,  len: 110, width: 6.0, yaw: 0 },               // Central-East Roppongi Sky-Walk
      { x: -74,   y: 28.3, z: 88.5,  len: 46,  width: 5.8, yaw: 0 },               // Central-West Akasaka Stone Walk
      { x: 32,    y: 26.3, z: 217.5, len: 116, width: 5.8, yaw: 0 },               // South Shiba Park Garden Promenade
      { x: -188,  y: 26.3, z: 206.5, len: 116, width: 6.0, yaw: 0 },               // South-West Odaiba Front Deck Walk
      { x: -188,  y: 26.3, z: 241.0, len: 118, width: 5.8, yaw: 0 },               // South-West Odaiba Seaside Boardwalk overlooking Marina!
      { x: 167.5, y: 46.3, z: 62.0,  len: 140, width: 6.0, yaw: Math.PI * 0.5 },   // East Shinjuku Sky-Promenade
    ],
    parkSpecs: [
      { x: 34,   y: 26.3, z: 196, w: 22, d: 18, hasPond: true, hasBridge: true },  // Shiba Park Koi Pond + Vermilion Drum Bridge!
      { x: 12,   y: 62.3, z: -48, w: 22, d: 16, hasPond: true, hasBridge: true },  // Imperial Moat Pond + Drum Bridge!
      { x: -88,  y: 62.3, z: -48, w: 18, d: 14, hasFountain: true },               // Marunouchi West Fountain Courtyard!
      { x: 40,   y: 38.3, z: 92,  w: 22, d: 13, hasFountain: true },               // Roppongi Central Fountain Square
      { x: -14,  y: 38.3, z: 86,  w: 18, d: 16, hasPond: true, hasBridge: true },  // Roppongi West Zen Garden
      { x: -62,  y: 28.3, z: 48,  w: 26, d: 15, hasPond: true, hasBridge: true },  // Akasaka Zen Koi Garden + Drum Bridge!
      { x: -136, y: 26.3, z: 224, w: 18, d: 18, hasFountain: true },               // Odaiba Seaside Fountain Park
      // Ground-Level Valley Parks nestled cleanly inside real road-bounded blocks (100% clear of roads & towers!)
      { x: -198, y: GROUND_Y + 0.06, z: 118,  w: 28, d: 22, hasPond: true, hasBridge: true }, // Wangan Waterside Park!
      { x: 154,  y: GROUND_Y + 0.06, z: -132, w: 22, d: 24, hasFountain: true },             // Shinjuku Gyoen Pocket Park!
    ],
    footbridgeSpecs: [
      // Real Ground-Level Japanese Pedestrian Street Overpass (歩道橋) arching OVER Shinjuku-Roppongi Valley Avenue!
      { x: 126, y: GROUND_Y + 0.06, z: 74.0, span: 14.5, width: 3.2, yaw: 0, style: 'overpass' },
    ],
    parcelBlocks: {
      minX: -340, maxX: 330, minZ: -235, maxZ: 215, step: 28, baseY: GROUND_Y,
      facadeMats: [kit.facadeShinjuku, kit.facadeGinza, kit.facadeMarunouchi, kit.facadeAkiba],
      skipFn: (jx, jz) => jz > 195 && jx < 140, // Keep Tokyo Bay shoreline 100% open!
    },
  });

  // Paint the 1:1 World-Mapped 2048px Tokyo Architectural Site-Plan Floor AFTER all building footprints are registered!
  buildBespokeSitePlanGround({
    cityRoot, theme: 'tokyo',
    bounds: { minX: -410, maxX: 390, minZ: -290, maxZ: 260 },
    groundY: GROUND_Y,
    nightPitGlows,
    roads: tokyoGroundRoads,
    roundabouts: [
      { x: -260, z: 146, r: 10 },
      { x: 244, z: 198, r: 9.5 },
    ],
    scrambleSpots: [
      { x: 126, z: -94, size: 18 },  // Shinjuku/Shibuya North Scramble Crossing!
      { x: -146, z: 146, size: 17 }, // Akasaka/Wangan Valley Crossing!
    ],
    groundParks: [
      { x: -68, z: -132, w: 26, d: 28, hasPond: true },
      { x: 36,  z: -132, w: 22, d: 26, hasPond: false },
      { x: 192, z: 170,  w: 36, d: 22, hasPond: true },
    ],
    districtPads: [
      { x: -172, z: -134, w: 28, d: 34, kind: 'plaza' },
      { x: 290,  z: -8,   w: 38, d: 30, kind: 'parking' },
      { x: -306, z: -12,  w: 38, d: 22, kind: 'parking' },
      { x: -20,  z: -206, w: 28, d: 24, kind: 'plaza' },
    ],
    obstacles: planner.obstacles,
  });

  // Stone Shrine Approach Path (石畳参道) & Traditional Stone Lanterns (石灯籠) through Zōjō-ji Torii Gate!
  {
    const sy = 26.3;
    b.boxNoCast(kit.concreteTrimMat, 12, sy + 0.14, 187.5, 4.6, 0.24, 19.0);
    for (const lz of [183, 188, 192]) {
      for (const sd of [-1, 1]) {
        const lx = 12 + sd * 3.1;
        b.box(kit.concreteTrimMat, lx, sy + 0.9, lz, 0.65, 1.5, 0.65);
        b.box(kit.warmLampMat,     lx, sy + 1.85, lz, 0.55, 0.55, 0.55);
        b.box(kit.kawaraRoofMat,   lx, sy + 2.30, lz, 1.05, 0.34, 1.05);
      }
    }
  }

  // Odaiba Seaside Wooden Marina Boardwalk Pier (plank-textured!) & 3 Sleek Moored Yachts floating on Tokyo Bay!
  {
    const pierPlankTex = makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#9a6e47'; ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) {
        ctx.fillStyle = y % 32 ? '#8c613c' : '#a87a52';
        ctx.fillRect(0, y, w, 14);
        ctx.fillStyle = 'rgba(38,24,12,0.42)';
        ctx.fillRect(0, y + 14, w, 2);
      }
    }, 3, 3);
    const pierPlankMat = new THREE.MeshStandardMaterial({ map: pierPlankTex, bumpMap: pierPlankTex, bumpScale: 0.025, roughness: 0.78 });
    const pierY = BAY_Y + 0.62;
    const p1 = new THREE.Mesh(new THREE.BoxGeometry(16.0, 0.45, 22.0), pierPlankMat);
    p1.position.set(-188, pierY, 257.5); p1.receiveShadow = true; cityRoot.add(p1);
    const p2 = new THREE.Mesh(new THREE.BoxGeometry(48.0, 0.45, 5.2), pierPlankMat);
    p2.position.set(-188, pierY, 267.5); p2.receiveShadow = true; cityRoot.add(p2);
    // Steel guardrails + marine bollards + warm pier lanterns!
    for (let px = -210; px <= -166; px += 8.8) {
      b.cyl(kit.darkSteelMat, px, BAY_Y - 0.4, 267.5, 0.42, 2.6, 0.42);
      b.cyl(kit.darkSteelMat, px, pierY + 0.42, 269.6, 0.30, 0.55, 0.30);
      b.cyl(kit.warmLampMat,  px, pierY + 1.55, 265.2, 0.30, 0.44, 0.30);
      b.cyl(kit.darkSteelMat, px, pierY + 0.76, 265.2, 0.14, 1.3, 0.14);
    }
    // 3 Crisp Miniature Waterfront Yachts with tapered bows & teak decks moored cleanly beside Odaiba Pier!
    const bowGeo = new THREE.ConeGeometry(1.4, 2.8, 4);
    bowGeo.rotateZ(-Math.PI * 0.5);
    for (const [yx, yz, yyaw] of [[-204, 274.8, 0.12], [-188, 275.4, -0.05], [-172, 274.8, 0.18]]) {
      b.box(kit.towerWhiteMat,     yx, BAY_Y + 0.55, yz, 7.6, 1.15, 2.8, 0xffffff, yyaw);
      b.box(kit.shinkansenBlueMat, yx, BAY_Y + 0.18, yz, 7.8, 0.32, 2.9, 0xffffff, yyaw);
      b.box(kit.cedarTimberMat,    yx + 0.2, BAY_Y + 1.16, yz, 7.0, 0.12, 2.4, 0xffffff, yyaw);
      b.box(kit.towerWhiteMat,     yx - 0.9, BAY_Y + 1.62, yz, 4.2, 0.95, 2.0, 0xffffff, yyaw);
      b.box(kit.lobbyGlowMat,      yx - 0.8, BAY_Y + 1.68, yz, 3.4, 0.48, 2.08, 0xffffff, yyaw);
      b.cyl(kit.satinAlumMat,      yx + 0.4, BAY_Y + 4.9,  yz, 0.10, 6.4, 0.10);
      const bow = new THREE.Mesh(bowGeo, kit.towerWhiteMat);
      bow.position.set(yx + Math.cos(yyaw) * 5.0, BAY_Y + 0.60, yz - Math.sin(yyaw) * 5.0);
      bow.rotation.y = yyaw;
      cityRoot.add(bow);
    }
  }

  b.finish();

  // --- 9. ULTRA-LIGHT LIVE DYNAMIC CITY ANIMATION LOOP (<0.1ms/frame on mobile!) ---
  let cityTime = 0;
  const _tmpCol = new THREE.Color();
  function updateDynamics(dt, isNight) {
    cityTime += dt;
    // 1) Rotating 48m Odaiba Giant Ferris Wheel
    if (ferrisWheelGroup) ferrisWheelGroup.rotation.z += dt * 0.16;
    // 2) Live N700S Shinkansen Bullet Train gliding smoothly across the city viaduct!
    if (shinkansenGroup) {
      shinkansenGroup.position.x = 8 + Math.sin(cityTime * 0.28) * 68.0;
    }
    // 3) Kinetic scrolling Shibuya / Shinjuku 3D Neon Media Screens + Tokyo Bay water shimmer!
    if (kit.kineticScreenTex) kit.kineticScreenTex.offset.x = (kit.kineticScreenTex.offset.x + dt * 0.085) % 1;
    if (kit.tokyoBayTex) kit.tokyoBayTex.offset.x = (kit.tokyoBayTex.offset.x + dt * 0.010) % 1;
    // 4) Breathing Tokyo Skytree Iki-Cyan <-> Miyabi-Violet Night Light Show + Aviation Beacons!
    const hueShift = 0.5 + 0.5 * Math.sin(cityTime * 0.65);
    _tmpCol.setHSL(0.54 + hueShift * 0.24, 0.88, 0.58);
    kit.skytreeRingMat.emissive.copy(_tmpCol);
    kit.skytreeRingMat.emissiveIntensity = isNight ? (1.8 + 0.7 * Math.sin(cityTime * 1.8)) : 0.65;
    kit.beaconMat.emissiveIntensity = (Math.sin(cityTime * 3.4) > 0.15) ? (isNight ? 3.2 : 1.4) : 0.12;
    // 5) Gentle drifting pink Sakura Petals (桜吹雪)
    const posAttr = petalGeo.attributes.position;
    const arr = posAttr.array;
    for (let i = 0; i < petalCount; i++) {
      const i3 = i * 3;
      const sd = petalSeed[i];
      arr[i3 + 0] += Math.sin(cityTime * 0.9 + sd) * dt * 1.1;
      arr[i3 + 1] -= dt * (1.2 + (i % 3) * 0.35);
      arr[i3 + 2] += Math.cos(cityTime * 0.7 + sd) * dt * 0.8;
      const minY = i < petalCount * 0.55 ? 26.5 : 58.0;
      if (arr[i3 + 1] < minY) arr[i3 + 1] = minY + 24.0;
    }
    // 6) Live animated Tokyo street traffic gliding smoothly along every boulevard!
    groundDiorama.updateTraffic(cityTime);
    posAttr.needsUpdate = true;

    for (let i = 0; i < nightPitGlows.length; i++) {
      const g = nightPitGlows[i];
      if (g.isOpacity && g.mat) g.mat.opacity = isNight ? g.nightIntensity : g.dayIntensity;
    }
  }

  return { updateDynamics };
}
