import {readShellCut,readSurfaceCuts} from './shellCutData.js?v=264';
import {stores,isStore,settings} from './harvest.js?v=248';
import {copyLinks} from './jointData.js?v=244';
import {copySheets,resolveSheet} from './sheetData.js?v=244';
/**
 * Engineering Workbench v2.0 — Complete Physical Chassis Bay, Undercarriage Mechanics & Custom External Fabrication
 * Shared by src/workbench.js, src/car.js, and src/main.js. Zero Three.js or DOM dependencies!
 */

export const BASE_CAR_GRAMS = 38.0;
export const REGULATION_MAX_GRAMS = 115.0;
export const GRAMS_TO_RAPIER_MASS = 0.14;
export const BASE_RAPIER_MASS = 4.4;

// Internal 3D Chassis Bay Grid mapped directly into car-local space:
export const BAY_GRID = {
  nx: 9,        // ix: 0 (rear) .. 8 (front)
  ny: 2,        // iy: 0 (floor deck), 1 (upper cabin deck)
  nz: 5,        // iz: 0 (left) .. 4 (right)
  cellX: 0.275,
  cellY: 0.145,
  cellZ: 0.255,
  originX: -1.10,
  originY: 0.085,
  originZ: -0.51,
};

export function isBayCellValid(ix, iy, iz) {
  if (ix < 0 || ix >= BAY_GRID.nx || iy < 0 || iy >= BAY_GRID.ny || iz < 0 || iz >= BAY_GRID.nz) {
    return false;
  }
  // Rear wheel wells (ix 0..1 on far left/right)
  if ((ix === 0 || ix === 1) && (iz === 0 || iz === 4)) return false;
  // Front wheel wells (ix 7..8 on far left/right)
  if ((ix === 7 || ix === 8) && (iz === 0 || iz === 4)) return false;
  // Upper deck (iy = 1) fits only under the cockpit / mid-engine greenhouse canopy
  if (iy === 1) {
    if (ix === 0 || ix >= 7) return false;
    if (iz === 0 || iz === 4) return false;
  }
  return true;
}

export const TOTAL_VALID_BAY_CELLS = (() => {
  let c = 0;
  for (let iy = 0; iy < BAY_GRID.ny; iy++) {
    for (let ix = 0; ix < BAY_GRID.nx; ix++) {
      for (let iz = 0; iz < BAY_GRID.nz; iz++) {
        if (isBayCellValid(ix, iy, iz)) c++;
      }
    }
  }
  return c;
})();

// --- PHASE 1: Internal Chassis Bay Materials ---
export const WORKBENCH_PARTS = {
  ...Object.fromEntries(Object.entries(stores).map(([id,s])=>[id,{id,...s,device:true,size:[1,1,1],rotatable:false,metalness:.85,roughness:.24}])),
  tungsten: {
    id: 'tungsten',
    name: '钨合金块',
    en: 'Tungsten',
    densityLabel: '19.3 g/cm³',
    grams: 14.0,
    size: [1, 1, 1],
    rotatable: false,
    colorHex: 0x3b404c,
    accentCss: '#4b5263',
    metalness: 0.88,
    roughness: 0.24,
  },
  lead: {
    id: 'lead',
    name: '铅配重条',
    en: 'Lead Bar',
    densityLabel: '11.3 g/cm³',
    grams: 16.0,
    size: [2, 1, 1],
    rotatable: true,
    colorHex: 0x6f7782,
    accentCss: '#7c8490',
    metalness: 0.62,
    roughness: 0.48,
  },
  brass: {
    id: 'brass',
    name: '黄铜精调块',
    en: 'Brass Cube',
    densityLabel: '8.5 g/cm³',
    grams: 6.0,
    size: [1, 1, 1],
    rotatable: false,
    colorHex: 0xc99a3e,
    accentCss: '#c99a3e',
    metalness: 0.86,
    roughness: 0.22,
  },
  dry_ice: {
    id: 'dry_ice',
    name: '干冰配重',
    en: 'Dry Ice',
    densityLabel: '升华 6.5s',
    grams: 18.0,
    meltSec: 6.5,
    size: [2, 1, 1],
    rotatable: true,
    colorHex: 0x9be4ff,
    accentCss: '#38bdf8',
    metalness: 0.08,
    roughness: 0.16,
  },
  damper: {
    id: 'damper',
    name: '活动制震块',
    en: 'Mass Damper',
    densityLabel: '双层行程',
    grams: 9.5,
    sliderGrams: 7.0,
    stroke: 0.088,
    size: [1, 2, 1],
    rotatable: false,
    colorHex: 0xd9a841,
    accentCss: '#d97706',
    metalness: 0.88,
    roughness: 0.18,
  },
};

export const WORKBENCH_PART_ORDER = ['tungsten', 'lead', 'brass', 'dry_ice', 'damper'];

// --- PHASE 2: Undercarriage, Axles, Rail-Riding, Wheel Lathe & Lubrication ---
export const WHEEL_SLOTS = [
  { idx: 0, id: 'FL', label: '左前 FL', isFront: true, side: -1 },
  { idx: 1, id: 'FR', label: '右前 FR', isFront: true, side:  1 },
  { idx: 2, id: 'RL', label: '左后 RL', isFront: false, side: -1 },
  { idx: 3, id: 'RR', label: '右后 RR', isFront: false, side:  1 },
];

export const LUBE_TYPES = {
  none:     { id: 'none',     name: '无润滑',     dragMult: 1.00, dustDecay: 0.00, desc: '原厂干磨状态，滚动阻力较高' },
  graphite: { id: 'graphite', name: '纯干石墨粉', dragMult: 0.62, dustDecay: -0.05, desc: '冠军首推：零沾灰，跑磨合后滚阻更低' },
  ptfe:     { id: 'ptfe',     name: 'PTFE干膜',   dragMult: 0.68, dustDecay: 0.00, desc: '全程稳定低摩擦，无视长距离衰减' },
  oil:      { id: 'oil',      name: '低粘竞速油', dragMult: 0.56, dustDecay: 0.32, desc: '起步极滑，长距离吸附赛道粉尘后滚阻上升' },
};

