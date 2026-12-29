import {
  AREA, attach, checkPlacement, exitsOf, feetOf, getPart, GRID, MAX_HEIGHT, overlaps, paramsOf, restHeights, snap, supportHeights, supportKind, trackJoint,
} from '../sim/index.ts';
import type { Cursor, InventoryItem, ParamSpec, Params, ParamValue, Placement } from '../sim/index.ts';
import { matches } from './session.ts';
import type { Session } from './session.ts';

export type Draft = Omit<Placement, 'id'>;
export interface EditResult { ok: boolean; /** Player-facing German sentence when something did not work. */ message?: string }

type Point = { x: number; y: number; z: number };
export interface Joined {
  group: Placement[];
  links: number;
  to: string;
  /** Where the two parts meet. */
  end: Point;
  /** False if something is in the way there. */
  free: boolean;
}

const OK: EditResult = { ok: true };
const TIGHT = 'Zum Drehen ist es hier zu eng.';
const HISTORY_LIMIT = 200;
/** By how many steps of the grid a turned track part goes up or down to join the track. */
const STEPS = 2;
/** Where a part could go, how far that is from where it was meant to be, and the height if only one will do. */
type Cell = { x: number; y?: number; z: number; d: number };
/** How far along the lane a plate makes way, metres. */
const LANE = 0.41;

/** By part and by its parameters, which stay the same object while a placement is moved about. */
const reaches = new Map<string, WeakMap<object, number>>();
const PLAIN = {};
/** Metres on the plane from the origin of a part to the farthest corner of its boxes and of what stands on it, or to its feet. */
function reach(p: Placement): number {
  let known = reaches.get(p.part);
  if (!known) reaches.set(p.part, known = new WeakMap());
  const key = p.params ?? PLAIN;
  let r = known.get(key);
  if (r === undefined) {
    const def = getPart(p.part), params = paramsOf(p);
    r = Math.max(
      0, ...def.bounds(params).map(({ c, h }) => Math.hypot(Math.abs(c[0]) + h[0], Math.abs(c[2]) + h[2])),
      ...(def.supports?.(params) ?? []).map((s) => Math.hypot(Math.abs(s.x) + s.hx, Math.abs(s.z) + s.hz)),
      ...(def.feet?.(params) ?? []).map((f) => Math.hypot(f.x, f.z)),
    ) + 0.01;
    known.set(key, r);
  }
  return r;
}
/** Those that a part of this reach at x/z can touch or stand on. Of a full table that is a handful, and only they have to be looked at closely. */
const close = (list: Placement[], x: number, z: number, r: number): Placement[] => list.filter((o) => Math.hypot(o.x - x, o.z - z) < reach(o) + r);

/** Grid offsets around a cell, nearest first. */
const OFFSETS = (() => {
  const out: [number, number][] = [];
  const n = 7;
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) if (Math.hypot(i, j) <= n) out.push([i * GRID, j * GRID]);
  return out.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
})();

/**
 * Editing rules of the build phase without any graphics: nearest valid spot, carrying along what stands on a part,
 * rotation, height, options, duplicates, undo and redo. The UI only translates gestures into these calls.
 */
export class Editor {
  selected: string | null = null;
  private past: Placement[][] = [];
  private future: Placement[][] = [];
  private base: Placement[] | null = null;
  /** A part that had to make room for a turn: where it stood before (`from`) and where it stands now. */
  private pushed: { from: Placement; now: Placement } | null = null;
  /** The part that is being turned step by step: how it lay before the first step, and how it lies now. */
  private turning: { first: Placement; now: Placement } | null = null;
  /** Parts that the player has turned. They keep that heading wherever it fits the track, even back to front. */
  readonly byHand = new Set<string>();
  private listeners = new Set<() => void>();

  constructor(readonly session: Session) {
    session.on('level', () => {
      this.past = [];
      this.future = [];
      this.base = null;
      this.pushed = this.turning = null;
      this.byHand.clear();
      this.select(null);
    });
  }

  /** Selection or history changed. */
  onChange(fn: () => void): void {
    this.listeners.add(fn);
  }
  private notify(): void {
    for (const f of this.listeners) f();
  }

  select(id: string | null): void {
    this.selected = id;
    this.notify();
  }

  get(id: string | null): Placement | undefined {
    return id ? this.session.placements.find((p) => p.id === id) : undefined;
  }
  get area(): { hx: number; hz: number } {
    return this.session.level.area ?? AREA;
  }

