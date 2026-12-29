/**
 * Trigonometry that gives the same bits everywhere. ECMAScript leaves the last digits of Math.sin and its relatives to the
 * engine, and Chrome, Node and Safari do differ there; in a chain reaction that is enough for another outcome. Addition,
 * multiplication, division and Math.sqrt are exact by definition, so these functions use nothing else.
 *
 * They are the formulas of fdlibm, bit for bit. V8 14.6 has the same ones, but compilers for ARM fuse a multiplication with the
 * addition after it, which changes the last digit once in a hundred times. Changing anything here can change how a level ends,
 * so all proofs would have to be repeated; tests/trig.test.ts guards the results.
 *
 * Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved. Developed at SunSoft, a Sun Microsystems, Inc. business.
 * Permission to use, copy, modify, and distribute this software is freely granted, provided that this notice is preserved.
 */
const F = new Float64Array(1);
/** Low and high half of F[0]; every machine that runs a browser today is little-endian. */
const I = new Int32Array(F.buffer);

/** High half without the sign: compares like the magnitude of x. */
const high = (x: number): number => {
  F[0] = x;
  return I[1]! & 0x7fffffff;
};
/** Without the lower 32 bits. */
const cut = (x: number): number => {
  F[0] = x;
  I[0] = 0;
  return F[0];
};

const PIO2 = 1.57079632679489655800e+00;
const PIO2_LO = 6.12323399573676603587e-17;
const PIO4 = 7.85398163397448278999e-01;
const TWO_PI = 6.283185307179586;

/** sin(x + y) for |x| ≤ π/4, where y is the tail of x. Without a tail, fdlibm adds in another order. */
const kernelSin = (x: number, y: number, whole = false): number => {
  if (high(x) < 0x3e400000) return x;
  const z = x * x;
  const v = z * x;
  const r = 8.33333333332248946124e-03 + z * (-1.98412698298579493134e-04 + z * (2.75573137070700676789e-06
    + z * (-2.50507602534068634195e-08 + z * 1.58969099521155010221e-10)));
  if (whole) return x + v * (-1.66666666666666324348e-01 + z * r);
  return x - ((z * (0.5 * y - v * r) - y) - v * -1.66666666666666324348e-01);
};

const kernelCos = (x: number, y: number): number => {
  const ix = high(x);
  if (ix < 0x3e400000) return 1;
  const z = x * x;
  const r = z * (4.16666666666666019037e-02 + z * (-1.38888888888741095749e-03 + z * (2.48015872894767294178e-05
    + z * (-2.75573143513906633035e-07 + z * (2.08757232129817482790e-09 + z * -1.13596475577881948265e-11)))));
  if (ix < 0x3fd33333) return 1 - (0.5 * z - (z * r - x * y));
  let q = 0.28125;
  if (ix <= 0x3fe90000) {
    I[0] = 0;
    I[1] = ix - 0x00200000;
    q = F[0]!;
  }
  return 1 - q - (0.5 * z - q - (z * r - x * y));
};

/** tan(x + y), or −1/tan(x + y). */
const kernelTan = (x: number, y: number, inverse: boolean): number => {
  const ix = high(x);
  const negative = x < 0;
  if (ix < 0x3e300000 && !inverse) return x;
  const big = ix >= 0x3fe59428;
  if (big) {
    if (negative) [x, y] = [-x, -y];
    x = PIO4 - x + (3.06161699786838301793e-17 - y);
    y = 0;
  }
  const z = x * x;
  let w = z * z;
  let r = 1.33333333333201242699e-01 + w * (2.18694882948595424599e-02 + w * (3.59207910759131235356e-03
    + w * (5.88041240820264096874e-04 + w * (7.81794442939557092300e-05 + w * -1.85586374855275456654e-05))));
  let v = z * (5.39682539762260521377e-02 + w * (8.86323982359930005737e-03 + w * (1.45620945432529025516e-03
    + w * (2.46463134818469906812e-04 + w * (7.14072491382608190305e-05 + w * 2.59073051863633712884e-05)))));
  let s = z * x;
  r = y + z * (s * (r + v) + y);
  r += 3.33333333333334091986e-01 * s;
  w = x + r;
  if (big) {
    v = inverse ? -1 : 1;
    return (negative ? -1 : 1) * (v - 2 * (x - (w * w / (w + v) - r)));
  }
  if (!inverse) return w;
  const c = cut(w);
  v = r - (c - x);
  const a = -1 / w;
  const t = cut(a);
  s = 1 + t * c;
  return t + a * (s + t * v);
};

