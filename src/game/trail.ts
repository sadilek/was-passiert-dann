import type { BodyRef, GoalCondition, LaserEmitter, LevelDef, PartInstance, Placement, SimEvent, SimEventType, SimWorld, V3 } from '../sim/index.ts';
import { getPart, goalMet, inputsOf, paramsOf } from '../sim/index.ts';
import { middle } from './forecast.ts';

/** Events that hand the chain on. Hitting and burning out are not among them; what a switched-on part does is in `signal`. */
const LINKS = new Set<SimEventType>(['trigger', 'click', 'ignite', 'explode', 'launch', 'pop', 'cut', 'melt', 'ring', 'done', 'bounce']);
/** Of these, what only answers to a touch: whatever touched it is on its way as before. */
const ECHO = new Set<SimEventType>(['bounce', 'ring']);
/** Metres and radians after which a body counts as moved by the machine. */
const STIR = { way: 0.015, turn: 0.3 };
/** Metres something has to get away from its place to count as on its way, not as a lever, a falling domino or a nudged block; a ball. */
const JOURNEY = { thing: 0.3, ball: 0.12 };
/** Metres a body has to get on with after it has set something off, to be on its way again. */
const AGAIN = 0.15;
/** Metres a ball may have been pushed by the stone that is just falling on it. */
const NUDGED = 0.06;
/** Bodies that already move at this time (seconds) were not set in motion by anything. */
const AT_ONCE = 0.3;
/** Seconds by which two things that happen together may be apart: the machine is looked at only every 32 ms. */
const SOON = 0.07;

/**
 * One thing that has happened. `passed`: when it set off something else; -1 if it is an end of the chain so far.
 * `echo`: see ECHO. `by`: what was on its way right beside it, and where.
 */
interface Link { t: number; id: string; at: V3; passed: number; echo?: boolean; by?: { k: Track; at: V3 }[] }
/**
 * Where the chain has come to an end. `on`: the part at which something on its way ended, `in`: and arrived there.
 * `rank`: 0 for what carries the chain, 1 for a device that has worked in vain and for a ball that still waits for its
 * turn, 2 for what has set off something and then went on.
 */
interface Loose extends Link { on?: string; in?: boolean; rank: 0 | 1 | 2 }
/** Contact with a part on the way: since when, and how far it got there. `ride`: it carries the body, or the part is only touched from the side. */
interface Stop { id: string; ride: boolean; begin: number; t: number; at: V3; from: V3; far: number }
interface Track {
  body: BodyRef;
  turned: { x: number; y: number; z: number; w: number };
  /** Where it stands, and when it was touched first. */
  link: Link;
  moved: boolean;
  /** Farthest it has been from its place. */
  away: number;
  /** Every part it has touched on the way, and the one that matters most recently. */
  met: Map<string, Stop>;
  stop: Stop | null;
  /** How far it got on the bare table without having touched any part. */
  astray: Stop | null;
  /** The last domino it has run against. That is as far as it got, unless the stone falls. */
  stone: Stop | null;
  /** The part it touches or has touched last, and the one before that. */
  now: string | null;
  before: string | null;
  /** What seemed to start because of it, and where it was then. */
  gave: { t: number; at: V3; link: Link; to?: Track }[];
}

export interface End extends V3 { id: string }

/** Metres around something that starts in which its cause is looked for: surely, and at most; and in which a ball was part of it. */
const CAUSE = { near: 0.09, far: 0.4, beside: 0.15 };
/** Metres from a gap in the machine within which an end of the chain belongs to it, and up to which two are equally near. `next`: from a goal that is reached. */
const GAP = { far: 0.7, askew: 0.35, same: 0.1, next: 0.2 };
/** Metres by which a ball has to be closer to the goal than one that went on for longer. */
const CLOSER = 0.3;
/**
 * Metres by which a ditch may be wider than the ball that lies in it, and from the last part to the ball: right below the
 * edge of that part, the edge says the same and can be seen better.
 */
const DITCH = { wide: 0.1, near: 0.15, far: 0.4 };
/** Metres between two balls that lie against each other. */
const TOUCH = 0.012;
/** Metres by which the end of a beam has to move to be somewhere else. */
const BEAM = 0.1;
/** Half the table, in metres. */
const TABLE = { x: 1.3, z: 0.7 };
/** What drives or rolls on the table stays at this height, and gets no further than that between two looks. In metres. */
const LEVEL = 0.02;
const LEAP = 0.2;
/** Sides of the reference solution's parts, in metres: closer than this it is the same place. */
const SAME = 0.12;

/** Metres in a second from which something gets on. Less than that is trembling, or rolling out. */
const PACE = 0.05;
/** States that count, burn, melt or grow: as long as one of these changes, something may still come of it. */
const COUNTING = ['rest', 'countdown', 'docht', 'burn', 'melt', 'wuchs', 's', 'flight'];

