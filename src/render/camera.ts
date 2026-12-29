import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import * as THREE from 'three/webgpu';
import { DT } from '../sim/index.ts';
import type { PartInstance, SimWorld } from '../sim/index.ts';
import { LaunchRide, mixShots, RIDE, shotOf, useShot } from './camera-ride.ts';
import type { Shot } from './camera-ride.ts';

export interface CameraPose {
  target: [number, number, number];
  /** Degrees around +Y; 0 looks from +Z towards the table. */
  azimuth: number;
  /** Degrees from straight up. */
  polar: number;
  distance: number;
}

/**
 * Something worth seeing in a run, `r` metres around a place, and from when until when (simulated seconds; without them:
 * now). If not everything fits into the picture, the lowest rank is left out. A goal has an `outline`: all of it has to be
 * in view and clear of the interface, but it may stand near the edge.
 */
export interface Cue { x: number; y: number; z: number; r: number; rank: number; t?: number; until?: number; outline?: readonly Place[] }
interface Place { x: number; y: number; z: number }
/** Rank of something that simply moves. */
const MOVES = 1.5;

/** Part of the picture, for example what a button covers: −1 is the left or lower edge, 1 the right or upper one. */
export interface Panel { x0: number; x1: number; y0: number; y1: number }
const zone = (x: number, up: number, down: number): Panel => ({ x0: -x, x1: x, y0: -down, y1: up });
/**
 * The director leaves the camera alone as long as everything is inside `keep`; if it has to move, then so far that
 * everything is inside `show`. The outline of a goal may come closer to the edge (`tight`), but keeps clear of the
 * buttons, by `air` if it has to move for them. If there is too little room, `tight` holds for everything.
 */
const FRAME = { keep: zone(0.87, 0.84, 0.79), show: zone(0.8, 0.77, 0.72), tight: { keep: zone(0.98, 0.98, 0.98), show: zone(0.93, 0.93, 0.93) }, air: 0.03 };
/**
 * How the camera moves in a run: `ahead` seconds before something happens it sets out, and glides for about twice `glide`
 * seconds, or twice `hurry` if the view at the start misses the beginning. What is over within `late` seconds it would
 * miss anyway. It may step back up to `far` times as far as it was. If the whole run does not fit, a `few` corners of the
 * ways may be cut off by the edge; an event never. From so far away that everything is `tiny` times smaller than in the
 * view of the level, nobody can see anything.
 */
const CALM = { ahead: 3, glide: 1.5, hurry: 1, late: 1, far: 1.5, few: 0.12, tiny: 1.7 };
/** Seconds the director looks into the future, the longest first, until everything in them fits into one picture. */
const HORIZONS = [Infinity, 10, 6, 4, CALM.ahead];
/** How much a run may look like cinema. With all of the depth of field nothing could be seen but the part in focus. */
const CINEMA = 0.35;
/** Weaker blows than this (a cannon, a landing weight) do not reach the camera. An explosion has 0.6 or more. */
const FIRM = 0.5;

/** Degrees and metres, all on one level so that every value can be smoothed the same way. */
interface Rig { x: number; y: number; z: number; azimuth: number; polar: number; distance: number }
const KEYS = ['x', 'y', 'z', 'azimuth', 'polar', 'distance'] as const;

export const FOV = 40;
/**
 * Levels are composed for a wide window. Narrower ones (tablet: 1.33 and 0.75) keep the same width in view: first with
 * a wider lens, then from further away, and with a wider lens still where a wall is in the way.
 */
const COMPOSED = 1.65;
const LENS = { nice: Math.tan(THREE.MathUtils.degToRad(29)), most: Math.tan(THREE.MathUtils.degToRad(37)), down: Math.tan(THREE.MathUtils.degToRad(46)) };
const POLAR = { min: 12, max: 88 };
const DISTANCE = { min: 0.35, max: 5.5 };
/** The orbit target stays above the table; the table is what the game is about. */
const NORMAL = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const TARGET = new THREE.Box3(new THREE.Vector3(-1.3, 0, -0.7), new THREE.Vector3(1.3, 0.95, 0.7));

interface Axes { azimuth: number; polar: number; fov: number; aspect: number; right: THREE.Vector3; up: THREE.Vector3; back: THREE.Vector3; tx: number; ty: number }

const v = new THREE.Vector3();
const _d = new THREE.Vector3();
const v2 = new THREE.Vector3();
const { clamp, degToRad } = THREE.MathUtils;
/** The turn from a to b the short way round, degrees. */
const turnTo = (a: number, b: number): number => THREE.MathUtils.euclideanModulo(b - a + 180, 360) - 180;
const smoother = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

/** Critically damped spring (as in Game Programming Gems 4): no overshoot, independent of the frame rate. */
function spring(now: number, goal: number, vel: number, time: number, dt: number): [number, number] {
  const w = 2 / Math.max(1e-4, time);
  const x = w * dt;
  const e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const d = now - goal;
  const t = (vel + w * d) * dt;
  return [goal + (d + t) * e, (vel - w * t) * e];
}

interface Flight { from: Rig; to: Rig; t: number; seconds: number; lift: number; done(): void }
/** Where it is, and where it came down. */
interface Finger { x: number; y: number; from: { x: number; y: number } }
/** Pixels a finger has to travel in a run before it takes over the camera. Tapping the table is no wish for another view. */
const TAP = 10;

