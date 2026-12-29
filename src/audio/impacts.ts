import { dist, dot, len, norm, sub } from '../sim/index.ts';
import type { BodyRef, MaterialId, PartInstance, SimEvent, SimWorld, V3 } from '../sim/index.ts';
import type { Drone, PlayOpts } from './mixer.ts';

/** Where one-shots go. The mixer in the game, a recorder in the tests. */
export interface Sink {
  play(name: string, o: PlayOpts): void;
  duck(level: number, hold: number, at?: number): void;
}

const DOMINO = new Set(['domino', 'dominoreihe', 'dominokurve']);
/** Level corrections: cloth and paper hardly speak, however hard they are hit. */
const TRIM: Partial<Record<MaterialId, number>> = { stoff: -4, papier: -5, gummi: -2, eis: -1 };
/** Seconds within which another contact of the same two things is the same blow. */
const SAME = 0.05;

/** Small random deviation, so that no two blows are identical. */
export const vary = (amount: number): number => 1 + (Math.random() * 2 - 1) * amount;

/** Fixed number 0…1 per object: every domino keeps its own pitch. */
function own(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** Radius if the body is a ball, else 0. */
export function ballRadius(w: SimWorld, b: BodyRef): number {
  if (!b.alive || !b.rb.isDynamic() || b.rb.numColliders() !== 1) return 0;
  const c = b.rb.collider(0);
  return c.shapeType() === w.R.ShapeType.Ball ? c.radius() : 0;
}

function nearest(part: PartInstance, pos: V3): BodyRef | null {
  let best: BodyRef | null = null;
  let min = Infinity;
  for (const b of part.bodies.values()) {
    if (!b.alive || b.name === 'root') continue;
    const d = dist(b.rb.translation(), pos);
    if (d < min) {
      min = d;
      best = b;
    }
  }
  return best;
}

/** Turns contacts into blows: how hard, on what, how heavy, and whether anybody can still tell them apart. */
export class Impacts {
  private last = new Map<string, { at: number; level: number }>();
  private recent: number[] = [];
  private reached = new Set<string>();
  /** Angular speed of the previous frame, to notice when something has finished toppling. */
  private spin = new Map<BodyRef, number>();

  constructor(private sink: Sink) {}

  reset(): void {
    this.last.clear();
    this.recent = [];
    this.reached.clear();
    this.spin.clear();
  }

  hit(e: SimEvent, w: SimWorld, at: number): void {
    const a = e.data?.['a'] as MaterialId;
    const b = e.data?.['b'] as MaterialId;
    const mass = e.data?.['mass'] as number;
    const part = w.parts.get(e.part);
    const body = part ? nearest(part, e.pos) : null;
    const v = this.blow(e, w, body);
    const id = `${e.part}/${body?.name}`;

    if (e.partType === 'schere' && a === 'stahl' && b === 'stahl' && part?.state['closed']) {
      this.sink.play('schere', { level: -19, pos: e.pos, at });
      return;
    }
    // The glove itself: leather on whatever stands in its way.
    if ((a === 'stoff' || b === 'stoff') && v > 0.6 && this.gloveNear(w, e.pos)) {
      if (this.first(`${id}/faust`, at, -16)) this.sink.play('faustschlag', { level: Math.min(-13, -18 + 8 * Math.log10(v)), pos: e.pos, at, rate: vary(0.05) });
      return;
    }
    if (DOMINO.has(e.partType) && a === 'plastik' && b === 'plastik') {
      let level = this.crowd(at, -23 + 14 * Math.log10(Math.max(v, 0.02) / 0.4));
      if (!this.first(id, at, level)) return;
      // However dense the chain: the moment a stone is reached stays audible.
      if (!this.reached.has(id)) level = Math.max(level, -27);
      this.reached.add(id);
      if (level < -40) return;
      this.sink.play('domino_klick', { level: Math.min(-17, level), pos: e.pos, at, rate: (0.92 + 0.2 * own(id)) * vary(0.015) });
      return;
    }

    let level = -20 + 17 * Math.log10(Math.max(v, 1e-3)) + 5 * Math.log10(Math.max(mass, 0.01) / 0.3);
    level += Math.min(TRIM[a] ?? 0, TRIM[b] ?? 0);
    level = Math.min(-10, this.crowd(at, level));
    if (level < -46 || !this.first(`${id}/${a}/${b}`, at, level)) return;
    const name = `${[a, b].sort().join('_')}_${v > 0.9 ? 's' : 'l'}`;
    this.sink.play(name, {
      level, pos: e.pos, at, rate: Math.min(1.25, Math.max(0.78, (0.3 / Math.max(mass, 0.02)) ** 0.08)) * vary(0.04),
      // Gentle touches are dull, hard ones bright.
      lowpass: 2200 + 9000 * Math.min(2, v),
    });
    this.weight(e.pos, mass * v, at);
  }

  /** The table answers to anything heavy. */
  private weight(pos: V3, momentum: number, at: number): void {
    if (momentum < 0.7) return;
    this.sink.play('wumm', { level: Math.min(-15, -31 + 17 * Math.log10(momentum / 0.7)), pos, at, rate: vary(0.05) * Math.max(0.8, 1.08 - 0.05 * momentum) });
  }

  /** Rapier reports the relative speed. For balls the share across the contact is what one hears: a ball rolling from one rail to the next only ticks. */
  private blow(e: SimEvent, w: SimWorld, body: BodyRef | null): number {
    let ball: BodyRef | null = null;
    for (const b of w.bodies) {
      const r = ballRadius(w, b);
      if (r && Math.abs(dist(b.rb.translation(), e.pos) - r) < 0.012 && (!ball || len(b.prevVel) > len(ball.prevVel))) ball = b;
    }
    if (!ball) return e.strength;
    const mover = len(ball.prevVel) > 0.5 * e.strength ? ball.prevVel : body && body !== ball ? body.prevVel : null;
    if (!mover) return e.strength;
    const s = len(mover);
    if (s < 1e-4) return e.strength;
    const cos = Math.abs(dot(mover, norm(sub(ball.rb.translation(), e.pos)))) / s;
    return e.strength * Math.max(cos, 0.05);
  }

  private gloveNear(w: SimWorld, pos: V3): boolean {
    for (const p of w.parts.values()) {
      const g = p.def.id === 'boxhandschuh' && p.state['fired'] ? p.bodies.get('handschuh') : null;
      if (g && dist(g.rb.translation(), pos) < 0.09) return true;
    }
    return false;
  }

  /** Many blows at once: each one gives way a little, so that a chain stays a chain of clicks. */
  private crowd(at: number, level: number): number {
    this.recent = this.recent.filter((t) => at - t < 0.25);
    this.recent.push(at);
    return level - Math.min(9, Math.max(0, this.recent.length - 6) * 0.9);
  }

  private first(key: string, at: number, level: number): boolean {
    const l = this.last.get(key);
    if (l && at - l.at < SAME && level < l.level + 5) return false;
    this.last.set(key, { at, level });
    return true;
  }

  /**
   * Things that tip over keep touching the table with one edge, so the physics never reports the blow. It shows as a
   * sudden end of the rotation instead.
   */
  topple(w: SimWorld, at: number): void {
    let falls: { level: number; play: () => void }[] = [];
    for (const b of w.bodies) {
      if (!b.alive || !b.rb.isDynamic() || b.rb.isSleeping() || ballRadius(w, b)) continue;
      const now = len(b.rb.angvel());
      const before = this.spin.get(b) ?? 0;
      this.spin.set(b, now);
      if (before < 2 || now > before * 0.55) continue;
      const id = b.part.def.id;
      const reach = DOMINO.has(id) ? 0.06 : id === 'dominoriese' ? 0.15 : 0.05;
      const v = (before - now) * reach;
      const pos = b.rb.translation();
      const key = `${b.part.id}/${b.name}`;
      if (!DOMINO.has(id) && id !== 'dominoriese') continue;
      if (id === 'dominoriese') {
        const level = Math.min(-11, -15 + 14 * Math.log10(v / 0.9));
        if (level < -36 || !this.first(`${key}/fall`, at, level)) continue;
        this.sink.play('riese_fall', { level, pos, at, rate: vary(0.04) });
        this.weight(pos, b.rb.mass() * v, at);
      } else {
        const level = Math.min(-19, -26 + 14 * Math.log10(v / 0.4));
        if (level < -36 || !this.first(`${key}/fall`, at, level)) continue;
        falls.push({ level, play: () => this.sink.play('domino_fall', { level: this.crowd(at, level), pos, at, rate: (0.92 + 0.2 * own(key)) * vary(0.02) }) });
      }
    }
    // A whole row coming to rest in the same frame is one rattle, not a thunderclap.
    falls = falls.sort((a, b) => b.level - a.level).slice(0, 2);
    for (const f of falls) f.play();
  }
}

const HARD = new Set<MaterialId>(['metall', 'stahl', 'glas', 'eis', 'plastik']);
const ROLL: Partial<Record<string, string>> = { murmel: 'glas', stahlkugel: 'stahl', gummiball: 'gummi', bowlingkugel: 'schwer', kanone: 'schwer' };
/** Loudness of the four balls relative to each other at the same speed. */
const ROLL_TRIM: Record<string, number> = { glas: -3, stahl: 0, gummi: -8, schwer: 3 };

/** Below this height something has fallen off the table. */
const FLOOR_ZONE = -0.3;
/** Nothing stops a ball on the floor in the simulation; its sound fades by this many dB per second. */
const LOST = 5;

/**
 * Continuous sounds of everything that rolls or slides, from speed and what it touches right now. `lost` remembers for
 * the length of a run how long things have been on the floor.
 */
export function motionDrones(w: SimWorld, lost: Map<BodyRef, number>, dt: number): Drone[] {
  const out: Drone[] = [];
  let slide: { b: BodyRef; v: number; hard: boolean } | null = null;
  for (const b of w.bodies) {
    if (!b.alive || !b.rb.isDynamic() || b.rb.isSleeping()) continue;
    const vel = b.rb.linvel();
    const v = len(vel);
    if (v < 0.04 || v > 12) continue;
    const r = ballRadius(w, b);
    if (!r && (v < 0.12 || len(b.rb.angvel()) > 4)) continue;
    const under = surface(w, b);
    if (!under) continue;
    const pos = b.rb.translation();
    const gone = pos.y < FLOOR_ZONE ? (lost.get(b) ?? 0) + dt : 0;
    if (gone) lost.set(b, gone);
    if (gone * LOST > 25) continue;
    if (r) {
      const kind = ROLL[b.part.def.id] ?? 'stahl';
      // Speed over ground: on a conveyor belt a ball travels without rolling.
      const roll = Math.min(v, len(b.rb.angvel()) * r * 1.3 + 0.02);
      if (roll < 0.04) continue;
      out.push({
        key: `${b.part.id}/${b.name}`, sound: `roll_${kind}_${HARD.has(under) ? 'metall' : 'holz'}`,
        level: Math.min(-19, -31 + 15 * Math.log10(roll / 0.5)) + ROLL_TRIM[kind]! - gone * LOST,
        rate: Math.min(1.5, 0.72 + 0.3 * roll), lowpass: 700 + 4200 * roll, pos,
      });
    } else {
      if (gone) continue;
      const weight = v * Math.min(3, b.rb.mass());
      if (!slide || weight > slide.v) slide = { b, v: weight, hard: HARD.has(under) };
    }
  }
  if (slide) {
    const v = len(slide.b.rb.linvel());
    out.push({
      key: 'rutsch', sound: slide.hard ? 'rutsch_hart' : 'rutsch_holz', level: Math.min(-24, -33 + 14 * Math.log10(v / 0.4) + 3 * Math.log10(slide.b.rb.mass() / 0.2)),
      rate: Math.min(1.3, 0.8 + 0.3 * v), lowpass: 1500 + 5000 * v, pos: slide.b.rb.translation(),
    });
  }
  return out;
}

/** Material the body is touching, the hardest if there are several. */
function surface(w: SimWorld, b: BodyRef): MaterialId | null {
  let found: MaterialId | null = null;
  for (let i = 0; i < b.rb.numColliders(); i++) {
    const c = b.rb.collider(i);
    if (c.isSensor()) continue;
    w.rapier.contactPairsWith(c, (o) => {
      const info = w.colliderInfo(o);
      if (!info || info.opts.sensor || info.body === b || (found && HARD.has(found))) return;
      w.rapier.contactPair(c, o, (m) => {
        if (m.numSolverContacts() > 0) found = info.opts.material;
      });
    });
  }
  return found;
}
