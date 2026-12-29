import { TICK_RATE } from './constants.ts';
import type { GoalCondition, LevelDef, Placement, SimEvent } from './types.ts';
import { SimWorld } from './world.ts';

export function goalMet(world: SimWorld, goal: GoalCondition[]): boolean {
  return goal.length > 0 && goal.every((g) => {
    const v = world.part(g.part).state[g.state];
    return g.min !== undefined ? typeof v === 'number' && v >= g.min : Boolean(v);
  });
}

export interface RunResult {
  solved: boolean;
  /** Seconds until the goal was reached, or until the run was given up. */
  time: number;
  events: SimEvent[];
  /** Hash over all final body poses; equal inputs must give equal hashes. */
  hash: string;
}

/** Headless run used by tests, the level validator and the solver. */
export function runLevel(
  level: Pick<LevelDef, 'fixed' | 'goal' | 'timeout'>, placed: Placement[],
  opts: { keepEvents?: boolean; until?: number } = {},
): RunResult {
  const w = new SimWorld(level.fixed, placed);
  const events: SimEvent[] = [];
  const max = Math.round((opts.until ?? level.timeout ?? 30) * TICK_RATE);
  let solved = false;
  for (let i = 0; i < max && !solved; i++) {
    w.step();
    const e = w.drainEvents();
    if (opts.keepEvents) events.push(...e);
    if (i % 8 === 0) solved = goalMet(w, level.goal);
  }
  let h = 2166136261;
  const mix = (n: number) => {
    h = Math.imul(h ^ Math.round(n * 1e5), 16777619) >>> 0;
  };
  for (const b of w.bodies) {
    const p = b.alive ? b.rb.translation() : b.prevPos;
    mix(p.x);
    mix(p.y);
    mix(p.z);
  }
  const res = { solved, time: w.time, events, hash: h.toString(16) };
  w.free();
  return res;
}

export const withIds = (list: Omit<Placement, 'id'>[]): Placement[] => list.map((p, i) => ({ ...p, id: `s${i + 1}` }));
