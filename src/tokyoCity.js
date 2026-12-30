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
    gate:     createExpresswaySignMat('丸の内 · ゲート貫通', 'MARUNOUCHI · GATE TOWER', 'C1', '#ef4444'),
    shinjuku: createExpresswaySignMat('新宿 · 歌舞伎町',    'SHINJUKU · KABUKICHO ESSES',     '4',  '#f43f5e'),
    roppongi: createExpresswaySignMat('六本木 · 東京タワー', 'ROPPONGI · TOKYO TOWER',         '2',  '#f59e0b'),
    rail:     createExpresswaySignMat('新幹線 · 高架下',    'SHINKANSEN · UNDERPASS',         'B',  '#0ea5e9'),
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
    plazaMat, retainingWallMat, lobbyGlowMat,
    concreteTrimMat, darkSteelMat, satinAlumMat, titaniumOrbMat, cedarTimberMat,
    towerRedMat, towerWhiteMat, skytreeWhiteMat, vermilionWoodMat, pagodaPlasterMat, kawaraRoofMat,
    brushedGoldMat, shinkansenBlueMat, roofDeckMat, helipadMat,
    barkMat, sakuraMat, parkGreenMat, aoMat,
    neonCyanMat, neonSakuraMat, neonCrimsonMat, neonAmberMat, neonVioletMat, warmLampMat, beaconMat, skytreeRingMat,
  };
}