export function createDefaultUndercarriage() {
  return {
    polish: 0,      // 0..100 (0 = stock burred axle, 100 = 2000-grit mirror finish)
    lube: 'none',   // 'none' | 'graphite' | 'ptfe' | 'oil'
    wheels: [
      { toeDeg: 0, camberDeg: 0, liftMm: 0, treadWidth: 1.0, diameterScale: 1.0 },
      { toeDeg: 0, camberDeg: 0, liftMm: 0, treadWidth: 1.0, diameterScale: 1.0 },
      { toeDeg: 0, camberDeg: 0, liftMm: 0, treadWidth: 1.0, diameterScale: 1.0 },
      { toeDeg: 0, camberDeg: 0, liftMm: 0, treadWidth: 1.0, diameterScale: 1.0 },
    ],
  };
}

export function normalizeUndercarriage(uc) {
  const def = createDefaultUndercarriage();
  if (!uc || typeof uc !== 'object') return def;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, Number.isFinite(Number(v)) ? Number(v) : 0));
  const wheels = [0, 1, 2, 3].map((i) => {
    const src = Array.isArray(uc.wheels) && uc.wheels[i] ? uc.wheels[i] : def.wheels[i];
    const isFront = i < 2;
    return {
      toeDeg: isFront ? clamp(src.toeDeg, -3.5, 3.5) : 0,
      camberDeg: clamp(src.camberDeg, -12, 12),
      liftMm: isFront ? clamp(src.liftMm, 0, 2.5) : 0,
      treadWidth: clamp(src.treadWidth !== undefined ? src.treadWidth : 1.0, 0.55, 1.25),
      diameterScale: clamp(src.diameterScale !== undefined ? src.diameterScale : 1.0, 0.84, 1.12),
    };
  });
  return {
    polish: Math.round(clamp(uc.polish, 0, 100)),
    lube: LUBE_TYPES[uc.lube] ? uc.lube : 'none',
    wheels,
  };
}

// --- PHASE 3: Custom External Fabrication Hardpoints & Materials ---
export const EXTERNAL_HARDPOINTS = {
  front_lip: {
    id: 'front_lip', name: '前唇气动位', allowed: ['aero_blade'],
    pos: [1.66, 0.04, 0], side: 0, desc: '安装手掰前铲，压低车头防飞坡仰头',
  },
  rear_deck: {
    id: 'rear_deck', name: '车尾尾翼位', allowed: ['aero_blade'],
    pos: [-1.54, 0.36, 0], side: 0, desc: '安装弯折尾翼，增加后轮下压力与高速稳态',
  },
  side_l: {
    id: 'side_l', name: '左侧裙机构位', allowed: ['spring_paddle'],
    pos: [-0.08, 0.14, -0.78], side: -1, mirror: 'side_r',
    bayCells: (preload) => (preload >= 3 ? [[3, 0, 0], [4, 0, 0]] : [[3, 0, 0]]),
    desc: '自制左侧弹簧超车叶片（弹簧盒真实占用内舱边格）',
  },
  side_r: {
    id: 'side_r', name: '右侧裙机构位', allowed: ['spring_paddle'],
    pos: [-0.08, 0.14, 0.78], side: 1, mirror: 'side_l',
    bayCells: (preload) => (preload >= 3 ? [[3, 0, 4], [4, 0, 4]] : [[3, 0, 4]]),
    desc: '自制右侧弹簧超车叶片（弹簧盒真实占用内舱边格）',
  },
  roller_fl: {
    id: 'roller_fl', name: '左前导轮位', allowed: ['guide_roller'],
    pos: [1.46, 0.10, -0.76], side: -1, mirror: 'roller_fr',
    desc: '四驱车轴承导轮 / PTFE滑片，可调下倾角压车头过弯',
  },
  roller_fr: {
    id: 'roller_fr', name: '右前导轮位', allowed: ['guide_roller'],
    pos: [1.46, 0.10, 0.76], side: 1, mirror: 'roller_fl',
    desc: '四驱车轴承导轮 / PTFE滑片，可调下倾角压车头过弯',
  },
  roller_rl: {
    id: 'roller_rl', name: '左后导轮位', allowed: ['guide_roller'],
    pos: [-1.42, 0.12, -0.76], side: -1, mirror: 'roller_rr',
    desc: '后角护栏导轮，极低摩擦顺滑蹭墙过弯',
  },
  roller_rr: {
    id: 'roller_rr', name: '右后导轮位', allowed: ['guide_roller'],
    pos: [-1.42, 0.12, 0.76], side: 1, mirror: 'roller_rl',
    desc: '后角护栏导轮，极低摩擦顺滑蹭墙过弯',
  },
  under_mid: {
    id: 'under_mid', name: '底盘中置磁吸位', allowed: ['under_magnet'],
    pos: [0.02, -0.04, 0], side: 0, desc: '粘贴强力钕磁铁，在钢轨与加速区产生强劲吸轨下压力',
  },
  under_rear: {
    id: 'under_rear', name: '车尾底盘刹车位', allowed: ['slope_brake'],
    pos: [-1.36, -0.04, 0], side: 0, desc: '田宫四驱车坡道刹车海绵：平路零摩擦，陡坡仰头瞬间自动触地控速防飞出',
  },
};

export const EXTERNAL_MATERIALS = {
  pc:     { id: 'pc',     name: 'PC透明塑料片', gramsMult: 0.78, stiffness: 0.85, wallFric: 0.012, colorHex: 0xbae6fd },
  carbon: { id: 'carbon', name: '干碳纤维板',   gramsMult: 1.00, stiffness: 1.15, wallFric: 0.014, colorHex: 0x20252e },
  ptfe:   { id: 'ptfe',   name: 'PTFE特氟龙片', gramsMult: 0.92, stiffness: 0.92, wallFric: 0.0012, colorHex: 0xf1f5f9 },
  alu13:  { id: 'alu13',  name: '13mm铝轴承轮', gramsMult: 1.00, stiffness: 1.00, wallFric: 0.0010, colorHex: 0xdbe2ea },
  ring19: { id: 'ring19', name: '19mm轻塑环轮', gramsMult: 0.76, stiffness: 0.90, wallFric: 0.0018, colorHex: 0xf59e0b },
  mild:   { id: 'mild',   name: '蓝色软海绵',   gramsMult: 0.85, brakeMu: 0.42, colorHex: 0x3b82f6 },
  hard:   { id: 'hard',   name: '深灰硬海绵',   gramsMult: 1.00, brakeMu: 0.78, colorHex: 0x475569 },
};

