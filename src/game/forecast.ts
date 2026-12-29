import { getPart, goalMet, paramsOf, SimWorld } from '../sim/index.ts';
import type { BodyRef, LevelDef, Placement, SimEventType, V3 } from '../sim/index.ts';
import { Trail } from './trail.ts';

/** Something worth seeing that is going to happen. */
export interface Moment {
  /** Simulated seconds after the start. */
  t: number;
  /** Until then it matters. */
  until: number;
  id: string;
  /** `weg`: something moves through here between `t` and `until`. */
  type: SimEventType | 'ziel' | 'weg';
  x: number;
  y: number;
  z: number;
  /** Metres around the point that belong to it. */
  r: number;
  /** If not everything fits into the picture, the higher one stays. What moves right now counts as MOVING. */
  rank: number;
  /** Of a goal that only has to be in view: its exact outline instead of `r`. */
  outline?: readonly V3[];
}

export const MOVING = 1.5;
const GOAL = 4;
/** A bang beats falling dominoes, a switch does not. */
const RANK: Partial<Record<SimEventType, number>> = {
  explode: 3.2, pop: 3, launch: 3, ignite: 2.2, cut: 2, trigger: 2, ring: 1.7, done: 1.7, melt: 1.6, click: 0.8,
};
/** Seconds for which it stays worth seeing. */
const AFTER = { event: 0.5, weg: 0.2 };
const LONGEST = 40;
/**
 * The ways of everything that moves, as cubes of this many metres. Slower than `speed` nothing counts as moving, and what
 * is no longer above the table, or so high that only a balloon gets there, belongs to nothing any more.
 */
const WAY = { cube: 0.1, speed: 0.1, every: 12, x: 1.32, z: 0.72, low: -0.05, high: 1.3 };
/**
 * What sets nothing off any more and is carried by nothing has left the chain. Its way counts for as many metres more
 * (`out`), so that one sees it go. It still counts as long as it gets closer to a goal that is not reached, within `near`.
 */
const LEFT = { out: 0.15, near: 0.4 };

/** The way of one body. */
interface Path {
  /** When it last mattered, and where it was then. */
  t: number; at: V3;
  /** The closest it has come to an open goal since. */
  close: number;
  /** One after the other: the cubes it was in, from when until when, and how far from where it last mattered. */
  visits: { cube: Moment; from: number; until: number; x: number; y: number; z: number }[];
}

/**
 * Runs the machine on the table ahead of time. The simulation gives the same result every time, so the camera can know
 * what is about to happen instead of turning round when it is already over. Costs nothing but a slice of every frame.
 */
export class Forecast {
  readonly moments: Moment[] = [];
  /** The places of the goals. They belong into the picture all the time, not only when they are reached (`ziel`). */
  readonly goals: Moment[] = [];
  private cubes = new Map<string, Moment>();
  private paths = new Map<BodyRef, Path>();
  /** Null if something new is known. */
  private seen: Moment[] | null = null;
  private trail: Trail;
  wonAt: number | null = null;
  private world: SimWorld | null;
  private readonly end: number;
  private readonly fixed: Placement[];

  constructor(readonly level: Pick<LevelDef, 'fixed' | 'goal' | 'timeout'>, readonly placed: readonly Placement[]) {
    this.fixed = level.fixed;
    this.world = new SimWorld(level.fixed, [...placed]);
    this.trail = new Trail(this.world);
    for (const { part } of level.goal) {
      const p = level.fixed.find((q) => q.id === part);
      if (p) this.goals.push({ t: 0, until: Infinity, id: part, type: 'ziel', rank: GOAL, ...middle(p), outline: corners(p) });
    }
    this.end = Math.min(LONGEST, level.timeout ?? 30);
  }

  /** True once everything up to the end of the run is known. */
  get complete(): boolean {
    return this.world === null;
  }

  /** Computes on for about `ms` milliseconds; without a limit until the end. */
  advance(ms = Infinity): void {
    const stop = performance.now() + ms;
    while (this.world) {
      this.step(this.world);
      if (performance.now() >= stop) return;
    }
  }

  private step(w: SimWorld): void {
    w.step();
    const { goal } = this.level;
    for (const e of w.drainEvents()) {
      this.trail.event(e);
      const ziel = e.type === 'done' && goal.some((g) => g.part === e.part);
      const rank = ziel ? GOAL : RANK[e.type];
      if (rank) this.note(w.time, e.part, ziel ? 'ziel' : e.type, rank, e.pos);
    }
    this.trail.watch();
    if (w.tick % WAY.every === 0) this.trace(w);
    // Same rhythm as Session.update().
    const won = w.tick % 8 === 0 && goal.length > 0 && goalMet(w, goal);
    if (won) {
      this.wonAt = w.time;
      for (const g of goal) if (!this.moments.some((m) => m.id === g.part && m.type === 'ziel')) this.note(w.time, g.part, 'ziel', GOAL);
    }
    if (won || w.time >= this.end) this.dispose();
  }

