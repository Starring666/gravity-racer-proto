// Regularized Coulomb friction. No force without load or relative motion.
// The low-speed branch approaches zero continuously instead of chattering.
export function resistSlip(speed, limit, stopRate) {
  return -Math.sign(speed) * Math.min(Math.abs(speed) * stopRate, limit);
}
