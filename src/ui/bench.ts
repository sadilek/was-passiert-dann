import { getPart, GRID, MAX_HEIGHT, paramsOf, restHeights, snap, supportHeights, supportKind } from '../sim/index.ts';
import type { InventoryItem, Placement } from '../sim/index.ts';
import { middle } from '../game/forecast.ts';
import { turned } from '../game/editor.ts';
import type { Editor, Joined } from '../game/editor.ts';
import { blocked, convex, corners, distance, samples } from './stage.ts';
import type { Stage } from './stage.ts';
import { clamp } from './dom.ts';
import { Glide } from './glide.ts';
import { sound } from './sound.ts';

export interface BenchHost {
  /** False while the machine runs or a page lies on top. */
  active(): boolean;
  /** Is this screen point on the tray? */
  overTray(x: number, y: number): boolean;
  /** Something is being carried: over the tray, over the table or nowhere. null = hands are empty. */
  carrying(c: {
    part: Placement; fresh: boolean; over: 'leiste' | 'tisch' | 'luft'; x: number; y: number;
    /** Chosen by a tap on the shelf; the next touch of the table puts it there. */
    tapped: InventoryItem | null;
  } | null): void;
  /** Short sentence for the player; `box` places it next to a part on the screen. null clears. */
  say(text: string | null, box?: { x0: number; y0: number; x1: number; y1: number }): void;
  /** A fixed part was clicked (null: somewhere else). */
  inspect(id: string | null): void;
  did(what: 'gesetzt' | 'bewegt' | 'gedreht' | 'gehoben' | 'geloescht' | 'blick'): void;
  /** A part was let go where it cannot stand; it goes back to the shelf (item) or to `home` on the table. */
  back(part: Placement, item: InventoryItem | null, from: { x: number; y: number }, home: { x: number; y: number } | null): void;
}

interface Carry {
  /** The part itself, then everything that stands on it. */
  group: Placement[];
  item: InventoryItem | null;
  how: 'ziehen' | 'klicken' | 'tasten';
  pointer: number;
  touch: boolean;
  x: number;
  y: number;
  /** Table offset between pointer and part origin, kept while dragging so that nothing jumps. */
  grab: { x: number; z: number };
  /** The same in pixels, for when the pointer is not over the table. */
  hold: { x: number; y: number };
  /** Height above the supporting surface, for fresh floating parts. */
  lift: number;
  spot: Placement[] | null;
  want: Placement;
  over: 'leiste' | 'tisch' | 'luft';
  /** The part it is going to rest in or join; lights up. */
  onto: string | null;
  dirty: boolean;
  /** The player turned the part by hand: from then on track joints must not turn it any more. */
  turned: boolean;
  /** Alt: ignore track joints. */
  alt: boolean;
  second: { id: number; angle: number } | null;
  /** Pixels the part floats above the fingertip, so that the finger does not cover it, and since when. */
  float: number;
  since: number;
  /** For parts from the table: how far the finger has been from where it touched. The part only rises on a longer way. */
  start: { x: number; y: number } | null;
  way: number;
  /** A finger that has touched the table to put down a tapped part and has not moved yet. */
  tap: boolean;
  /** Where the foot of the part is without the grid, and the pixel that means it. */
  free: Point | null;
  eye: { x: number; y: number };
  glide: Glide;
  /** The part as it is shown in this picture, null if it is not over the table. */
  shown: Placement | null;
  /** Parts from the table: where they stand if they are let go now, and whether the world has been built for that. */
  put: Placement[] | null;
  built: boolean;
  /** Where the pointer has come to rest, and when. */
  still: { x: number; y: number; t: number };
  /** What has been found out for this `group`, see once(). */
  known: { group: Placement[] | null; by: Map<string, unknown> };
}
/** What every carry begins with. */
const fresh = (x: number, y: number): Pick<Carry, 'free' | 'eye' | 'glide' | 'shown' | 'put' | 'built' | 'still' | 'known'> => ({
  free: null, eye: { x, y }, glide: new Glide(), shown: null, put: null, built: true, still: { x, y, t: performance.now() },
  known: { group: null, by: new Map() },
});
/** With both, a drag takes the own part `id` and a tap means the fixed one. */
interface Press { id: string | null; fixed: string | null; pointer: number; x: number; y: number; touch: boolean; time: number; moved: boolean }

const MOUSE_SLOP = 4;
const TOUCH_SLOP = 9;
/** Parts float this far above the fingertip. Milliseconds until a new part is up there. */
const FINGER = 64;
const RISE = 160;
/**
 * Pixels between which a part from the table rises above the finger. Shorter ways are corrections by a cell or two, and
 * there it has to stay exactly where it was grabbed.
 */
const NUDGE = 48;
const TRAVEL = 150;
/**
 * Milliseconds after which a pointer has come to rest that has moved by less than so many pixels. Then the world is built for the place where the part
 * is: posts, cables and what else depends on it. In the middle of a movement there is no time for that.
 */
const REST = 150;
const TREMBLE = 3;
/** How far next to a thin part a finger may be. Metres on screen within which seats and track ends attract. */
const THIN_REACH = 26;
/** Own parts within this many pixels of a finger that has hit nothing of its own, and the same around the outline of all their boxes. */
const REACH = 30;
const AROUND = 18;
const PULL = { joint: 0.13, seat: 0.1, ball: 0.07, unseen: 0.2 };
/** A finger right on an open end means it as well, but not as surely as the end of the part itself. */
const FINGERTIP = 0.05;
/** Track ends whose distances differ by less look equally close. */
const ALIKE = 0.025;
/** Cells around a hidden place in which a visible one is looked for. */
const SIGHT = 12;
/** Metres from the middle of a ball at which a block on both sides makes a pit. */
const WALL = 0.08;
/** How much of a height is seen from the usual seat. */
const SLANTED = 0.7;
/** Metres around the middle of a small block's top within which the same kind of block goes right on top of it. */
const MIDDLE = 0.07;
/** Metres above the ground up to which something is so low that a plate held over it is meant for its lane. */
const LOW = 0.11;
/** Two ends that are closer than this in the picture look joined. */
const SHAM = 0.05;

type Point = { x: number; y: number; z: number };