export function createDefaultExternalForMount(mountId) {
  const hp = EXTERNAL_HARDPOINTS[mountId];
  if (!hp) return null;
  const type = hp.allowed[0];
  if (type === 'spring_paddle') {
    return {
      mountId, type: 'spring_paddle',
      material: 'pc',   // 'pc' | 'carbon' | 'ptfe'
      length: 0.58,     // 0.35..0.85
      angleDeg: 32,     // 18..52
      preload: 2,       // 1 (light, 1 bay cell) | 2 (med, 1 bay cell) | 3 (heavy, 2 bay cells!)
      trigger: 'draft', // 'draft' | 'contact' | 'timed'
    };
  }
  if (type === 'guide_roller') {
    return {
      mountId, type: 'guide_roller',
      material: 'alu13', // 'alu13' | 'ring19' | 'ptfe'
      downthrustDeg: mountId.startsWith('roller_f') ? 5.0 : 1.0, // -2..+10 deg
      offsetMm: 1.5,     // 0.5..3.0 mm
    };
  }
  if (type === 'aero_blade') {
    return {
      mountId, type: 'aero_blade',
      material: 'carbon', // 'pc' | 'carbon'
      aoaDeg: mountId === 'rear_deck' ? 16 : 10, // 0..35 deg
      span: mountId === 'rear_deck' ? 0.96 : 0.88, // 0.55..1.18
      chord: mountId === 'rear_deck' ? 0.34 : 0.26, // 0.18..0.48
    };
  }
  if (type === 'under_magnet') {
    return {
      mountId, type: 'under_magnet',
      material: 'carbon',
      gapMm: 2.0,   // 1.0..4.0 mm
      count: 2,     // 1..3 neodymium discs
    };
  }
  if (type === 'slope_brake') {
    return {
      mountId, type: 'slope_brake',
      material: 'mild', // 'mild' | 'hard'
      gapMm: 2.0,       // 1.0..3.5 mm
      width: 0.85,      // 0.5..1.1
    };
  }
  return null;
}

export function paddleArea(ext) {
  return (ext.height || .115)/.115 * (1+(ext.tip || 1))/2;
}
export function getExternalGrams(ext) {
  if (!ext) return 0;
  const mat = EXTERNAL_MATERIALS[ext.material] || EXTERNAL_MATERIALS.carbon;
  if (ext.type === 'spring_paddle') {
    return (1.6 + ext.length * 1.8 * paddleArea(ext) + ext.preload * 0.9) * mat.gramsMult;
  }
  if (ext.type === 'guide_roller') {
    return 2.4 * mat.gramsMult;
  }
  if (ext.type === 'aero_blade') {
    return (1.1 + ext.span * ext.chord * 4.8) * mat.gramsMult;
  }
  if (ext.type === 'under_magnet') {
    return 1.2 + (ext.count || 2) * 3.8;
  }
  if (ext.type === 'slope_brake') {
    return 1.4 + (ext.width || 0.8) * 1.1;
  }
  return 1.5;
}

/**
 * Returns internal bay cells consumed by external actuators (e.g. Spring Paddle internal spring housing!)
 */
export function springCells(ext) {
  const offset=Math.max(-1,Math.min(2,ext.station|0));
  return EXTERNAL_HARDPOINTS[ext.mountId].bayCells(ext.preload||2).map(([x,y,z])=>[x+offset,y,z]);
}

export function getReservedBayCellsFromExternals(externals) {
  const reserved = new Map(); // cellKey -> mountId
  if (!Array.isArray(externals)) return reserved;
  for (const ext of externals) {
    const hp = EXTERNAL_HARDPOINTS[ext.mountId];
    if (hp && typeof hp.bayCells === 'function') {
      const cells = springCells(ext);
      for (const [cx, cy, cz] of cells) {
        reserved.set(cellKey(cx, cy, cz), ext.mountId);
      }
    }
  }
  return reserved;
}

export function getPartSpan(type, rot = 0) {
  const spec = WORKBENCH_PARTS[type];
  if (!spec) return [1, 1, 1];
  const [dx, dy, dz] = spec.size;
  return (rot % 2 === 1) ? [dz, dy, dx] : [dx, dy, dz];
}

export function cellToLocalCenter(ix, iy, iz) {
  return {
    x: BAY_GRID.originX + ix * BAY_GRID.cellX,
    y: BAY_GRID.originY + iy * BAY_GRID.cellY,
    z: BAY_GRID.originZ + iz * BAY_GRID.cellZ,
  };
}

// Trim stock on three axes within its reserved mounting footprint.
export function cutDimensions(part) {
  return ['cutX','cutY','cutZ'].map(key=>part.type==='damper'||isStore(part.type) ? 1 :
    Math.max(.15,Math.min(1,Number(part[key])||1)));
}

export function partToLocalBox(part) {
  const [dx, dy, dz] = getPartSpan(part.type, part.rot || 0);
  const [sx,sy,sz]=cutDimensions(part);
  const cx = BAY_GRID.originX + (part.ix + (dx - 1) * 0.5) * BAY_GRID.cellX;
  const cy = BAY_GRID.originY + (part.iy + (dy - 1) * 0.5) * BAY_GRID.cellY;
  const cz = BAY_GRID.originZ + (part.iz + (dz - 1) * 0.5) * BAY_GRID.cellZ;
  return {
    x: cx + Math.max(-1,Math.min(1,Number(part.biasX)||0))*(1-sx)*dx*BAY_GRID.cellX*.45,
    y: cy - dy*BAY_GRID.cellY*.44*(1-sy),
    z: cz + Math.max(-1,Math.min(1,Number(part.biasZ)||0))*(1-sz)*dz*BAY_GRID.cellZ*.45,
    wx: sx * dx * BAY_GRID.cellX * 0.90,
    wy: sy * dy * BAY_GRID.cellY * 0.88,
    wz: sz * dz * BAY_GRID.cellZ * 0.90,
  };
}