  // ---------------------------------------------------------------- history

  get canUndo(): boolean {
    return this.past.length > 0;
  }
  get canRedo(): boolean {
    return this.future.length > 0;
  }

  /** Starts an edit; everything until commit() becomes one undo step. */
  begin(): void {
    this.base ??= this.session.placements;
  }
  commit(): void {
    const b = this.base;
    this.base = null;
    if (b && !same(b, this.session.placements)) {
      this.past.push(b);
      if (this.past.length > HISTORY_LIMIT) this.past.shift();
      this.future = [];
    }
    if (this.selected && !this.get(this.selected)) this.selected = null;
    this.notify();
  }
  cancel(): void {
    const b = this.base;
    this.base = null;
    if (b && !same(b, this.session.placements)) this.session.setPlacements(b);
    this.notify();
  }
  undo(): boolean {
    return this.travel(this.past, this.future);
  }
  redo(): boolean {
    return this.travel(this.future, this.past);
  }
  private travel(from: Placement[][], to: Placement[][]): boolean {
    if (this.session.phase !== 'build' || this.base || !from.length) return false;
    to.push(this.session.placements);
    this.session.setPlacements(from.pop()!);
    if (this.selected && !this.get(this.selected)) this.selected = null;
    this.notify();
    return true;
  }

  // ---------------------------------------------------------------- finding a spot

  private rest(without: Iterable<string>): Placement[] {
    const skip = new Set(without);
    return [...this.session.level.fixed, ...this.session.placements.filter((p) => !skip.has(p.id))];
  }

  private groupOk(group: Placement[], rest: Placement[]): boolean {
    return group.every((p) => checkPlacement(p, [...close(rest, p.x, p.z, reach(p)), ...group.filter((o) => o !== p)], this.area).length === 0);
  }

  /**
   * Nearest allowed spot for `p` (first of `group`; the others keep their relative position) around x/z, or null.
   * `p.y` is the wanted height; parts that need ground take the closest supporting height.
   */
  nearest(group: Placement[], x: number, z: number, radius = 0.3): Placement[] | null {
    const main = group[0]!;
    const rest = this.rest(group.map((g) => g.id));
    const a = this.area;
    const cx = snap(Math.max(-a.hx, Math.min(a.hx, x)));
    const cz = snap(Math.max(-a.hz, Math.min(a.hz, z)));
    const cells: Cell[] = OFFSETS.map(([i, j]) => ({ x: snap(cx + i), z: snap(cz + j) }))
      .map((c) => ({ ...c, d: Math.hypot(c.x - cx, c.z - cz) + 0.01 * Math.hypot(c.x - x, c.z - z) }))
      .filter((c) => c.d <= radius).sort((p, q) => p.d - q.d);
    // A step to the side is what the player means who points right beside something.
    if (main.part === 'druckplatte' && radius >= 0.3) cells.splice(cells.filter((c) => c.d < GRID * 1.5).length, 0, ...this.lane({ ...main, x: cx, z: cz }, rest));
    const floating = getPart(main.part).floating;
    const up = this.onto(group, rest, { ...main, x: cx, z: cz }, { x, z });
    if (up) return up;
    for (const c of cells) {
      const heights = floating ? [snap(main.y)] : restHeights({ ...main, x: c.x, z: c.z }, close(rest, c.x, c.z, reach(main)))
        .filter((h) => c.y === undefined || Math.abs(h - c.y) < 1e-6).sort((p, q) => Math.abs(p - main.y) - Math.abs(q - main.y));
      for (const y of heights) {
        const moved = group.map((g) => ({
          ...g, x: snap(g.x + c.x - main.x), y: snap(g.y + y - main.y), z: snap(g.z + c.z - main.z),
        }));
        if (this.groupOk(moved, rest)) return moved;
      }
    }
    return null;
  }

