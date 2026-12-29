import { AREA, GRID, MAX_HEIGHT } from './constants.ts';
import { cos, deg, sin } from './math.ts';
import { getPart } from './registry.ts';
import type { Box, Params, PartCategory, Placement } from './types.ts';

const EPS = 0.002;

export const paramsOf = (p: Pick<Placement, 'part' | 'params'>): Params => ({
  ...getPart(p.part).defaultParams, ...p.params,
});

interface WorldBox { x: number; z: number; y0: number; y1: number; hx: number; hz: number; c: number; s: number }

function worldBoxes(p: Placement): WorldBox[] {
  const c = cos(deg(p.yaw));
  const s = sin(deg(p.yaw));
  return getPart(p.part).bounds(paramsOf(p)).map((b: Box) => ({
    x: p.x + b.c[0] * c + b.c[2] * s, z: p.z - b.c[0] * s + b.c[2] * c,
    y0: p.y + b.c[1] - b.h[1], y1: p.y + b.c[1] + b.h[1], hx: b.h[0], hz: b.h[2], c, s,
  }));
}

/** Separating-axis test for two boxes that are only rotated around Y. */
function boxesOverlap(a: WorldBox, b: WorldBox): boolean {
  if (a.y1 - EPS <= b.y0 || b.y1 - EPS <= a.y0) return false;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  for (const [ux, uz] of [[a.c, -a.s], [a.s, a.c], [b.c, -b.s], [b.s, b.c]] as const) {
    const ra = a.hx * Math.abs(a.c * ux - a.s * uz) + a.hz * Math.abs(a.s * ux + a.c * uz);
    const rb = b.hx * Math.abs(b.c * ux - b.s * uz) + b.hz * Math.abs(b.s * ux + b.c * uz);
    if (Math.abs(dx * ux + dz * uz) >= ra + rb - EPS) return false;
  }
  return true;
}

export function overlaps(a: Placement, b: Placement): boolean {
  const A = worldBoxes(a);
  const B = worldBoxes(b);
  return A.some((x) => B.some((y) => boxesOverlap(x, y)));
}

export type SupportKind = PartCategory | 'lose' | 'reihe';
/** What to pass to supportHeights for a part: its category, or what kind of loose part it is if it is not a ball. */
export const supportKind = (part: string): SupportKind => {
  const { loose, category } = getPart(part);
  return loose === true ? 'lose' : loose || category;
};
const RIDES: (SupportKind | undefined)[] = ['kugeln', 'lose', 'reihe'];
const admits = (only: SupportKind, kind?: SupportKind): boolean => only === kind || (only === 'lose' && kind === 'kugeln');

/**
 * Heights of o's supports at world x/z. `reserved` = only rects set aside for `kind`, otherwise all that apply to it;
 * `wide` = half the width of what is to lie there.
 */
function topsAt(o: Placement, x: number, z: number, kind?: SupportKind, reserved = false, wide = 0): number[] {
  const def = getPart(o.part);
  if (!def.supports) return [];
  const c = cos(deg(o.yaw));
  const s = sin(deg(o.yaw));
  const dx = x - o.x;
  const dz = z - o.z;
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  return def.supports(paramsOf(o))
    .filter((r) => (r.only === undefined ? !reserved : admits(r.only, kind)) && wide <= (r.room ?? Infinity) && (!r.moving || RIDES.includes(kind)))
    .filter((r) => Math.abs(lx - r.x) <= r.hx + EPS && Math.abs(lz - r.z) <= r.hz + EPS)
    .map((r) => snap(o.y + r.y));
}

/**
 * Heights (table included) on which something can stand at x/z, ascending. Pass supportKind(part) of the part to be
 * placed to include supports that are reserved for it, e.g. the grooves of rails for balls.
 */
export function supportHeights(x: number, z: number, others: Placement[], kind?: SupportKind): number[] {
  const hs = new Set<number>([0]);
  for (const o of others) for (const h of topsAt(o, x, z, kind)) hs.add(h);
  return [...hs].sort((a, b) => a - b);
}

type Standing = Pick<Placement, 'part' | 'x' | 'z' | 'yaw' | 'params'>;

/** Where on the plane `p` touches the ground (world). Most parts stand on their origin. */
export function feetOf(p: Standing): { x: number; z: number }[] {
  const feet = getPart(p.part).feet?.(paramsOf(p));
  if (!feet) return [{ x: p.x, z: p.z }];
  const c = cos(deg(p.yaw));
  const s = sin(deg(p.yaw));
  return feet.map((f) => ({ x: p.x + f.x * c + f.z * s, z: p.z - f.x * s + f.z * c }));
}

/**
 * Heights (table included) at which `p` can stand where it is, ascending: those with ground under each of its feet. Its own
 * height does not matter.
 */
export function restHeights(p: Standing, others: Placement[]): number[] {
  const under = feetOf(p).map((f) => supportHeights(f.x, f.z, others, supportKind(p.part)));
  return under[0]!.filter((h) => under.every((hs) => hs.includes(h)));
}

/** True if a stands on a support of b that is reserved for its kind: a ball in a groove. Their boxes may overlap. */
const liesIn = (a: Placement, b: Placement): boolean =>
  topsAt(b, a.x, a.z, supportKind(a.part), true, Math.max(...worldBoxes(a).map((w) => w.hx))).some((h) => Math.abs(h - a.y) < 1e-6);

export const snap = (v: number): number => Math.round(Math.round(v / GRID) * GRID * 1000) / 1000;

export type PlacementProblem = 'ausserhalb' | 'ueberlappt' | 'schwebt' | 'raster' | 'drehung' | 'zu-hoch';

/** All reasons why `p` must not be placed next to `others`; empty = ok. */
export function checkPlacement(p: Placement, others: Placement[], area = AREA): PlacementProblem[] {
  const def = getPart(p.part);
  const out: PlacementProblem[] = [];
  const onGrid = (v: number) => Math.abs(v - snap(v)) < 1e-6;
  if (!onGrid(p.x) || !onGrid(p.y) || !onGrid(p.z)) out.push('raster');
  if (def.yawStep !== 360 && p.yaw % def.yawStep !== 0) out.push('drehung');
  const boxes = worldBoxes(p);
  for (const b of boxes) {
    const ex = b.hx * Math.abs(b.c) + b.hz * Math.abs(b.s);
    const ez = b.hx * Math.abs(b.s) + b.hz * Math.abs(b.c);
    if (Math.abs(b.x) + ex > area.hx + 0.051 || Math.abs(b.z) + ez > area.hz + 0.051) {
      out.push('ausserhalb');
      break;
    }
  }
  if (p.y > MAX_HEIGHT || p.y < 0) out.push('zu-hoch');
  if (!def.floating && !restHeights(p, others).some((h) => Math.abs(h - p.y) < 1e-6)) out.push('schwebt');
  if (others.some((o) => o.id !== p.id && overlaps(p, o) && !liesIn(p, o) && !liesIn(o, p))) out.push('ueberlappt');
  return out;
}