type Spot = Omit<Placement, 'id'>;
/** `askew`: something like it stands there, but not quite, or turned or set another way. `elsewhere`: parts of its kind that stand where the solution has none and are not made for another gap. */
type Gap = Spot & { askew?: boolean; elsewhere?: string[] };

/** Metres between a point and the outline of a part. What is above it will come down on it: then only the way across counts. */
export function reach(p: Spot, at: V3): number {
  const a = (p.yaw * Math.PI) / 180;
  const [dx, y, dz] = [at.x - p.x, at.y - p.y, at.z - p.z];
  const x = dx * Math.cos(a) - dz * Math.sin(a);
  const z = dx * Math.sin(a) + dz * Math.cos(a);
  const out = (d: number, c: number, half: number): number => Math.max(0, Math.abs(d - c) - half);
  return Math.min(Infinity, ...getPart(p.part).bounds(paramsOf(p)).map(({ c, h }) =>
    Math.hypot(out(x, c[0], h[0]), Math.max(0, c[1] - h[1] - y), out(z, c[2], h[2]))));
}

/** Parts of the reference solution without a counterpart on the table, or with one that is a little off. */
export function gaps(level: Pick<LevelDef, 'solution'>, placed: readonly (Spot & { id?: string })[]): Gap[] {
  const left = [...placed];
  const alike = (a: Spot, b: Spot): boolean => a.part === b.part && JSON.stringify(paramsOf(a)) === JSON.stringify(paramsOf(b));
  const out = level.solution.flatMap((s): Gap[] => {
    const near = left.filter((p) => p.part === s.part && far(p, s) < SAME).sort((a, b) => far(a, s) - far(b, s))[0];
    if (!near) return [s];
    left.splice(left.indexOf(near), 1);
    return far(near, s) < 0.01 && (near.yaw - s.yaw) % 360 === 0 && alike(near, s) ? [] : [{ ...s, askew: true }];
  });
  // The plate for the red cable does not do the work of the one for the blue cable.
  const fits = (p: Spot, g: Gap): boolean => p.part === g.part && (alike(p, g) || !out.some((o) => !o.askew && alike(p, o)));
  return out.map((g) => (g.askew ? g : { ...g, elsewhere: left.flatMap((p) => (p.id && fits(p, g) ? [p.id] : [])) }));
}

/**
 * Follows a run and knows where the chain came to an end: at the last part that was set off, or, for something that rolls
 * or flies, at the last part it touched: where it left a track, or the wall that threw it back. Where it falls down or
 * comes to rest after that means nothing. Of several ends the one next to a gap counts, otherwise the last one; of
 * several balls the one that got closest to a goal that is still missing. Says nothing about what is missing there.
 */
export class Trail {
  private tracks: Track[] = [];
  private tracked = new Set<BodyRef>();
  private links: Link[] = [];
  /** What a part has set off outside of itself. */
  private handed = new Map<string, { t: number; link: Link }[]>();
  /** What holds each channel on right now. */
  private lit = new Map<string, Set<string>>();
  /** Who has let go of each channel last. */
  private off = new Map<string, { t: number; id: string; at: V3 }>();
  /** Beams that the machine has switched on, and the last thing they reached. */
  private beams = new Map<string, Link>();
  /** Lasers that burn from the start: scenery, until something lets their beam go elsewhere. */
  readonly steady: Set<string>;
  /** Where the beam of each of them ran in the beginning. */
  private home = new Map<string, V3[]>();
  /** Belts that run from the start. */
  private readonly belts: ReadonlySet<string>;
  /** How far each fuse has burned. */
  private sparks = new Map<string, Link[]>();
  /** First look after four steps, then every eighth: always the same steps, so the mark does not depend on the frame rate. */
  private next = 0.016;

  constructor(private readonly world: SimWorld, private readonly goal: GoalCondition[] = [], private readonly missing: readonly Gap[] = []) {
    this.steady = new Set(world.lasers.filter((l) => l.active()).map((l) => l.part.id));
    this.belts = new Set([...world.parts.values()].filter((p) => p.params['dauer'] === true).map((p) => p.id));
    this.gather();
  }
  /** Some bodies come free only during the run: toast, melting ice. */
  private gather(): void {
    for (const body of this.world.bodies) {
      if (!body.alive || this.tracked.has(body) || !body.rb.isDynamic()) continue;
      this.tracked.add(body);
      const link = { t: 0, id: body.part.id, at: { ...body.rb.translation() }, passed: -1 };
      this.tracks.push({ body, link, turned: { ...body.rb.rotation() }, moved: false, away: 0, met: new Map(), stop: null, astray: null, stone: null, now: null, before: null, gave: [] });
    }
  }

