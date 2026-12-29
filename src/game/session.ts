import { AREA, checkPlacement, DT, getPart, goalMet, hasPart, qYaw, SimWorld } from '../sim/index.ts';
import type { InventoryItem, LevelDef, Params, Placement, PlacementProblem, SimEvent } from '../sim/index.ts';

/** Seconds without a change after which the world of the next run is built. By then the forecast of the camera (App.foresee) has its own. */
const REST = 0.8;
/** Whether physics has run at all since the page was opened, see prepare(). */
let rehearsed = false;

export type Phase = 'build' | 'run' | 'won' | 'failed';

export interface SessionEvents {
  /** New level loaded; placements are empty. */
  level: (l: LevelDef) => void;
  /** Placements changed; `world` was rebuilt. */
  change: () => void;
  phase: (p: Phase) => void;
  sim: (e: SimEvent) => void;
  /** After every step of the simulation, 240 times per simulated second: for what must not depend on the frame rate. */
  step: () => void;
}

/**
 * Game state of one level without any graphics: build phase, run, result. In the build phase `world` is an un-stepped
 * SimWorld of the current layout, so views always read poses from the same place.
 */
export class Session {
  level!: LevelDef;
  placements: Placement[] = [];
  world!: SimWorld;
  phase: Phase = 'build';
  /** Playback speed: 0.25, 0.5, 1, 2. */
  speed = 1;
  /** Interpolation factor for views. */
  alpha = 1;
  attempts = 0;
  /** Simulated seconds for which nothing has moved during the current run. */
  quietFor = 0;
  private quietKey = '';
  private acc = 0;
  private nextId = 1;
  /** The world of the next run, and what it was built from. */
  private spare: { world: SimWorld; level: LevelDef; placements: Placement[] } | null = null;
  /** Seconds since the last change. */
  private rested = 0;
  /** Something is in the player's hand: no time now to build a world in advance. */
  held = false;
  private listeners: { [K in keyof SessionEvents]: Set<SessionEvents[K]> } = {
    level: new Set(), change: new Set(), phase: new Set(), sim: new Set(), step: new Set(),
  };

  on<K extends keyof SessionEvents>(type: K, fn: SessionEvents[K]): () => void {
    this.listeners[type].add(fn);
    return () => this.listeners[type].delete(fn);
  }
  private emit<K extends keyof SessionEvents>(type: K, ...a: Parameters<SessionEvents[K]>): void {
    for (const f of this.listeners[type]) (f as (...x: Parameters<SessionEvents[K]>) => void)(...a);
  }

  /** `placed` restores an earlier layout; entries that are unknown, not in the inventory or invalid are skipped. */
  load(level: LevelDef, placed: Omit<Placement, 'id'>[] = []): void {
    this.level = level;
    this.placements = [];
    for (const p of placed) {
      if (!hasPart(p.part) || !this.remaining().some((r) => r.left > 0 && matches(r.item, p))) continue;
      this.placements.push({ ...p, id: `p${this.nextId++}` });
    }
    // Supports may come later in the list than what stands on them, so check at the end, until nothing changes.
    // Of two parts in the same place the first one stays.
    for (let before = -1; before !== this.placements.length;) {
      before = this.placements.length;
      for (const p of [...this.placements].reverse()) if (this.check(p).length) this.placements = this.placements.filter((o) => o !== p);
    }
    this.attempts = 0;
    this.phase = 'build';
    this.rebuild();
    this.emit('level', level);
    this.emit('phase', 'build');
  }

  /** Items still available, in inventory order. */
  remaining(): { item: InventoryItem; left: number }[] {
    const used = this.placements.map((p) => p);
    return this.level.inventory.map((item) => {
      let left = item.count;
      for (let i = used.length - 1; i >= 0 && left > 0; i--) {
        if (matches(item, used[i]!)) {
          used.splice(i, 1);
          left--;
        }
      }
      return { item, left };
    });
  }

  check(p: Placement): PlacementProblem[] {
    return checkPlacement(p, [...this.level.fixed, ...this.placements.filter((o) => o.id !== p.id)], this.level.area ?? AREA);
  }

  /** Placements that became invalid, e.g. because their support was removed. */
  invalid(): Placement[] {
    return this.placements.filter((p) => this.check(p).length > 0);
  }

  /** Adds a part. Returns null if it is not in the inventory any more or the spot is not allowed. */
  add(p: Omit<Placement, 'id'>): Placement | null {
    if (this.phase !== 'build' || !hasPart(p.part)) return null;
    if (!this.remaining().some((r) => r.left > 0 && matches(r.item, p))) return null;
    const full: Placement = { ...p, id: `p${this.nextId++}` };
    if (this.check(full).length) return null;
    this.placements = [...this.placements, full]; // never in place: the undo history keeps the old arrays
    this.rebuild();
    this.emit('change');
    return full;
  }

  /** Moves/rotates/reconfigures a placed part; false if the new pose is not allowed. */
  move(id: string, to: Partial<Pick<Placement, 'x' | 'y' | 'z' | 'yaw'>> & { params?: Params }): boolean {
    const i = this.placements.findIndex((p) => p.id === id);
    if (this.phase !== 'build' || i < 0) return false;
    const next = { ...this.placements[i]!, ...to };
    if (this.check(next).length) return false;
    this.placements = this.placements.with(i, next);
    this.rebuild();
    this.emit('change');
    return true;
  }