/**
 * Camera around the table: soft orbit with mouse, trackpad and touch, flights between poses, and a director for the run.
 * The director finds one picture that shows everything that is going to happen, starting from the view the player has;
 * mostly that is this very view, and the camera stands still. It never moves in on anything, and never changes the lens.
 * Stays inside the room and above the table whatever happens.
 */
export class CameraRig {
  /** False: ignores all input (title screen, menus). */
  enabled = true;
  /** Point the camera currently looks at. */
  readonly target = new THREE.Vector3(0, 0.1, 0);
  /** Fewer and calmer automatic moves. */
  reduced = false;
  /** 0…1: how much the picture may look like cinema (depth of field). */
  cinema = 0;
  /** Set by the interface during a run: what is going to happen (see src/game/forecast.ts). */
  cues: readonly Cue[] = [];
  /** Set by the interface: what lies over the picture during a run. No goal may be under it. */
  panels: readonly Panel[] = [];
  /** Set by the interface: the view of the level. A run is shown from there if the player's own view does not show the machine. */
  overview: CameraPose | null = null;
  /** How high the camera gets in this room. */
  get ceiling(): number { return this.bounds.max.y; }
  private bounds = new THREE.Box3(new THREE.Vector3(-2.3, 0.05, -0.9), new THREE.Vector3(2.3, 1.7, 2.4));
  private now: Rig = { x: 0, y: 0.1, z: 0, azimuth: 20, polar: 62, distance: 2.4 };
  private goal: Rig = { ...this.now };
  private vel: Rig = { x: 0, y: 0, z: 0, azimuth: 0, polar: 0, distance: 0 };
  /** Speed of the last drag, keeps turning the table for a moment after letting go. */
  private fling = { azimuth: 0, polar: 0 };
  private flight: Flight | null = null;
  private fingers = new Map<number, Finger>();
  private mode: 'orbit' | 'pan' = 'orbit';
  private stamp = 0;
  private director = new Director();
  private follow = false;
  private home: Rig = { ...this.now };
  /** The player has turned or zoomed during the run: until its end the camera belongs to them. */
  private own = false;
  private running = false;
  private world: SimWorld | null = null;
  /** The picture the director has decided on, and what it had to leave out. */
  private plan: Rig | null = null;
  private without = new Set<Cue>();
  /** The largest distance it may have. */
  private most = 0;
  /** Smoothing time of the way to it, seconds. */
  private pace = CALM.glide;
  /** A run keeps the lens it began with, wherever the camera goes; at other times the place of the camera decides. */
  private lens: { fov: number; aspect: number } | null = null;
  /** The one of the last frame, and how many degrees are still missing after a change from one to another. */
  private glass: CameraRig['lens'] = null;
  private slack = 0;
  /** The director was at work until just now: the next flight ends the run. */
  private wound = false;
  private shakes: { t: number; life: number; amp: number; seed: number }[] = [];
  private clock = 0;
  private trip: { ride: LaunchRide; world: SimWorld; liftOff: number } | null = null;
  /** The way from wherever a trip has ended back to the ordinary camera. */
  private back: { from: Shot; t: number; seconds: number } | null = null;
  private arrived: (() => void) | null = null;
  /** While the camera is away with the rocket: resolves as soon as it is back at the table. */
  ride: Promise<void> | null = null;

  constructor(readonly camera: THREE.PerspectiveCamera, private canvas: HTMLElement) {
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onUp);
    canvas.addEventListener('lostpointercapture', this.onUp);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  setBounds(min: [number, number, number], max: [number, number, number]): void {
    this.bounds.min.set(...min);
    this.bounds.max.set(...max);
    this.bounds.min.y = Math.max(0.04, this.bounds.min.y);
  }

  pose(): CameraPose {
    const n = this.now;
    return { target: [n.x, n.y, n.z], azimuth: n.azimuth, polar: n.polar, distance: n.distance };
  }

  /** Cuts to a pose. */
  set(c: CameraPose): void {
    this.leave(0);
    this.land();
    this.goal = this.legal(rigOf(c));
    this.now = { ...this.goal };
    this.home = { ...this.goal };
    this.plan = this.lens = this.glass = null;
    this.slack = 0;
    this.wound = false;
    this.stop();
    this.place(0);
  }