const isBlock = (p: Placement): boolean => getPart(p.part).category === 'bau';
/** Half the length and half the width of a part's footprint, the longer one first. */
function sides(p: Placement): [number, number] {
  const boxes = getPart(p.part).bounds(paramsOf(p));
  const half = ([0, 2] as const).map((i) => Math.max(...boxes.map(({ c, h }) => Math.abs(c[i]) + h[i])));
  return [Math.max(...half), Math.min(...half)];
}
const topOf = (p: Placement): number => snap(p.y + Math.max(...getPart(p.part).bounds(paramsOf(p)).map(({ c, h }) => c[1] + h[1])));
/** Is this block no bigger than the one that is to stand on it? */
const stacks = (p: Placement, below: Placement): boolean => isBlock(p) && isBlock(below) && sides(below).every((half, i) => half <= sides(p)[i]!);

/**
 * All gestures on the 3D table during the build phase. Listens on window in the capture phase: whatever belongs to a
 * part is swallowed before the camera controls on the canvas can see it, everything else reaches the camera untouched.
 * So a gesture is always either "part" or "camera", decided once at pointerdown.
 */
export class Bench {
  carry: Carry | null = null;
  private press: Press | null = null;
  private start = { x: 0, y: 0 };
  private hover: string | null = null;
  private pointer = { x: -1, y: -1, fresh: false, inside: false };
  private wheel = 0;
  private wheelAt = 0;
  private view = 0;
  private get canvas(): HTMLCanvasElement {
    return this.stage.canvas;
  }