  removePart(id: string): boolean {
    const i = this.placements.findIndex((p) => p.id === id);
    if (this.phase !== 'build' || i < 0) return false;
    this.placements = this.placements.toSpliced(i, 1);
    this.rebuild();
    this.emit('change');
    return true;
  }

  /** Id for a placement that is about to be inserted with setPlacements(). */
  newId(): string {
    return `p${this.nextId++}`;
  }

  /** Replaces the whole layout (drag preview, undo, redo). The caller is responsible for its validity. */
  setPlacements(list: Placement[]): void {
    if (this.phase !== 'build') return;
    this.placements = [...list];
    this.rebuild();
    this.emit('change');
  }

  /**
   * Shows placed parts somewhere else, also between the cells of the grid, and leaves the layout as it is. For a part in the
   * hand, which has to be where the pointer is in every picture: a new world for every step takes a tablet several of them.
   * Whoever puts the part down calls setPlacements().
   */
  show(list: readonly Placement[]): void {
    if (this.phase !== 'build') return;
    for (const p of list) {
      const part = this.world.parts.get(p.id);
      if (part) this.world.displace(part, { x: p.x, y: p.y, z: p.z }, qYaw(p.yaw));
    }
  }

  clear(): void {
    if (this.phase !== 'build') return;
    this.placements = [];
    this.rebuild();
    this.emit('change');
  }

  start(): boolean {
    if (this.phase !== 'build' || this.invalid().length) return false;
    this.rebuild(this.spare);
    this.attempts++;
    this.acc = 0;
    this.quietFor = 0;
    this.quietKey = '';
    this.setPhase('run');
    return true;
  }

  /** Back to the build phase with the same layout. */
  reset(): void {
    this.rebuild();
    this.setPhase('build');
  }

  /** Advances the run by wall-clock seconds. Call once per frame. */
  update(seconds: number): void {
    if (this.phase === 'build') return this.prepare(seconds);
    this.acc += Math.min(seconds, 0.1) * this.speed;
    while (this.acc >= DT) {
      this.acc -= DT;
      this.world.step();
      for (const e of this.world.drainEvents()) this.emit('sim', e);
      this.emit('step');
      if (this.phase === 'run' && this.world.tick % 8 === 0) {
        if (goalMet(this.world, this.level.goal)) this.setPhase('won');
        else if (this.world.time >= (this.level.timeout ?? 30)) this.setPhase('failed');
      }
      if (this.world.tick % 24 === 0) this.quietFor = this.moving() ? 0 : this.quietFor + 24 * DT;
    }
    this.alpha = this.acc / DT;
  }

  /**
   * A big machine takes a tablet as long as a whole picture to build, and whoever presses start should see it move at once.
   * The run always gets a world of its own: the views have asked the present one many things, and nobody can say whether that
   * leaves no trace in it.
   *
   * The very first step of a page takes many times as long as all others, because the browser only then translates what it
   * needs for it. So one world is there just to try that out, and the next picture brings the one for the run.
   */
  private prepare(seconds: number): void {
    if (this.held) return;
    this.rested += seconds;
    if (this.rested < REST || !this.placements.length || (this.spare && rehearsed)) return;
    if (this.spare) {
      this.spare.world.step();
      this.spare.world.free();
      this.spare = null;
      rehearsed = true;
      return;
    }
    this.spare = { world: new SimWorld(this.level.fixed, this.placements), level: this.level, placements: this.placements };
  }

  /** Something on the table moves, or a part still counts, burns or melts. */
  private moving(): boolean {
    const key = JSON.stringify([...this.world.parts.values()].map((p) => ({ ...p.state, spin: 0, phase: 0 })));
    const changed = key !== this.quietKey;
    this.quietKey = key;
    return changed || this.world.bodies.some((b) => {
      if (!b.alive || b.rb.isFixed() || b.rb.translation().y < -0.3) return false;
      const v = b.rb.linvel();
      const w = b.rb.angvel();
      return Math.hypot(v.x, v.y, v.z) > 0.02 || Math.hypot(w.x, w.y, w.z) > 0.2;
    });
  }

  private setPhase(p: Phase): void {
    this.phase = p;
    this.emit('phase', p);
  }

  private retired: SimWorld[] = [];
  /** Call when nobody loads anything from an earlier world any more. The last one stays: what the run has left behind reads it. */
  release(): void {
    while (this.retired.length > 1) this.retired.shift()!.free();
  }
  /** @param ready a world that nobody has used yet */
  private rebuild(ready: Session['spare'] = null): void {
    // Views load their models asynchronously and may still read poses of the previous world, so it is freed later, see release().
    if (this.world) this.retired.push(this.world);
    while (this.retired.length > 24) this.retired.shift()!.free();
    const fits = ready?.level === this.level && ready.placements === this.placements;
    if (!fits) this.spare?.world.free();
    this.world = fits ? ready.world : new SimWorld(this.level.fixed, this.placements);
    this.spare = null;
    this.rested = 0;
    this.alpha = 1;
  }
}

export function matches(item: InventoryItem, p: Pick<Placement, 'part' | 'params'>): boolean {
  if (item.part !== p.part) return false;
  const params = { ...getPart(p.part).defaultParams, ...p.params };
  return Object.entries(item.params ?? {}).every(([k, v]) => params[k] === v);
}
