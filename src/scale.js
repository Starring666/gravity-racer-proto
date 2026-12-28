// Rapier is integrated in chassis units, keeping contact tolerances and joint
// stiffness in their stable numerical range. Convert at the SI boundary:
// 42 L / T² = 9.81 m/s². One solver tick spans T / 120 physical seconds.
export const gravity=42;
export const metre=.0221;
export const second=Math.sqrt(gravity*metre/9.81);
export const velocity=metre/second;
export const grams=1/.14;
export const newton=grams*.001*9.81/gravity;
export const areaRatio=(metre/.1)**2; // pressure raster originally measured at 100 mm/unit
export const airRatio=areaRatio*velocity**2/newton;

// Approximate each moulded wheel by a disc with a heavier rim. I/r² is
// the extra effective mass opposing longitudinal acceleration, not weight.
export function wheelInertia(craft){
  return .6*(2.2+(craft?.wheelDeltaGrams||0))/grams;
}