let head = 0;
let tail = 0;
/** x = n · π/2 + head + tail. */
const reduce = (x: number): number => {
  const ix = high(x);
  const t = Math.abs(x);
  let n = 1;
  if (ix < 0x4002d97c) {
    let z = t - 1.57079632673412561417e+00;
    let w = 6.07710050650619224932e-11;
    if (ix === 0x3ff921fb) {
      z -= 6.07710050630396597660e-11;
      w = 2.02226624879595063154e-21;
    }
    head = z - w;
    tail = z - head - w;
  } else {
    n = Math.floor(t * 6.36619772367581382433e-01 + 0.5);
    let r = t - n * 1.57079632673412561417e+00;
    let w = n * 6.07710050650619224932e-11;
    head = r - w;
    const j = ix >> 20;
    if (j - (high(head) >> 20) > 16) {
      let before = r;
      w = n * 6.07710050630396597660e-11;
      r = before - w;
      w = n * 2.02226624879595063154e-21 - (before - r - w);
      head = r - w;
      if (j - (high(head) >> 20) > 49) {
        before = r;
        w = n * 2.02226624871116645580e-21;
        r = before - w;
        w = n * 8.47842766036889956997e-32 - (before - r - w);
        head = r - w;
      }
    }
    tail = r - head - w;
  }
  if (x > 0) return n;
  head = -head;
  tail = -tail;
  return -n;
};
/** Beyond 800,000 radians fdlibm calculates with hundreds of digits of π. Nothing here turns that far; `%` is exact. */
const near = (x: number): number => (high(x) > 0x413921fb ? x % TWO_PI : x);

export const sin = (angle: number): number => {
  const x = near(angle);
  if (high(x) <= 0x3fe921fb) return kernelSin(x, 0, true);
  const n = reduce(x) & 3;
  const s = n & 1 ? kernelCos(head, tail) : kernelSin(head, tail);
  return n & 2 ? -s : s;
};

export const cos = (angle: number): number => {
  const x = near(angle);
  if (high(x) <= 0x3fe921fb) return kernelCos(x, 0);
  const n = reduce(x) & 3;
  const c = n & 1 ? kernelSin(head, tail) : kernelCos(head, tail);
  return n === 1 || n === 2 ? -c : c;
};

export const tan = (angle: number): number => {
  const x = near(angle);
  if (high(x) <= 0x3fe921fb) return kernelTan(x, 0, false);
  const n = reduce(x);
  return kernelTan(head, tail, (n & 1) === 1);
};

/** (asin(√z) − √z) / √z³ · z, as a quotient of two polynomials. */
const bow = (z: number): number => {
  const p = z * (1.66666666666666657415e-01 + z * (-3.25565818622400915405e-01 + z * (2.01212532134862925881e-01
    + z * (-4.00555345006794114027e-02 + z * (7.91534994289814532176e-04 + z * 3.47933107596021167570e-05)))));
  const q = 1 + z * (-2.40339491173441421878e+00 + z * (2.02094576023350569471e+00 + z * (-6.88283971605453293030e-01
    + z * 7.70381505559019352791e-02)));
  return p / q;
};

