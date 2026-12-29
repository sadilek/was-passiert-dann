import { AREA, checkPlacement, goalMet, paramsOf, SimWorld } from '../sim/index.ts';
import type { LevelDef, Placement } from '../sim/index.ts';
import { matches } from './session.ts';

/** What the game can say about the machine on the table. */
export type Advice =
  /** It works as it stands. */
  | { type: 'steht' }
  /** This part comes next. `id`: it is on the table already, but does not work there. */
  | { type: 'fehlt'; next: Placement; id?: string }
  /** All that is needed stands right, and this one is in the way. */
  | { type: 'stoert'; id: string };

/** So many silent runs at most. After that the game names what is missing rather than what is wrong. */
const RUNS = 12;

const same = (a: Placement, b: Placement): boolean => {
  const [p, q] = [paramsOf(a), paramsOf(b)];
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 0.01 && a.yaw % 360 === b.yaw % 360 && Object.keys(p).every((k) => p[k] === q[k]);
};

/**
 * Finds the part to hint at. There is more than one way to build a machine, so nothing on the table is called wrong just
 * because the reference solution has it elsewhere: it is wrong only if the machine does not work with it. That takes a
 * few runs without any graphics, a slice of every frame, see advance().
 */
export class Hint {
  answer: Advice | null = null;
  private world: SimWorld | null = null;
  private plan: Generator<Placement[], Advice, boolean>;
  private readonly end: number;
  runs = 0;
  private hurried = false;

  constructor(private level: LevelDef, readonly placed: readonly Placement[]) {
    this.end = level.timeout ?? 30;
    this.plan = this.think();
    this.proceed();
  }

  /** Computes on for about `ms` milliseconds; without a limit until the answer is known. */
  advance(ms = Infinity): Advice | null {
    const stop = performance.now() + ms;
    for (let w = this.world; w; w = this.world) {
      w.step();
      w.drainEvents();
      if (w.tick % 8 === 0) { // same rhythm as Session.update()
        if (goalMet(w, this.level.goal)) this.proceed(true);
        else if (w.time >= this.end) this.proceed(false);
      }
      if (performance.now() >= stop) break;
    }
    return this.answer;
  }

  /** The player has waited long enough: no more runs but the one of the machine as it stands. From then on as after RUNS. */
  hurry(): void {
    if (this.hurried) return;
    this.hurried = true;
    if (this.runs > 1 && this.world) this.proceed(false);
  }

  dispose(): void {
    this.world?.free();
    this.world = null;
  }

  private proceed(won?: boolean): void {
    this.dispose();
    const { done, value } = won === undefined ? this.plan.next() : this.plan.next(won);
    if (done) this.answer = value;
    else {
      this.runs++;
      this.world = new SimWorld(this.level.fixed, value);
    }
  }

  private fits(p: Placement, others: readonly Placement[]): boolean {
    return !checkPlacement(p, [...this.level.fixed, ...others.filter((o) => o !== p)], this.level.area ?? AREA).length;
  }

  /** Yields the setups to run and is told whether they win. */
  private *think(): Generator<Placement[], Advice, boolean> {
    const { level } = this;
    const placed = [...this.placed];
    const sound = (list: Placement[]) => list.every((p) => this.fits(p, list));
    if (placed.length && sound(placed) && (yield placed)) return { type: 'steht' };

    const solution = level.solution.map((s, i): Placement => ({ ...s, id: `s${i + 1}` }));
    const stands = this.pairs(solution, placed);
    const extra = placed.filter((p) => ![...stands.values()].includes(p));
    /** The solution, but what is on the table stays where the player has put it, except for `not`. */
    const mixed = (not: readonly Placement[] = []) => solution.map((s) => (not.includes(s) ? s : stands.get(s) ?? s));
    const missing = solution.filter((s) => !stands.has(s));
    let wrong: Placement[] = [];
    const doubtful = solution.filter((s) => stands.has(s) && !same(s, stands.get(s)!));
    const first = solution.find((s) => missing.includes(s) || doubtful.includes(s));
    if (first && missing.includes(first) && this.fits(first, placed)) return { type: 'fehlt', next: first };
    const works = function* (this: Hint, list: Placement[]): Generator<Placement[], boolean, boolean> {
      return !this.hurried && this.runs < RUNS && sound(list) && (yield list);
    }.bind(this);

    if (doubtful.length && !(missing.length || extra.length ? yield* works(mixed()) : false)) {
      // Not everything can stay. One by one, and what works is kept for the next one.
      wrong = [...doubtful];
      for (const s of doubtful) {
        const rest = wrong.filter((q) => q !== s);
        if (yield* works(mixed(rest))) wrong = rest;
      }
      // Two parts moved together do not work one by one: then look for the single one that spoils it.
      if (wrong.length > 1) for (const s of wrong) if (yield* works(mixed([s]))) {
        wrong = [s];
        break;
      }
    }

    const open = solution.filter((s) => missing.includes(s) || wrong.includes(s));
    if (!open.length) {
      for (const e of extra) if (!(yield* works([...mixed(), e]))) return { type: 'stoert', id: e.id };
      return extra.length ? { type: 'stoert', id: extra[0]!.id } : { type: 'steht' };
    }
    const about = (s: Placement): Advice => ({ type: 'fehlt', next: s, ...(stands.has(s) ? { id: stands.get(s)!.id } : {}) });
    // Only what the player can really put there now: not into another part, and not onto one that is missing itself.
    const free = open.filter((s) => this.fits(s, placed.filter((p) => p !== stands.get(s))));
    const sure = !this.hurried && this.runs < RUNS ? free : free.filter((s) => missing.includes(s));
    if (sure.length || free.length) return about((sure[0] ?? free[0])!);
    const block = extra.find((e) => open.some((s) => this.fits(s, placed.filter((p) => p !== e && p !== stands.get(s)))));
    return block ? { type: 'stoert', id: block.id } : about(wrong[0] ?? open[0]!);
  }

  /** Which part of the solution every part on the table stands for: the closest of its kind. */
  private pairs(solution: Placement[], placed: Placement[]): Map<Placement, Placement> {
    const kind = (p: Placement) => this.level.inventory.findIndex((i) => matches(i, p));
    const all = solution.flatMap((s) => placed.filter((p) => kind(p) === kind(s) && p.part === s.part)
      .map((p) => ({ s, p, far: same(s, p) ? -1 : Math.hypot(s.x - p.x, s.y - p.y, s.z - p.z) })));
    const out = new Map<Placement, Placement>();
    const taken = new Set<Placement>();
    for (const { s, p } of all.sort((a, b) => a.far - b.far)) {
      if (out.has(s) || taken.has(p)) continue;
      out.set(s, p);
      taken.add(p);
    }
    return out;
  }
}