  flyTo(c: CameraPose, seconds: number): Promise<void> {
    this.leave(Math.min(0.8, seconds));
    this.land();
    const to = this.legal(rigOf(c));
    this.home = { ...to };
    if (seconds <= 0) {
      this.set(c);
      return Promise.resolve();
    }
    if (this.follow) this.own = true; // a button for the view, pressed during the run
    const from = { ...this.now };
    to.azimuth = from.azimuth + turnTo(from.azimuth, to.azimuth);
    const travel = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) + degToRad(Math.abs(to.azimuth - from.azimuth)) * from.distance;
    const lift = this.reduced || this.wound ? 0 : Math.min(0.18, travel * 0.06);
    if (this.wound) seconds = Math.max(seconds, Math.min(2, 0.5 + 0.55 * (travel + Math.abs(to.distance - from.distance))));
    this.wound = false;
    this.stop();
    return new Promise((done) => {
      this.flight = { from, to, t: 0, seconds, lift, done };
    });
  }

  setFollow(on: boolean): void {
    if (on === this.follow) return;
    this.leave(0.8);
    this.wound = !on && !this.own;
    this.follow = on;
    this.own = false;
    this.plan = null;
    this.director.reset(this.now);
    // Started in the middle of a flight: the player's view is where it is going.
    if (on) this.home = { ...(this.flight?.to ?? this.now) };
    else {
      this.goal = this.legal(this.now);
      this.stop();
    }
  }

  /** On its way to another pose. */
  get flying(): boolean {
    return this.flight !== null;
  }

  /** True while the camera goes its own way; false as soon as the player has taken it. */
  get following(): boolean {
    return this.follow && !this.own;
  }

  /**
   * Goes along with a rocket whose fuse has just caught fire (`liftOff` in simulated seconds), and comes back on its own.
   * This is the only move that may leave the limits of the orbit. Nothing happens if the camera is not following, also
   * because the player has taken it: the flight can be seen in a replay.
   */
  launch(world: SimWorld, rocket: PartInstance, liftOff: number): void {
    if (!this.following || this.reduced || this.trip) return;
    this.land();
    this.fingers.clear();
    const { side, reach, height } = freeSeat(world, rocket);
    this.trip = { world, liftOff, ride: new LaunchRide(shotOf(this.camera), rocket.pos, world.time - liftOff, side, reach, height) };
    this.ride = new Promise((done) => { this.arrived = done; });
  }

  /** Ends the trip. The ordinary camera takes over within `seconds`; 0 is a cut. */
  private leave(seconds: number): void {
    const { trip } = this;
    if (!trip) {
      if (seconds <= 0) this.back = null;
      return;
    }
    this.trip = null;
    this.plan = this.lens = this.glass = null;
    this.slack = 0;
    this.back = seconds > 0 ? { from: shotOf(this.camera), t: 0, seconds } : null;
    this.now = { ...this.home };
    this.goal = { ...this.home };
    this.stop();
    if (seconds < RIDE.back) this.returned();
  }

  private returned(): void {
    this.arrived?.();
    this.arrived = null;
    this.ride = null;
  }

  /** Something interesting happened there (trigger, ignition, explosion …). */
  notice(part: string, weight: number): void {
    this.director.notice(part, weight);
  }

  /** A slight tremor after an explosion. strength 1 = firecracker at arm's length. */
  shake(at: { x: number; y: number; z: number }, strength: number): void {
    if (this.reduced || this.trip || strength < FIRM) return;
    const d = this.camera.position.distanceTo(v.set(at.x, at.y, at.z));
    const amp = (strength * 0.003) / (0.4 + d * d);
    if (amp > 1e-4) this.shakes.push({ t: 0, life: 0.4, amp: Math.min(amp, 0.005), seed: this.clock * 13.7 });
  }

  /** Focus distance along the view axis. */
  get focus(): number {
    return this.camera.getWorldDirection(v).dot(v2.copy(this.focusPoint).sub(this.camera.position));
  }

  private get focusPoint(): THREE.Vector3 {
    if (this.trip) return this.trip.ride.subject;
    return this.following && this.director.hasHero ? this.director.focus : this.target;
  }

  /** Call once per frame. `world` only while a level is shown; `alpha` as in PartView.update(). */
  update(dt = 1 / 60, world?: SimWorld | null, running = false, alpha = 1): void {
    this.clock += dt;
    if (!running || (world && world !== this.world)) { // a new run
      this.own = false;
      this.plan = null;
      this.without.clear();
    }
    this.world = world ?? null;
    this.running = running;
    const cinema = this.trip ? 1 : this.follow && running ? CINEMA : 0;
    this.cinema += (cinema - this.cinema) * (1 - Math.exp(-dt * 1.6));
    if (this.trip) {
      const { trip } = this;
      const t = trip.world.time - (1 - alpha) * DT - trip.liftOff;
      if (world === trip.world && running && t < RIDE.ends) {
        useShot(trip.ride.update(t, this.camera.aspect), this.camera);
        this.tremble(dt);
        this.camera.updateMatrixWorld(true);
        return;
      }
      this.follow = false; // the machine has done its work; nothing is worth following any more
      this.leave(t < RIDE.ends ? 0.8 : RIDE.back);
    }
    if (world) this.director.watch(world, dt);

    if (this.flight) {
      const f = this.flight;
      f.t = Math.min(1, f.t + dt / f.seconds);
      const k = smoother(f.t);
      for (const key of KEYS) this.now[key] = f.from[key] + (f.to[key] - f.from[key]) * k;
      // A slight arc: moves back in the middle of the way
      this.now.distance *= 1 + f.lift * Math.sin(Math.PI * k);
      this.goal = { ...f.to };
      if (f.t >= 1) this.land();
    } else if (this.directing) {
      const { aspect } = this.camera;
      if (this.lens?.aspect !== aspect) this.lens = this.lens ? null : { fov: this.camera.fov, aspect }; // turned tablet: another lens first
      if (world && this.lens) this.compose(world);
      const to = this.plan ?? this.now;
      for (const key of KEYS) [this.now[key], this.vel[key]] = spring(this.now[key], to[key], this.vel[key], this.pace * (this.reduced ? 1.6 : 1), dt);
      this.goal = { ...this.now };
    } else {
      if (this.fingers.size === 0) {
        const f = this.fling;
        this.goal.azimuth += f.azimuth * dt;
        this.goal.polar += f.polar * dt;
        const k = Math.exp(-dt * 5.5);
        f.azimuth *= k;
        f.polar *= k;
      }
      this.goal = this.legal(this.goal);
      for (const key of KEYS) {
        [this.now[key], this.vel[key]] = spring(this.now[key], this.goal[key], this.vel[key], this.fingers.size ? 0.07 : 0.13, dt);
      }
    }
    if (!this.directing) this.lens = null;
    this.place(dt);
  }

  /** The director has the camera. */
  private get directing(): boolean {
    return this.running && this.following;
  }

  // ------------------------------------------------------------------------------------------------------ placement

  /** Decides whether the picture can stay as it is, and if not, on the next one. */
  private compose(world: SimWorld): void {
    const t = world.time;
    // The forecast may not be ready yet; then only what moves right now is known.
    const cues = (this.cues.length ? this.cues : this.director.moving).filter((c) => (c.until ?? Infinity) >= t + CALM.late && !this.without.has(c));
    const due = cues.filter((c) => (c.t ?? t) <= t + CALM.ahead);
    const all = (r: Rig, list: readonly Cue[]): boolean => list.every((c) => this.shows(r, c));
    if (this.plan) {
      if (all(this.plan, due)) return;
      this.pace = CALM.glide;
      this.plan = this.fit(this.plan, cues, t) ?? this.plan;
      return;
    }
    const { home } = this;
    this.plan = home;
    const wide = this.wide(world);
    const size = (r: Rig, fov: number): number => this.reach(r) * Math.tan(degToRad(fov / 2));
    const large = size(home, this.lens!.fov) / size(wide, this.natural(wide));
    this.most = home.distance * CALM.far;
    // Only a view that misses the beginning is worth hurrying.
    this.pace = all(home, due) ? CALM.glide : CALM.hurry;
    if (!cues.length || (large < CALM.tiny && all(home, cues))) return;
    if (large < CALM.tiny) {
      const share = cues.filter((c) => this.shows(home, c)).length / cues.length;
      const found = this.frame(home, cues) ?? (share > 0.85 && large > 1 / CALM.far ? this.see(home, cues, t) : null);
      if (found) {
        this.plan = found;
        return;
      }
    }
    // The player's own view does not show the machine.
    this.most = wide.distance * CALM.far;
    this.lens = { ...this.lens!, fov: this.natural(wide) };
    this.plan = this.fit(wide, cues, t) ?? wide;
    this.plan.azimuth = this.now.azimuth + turnTo(this.now.azimuth, this.plan.azimuth);
  }

  /** The view of the whole machine that a run falls back to. */
  private wide(world: SimWorld): Rig {
    if (this.overview) return this.legal(rigOf(this.overview));
    const box = new THREE.Box3();
    for (const p of world.parts.values()) box.expandByPoint(v.set(p.pos.x, p.pos.y, p.pos.z));
    if (box.isEmpty()) box.expandByPoint(v.set(0, 0, 0));
    box.getCenter(v);
    return this.legal({ x: v.x, y: v.y, z: v.z, azimuth: this.home.azimuth, polar: clamp(this.home.polar, 48, 62), distance: 2.5 });
  }

  /** The picture closest to `r` that shows as much of the future as possible. Null if not even the near future fits. */
  private see(r: Rig, cues: readonly Cue[], t: number, tight = false): Rig | null {
    for (const h of HORIZONS) {
      const found = this.frame(r, cues.filter((c) => (c.t ?? t) <= t + h), tight);
      if (found) return found;
    }
    return null;
  }

  /** The same, but without what is too much for one picture. */
  private fit(r: Rig, cues: readonly Cue[], t: number): Rig | null {
    const found = this.see(r, cues, t);
    if (found) return found;
    const tight = this.see(r, cues, t, true);
    if (tight) {
      for (const c of cues) if (!this.shows(tight, c) && this.shows(tight, c, true)) this.without.add(c); // that is good enough
      return tight;
    }
    // What only moves goes first, and of that what comes last.
    const near = cues.filter((c) => (c.t ?? t) <= t + CALM.ahead).sort((a, b) => b.rank - a.rank || (a.t ?? t) - (b.t ?? t));
    while (near.length > 1) {
      for (const c of near.splice(Math.floor(near.length * 0.85))) this.without.add(c);
      const found = this.frame(r, near);
      if (found) return found;
    }
    return null;
  }

  /** Shifts the view, and steps back if that is not enough, until all cues are well in the picture, or as many as possible. */
  private frame(r: Rig, cues: readonly Cue[], tight = false): Rig | null {
    const far = Math.max(r.distance, this.most);
    let best: { rig: Rig; price: number; lost: Cue[] } | null = null;
    for (let distance = r.distance; distance <= far + 1e-6; distance *= 1.03) {
      let at = this.legal({ ...r, distance });
      for (let i = 0; i < 3; i++) {
        at = this.shift(at, cues, tight);
        const lost = cues.filter((c) => !this.shows(at, c, tight));
        if (!lost.length) return at;
        if (lost.length > cues.length * CALM.few || lost.some((c) => c.rank !== MOVES)) continue;
        const price = lost.length / cues.length + (distance / r.distance - 1) * 0.3;
        if (!best || price < best.price) best = { rig: at, price, lost };
      }
    }
    for (const c of best?.lost ?? []) this.without.add(c);
    return best?.rig ?? null;
  }

  /** The smallest shift across and up after which all places are inside, or equally far outside on both sides. */
  private shift(r: Rig, cues: readonly Cue[], tight: boolean): Rig {
    const { right, up, back, tx, ty } = this.axes(r);
    const { show, air } = FRAME;
    const all = cues.map((c) => ({ dots: this.dots(r, c), in: { ...(tight || c.outline ? FRAME.tight.show : show) }, goal: !!c.outline }));
    // Neither shift changes how far away a place is, so this is exact.
    const along = (at: 'x' | 'y', t: number, low: 'x0' | 'y0', high: 'x1' | 'y1'): number => {
      let [from, to] = [-Infinity, Infinity];
      for (const c of all) for (const p of c.dots) {
        from = Math.max(from, p[at] + p.r - c.in[high] * t * p.depth);
        to = Math.min(to, p[at] - p.r - c.in[low] * t * p.depth);
      }
      return from > to ? (from + to) / 2 : clamp(0, from, to);
    };
    let [sx, sy] = [0, 0];
    for (let i = 0; i < 3; i++) {
      [sx, sy] = [along('x', tx, 'x0', 'x1'), along('y', ty, 'y0', 'y1')];
      let free = true;
      for (const c of all) if (c.goal) {
        const b = cover(c.dots, tx, ty, sx, sy);
        const panel = this.panels.find((q) => over(b, q));
        if (!panel) continue;
        // Out from under it on the side where it is the shortest way.
        const ways: [number, keyof Panel, number][] = [
          [(b.x1 - panel.x0) * tx, 'x1', panel.x0 - air], [(panel.x1 - b.x0) * tx, 'x0', panel.x1 + air],
          [(b.y1 - panel.y0) * ty, 'y1', panel.y0 - air], [(panel.y1 - b.y0) * ty, 'y0', panel.y1 + air],
        ];
        const [, side, limit] = ways.sort((p, q) => p[0] - q[0])[0]!;
        c.in[side] = limit;
        free = false;
      }
      if (free) break;
    }
    const [x, y, z] = [r.x + right.x * sx + up.x * sy, r.y + up.y * sy, r.z + right.z * sx + up.z * sy];
    // The target has to stay above the table: slide it along the line of sight, that leaves the picture as it is.
    const slide = back.y > 0.1 ? (clamp(y, TARGET.min.y, TARGET.max.y) - y) / back.y : 0;
    return this.legal({ ...r, x: x + back.x * slide, y: y + back.y * slide, z: z + back.z * slide, distance: r.distance - slide / this.further });
  }

  /** Is all of the place well in the picture, and nothing over it if it is a goal? */
  private shows(r: Rig, c: Cue, tight = false): boolean {
    const { tx, ty } = this.axes(r);
    const dots = this.dots(r, c);
    if (dots.some((d) => d.depth <= 0.1)) return false;
    const b = cover(dots, tx, ty);
    const { x0, x1, y0, y1 } = tight || c.outline ? FRAME.tight.keep : FRAME.keep;
    return b.x0 >= x0 && b.x1 <= x1 && b.y0 >= y0 && b.y1 <= y1 && !(c.outline && this.panels.some((p) => over(b, p)));
  }

  /** Where a cue is, seen from the camera. */
  private dots(r: Rig, c: Cue): Dot[] {
    const { right, up, back } = this.axes(r);
    const reach = this.reach(r);
    return (c.outline ?? [c]).map((q) => {
      const d = v.set(q.x - r.x, q.y - r.y, q.z - r.z);
      return { x: d.dot(right), y: d.dot(up), depth: reach - d.dot(back), r: c.outline ? 0 : c.r };
    });
  }

  /** Directions of the picture and the size of half of it at a distance of one metre, through the lens of the run. */
  private axes(r: Rig): Axes {
    const { known, camera: { aspect } } = this;
    const fov = this.lens?.fov ?? this.camera.fov;
    if (known?.azimuth === r.azimuth && known.polar === r.polar && known.fov === fov && known.aspect === aspect) return known;
    const [a, p] = [degToRad(r.azimuth), degToRad(r.polar)];
    const ty = Math.tan(degToRad(fov / 2));
    return (this.known = {
      azimuth: r.azimuth, polar: r.polar, fov, aspect, ty, tx: ty * aspect,
      right: new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)),
      up: new THREE.Vector3(-Math.cos(p) * Math.sin(a), Math.sin(p), -Math.cos(p) * Math.cos(a)),
      back: new THREE.Vector3(Math.sin(p) * Math.sin(a), Math.cos(p), Math.sin(p) * Math.cos(a)),
    });
  }
  private known: Axes | null = null;

  private legal(r: Rig): Rig {
    return {
      x: clamp(r.x, TARGET.min.x, TARGET.max.x), y: clamp(r.y, TARGET.min.y, TARGET.max.y), z: clamp(r.z, TARGET.min.z, TARGET.max.z),
      azimuth: r.azimuth, polar: clamp(r.polar, POLAR.min, POLAR.max), distance: clamp(r.distance, DISTANCE.min, DISTANCE.max),
    };
  }

  /** How many times further away than the rig says the camera stands because the window is narrow. */
  private get further(): number {
    return Math.max(1, (NORMAL * Math.max(1, COMPOSED / this.camera.aspect)) / LENS.nice);
  }

  /** Metres between target and camera. Inside the room the camera behaves like one on a spring arm: walls push it towards the target. */
  private reach(r: Rig): number {
    const dir = _d.setFromSphericalCoords(1, degToRad(r.polar), degToRad(r.azimuth));
    let reach = r.distance * this.further;
    for (const a of ['x', 'y', 'z'] as const) {
      const d = dir[a];
      if (Math.abs(d) < 1e-5) continue;
      const wall = d > 0 ? this.bounds.max[a] : this.bounds.min[a];
      const t = (wall - r[a]) / d;
      // Soft minimum: glides along the wall instead of hitting it
      if (t > 0) reach = softMin(reach, t, 0.12);
    }
    return Math.max(0.2, reach);
  }

  /** Degrees of the lens, from top to bottom, that the place of the camera asks for. */
  private natural(r: Rig): number {
    const narrow = Math.max(1, COMPOSED / this.camera.aspect);
    // Wide windows keep their lens, except from above: there the ceiling is far too close for the whole table. Looking
    // down on it, a table stays undistorted through any lens.
    const down = 1 - THREE.MathUtils.smoothstep(r.polar, 18, 42);
    const above = narrow === 1 ? down : 1;
    if (above === 0) return FOV;
    const most = LENS.most + (LENS.down - LENS.most) * down;
    return 2 * THREE.MathUtils.radToDeg(Math.atan(NORMAL + (Math.min((NORMAL * narrow * r.distance) / this.reach(r), most) - NORMAL) * above));
  }

  /** Writes the camera. */
  private place(dt: number): void {
    const n = this.now;
    const cam = this.camera;
    this.target.set(n.x, n.y, n.z);
    const dir = v.setFromSphericalCoords(1, degToRad(n.polar), degToRad(n.azimuth));
    cam.position.copy(this.target).addScaledVector(dir, this.reach(n));
    cam.position.y = Math.max(cam.position.y, this.bounds.min.y);
    cam.lookAt(this.target);
    this.tremble(dt);
    const fov = this.lens?.fov ?? this.natural(n);
    this.slack = this.lens === this.glass ? this.slack * Math.exp(-dt * 2.5) : cam.fov - fov;
    this.glass = this.lens;
    if (Math.abs(this.slack) < 0.01) this.slack = 0;
    if (Math.abs(cam.fov - fov - this.slack) > 1e-3) {
      cam.fov = fov + this.slack;
      cam.updateProjectionMatrix();
    }
    const { back } = this;
    if (back) {
      back.t += dt / back.seconds;
      const to = shotOf(cam);
      useShot(mixShots(back.from, { ...to, at: to.at.clone() }, THREE.MathUtils.smoothstep(back.t, 0, 1), to), cam);
      if (back.t >= 1) {
        this.back = null;
        this.returned();
      }
    }
    cam.updateMatrixWorld(true);
  }

  private tremble(dt: number): void {
    if (!this.shakes.length) return;
    const cam = this.camera;
    v2.set(0, 0, 0);
    let roll = 0;
    for (const s of this.shakes) {
      s.t += dt;
      const k = s.amp * Math.max(0, 1 - s.t / s.life) ** 2;
      const t = s.t * 46 + s.seed;
      v2.x += k * (Math.sin(t) + 0.5 * Math.sin(t * 2.17 + 1));
      v2.y += k * (Math.sin(t * 1.27 + 2) + 0.5 * Math.sin(t * 2.63));
      roll += k * 0.9 * Math.sin(t * 0.83 + 4);
    }
    this.shakes = this.shakes.filter((s) => s.t < s.life);
    cam.translateX(v2.x);
    cam.translateY(v2.y);
    cam.rotateZ(roll);
  }

  private stop(): void {
    for (const k of KEYS) this.vel[k] = 0;
    this.fling.azimuth = this.fling.polar = 0;
  }

  private land(): void {
    const f = this.flight;
    this.flight = null;
    if (!f) return;
    this.goal = { ...this.now };
    if (f.t >= 1) this.goal = { ...f.to };
    f.done();
  }

  // ---------------------------------------------------------------------------------------------------------- input

  private grabbed(): void {
    if (this.flight) this.land();
    this.goal = { ...this.now };
    this.fling.azimuth = this.fling.polar = 0;
    this.wound = false;
    if (this.follow) this.own = true;
  }

  private onDown = (e: PointerEvent): void => {
    if (!this.enabled || this.trip) return;
    if (this.fingers.size === 0) {
      if (!this.directing) this.grabbed();
      this.mode = e.button === 2 || e.button === 1 || e.shiftKey ? 'pan' : 'orbit';
    }
    this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, from: { x: e.clientX, y: e.clientY } });
    this.stamp = e.timeStamp;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Replayed events (see src/ui/bench.ts) may belong to a pointer that is already gone.
    }
  };

  private onMove = (e: PointerEvent): void => {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    if (!this.enabled) {
      this.fingers.clear();
      return;
    }
    if (this.directing) {
      if (Math.hypot(e.clientX - f.from.x, e.clientY - f.from.y) < TAP) return;
      this.grabbed();
      for (const g of this.fingers.values()) Object.assign(g, g === f ? { x: e.clientX, y: e.clientY } : {});
      this.stamp = e.timeStamp;
      return;
    }
    const before = this.pinch();
    const dx = e.clientX - f.x;
    const dy = e.clientY - f.y;
    f.x = e.clientX;
    f.y = e.clientY;
    if (this.fingers.size === 1) {
      if (this.mode === 'pan') this.pan(dx, dy);
      else {
        const k = 180 / Math.max(400, this.canvas.clientHeight);
        this.goal.azimuth -= dx * k;
        this.goal.polar = clamp(this.goal.polar - dy * k * 0.8, POLAR.min, POLAR.max);
        const dt = Math.max(4, e.timeStamp - this.stamp) / 1000;
        const mix = 1 - Math.exp(-dt * 25);
        this.fling.azimuth += ((-dx * k) / dt - this.fling.azimuth) * mix;
        this.fling.polar += ((-dy * k * 0.8) / dt - this.fling.polar) * mix;
      }
    } else {
      const after = this.pinch();
      if (before && after) {
        this.goal.distance = clamp(this.goal.distance * (before.d / Math.max(1, after.d)), DISTANCE.min, DISTANCE.max);
        this.goal.azimuth += THREE.MathUtils.radToDeg(Math.atan2(Math.sin(after.a - before.a), Math.cos(after.a - before.a)));
        this.pan(after.x - before.x, after.y - before.y);
      }
    }
    this.stamp = e.timeStamp;
  };

  private onUp = (e: PointerEvent): void => {
    if (!this.fingers.delete(e.pointerId)) return;
    // Held still before letting go: no fling
    if (e.timeStamp - this.stamp > 60 || this.mode === 'pan' || this.fingers.size) this.fling.azimuth = this.fling.polar = 0;
    this.fling.azimuth = clamp(this.fling.azimuth, -220, 220);
    this.fling.polar = clamp(this.fling.polar, -120, 120);
    if (this.fingers.size === 1) this.mode = 'orbit';
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    if (!this.enabled || this.trip) return;
    if (this.flight || this.directing) this.grabbed();
    const unit = e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? 400 : 1;
    // Browsers report a trackpad pinch as wheel + ctrl with small deltas.
    const dy = clamp(e.deltaY * unit, -140, 140) * (e.ctrlKey ? 7 : 1);
    const next = clamp(this.goal.distance * Math.exp(dy * 0.0011), DISTANCE.min, DISTANCE.max);
    this.towards(e, next / this.goal.distance);
    this.goal.distance = next;
    if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 0.5) this.goal.azimuth += clamp(e.deltaX * unit, -80, 80) * 0.12;
  };

  /** Zooming in moves the target a little towards the pointer, so that one can dive at a part. */
  private towards(e: WheelEvent, ratio: number): void {
    if (ratio >= 1) return;
    const r = this.canvas.getBoundingClientRect();
    v.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2, 0.5).unproject(this.camera).sub(this.camera.position).normalize();
    if (v.y > -0.02) return;
    const t = (this.goal.y - this.camera.position.y) / v.y;
    if (t <= 0 || t > 6) return;
    v.multiplyScalar(t).add(this.camera.position);
    const k = (1 - ratio) * 0.8;
    this.goal.x += (v.x - this.goal.x) * k;
    this.goal.z += (v.z - this.goal.z) * k;
  }

  private pinch(): { d: number; a: number; x: number; y: number } | null {
    const [a, b] = [...this.fingers.values()];
    return a && b ? { d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null;
  }

  /** Moves the target in the plane of the table, exactly under the pointer. */
  private pan(dx: number, dy: number): void {
    const perPixel = (2 * this.camera.position.distanceTo(this.target) * Math.tan(degToRad(this.camera.fov / 2))) / Math.max(1, this.canvas.clientHeight);
    const a = degToRad(this.goal.azimuth);
    const depth = perPixel / Math.max(0.35, Math.cos(degToRad(this.goal.polar)));
    this.goal.x += -Math.cos(a) * dx * perPixel - Math.sin(a) * dy * depth;
    this.goal.z += Math.sin(a) * dx * perPixel - Math.cos(a) * dy * depth;
  }
}

