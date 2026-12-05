// Trigonometry that answers the same, to the last bit, in every JavaScript engine (docs/specs/009-elements/mind-node.md
// "Round: a map that reads as a circle", "the same layout everywhere").
//
// `Math.sin`, `cos`, `atan2`, `asin` and `hypot` are only required to be close, not identical: V8 (Chrome, Node) and
// JavaScriptCore (Safari, bun) differ in the last digit. A layout that searches, and branches on its comparisons, can
// then lay the same map out differently in two engines, and a map laid out in one is not tidy in the other. These are
// built from the operations IEEE 754 fixes exactly (+, -, *, /, Math.sqrt, Math.round), with fdlibm's coefficients,
// so they are within about one part in 10^15 of the true value and identical everywhere.

const PI = 3.141592653589793;
const HALF_PI = 1.5707963267948966;

// pi/2 in three parts, for reducing an angle exactly enough (fdlibm's PIO2_1, PIO2_1T split again).
const PIO2_1 = 1.5707963267341256;
const PIO2_2 = 6.077100506303966e-11;
const PIO2_3 = 2.0222662487959506e-21;

// sin and cos on [-pi/4, pi/4] (fdlibm __kernel_sin, __kernel_cos).
const S1 = -1.66666666666666324348e-1;
const S2 = 8.33333333332248946124e-3;
const S3 = -1.98412698298579493134e-4;
const S4 = 2.75573137070700676789e-6;
const S5 = -2.50507602534068634195e-8;
const S6 = 1.58969099521155010221e-10;
const C1 = 4.16666666666666019037e-2;
const C2 = -1.38888888888741095749e-3;
const C3 = 2.48015872894767294178e-5;
const C4 = -2.75573143513906633035e-7;
const C5 = 2.0875723212981748279e-9;
const C6 = -1.13596475577881948265e-11;

const kernelSin = (x: number) => {
  const z = x * x;
  return x + x * z * (S1 + z * (S2 + z * (S3 + z * (S4 + z * (S5 + z * S6)))));
};
const kernelCos = (x: number) => {
  const z = x * x;
  return 1 - 0.5 * z + z * z * (C1 + z * (C2 + z * (C3 + z * (C4 + z * (C5 + z * C6)))));
};

/** `x` as a quarter turn count and what is left, in [-pi/4, pi/4]. */
function reduce(x: number): { quarter: number; rest: number } {
  const k = Math.round(x / HALF_PI);
  return { quarter: ((k % 4) + 4) % 4, rest: x - k * PIO2_1 - k * PIO2_2 - k * PIO2_3 };
}

export function sin(x: number): number {
  const { quarter, rest } = reduce(x);
  if (quarter === 0) return kernelSin(rest);
  if (quarter === 1) return kernelCos(rest);
  if (quarter === 2) return -kernelSin(rest);
  return -kernelCos(rest);
}

export function cos(x: number): number {
  const { quarter, rest } = reduce(x);
  if (quarter === 0) return kernelCos(rest);
  if (quarter === 1) return -kernelSin(rest);
  if (quarter === 2) return -kernelCos(rest);
  return kernelSin(rest);
}

// atan (fdlibm s_atan.c).
const ATAN_HI = [
  4.63647609000806093515e-1, 7.85398163397448278999e-1, 9.82793723247329054082e-1,
  1.570796326794896558,
];
const ATAN_LO = [
  2.26987774529616870924e-17, 3.06161699786838301793e-17, 1.39033110312309984516e-17,
  6.12323399573676603587e-17,
];
const AT = [
  3.33333333333329318027e-1, -1.99999999998764832476e-1, 1.42857142725034663711e-1,
  -1.1111110405462355788e-1, 9.09088713343650656196e-2, -7.69187620504482999495e-2,
  6.66107313738753120669e-2, -5.83357013379057348645e-2, 4.97687799461593236017e-2,
  -3.6531572744216915527e-2, 1.62858201153657823623e-2,
];

export function atan(value: number): number {
  if (Number.isNaN(value)) return value;
  const negative = value < 0;
  const ax = negative ? -value : value;
  if (ax > 1e17) return negative ? -HALF_PI : HALF_PI;
  let x = ax;
  let id = -1;
  if (ax >= 0.4375) {
    if (ax < 1.1875) {
      if (ax < 0.6875) {
        id = 0;
        x = (2 * ax - 1) / (2 + ax);
      } else {
        id = 1;
        x = (ax - 1) / (ax + 1);
      }
    } else if (ax < 2.4375) {
      id = 2;
      x = (ax - 1.5) / (1 + 1.5 * ax);
    } else {
      id = 3;
      x = -1 / ax;
    }
  }
  const z = x * x;
  const w = z * z;
  const s1 = z * (AT[0]! + w * (AT[2]! + w * (AT[4]! + w * (AT[6]! + w * (AT[8]! + w * AT[10]!)))));
  const s2 = w * (AT[1]! + w * (AT[3]! + w * (AT[5]! + w * (AT[7]! + w * AT[9]!))));
  const result = id < 0 ? x - x * (s1 + s2) : ATAN_HI[id]! - (x * (s1 + s2) - ATAN_LO[id]! - x);
  return negative ? -result : result;
}

export function atan2(y: number, x: number): number {
  if (Number.isNaN(x) || Number.isNaN(y)) return NaN;
  if (x === 0) return y > 0 ? HALF_PI : y < 0 ? -HALF_PI : 0;
  const a = atan(y / x);
  if (x > 0) return a;
  return y >= 0 ? a + PI : a - PI;
}

/** asin, for x in [-1, 1] (a value just past either end, from rounding, reads as that end). */
export function asin(x: number): number {
  const c = Math.max(-1, Math.min(1, x));
  return atan2(c, Math.sqrt(1 - c * c));
}

/** The length of (x, y): the square root IEEE 754 fixes exactly. */
export const hypot = (x: number, y: number): number => Math.sqrt(x * x + y * y);