  event(e: SimEvent): void {
    const t = this.world.time;
    // Something that bounces off again touches a part for a few steps only, and nobody may be looking just then.
    if (e.type === 'impact') for (const k of this.tracks) if (k.moved && k.body.alive && !stone(k) && far(k.body.rb.translation(), e.pos) < 0.2) this.touch(k, t, 0.01);
    // What happens at once is how the table is set up: a plate with something on it, a beam on a photocell.
    if (t < 0.05) return;
    if (LINKS.has(e.type) && this.counts(e)) this.note(e, { ...e.pos });
    if (e.type !== 'signal') return;
    const channel = String(e.data?.['channel']);
    const lit = this.lit.get(channel) ?? new Set();
    const already = lit.size > 0 && !lit.has(e.part);
    if (e.data?.['on'] === true) this.lit.set(channel, lit.add(e.part));
    else if (lit.delete(e.part)) this.off.set(channel, { t, id: e.part, at: { ...e.pos } });
    if (e.data?.['on'] !== true) return;
    // A cell that keeps the current on has done its work, but nothing begins because of it.
    if (already) return this.hand(e.part, { t, id: e.part, at: { ...e.pos }, passed: t });
    for (const p of this.world.parts.values()) {
      if (!inputsOf(p).includes(channel) || !p.behavior.onSignal || this.belts.has(p.id) || this.steady.has(p.id)) continue;
      const { x, y, z } = middle(p.placement);
      const link = { t, id: p.id, at: { x, y, z }, passed: -1 };
      this.hand(e.part, link);
      this.links.push(link);
    }
  }
  private hand(id: string, link: Link): void {
    this.handed.set(id, [...(this.handed.get(id) ?? []), { t: link.t, link }]);
  }
  /** Whoever rolls against the foot of a trampoline does not jump. And what switches off again does not begin anything. */
  private counts(e: SimEvent): boolean {
    const part = this.world.parts.get(e.part);
    if (!part) return true;
    // The magnet clicks before it switches, all others after that.
    if (e.type === 'click' && part.state['on'] === (part.def.id === 'magnet')) return false;
    return e.type !== 'bounce' || part.def.category === 'bahn' || e.pos.y > part.pos.y + 0.06;
  }

  private note(e: SimEvent, at: V3): void {
    // The points change behind a ball, for the next one.
    const link: Link = { t: this.world.time, id: e.part, at, passed: -1, echo: ECHO.has(e.type) || this.world.parts.get(e.part)?.def.id === 'weiche' };
    this.beside(link, at);
    // Ice does not melt because of the ball that waits behind it.
    this.cause(link, at, undefined, e.type !== 'melt');
    this.poured(link);
    this.links.push(link);
  }
  /** Whatever has drunk something and gets going after that was set off by the can as well, however far away that stands. */
  private poured(start: Link): void {
    const thirsty = this.world.wettables.filter((g) => g.wet && g.part.id === start.id).map((g) => g.pos());
    for (const { part, puddle } of this.world.jets) {
      if (!puddle || !thirsty.some((p) => Math.hypot(p.x - puddle.at.x, p.z - puddle.at.z) <= puddle.r)) continue;
      for (const l of this.links) if (l.id === part.id) l.passed = start.t;
      this.hand(part.id, start);
    }
  }

  /** Remembers what was right there. `lying`: only what had not been on its way, so it cannot be what knocked the stone over. */
  private beside(link: Link, at: V3, lying = false): void {
    link.by = [];
    for (const k of this.tracks) {
      if (!k.moved || !k.body.alive || stone(k) || k.link.id === link.id || (lying && k.away > NUDGED && speed(k.body) > 0.1)) continue;
      const p = k.body.rb.translation();
      if (far(p, at) < CAUSE.beside) link.by.push({ k, at: { ...p } });
    }
  }

  /** Something has just started at `at`: whatever set it off is no longer an end. */
  private cause(start: Link, at: V3, self?: Track, bodies = true): void {
    const { t, id } = start;
    // The glove flies out because its part has just been set off, not because of the marble it has hit since then.
    const own = self && this.links.filter((l) => l.id === id && l.t > t - 0.1);
    if (own?.length) return own.forEach((l) => { l.passed = t; });
    let best: { link: Link; d: number; k?: Track } | null = null;
    const pass = (link: Link, k?: Track): void => {
      link.passed = t;
      k?.gave.push({ t, at: { ...(k.body.alive ? k.body.rb.translation() : k.link.at) }, link: start, ...(self ? { to: self } : {}) });
    };
    const look = (link: Link, place: V3, k?: Track): void => {
      const d = link.id === id && !self ? 0 : far(place, at);
      if (d < CAUSE.near) pass(link, k);
      if (d < (best?.d ?? CAUSE.far)) best = { link, d, ...(k ? { k } : {}) };
    };
    if (bodies) for (const k of this.tracks) if (k.moved && k !== self) look(k.link, k.body.alive ? k.body.rb.translation() : (k.stop?.at ?? k.link.at), k);
    for (const l of this.links) look(l, l.at);
    for (const l of [...this.sparks.values()].flat()) look(l, l.at);
    for (const l of this.world.lasers) {
      const beam = this.beams.get(l.part.id);
      if (beam && l.onto === id) look(beam, at);
    }
    if (!best) return;
    const { link, k } = best as { link: Link; k?: Track };
    pass(link, k);
    // A mirror that has turned a beam to this place has done as much as the laser.
    const beam = this.world.lasers.find((l) => this.beams.get(l.part.id) === link);
    for (const l of beam ? this.links : []) if (this.mirror(l.id) && l.id !== id && beam!.path.slice(1, -1).some((q) => far(q, l.at) < BEAM)) {
      l.passed = t;
      this.hand(l.id, start);
    }
    if (link.id !== id) this.hand(link.id, start);
  }