/** Metres to the right of the middle of the picture, above it and away from the camera, and around the place. */
interface Dot { x: number; y: number; depth: number; r: number }
/** What places cover of the picture after a shift, if half of it is `tx` by `ty` metres at a distance of one metre. */
function cover(dots: readonly Dot[], tx: number, ty: number, sx = 0, sy = 0): Panel {
  const b: Panel = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
  for (const { x, y, depth, r } of dots) {
    const [w, h] = [tx * depth, ty * depth];
    b.x0 = Math.min(b.x0, (x - sx - r) / w);
    b.x1 = Math.max(b.x1, (x - sx + r) / w);
    b.y0 = Math.min(b.y0, (y - sy - r) / h);
    b.y1 = Math.max(b.y1, (y - sy + r) / h);
  }
  return b;
}
const over = (a: Panel, b: Panel): boolean => a.x1 > b.x0 && a.x0 < b.x1 && a.y1 > b.y0 && a.y0 < b.y1;

function rigOf(c: CameraPose): Rig {
  return { x: c.target[0], y: c.target[1], z: c.target[2], azimuth: c.azimuth, polar: c.polar, distance: c.distance };
}

const softMin = (a: number, b: number, k: number): number => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return b + (a - b) * h - k * h * (1 - h);
};

/** Metres from the rocket and above its launch pad, the best place first. */
const SEATS = [[1.75, 0.45], [1.75, 0.65], [1.8, 0.9]] as const;