export function buildTokyoMetropolis(group, spline, hw, nightPitGlows) {
  const cityRoot = new THREE.Group();
  cityRoot.name = 'TokyoMetropolis';
  group.add(cityRoot);

  const kit = createTokyoMaterialKit(nightPitGlows);
  const b = createCityBatcher(cityRoot);
  const getTerraceY = () => 0.85;
  function addGroundAO(x, y, z, w, d) {
    b.patch(kit.aoMat, x, 0.245, z, w * 1.35, d * 1.35, 1, 0xffffff, 0, -Math.PI/2);
  }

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
  function addPlinth(x, groundY, z, w, d, yaw = 0) {
    const h = groundY - 0.22;
    b.boxNoCast(kit.retainingWallMat, x, 0.22 + h * 0.5, z, w + 1.2, h, d + 1.2, 0xffffff, yaw);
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

  // Tokyo Tower and the spiral interchange.
  {
    const tx = 139, tz = 60, ty = 0.22;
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
      for(let i=0;i<4;i++) for(const side of [-1,1]) for(const axis of [0,1]) {
        const corner=(f,q)=>{
          const r=t.r0+(t.r1-t.r0)*f;
          return new THREE.Vector3(tx+r*(axis?q:side),ty+t.y0+(t.y1-t.y0)*f,tz+r*(axis?side:q));
        };
        for(const q of [-1,1]) beam(b,t.mat,corner(i/4,q),corner((i+1)/4,-q),.21);
      }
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
    const kx = 200, kz = 80, ky = 0.22;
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
    const px = -160, pz = 114, py = 0.22;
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

    const gx = -160, gz = 130, gy = 0.22;
    b.cyl(kit.darkSteelMat,     gx - 4.4, gy + 0.9, gz, 1.25, 1.8, 1.25);
    b.cyl(kit.darkSteelMat,     gx + 4.4, gy + 0.9, gz, 1.25, 1.8, 1.25);
    b.cyl(kit.vermilionWoodMat, gx - 4.4, gy + 6.4, gz, 0.85, 10.6, 0.85);
    b.cyl(kit.vermilionWoodMat, gx + 4.4, gy + 6.4, gz, 0.85, 10.6, 0.85);
    b.box(kit.vermilionWoodMat, gx, gy + 9.4, gz, 12.2, 0.85, 0.85);
    b.box(kit.vermilionWoodMat, gx, gy + 11.4, gz, 14.4, 0.95, 1.15);
    b.box(kit.kawaraRoofMat,    gx, gy + 12.15, gz, 15.2, 0.55, 1.38);
    b.box(kit.brushedGoldMat,   gx, gy + 10.4, gz, 1.45, 1.65, 0.95);
  }

  // Tokyo Station: red-brick headhouses on either end of an elevated,
  // coffered concourse. Retain the street crossing underneath the span.
  function station() {
    const brick=kit.vermilionWoodMat, stone=kit.towerWhiteMat;
    const label=makeCanvasTex(1024,192,(c,w,h)=>{
      c.fillStyle='#13252a'; c.fillRect(0,0,w,h);
      c.fillStyle='#f6ebc8'; c.textAlign='center'; c.font='bold 82px sans-serif';
      c.fillText('東 京 駅',w/2,92);
      c.font='bold 36px sans-serif'; c.fillText('T O K Y O   S T A T I O N',w/2,151);
    });
    const sign=new THREE.MeshStandardMaterial({map:label,emissiveMap:label,emissive:0xffffff,emissiveIntensity:.8});
    for(const x of [-160,-120]) {
      b.box(kit.facadeMarunouchi,x,26,0,27,52,26);
      for(const side of [-1,1]) {
        b.box(kit.concreteTrimMat,x,26,side*12.98,28,3,1);
        b.box(kit.lobbyGlowMat,x,3,side*13,27,5,.32);
      }
      b.oct(kit.kawaraRoofMat,x,78.6,0,17,3,17);
      const dome=new THREE.Mesh(new THREE.SphereGeometry(7.5,24,12,0,2*Math.PI,0,Math.PI/2),kit.kawaraRoofMat);
      dome.position.set(x,80,0);
      cityRoot.add(dome);
      b.oct(kit.brushedGoldMat,x,87.6,0,2.4,2,2.4);
      b.cyl(kit.brushedGoldMat,x,90,0,.25,4,.25);
    }
    b.box(kit.retainingWallMat,-140,53.5,0,68,4,27);
    b.box(brick,-140,73.5,0,68,8,27);
    b.box(kit.kawaraRoofMat,-140,77.8,0,69,1,28);
    for(const side of [-1,1]) {
      for(const q of [-1,1]) {
        const face=-140+side*34.22;
        for(const z of [6,9.5,13]) b.box(stone,face,62.5,z*q,.48,13.8,.64);
        for(const y of [59.4,66]) {
          b.box(kit.lobbyGlowMat,face,y,q*9.5,.36,4.6,5.6);
          b.box(kit.darkSteelMat,face+side*.23,y,q*9.5,.13,.16,5.6);
        }
      }
      b.box(brick,-140,62.5,side*9.5,68,14,8);
      for(const y of [56,63,69,76]) b.box(stone,-140,y,side*9.6,68.5,.44,8.3);
      for(let i=0;i<19;i++) {
        const x=-172.4+i*3.6;
        for(const y of [59,66,73]) {
          b.box(stone,x,y,side*13.55,2.13,4,.3);
          b.box(kit.lobbyGlowMat,x,y,side*13.73,1.76,3.54,.12);
        }
        b.box(kit.darkSteelMat,x,62.6,side*5.46,.47,13.8,1);
        b.box(stone,x,69,0,.52,.56,11);
        b.box(kit.warmLampMat,x,68.6,0,.18,.13,9.9);
        b.box(i%3?kit.lobbyGlowMat:kit.facadeGinza,x,63,side*5.5,3.45,9,.2);
      }
      b.box(kit.neonAmberMat,-140,61,side*4.91,68,.14,.16);
      b.box(kit.neonAmberMat,-140,66.6,side*4.91,68,.14,.16);
      b.patch(sign,-140+side*34.12,73,0,19,3.6,1,0xffffff,side*Math.PI/2);
    }
    b.box(kit.darkSteelMat,-140,56,0,68,1,11);
  }

  // Close the four former road stubs at the foot of the tower with a single
  // landscaped plaza. Braces connect the descending deck to the lattice.
  function towerPark() {
    b.box(kit.plazaMat,140,.13,60,70,.26,70);
    for(const r of [30,48,61]) {
      const ring=new THREE.Mesh(new THREE.RingGeometry(r/2-.36,r/2,64),kit.brushedGoldMat);
      ring.rotation.x=-Math.PI/2; ring.position.set(139,.28,60); cityRoot.add(ring);
    }
    for(let i=0;i<24;i++) {
      const a=i*Math.PI/12;
      addSakuraTree(139+28*Math.cos(a),.26,60+28*Math.sin(a),5+i%3,i%3!==0);
    }
    for(let s=289;s<405;s+=14) {
      const {pos,U}=spline.sample(s);
      const tip=pos.clone().addScaledVector(U,-2);
      beam(b,kit.towerWhiteMat,tip,pos.clone().addScaledVector(U,-.34),.73);
      for(const rise of [0,6]) {
        const base=new THREE.Vector3(139,tip.y-rise,60);
        beam(b,kit.towerRedMat,base,tip,.49);
      }
    }
    for(const [mat,color,intensity] of [[kit.towerRedMat,0xff3705,1.9],[kit.towerWhiteMat,0xffdeb2,.42],[kit.vermilionWoodMat,0xff4823,.32]]) {
      mat.emissive.setHex(color);
      mat.emissiveIntensity=.06;
      nightPitGlows.push({mat,dayIntensity:.06,nightIntensity:intensity});
    }
  }
  station();
  towerPark();

  // A recognizable skyline along the first straight. Snow follows individual
  // gullies on the cone, breaking up the silhouette at the snow line.
  function fuji() {
    const v=[],colors=[];
    const profile=[[-60,220],[32,138],[72,73],[94,47],[126,12],[126,0]];
    function vertex(i,j) {
      const a=i*Math.PI/32;
      const [height,radius]=profile[j];
      const r=radius*(1+.026*Math.sin(11*a)+.015*Math.sin(23*a));
      const y=height+(j===3?6*Math.sin(a*13)+4*Math.cos(a*21):0);
      return [542+r*Math.cos(a),y,-16+r*Math.sin(a)];
    }
    for(let i=0;i<64;i++) for(let j=0;j<profile.length-1;j++) {
      const a=vertex(i,j),c=vertex(i+1,j),d=vertex(i,j+1),e=vertex(i+1,j+1);
      v.push(...a,...d,...c,...c,...d,...e);
      const col=new THREE.Color([0x758698,0x617895,0x596788,0xe4eefb,0xf9fbff][j]);
      for(let k=0;k<6;k++) colors.push(col.r,col.g,col.b);
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    g.computeVertexNormals();
    cityRoot.add(new THREE.Mesh(g,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1})));
  }
  fuji();

  const rand=makeSeededRand(21023);
  // Replace whole lots, not just facade colours. Narrow shops face the
  // road, houses share a planted alley, apartments open onto long balconies.
  const shops=[
    ['純喫茶','珈琲','#583129'],['らーめん','中華そば','#ac2923'],
    ['秋葉原','電気商会','#1e568c'],['浅草','御菓子','#254f41'],
    ['カラオケ','歌広場','#923568'],['新宿','写真館','#343555'],
    ['築地','江戸前鮨','#273e52'],['東京','書店','#1c625b'],
  ].map(([name,sub,bg])=>{
    const map=makeCanvasTex(384,128,(c,w,h)=>{
      c.fillStyle=bg;c.fillRect(0,0,w,h);
      c.strokeStyle='#ffdfa0';c.lineWidth=4;c.strokeRect(5,5,w-10,h-10);
      c.fillStyle='#fff4e3';c.textAlign='center';c.font='bold 64px sans-serif';
      c.fillText(name,192,72);c.font='bold 30px sans-serif';c.fillText(sub,192,110);
    });
    const mat=new THREE.MeshStandardMaterial({map,emissiveMap:map,emissive:0xffffff,emissiveIntensity:.26});
    nightPitGlows.push({mat,dayIntensity:.26,nightIntensity:1.5});
    return mat;
  });
  function ward(x,z,variant) {
    const box=b.boxNoCast, k=kit;
    const seed=Math.abs(x/40*13+z/40*23);
    if(variant===0) {
      for(let i=0;i<4;i++) {
        const px=x-10.5+i*7, h=10+((seed+i*7)%11)*1.6;
        b.box([k.facadeGinza,k.facadeShinjuku,k.facadeAkiba][(seed+i)%3],px,h/2+.22,z,6.7,h,18);
        box(k.roofDeckMat,px,h+.39,z,6.9,.48,18.4);
        box(k.concreteTrimMat,px-1,h+1.5,z,3,2,5);
        for(const q of [-1,1]) {
          box(k.lobbyGlowMat,px,2.15,z+q*9,6.3,3.8,.3);
          box(k.darkSteelMat,px,5,z+q*9.4,6.7,2.5,.86);
          b.patch(shops[(seed+i+q+8)%8],px,5,z+q*9.86,6.55,2.32,1,0xffffff,q===1?0:Math.PI);
          box(i%2?k.vermilionWoodMat:k.kawaraRoofMat,px,3.52,z+q*10,6.65,.2,2.1,0xffffff,0,q*.24);
          for(const side of [-1,1]) b.cyl(k.neonCrimsonMat,px+side*2.55,2.67,z+q*10.7,.53,1,.53);
        }
      }
    } else if(variant===1) {
      for(const q of [-1,1]) for(let i=-1;i<=1;i++) {
        const px=x+9*i,pz=z+q*8,h=5.6+(seed+i+q)%3;
        b.box(i?k.pagodaPlasterMat:k.cedarTimberMat,px,h*.5+.22,pz,7.9,h,9.5);
        box(k.lobbyGlowMat,px,2,pz,7.95,2.35,9.62);
        box(k.cedarTimberMat,px,3.65,pz,8.3,.35,10.4);
        for(const r of [-1,1]) {
          box(k.kawaraRoofMat,px,h+.94,pz+r*2.61,8.83,.4,5.82,0xffffff,0,r*.36);
          box(k.darkSteelMat,px+r*2.1,2,pz,.2,3.5,9.72);
        }
        box(k.kawaraRoofMat,px,h+2,pz,9,.38,.42);
      }
      addSakuraTree(x,.22,z,7);
    } else {
      const h=18+seed%6*3;
      b.box(k.facadeShinjuku,x,h*.5+.22,z,23,h,12);
      b.box(k.concreteTrimMat,x-9,h*.5+1,z,4,h+2,15);
      for(let y=3;y<=h;y+=3) {
        box(k.concreteTrimMat,x,y,z,23.5,.32,15);
        box(k.darkSteelMat,x+2,y+.62,z,19,.89,14.87);
        box(k.facadeShinjuku,x+2,y+1.61,z,18.9,1.15,12.1);
      }
      for(const side of [-1,1]) addSakuraTree(x+side*7,.22,z+11,6,false);
      b.cyl(k.satinAlumMat,x+5,h+2,z,4,3.8,4);
    }
  }
  // The camera passes the upper floors at speed. Carry signage to the
  // rooftops instead of repeating the same media panel on every glass box.
  function departmentStore(x,z,h,ad,side) {
    const k=kit;
    b.box(k.facadeGinza,x,h/2,z,22,h,19);
    for(let y=5;y<h-3;y+=6) {
      b.box(k.concreteTrimMat,x,y,z,22.8,.51,19.8);
      b.box(k.brushedGoldMat,x,y+.37,z,22.85,.21,19.85);
    }
    b.box(k.lobbyGlowMat,x,2,z,22.17,3.8,19.4);
    b.box(k.roofDeckMat,x,h,z,23,.65,20);
    b.cyl(k.facadeAsahi,x+6,h+3,z,8,6,8);
    for(const q of [-1,1]) {
      b.box(k.darkSteelMat,x+side*9,h+4,z+q*6,.37,8,.45);
      b.box(k.neonCrimsonMat,x+side*11.32,h*.5,z+q*9.7,.18,h,.22);
    }
    b.box(k.darkSteelMat,x+side*9,h+6,z,1,7,19);
    b.patch(shops[ad],x+side*9.54,h+6,z,18.6,6.6,1,0xffffff,side*Math.PI/2);
  }
  const landmarks=new Map([
    ['120,-40',()=>departmentStore(120,-40,53,2,-1)],
    ['200,0',()=>departmentStore(200,0,42,7,-1)],
    ['-40,240',()=>departmentStore(-40,240,20,4,1)],
    ['-120,160',()=>buildCocoonTower(-120,160,74,11)], ['200,80',()=>{}], ['-160,120',()=>{}],

    ['-200,40',()=>buildMoriOctagonTower(-200,40,12,72)],
    ['-80,120',()=>buildShibuya109(-80,120,38,10)],
    ['-200,160',()=>buildEdoKabukiBlock(-200,160,Math.PI)],
    ['-160,200',()=>buildShoppingArcade()],
    ['0,120',()=>buildKengoKumaPavilion(0,120,21,20,30)],
    ['40,160',()=>buildSkyGardenTower(40,160,23,19,47)],
    ['120,160',()=>buildOrigamiSlantTower(120,160,22,19,70,0,kit.facadeAsahi,kit.neonAmberMat,kit.kanjiBlades.ginza)],
    ['-240,120',()=>buildCapsuleTower(-240,120,34)],
  ]);
  for (const [variant,lots] of [
    [0,[[80,120],[40,120],[-40,120],[-120,120],[200,160],[-40,200],[-80,240],[0,240],[-200,240],[0,40],[80,40]]],
    [1,[[-200,80],[-160,160],[-160,80],[-120,80],[-80,80],[-280,160],[-280,200],[-280,80],[-160,240],[-120,240],[-240,240],[0,80],[40,80]]],
    [2,[[80,160],[200,40],[200,120],[160,240],[-280,40],[-240,-40],[-160,-40],[-80,-40],[0,-40],[80,-40],[160,-40]]],
  ]) for(const [x,z] of lots) landmarks.set(x+','+z,()=>ward(x,z,variant));
  const roadDetails=buildDistrict({cityRoot,spline,hw,b,kit,glows:nightPitGlows,landmarks,rand,
    tree:(x,y,z,h)=>addSakuraTree(x,y,z,h,rand()<.36)});

  function buildShoppingArcade() {
    const signs=Object.values(kit.kanjiBlades);
    for(let i=0;i<5;i++) {
      const x=-171+i*5.5, z=193, h=12+rand()*11;
      b.box(i%2?kit.facadeAkiba:kit.facadeGinza,x,h/2+.22,z,5.25,h,11);
      b.box(kit.lobbyGlowMat,x,2.2,z+5.5,4.8,3.8,.25);
      b.box(kit.kawaraRoofMat,x,4.1,z+5.8,5.4,.45,2);
      b.box(kit.darkSteelMat,x+1.75,9.4,z+5.9,1.6,8,.7);
      b.patch(signs[i],x+1.75,9.4,z+6.28,1.5,7.8,1);
      b.box(kit.roofDeckMat,x,h+.48,z,5.4,.54,11.3);
      for(let j=-1;j<=1;j++) b.cyl(kit.neonCrimsonMat,x+1.5*j,3.48,z+6.3,.49,.75,.49);
    }
  }

  const trains=buildRailway(cityRoot,b,kit);
  const resize=cityRoadKit(cityRoot,(b,hw)=>{
    roadDetails(b,hw);
    // The low bends leave the neon strip through a procession of torii.
    // Saddle beams below the deck carry both posts, keeping roads open below.
    for(const s of [928,938,948,958,968,978]) {
      const {pos,T,U,R}=spline.sample(s);
      const span=hw+1.6;
      const local=(r,h)=>pos.clone().addScaledVector(R,r).addScaledVector(U,h);
      const part=(mat,r,h,x,y,z)=>b.boxBasis(mat,local(r,h),x,y,z,T,U,R);
      part(kit.darkSteelMat,0,-.53,.95,.47,span*2+1);
      for(const q of [-1,1]) {
        part(kit.vermilionWoodMat,q*span,3.9,.67,8.7,.67);
        part(kit.darkSteelMat,q*span,.27,.88,1.3,.88);
        part(kit.brushedGoldMat,q*span,.96,.78,.15,.78);
        part(kit.warmLampMat,q*(span-.69),5.57,.54,1.04,.54);
        for(const y of [5.03,6.14]) part(kit.darkSteelMat,q*(span-.69),y,.6,.14,.6);
        beam(b,kit.kawaraRoofMat,local(q*span,8.55),local(q*(span+1.9),8.96),.5);
      }
      part(kit.vermilionWoodMat,0,6.62,.58,.48,span*2+2.6);
      part(kit.vermilionWoodMat,0,8,.85,.66,span*2+3);
      part(kit.kawaraRoofMat,0,8.55,1.08,.51,span*2+.18);
      part(kit.brushedGoldMat,0,7.31,.88,1.35,1);
    }

    // Highway wayfinding is mounted on the structure, independent of the roads below.
    for(const [s,sign] of [[348,'rainbow'],[515,'rail'],[600,'roppongi'],[825,'shinjuku']]) {
      const {pos,T,R,U}=spline.sample(s+216);
      const origin=pos.clone().addScaledVector(U,-.41);
      const side=hw+.85;
      b.boxBasis(kit.darkSteelMat,origin,.52,.29,2*side+.32,T,U,R);
      for(const q of [-1,1]) {
        b.boxBasis(kit.satinAlumMat,origin.clone().addScaledVector(R,q*side).addScaledVector(U,4),.28,8,.28,T,U,R);
      }
      const board=origin.clone().addScaledVector(U,7);
      const width=Math.max(8,side*2+.5);
      b.boxBasis(kit.darkSteelMat,board,.42,2.34,width,T,U,R);
      b.patchBasis(kit.expressSigns[sign],board.addScaledVector(T,-.22),width-.18,2.1,R,U,T.clone().negate());
    }
    // Cable gallery. The cable line follows the plan curve to keep the outside
    // of the bend open, even when the player selects the widest track.
    for (const side of [-1,1]) {
      let previous;
      for(let s=365;s<=455;s+=3) {
        const {pos,R}=spline.sample(s+216);
        const edge=pos.clone().addScaledVector(R,side*(hw+.27));
        const anchor=edge.clone().addScaledVector(R,side*.82);
        const over=anchor.clone();
        const dist=Math.abs(s-410);
        over.y+=dist<=27?3+17*(dist/27)**2:20-(dist-27)*1.09;
        if(previous) beam(b,kit.neonCyanMat,previous,over,.16);
        previous=over;
        beam(b,kit.towerWhiteMat,edge,anchor,.36);
        if(dist===27) {
          const post=anchor.clone(); post.y=over.y+1.6;
          beam(b,kit.towerWhiteMat,anchor,post,.96);
          b.box(kit.beaconMat,post.x,post.y,post.z,.55,.64,.55);
          if(side===1) beam(b,kit.towerWhiteMat,over,over.clone().addScaledVector(R,-2*(hw+1.09)),.82);
        } else beam(b,kit.satinAlumMat,anchor,over,.092);
      }
    }

  });
  resize(hw);
  b.finish();
  return {resize,updateDynamics(dt) {
    trains(dt);
    kit.kineticScreenTex.offset.x=(kit.kineticScreenTex.offset.x+dt*.046)%1;
  }};
}