  /** Call after every step of the session; looks at the machine about thirty times per simulated second. */
  watch(): void {
    const t = this.world.time;
    if (t < this.next) return;
    this.next = t + 0.032;
    this.gather();
    for (const k of this.tracks) this.track(k, t);
    this.glance(t);
    for (const l of this.world.lasers) this.beam(l, t);
    for (const [id, p] of this.world.parts) {
      const s = p.state['funken'];
      if (!Array.isArray(s) || !s.length) continue;
      if (!this.sparks.has(id)) for (const q of this.links) if (q.id === id) q.passed = t;
      // A cord burns both ways: each of its two ends may be one of the chain.
      for (let i = 0; i < s.length; i += 3) {
        const [x, y, z] = s.slice(i, i + 3) as [number, number, number];
        const at = outside(p, x, y, z);
        const old = this.sparks.get(id) ?? [];
        const same = old.find((q) => far(q.at, at) < 0.03);
        if (same) Object.assign(same, { t, at });
        else this.sparks.set(id, [...old, { t, id, at, passed: -1 }]);
      }
    }
  }

  /** Four pictures of every second, of the last one. */
  private album: { t: number; at: Map<Track, V3>; count: string }[] = [];
  private glance(t: number): void {
    if (t - (this.album.at(-1)?.t ?? -1) < 0.25) return;
    this.album.push({ t, at: new Map(this.tracks.filter((k) => k.body.alive).map((k) => [k, { ...k.body.rb.translation() }])), count: this.count() });
    if (this.album.length > 5) this.album.shift();
  }
  private count(): string {
    return JSON.stringify([...this.world.parts.values()].map((p) => COUNTING.map((c) => p.state[c])));
  }
  /**
   * Is something still on its way on the table, or has something happened within the last second? Not a swinging pendulum,
   * a board that rocks, or a ball down on the floor: nothing will come of those.
   */
  underWay(): boolean {
    const { t, at, count } = this.album[0] ?? { t: 0, at: new Map<Track, V3>(), count: this.count() };
    if (this.links.some((l) => l.t > t) || this.count() !== count) return true;
    return this.tracks.some((k) => {
      const from = at.get(k);
      if (!from || !k.moved || !k.body.alive || !(ball(k) || (free(k) && k.body.part.def.category !== 'mechanik'))) return false;
      const p = k.body.rb.translation();
      return p.y > -0.05 && speed(k.body) > 0.02 && far(p, from) > PACE;
    });
  }

  private mirror(id: string): boolean {
    return /spiegel$/.test(this.world.parts.get(id)?.def.id ?? '');
  }
  private beam(l: LaserEmitter, t: number): void {
    const id = l.part.id;
    if (!l.active() || l.path.length < 2) return;
    // Some are switched on by the first signals only.
    if (t < 0.05) this.steady.add(id);
    // A beam that ends nowhere has left the machine at its last mirror.
    // Neither is something that only passes through it a place it got to: a moment later the mark would hang in the air.
    const crossed = this.tracks.some((k) => k.link.id === l.onto && k.moved && k.body.alive && free(k) && speed(k.body) > 0.05);
    if (crossed && this.beams.has(id)) return;
    const lost = crossed || l.onto === undefined || this.mirror(l.onto);
    const at = l.path.at(lost ? -2 : -1)!;
    if (this.steady.has(id)) {
      if (!this.home.has(id)) this.home.set(id, l.path.map((q) => ({ ...q })));
      // Something has got into its way, or nothing is any more behind the last mirror: neither is a step forward.
      if (along(this.home.get(id)!, at) < BEAM) return void this.beams.delete(id);
    }
    const old = this.beams.get(id);
    if (!old) for (const q of this.links) if (q.id === id) q.passed = t;
    if (!old || far(old.at, at) > BEAM) this.beams.set(id, { t, id, at: { ...at }, passed: -1 });
    else old.at = { ...at };
  }

  private track(k: Track, t: number): void {
    if (!k.body.alive) return;
    const p = k.body.rb.translation();
    if (!k.moved) {
      const q = k.body.rb.rotation();
      const cos = Math.abs(q.x * k.turned.x + q.y * k.turned.y + q.z * k.turned.z + q.w * k.turned.w);
      if (far(p, k.link.at) < STIR.way && 2 * Math.acos(Math.min(1, cos)) < STIR.turn) return;
      k.moved = true;
      k.link.t = t;
      this.beside(k.link, p, stone(k));
      if (t > AT_ONCE || stone(k)) this.cause(k.link, p, k);
    }
    if (k.body.rb.isSleeping()) return;
    k.away = Math.max(k.away, far(p, k.link.at));
    this.touch(k, t, 0.003);
  }