/** Where the camera may wait for the ignition without anything between it and the rocket. */
function freeSeat(world: SimWorld, rocket: PartInstance): { side: number; reach: number; height: number } {
  const { x, y, z } = rocket.pos;
  // The way up leads to the middle of the room, so rather from there.
  const wanted = clamp(-x * 25, -20, 20);
  let best = { side: wanted, reach: SEATS[0][0] as number, height: SEATS[0][1] as number };
  let least = Infinity;
  const beams = world.lasers.filter((l) => l.active()).flatMap((l) => l.path.slice(1).map((end, i) => new THREE.Line3(new THREE.Vector3().copy(l.path[i]!), new THREE.Vector3().copy(end))));
  const foot = new THREE.Vector3(x, y + 0.03, z);
  const nose = new THREE.Vector3(x, y + 0.6, z);
  for (const [reach, height] of SEATS) {
    for (const turn of [0, 12, -12, 24, -24, 36, -36]) {
      const a = degToRad(wanted + turn);
      const seat = v.set(x + Math.sin(a) * reach, y + height, z + Math.cos(a) * reach);
      let price = Math.abs(turn) / 100 + height;
      for (const up of [0.06, 0.2, 0.42]) if (hidden(world, v2.set(x, y + up, z), seat, rocket)) price += 1;
      // A beam right in front of the lens would cut the picture in two.
      if (beams.some((b) => crosses(b, seat, foot, nose))) price += 2;
      if (price < least - 1e-6) [least, best] = [price, { side: wanted + turn, reach, height }];
    }
  }
  return best;
}