  /**
   * A plate is there to be run over. If a part is in its way at `at`, the cells before and behind that part come first, in its
   * lane and nearest first: beside a car the plate would never be pressed.
   */
  private lane(at: Placement, rest: Placement[]): Cell[] {
    const y = restHeights(at, rest).sort((p, q) => Math.abs(p - at.y) - Math.abs(q - at.y))[0];
    return y === undefined ? [] : rest.filter((o) => getPart(o.part).category !== 'bau' && overlaps({ ...at, y }, o)).flatMap((o) => {
      const a = (o.yaw * Math.PI) / 180, [cos, sin] = [Math.cos(a), Math.sin(a)];
      const [dx, dz] = [at.x - o.x, at.z - o.z];
      // Clearly beside it: then the player means the place there.
      if (Math.abs(dx * sin + dz * cos) > GRID * 1.1) return [];
      return Array.from({ length: 33 }, (_, i) => (i - 16) * GRID).map((d) => ({ x: snap(o.x + cos * d), y: o.y, z: snap(o.z - sin * d) }));
    }).map((c) => ({ ...c, d: Math.hypot(c.x - at.x, c.z - at.z) })).filter((c) => c.d < LANE).sort((p, q) => p.d - q.d);
  }

  /**
   * Whoever points at a podest with a magnet means its foot, though the part is held by its pole. A part from the shelf counts
   * from the side of the podest too, like all others; one on the table may hang over it with its foot beside it.
   */
  private onto(group: Placement[], rest: Placement[], at: Placement, spot: { x: number; z: number }): Placement[] | null {
    const { id, part, y } = at;
    if (!getPart(part).feet) return null;
    const tops = (list: Placement[]) => supportHeights(spot.x, spot.z, list, supportKind(part)).filter((h) => h > 0 && (h === y || !this.get(id)));
    for (const h of tops(rest).sort((a, b) => Math.abs(a - y) - Math.abs(b - y))) {
      const lifted = group.map((g) => ({ ...g, y: snap(g.y + h - y) }));
      const up = this.stepUp(lifted, rest, rest.filter((o) => tops([o]).includes(h)), { ...at, y: h }, spot);
      if (up) return up;
    }
    return null;
  }
  /**
   * For parts whose foot is not below their origin: `at` is where the part would be, at a height it cannot have
   * there because the foot has left the `ground`. Moves the foot onto the ground at that height, as close to `spot` as possible.
   */
  private stepUp(group: Placement[], rest: Placement[], ground: Placement[], at: Placement, spot: { x: number; z: number }): Placement[] | null {
    const main = group[0]!;
    if (!getPart(main.part).feet || main.y <= 0 || !ground.length) return null;
    const move = (x: number, z: number) => group.map((g) => ({ ...g, x: snap(g.x + x - main.x), z: snap(g.z + z - main.z) }));
    const stands = (p: Placement, on: Placement[]) => restHeights(p, on).includes(main.y);
    if (stands(at, rest) && this.groupOk(move(at.x, at.z), rest)) return null;
    const feet = feetOf(at);
    const mid = (k: 'x' | 'z') => feet.reduce((a, f) => a + f[k], 0) / feet.length - at[k];
    const [x, z] = [spot.x - mid('x'), spot.z - mid('z')];
    const cells = OFFSETS.map(([i, j]) => ({ x: snap(x + i), z: snap(z + j) })).filter((c) => Math.hypot(c.x - x, c.z - z) < 0.12)
      .sort((p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z));
    for (const c of cells) {
      if (!stands({ ...main, ...c }, ground)) continue;
      const moved = move(c.x, c.z);
      if (this.groupOk(moved, rest)) return moved;
    }
    return null;
  }

  /** Turns a part on what it stands on; one with its foot beside its origin would swing off a podest otherwise. */
  private swing(p: Placement, spot: Placement, group: Placement[]): Placement[] | null {
    const rest = this.rest(group.map((g) => g.id));
    const feet = feetOf(spot);
    const ground = rest.filter((o) => feet.some((f) => supportHeights(f.x, f.z, [o], supportKind(p.part)).includes(spot.y)));
    const mid = (k: 'x' | 'z') => feet.reduce((a, f) => a + f[k], 0) / feet.length;
    return this.stepUp(group, rest, ground, { ...group[0]!, x: spot.x, z: spot.z }, { x: mid('x'), z: mid('z') });
  }

