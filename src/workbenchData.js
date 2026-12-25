/**
 * Engineering Workbench — Physical Chassis Bay, Material Catalog & Exact Composite Physics
 * Shared by the 3D Engineering Workbench UI (src/workbench.js), Rapier car builder (src/car.js),
 * and main orchestration (src/main.js). Zero Three.js or DOM dependencies!
 */

export const BASE_CAR_GRAMS = 38.0;
export const REGULATION_MAX_GRAMS = 115.0;
export const GRAMS_TO_RAPIER_MASS = 0.14; // +77g (115g reg max) -> +10.78 Rapier ballast mass
export const BASE_RAPIER_MASS = 4.4;      // mainCol (3.6) + cabinCol (0.8)

// Internal 3D Chassis Bay Grid mapped directly into car-local space:
// Car length along +X (rear -> front) is ~3.44 (-1.72..+1.72), width along +Z (left -> right) is ~1.56 (-0.78..+0.78)
export const BAY_GRID = {
  nx: 9,        // ix: 0 (rear) .. 8 (front)
  ny: 2,        // iy: 0 (floor deck), 1 (upper cabin deck)
  nz: 5,        // iz: 0 (left) .. 4 (right)
  cellX: 0.275, // ~6.1 mm real 1:64 scale
  cellY: 0.145, // ~3.2 mm vertical clearance per layer
  cellZ: 0.255, // ~5.6 mm real 1:64 scale
  originX: -1.10,
  originY: 0.085,
  originZ: -0.51,
};

/**
 * Physical chassis cavity mask — carves out real front/rear wheel wells
 * and aerodynamic nose/tail roofline taper so parts obey genuine internal volume!
 */