  /**
   * When a body last set something off or got somewhere with a part, as far as is known. From then on it only rolls out,
   * or falls, or lies there: the camera does not follow it any more (Forecast). Infinity for what is not known here.
   */
  spent(body: BodyRef): number {
    this.known ??= new Map();
    if (this.known.size < this.tracks.length) for (const k of this.tracks) this.known.set(k.body, k);
    const k = this.known.get(body);
    return k ? Math.max(k.link.t, k.link.passed, k.stop?.t ?? 0) : Infinity;
  }
  private known: Map<BodyRef, Track> | null = null;

  /** Takes down what a body has contact with right now. `skin`: metres that still count as contact. */
  private touch(k: Track, t: number, skin: number): void {
    const p = k.body.rb.translation();
    this.stray(k, t, p);
    for (const [id, ride] of this.touching(k.body, skin)) {
      const old = k.met.get(id);
      const stop = { id, ride, begin: t, t, at: { ...p }, from: { ...p }, far: 0 };
      if (k.stop && !old && this.started(id, k.link.id)) continue;
      const domino = this.world.parts.get(id)?.def.id.startsWith('domino');
      if (!domino && k.now !== id) [k.before, k.now] = [k.now, id];
      if (domino) {
        if (k.stone?.id !== id) k.stone = stop;
      } else if (!old || (ride && !old.ride) || (!ride && this.round(k, old))) {
        // The order of the map is that of the visits.
        k.met.delete(id);
        k.met.set(id, stop);
        k.stop = stop;
      } else if (ride) {
        // Only the way forward counts: what rolls back again has been there already. A loop comes back close to where it began.
        const d = this.world.parts.get(id)?.def.id === 'looping' ? old.far + 1 : far(p, old.from);
        if (d <= old.far + (k.stop === old ? 0.004 : 0.05)) continue;
        Object.assign(old, { t, at: { ...p }, far: d });
        k.stop = old;
      }
    }
  }

  private stray(k: Track, t: number, at: V3): void {
    const from = k.link.at;
    // What flies or falls comes down somewhere, and that means nothing.
    if (Math.abs(at.y - from.y) > LEVEL || Math.abs(at.x) > TABLE.x || Math.abs(at.z) > TABLE.z) return;
    const d = far(at, from), before = k.astray?.far ?? 0;
    if (d > before + 0.004 && d < before + LEAP) k.astray = { id: '', ride: false, begin: k.link.t, t, at: { ...at }, from, far: d };
  }

  /** Did this device set off, by a detour, what now falls back on it? */
  private started(device: string, id: string, seen = new Set<string>()): boolean {
    if (seen.has(device)) return false;
    seen.add(device);
    return (this.handed.get(device) ?? []).some(({ link }) => link.id === id || this.started(link.id, id, seen));
  }
  /** Has it come back to this part by another way, past two others, and not just bounced off or rolled back the way it came? */
  private round(k: Track, old: Stop): boolean {
    const since = [...k.met.values()].filter((s) => s.begin > old.t);
    return since.length > 1 && k.before !== since[0]!.id;
  }

  /**
   * The parts a body touches right now, and whether they carry it or only stand beside it. Not what has been set in motion
   * itself: neither the next ball of a train nor the stones a ball has knocked down are a place to get to.
   */
  private touching(b: BodyRef, skin: number): Map<string, boolean> {
    const { world } = this;
    const out = new Map<string, boolean>();
    let down = false;
    for (let i = 0; i < b.rb.numColliders(); i++) {
      const c = b.rb.collider(i);
      world.rapier.contactPairsWith(c, (o) => {
        const other = world.colliderInfo(o);
        if (!other || other.part.id === b.part.id) return;
        let touches = false;
        let carries = false;
        world.rapier.contactPair(c, o, (m) => {
          for (let n = 0; n < m.numContacts(); n++) {
            if (m.contactDist(n) >= skin) continue;
            touches = true;
            carries ||= Math.abs(m.normal().y) > 0.3;
          }
        });
        if (!touches) return;
        const { part } = other;
        if (part === world.stage) down = true;
        // Whoever rolls against a cabinet down there has not got anywhere.
        else if (part.def.id === 'podest' && !carries) return;
        else if (!this.tracks.some((k) => k.moved && k.body === other.body && (free(k) || stone(k)))) out.set(part.id, carries || out.get(part.id) === true);
      });
    }
    // Lying on the table: whatever else it touches stands beside it.
    if (down) for (const id of out.keys()) out.set(id, false);
    if ((b.opts.windArea ?? 0) > 0) for (const w of world.windZones) if (w.active() && world.airSpeedAt(b.rb.translation(), b) > 0.5) out.set(w.part.id, true);
    return out;
  }

