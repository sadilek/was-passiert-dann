import { cos, deg, sin, v3 } from '../math.ts';
import type { V3 } from '../math.ts';
import { snap } from '../placement.ts';
import { getPart } from '../registry.ts';
import type { Params, Placement } from '../types.ts';

export interface Exit {
  out: V3;
  /** Change of heading from the inlet to here, in degrees. */
  turn: number;
}
/** Where a ball enters and leaves a track part. Part-local, nominal grid heights. */
export interface Joint extends Exit {
  in: V3;
  /** Second way out, only on a switch. */
  also?: Exit;
}
export const exitsOf = (j: Joint): Exit[] => (j.also ? [j, j.also] : [j]);

/** Joints of all track parts; null for parts that are no track. The table in docs/PARTS.md repeats these numbers. */
export function trackJoint(part: string, params: Params = {}): Joint | null {
  const p = { ...getPart(part).defaultParams, ...params };
  switch (part) {
    case 'schiene':
    case 'klappbruecke': return { in: v3(-0.15, 0.05, 0), out: v3(0.15, 0, 0), turn: 0 };
    case 'rampe': return p['groesse'] === 'klein'
      ? { in: v3(-0.15, 0.1, 0), out: v3(0.15, 0, 0), turn: 0 } : { in: v3(-0.25, 0.25, 0), out: v3(0.25, 0, 0), turn: 0 };
    case 'kurve': return p['richtung'] === 'links'
      ? { in: v3(-0.15, 0.05, 0), out: v3(0, 0, -0.15), turn: 90 } : { in: v3(-0.15, 0.05, 0), out: v3(0, 0, 0.15), turn: -90 };
    // Left first, whichever way the tongue points.
    case 'weiche': return { in: v3(-0.15, 0.05, 0), out: v3(0, 0, -0.15), turn: 90, also: { out: v3(0, 0, 0.15), turn: -90 } };
    case 'rohr': return { in: v3(-0.05, 0.2, 0), out: v3(0.1, 0, 0), turn: 0 };
    // Not a slope, but it hands balls on like one: its top is flush with the next inlet.
    case 'foerderband': return { in: v3(-0.25, 0.1, 0), out: v3(0.25, 0.1, 0), turn: 0 };
    // The other way round: lifts balls to the height of its exit.
    case 'paternoster': return { in: v3(-0.15, 0, 0), out: v3(0.1, 0.5, 0), turn: 0 };
    case 'looping': return { in: v3(-0.2, 0, 0), out: v3(0.2, 0, 0.1), turn: 0 };
    default: return null;
  }
}

export interface Cursor {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

const rotated = (p: V3, yaw: number): V3 => {
  const c = Math.round(cos(deg(yaw)) * 1e9) / 1e9;
  const s = Math.round(sin(deg(yaw)) * 1e9) / 1e9;
  return v3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
};

/**
 * Placement of a track part whose inlet lies at the cursor, and the cursor at its outlet. For yaw = multiples of 90°.
 * On a switch `next` is the left exit, with `exit` = 1 the right one.
 */
export function attach(at: Cursor, part: string, params?: Params, exit = 0): { placement: Omit<Placement, 'id'>; next: Cursor } {
  const j = trackJoint(part, params);
  if (!j) throw new Error(`${part} ist kein Bahnteil`);
  const { out, turn } = exitsOf(j)[exit] ?? j;
  const i = rotated(j.in, at.yaw);
  const o = rotated(out, at.yaw);
  const x = snap(at.x - i.x);
  const y = snap(at.y - i.y);
  const z = snap(at.z - i.z);
  return {
    placement: { part, x, y, z, yaw: at.yaw, ...(params ? { params } : {}) },
    next: { x: snap(x + o.x), y: snap(y + o.y), z: snap(z + o.z), yaw: (at.yaw + turn + 360) % 360 },
  };
}