/** Does a line pass through a triangle? */
function crosses(line: THREE.Line3, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): boolean {
  const ray = new THREE.Ray(line.start, line.delta(new THREE.Vector3()).normalize());
  const at = ray.intersectTriangle(a, b, c, false, new THREE.Vector3());
  return at !== null && at.distanceTo(line.start) < line.distance();
}

function hidden(world: SimWorld, from: THREE.Vector3, to: THREE.Vector3, but: PartInstance): boolean {
  const way = new THREE.Vector3().subVectors(to, from);
  const l = way.length();
  const others = (c: RAPIER.Collider): boolean => world.colliderInfo(c)?.body.part !== but;
  return world.rapier.castRay(new RAPIER.Ray(from, way.divideScalar(l)), l, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined, others) !== null;
}

/** Watches the table: what moves, and which part of it is the most interesting. The lens focuses on that one. */
class Director {
  readonly focus = new THREE.Vector3();
  hasHero = false;
  /** What moves right now, and where it will be in a moment. Only needed as long as there is no forecast. */
  moving: Cue[] = [];
  private heat = new Map<string, number>();
  private hero: string | null = null;
  private since = 0;

  reset(from: { x: number; y: number; z: number }): void {
    this.heat.clear();
    this.hero = null;
    this.hasHero = false;
    this.since = 0;
    this.moving = [];
    this.focus.copy(from);
  }