  /** Several parts that ride on running belts from the start and meet nothing else: a parade, not the chain. */
  private parade(): Set<string> {
    const riders = this.tracks.filter((k) => k.moved && k.link.t < AT_ONCE && [...k.met.keys()].some((id) => this.belts.has(id)));
    const out = new Set(riders.map((k) => k.link.id));
    for (let before = -1; before !== out.size;) {
      before = out.size;
      for (const k of riders) if ([...k.met.keys()].some((id) => !this.belts.has(id) && !out.has(id))) out.delete(k.link.id);
    }
    // One alone is no parade.
    return out.size > 1 ? out : new Set();
  }

  /** On its way, as against levers, dominoes not on a belt, what was only pushed aside, and balls that have rolled up to where they wait. */
  private travels(k: Track): boolean {
    return (k.stop !== null || k.astray !== null) && (!stone(k) || this.world.parts.get(k.stop?.id ?? '')?.def.id === 'foerderband') && k.away > (ball(k) && k.link.t > AT_ONCE ? JOURNEY.ball : JOURNEY.thing);
  }
  /** When a part has last set off something other than `but`; -1: never. */
  private handedOn(id: string, but?: Link): number {
    return Math.max(-1, ...(this.handed.get(id) ?? []).filter((h) => h.link !== but).map((h) => h.t));
  }
  private over(l: Link): boolean {
    return l.passed >= 0 || this.handedOn(l.id) >= l.t - SOON;
  }
  /** Did something roll on that was right beside it when it happened: past the points, over the ice that has melted? */
  private left(l: Link): boolean {
    return l.by?.some(({ k, at }) => this.travels(k) && got(k).t > l.t + SOON && far(got(k).at, at) > AGAIN) ?? false;
  }
  /** Was the body with this part when that happened to it? Then the part has only sent it on, like a pair of points. */
  private with(k: Track, l: Link): boolean {
    const s = k.met.get(l.id);
    if (!s || s.begin > l.t + SOON) return false;
    return l.echo === true || (s.ride && s.t >= l.t - 2 * SOON && this.handedOn(l.id, k.link) < l.t - SOON);
  }
  /** Has it rolled up to its barrier by itself and still lies there? */
  private waits(k: Track): boolean {
    return k.link.t < AT_ONCE && got(k).ride && k.body.alive && far(k.body.rb.translation(), got(k).at) < 0.05;
  }
  /** When and where a body has last set off something that got anywhere. */
  private gave(k: Track): { t: number; at: V3 } | null {
    const out: { t: number; at: V3 }[] = k.gave.filter(({ link, to }) => {
      if (!to) return !this.with(k, link);
      const hands = this.handedOn(to.link.id, k.link) >= to.link.t - SOON;
      return hands || (!k.met.get(to.link.id)?.ride && (stone(to) || this.travels(to) || this.over(to.link)));
    });
    // Whatever the part under it has set off is its doing as well.
    const t = k.stop?.ride ? this.handedOn(k.stop.id, k.link) : -1;
    if (t >= 0 && t >= k.stop!.begin - SOON) out.push({ t, at: k.stop!.at });
    return out.sort((a, b) => a.t - b.t).at(-1) ?? null;
  }

  /**
   * Where a ball lies that has dropped from its last part into the ditch between two cabinets: it is stuck there for everybody
   * to see. Or one that has rolled off the end of the track onto the table and stopped a little farther on.
   */
  private lies(k: Track, { at: last, ride }: Stop): V3 | null {
    const { world } = this;
    if (!ball(k) || !k.body.alive || speed(k.body) > 0.05) return null;
    const p = k.body.rb.translation();
    const r = k.body.rb.collider(0).radius();
    const way = Math.hypot(p.x - last.x, p.z - last.z);
    if (p.y > r + 0.01 || way < DITCH.near || way > DITCH.far) return null;
    // A wall that has thrown it back says more than the place where it rolled out.
    if (last.y < p.y + LEVEL) return ride ? { ...p } : null;
    if (p.y > last.y - r) return null;
    const wall = (x: number, z: number): number => world.rapier.castRay(
      new world.R.Ray(p, { x, y: 0, z }), 2 * r + DITCH.wide, true, undefined, undefined, undefined, undefined, (c) => world.colliderInfo(c)?.part.def.id === 'podest',
    )?.timeOfImpact ?? Infinity;
    // Straight across is where the walls are closest to each other.
    for (let i = 0; i < 12; i++) {
      const [x, z] = [Math.cos((i * Math.PI) / 12), Math.sin((i * Math.PI) / 12)];
      if (wall(x, z) + wall(-x, -z) < 2 * r + DITCH.wide) return { ...p };
    }
    return null;
  }

