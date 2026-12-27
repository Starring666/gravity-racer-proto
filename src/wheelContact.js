// Regularized Coulomb friction. No force without load or relative motion.
// The low-speed branch approaches zero continuously instead of chattering.
export function resistSlip(speed, limit, stopRate) {
  return -Math.sign(speed) * Math.min(Math.abs(speed) * stopRate, limit);
}

// When both axles slide the same way, equal saturated forces cancel each
// other's yaw moments. Leave room for the slower contact to unload. Never
// reverse a contact force, exceed its grip or target a particular heading.
export function lateralResistance(slip, yawSlip, limit, stopRate) {
  const force = resistSlip(slip, limit, stopRate);
  if (slip * yawSlip >= 0) return force;
  const relief = Math.min(limit * .94, Math.abs(yawSlip) * stopRate * 1.6);
  return Math.sign(force) * Math.max(0, Math.abs(force) - relief);
}