export function getOccupiedCellsForPart(part) {
  const [dx, dy, dz] = getPartSpan(part.type, part.rot || 0);
  const cells = [];
  for (let x = 0; x < dx; x++) {
    for (let y = 0; y < dy; y++) {
      for (let z = 0; z < dz; z++) {
        cells.push([part.ix + x, part.iy + y, part.iz + z]);
      }
    }
  }
  return cells;
}

export function cellKey(ix, iy, iz) {
  return `${ix},${iy},${iz}`;
}

export function buildOccupancyMap(parts, ignoreId = null) {
  const map = new Map();
  for (const p of parts || []) {
    if (ignoreId !== null && p.id === ignoreId) continue;
    for (const [cx, cy, cz] of getOccupiedCellsForPart(p)) {
      map.set(cellKey(cx, cy, cz), p.id);
    }
  }
  return map;
}

export function canPlacePart(parts, candidate, ignoreId = null, externals = []) {
  if (!candidate || !WORKBENCH_PARTS[candidate.type]) {
    return { ok: false, reason: '未知零件' };
  }
  if(isStore(candidate.type)&&parts.some(p=>p.id!==ignoreId&&p.type===candidate.type))
    return {ok:false,reason:'同类储能器已安装，点它即可更改释放设置'};
  const occ = buildOccupancyMap(parts, ignoreId);
  const reserved = getReservedBayCellsFromExternals(externals);
  const cells = getOccupiedCellsForPart(candidate);
  for (const [cx, cy, cz] of cells) {
    if (!isBayCellValid(cx, cy, cz)) {
      const hitRoof = cy >= 1 && (cx === 0 || cx >= 7 || cz === 0 || cz === 4);
      return {
        ok: false,
        reason: hitRoof ? '车壳顶棚净空不足' : '与轮拱或底盘边界干涉',
      };
    }
    const k = cellKey(cx, cy, cz);
    if (reserved.has(k)) {
      return { ok: false, reason: '该格已被外挂弹簧盒占用，请先拆或调小弹簧' };
    }
    if (occ.has(k)) {
      return { ok: false, reason: '与已有内舱零件重叠' };
    }
  }
  return { ok: true, reason: '' };
}

export function canMountExternal(build, ext) {
  const hp = EXTERNAL_HARDPOINTS[ext?.mountId];
  if (!hp) return { ok: false, reason: '未知安装位' };
  if (!hp.allowed.includes(ext.type)) return { ok: false, reason: '该位置不支持此结构件' };
  if (typeof hp.bayCells === 'function') {
    const occ = buildOccupancyMap(build?.parts || []);
    const cells = springCells(ext);
    for (const [cx, cy, cz] of cells) {
      if (occ.has(cellKey(cx, cy, cz))) {
        return {
          ok: false,
          reason: `内舱边格 (${cx},${cz}) 已被配重占用，弹簧储能盒装不下！请先腾出该格`,
        };
      }
    }
  }
  return { ok: true, reason: '' };
}

export function getMirroredPart(part) {
  const [dx, dy, dz] = getPartSpan(part.type, part.rot || 0);
  const mirIz = (BAY_GRID.nz - dz) - part.iz;
  if (mirIz === part.iz) return null;
  return { ...part, iz: mirIz };
}

/**
 * Exact per-wheel rolling & spin-down physics derived from Phase 2 craftsmanship
 */
export function computeWheelCraftPhysics(uc, wheelIdx) {
  const u = normalizeUndercarriage(uc);
  const w = u.wheels[wheelIdx] || u.wheels[0];
  const lube = LUBE_TYPES[u.lube] || LUBE_TYPES.none;

  // Polish reduces microscopic axle burrs: 0% -> 1x stock friction, 100% -> 0.58x mirror chrome
  const polishMult = 1 - (u.polish / 100) * 0.42;
  // Optimal cant/camber ~2.5° keeps wheel hub off chassis wall (-18% scrub); >5° starts binding slightly
  const absCamb = Math.abs(w.camberDeg);
  const camberHubMult = absCamb <= 3.2
    ? 1.0 - (absCamb / 3.2) * 0.18
    : 0.82 + ((absCamb - 3.2) / 2.8) * 0.14;
  // Shaved narrower tread reduces contact hysteresis & aerodynamic wheel drag
  const treadRollMult = 0.74 + w.treadWidth * 0.26;
  // Rotational inertia scales as m * r^2 ~ treadWidth * diameterScale^4
  const rotInertiaMult = Math.max(0.35, w.treadWidth * Math.pow(w.diameterScale, 3.6));
  // Effective rolling resistance multiplier relative to stock wheel
  const rollDragMult = Math.max(0.26, polishMult * lube.dragMult * camberHubMult * treadRollMult + Math.abs(w.toeDeg)*.08);
  // Lateral grip scales with treadWidth & drops slightly at high camber
  const latGripMult = Math.max(0.45, (0.62 + w.treadWidth * 0.38) * (1.0 - Math.max(0, absCamb - 2.0) * 0.045));
  // Tire wear rate increases when shaved ultra-narrow
  const wearMult = Math.max(0.72, 1.38 - w.treadWidth * 0.38);
  // Wheel mass delta in grams (shaving 4 wheels can save up to ~4.5g!)
  const wheelDeltaGrams = (w.treadWidth * w.diameterScale * w.diameterScale - 1.0) * 2.2;
  // Predicted bench free-spin duration (seconds) when flicked at 1800 RPM!
  const freeSpinSec = Math.max(3.2, Math.min(28.0, (7.6 / rollDragMult) * (0.65 + 0.35 * Math.sqrt(rotInertiaMult))));

  return {
    isLifted: w.liftMm >= 0.85,
    liftUnits: (w.liftMm / 22.1), // convert 1:64 mm to game units
    toeRad: (w.toeDeg * Math.PI) / 180,
    camberRad: (w.camberDeg * Math.PI) / 180,
    treadWidth: w.treadWidth,
    diameterScale: w.diameterScale,
    rollDragMult,
    latGripMult,
    rotInertiaMult,
    wearMult,
    wheelDeltaGrams,
    freeSpinSec,
    dustDecay: lube.dustDecay,
  };
}