  /**
   * For a belt, a fan or a laser that stands still again because its current has gone: the switch that has let go. It is as
   * good a place to look at as the device, and the better one if no gap is near either. A lamp has done its work.
   */
  private unplugged(l: Link): Link[] {
    const p = this.world.parts.get(l.id);
    if (!p?.behavior.onSignal || p.def.id === 'relais' || p.state['on'] !== false || p.state['done'] === true || inputsOf(p).some((c) => this.lit.get(c)?.size)) return [];
    const from = this.source(inputsOf(p));
    return from ? [{ ...l, ...from }] : [];
  }
  /** Which switch was the last to let go of these channels, past all relays. */
  private source(channels: string[], seen: string[] = []): { id: string; at: V3 } | undefined {
    const off = channels.flatMap((c) => this.off.get(c) ?? []).filter((o) => !seen.includes(o.id)).sort((a, b) => a.t - b.t).at(-1);
    const part = off && this.world.parts.get(off.id);
    if (!off || !part) return undefined;
    return (part.def.id === 'relais' && this.source(inputsOf(part), [...seen, off.id])) || { id: off.id, at: off.at };
  }

  /** The domino that something has run against after `t` without knocking it down. */
  private stands(s: Stop | null, t: number): Stop | null {
    return s && s.t > t && !this.tracks.some((k) => k.moved && k.link.id === s.id) ? s : null;
  }

  /** Everything that has set off nothing more, in order. */
  ends(): Loose[] {
    const out: Loose[] = [...this.beams.values(), ...[...this.sparks.values()].flat()].filter((l) => l.passed < 0).map((l) => ({ ...l, rank: 0 }));
    const going = this.tracks.filter((k) => k.moved && this.travels(k));
    /** Balls that have come to a device after it was switched on: they are the end there, not the device. */
    const guests = new Set<Track>();
    for (const l of this.links) {
      if (this.over(l) || this.left(l) || going.some((k) => this.with(k, l))) continue;
      const came = going.filter((k) => ball(k) && (k.met.get(l.id)?.begin ?? 0) > l.t + SOON);
      if (came.length) came.forEach((k) => guests.add(k));
      else for (const e of [l, ...this.unplugged(l)]) out.push({ ...e, rank: 1 });
    }
    for (const k of this.tracks) {
      if (!k.moved) continue;
      if (!this.travels(k)) {
        // A ball that has rolled up to its barrier and still waits there has not had its turn yet.
        if (!(k.link.t < AT_ONCE && !stone(k)) && !this.over(k.link) && !this.left(k.link)) out.push({ ...k.link, rank: stone(k) ? 0 : 1 });
        continue;
      }
      // Whoever has handed on and gets farther after that is on its way again.
      const gave = this.gave(k), stop = this.stands(k.stone, got(k).t) ?? got(k);
      const again = gave !== null && stop.t > gave.t + SOON && far(stop.at, gave.at) > AGAIN;
      const rank = gave ? (guests.has(k) ? 1 : 2) : this.waits(k) ? 1 : 0;
      // It has handed on and rolled past what should have come next.
      const past = gave !== null && !again && ball(k) && k.away - far(stop.at, k.link.at) > JOURNEY.thing;
      if (!gave || again || past) out.push({ ...k.link, t: stop.t, at: this.lies(k, stop) ?? stop.at, passed: -1, on: stop.id, in: stop.ride || k.gave.some((g) => g.link.id === stop.id), rank });
    }
    return out.sort((a, b) => a.t - b.t);
  }