  /**
   * All free places where a track part would join an open end of the track on the table: its inlet on the outlet of another part or the other
   * way round. `links` counts how many ends fit, `to` is the part it joins. With `turn` false only places for the present
   * heading count. `back`: also those where the part lies back to front, outlet on outlet or inlet on inlet.
   */
  joints(group: Placement[], turn = true, back = false): Joined[] {
    return this.meetings(group, turn, back).filter((j) => j.free);
  }
  /** The same with those where something is in the way. */
  meetings(group: Placement[], turn = true, back = false): Joined[] {
    const main = group[0]!;
    const params = paramsOf(main);
    const mine = trackJoint(main.part, params);
    if (!mine && main.part !== 'trichter') return [];
    const rest = this.rest(group.map((g) => g.id));
    const found = new Map<string, Joined>();
    const offer = (to: string, x: number, y: number, z: number, yaw: number, end: Point) => {
      if (y < 0 || y > MAX_HEIGHT || (!turn && norm(yaw) !== norm(main.yaw))) return;
      const at = { x: snap(x), y: snap(y), z: snap(z) };
      const key = [at.x, at.y, at.z, norm(yaw)].join();
      const old = found.get(key);
      if (old) {
        old.links++;
        return;
      }
      const spun = turned(group, norm(yaw) - main.yaw);
      const moved = spun.map((g) => ({ ...g, x: snap(g.x + at.x - main.x), y: snap(g.y + at.y - main.y), z: snap(g.z + at.z - main.z) }));
      found.set(key, { group: moved, links: 1, to, end: { x: end.x, y: end.y, z: end.z }, free: this.groupOk(moved, rest) });
    };
    const tracks = mine ? rest.flatMap((o) => endsOf(o) ?? []) : [];
    /** Something hangs on that end already: a track has only one way on from there. */
    const taken = (e: Cursor, other: 'in' | 'outs'): boolean => tracks.some((t) => (other === 'in' ? [t.in] : t.outs).some((q) =>
      Math.hypot(q.x - e.x, q.y - e.y, q.z - e.z) < GRID / 2 && norm(q.yaw) === norm(e.yaw)));
    for (const o of rest) {
      // A funnel sits right above a pipe bend, whatever way that points.
      if (main.part === 'trichter' && o.part === 'rohr') offer(o.id, o.x, o.y + 0.25, o.z, main.yaw, { ...o, y: o.y + 0.25 });
      if (main.part === 'rohr' && o.part === 'trichter') offer(o.id, o.x, o.y - 0.25, o.z, main.yaw, o);
      const theirs = mine && endsOf(o);
      if (!theirs) continue;
      const { in: inlet, outs } = theirs;
      const enter = (end: Cursor) => {
        const { x, y, z, yaw } = attach(end, main.part, params).placement;
        offer(o.id, x, y, z, yaw, end);
      };
      const leave = (end: Cursor) => exitsOf(mine).forEach((exit, i) => {
        const yaw = norm(end.yaw - exit.turn);
        const run = attach({ x: 0, y: 0, z: 0, yaw }, main.part, params, i);
        offer(o.id, end.x - run.next.x + run.placement.x, end.y - run.next.y + run.placement.y, end.z - run.next.z + run.placement.z, yaw, end);
      });
      const facing = (end: Cursor): Cursor => ({ ...end, yaw: norm(end.yaw + 180) });
      for (const behind of outs) {
        if (taken(behind, 'in')) continue;
        enter(behind);
        if (mine!.out.y > mine!.in.y) for (const d of doorways(behind, mine!, rest)) offer(d.to ?? o.id, d.x, d.y, d.z, behind.yaw, d.to ? d.door : behind);
        if (back) leave(facing(behind));
      }
      if (taken(inlet, 'outs')) continue;
      leave(inlet);
      if (back) enter(facing(inlet));
    }
    return [...found.values()];
  }

