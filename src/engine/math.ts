/**
 * Deterministic math for the engine: angles, trigonometry and small vector helpers.
 *
 * @remarks
 * `Math.sin`, `Math.cos` and `Math.atan2` are not required to be correctly rounded, so two
 * JavaScript engines may disagree in the last bit and a replay would drift. These versions use only
 * `+ - * /`, `Math.floor`, `Math.round`, `Math.abs` and `Math.sqrt`, which IEEE-754 makes
 * bit-identical everywhere. Accuracy is better than 1e-10 rad, far below anything the game can see.
 *
 * @packageDocumentation
 */

/** π to double precision. */
export const PI = 3.141592653589793;
/** 2π. */
export const TAU = 2 * PI;
/** π / 2. */
export const HALF_PI = PI / 2;

/** π / 6, the offset of the atan argument reduction. */
const SIXTH_PI = PI / 6;
/** √3, used by the atan argument reduction. */
const SQRT3 = 1.7320508075688772;
/** tan(π / 12) = 2 − √3: above it the atan argument is reduced. */
const TAN_PI_12 = 0.2679491924311227;

/**
 * Wrap an angle into [-π, π).
 *
 * @param angle - Any angle in radians.
 * @returns The equivalent angle in [-π, π).
 */
export function wrapAngle(angle: number): number {
  return angle - TAU * Math.floor((angle + PI) / TAU);
}

/**
 * Taylor polynomial of sin on [-π/4, π/4] (error below 1e-11).
 *
 * @param r - Reduced angle.
 * @returns sin(r).
 */
function sinPoly(r: number): number {
  const r2 = r * r;
  return (
    r *
    (1 +
      r2 * (-1 / 6 + r2 * (1 / 120 + r2 * (-1 / 5040 + r2 * (1 / 362880 + r2 * (-1 / 39916800))))))
  );
}

/**
 * Taylor polynomial of cos on [-π/4, π/4] (error below 1e-12).
 *
 * @param r - Reduced angle.
 * @returns cos(r).
 */
function cosPoly(r: number): number {
  const r2 = r * r;
  return (
    1 +
    r2 *
      (-1 / 2 +
        r2 *
          (1 / 24 +
            r2 * (-1 / 720 + r2 * (1 / 40320 + r2 * (-1 / 3628800 + r2 * (1 / 479001600))))))
  );
}

/**
 * Reduce an angle to a quadrant and a remainder in [-π/4, π/4].
 *
 * @param angle - Any angle in radians.
 * @returns The quadrant (0–3) and the remainder.
 */
function reduce(angle: number): { quadrant: number; r: number } {
  const a = wrapAngle(angle);
  const k = Math.round(a / HALF_PI);
  return { quadrant: (k + 4) % 4, r: a - k * HALF_PI };
}

/**
 * Deterministic sine.
 *
 * @param angle - Angle in radians.
 * @returns sin(angle).
 */
export function sin(angle: number): number {
  const { quadrant, r } = reduce(angle);
  switch (quadrant) {
    case 0:
      return sinPoly(r);
    case 1:
      return cosPoly(r);
    case 2:
      return -sinPoly(r);
    default:
      return -cosPoly(r);
  }
}

/**
 * Deterministic cosine.
 *
 * @param angle - Angle in radians.
 * @returns cos(angle).
 */
export function cos(angle: number): number {
  const { quadrant, r } = reduce(angle);
  switch (quadrant) {
    case 0:
      return cosPoly(r);
    case 1:
      return -sinPoly(r);
    case 2:
      return -cosPoly(r);
    default:
      return sinPoly(r);
  }
}

/**
 * atan on [0, 1] by argument reduction to |u| ≤ tan(π/12) and a Taylor series (error below 1e-11).
 *
 * @param t - Argument in [0, 1].
 * @returns atan(t).
 */
function atanUnit(t: number): number {
  let offset = 0;
  let u = t;
  if (t > TAN_PI_12) {
    offset = SIXTH_PI;
    u = (t * SQRT3 - 1) / (t + SQRT3);
  }
  const u2 = u * u;
  const series =
    u *
    (1 +
      u2 *
        (-1 / 3 +
          u2 *
            (1 / 5 +
              u2 * (-1 / 7 + u2 * (1 / 9 + u2 * (-1 / 11 + u2 * (1 / 13 + u2 * (-1 / 15))))))));
  return offset + series;
}

/**
 * Deterministic two-argument arctangent.
 *
 * @param y - Y component.
 * @param x - X component.
 * @returns The angle of (x, y) in (-π, π]; 0 for (0, 0).
 */
export function atan2(y: number, x: number): number {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  if (ax === 0 && ay === 0) {
    return 0;
  }
  let angle = ax >= ay ? atanUnit(ay / ax) : HALF_PI - atanUnit(ax / ay);
  if (x < 0) {
    angle = PI - angle;
  }
  return y < 0 ? -angle : angle;
}

/**
 * Clamp a value into a closed interval.
 *
 * @param value - Value to clamp.
 * @param min - Lower bound.
 * @param max - Upper bound.
 * @returns `value` limited to [min, max].
 */
export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/**
 * Euclidean length of a vector.
 *
 * @param x - X component.
 * @param y - Y component.
 * @returns √(x² + y²), correctly rounded.
 */
export function length(x: number, y: number): number {
  return Math.sqrt(x * x + y * y);
}

/**
 * Signed smallest rotation from one angle to another.
 *
 * @param from - Current angle in radians.
 * @param to - Target angle in radians.
 * @returns The difference in [-π, π), positive when `to` is counter-clockwise of `from`.
 */
export function angleDelta(from: number, to: number): number {
  return wrapAngle(to - from);
}

/**
 * Squared distance between two points.
 *
 * @param ax - First point X.
 * @param ay - First point Y.
 * @param bx - Second point X.
 * @param by - Second point Y.
 * @returns (ax − bx)² + (ay − by)².
 */
export function distSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}