  constructor(private stage: Stage, private editor: Editor, private host: BenchHost) {
    const o = { capture: true, passive: false } as const;
    window.addEventListener('pointerdown', (e) => this.down(e), o);
    window.addEventListener('pointermove', (e) => this.move(e), o);
    window.addEventListener('pointerup', (e) => this.up(e), o);
    window.addEventListener('pointercancel', (e) => this.lost(e), o);
    window.addEventListener('wheel', (e) => this.onWheel(e), o);
    window.addEventListener('blur', () => this.cancel());
    for (const type of ['keydown', 'keyup'] as const) window.addEventListener(type, (e) => {
      if (e.key !== 'Alt' || !this.carry) return;
      e.preventDefault();
      this.carry.alt = e.altKey;
      this.carry.dirty = true;
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // ---------------------------------------------------------------- picking up

  /** Starts carrying a part from the tray. */
  take(item: InventoryItem, how: Carry['how'], e?: { x: number; y: number; id?: number; touch?: boolean }): void {
    if (!this.host.active()) return;
    this.cancel();
    this.editor.select(null);
    // The shelf button must not keep the keyboard: Space means "start", not "take another one".
    this.canvas.focus({ preventScroll: true });
    const draft = this.editor.draft(item);
    // Same orientation as the last one of its kind: rows and paths are mostly built in one go.
    const last = [...this.editor.session.placements].reverse().find((p) => p.part === item.part);
    if (last) draft.yaw = last.yaw;
    let start = draft;
    if (how === 'tasten') {
      const at = last ?? { x: 0, z: 0 };
      start = this.editor.nearest([draft], at.x, at.z, 0.4)?.[0] ?? draft;
    }
    this.carry = {
      group: [start], item, how, pointer: e?.id ?? -1, touch: e?.touch ?? false, x: e?.x ?? 0, y: e?.y ?? 0,
      grab: { x: 0, z: 0 }, hold: { x: 0, y: 0 }, lift: 0, spot: null, want: start, over: 'luft', onto: null, dirty: true, turned: false, alt: false,
      second: null, float: e?.touch ? FINGER : 0, since: 0, start: null, way: 0, tap: false, ...fresh(e?.x ?? 0, e?.y ?? 0),
    };
    this.editor.session.held = true;
    sound.ui('nehmen');
    this.update();
  }

  private lift(p: Press): void {
    const main = this.editor.get(p.id);
    if (!main) return;
    this.editor.select(null);
    this.editor.begin();
    const group = [main, ...this.editor.riders(main.id)];
    const hit = this.stage.onPlane(p.x, p.y, main.y);
    // Small parts disappear under a finger, so they are lifted out from below it. Large ones stay where they were grabbed.
    const box = this.stage.screenBox(main);
    const small = clamp((220 - Math.max(box.x1 - box.x0, box.y1 - box.y0)) / 90, 0, 1);
    const foot = this.stage.project(main);
    this.carry = {
      group, item: null, how: 'ziehen', pointer: p.pointer, touch: p.touch, x: p.x, y: p.y,
      grab: hit ? { x: main.x - hit.x, z: main.z - hit.z } : { x: 0, z: 0 }, hold: { x: foot.x - p.x, y: foot.y - p.y },
      lift: 0, spot: group, want: main, over: 'tisch', onto: null, dirty: true, turned: false, alt: false, second: null,
      float: p.touch ? small * clamp(box.y1 - p.y + 26, 0, FINGER + 30) : 0, since: 0, start: { x: p.x, y: p.y }, way: 0, tap: false, ...fresh(p.x, p.y), put: group,
    };
    this.editor.session.held = true;
    sound.ui('nehmen');
  }

  // ---------------------------------------------------------------- pointer

  /** What a finger here means: a placed part (`id`), a fixed one that can only be explained, or both (see Press). */
  private target(x: number, y: number, touch: boolean): { id: string | null; fixed: string | null } {
    const s = this.editor.session;
    const { stage } = this;
    const hit = stage.engine.pick(...stage.toNdc(x, y)).part;
    const placed = this.editor.get(hit) ?? null;
    // The legs of a track part are no reason to take it for the thing that was meant: only its body counts as a hit.
    const solid = placed !== null && stage.near(x, y, [placed], touch ? 8 : 3) !== null;
    // A fuse next to a cannon: nobody hits those few pixels, so close to it the fuse wins.
    const slender = stage.thin(x, y, s.placements, touch ? THIN_REACH : 7);
    if (slender && slender.id !== hit && (!solid || this.nearer(slender, placed!, x, y))) return { id: slender.id, fixed: null };
    // What is selected has its ring and its knobs around it, so it is meant, even if a leg stands in front of it.
    const chosen = this.editor.get(this.editor.selected);
    if (chosen && !solid && stage.near(x, y, [chosen], touch ? 16 : 4)) return { id: chosen.id, fixed: null };
    if (placed) return { id: placed.id, fixed: null };
    // A near miss counts, unless the pointer is exactly on a fixed part.
    const near = hit ? null : stage.near(x, y, s.placements, touch ? AROUND : 5);
    if (near) return { id: near, fixed: null };
    const fixed = hit ?? stage.near(x, y, s.level.fixed, touch ? 14 : 3);
    return { id: touch ? this.beside(x, y) : null, fixed };
  }

  /** The own part closest to a finger that has missed it. What stands completely behind something fixed is not meant. */
  private beside(x: number, y: number): string | null {
    const { stage } = this;
    const s = this.editor.session;
    const eye = stage.engine.camera.position;
    let best: { id: string; gap: number } | null = null;
    for (const p of s.placements) {
      const pts = corners(p).map((c) => stage.project(c));
      if (pts.some((q) => !q.ok)) continue;
      // Between the arms of a curve means the curve, next to it only close to an arm.
      let gap = distance(convex(pts), x, y) + REACH - AROUND;
      for (let i = 0; i < pts.length; i += 8) gap = Math.min(gap, distance(convex(pts.slice(i, i + 8)), x, y));
      if (gap > REACH || (best && gap >= best.gap)) continue;
      if (samples(p).some((q) => !blocked(eye, q, s.level.fixed))) best = { id: p.id, gap };
    }
    return best?.id ?? null;
  }

  /** Is the pointer closer to a thin part than to the middle of the big one it touches? */
  private nearer(slender: { id: string; gap: number }, big: Placement, x: number, y: number): boolean {
    const b = this.stage.screenBox(big);
    return slender.gap < Math.min(Math.hypot(x - (b.x0 + b.x1) / 2, y - (b.y0 + b.y1) / 2), Math.min(b.x1 - b.x0, b.y1 - b.y0) / 4);
  }

  private down(e: PointerEvent): void {
    if (!this.host.active()) return;
    const c = this.carry;
    if (c?.how === 'ziehen') {
      // A second finger turns the carried part and must never reach the camera.
      if (e.target === this.canvas) swallow(e);
      if (c.touch && e.pointerType === 'touch' && !c.second) c.second = { id: e.pointerId, angle: Math.atan2(e.clientY - c.y, e.clientX - c.x) };
      return;
    }
    if (e.target !== this.canvas) return;
    this.canvas.focus({ preventScroll: true });
    if (c?.how === 'klicken' && e.pointerType === 'touch') {
      // The part was tapped on the shelf. This finger puts it down where it lands, or drags it on.
      swallow(e);
      Object.assign(c, { how: 'ziehen', touch: true, pointer: e.pointerId, x: e.clientX, y: e.clientY, float: 0, tap: true, dirty: true } satisfies Partial<Carry>);
      this.start = { x: e.clientX, y: e.clientY };
      return;
    }
    if (this.press) {
      // Second finger before a drag began: it was meant as a pinch, so hand both fingers to the camera.
      const first = this.press;
      this.press = null;
      if (first.id && e.pointerType === 'touch') this.forward(first);
      return;
    }
    const touch = e.pointerType === 'touch';
    const t = c || e.button !== 0 ? { id: null, fixed: null } : this.target(e.clientX, e.clientY, touch);
    this.press = { ...t, pointer: e.pointerId, x: e.clientX, y: e.clientY, touch, time: e.timeStamp, moved: false };
    if (e.button !== 0) this.press = null;
    if (t.id) swallow(e);
  }

  private move(e: PointerEvent): void {
    this.pointer = { x: e.clientX, y: e.clientY, fresh: true, inside: e.target === this.canvas && e.buttons === 0 && e.pointerType !== 'touch' };
    const c = this.carry;
    if (c) {
      if (c.second?.id === e.pointerId) this.twist(c, e);
      else if (c.how === 'ziehen' ? e.pointerId === c.pointer : e.buttons === 0) this.follow(c, e);
      if (c.how === 'ziehen') swallow(e);
      return;
    }
    const p = this.press;
    if (!p || p.pointer !== e.pointerId || p.moved) return;
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < (p.touch ? TOUCH_SLOP : MOUSE_SLOP)) return;
    p.moved = true;
    if (!p.id) return;
    this.press = null;
    this.lift(p);
    if (this.carry) {
      this.carry.x = e.clientX;
      this.carry.y = e.clientY;
    }
  }

  private follow(c: Carry, e: PointerEvent): void {
    if (c.tap) {
      if (Math.hypot(e.clientX - this.start.x, e.clientY - this.start.y) < TOUCH_SLOP) return;
      Object.assign(c, { tap: false, float: FINGER, since: performance.now() } satisfies Partial<Carry>);
    }
    if (c.how === 'tasten' && Math.hypot(e.movementX, e.movementY) < 3) return;
    if (c.how === 'tasten') c.how = 'klicken';
    c.x = e.clientX;
    c.y = e.clientY;
    c.glide.point(e.timeStamp, c.x, c.y);
    if (Math.hypot(c.x - c.still.x, c.y - c.still.y) > TREMBLE) c.still = { x: c.x, y: c.y, t: performance.now() };
    if (c.start) c.way = Math.max(c.way, Math.hypot(c.x - c.start.x, c.y - c.start.y));
    c.alt = e.altKey;
    c.dirty = true;
  }

  private twist(c: Carry, e: PointerEvent): void {
    const a = Math.atan2(e.clientY - c.y, e.clientX - c.x);
    let d = a - c.second!.angle;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    if (Math.abs(d) < 0.6) return;
    c.second!.angle = a;
    this.turn(d > 0 ? -1 : 1);
  }

  private up(e: PointerEvent): void {
    const c = this.carry;
    if (c?.second?.id === e.pointerId) {
      c.second = null;
      return;
    }
    if (c?.how === 'ziehen') {
      if (e.pointerId !== c.pointer) return;
      swallow(e);
      this.follow(c, e);
      // A tap next to the table or on an occupied place keeps the part in the hand.
      if (c.tap) c.how = 'klicken';
      this.drop();
      return;
    }
    const p = this.press;
    this.press = null;
    if (!p || p.pointer !== e.pointerId) return;
    if (p.moved) {
      if (!p.id) this.host.did('blick');
      return;
    }
    if (c) {
      c.x = e.clientX;
      c.y = e.clientY;
      c.dirty = true;
      c.how = 'klicken';
      this.drop(e.shiftKey);
      return;
    }
    if (p.id) swallow(e);
    if (p.id && !p.fixed) {
      this.editor.select(p.id);
      this.host.inspect(null);
      sound.ui('klick');
    } else {
      this.editor.select(null);
      this.host.inspect(p.fixed);
    }
  }

  private lost(e: PointerEvent): void {
    if (this.press?.pointer === e.pointerId) this.press = null;
    if (this.carry?.how === 'ziehen' && this.carry.pointer === e.pointerId) this.cancel();
  }

  /** Replays a swallowed pointerdown for the camera controls. */
  private forward(p: Press): void {
    this.canvas.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: p.pointer, pointerType: 'touch', clientX: p.x, clientY: p.y, button: 0, buttons: 1, isPrimary: true, bubbles: false,
    }));
  }

  private onWheel(e: WheelEvent): void {
    if (!this.carry) return;
    swallow(e);
    // Trackpads send many small steps: collect them, and do not spin faster than one step every 110 ms.
    this.wheel += e.deltaMode === 0 ? e.deltaY : e.deltaY * 40;
    if (Math.abs(this.wheel) < 40 || e.timeStamp - this.wheelAt < 110) return;
    this.wheelAt = e.timeStamp;
    this.turn(this.wheel > 0 ? -1 : 1);
    this.wheel = 0;
  }

  // ---------------------------------------------------------------- while carrying

  turn(dir: number): void {
    const c = this.carry;
    if (!c) return;
    const step = getPart(c.group[0]!.part).yawStep;
    if (step === 360) return;
    // Continue from what is on screen, which a track joint may have turned already.
    const from = c.spot?.[0]?.yaw ?? c.group[0]!.yaw;
    c.group = turned(c.group, from - c.group[0]!.yaw + dir * step);
    c.turned = true;
    c.dirty = true;
    sound.ui('drehen');
    this.host.did('gedreht');
    this.update();
  }

  raise(dir: number): void {
    const c = this.carry;
    if (!c) return;
    const main = c.group[0]!;
    if (!getPart(main.part).floating) {
      if (c.how !== 'tasten') return;
      const hs = restHeights(main, this.others()).filter((h) => (h - main.y) * dir > 1e-6);
      if (hs.length) this.shift(c, 0, (dir > 0 ? Math.min(...hs) : Math.max(...hs)) - main.y, 0);
    } else if (c.item && c.how !== 'tasten') {
      c.lift = snap(Math.min(MAX_HEIGHT, Math.max(0, c.lift + dir * GRID)));
    } else {
      const y = snap(Math.min(MAX_HEIGHT, Math.max(0, main.y + dir * GRID)));
      // Keep the part under the pointer while the plane it moves on changes height.
      const before = this.stage.onPlane(c.x, c.y, main.y);
      const after = this.stage.onPlane(c.x, c.y, y);
      if (before && after) c.grab = { x: c.grab.x + before.x - after.x, z: c.grab.z + before.z - after.z };
      this.shift(c, 0, y - main.y, 0);
    }
    c.dirty = true;
    sound.ui('raster');
    this.host.did('gehoben');
    this.update();
  }

  /** Arrow keys while carrying. */
  step(dx: number, dz: number): void {
    const c = this.carry;
    if (!c) return;
    if (c.how !== 'tasten' && c.spot) c.group = c.spot;
    c.how = 'tasten';
    const a = this.editor.area;
    const m = c.group[0]!;
    const x = snap(Math.min(a.hx, Math.max(-a.hx, m.x + dx)));
    const z = snap(Math.min(a.hz, Math.max(-a.hz, m.z + dz)));
    const y = getPart(m.part).floating ? m.y : Math.max(0, ...restHeights({ ...m, x, z }, this.others()));
    this.shift(c, x - m.x, y - m.y, z - m.z);
    c.dirty = true;
    sound.ui('raster');
    this.update();
  }

  private shift(c: Carry, dx: number, dy: number, dz: number): void {
    c.group = c.group.map((g) => ({ ...g, x: snap(g.x + dx), y: snap(g.y + dy), z: snap(g.z + dz) }));
  }

  /** What only depends on the part and on everything else on the table: neither changes while the pointer moves, so it is found once. */
  private once<T>(what: string, find: () => T): T {
    const c = this.carry;
    if (!c) return find();
    if (c.known.group !== c.group) c.known = { group: c.group, by: new Map() };
    const { by } = c.known;
    if (!by.has(what)) by.set(what, find());
    return by.get(what) as T;
  }

  private others(): Placement[] {
    return this.once('others', () => {
      const ids = new Set(this.carry?.group.map((g) => g.id));
      const s = this.editor.session;
      return [...s.level.fixed, ...s.placements.filter((p) => !ids.has(p.id))];
    });
  }

  /** Recomputes where the carried part would land. */
  private update(): void {
    const c = this.carry;
    if (!c) return;
    c.dirty = false;
    c.onto = null;
    c.free = null;
    const { engine } = this.stage;
    const main = c.group[0]!;
    const floating = getPart(main.part).floating;
    const before = c.spot?.[0];
    const over = c.over;

    if (c.how === 'tasten') {
      c.over = 'tisch';
      c.want = main;
      c.spot = this.editor.reason(main) ? null : c.group;
    } else if (this.host.overTray(c.x, c.y)) {
      c.over = 'leiste';
      c.spot = null;
    } else {
      const risen = c.start ? smooth((c.way - NUDGE) / (TRAVEL - NUDGE)) : clamp((performance.now() - c.since) / RISE, 0, 1);
      const y = c.y - c.float * risen;
      const foot = this.foot(c, y);
      c.free = foot;
      c.eye = { x: c.x, y };
      if (foot) c.want = { ...main, x: snap(foot.x), y: snap(foot.y), z: snap(foot.z) };
      // Judged on screen, because an end high above the table is seen somewhere else than the table below it.
      const aim = foot && !foot.air ? this.stage.project(foot) : { x: c.x + c.hold.x, y: y + c.hold.y };
      const deep = c.alt ? null : this.pit(c.group, aim, foot && c.want);
      const seat = this.seat(c, aim);
      // Of a groove and a pit side by side, whichever the player points at better.
      const pulled = this.joint(c, aim, foot) ?? (deep && seat && deep.d < seat.d ? null : seat);
      const hole = pulled ? null : deep?.spot;
      const up = pulled || hole ? null : this.atop(c, aim, foot) ?? this.stacked(c, aim, foot);
      if (pulled) {
        c.over = 'tisch';
        c.spot = pulled.group;
        c.want = pulled.group[0]!;
        c.onto = pulled.to;
      } else if (hole) {
        c.over = 'tisch';
        c.spot = hole;
        c.want = hole[0]!;
      } else if (up) {
        c.over = 'tisch';
        c.spot = this.apart(c, up);
        c.want = up[0]!;
      } else if (foot) {
        c.over = 'tisch';
        const group = c.group.map((g) => ({
          ...g, x: snap(g.x + c.want.x - main.x), y: snap(g.y + c.want.y - main.y), z: snap(g.z + c.want.z - main.z),
        }));
        const at = this.over(c, aim, foot) ?? foot;
        c.spot = this.apart(c, this.editor.nearest(group, at.x, at.z));
        // Let go over a basket or a track, and it would come down behind or below it, out of sight.
        const near = c.spot && this.unseen(c.spot[0]!) ? this.seat(c, aim, PULL.unseen) : null;
        if (near) {
          c.spot = near.group;
          c.want = near.group[0]!;
          c.onto = near.to;
        } else if (c.spot && !c.alt) c.spot = this.sighted(c.spot, aim);
      } else {
        c.over = 'luft';
        c.spot = c.item ? null : c.spot;
      }
    }
    engine.highlight(c.onto, 'hover');

    if (!c.item && c.over === 'leiste') {
      if (this.editor.get(main.id)) this.editor.session.setPlacements(this.editor.with(c.put ?? []).filter((p) => p.id !== main.id));
      c.put = null;
    } else if (!c.item && c.spot) {
      c.put = c.spot;
      c.built = false;
      if (!this.editor.get(main.id)) this.build(c); // back from the shelf
    }

    const now = c.spot?.[0];
    if (now && before && (now.x !== before.x || now.y !== before.y || now.z !== before.z)) sound.ui('raster');
    if (over !== c.over || c.over !== 'tisch') this.canvas.style.cursor = 'grabbing';
    this.host.carrying({ part: now ?? c.want, fresh: c.item !== null, over: c.over, x: c.x, y: c.y, tapped: c.touch && c.how === 'klicken' ? c.item : null });
    const why = c.over === 'tisch' && !c.spot ? this.editor.reason(c.want, c.group.map((g) => g.id)) : undefined;
    this.host.say(why ?? null, why ? this.stage.screenBox(c.want) : undefined);
    this.show();
  }

  /** For every picture: the part where the pointer is. `spot` alone says where it would stand. */
  private show(): void {
    const c = this.carry;
    if (!c) return;
    const now = performance.now();
    const base = c.over === 'tisch' ? c.spot?.[0] ?? c.want : null;
    if (!base) c.glide.leave();
    const free = base && this.level(c.free, base.y);
    const at = c.shown = base && { ...base, ...c.glide.next(now, base, free, this.ahead(c, free, now)) };
    this.stage.engine.setGhost(c.item || !c.spot ? at : null, c.spot !== null);
    if (!c.put) return;
    const [dx, dy, dz] = at && c.spot ? [at.x - base.x, at.y - base.y, at.z - base.z] : [0, 0, 0];
    this.editor.session.show(c.put.map((g) => ({ ...g, x: g.x + dx, y: g.y + dy, z: g.z + dz })));
    if (!c.built && now - c.still.t > REST && !dx && !dy && !dz) this.build(c);
  }

  /** The same spot of the picture at another height: a part that will stand on a block is shown above that, not on the table behind it. */
  private level(p: Point | null, y: number): Point | null {
    if (!p || Math.abs(p.y - y) < 1e-6) return p;
    const eye = this.stage.engine.camera.position, k = (y - eye.y) / (p.y - eye.y);
    // Almost at the height of the eye there is no such place.
    return k > 0.2 && k < 5 ? { x: eye.x + (p.x - eye.x) * k, y, z: eye.z + (p.z - eye.z) * k } : null;
  }

  /** Where the part would be without the grid when this picture is seen: by then the pointer has moved on. */
  private ahead({ eye, glide }: Carry, free: Point | null, now: number): Point | null {
    if (!free) return null;
    const [dx, dy] = glide.lead(now);
    const [a, b] = [this.stage.onPlane(eye.x, eye.y, free.y), this.stage.onPlane(eye.x + dx, eye.y + dy, free.y)];
    // Close to the horizon a pixel is a long way.
    return a && b && Math.hypot(b.x - a.x, b.z - a.z) < 0.15 ? { x: free.x + b.x - a.x, y: free.y, z: free.z + b.z - a.z } : free;
  }

  /** Parts from the table: the world as it is with them in their present place. */
  private build(c: Carry): void {
    c.built = true;
    if (!c.put) return;
    this.editor.session.show(c.put); // exactly there, in case nothing has changed after all
    this.editor.apply(c.put);
  }

  /**
   * Where the foot of the carried part is for the pointer at (c.x, y), or null if it is nowhere near the table. Parts on
   * legs stay in the hand past the edge of the table too: there they hang in the air over the nearest edge (`air`).
   */
  private foot(c: Carry, y: number): { x: number; y: number; z: number; air: boolean } | null {
    const main = c.group[0]!;
    const { stage } = this;
    if (!getPart(main.part).floating) {
      const p = stage.ground(c.x, y, this.others(), supportKind(main.part), c.grab, c.item ? undefined : main);
      return p && stage.overTable(p) ? { ...p, air: false } : null;
    }
    if (c.item) {
      const p = stage.ground(c.x, y, this.others(), supportKind(main.part));
      if (p && stage.overTable(p, 0)) return { x: p.x, y: p.y + c.lift, z: p.z, air: false };
    } else {
      const p = stage.onPlane(c.x, y, main.y);
      if (p && stage.overTable({ x: p.x + c.grab.x, y: p.y, z: p.z + c.grab.z }, 0.05)) return { x: p.x + c.grab.x, y: main.y, z: p.z + c.grab.z, air: false };
    }
    const p = stage.above(c.x + (c.item ? 0 : c.hold.x), y + (c.item ? 0 : c.hold.y));
    return p.gap > 0.6 ? null : { x: p.x, y: c.item ? p.y + c.lift : main.y, z: p.z, air: true };
  }

  /**
   * Whoever points at the front of a block means the block, not the table behind it, where the line of sight ends: the part
   * comes to stand on top, as close by as it fits. On a block no bigger than itself it stands right in the middle: a stack
   * that is a step off looks almost the same and falls over. Whoever wants that points at the top.
   */
  private atop(c: Carry, aim: { x: number; y: number }, foot: { x: number; y: number; z: number; air: boolean } | null): Placement[] | null {
    const main = c.group[0]!;
    const { floating } = getPart(main.part);
    if (c.alt || (floating && !c.item)) return null;
    const others = this.others();
    const hit = this.stage.front(aim.x, aim.y, others.filter(isBlock));
    if (!hit) return null;
    const eye = this.stage.engine.camera.position;
    const lift = floating ? c.lift : 0;
    if (foot && !foot.air && Math.hypot(foot.x - eye.x, foot.y - lift - eye.y, foot.z - eye.z) < hit.far) return null; // it stands on something before that
    // A little further in: there is a block below that for certain.
    const way = Math.hypot(hit.x - eye.x, hit.z - eye.z);
    const [x, z] = [hit.x + ((hit.x - eye.x) / way) * 0.02, hit.z + ((hit.z - eye.z) / way) * 0.02];
    const kind = supportKind(main.part);
    const tops = supportHeights(x, z, others, kind).filter((q) => q > hit.y).map((h) => ({ h, x, z, radius: 0.2 }));
    const middles = floating ? [] : tops.flatMap(({ h }) => others.filter((o) => stacks(main, o) && supportHeights(x, z, [o], kind).includes(h))
      .map((o) => ({ h, x: o.x, z: o.z, radius: 0.01 })));
    for (const { h, x, z, radius } of [...middles, ...tops]) {
      const y = snap(h + lift);
      const spot = this.editor.nearest(c.group.map((g) => ({ ...g, x: snap(g.x + x - main.x), y: snap(g.y + y - main.y), z: snap(g.z + z - main.z) })), x, z, radius);
      // Track parts could just as well hang in the air beside it. And a ball up there may be hidden behind a track.
      if (spot && Math.abs(spot[0]!.y - y) < 1e-6 && (!floating || supportHeights(spot[0]!.x, spot[0]!.z, others).includes(h)) && !this.unseen(spot[0]!)) return spot;
    }
    return null;
  }

  /** A plate held over the picture of a car means the car, not the table behind it, where the line of sight ends. */
  private over(c: Carry, aim: { x: number; y: number }, foot: Point): Point | null {
    if (c.group[0]!.part !== 'druckplatte') return null;
    const hit = this.stage.front(aim.x, aim.y, this.others().filter((o) => !isBlock(o) && Math.abs(o.y - foot.y) < 1e-6), true);
    return hit && hit.y < foot.y + LOW ? hit : null;
  }

  /** Metres by which the line of sight through this pixel misses the middle of a block's top, at that height. */
  private off(o: Placement, aim: { x: number; y: number }): number {
    const p = this.stage.onPlane(aim.x, aim.y, topOf(o));
    return p ? Math.hypot(p.x - o.x, p.z - o.z) : Infinity;
  }
  /**
   * From above only the top of a tower is seen, and with every block it moves a little in the picture, while the finger stays
   * where it was. So around the middle the part goes right on top. Of a tower that holds a little past the edge too; past
   * the edge of a single block lies the table, which can be meant just as well.
   */
  private stacked(c: Carry, aim: { x: number; y: number }, foot: { x: number; y: number; z: number; air: boolean } | null): Placement[] | null {
    const main = c.group[0]!;
    if (c.alt || foot?.air || getPart(main.part).floating) return null;
    const others = this.others();
    const small = others.filter((o) => stacks(main, o));
    const near = small.map((o) => ({ o, y: topOf(o), d: this.off(o, aim) })).filter(({ o, y, d }) => d < MIDDLE
      && ((foot && Math.abs(foot.y - y) < 1e-6 && supportHeights(foot.x, foot.z, [o], supportKind(main.part)).some((h) => Math.abs(h - y) < 1e-6))
        || ((foot?.y ?? 0) < y && small.some((q) => q !== o && q.x === o.x && q.z === o.z && Math.abs(topOf(q) - o.y) < 1e-6))));
    for (const { o, y } of near.sort((a, b) => a.d - b.d)) {
      const spot = this.editor.nearest(c.group.map((g) => ({ ...g, x: snap(g.x + o.x - main.x), y: snap(g.y + y - main.y), z: snap(g.z + o.z - main.z) })), o.x, o.z, 0.01);
      if (spot && Math.abs(spot[0]!.y - y) < 1e-6) return spot;
    }
    return null;
  }

  /** Pixels per metre at a place on the table: of its height, but from above hardly anything is left of that. */
  private metre(p: Point): number {
    const at = this.stage.project(p);
    const [x, y, z] = this.stage.engine.camera.matrixWorld.elements;
    const wide = this.stage.project({ x: p.x + x! * 0.1, y: p.y + y! * 0.1, z: p.z + z! * 0.1 });
    return Math.max(Math.abs(this.stage.project({ ...p, y: p.y + 0.1 }).y - at.y), Math.hypot(wide.x - at.x, wide.y - at.y) * SLANTED) * 10 || 1;
  }

  /** How far apart two places look, in metres at the depth of the second. */
  private apart2d(a: Point, b: Point): number {
    const [p, q] = [this.stage.project(a), this.stage.project(b)];
    return Math.hypot(p.x - q.x, p.y - q.y) / this.metre(b);
  }

  /**
   * Track parts snap to an open end of the track. The picture decides: the end that is closest to the matching end of the
   * carried part, or to the finger, wins, and the part takes over its height and depth. Of two that look equally close,
   * the one nearer to the plumb line of the part counts. `free`: where the part would stand without the track.
   * What the player has turned keeps its heading: in the hand always, otherwise where it fits, even back to front.
   */
  private joint(c: Carry, aim: { x: number; y: number }, free: Point | null): { group: Placement[]; to: string } | null {
    if (c.alt) return null;
    const { editor } = this;
    const kept = c.turned || editor.byHand.has(c.group[0]!.id) ? this.closest(this.once('joints kept', () => editor.joints(c.group, false, true)), c, aim, free) : null;
    return kept ?? (c.turned ? null : this.closest(this.once('joints', () => editor.joints(c.group)), c, aim, free));
  }
  private closest(joints: Joined[], c: Carry, aim: { x: number; y: number }, free: Point | null): Joined | null {
    const near = joints.map((j) => {
      const m = j.group[0]!;
      const p = this.stage.project(m);
      const e = this.stage.project(j.end);
      const scale = this.metre(j.end);
      const d = Math.min(
        Math.hypot(p.x - aim.x, p.y - aim.y) / this.metre(m), Math.hypot(e.x - aim.x, e.y - aim.y) / scale + FINGERTIP,
        free ? this.apart2d({ x: free.x + j.end.x - m.x, y: free.y + j.end.y - m.y, z: free.z + j.end.z - m.z }, j.end) : Infinity,
      );
      return { ...j, d: d + (m.yaw === c.group[0]!.yaw ? 0 : 0.03) - (j.links - 1) * 0.04, off: free ? Math.hypot(m.x - free.x, m.z - free.z) : 0 };
    }).filter((j) => j.d < PULL.joint).sort((a, b) => a.d - b.d);
    return near.filter((j) => j.d < near[0]!.d + ALIKE).sort((a, b) => a.off - b.off)[0] ?? null;
  }

  /**
   * A track part must not look joined to an end that lies far before or behind it: where the real place at that end is
   * taken, it moves over by a cell or two until the picture tells the truth.
   */
  private apart(c: Carry, spot: Placement[] | null): Placement[] | null {
    if (!spot || c.alt) return spot;
    const main = spot[0]!;
    const taken = this.once(`meetings ${main.yaw}`, () => this.editor.meetings(spot, false));
    const lies = (g: Placement[]): boolean => {
      const m = g[0]!;
      return taken.some((j) => {
        const [at, e] = [j.group[0]!, j.end];
        const mine = { x: m.x + e.x - at.x, y: m.y + e.y - at.y, z: m.z + e.z - at.z };
        return Math.hypot(mine.x - e.x, mine.y - e.y, mine.z - e.z) > SHAM * 1.5 && this.apart2d(mine, e) < SHAM;
      });
    };
    if (!taken.length || !lies(spot)) return spot;
    for (const r of [1, 2]) for (const [i, k] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const) {
      const g = this.editor.nearest(spot, main.x + i * r * GRID, main.z + k * r * GRID, 0.01);
      if (g && !lies(g)) return g;
    }
    return spot;
  }

  /** Balls and small things fall into what is made for them: the bowl of a catapult, a basket, a groove. */
  private seat(c: Carry, aim: { x: number; y: number }, reach?: number): { group: Placement[]; to: string; d: number } | null {
    if (c.alt) return null;
    const main = c.group[0]!;
    const others = this.others();
    // At the front of a small block every place on its edge looks closer than the middle, which is what is meant (`atop`).
    const side = this.stage.front(aim.x, aim.y, others.filter(isBlock)) !== null;
    const small = others.filter((o) => stacks(main, o) && (side || this.off(o, aim) < MIDDLE));
    const near = this.once('seats', () => this.editor.seats(c.group)).filter((s) => !small.some((o) => o.id === s.to && (o.x !== s.x || o.z !== s.z))).map((s) => {
      const p = this.stage.project(s);
      return { ...s, d: Math.hypot(p.x - aim.x, p.y - aim.y) / this.metre(s) };
    }).filter((s) => s.d < (reach ?? (this.wide(s.to) ? PULL.ball : PULL.seat))).sort((a, b) => a.d - b.d);
    for (const s of near.slice(0, 6)) {
      const moved = c.group.map((g) => ({ ...g, x: snap(g.x + s.x - main.x), y: snap(g.y + s.y - main.y), z: snap(g.z + s.z - main.z) }));
      const spot = this.editor.nearest(moved, s.x, s.z, 0.01);
      if (spot && Math.abs(spot[0]!.y - s.y) < 1e-6) return { group: spot, to: s.to, d: s.d };
    }
    return null;
  }
  /** Is nothing to be seen of this part, because something solid stands before it? What swings or hangs is mostly air. */
  private unseen(p: Placement): boolean {
    const eye = this.stage.engine.camera.position;
    const walls = this.others().filter((o) => getPart(o.part).category === 'bahn' || getPart(o.part).supports);
    return samples(p).every((q) => blocked(eye, q, walls));
  }
  /**
   * A pit between blocks shows only its opening, and whoever points there means its floor, though the line of sight ends on
   * the block behind it or on the rim: a ball falls in where the pointer goes through the opening.
   */
  private pit(group: Placement[], aim: { x: number; y: number }, foot: Placement | null): { spot: Placement[]; d: number } | null {
    const main = group[0]!;
    if (getPart(main.part).category !== 'kugeln') return null;
    const { r } = middle(main);
    const others = this.others();
    const key = others.map((o) => [o.id, o.x, o.y, o.z, o.yaw].join()).join(';');
    if (this.pits.key !== key) this.pits = { key, list: this.dig(others, r) };
    const walls = others.filter((o) => getPart(o.part).category !== 'kugeln');
    let best: { spot: Placement[]; d: number } | null = null;
    for (const p of this.pits.list) {
      const d = this.stage.miss(aim.x, aim.y, { ...p, y: p.rim });
      if (d > r || (best && d >= best.d)) continue;
      // Whoever points at the floor of a longer pit means that very place.
      if (foot && Math.abs(foot.y - p.y) < 0.01 && Math.hypot(foot.x - p.x, foot.z - p.z) < 0.16 && !this.editor.reason(foot, group.map((g) => g.id))) return null;
      const spot = group.map((g) => ({ ...g, x: snap(g.x + p.x - main.x), y: snap(g.y + p.y - main.y), z: snap(g.z + p.z - main.z) }));
      if (!this.editor.reason(spot[0]!, group.map((g) => g.id)) && !blocked(this.stage.engine.camera.position, { ...p, y: p.rim }, walls) && !this.unseen(spot[0]!)) best = { spot, d };
    }
    return best;
  }
  private pits: { key: string; list: { x: number; y: number; z: number; rim: number }[] } = { key: '', list: [] };
  /** All pits on the table: their floor, and how high their walls are. */
  private dig(others: Placement[], r: number): { x: number; y: number; z: number; rim: number }[] {
    const out: { x: number; y: number; z: number; rim: number }[] = [];
    if (others.filter((o) => getPart(o.part).category === 'bau').length < 2) return out;
    for (let i = -26; i <= 26; i++) for (let k = -14; k <= 14; k++) {
      const at = { x: snap(i * GRID), z: snap(k * GRID) };
      if (!this.walled({ ...at, y: r }) && !others.some((o) => o.y > 0 && Math.hypot(o.x - at.x, o.z - at.z) < 0.3)) continue;
      for (const y of supportHeights(at.x, at.z, others, 'kugeln')) {
        let rim = y + r;
        while (rim < y + 1 && this.walled({ ...at, y: rim })) rim += GRID / 2;
        if (rim > y + r) out.push({ ...at, y, rim });
      }
    }
    return out;
  }
  /** Is there a block on two opposite sides, close by? */
  private walled(p: { x: number; y: number; z: number }): boolean {
    const blocks = this.others().filter((o) => getPart(o.part).category === 'bau');
    const shut = (x: number, z: number): boolean => blocks.some((o) => {
      const a = (o.yaw * Math.PI) / 180;
      const [dx, dy, dz] = [p.x + x - o.x, p.y - o.y, p.z + z - o.z];
      const [lx, lz] = [dx * Math.cos(a) - dz * Math.sin(a), dx * Math.sin(a) + dz * Math.cos(a)];
      return getPart(o.part).bounds(paramsOf(o)).some(({ c, h }) => Math.abs(lx - c[0]) < h[0] && Math.abs(dy - c[1]) < h[1] && Math.abs(lz - c[2]) < h[2]);
    });
    return (shut(WALL, 0) && shut(-WALL, 0)) || (shut(0, WALL) && shut(0, -WALL));
  }
  /** A ball that would lie where nobody sees it comes to the free place in sight that is closest in the picture. */
  private sighted(spot: Placement[], aim: { x: number; y: number }): Placement[] {
    const main = spot[0]!;
    if (getPart(main.part).category !== 'kugeln' || !this.unseen(main)) return spot;
    const cells: { x: number; z: number; d: number }[] = [];
    for (let i = -SIGHT; i <= SIGHT; i++) for (let k = -SIGHT; k <= SIGHT; k++) {
      const at = { x: snap(main.x + i * GRID), z: snap(main.z + k * GRID) };
      const p = this.stage.project({ ...at, y: main.y });
      cells.push({ ...at, d: Math.hypot(p.x - aim.x, p.y - aim.y) });
    }
    for (const c of cells.sort((a, b) => a.d - b.d)) {
      const g = this.editor.nearest(spot, c.x, c.z, 0.01);
      if (g && !this.unseen(g[0]!)) return g;
    }
    return spot;
  }
  /** Rails have a whole row of seats: one of them is always near, so they must not reach as far. */
  private wide(id: string): boolean {
    const p = this.others().find((o) => o.id === id);
    return p !== undefined && getPart(p.part).category === 'bahn';
  }

  /** Puts the carried part down (or back into the tray). */
  drop(again = false): void {
    const c = this.carry;
    if (!c) return;
    this.update();
    if (c.how === 'tasten' && !c.spot) {
      // Keyboard: Enter on a blocked cell takes the nearest free one.
      c.spot = this.editor.nearest(c.group, c.group[0]!.x, c.group[0]!.z);
      if (!c.spot) return;
    }
    if (c.how === 'klicken' && c.over !== 'tisch') {
      if (!c.touch) this.cancel();
      return;
    }
    if (c.how === 'klicken' && !c.spot) {
      sound.ui('ungueltig');
      return;
    }
    const main = c.group[0]!;
    const why = c.over === 'luft' ? 'Das war neben dem Tisch.' : this.editor.reason(c.want, c.group.map((g) => g.id)) ?? 'Hier ist kein Platz.';
    this.finish();
    if (!c.item) this.build(c);
    if (c.item) {
      if (!c.spot) {
        if (c.over === 'tisch') sound.ui('ungueltig');
        if (c.over !== 'leiste') this.host.say(`${why} Das Teil liegt wieder in der Leiste.`);
        if (c.how === 'ziehen' && c.over !== 'leiste') this.host.back(main, c.item, { x: c.x, y: c.y - c.float }, null);
        return;
      }
      const { id: _id, ...draft } = c.spot[0]!;
      const r = this.editor.place(draft);
      if (!r.ok) {
        this.host.say(r.message ?? null);
        return;
      }
      if (c.turned && r.id) this.editor.byHand.add(r.id);
      sound.ui('setzen');
      this.host.did('gesetzt');
      if (again && this.editor.stock(draft)) this.take(c.item, c.how, { x: c.x, y: c.y });
      return;
    }
    if (c.over === 'leiste') {
      this.editor.cancel();
      const r = this.editor.remove(main.id);
      sound.ui('loeschen');
      this.host.did('geloescht');
      if (r.message) this.host.say(r.message);
      return;
    }
    this.editor.commit();
    if (c.turned) this.editor.byHand.add(main.id);
    this.editor.select(main.id);
    const at = this.editor.get(main.id);
    if (!c.spot || c.over === 'luft') {
      // It stays at the last place that was free, which may be far from the finger.
      sound.ui('ungueltig');
      this.host.say(`${why} Das Teil steht wieder da, wo zuletzt Platz war.`);
      this.host.back(main, null, { x: c.x, y: c.y }, at ? this.stage.project(at) : null);
      return;
    }
    sound.ui('setzen');
    this.host.did('bewegt');
  }

  cancel(): void {
    this.press = null;
    const c = this.carry;
    if (!c) return;
    this.finish();
    if (c.item) return;
    this.editor.cancel();
    this.editor.session.show(this.editor.session.placements);
  }

  private finish(): void {
    this.carry = null;
    this.editor.session.held = false;
    this.stage.engine.setGhost(null);
    this.refreshHighlight();
    this.host.carrying(null);
    this.host.say(null);
    this.canvas.style.cursor = '';
  }

  /**
   * Once per frame, before it is drawn, so that it shows the part where the pointer is now: at most one placement search and
   * one hover test, however many events came in.
   */
  frame(): void {
    const { position: p, quaternion: q } = this.stage.engine.camera;
    const view = p.x + 3 * p.y + 7 * p.z + 11 * q.x + 13 * q.y + 17 * q.w;
    if (this.carry) {
      // The pointer means another place when the camera moves (end of a flight).
      if (this.carry.dirty || view !== this.view || performance.now() - this.carry.since < RISE + 40) this.update();
      else this.show();
      this.view = view;
      return;
    }
    this.view = view;
    if (!this.pointer.fresh) return;
    this.pointer.fresh = false;
    const on = this.host.active() && this.pointer.inside;
    const t = on ? this.target(this.pointer.x, this.pointer.y, false) : { id: null, fixed: null };
    const id = t.id ?? t.fixed;
    this.canvas.style.cursor = t.id ? 'grab' : t.fixed ? 'help' : '';
    if (id === this.hover) return;
    this.hover = id;
    this.refreshHighlight();
  }

  refreshHighlight(): void {
    const s = this.editor.session;
    const bad = s.phase === 'build' && !this.carry ? s.invalid()[0] : undefined;
    const sel = this.editor.selected;
    if (this.hover && this.hover !== sel) this.stage.engine.highlight(this.hover, 'hover');
    else if (sel) this.stage.engine.highlight(sel, 'selected');
    else this.stage.engine.highlight(bad?.id ?? null, 'invalid');
  }
}

const smooth = (t: number): number => {
  const k = clamp(t, 0, 1);
  return k * k * (3 - 2 * k);
};

function swallow(e: Event): void {
  e.preventDefault();
  e.stopImmediatePropagation();
}