  /**
   * Small places that are made for something: the bowl of the catapult, the basket of the pulley, the groove of a rail.
   * Where they are, not whether they are free.
   */
  seats(group: Placement[]): { x: number; y: number; z: number; to: string }[] {
    const main = group[0]!;
    if (getPart(main.part).floating) return [];
    const kind = supportKind(main.part);
    const rest = this.rest(group.map((g) => g.id));
    const out: { x: number; y: number; z: number; to: string }[] = [];
    for (const o of rest) {
      const a = (o.yaw * Math.PI) / 180;
      const [cos, sin] = [Math.cos(a), Math.sin(a)];
      for (const r of getPart(o.part).supports?.(paramsOf(o)) ?? []) {
        if (r.only === undefined) continue;
        const n = Math.ceil(Math.max(r.hx, r.hz) / GRID);
        const mid = { x: snap(o.x + r.x * cos + r.z * sin), z: snap(o.z - r.x * sin + r.z * cos) };
        for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
          const at = { x: snap(mid.x + i * GRID), y: snap(o.y + r.y), z: snap(mid.z + j * GRID) };
          if (out.some((q) => q.x === at.x && q.y === at.y && q.z === at.z)) continue;
          if (supportHeights(at.x, at.z, [o], kind).some((h) => Math.abs(h - at.y) < 1e-6)) out.push({ ...at, to: o.id });
        }
      }
    }
    return out;
  }

  /** Why `p` cannot stand exactly where it is. */
  reason(p: Placement, ignore: string[] = []): string | undefined {
    const rest = this.rest([p.id, ...ignore]);
    const name = getPart(p.part).name;
    const problems = checkPlacement(p, rest, this.area);
    if (problems.includes('ausserhalb')) return 'Zu nah an der Tischkante.';
    if (problems.includes('ueberlappt')) {
      const other = rest.find((o) => overlaps(p, o));
      return other ? `Hier ist schon etwas im Weg: ${getPart(other.part).name}.` : 'Hier ist schon etwas im Weg.';
    }
    if (problems.includes('schwebt')) return `${name} braucht festen Grund unter sich.`;
    if (problems.includes('zu-hoch')) return 'Höher geht es nicht.';
    return problems.length ? 'Hier passt es nicht.' : undefined;
  }

  /** Placed parts that stand on `id`, directly or on top of each other. */
  riders(id: string): Placement[] {
    const out: Placement[] = [];
    const visit = (base: Placement) => {
      if (!getPart(base.part).supports) return;
      for (const p of this.session.placements) {
        if (p.id === id || out.includes(p) || getPart(p.part).floating) continue;
        const on = (list: Placement[]) => restHeights(p, list).some((h) => h > 0 && Math.abs(h - p.y) < 1e-6);
        if (!on([base]) || on(this.rest([p.id, base.id]))) continue;
        out.push(p);
        visit(p);
      }
    };
    const root = this.get(id);
    if (root) visit(root);
    return out;
  }

  // ---------------------------------------------------------------- edits

  /** A new part of this inventory entry, not on the table yet. */
  draft(item: InventoryItem, y = 0): Placement {
    const def = getPart(item.part);
    const params = { ...item.preset, ...item.params };
    return {
      id: 'neu', part: def.id, x: 0, y, z: 0, yaw: 0, ...(Object.keys(params).length ? { params } : {}),
    };
  }

  place(p: Draft): EditResult & { id?: string } {
    this.begin();
    const added = this.session.add({ ...p, x: snap(p.x), y: snap(p.y), z: snap(p.z) });
    if (added) this.selected = added.id;
    this.commit();
    return added ? { ok: true, id: added.id } : { ok: false, message: this.reason({ ...p, id: 'neu' }) ?? 'Davon ist nichts mehr übrig.' };
  }

  /** Replaces placements by moved copies (same ids); adds those that are not on the table. No-op if nothing differs. */
  apply(group: Placement[]): void {
    const next = this.with(group);
    if (!same(this.session.placements, next)) this.session.setPlacements(next);
  }
  /** The layout as it is with `group` in its new place. */
  with(group: Placement[]): Placement[] {
    const by = new Map(group.map((g) => [g.id, g]));
    const old = this.session.placements;
    return [...old.map((p) => by.get(p.id) ?? p), ...group.filter((g) => !old.some((p) => p.id === g.id))];
  }

  /** One step across the grid; jumps over obstacles to the next free cell in that direction. */
  nudge(id: string, dx: number, dz: number): EditResult {
    const p = this.get(id);
    if (!p) return { ok: false };
    const group = [p, ...this.riders(id)];
    const rest = this.rest(group.map((g) => g.id));
    const floating = getPart(p.part).floating;
    for (let i = 1; i <= 60; i++) {
      const x = snap(p.x + dx * i);
      const z = snap(p.z + dz * i);
      if (Math.abs(x) > this.area.hx || Math.abs(z) > this.area.hz) break;
      const heights = floating ? [p.y] : restHeights({ ...p, x, z }, rest).reverse();
      for (const y of heights) {
        const moved = group.map((g) => ({ ...g, x: snap(g.x + x - p.x), y: snap(g.y + y - p.y), z: snap(g.z + z - p.z) }));
        if (this.groupOk(moved, rest)) return this.edit(() => this.apply(moved));
      }
    }
    return { ok: false, message: 'In dieser Richtung ist kein Platz mehr.' };
  }

  rotate(id: string, dir: number): EditResult {
    const p = this.get(id);
    if (!p) return { ok: false };
    const { yawStep: step, name } = getPart(p.part);
    if (step === 360) return { ok: false, message: `${name}: rund bleibt rund, da gibt es nichts zu drehen.` };
    const riders = this.riders(id);
    const spot = this.spotOf(p);
    const lying = this.back(p, spot, riders);
    for (let k = 1; k * step < 360; k++) {
      const group = turned(lying, dir * k * step);
      const moved = this.swing(p, spot, group) ?? this.nearest(group, spot.x, spot.z, 0.16);
      if (moved) return this.turnedInto(p, spot, moved);
      // Riders may be in the way of a turn; then only the part itself turns and they find a new spot.
      const alone = riders.length ? this.nearest([group[0]!], spot.x, spot.z, 0.01) : null;
      if (alone) return this.turnedInto(p, spot, alone);
    }
    return { ok: false, message: TIGHT };
  }

  /** Turns to exactly this angle; used by the rotation handle. Makes room and says so like `rotate`. */
  turnTo(id: string, yaw: number): EditResult {
    const p = this.get(id);
    if (!p || norm(yaw) === norm(p.yaw)) return { ok: false };
    const riders = this.riders(id);
    const spot = this.spotOf(p);
    const group = turned(this.back(p, spot, riders), norm(yaw) - p.yaw);
    const moved = this.swing(p, spot, group) ?? this.nearest(group, spot.x, spot.z, 0.16) ?? (riders.length ? this.nearest([group[0]!], spot.x, spot.z, 0.01) : null);
    return moved ? this.turnedInto(p, spot, moved) : { ok: false, message: TIGHT };
  }

  /** Where a part belongs: a turn that had no room may have pushed it aside, and it goes back as soon as it fits again. */
  private spotOf(p: Placement): Placement {
    const q = this.pushed;
    return q && same([q.now], [p]) ? q.from : p;
  }
  /** The part and what stands on it, back at the height of `spot`. */
  private back(p: Placement, spot: Placement, riders: Placement[]): Placement[] {
    return [p, ...riders].map((g) => ({ ...g, y: snap(g.y + spot.y - p.y) }));
  }
  private turnedInto(p: Placement, spot: Placement, turned: Placement[]): EditResult {
    const first = this.turning && same([this.turning.now], [p]) ? this.turning.first : p;
    const moved = this.levelled(first, turned);
    const r = this.edit(() => this.apply(moved));
    const now = this.get(p.id);
    this.turning = now ? { first, now } : null;
    const aside = now !== undefined && Math.hypot(now.x - spot.x, now.y - spot.y, now.z - spot.z) > 1e-6;
    this.pushed = aside ? { from: spot, now } : null;
    this.byHand.add(p.id);
    if (r.message || !now) return r;
    if (moved !== turned) return now.y === p.y ? r : { ...r, message: `Passt an die Bahn: Das Teil ist auf ${Math.round(now.y * 100)} cm gerückt.` };
    return aside && spot === p ? { ...r, message: 'Zu eng zum Drehen: Das Teil ist ein Stück gerückt.' } : r;
  }
  /**
   * After a turn a track part may point at an open end of the track that lies a step or two higher or lower. From above
   * nobody sees that, so it takes over the height, unless it was joined to as many ends the way it lay at `first`, before
   * the first step.
   */
  private levelled(first: Placement, group: Placement[]): Placement[] {
    const main = group[0]!;
    // Once round, and everything is as it was.
    if (!getPart(main.part).floating || main.yaw === norm(first.yaw)) return group;
    const here = (list: Joined[], p: Placement) => list.filter(({ group: [m] }) => Math.hypot(m!.x - p.x, m!.z - p.z) < 1e-6 && Math.abs(m!.y - p.y) < STEPS * GRID + 1e-6);
    const links = (list: Joined[], p: Placement) => Math.max(0, ...list.filter(({ group: [m] }) => Math.abs(m!.y - p.y) < 1e-6).map((j) => j.links));
    const before = links(here(this.meetings([first], false, true), first), first);
    for (const back of [false, true]) {
      const fits = here(this.joints(group, false, back), main);
      const least = Math.max(before, links(fits, main));
      const best = fits.filter((j) => j.links > least).sort((a, b) => b.links - a.links || Math.abs(a.group[0]!.y - main.y) - Math.abs(b.group[0]!.y - main.y))[0];
      if (best) return best.group;
      if (links(fits, main)) return group;
    }
    return group;
  }

  raise(id: string, dir: number): EditResult {
    const p = this.get(id);
    if (!p) return { ok: false };
    const def = getPart(p.part);
    const group = [p, ...this.riders(id)];
    const rest = this.rest(group.map((g) => g.id));
    const ys: number[] = [];
    if (def.floating) for (let y = p.y + dir * GRID; y >= -1e-9 && y <= MAX_HEIGHT + 1e-9; y += dir * GRID) ys.push(snap(y));
    else ys.push(...restHeights(p, rest).filter((h) => (h - p.y) * dir > 1e-6).sort((a, b) => (a - b) * dir));
    for (const y of ys) {
      const moved = group.map((g) => ({ ...g, y: snap(g.y + y - p.y) }));
      if (!this.groupOk(moved, rest)) continue;
      const r = this.edit(() => this.apply(moved));
      return def.floating && y !== ys[0] && r.ok && !r.message ? { ...r, message: `Zu eng dazwischen: Das Teil ist gleich auf ${Math.round(y * 100)} cm gerückt.` } : r;
    }
    if (!def.floating) return { ok: false, message: `${def.name} braucht festen Grund unter sich.` };
    return { ok: false, message: dir > 0 ? 'Höher geht es hier nicht.' : 'Tiefer geht es hier nicht.' };
  }

  setParam(id: string, key: string, value: ParamValue): EditResult {
    const p = this.get(id);
    if (!p) return { ok: false };
    const next = { ...p, params: { ...p.params, [key]: value } };
    const moved = this.nearest([next], p.x, p.z);
    if (!moved) return { ok: false, message: 'So herum passt es hier nicht.' };
    return this.edit(() => this.apply(moved));
  }

  remove(id: string): EditResult {
    if (!this.get(id)) return { ok: false };
    return this.edit(() => this.session.setPlacements(this.session.placements.filter((p) => p.id !== id)));
  }

  duplicate(id: string): EditResult & { id?: string } {
    const p = this.get(id);
    if (!p) return { ok: false };
    if (!this.stock(p)) return { ok: false, message: `Mehr davon gibt es hier nicht: ${getPart(p.part).name}.` };
    const box = getPart(p.part).bounds(paramsOf(p))[0]!;
    const step = Math.max(GRID, snap(box.h[0] * 2));
    const a = (p.yaw * Math.PI) / 180;
    const spot = this.nearest([{ ...p, id: 'neu' }], p.x + Math.cos(a) * step, p.z - Math.sin(a) * step, 0.36);
    if (!spot) return { ok: false, message: 'Daneben ist kein Platz.' };
    const { id: _id, ...draft } = spot[0]!;
    const r = this.place(draft);
    if (r.id && this.byHand.has(id)) this.byHand.add(r.id);
    return r;
  }

  clear(): EditResult {
    if (!this.session.placements.length) return { ok: false };
    return this.edit(() => this.session.setPlacements([]));
  }

  /** How many more of this very part (same locked options) are left. */
  stock(p: Pick<Placement, 'part' | 'params'>): number {
    return this.session.remaining().find((r) => matches(r.item, p))?.left ?? 0;
  }

  /** Options the player may change on this placement. */
  options(p: Placement): { spec: ParamSpec; value: ParamValue | undefined }[] {
    const item = this.session.level.inventory.find((i) => matches(i, p));
    const params: Params = paramsOf(p);
    return (getPart(p.part).paramSpecs ?? [])
      .filter((s) => !(s.key in (item?.params ?? {}))).map((spec) => ({ spec, value: params[spec.key] }));
  }

  /** Runs one change, then drops or removes everything that lost its footing. */
  private edit(change: () => void): EditResult {
    if (this.session.phase !== 'build') return { ok: false };
    const nested = this.base !== null;
    this.begin();
    change();
    const message = this.settle();
    if (!nested) this.commit();
    return message ? { ok: true, message } : OK;
  }

  /** Parts whose support vanished slide to the nearest free spot; without one they go back to the tray. */
  settle(): string | undefined {
    const gone: string[] = [];
    let slid = 0;
    for (let guard = 0; guard < 50; guard++) {
      const bad = this.session.invalid()[0];
      if (!bad) break;
      const spot = this.nearest([bad], bad.x, bad.z, 0.35);
      if (spot) {
        this.apply(spot);
        slid++;
      } else {
        gone.push(getPart(bad.part).name);
        this.session.setPlacements(this.session.placements.filter((p) => p.id !== bad.id));
      }
    }
    if (gone.length) return `Kein Platz mehr, zurück in der Leiste: ${gone.join(', ')}.`;
    return slid ? 'Was darauf stand, ist heruntergerutscht.' : undefined;
  }
}

