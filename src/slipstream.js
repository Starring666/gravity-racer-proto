// The speed and lateral gates are applied separately in car.js.
export function wakeAtDistance(metres) {
  if (metres <= 3.8 || metres >= 52) return 0;
  if (metres < 6.5) return Math.max(0.35, (metres - 3.8) / 2.7);

  // Cubic Hermite segments meet at 40 m with the same slope on both
  // sides. Zero slope at the peak and cutoff avoids a step in acceleration.
  const slope = -0.024;
  if (metres < 40) {
    const t = (metres - 6.5) / 33.5;
    return 1 - 0.8 * t * t * (3 - 2 * t) + slope * 33.5 * t * t * (t - 1);
  }
  const u = (52 - metres) / 12;
  return u * u * (0.2 * (3 - 2 * u) + slope * 12 * (1 - u));
}

export const maxDragReduction = 0.32;
export const padSpeedBonus = 12 / 3.6; // km/h to m/s

export function towAcceleration(speed, mass, strength) {
  return Math.min(4, 1.35 + 0.0012 * speed * speed / mass) * strength;
}