/**
 * Exact composite rigid-body, undercarriage & external fabrication physics calculation
 */
export function computeBuildPhysics(build, fit={x:1,z:1}) {
  const parts = Array.isArray(build?.parts) ? build.parts : [];
  const externals = Array.isArray(build?.externals) ? build.externals : [];
  const uc = normalizeUndercarriage(build?.undercarriage);
  const rulesMode = build?.rulesMode === 'sandbox' ? 'sandbox' : 'regulation';

  // Wheel craft delta mass & per-wheel summary
  const wheelCraft = [0, 1, 2, 3].map((i) => computeWheelCraftPhysics(uc, i));
  const wheelMassDeltaG = wheelCraft.reduce((s, w) => s + w.wheelDeltaGrams, 0);
  const groundedWheelCount = wheelCraft.filter((w) => !w.isLifted).length;
  const avgRollDragMult = wheelCraft.filter((w) => !w.isLifted).reduce((s, w) => s + w.rollDragMult, 0) / Math.max(1, groundedWheelCount);
  const avgRotInertiaMult = wheelCraft.reduce((s, w) => s + w.rotInertiaMult, 0) / 4;
  // Net front rail-riding bias (positive = steers gently right +Z, negative = steers gently left -Z)
  let railSteerDeg = 0;
  let frontGrounded = 0;
  for (let i = 0; i < 2; i++) {
    if (!wheelCraft[i].isLifted) {
      railSteerDeg -= WHEEL_SLOTS[i].side * uc.wheels[i].toeDeg;
      frontGrounded++;
    }
  }
  if (frontGrounded > 0) railSteerDeg /= frontGrounded;

  const baseG = Math.max(30.0, BASE_CAR_GRAMS + wheelMassDeltaG);
  const baseComX = -0.04;
  const baseComY = 0.15;
  const baseComZ = 0.0;
  let baseIx = baseG * (0.28 * 0.28 + 0.52 * 0.52) / 3;
  let baseIy = baseG * (1.28 * 1.28 + 0.52 * 0.52) / 3;
  let baseIz = baseG * (1.28 * 1.28 + 0.28 * 0.28) / 3;

  let addedGrams = 0;
  let externalGrams = 0;
  let dryIceInitialGrams = 0;
  let dryIceCount = 0;
  let damperCount = 0;
  let damperSliderGrams = 0;
  let occupiedCells = 0;

  let sumMX = baseG * baseComX;
  let sumMY = baseG * baseComY;
  let sumMZ = baseG * baseComZ;

  const resolvedParts = [];
  for (const p of parts) {
    const spec = WORKBENCH_PARTS[p.type];
    if (!spec) continue;
    const box = partToLocalBox(p);
    box.x*=fit.x; box.z*=fit.z; box.wx*=fit.x; box.wz*=fit.z;
    const [dx, dy, dz] = getPartSpan(p.type, p.rot || 0);
    occupiedCells += dx * dy * dz;
    const g = cutDimensions(p).reduce((g,v)=>g*v,spec.grams);
    addedGrams += g;
    sumMX += g * box.x;
    sumMY += g * box.y;
    sumMZ += g * box.z;

    if (p.type === 'dry_ice') {
      dryIceInitialGrams += g;
      dryIceCount++;
    } else if (p.type === 'damper') {
      damperCount++;
      damperSliderGrams += spec.sliderGrams || 7.0;
    }

    resolvedParts.push({
      id: p.id,
      type: p.type,
      grams: g,
      rapierMass: g * GRAMS_TO_RAPIER_MASS,
      x: box.x, y: box.y, z: box.z,
      wx: box.wx, wy: box.wy, wz: box.wz,
      meltSec: spec.meltSec || 0,
      sliderGrams: spec.sliderGrams || 0,
      sliderRapierMass: (spec.sliderGrams || 0) * GRAMS_TO_RAPIER_MASS,
      stroke: spec.stroke || 0,
    });
  }

  // Resolve Phase 3 External Fabricated Parts (real mass, real lever arm, real aero & wall physics!)
  const resolvedExternals = [];
  let totalRollerCount = 0;
  let paddleCount = 0;
  let magnetStrength = 0;
  let slopeBrakeSpec = null;

  const reservedBay = getReservedBayCellsFromExternals(externals);
  occupiedCells += reservedBay.size;

  for (const ext of externals) {
    const hp = EXTERNAL_HARDPOINTS[ext.mountId];
    if (!hp) continue;
    const g = getExternalGrams(ext);
    externalGrams += g;
    const [ex,ey,ez]=[(hp.pos[0]+(ext.type==='spring_paddle'?(ext.station|0)*BAY_GRID.cellX:0))*fit.x,hp.pos[1],hp.pos[2]*fit.z];
    sumMX += g * ex;
    sumMY += g * ey;
    sumMZ += g * ez;

    const mat = EXTERNAL_MATERIALS[ext.material] || EXTERNAL_MATERIALS.carbon;
    const item = {
      ...ext,
      grams: g,
      rapierMass: g * GRAMS_TO_RAPIER_MASS,
      x: ex, y: ey, z: ez,
      side: hp.side,
      wallFric: mat.wallFric || 0.012,
      stiffness: mat.stiffness || 1.0,
    };

    if (ext.type === 'spring_paddle') {
      paddleCount++;
      item.impulsePower = Math.sin(ext.angleDeg*Math.PI/180)/.53 * Math.sqrt(paddleArea(ext)) * (26 + ext.length * 42) * (0.65 + ext.preload * 0.28) * (mat.stiffness || 1.0);
    } else if (ext.type === 'guide_roller') {
      totalRollerCount++;
      item.downthrustTan = Math.tan(((ext.downthrustDeg || 0) * Math.PI) / 180);
    } else if (ext.type === 'under_magnet') {
      const gap = Math.max(1.0, ext.gapMm || 2.0);
      item.magPull = (ext.count || 2) * (46.0 / Math.pow(gap, 1.45));
      item.eddyDrag = gap <= 1.4 ? 0.0012 : 0.0003;
      magnetStrength += item.magPull;
    } else if (ext.type === 'slope_brake') {
      item.brakeMu = mat.brakeMu || 0.5;
      slopeBrakeSpec = item;
    }

    resolvedExternals.push(item);
  }

  for(const p of build?.sheets||[]){
    for(const mirrored of (p.mirror?[false,true]:[false])){
      const item=resolveSheet(p,mirrored);
      if(p.roller)totalRollerCount++;
      item.rapierMass=item.grams*GRAMS_TO_RAPIER_MASS;
      externalGrams+=item.grams;
      sumMX+=item.grams*item.x;sumMY+=item.grams*item.y;sumMZ+=item.grams*item.z;
      resolvedExternals.push(item);
    }
  }
  const totalGrams = baseG + addedGrams + externalGrams;
  const comX = sumMX / totalGrams;
  const comY = sumMY / totalGrams;
  const comZ = sumMZ / totalGrams;

  const bdx = baseComX - comX;
  const bdy = baseComY - comY;
  const bdz = baseComZ - comZ;
  let ix = baseIx + baseG * (bdy * bdy + bdz * bdz);
  let iy = baseIy + baseG * (bdx * bdx + bdz * bdz);
  let iz = baseIz + baseG * (bdx * bdx + bdy * bdy);

  for (const rp of resolvedParts) {
    const px = rp.x - comX, py = rp.y - comY, pz = rp.z - comZ;
    ix += rp.grams * ((rp.wy * rp.wy + rp.wz * rp.wz) / 12 + py * py + pz * pz);
    iy += rp.grams * ((rp.wx * rp.wx + rp.wz * rp.wz) / 12 + px * px + pz * pz);
    iz += rp.grams * ((rp.wx * rp.wx + rp.wy * rp.wy) / 12 + px * px + py * py);
  }
  for (const re of resolvedExternals) {
    const px = re.x - comX, py = re.y - comY, pz = re.z - comZ;
    ix += re.grams * (py * py + pz * pz);
    iy += re.grams * (px * px + pz * pz);
    iz += re.grams * (px * px + py * py);
  }

  const frontPct = Math.round(Math.max(10, Math.min(90, ((comX + 1.0) / 2.0) * 100)));
  const rearPct = 100 - frontPct;
  const rightPct = Math.round(Math.max(15, Math.min(85, ((comZ + 0.64) / 1.28) * 100)));
  const leftPct = 100 - rightPct;
  const comHeightMm = Math.max(3.0, (comY + 0.16) * 22.1);

  const kYaw = Math.sqrt(iy / Math.max(1, totalGrams));
  const yawStabilityPct = Math.round(Math.max(0, Math.min(100, ((kYaw - 0.56) / 0.42) * 100)));

  const overweightGrams = Math.max(0, totalGrams - REGULATION_MAX_GRAMS);
  const regulationPass = rulesMode === 'sandbox' || totalGrams <= REGULATION_MAX_GRAMS + 0.05;

  return {
    rulesMode,
    baseGrams: baseG,
    addedGrams,
    externalGrams,
    totalGrams,
    maxGrams: REGULATION_MAX_GRAMS,
    overweightGrams,
    regulationPass,
    rapierBallastMass: (addedGrams + externalGrams) * GRAMS_TO_RAPIER_MASS,
    rapierTotalMass: BASE_RAPIER_MASS + (addedGrams + externalGrams) * GRAMS_TO_RAPIER_MASS,
    com: { x: comX, y: comY, z: comZ },
    frontPct, rearPct, leftPct, rightPct, comHeightMm,
    inertia: { ix, iy, iz, kYaw, yawStabilityPct },
    damperCount, damperSliderGrams,
    dryIceCount, dryIceInitialGrams,
    occupiedCells,
    totalValidCells: TOTAL_VALID_BAY_CELLS,
    fillPct: Math.round((occupiedCells / TOTAL_VALID_BAY_CELLS) * 100),
    undercarriage: uc,
    wheelCraft,
    groundedWheelCount,
    avgRollDragMult,
    avgRotInertiaMult,
    railSteerDeg,
    totalRollerCount,
    paddleCount,
    magnetStrength,
    slopeBrakeSpec,
    resolvedParts,
    resolvedExternals,
  };
}