// A double track along the central reservation. Trains disappear inside the
// covered terminal sheds before wrapping around to the other side of the model.
function buildRailway(root,b,k) {
  const deck=22, x=-60;
  b.box(k.concreteTrimMat,x,deck-.68,100,8.4,1.26,400);
  b.box(k.darkSteelMat,x,deck,100,7.9,.14,400);
  for(const side of [-1,1]) {
    const edge=x+side*4.1;
    b.box(k.satinAlumMat,edge,deck+.02,100,.3,1.44,400);
    b.box(k.neonCyanMat,edge+side*.16,deck-.38,100,.09,.14,400);
    for(const r of [-.75,.75]) b.box(k.satinAlumMat,x+side*2+r,deck+.12,100,.16,.19,400);
    for(const z of [-76,276]) {
      b.box(k.facadeShinjuku,edge,deck+2.4,z,.6,5.2,48);
      b.box(k.neonAmberMat,edge,deck+5,z,.74,.28,48);
    }
  }
  for(const z of [-76,276]) b.box(k.roofDeckMat,x,deck+5.44,z,9.5,.72,48);
  for(let z=-90;z<=290;z+=20) {
    if(z!==150) {
      b.box(k.concreteTrimMat,x,.23,z,1.6,.46,5.2);
      b.box(k.neonAmberMat,x,.5,z,1.43,.1,4.95);
      b.box(k.concreteTrimMat,x,10.25,z,1.22,20.5,2.1);
      b.box(k.concreteTrimMat,x,19.95,z,7.6,1.52,2.1);
    }
    for(const side of [-1,1]) b.box(k.darkSteelMat,x+side*3.99,deck+2,z,.15,4.4,.2);
    b.box(k.satinAlumMat,x,deck+4.15,z,8.18,.16,.2);
  }
  for(let z=-99;z<300;z+=1.45) b.boxNoCast(k.satinAlumMat,x,deck+.082,z,7.15,.08,.22);
  const train=new THREE.Group();
  const t=createCityBatcher(train);
  for(let i=-1;i<=1;i++) {
    const z=i*11.4;
    t.box(k.skytreeWhiteMat,0,1.63,z,2.85,2.43,11.2);
    t.box(k.satinAlumMat,0,2.91,z,2.42,.16,11.12);
    t.box(k.shinkansenBlueMat,0,1.16,z,2.89,.33,11.2);
    t.box(k.darkSteelMat,0,.42,z,2.15,.48,9.7);
    for(let j=-3;j<=3;j++) {
      t.box(k.darkSteelMat,0,2,z+j*1.26,2.88,.89,.93);
      t.box(k.lobbyGlowMat,0,2,z+j*1.26,2.91,.68,.74);
    }
    for(const s of [-1,1]) t.box(k.satinAlumMat,0,1.58,z+s*4.97,2.89,2.14,.12);
  }
  // Elliptical sections flatten and dip towards the tip of the nose.
  const verts=[], indices=[];
  for(let i=0;i<=12;i++) {
    const u=i/12, r=Math.sqrt(1-u*u);
    for(let j=0;j<16;j++) {
      const a=j*Math.PI/8;
      verts.push(1.43*r*Math.cos(a),1.62-.83*u+1.22*r*(1-.62*u)*Math.sin(a),16.85+5.6*u);
      const p=16*i+j, q=16*i+(j+1)%16;
      if(i<12) indices.push(p,q,p+16,q,q+16,p+16);
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  for(const sign of [-1,1]) {
    const nose=new THREE.Mesh(geo,k.skytreeWhiteMat);
    nose.rotation.y=sign<0?Math.PI:0;
    train.add(nose);
    t.box(k.darkSteelMat,0,2.48,sign*18,1.86,.26,1.71,0xffffff,0,sign*.35);
    t.box(sign>0?k.warmLampMat:k.neonCrimsonMat,0,1.2,sign*21.65,1,.18,.3);
    t.box(k.darkSteelMat,0,1.65,sign*5.7,2.6,2.1,.3);
  }
  t.finish();
  train.userData.moves = true;
  const other=train.clone();
  other.rotation.y=Math.PI;
  root.add(train,other);
  let distance=0;
  function update(dt) {
    distance=(distance+dt*25)%352;
    train.position.set(x+2,deck,-76+(distance+282)%352);
    other.position.set(x-2,deck,276-(distance+164)%352);
  }
  update(0);
  return update;
}