export const asin = (x: number): number => {
  const ix = high(x);
  if (ix >= 0x3ff00000) return Math.abs(x) === 1 ? x * PIO2 + x * PIO2_LO : NaN;
  if (ix < 0x3e400000) return x;
  if (ix < 0x3fe00000) return x + x * bow(x * x);
  const z = (1 - Math.abs(x)) * 0.5;
  const s = Math.sqrt(z);
  const r = bow(z);
  let t: number;
  if (ix >= 0x3fef3333) t = PIO2 - (2 * (s + s * r) - PIO2_LO);
  else {
    const w = cut(s);
    const c = (z - w * w) / (s + w);
    t = PIO4 - (2 * s * r - (PIO2_LO - 2 * c) - (PIO4 - 2 * w));
  }
  return x > 0 ? t : -t;
};

export const acos = (x: number): number => {
  const ix = high(x);
  if (ix >= 0x3ff00000) return x === 1 ? 0 : x === -1 ? Math.PI + 2 * PIO2_LO : NaN;
  if (ix <= 0x3c600000) return PIO2 + PIO2_LO;
  if (ix < 0x3fe00000) return PIO2 - (x - (PIO2_LO - x * bow(x * x)));
  const z = (1 - Math.abs(x)) * 0.5;
  const s = Math.sqrt(z);
  const r = bow(z);
  if (x < 0) return Math.PI - 2 * (s + (r * s - PIO2_LO));
  const f = cut(s);
  const c = (z - f * f) / (s + f);
  return 2 * (f + (r * s + c));
};

const atanPositive = (t: number): number => {
  const ix = high(t);
  if (ix >= 0x44100000) return t !== t ? t : PIO2 + PIO2_LO;
  if (ix < 0x3e400000) return t;
  let x = t;
  let hi = 0;
  let lo = 0;
  if (ix >= 0x3fdc0000) {
    if (ix < 0x3fe60000) [hi, lo, x] = [4.63647609000806093515e-01, 2.26987774529616870924e-17, (2 * t - 1) / (2 + t)];
    else if (ix < 0x3ff30000) [hi, lo, x] = [PIO4, 3.06161699786838301793e-17, (t - 1) / (t + 1)];
    else if (ix < 0x40038000) [hi, lo, x] = [9.82793723247329054082e-01, 1.39033110312309984516e-17, (t - 1.5) / (1 + 1.5 * t)];
    else [hi, lo, x] = [PIO2, PIO2_LO, -1 / t];
  }
  const z = x * x;
  const w = z * z;
  const a = z * (3.33333333333329318027e-01 + w * (1.42857142725034663711e-01 + w * (9.09088713343650656196e-02
    + w * (6.66107313738753120669e-02 + w * (4.97687799461593236017e-02 + w * 1.62858201153657823623e-02)))));
  const b = w * (-1.99999999998764832476e-01 + w * (-1.11111104054623557880e-01 + w * (-7.69187620504482999495e-02
    + w * (-5.83357013379057348645e-02 + w * -3.65315727442169155270e-02))));
  return ix < 0x3fdc0000 ? x - x * (a + b) : hi - (x * (a + b) - lo - x);
};

/** For finite numbers. */
export const atan2 = (y: number, x: number): number => {
  if (y !== y || x !== x) return NaN;
  const back = x < 0 || Object.is(x, -0);
  const down = y < 0 || Object.is(y, -0);
  if (y === 0) return back ? (down ? -Math.PI : Math.PI) : y;
  if (x === 0) return down ? -PIO2 : PIO2;
  const k = (high(y) - high(x)) >> 20;
  const z = k > 60 ? PIO2 + PIO2_LO : back && k < -60 ? 0 : atanPositive(Math.abs(y / x));
  if (!back || k > 60) return down ? -z : z;
  const PI_LO = 1.2246467991473531772e-16;
  return down ? z - PI_LO - Math.PI : Math.PI - (z - PI_LO);
};

export const hypot = (a: number, b: number): number => {
  const max = Math.max(Math.abs(a), Math.abs(b));
  return max === 0 ? 0 : Math.sqrt((a / max) * (a / max) + (b / max) * (b / max)) * max;
};