let _uidSeq = 1;
export function nextPartId() {
  return `p_${Date.now().toString(36)}_${(_uidSeq++).toString(36)}`;
}

export function cloneWorkbenchBuild(build) {
  if (!build) return null;
  const sheets=copySheets(build.sheets)||[];
  return {
    version: 2,
    rulesMode: build.rulesMode === 'sandbox' ? 'sandbox' : 'regulation',
    presetName: build.presetName || '自定义改装',
    parts: Array.isArray(build.parts)
      ? build.parts.map((p) => ({
          id: p.id || nextPartId(),
          type: p.type,...settings(p),
          ix: p.ix | 0,
          iy: p.iy | 0,
          iz: p.iz | 0,
          biasX:p.biasX,biasZ:p.biasZ,
          cutX:p.cutX,cutY:p.cutY,cutZ:p.cutZ,
          rot: (p.rot | 0) & 1,
        }))
      : [],
    shellCut:readShellCut(build.shellCut),shellCuts:readSurfaceCuts(build.shellCuts),
    undercarriage: normalizeUndercarriage(build.undercarriage),
    sheets,links:copyLinks(build.links,sheets)||[],
    externals: Array.isArray(build.externals)
      ? build.externals.map((e) => ({ ...e }))
      : [],
  };
}

export function hasCustomWorkbenchBuild(build) {
  if (!build) return false;
  if (build.sheets?.length) return true;
  if (Array.isArray(build.parts) && build.parts.length > 0) return true;
  if (Array.isArray(build.externals) && build.externals.length > 0) return true;
  if (build.undercarriage) {
    const u = normalizeUndercarriage(build.undercarriage);
    if (u.polish > 0 || u.lube !== 'none') return true;
    if (u.wheels.some((w) => Math.abs(w.toeDeg) > 0.0001 || Math.abs(w.camberDeg) > 0.0001 || w.liftMm > 0.0001 || Math.abs(w.treadWidth - 1) > 0.0001 || Math.abs(w.diameterScale - 1) > 0.0001)) {
      return true;
    }
  }
  return false;
}