  end(): End | null {
    const open = this.goal.filter((g) => !goalMet(this.world, [g]));
    // Of two goals one may have been reached: what has arrived there did not come to a stop.
    const met = new Set(this.goal.filter((g) => !open.includes(g)).map((g) => g.part));
    const parade = this.parade();
    // A bell can be a goal and still have to wake somebody: then the one who should hear it is missing right beside it.
    const next = (l: Link): boolean => this.missing.some((g) => !g.askew && reach(g, l.at) < GAP.next);
    const counts = (l: Link & Partial<Loose>): boolean => (!met.has(l.id) || next(l)) && !(l.in && met.has(l.on!)) && !parade.has(l.id);
    // Its branch has got to its end, whatever the ball did after that.
    const through = (l: Loose): boolean => l.rank === 2 && [...met].some((id) => this.started(l.id, id));
    // What does its work in another place is not missing in this one.
    const missing = this.missing.filter((g) => !g.elsewhere?.some((id) => this.handedOn(id) >= 0));
    const beside = <T extends Link>(list: T[], askew = false): T[] => {
      const gap = (l: Link): number => Math.min(Infinity, ...missing.filter((g) => (g.askew ?? false) === askew).map((g) => reach(g, l.at)));
      const nearest = Math.min(...list.map(gap));
      return list.filter((l) => nearest < (askew ? GAP.askew : GAP.far) && gap(l) < nearest + GAP.same);
    };
    const all = this.ends().filter(counts);
    const ends = this.front(all.filter((l) => !through(l)));
    // It has got to a goal and only missed it: nobody has come closer. Against a lamp that needs current it is just a wall.
    const missed = ends.filter((l) => l.rank < 2 && l.on && !l.in && open.some((g) => g.part === l.on && !inputsOf(this.world.part(g.part)).length));
    // If one branch has reached its goal and the other one never began, it is missing somewhere along the way, maybe at that very goal.
    const way = [...this.links, ...this.tracks.filter((k) => k.moved).map((k) => ({ ...k.link, at: k.stop?.at ?? k.link.at }))].filter((l) => !parade.has(l.id)).sort((a, b) => a.t - b.t);
    // Or one ball does everything, one goal after the other: then it is on its way again after the first.
    const passed: (Link & Partial<Loose>)[] = way.filter(counts);
    const rolled = this.front(all.filter((l) => l.on));
    const close = beside([...passed, ...rolled], true);
    // Goals that wake each other one by one: everything has done its work, and the next one did not notice the last.
    const reached = this.ends().filter((l) => l.rank < 2 && met.has(l.id) && !parade.has(l.id) && this.missing.some((g) => reach(g, l.at) < GAP.far));
    const link = this.last(missed, open) ?? this.last(beside(ends), open) ?? this.last(beside(ends, true), open) ?? this.last(ends.filter((l) => l.rank < 2), open)
      ?? beside(way).at(-1) ?? this.last(ends, open) ?? close.filter((l) => l.on).at(-1) ?? close.at(-1) ?? this.last(rolled, open) ?? this.last(reached, open) ?? passed.at(-1);
    return link ? { id: link.id, ...link.at } : null;
  }
  /** Of balls that lie one behind the other and push, only the first one: it is the one that does not get on. */
  private front(ends: Loose[]): Loose[] {
    const lying = ends.flatMap((l) => {
      const k = l.on ? this.tracks.find((q) => q.link.id === l.id && ball(q) && q.body.alive) : undefined;
      return k ? [{ l, p: k.body.rb.translation(), r: k.body.rb.collider(0).radius() }] : [];
    });
    const goals = this.goal.filter((g) => !goalMet(this.world, [g])).flatMap((g) => this.ways(g.part));
    const way = (l: Loose): number => Math.min(...goals.map((g) => reach(g, l.at)));
    const behind = new Set<Loose>();
    const open = new Set(lying);
    for (const first of lying) {
      if (!open.delete(first)) continue;
      const row = [first];
      for (const a of row) for (const b of open) if (far(a.p, b.p) < a.r + b.r + TOUCH) {
        open.delete(b);
        row.push(b);
      }
      const head = row.reduce((a, b) => (way(b.l) < way(a.l) ? b : a));
      for (const o of row) if (o !== head) behind.add(o.l);
    }
    return ends.filter((l) => !behind.has(l));
  }
  /** The last one of the best rank; of several balls an earlier one if it got clearly closer to an open goal. */
  private last(ends: Loose[], open: GoalCondition[]): Loose | undefined {
    const rank = Math.min(...ends.map((l) => l.rank));
    const best = ends.filter((l) => l.rank === rank);
    const link = best.at(-1);
    if (!link?.on) return link;
    const places = open.flatMap((g) => this.ways(g.part));
    const way = (l: Link): number => Math.min(Infinity, ...places.map((p) => reach(p, l.at)));
    return best.filter((l) => l.on).reduce((a, b) => (way(b) < way(a) + CLOSER ? b : a));
  }
  /** Where something has to get to for this part to work: to itself, or to whatever switches it on. */
  private ways(id: string): Spot[] {
    const part = this.world.parts.get(id);
    if (!part) return [];
    const from = inputsOf(part);
    const switches = [...this.world.parts.values()].filter((p) => p !== part && from.includes(String(p.params['channel'])) && !(p.behavior.onSignal && inputsOf(p).some((c) => from.includes(c))));
    return [part, ...switches].map((p) => p.placement);
  }
}

/** How far something has got that `travels`. */
const got = (k: Track): Stop => k.stop ?? k.astray!;
const stone = (k: Track): boolean => k.body.part.def.id.startsWith('domino');
const ball = (k: Track): boolean => k.body.part.def.category === 'kugeln';
/** Balls, blocks and toys, not the levers and boards of a part. */
const free = (k: Track): boolean => ball(k) || k.away > JOURNEY.thing;
const far = (a: V3, b: V3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
/** Metres between a point and a line through several others. */
const along = (line: V3[], p: V3): number => Math.min(...line.slice(1).map((b, i) => {
  const a = line[i]!;
  const [x, y, z] = [b.x - a.x, b.y - a.y, b.z - a.z];
  const f = Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.y - a.y) * y + (p.z - a.z) * z) / (x * x + y * y + z * z || 1)));
  return far(p, { x: a.x + f * x, y: a.y + f * y, z: a.z + f * z });
}));
const speed = (b: BodyRef): number => { const v = b.rb.linvel(); return Math.hypot(v.x, v.y, v.z); };
/** A point of a part in the world. */
const outside = (p: PartInstance, x: number, y: number, z: number): V3 => {
  const a = (p.placement.yaw * Math.PI) / 180;
  return { x: p.pos.x + x * Math.cos(a) + z * Math.sin(a), y: p.pos.y + y, z: p.pos.z - x * Math.sin(a) + z * Math.cos(a) };
};