export function isBayCellValid(ix, iy, iz) {
  if (ix < 0 || ix >= BAY_GRID.nx || iy < 0 || iy >= BAY_GRID.ny || iz < 0 || iz >= BAY_GRID.nz) {
    return false;
  }
  // Rear wheel wells (ix 0..1 on far left/right)
  if ((ix === 0 || ix === 1) && (iz === 0 || iz === 4)) return false;
  // Front wheel wells (ix 7..8 on far left/right)
  if ((ix === 7 || ix === 8) && (iz === 0 || iz === 4)) return false;
  // Upper deck (iy = 1) only fits under the cockpit / mid-engine greenhouse canopy
  if (iy === 1) {
    if (ix === 0 || ix >= 7) return false; // low rear deck & sloped front hood
    if (iz === 0 || iz === 4) return false; // outer fenders taper down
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

/**
 * Real-world diecast / Pinewood Derby / Tamiya Mini 4WD internal components
 */
export const WORKBENCH_PARTS = {
  tungsten: {
    id: 'tungsten',
    name: '钨合金块',
    en: 'Tungsten',
    densityLabel: '19.3 g/cm³',
    grams: 14.0,
    size: [1, 1, 1], // [dx, dy, dz]
    rotatable: false,
    colorHex: 0x3b404c,
    accentCss: '#4b5263',
    metalness: 0.88,
    roughness: 0.24,
    tagline: '极致高密度，1 格塞入 14g，省空间拉重心利器',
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
    tagline: '低趴双格长条，延展底盘转动惯量稳控弯道',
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
    tagline: '6g 精细克重微调，贴近 115g 检录红线精准配平',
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
    tagline: '起步 18g 暴力增势能，6.5 秒升华后自动减重',
  },
  damper: {
    id: 'damper',
    name: '活动制震块',
    en: 'Mass Damper',
    densityLabel: '双层行程',
    grams: 9.5,
    sliderGrams: 7.0,
    stroke: 0.088,
    size: [1, 2, 1], // Requires BOTH floor & upper cabin clearance!
    rotatable: false,
    colorHex: 0xd9a841,
    accentCss: '#d97706',
    metalness: 0.88,
    roughness: 0.18,
    tagline: '需 2 层净空；飞坡落地反相惯性吸震，扼杀二次弹跳',
  },
};

export const WORKBENCH_PART_ORDER = ['tungsten', 'lead', 'brass', 'dry_ice', 'damper'];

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

export function partToLocalBox(part) {
  const [dx, dy, dz] = getPartSpan(part.type, part.rot || 0);
  const cx = BAY_GRID.originX + (part.ix + (dx - 1) * 0.5) * BAY_GRID.cellX;
  const cy = BAY_GRID.originY + (part.iy + (dy - 1) * 0.5) * BAY_GRID.cellY;
  const cz = BAY_GRID.originZ + (part.iz + (dz - 1) * 0.5) * BAY_GRID.cellZ;
  return {
    x: cx,
    y: cy,
    z: cz,
    wx: dx * BAY_GRID.cellX * 0.90,
    wy: dy * BAY_GRID.cellY * 0.88,
    wz: dz * BAY_GRID.cellZ * 0.90,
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

/**
 * Validates whether a part can physically fit at (ix, iy, iz, rot) without colliding
 * with other parts, wheel wells, or protruding outside the body shell.
 */
export function canPlacePart(parts, candidate, ignoreId = null) {
  if (!candidate || !WORKBENCH_PARTS[candidate.type]) {
    return { ok: false, reason: '未知零件' };
  }
  const occ = buildOccupancyMap(parts, ignoreId);
  const cells = getOccupiedCellsForPart(candidate);
  for (const [cx, cy, cz] of cells) {
    if (!isBayCellValid(cx, cy, cz)) {
      const hitRoof = cy >= 1 && (cx === 0 || cx >= 7 || cz === 0 || cz === 4);
      return {
        ok: false,
        reason: hitRoof ? '车壳顶棚净空不足' : '与轮拱或底盘边界干涉',
      };
    }
    if (occ.has(cellKey(cx, cy, cz))) {
      return { ok: false, reason: '与已有内舱零件重叠' };
    }
  }
  return { ok: true, reason: '' };
}

/**
 * Computes the mirrored Z coordinate for left-right symmetrical placement
 */
export function getMirroredPart(part) {
  const [dx, dy, dz] = getPartSpan(part.type, part.rot || 0);
  const mirIz = (BAY_GRID.nz - dz) - part.iz;
  if (mirIz === part.iz) return null; // Centered part already symmetric
  return { ...part, iz: mirIz };
}

/**
 * Exact composite rigid-body physics calculation from real 3D placed parts:
 * - Total mass (grams & Rapier units)
 * - Exact 3D Center of Mass (local car frame)
 * - Exact 3-axis Moment of Inertia (Ix roll, Iy yaw, Iz pitch) via parallel-axis theorem
 * - Mass Damper & Dry Ice specifications
 * - Regulation Inspection compliance
 */
export function computeBuildPhysics(build) {
  const parts = Array.isArray(build?.parts) ? build.parts : [];
  const rulesMode = build?.rulesMode === 'sandbox' ? 'sandbox' : 'regulation';

  // Base empty car body center & inertia approximation (in grams & game units)
  const baseG = BASE_CAR_GRAMS;
  const baseComX = -0.04;
  const baseComY = 0.15;
  const baseComZ = 0.0;
  // Base body inertia around its own CoM (in gram * unit^2)
  let baseIx = baseG * (0.28 * 0.28 + 0.52 * 0.52) / 3;
  let baseIy = baseG * (1.28 * 1.28 + 0.52 * 0.52) / 3;
  let baseIz = baseG * (1.28 * 1.28 + 0.28 * 0.28) / 3;

  let addedGrams = 0;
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
    const [dx, dy, dz] = getPartSpan(p.type, p.rot || 0);
    occupiedCells += dx * dy * dz;
    const g = spec.grams;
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
      x: box.x,
      y: box.y,
      z: box.z,
      wx: box.wx,
      wy: box.wy,
      wz: box.wz,
      meltSec: spec.meltSec || 0,
      sliderGrams: spec.sliderGrams || 0,
      sliderRapierMass: (spec.sliderGrams || 0) * GRAMS_TO_RAPIER_MASS,
      stroke: spec.stroke || 0,
    });
  }

  const totalGrams = baseG + addedGrams;
  const comX = sumMX / totalGrams;
  const comY = sumMY / totalGrams;
  const comZ = sumMZ / totalGrams;

  // Parallel-axis theorem for composite principal moments of inertia around composite CoM
  const bdx = baseComX - comX;
  const bdy = baseComY - comY;
  const bdz = baseComZ - comZ;
  let ix = baseIx + baseG * (bdy * bdy + bdz * bdz);
  let iy = baseIy + baseG * (bdx * bdx + bdz * bdz);
  let iz = baseIz + baseG * (bdx * bdx + bdy * bdy);

  for (const rp of resolvedParts) {
    const px = rp.x - comX;
    const py = rp.y - comY;
    const pz = rp.z - comZ;
    const ownIx = rp.grams * (rp.wy * rp.wy + rp.wz * rp.wz) / 12;
    const ownIy = rp.grams * (rp.wx * rp.wx + rp.wz * rp.wz) / 12;
    const ownIz = rp.grams * (rp.wx * rp.wx + rp.wy * rp.wy) / 12;
    ix += ownIx + rp.grams * (py * py + pz * pz);
    iy += ownIy + rp.grams * (px * px + pz * pz);
    iz += ownIz + rp.grams * (px * px + py * py);
  }

  // Wheelbase is ~2.00 game units (rear axle -1.00, front axle +1.00), track width ~1.28 (-0.64..+0.64)
  const frontPct = Math.round(Math.max(10, Math.min(90, ((comX + 1.0) / 2.0) * 100)));
  const rearPct = 100 - frontPct;
  const rightPct = Math.round(Math.max(15, Math.min(85, ((comZ + 0.64) / 1.28) * 100)));
  const leftPct = 100 - rightPct;

  // Real 1:64 scale CoM height in mm (1 game unit ≈ 22.1 mm; ground contact is ~ -0.16 relative to chassis center)
  const comHeightMm = Math.max(3.0, (comY + 0.16) * 22.1);

  // Normalized Yaw Gyration Radius (k_yaw = sqrt(Iy / m)): low = agile quick turn-in, high = straight-line rock stability
  const kYaw = Math.sqrt(iy / Math.max(1, totalGrams));
  const yawStabilityPct = Math.round(Math.max(0, Math.min(100, ((kYaw - 0.56) / 0.42) * 100)));

  const overweightGrams = Math.max(0, totalGrams - REGULATION_MAX_GRAMS);
  const regulationPass = rulesMode === 'sandbox' || totalGrams <= REGULATION_MAX_GRAMS + 0.05;

  return {
    rulesMode,
    baseGrams: baseG,
    addedGrams,
    totalGrams,
    maxGrams: REGULATION_MAX_GRAMS,
    overweightGrams,
    regulationPass,
    rapierBallastMass: addedGrams * GRAMS_TO_RAPIER_MASS,
    rapierTotalMass: BASE_RAPIER_MASS + addedGrams * GRAMS_TO_RAPIER_MASS,
    com: { x: comX, y: comY, z: comZ },
    frontPct,
    rearPct,
    leftPct,
    rightPct,
    comHeightMm,
    inertia: { ix, iy, iz, kYaw, yawStabilityPct },
    damperCount,
    damperSliderGrams,
    dryIceCount,
    dryIceInitialGrams,
    occupiedCells,
    totalValidCells: TOTAL_VALID_BAY_CELLS,
    fillPct: Math.round((occupiedCells / TOTAL_VALID_BAY_CELLS) * 100),
    resolvedParts,
  };
}

let _uidSeq = 1;
export function nextPartId() {
  return `p_${Date.now().toString(36)}_${(_uidSeq++).toString(36)}`;
}

export function cloneWorkbenchBuild(build) {
  if (!build || !Array.isArray(build.parts)) return null;
  return {
    version: 1,
    rulesMode: build.rulesMode === 'sandbox' ? 'sandbox' : 'regulation',
    presetName: build.presetName || '自定义改装',
    parts: build.parts.map((p) => ({
      id: p.id || nextPartId(),
      type: p.type,
      ix: p.ix | 0,
      iy: p.iy | 0,
      iz: p.iz | 0,
      rot: (p.rot | 0) & 1,
    })),
  };
}

/**
 * Curated real-world Hot Wheels / Pinewood Derby / Mini 4WD engineering presets
 */
export const WORKBENCH_PRESETS = {
  stock_light: {
    id: 'stock_light',
    name: '原厂轻量底盘',
    desc: '空舱 38g 基准车，方便从零手工装填',
    rulesMode: 'regulation',
    parts: [],
  },
  rear_tungsten: {
    id: 'rear_tungsten',
    name: '后置钨块极速流',
    desc: 'Pinewood Derby 冠军思路：后轴集中 4 块钨合金 + 2 块黄铜，114g 贴线满载高势能',
    rulesMode: 'regulation',
    parts: [
      { id: 'rt1', type: 'tungsten', ix: 1, iy: 0, iz: 1, rot: 0 },
      { id: 'rt2', type: 'tungsten', ix: 1, iy: 0, iz: 3, rot: 0 },
      { id: 'rt3', type: 'tungsten', ix: 2, iy: 0, iz: 1, rot: 0 },
      { id: 'rt4', type: 'tungsten', ix: 2, iy: 0, iz: 3, rot: 0 },
      { id: 'rt5', type: 'tungsten', ix: 2, iy: 0, iz: 2, rot: 0 },
      { id: 'rt6', type: 'brass', ix: 4, iy: 0, iz: 2, rot: 0 },
    ],
  },
  damper_jump: {
    id: 'damper_jump',
    name: '四驱制震飞坡流',
    desc: '双提灯制震块扼杀飞坡二次弹跳 + 铅条钨块精准压线配平，总重 115.0g',
    rulesMode: 'regulation',
    parts: [
      { id: 'dj1', type: 'damper', ix: 2, iy: 0, iz: 2, rot: 0 },
      { id: 'dj2', type: 'damper', ix: 5, iy: 0, iz: 2, rot: 0 },
      { id: 'dj3', type: 'lead', ix: 2, iy: 0, iz: 1, rot: 0 },
      { id: 'dj4', type: 'lead', ix: 2, iy: 0, iz: 3, rot: 0 },
      { id: 'dj5', type: 'tungsten', ix: 4, iy: 0, iz: 2, rot: 0 },
      { id: 'dj6', type: 'brass', ix: 4, iy: 0, iz: 1, rot: 0 },
      { id: 'dj7', type: 'brass', ix: 4, iy: 0, iz: 3, rot: 0 },
    ],
  },
  dry_ice_launch: {
    id: 'dry_ice_launch',
    name: '干冰弹射轻量化',
    desc: '双干冰块 36g 爆发起步势能，6.5 秒升华后化身低重心灵巧战车',
    rulesMode: 'regulation',
    parts: [
      { id: 'di1', type: 'dry_ice', ix: 1, iy: 0, iz: 1, rot: 0 },
      { id: 'di2', type: 'dry_ice', ix: 1, iy: 0, iz: 3, rot: 0 },
      { id: 'di3', type: 'damper', ix: 3, iy: 0, iz: 2, rot: 0 },
      { id: 'di4', type: 'tungsten', ix: 4, iy: 0, iz: 1, rot: 0 },
      { id: 'di5', type: 'tungsten', ix: 4, iy: 0, iz: 3, rot: 0 },
    ],
  },
};

export function encodeBlueprint(build) {
  if (!build) return '';
  const compact = {
    v: 1,
    r: build.rulesMode === 'sandbox' ? 1 : 0,
    p: (build.parts || []).map((x) => [x.type, x.ix, x.iy, x.iz, x.rot || 0]),
  };
  try {
    return 'GL1-' + btoa(JSON.stringify(compact));
  } catch {
    return '';
  }
}

export function decodeBlueprint(code) {
  if (!code || typeof code !== 'string') return null;
  const trimmed = code.trim();
  const payload = trimmed.startsWith('GL1-') ? trimmed.slice(4) : trimmed;
  try {
    const obj = JSON.parse(atob(payload));
    if (!obj || !Array.isArray(obj.p)) return null;
    const parts = [];
    for (const item of obj.p) {
      if (!Array.isArray(item) || item.length < 4) continue;
      const cand = {
        id: nextPartId(),
        type: String(item[0]),
        ix: Number(item[1]) | 0,
        iy: Number(item[2]) | 0,
        iz: Number(item[3]) | 0,
        rot: (Number(item[4]) || 0) & 1,
      };
      if (canPlacePart(parts, cand).ok) parts.push(cand);
    }
    return {
      version: 1,
      rulesMode: obj.r === 1 ? 'sandbox' : 'regulation',
      presetName: '导入蓝图',
      parts,
    };
  } catch {
    return null;
  }
}