// --- Curated Championship Presets Across All 3 Phases (all <= 115.0g!) ---
export const WORKBENCH_PRESETS = {
  stock_light: {
    id: 'stock_light',
    name: '原厂轻量底盘',
    desc: '空舱 38g 未抛光原厂车，从零开始手工打磨',
    rulesMode: 'regulation',
    parts: [],
    undercarriage: createDefaultUndercarriage(),
    externals: [],
  },
  rail_rider_3w: {
    id: 'rail_rider_3w',
    name: '三轮贴轨极速神车',
    desc: 'Pinewood Derby 终极流派：左前抬轮三轮减阻 + 右前 1.8° 贴轨 + 2000目镜面石墨 + 刀锋削胎 + 后置钨块',
    rulesMode: 'regulation',
    parts: [
      { id: 'rr1', type: 'tungsten', ix: 1, iy: 0, iz: 1, rot: 0 },
      { id: 'rr2', type: 'tungsten', ix: 1, iy: 0, iz: 3, rot: 0 },
      { id: 'rr3', type: 'tungsten', ix: 2, iy: 0, iz: 1, rot: 0 },
      { id: 'rr4', type: 'tungsten', ix: 2, iy: 0, iz: 3, rot: 0 },
      { id: 'rr5', type: 'tungsten', ix: 2, iy: 0, iz: 2, rot: 0 },
      { id: 'rr6', type: 'brass', ix: 4, iy: 0, iz: 2, rot: 0 },
    ],
    undercarriage: {
      polish: 100,
      lube: 'graphite',
      wheels: [
        { toeDeg: 0,   camberDeg: 0,    liftMm: 1.6, treadWidth: 0.60, diameterScale: 0.90 },
        { toeDeg: 1.8, camberDeg: 2.5,  liftMm: 0.0, treadWidth: 0.65, diameterScale: 0.92 },
        { toeDeg: 0,   camberDeg: -2.8, liftMm: 0.0, treadWidth: 0.65, diameterScale: 0.92 },
        { toeDeg: 0,   camberDeg: 2.8,  liftMm: 0.0, treadWidth: 0.65, diameterScale: 0.92 },
      ],
    },
    externals: [
      { mountId: 'roller_fr', type: 'guide_roller', material: 'ptfe', downthrustDeg: 3.5, offsetMm: 1.2 },
    ],
  },
  damper_mini4wd: {
    id: 'damper_mini4wd',
    name: '四驱导轮制震飞坡王',
    desc: '田宫四驱实战流：双提灯制震块 + 四角铝轴承下倾导轮 + 坡道刹车海绵 + 碳纤尾翼',
    rulesMode: 'regulation',
    parts: [
      { id: 'dm1', type: 'damper', ix: 2, iy: 0, iz: 2, rot: 0 },
      { id: 'dm2', type: 'damper', ix: 5, iy: 0, iz: 2, rot: 0 },
      { id: 'dm3', type: 'lead', ix: 2, iy: 0, iz: 1, rot: 0 },
      { id: 'dm4', type: 'lead', ix: 2, iy: 0, iz: 3, rot: 0 },
      { id: 'dm5', type: 'brass', ix: 4, iy: 0, iz: 1, rot: 0 },
      { id: 'dm6', type: 'brass', ix: 4, iy: 0, iz: 3, rot: 0 },
    ],
    undercarriage: {
      polish: 95,
      lube: 'ptfe',
      wheels: [
        { toeDeg: 0, camberDeg: -2.2, liftMm: 0, treadWidth: 0.92, diameterScale: 0.96 },
        { toeDeg: 0, camberDeg:  2.2, liftMm: 0, treadWidth: 0.92, diameterScale: 0.96 },
        { toeDeg: 0, camberDeg: -2.4, liftMm: 0, treadWidth: 0.98, diameterScale: 0.96 },
        { toeDeg: 0, camberDeg:  2.4, liftMm: 0, treadWidth: 0.98, diameterScale: 0.96 },
      ],
    },
    externals: [
      { mountId: 'roller_fl', type: 'guide_roller', material: 'alu13', downthrustDeg: 6.5, offsetMm: 1.6 },
      { mountId: 'roller_fr', type: 'guide_roller', material: 'alu13', downthrustDeg: 6.5, offsetMm: 1.6 },
      { mountId: 'roller_rl', type: 'guide_roller', material: 'ring19', downthrustDeg: 1.5, offsetMm: 1.4 },
      { mountId: 'roller_rr', type: 'guide_roller', material: 'ring19', downthrustDeg: 1.5, offsetMm: 1.4 },
      { mountId: 'rear_deck', type: 'aero_blade', material: 'carbon', aoaDeg: 14, span: 0.96, chord: 0.30 },
      { mountId: 'under_rear', type: 'slope_brake', material: 'mild', gapMm: 2.0, width: 0.85 },
    ],
  },
  paddle_assassin: {
    id: 'paddle_assassin',
    name: '弹簧超车门弯道刺客',
    desc: '腾出侧舱空间装入双侧碳纤强力弹簧超车叶片 + 钕磁铁吸轨 + 手掰前铲与尾翼',
    rulesMode: 'regulation',
    parts: [
      { id: 'pa1', type: 'tungsten', ix: 2, iy: 0, iz: 1, rot: 0 },
      { id: 'pa2', type: 'tungsten', ix: 2, iy: 0, iz: 3, rot: 0 },
      { id: 'pa3', type: 'tungsten', ix: 4, iy: 0, iz: 2, rot: 0 },
      { id: 'pa4', type: 'damper', ix: 3, iy: 0, iz: 2, rot: 0 },
    ],
    undercarriage: {
      polish: 90,
      lube: 'graphite',
      wheels: [
        { toeDeg: 0, camberDeg: -2.0, liftMm: 0, treadWidth: 1.05, diameterScale: 0.98 },
        { toeDeg: 0, camberDeg:  2.0, liftMm: 0, treadWidth: 1.05, diameterScale: 0.98 },
        { toeDeg: 0, camberDeg: -2.4, liftMm: 0, treadWidth: 1.10, diameterScale: 1.00 },
        { toeDeg: 0, camberDeg:  2.4, liftMm: 0, treadWidth: 1.10, diameterScale: 1.00 },
      ],
    },
    externals: [
      { mountId: 'side_l', type: 'spring_paddle', material: 'carbon', length: 0.64, angleDeg: 34, preload: 2, trigger: 'draft' },
      { mountId: 'side_r', type: 'spring_paddle', material: 'carbon', length: 0.64, angleDeg: 34, preload: 2, trigger: 'draft' },
      { mountId: 'front_lip', type: 'aero_blade', material: 'pc', aoaDeg: 12, span: 0.90, chord: 0.26 },
      { mountId: 'rear_deck', type: 'aero_blade', material: 'carbon', aoaDeg: 18, span: 1.00, chord: 0.34 },
      { mountId: 'under_mid', type: 'under_magnet', material: 'carbon', gapMm: 1.8, count: 2 },
    ],
  },
  dry_ice_launch: {
    id: 'dry_ice_launch',
    name: '干冰弹射轻量化',
    desc: '双干冰块 36g 爆发起步势能，6.5 秒升华后化身低重心镜面石墨轻装战车',
    rulesMode: 'regulation',
    parts: [
      { id: 'di1', type: 'dry_ice', ix: 1, iy: 0, iz: 1, rot: 0 },
      { id: 'di2', type: 'dry_ice', ix: 1, iy: 0, iz: 3, rot: 0 },
      { id: 'di3', type: 'damper', ix: 3, iy: 0, iz: 2, rot: 0 },
      { id: 'di4', type: 'tungsten', ix: 4, iy: 0, iz: 1, rot: 0 },
      { id: 'di5', type: 'tungsten', ix: 4, iy: 0, iz: 3, rot: 0 },
    ],
    undercarriage: {
      polish: 100,
      lube: 'oil',
      wheels: [
        { toeDeg: 0, camberDeg: -2.4, liftMm: 0, treadWidth: 0.72, diameterScale: 0.90 },
        { toeDeg: 0, camberDeg:  2.4, liftMm: 0, treadWidth: 0.72, diameterScale: 0.90 },
        { toeDeg: 0, camberDeg: -2.4, liftMm: 0, treadWidth: 0.76, diameterScale: 0.90 },
        { toeDeg: 0, camberDeg:  2.4, liftMm: 0, treadWidth: 0.76, diameterScale: 0.90 },
      ],
    },
    externals: [],
  },
};

