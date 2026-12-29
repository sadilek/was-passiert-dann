/** Minimal vector/quaternion helpers. The sim must not import three.js. */
import { cos, sin } from './trig.ts';

export { acos, asin, atan2, cos, hypot, sin, tan } from './trig.ts';

export type V3 = { x: number; y: number; z: number };
export type Quat = { x: number; y: number; z: number; w: number };

export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
export const add = (a: V3, b: V3): V3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const scale = (a: V3, s: number): V3 => ({ x: a.x * s, y: a.y * s, z: a.z * s });
export const dot = (a: V3, b: V3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: V3, b: V3): V3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
export const len = (a: V3): number => Math.sqrt(dot(a, a));
export const dist = (a: V3, b: V3): number => len(sub(a, b));
export const norm = (a: V3): V3 => {
  const l = len(a);
  return l > 1e-12 ? scale(a, 1 / l) : v3(0, 1, 0);
};
/** Instead of `** 2`: the last digits of a power are up to the engine as well. */
export const sq = (x: number): number => x * x;
export const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
export const deg = (d: number): number => (d * Math.PI) / 180;

export const QID: Quat = { x: 0, y: 0, z: 0, w: 1 };
export const qAxis = (axis: V3, angle: number): Quat => {
  const a = norm(axis);
  const s = sin(angle / 2);
  return { x: a.x * s, y: a.y * s, z: a.z * s, w: cos(angle / 2) };
};
/** Multiples of 45° return exact table values so rotated parts are bit-identical on all platforms. */
export const qYaw = (degrees: number): Quat => {
  const d = ((degrees % 360) + 360) % 360;
  const S = [0, 0.3826834323650898, 0.7071067811865476, 0.9238795325112867, 1, 0.9238795325112867, 0.7071067811865476, 0.3826834323650898];
  const C = [1, 0.9238795325112867, 0.7071067811865476, 0.3826834323650898, 0, -0.3826834323650898, -0.7071067811865476, -0.9238795325112867];
  if (d % 45 === 0) return { x: 0, y: S[d / 45]!, z: 0, w: C[d / 45]! };
  return qAxis(v3(0, 1, 0), deg(d));
};
export const qMul = (a: Quat, b: Quat): Quat => ({
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
});
export const qInv = (q: Quat): Quat => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });
/** From a to b on the shorter way, t = 0…1. Free of trigonometry, so it is safe for bodies that are moved in `tick`. */
export const qLerp = (a: Quat, b: Quat, t: number): Quat => {
  const k = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w < 0 ? -t : t;
  const q = { x: a.x * (1 - t) + b.x * k, y: a.y * (1 - t) + b.y * k, z: a.z * (1 - t) + b.z * k, w: a.w * (1 - t) + b.w * k };
  const l = Math.sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w);
  return { x: q.x / l, y: q.y / l, z: q.z / l, w: q.w / l };
};
export const qRot = (q: Quat, v: V3): V3 => {
  const u = v3(q.x, q.y, q.z);
  const t = scale(cross(u, v), 2);
  return add(add(v, scale(t, q.w)), cross(u, t));
};