  private trace(w: SimWorld): void {
    const open = this.goals.filter((_, i) => !goalMet(w, [this.level.goal[i]!]));
    for (const body of w.bodies) {
      const { alive, rb, part } = body;
      if (!alive || !rb.isDynamic() || rb.isSleeping() || part.def.id === 'rakete') continue; // a rocket leaves the table for good
      const v = rb.linvel();
      if (Math.hypot(v.x, v.y, v.z) < WAY.speed) continue;
      const p = rb.translation();
      let path = this.paths.get(body);
      if (!path) this.paths.set(body, path = { t: -1, at: { ...p }, close: LEFT.near, visits: [] });
      const spent = this.trail.spent(body);
      if (spent > path.t) Object.assign(path, { t: spent, at: { ...p }, close: LEFT.near });
      else for (const g of open) {
        const d = Math.hypot(p.x - g.x, p.y - g.y, p.z - g.z) - g.r;
        if (d < path.close - 0.005) Object.assign(path, { t: w.time, at: { ...p }, close: d });
      }
      if (p.y < WAY.low || p.y > WAY.high || Math.abs(p.x) > WAY.x || Math.abs(p.z) > WAY.z) continue;
      const [x, y, z] = [p.x, p.y, p.z].map((q) => Math.round(q / WAY.cube) * WAY.cube) as [number, number, number];
      const key = `${x.toFixed(1)} ${y.toFixed(1)} ${z.toFixed(1)}`;
      let cube = this.cubes.get(key);
      if (!cube) this.cubes.set(key, cube = { t: Infinity, until: 0, id: part.id, type: 'weg', rank: MOVING, x, y, z, r: WAY.cube / 3 });
      const last = path.visits.at(-1);
      if (last?.cube === cube) last.until = w.time + AFTER.weg;
      else path.visits.push({ cube, from: w.time, until: w.time + AFTER.weg, x: p.x, y: p.y, z: p.z });
      this.seen = null;
    }
  }

  /** Where something moves on or above the table that still has something to do there. */
  get ways(): readonly Moment[] {
    if (this.seen) return this.seen;
    const seen = new Set<Moment>();
    for (const { t, at, visits } of this.paths.values()) for (const v of visits) {
      if (v.from > t && Math.hypot(v.x - at.x, v.y - at.y, v.z - at.z) > LEFT.out) continue;
      const { cube } = v;
      if (!seen.has(cube)) Object.assign(cube, { t: Infinity, until: 0 });
      cube.t = Math.min(cube.t, v.from);
      cube.until = Math.max(cube.until, v.until);
      seen.add(cube);
    }
    return (this.seen = [...seen].sort((a, b) => a.t - b.t));
  }

  private note(t: number, id: string, type: Moment['type'], rank: number, pos?: { x: number; y: number; z: number }): void {
    const p = [...this.fixed, ...this.placed].find((q) => q.id === id);
    if (!p) return;
    const mid = middle(p);
    // Parts that have moved (a balloon) report where they are, the others only where they stand.
    const away = pos && type !== 'ziel' && Math.hypot(pos.x - p.x, pos.y - p.y, pos.z - p.z) > 0.03;
    this.moments.push({ t, until: t + AFTER.event, id, type, rank, ...(away ? { x: pos.x, y: pos.y, z: pos.z, r: Math.min(mid.r, 0.1) } : mid) });
  }

  /**
   * Everything that is worth seeing at the time `t` or later, as far as it is known. The camera is free to decide how much
   * of it fits into one picture.
   */
  at(t: number): Moment[] {
    return [...this.goals, ...this.moments.filter((m) => m.type !== 'ziel'), ...this.ways].filter((m) => m.until >= t);
  }

  dispose(): void {
    this.world?.free();
    this.world = null;
  }
}

/** Centre and size of a part as it stands. */
export function middle(p: Placement): { x: number; y: number; z: number; r: number } {
  let [low, high, wide] = [Infinity, -Infinity, 0];
  for (const b of getPart(p.part).bounds(paramsOf(p))) {
    low = Math.min(low, b.c[1] - b.h[1]);
    high = Math.max(high, b.c[1] + b.h[1]);
    wide = Math.max(wide, Math.abs(b.c[0]) + b.h[0], Math.abs(b.c[2]) + b.h[2]);
  }
  if (low > high) [low, high] = [0, 0];
  return { x: p.x, y: p.y + (low + high) / 2, z: p.z, r: Math.min(0.28, Math.max(wide * 0.7, (high - low) / 2)) };
}

/** The corners of the boxes a part consists of. */
export function corners(p: Placement, grow = 0): V3[] {
  const a = (p.yaw * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const out: V3[] = [];
  for (const b of getPart(p.part).bounds(paramsOf(p))) {
    for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1]) {
      const x = b.c[0] + i * (b.h[0] + grow);
      const z = b.c[2] + k * (b.h[2] + grow);
      out.push({ x: p.x + x * c + z * s, y: p.y + b.c[1] + j * b.h[1], z: p.z - x * s + z * c });
    }
  }
  return out;
}