export function encodeBlueprint(build) {
  if (!build) return '';
  const u = normalizeUndercarriage(build.undercarriage);
  const compact = {
    v: 2,
    r: build.rulesMode === 'sandbox' ? 1 : 0,
    p: (build.parts || []).map((x) => [x.type, x.ix, x.iy, x.iz, x.rot || 0,...cutDimensions(x),x.biasX||0,x.biasZ||0,...(isStore(x.type)?[settings(x).release,settings(x).target]:[])]),
    u: [u.polish, u.lube, u.wheels.map((w) => [w.toeDeg, w.camberDeg, w.liftMm, w.treadWidth, w.diameterScale])],
    f: build.sheets || [],j:build.links||[],c:readShellCut(build.shellCut),cs:readSurfaceCuts(build.shellCuts),
    e: (build.externals || []).map((x) => ({ ...x })),
  };
  try {
    return 'GL2-' + btoa(JSON.stringify(compact));
  } catch {
    return '';
  }
}

export function decodeBlueprint(code) {
  if (!code || typeof code !== 'string') return null;
  const trimmed = code.trim();
  const payload = trimmed.startsWith('GL2-') || trimmed.startsWith('GL1-') ? trimmed.slice(4) : trimmed;
  try {
    const obj = JSON.parse(atob(payload));
    if (!obj || !Array.isArray(obj.p)) return null;
    const sheets=copySheets(obj.f);
    if(!sheets)return null;
    const links=copyLinks(obj.j,sheets);
    if(!links)return null;
    const externals = [];
    if (Array.isArray(obj.e)) {
      for (const ex of obj.e) {
        if (ex && EXTERNAL_HARDPOINTS[ex.mountId]) externals.push({ ...ex });
      }
    }
    const parts = [];
    for (const item of obj.p) {
      if (!Array.isArray(item) || item.length < 4) continue;
      const cand = {
        id: nextPartId(),
        type: String(item[0]),...settings({type:item[0],release:item[10],target:item[11]}),
        ix: Number(item[1]) | 0,
        iy: Number(item[2]) | 0,
        iz: Number(item[3]) | 0,
        biasX:item[8],biasZ:item[9],
        cutX:item[5],cutY:item[6],cutZ:item[7],
        rot: (Number(item[4]) || 0) & 1,
      };
      if (canPlacePart(parts, cand, null, externals).ok) parts.push(cand);
    }
    let uc = createDefaultUndercarriage();
    if (Array.isArray(obj.u) && obj.u.length >= 3) {
      uc = normalizeUndercarriage({
        polish: obj.u[0],
        lube: obj.u[1],
        wheels: (obj.u[2] || []).map((arr) => ({
          toeDeg: arr[0], camberDeg: arr[1], liftMm: arr[2], treadWidth: arr[3], diameterScale: arr[4],
        })),
      });
    }
    return {
      version: 2,
      rulesMode: obj.r === 1 ? 'sandbox' : 'regulation',
      presetName: '导入蓝图',
      shellCut:readShellCut(obj.c),shellCuts:readSurfaceCuts(obj.cs),
      parts,
      undercarriage: uc,
      sheets,links,
      externals,
    };
  } catch {
    return null;
  }
}
