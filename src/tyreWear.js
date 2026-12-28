// Remaining tread, expected lap time increase, mechanical wear severity.
// Calibrated on Silverstone, stock F40, M tyres, flying laps in clean air.
// Only the strategist uses lap time directly. Cars still run on contact forces.
const curve = [
  [0,    0.36,   0.83],
  [0.10, 0.255,  0.737],
  [0.20, 0.15,   0.584],
  [0.30, 0.09,   0.455],
  [0.40, 0.06,   0.365],
  [0.50, 0.0375, 0.273],
  [0.60, 0.0225, 0.20],
  [0.80, 0.0075, 0.095],
  [1,    0,      0],
];

function sample(remaining, column) {
  if (remaining >= 1) return 0;
  if (remaining <= 0) return curve[0][column];
  for (let i = 1; i < curve.length; i++) {
    const b = curve[i];
    if (remaining <= b[0]) {
      const a = curve[i - 1];
      const t = (remaining - a[0]) / (b[0] - a[0]);
      return a[column] + t * (b[column] - a[column]);
    }
  }
  return 0;
}

export const tyreSeverity = remaining => sample(remaining, 2);
export const lapLoss = remaining => sample(remaining, 1);