  notice(part: string, weight: number): void {
    this.heat.set(part, Math.min(3, (this.heat.get(part) ?? 0) + weight));
  }

  watch(world: SimWorld, dt: number): void {
    this.since += dt;
    const cool = Math.exp(-dt * 1.1);
    for (const [k, h] of this.heat) this.heat.set(k, h * cool);

    interface Seen { id: string; score: number; x: number; y: number; z: number }
    const seen: Seen[] = [];
    this.moving = [];
    for (const p of world.parts.values()) {
      let best: Seen | null = null;
      const heat = this.heat.get(p.id) ?? 0;
      for (const b of p.bodies.values()) {
        if (!b.alive) continue;
        const awake = b.rb.isDynamic() && !b.rb.isSleeping();
        if (!awake && (heat < 0.05 || (best && b.name === 'root'))) continue;
        const { x, y, z } = b.rb.translation();
        if (y < -0.12 || Math.abs(x) > 1.5 || Math.abs(z) > 0.9) continue; // fell off the table
        const l = b.rb.linvel();
        const w = b.rb.angvel();
        const speed = Math.hypot(l.x, l.y, l.z);
        const score = Math.min(1, Math.max(0, speed + 0.03 * Math.hypot(w.x, w.y, w.z) - 0.03) / 0.7) + heat;
        if (!best || score > best.score) best = { id: p.id, score, x, y, z };
        if (speed < 0.15) continue;
        const { min, max } = TARGET;
        for (const s of [0, 0.7]) this.moving.push({ x: clamp(x + l.x * s, min.x, max.x), y: Math.max(0, y), z: clamp(z + l.z * s, min.z, max.z), r: 0.06, rank: MOVES });
      }
      if (best && best.score > 0.02) seen.push(best);
    }
    seen.sort((a, b) => b.score - a.score);
    const top = seen[0];
    if (!top) return;
    const held = seen.find((s) => s.id === this.hero);
    if (!held || (this.since > 1.5 && top.score > held.score * 1.7 + 0.12)) {
      if (top.id !== this.hero) this.since = 0;
      this.hero = top.id;
    }
    this.hasHero = true;
    this.focus.lerp(v.copy(seen.find((s) => s.id === this.hero) ?? top), 1 - Math.exp(-dt * 3));
  }
}