/** Where a ball enters and leaves a track part on the table; null if it is no track or stands askew. */
function endsOf(o: Placement): { in: Cursor; outs: Cursor[] } | null {
  const params = paramsOf(o);
  const joint = trackJoint(o.part, params);
  if (!joint || o.yaw % 90 !== 0) return null;
  // By running a cursor through it.
  const entry = attach({ x: 0, y: 0, z: 0, yaw: o.yaw }, o.part, params);
  const inlet = { x: o.x - entry.placement.x, y: o.y - entry.placement.y, z: o.z - entry.placement.z, yaw: o.yaw };
  return { in: inlet, outs: exitsOf(joint).map((_, i) => attach(inlet, o.part, params, i).next) };
}

/** Metres of bare table across which a ball still gets to the door of a lift, and by which it may drop from the exit. */
const APPROACH = 0.8;
const DROP = 0.2;
/**
 * More places for a lift behind an open end of the track. It cannot hang in the air: on the ground a step below the end the
 * ball drops in, and right before the edge of a block (`to`) in line with the track it rolls up to the door and gets out on top.
 */
function doorways(end: Cursor, lift: { in: Point; out: Point }, rest: Placement[]): (Point & { to?: string; door: Point })[] {
  const a = (end.yaw * Math.PI) / 180;
  const [dx, dz] = [Math.round(Math.cos(a)), -Math.round(Math.sin(a))];
  // `way`: from the end of the track to the middle of the lift.
  const at = (way: number, y: number) => ({ x: end.x + dx * way, y, z: end.z + dz * way, door: { x: end.x + dx * (way + lift.in.x), y, z: end.z + dz * (way + lift.in.x) } });
  const out: ReturnType<typeof doorways> = [at(-lift.in.x, end.y - GRID)];
  for (const o of rest) {
    if (getPart(o.part).category !== 'bau' || o.yaw % 90 !== 0) continue;
    const { c, h } = getPart(o.part).bounds(paramsOf(o))[0]!;
    const along = (o.yaw - end.yaw) % 180 === 0;
    const side = Math.abs((o.x - end.x) * dz - (o.z - end.z) * dx);
    const way = (o.x - end.x) * dx + (o.z - end.z) * dz - h[along ? 0 : 2] - lift.out.x;
    const gap = way + lift.in.x;
    if (side > h[along ? 2 : 0] - GRID / 2 || gap < -1e-6 || gap > APPROACH) continue;
    for (const y of [end.y, end.y - GRID]) {
      const drop = y + lift.out.y - (o.y + c[1] + h[1]);
      if (drop < -1e-6 || drop > DROP + 1e-6) continue;
      out.push({ ...at(way, y), to: o.id });
      // With no more than a step between door and track it joins both.
      if (gap > 1e-6 && gap < GRID + 1e-6) out.push(at(way, y));
    }
  }
  return out;
}

const norm = (yaw: number): number => ((yaw % 360) + 360) % 360;

/** The first part turns on the spot, the others travel around it. In 45° steps they stay where they are. */
export function turned(group: Placement[], turn: number): Placement[] {
  const p = group[0]!;
  return [{ ...p, yaw: norm(p.yaw + turn) }, ...group.slice(1).map((r) => (turn % 90 ? r : spin(r, p, turn)))];
}

function spin(r: Placement, around: Placement, turn: number): Placement {
  const a = (turn * Math.PI) / 180;
  const c = Math.round(Math.cos(a));
  const s = Math.round(Math.sin(a));
  const dx = r.x - around.x;
  const dz = r.z - around.z;
  const yaw = turn % getPart(r.part).yawStep === 0 ? norm(r.yaw + turn) : r.yaw;
  return { ...r, x: snap(around.x + dx * c + dz * s), z: snap(around.z - dx * s + dz * c), yaw };
}

const same = (a: Placement[], b: Placement[]): boolean =>
  a === b || (a.length === b.length && JSON.stringify(a) === JSON.stringify(b));
