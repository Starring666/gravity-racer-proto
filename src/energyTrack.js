import * as THREE from 'three';

export const ENERGY_SPLIT = 40;
export const ENERGY_MERGE = 148;
export const ENERGY_FINISH = 200;

function transition(x, start, end) {
  const t = THREE.MathUtils.clamp((x - start) / (end - start), 0, 1);
  return t * t * t * (10 + t * (-15 + t * 6));
}

// Progress is measured along the shared straight so both lanes use the same
// timing gates, even though their actual path lengths differ.
export function energyPoints(count, step, lane, halfWidth) {
  function point(x) {
    const low = lane === 'low';
    const y = 31 - 11 * transition(x, 0, ENERGY_SPLIT)
      - (low ? 10 * transition(x, 43, 91)
        : 2 * transition(x, 43, 75) + 8 * transition(x, 85, ENERGY_MERGE));
    const offset = low
      ? 7 * (transition(x, 65, 89) - transition(x, 91, 137))
      : 4 * (transition(x, ENERGY_SPLIT, 77) - transition(x, 85, ENERGY_MERGE));
    const z = lane ? (low ? -1 : 1) * (halfWidth + offset) : 0;
    return new THREE.Vector3(x, y, z);
  }

  return Array.from({ length: count + 1 }, (_, i) => {
    const s = i * step;
    // Keep the tangent straight through the merge. The lane frame changes
    // origin here, but both lane decks meet the same exit deck.
    const atMerge = Math.abs(s - ENERGY_MERGE) < step;
    const T = atMerge ? new THREE.Vector3(1, 0, 0)
      : point(s + .02).sub(point(s - .02)).normalize();
    const R = new THREE.Vector3(-T.z, 0, T.x).normalize();
    const U = new THREE.Vector3().crossVectors(R, T);
    return {
      s, pos: point(s), T, R, U, yaw: Math.atan2(T.z, T.x),
      slope: T.y, bank: 0, curvature: 0, isGap: false,
      widthMult: lane ? 1 : 2 + .18 / (halfWidth - .18),
    };
  });
}
