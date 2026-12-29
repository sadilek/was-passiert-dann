import type RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { add, clamp, dist, len, norm, scale, sub, v3 } from '../math.ts';
import type { V3 } from '../math.ts';
import type { BodyRef, PartBuilder, PartInstance } from '../types.ts';
import type { SimWorld } from '../world.ts';

/**
 * Ignition geometry shared by all fire parts (documented in docs/PARTS.md, "Zündregel").
 *
 * Every heat point and every ignition point lies on the 5-cm grid. Something ignites when the gap between the two is at
 * most 8 cm (heat radius + ignition radius). So a gap of one grid cell still ignites, even diagonally (0.071) and with
 * the 9 mm by which 45° parts miss the grid, and a gap of two cells (0.10) never does.
 */
export const HEAT_R = 0.04;
export const IGNITE_R = 0.04;
/** For parts that give or catch fire on any side: measured from their axis, contact points are one cell away from it. */
export const IGNITE_R_ROUND = 0.09;
export const HEAT_R_ROUND = 0.09;
/** A travelling fuse flame only lights what the cord touches. */
export const FLAME_R = 0.005;
/** Seconds of exposure. Must be shorter than the after-glow of a burnt-out fuse end. */
export const IGNITE_TIME = 0.1;
export const AFTERGLOW = 0.6;
/** Height of cords lying on the ground. */
export const CORD_Y = 0.01;
/** Collision groups for things that a laser can hit and views can show, but nothing bumps into. */
export const GHOST = 0;

export interface Blast {
  /** Speed in m/s given to a very light body at the centre. */
  speed: number;
  /** Bodies whose centre is further away stay untouched. */
  radius: number;
  /** Distance at which the linear falloff would reach zero (> radius, so that the rim still topples dominoes). */
  reach: number;
}
export const CRACKER_BLAST: Blast = { speed: 2.4, radius: 0.42, reach: 0.52 };
export const BALLOON_BLAST: Blast = { speed: 1.3, radius: 0.36, reach: 0.46 };
/** Mass at which the push is halved. */
const HALF_MASS = 0.5;

/** Speed in m/s that a blast gives to a body of mass m at distance d. */
export const blastSpeed = (b: Blast, d: number, m: number): number =>
  d > b.radius ? 0 : b.speed * (1 - d / b.reach) * (HALF_MASS / (HALF_MASS + m));

/**
 * Pushes every dynamic body around `at` away from it. Mostly horizontal, whatever the height difference, and applied
 * above the centre of mass: balls start to roll and dominoes topple outwards instead of sliding.
 */
export function blast(w: SimWorld, at: V3, b: Blast, strength = 1, skip?: BodyRef): void {
  for (const o of w.bodies) {
    if (!o.alive || o === skip || !o.rb.isDynamic() || !o.rb.isEnabled()) continue;
    const com = o.rb.worldCom();
    const d = sub(com, at);
    const m = o.rb.mass();
    const v = blastSpeed(b, len(d), m) * strength;
    if (v <= 0) continue;
    const flat = Math.sqrt(d.x * d.x + d.z * d.z);
    // Directly above or below there is no "outwards", so the push is vertical there.
    const dir = flat < 0.02 ? v3(0, d.y >= 0 ? 1 : -1, 0) : norm(v3(d.x, clamp(d.y, -0.3, 0.3) * 0.3, d.z));
    const lift = flat < 0.02 ? 0 : 0.6 * halfHeight(o);
    o.rb.applyImpulseAtPoint(scale(dir, v * m), add(com, v3(0, lift, 0)), true);
  }
}

/** Half the vertical extent of a body's first collider. */
function halfHeight(b: BodyRef): number {
  if (b.rb.numColliders() === 0) return 0;
  const c: RAPIER.Collider = b.rb.collider(0);
  const he = c.halfExtents();
  if (!he) return c.radius() ?? 0;
  const q = c.rotation();
  // Second row of the rotation matrix.
  return Math.abs(2 * (q.x * q.y + q.w * q.z)) * he.x + Math.abs(1 - 2 * (q.x * q.x + q.z * q.z)) * he.y
    + Math.abs(2 * (q.y * q.z - q.w * q.x)) * he.z;
}

/** Lights (and pops) everything whose contact point is within reach of `at`, without the usual exposure time. */
export function igniteAround(w: SimWorld, at: V3, self: PartInstance): void {
  for (const g of w.ignitables) {
    if (g.part !== self && !g.wet && g.active() && dist(g.pos(), at) <= HEAT_R + g.radius) g.onIgnite();
  }
  for (const p of w.poppables) {
    if (p.part !== self && p.active() && dist(p.pos(), at) <= HEAT_R + p.radius) p.onPop();
  }
}

/**
 * Water has reached a part with a single flame. It stays `nass`, and a flame goes out, with the event that lets it hiss;
 * what did not burn gets wet without a sound.
 */
export function douse(b: PartBuilder, at: V3): void {
  const st = b.part.state;
  st['nass'] = true;
  if (!st['lit']) return;
  st['lit'] = false;
  b.emit('extinguish', { pos: at, data: { nass: true } });
}

/** Wakes everything up; needed when a static collider changes under sleeping bodies. */
export function wakeAll(w: SimWorld): void {
  for (const o of w.bodies) if (o.alive && o.rb.isDynamic()) o.rb.wakeUp();
}
