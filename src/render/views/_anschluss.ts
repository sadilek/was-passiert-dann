import { add, dist, dot, qRot, scale, sub, v3 } from '../../sim/math.ts';
import type { V3 } from '../../sim/math.ts';
import type { Ignitable, PartInstance, SimWorld } from '../../sim/index.ts';
import { FLAME_R, HEAT_R, HEAT_R_ROUND, IGNITE_TIME } from '../../sim/parts/_feuer.ts';
import { tiesOf } from '../../sim/parts/_knoten.ts';
import { FUSE_SPEED } from '../../sim/parts/zuendschnur.ts';

/**
 * Fire jumps gaps of up to 8 cm (docs/PARTS.md, "Zündregel"), so that nobody has to place cords to the millimetre. The
 * picture has to show why: wherever one part can light another through a cord, a piece of cord lies between them. This
 * file works out where, straight from the heat and ignition points of the simulation, so picture and effect cannot
 * disagree. No three.js in here; `_schnur.ts` makes the meshes.
 */

export interface Contact {
  part: PartInstance;
  /** Share of the length on a cord, 0 and 1 being its ends; 0 on all other parts. */
  share: number;
  pos: V3;
}
export interface Joint {
  /** `a` belongs to the part whose view draws the piece. */
  a: Contact;
  b: Contact;
  /** Null where the two touch by themselves, neither has a cord (match and cracker), or a view has run out of pieces. */
  route: Route | null;
}

/** Parts that pass fire on, with the radius of the heat points that count (cords also have travelling flames, candles a flame high up). */
const GIVES: Record<string, number> = { zuendschnur: HEAT_R, zuendschnurkurve: HEAT_R, kerze: HEAT_R_ROUND, streichholz: HEAT_R };
/** Parts that a piece of cord can be tied to. Ice just melts next to something hot. */
const TIED = new Set(['zuendschnur', 'zuendschnurkurve', 'kerze', 'kanone', 'rakete', 'knallfrosch', 'streichholz', 'ballon', 'haengegewicht', 'pendelhammer']);
/** Pieces per view. Views with a cord of their own draw them, straight cords first. */
export const SLOTS: Record<string, number> = { zuendschnur: 4, zuendschnurkurve: 4, kanone: 1, rakete: 1, kerze: 3 };
const DRAWS = Object.keys(SLOTS);

const isCord = (p: PartInstance): boolean => p.def.id === 'zuendschnur' || p.def.id === 'zuendschnurkurve';
/** Somewhere along a cord, not at its end? */
const beside = (c: Contact): boolean => c.share > 0 && c.share < 1;

/** Point of a line closest to `at`, with its share of the length; snaps to the ends. */
function nearest(line: V3[], at: V3): { share: number; pos: V3 } {
  let best = { share: 0, pos: line[0]! };
  let d = dist(best.pos, at);
  const n = line.length - 1;
  for (let i = 1; i <= n; i++) {
    const [p, q] = [line[i - 1]!, line[i]!];
    const pq = sub(q, p);
    const t = Math.min(1, Math.max(0, dot(sub(at, p), pq) / dot(pq, pq)));
    const pos = add(p, scale(pq, t));
    if (dist(pos, at) < d - 1e-6) [best, d] = [{ share: (i - 1 + t) / n, pos }, dist(pos, at)];
  }
  if (best.share < 0.05) return { share: 0, pos: line[0]! };
  return best.share > 0.95 ? { share: 1, pos: line[n]! } : best;
}

const known = new WeakMap<SimWorld, Joint[]>();
/** All pairs of contacts between which fire passes, for the machine before its start: with a piece of cord or touching. */
export function jointsOf(w: SimWorld): Joint[] {
  let out = known.get(w);
  if (!out) known.set(w, (out = findJoints(w)));
  return out;
}

function findJoints(w: SimWorld): Joint[] {
  const points = new Map<PartInstance, Ignitable[]>();
  for (const g of w.ignitables) {
    if (TIED.has(g.part.def.id)) points.set(g.part, [...(points.get(g.part) ?? []), g]);
  }
  for (const [p, list] of points) {
    // Only what is on the ground: the foot of the candle, not its wick, and the lower end of ropes and strings.
    if (!isCord(p)) points.set(p, [list.reduce((a, b) => (b.pos().y < a.pos().y ? b : a))]);
  }
  const line = (p: PartInstance): V3[] => points.get(p)!.map((g) => g.pos());
  const reachOf = (p: PartInstance): number => points.get(p)?.[0]?.radius ?? 0;

  const found: { a: Contact; b: Contact; d: number; tie?: true }[] = [];
  // Between cords, and between a cord and a candle or match, the simulation itself says where.
  const spot = (g: Ignitable): Contact => ({ part: g.part, share: g.share ?? 0, pos: g.pos() });
  for (const { a, b, d } of tiesOf(w).list) found.push({ a: spot(a), b: spot(b), d, tie: true });
  // Everything else: by the reach of the heat, which is short for a flame running past in the middle of a cord.
  for (const h of w.heatSources) {
    if (h.radius !== GIVES[h.part.def.id] || h.only) continue;
    const from = h.pos();
    const own = isCord(h.part) ? nearest(line(h.part), from) : { share: 0, pos: from };
    for (const part of points.keys()) {
      if (part === h.part || isCord(part) || (isCord(h.part) && part.def.id in GIVES)) continue;
      const pos = line(part)[0]!;
      const d = dist(pos, from);
      if (d <= h.radius + reachOf(part) + 1e-9) found.push({ a: { part: h.part, ...own }, b: { part, share: 0, pos }, d });
    }
  }
  /** How far beside a cord something catches fire from a flame that is not at the closest point for long. */
  const passing = (reach: number): number => Math.sqrt((FLAME_R + reach) ** 2 - (0.53 * IGNITE_TIME * FUSE_SPEED) ** 2);
  for (const part of points.keys()) {
    if (part.def.id in GIVES) continue;
    const pos = line(part)[0]!;
    for (const cord of points.keys()) {
      if (!isCord(cord)) continue;
      const c = { part: cord, ...nearest(line(cord), pos) };
      const d = dist(c.pos, pos);
      if (beside(c) && d <= passing(reachOf(part))) found.push({ a: c, b: { part, share: 0, pos }, d });
    }
  }
  // Shortest first, and nothing twice: whatever is already connected needs no second piece.
  found.sort((x, y) => x.d - y.d);
  const group = new Map<string, string>();
  const root = (k: string): string => {
    const up = group.get(k);
    return up === undefined || up === k ? k : root(up);
  };
  const key = (c: Contact): string => `${c.part.id}:${c.share.toFixed(3)}`;
  const same = (c: Contact, d: Contact): boolean => c.part === d.part && Math.abs(c.share - d.share) * longOf(c.part) < 0.1;
  const used = new Map<PartInstance, number>();
  const out: Joint[] = [];
  for (const { a, b, tie } of found) {
    const [ra, rb] = [root(key(a)), root(key(b))];
    if (ra === rb) continue;
    // a cord that passes close by is tied on there, not at its end as well
    if (!tie && out.some((j) => [j.a, j.b].some(beside) && [a, b].every((c) => [j.a, j.b].some((d) => same(c, d))))) continue;
    const load = (c: Contact): number => used.get(c.part) ?? 0;
    const own = [a, b]
      .filter((c) => load(c) < (SLOTS[c.part.def.id] ?? 0))
      .sort((x, y) => Math.max(1, load(x)) - Math.max(1, load(y)) || DRAWS.indexOf(x.part.def.id) - DRAWS.indexOf(y.part.def.id))[0];
    const way = own && route(own, own === a ? b : a);
    if (way) used.set(own.part, load(own) + 1);
    if (own) group.set(ra, rb); // match and cracker have no cord between them, so they connect nothing
    out.push({ a: own ?? a, b: own === b ? a : b, route: way ?? null });
    for (const [from, to] of [[a, b], [b, a]] as const) for (const dir of [1, -1] as const) {
      const gone = (dir > 0 ? from.share : 1 - from.share) * longOf(from.part);
      if (!isCord(from.part) || gone === 0) continue;
      const lead = leadOf(backFrom(line(from.part), from, dir), to.pos, FLAME_R + reachOf(to.part)) - (way ? 0 : JUMP * FUSE_SPEED);
      if (lead > 0) ties.set(from.part, [...(ties.get(from.part) ?? []), { at: from.share, dir, lead: Math.min(lead, 0.6 * gone), run: 0 }]);
    }
  }
  for (const [part, own] of [...points.keys()].map((p) => [p, ties.get(p) ?? []] as const)) for (const t of own) {
    const before = out.flatMap((j) => [j.a, j.b]).filter((c) => c.part === part).map((c) => t.dir * (t.at - c.share)).filter((d) => d > 1e-6);
    t.run = Math.max(0.015, Math.min(0.12, Math.min(t.dir > 0 ? t.at : 1 - t.at, ...before) * longOf(part) - t.lead));
  }
  return out;
}

/**
 * A travelling flame lights its neighbour some centimetres before it gets there. The neighbour would burn while the flame
 * is still on its way, so in the picture the flame hurries ahead, is there on time, and falls back into step afterwards.
 */
interface Tie {
  /** Share of the length. */
  at: number;
  /** Direction of the flames it applies to. */
  dir: 1 | -1;
  /** Metres before the tie at which the neighbour catches fire, or its piece of cord does. */
  lead: number;
  /** Metres before `at - lead` where it starts to hurry: not before it has passed the previous contact. */
  run: number;
}
const ties = new WeakMap<PartInstance, Tie[]>();
const longOf = (cord: PartInstance): number => (cord.def.id === 'zuendschnur' ? 0.3 : 0.2356);

/** The line of a cord from a contact on it back to where flames running in direction `dir` come from. */
function backFrom(line: V3[], c: Contact, dir: 1 | -1): V3[] {
  const n = line.length - 1;
  const rest = line.filter((_, i) => dir * (c.share - i / n) > 1e-6);
  return [c.pos, ...(dir > 0 ? rest.reverse() : rest)];
}

/**
 * How far back along `line` a flame has come within `reach` of the target. The closest point may lie a little behind the
 * start of the line, because cords are tied on at one of the spots every 5 cm.
 */
function leadOf(line: V3[], target: V3, reach: number): number {
  let gone = 0;
  let lead = 0;
  let near = -1;
  for (let i = 1; i < line.length; i++) {
    const [p, q] = [line[i - 1]!, line[i]!];
    for (let t = 0; t < 1; t += 0.02) {
      const at = gone + t * dist(p, q);
      if (dist(add(scale(p, 1 - t), scale(q, t)), target) <= reach) [near, lead] = [near < 0 ? at : near, at];
      // Out of reach at the contact itself: then it must have been within reach for long enough on the way there.
      else if (lead || at > 0.025) return near > 0 && lead - near < 0.95 * IGNITE_TIME * FUSE_SPEED ? 0 : lead;
    }
    gone += dist(p, q);
  }
  return lead;
}

/** Unburnt pieces of a cord as the picture shows them: [a, b, a, b, …] as shares of its length. */
export function restOf(cord: PartInstance): number[] {
  const rest = cord.state['rest'] as number[];
  const own = ties.get(cord);
  if (!own) return rest;
  const long = longOf(cord);
  const shown = (s: number, dir: 1 | -1): number => {
    let ahead = 0;
    for (const t of own) {
      if (t.dir !== dir) continue;
      const left = dir * (t.at - s) * long - t.lead;
      ahead = Math.max(ahead, t.lead * (1 - (left > 0 ? left / t.run : -left / (2 * t.lead))));
    }
    return s + (dir * ahead) / long;
  };
  const out: number[] = [];
  for (let i = 0; i < rest.length; i += 2) {
    const [a, b] = [rest[i]!, rest[i + 1]!];
    const [from, to] = [a > 1e-6 ? shown(a, 1) : a, b < 1 - 1e-6 ? shown(b, -1) : b];
    if (to - from > 1e-6) out.push(from, to);
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ where it lies

/** Middle of a cord above the table. */
const LIES = 0.0037;
/** Radius of the cords in the models. */
const RADIUS: Record<string, number> = { zuendschnur: 0.0035, zuendschnurkurve: 0.0035, kanone: 0.0028, rakete: 0.003, kerze: 0.0023 };
/** Middle of the cord around the dish of the candle. */
const RING = 0.0432;
/** Free end of the firecracker's fuse, and half the edge of the cracker with some air. */
const LUNTE = v3(0.0365, 0.0734, -0.0341);
const PAPER = 0.0455;

interface End {
  p: V3;
  /** Direction in which the piece leaves here; undefined = straight towards the other end. */
  out?: V3;
  /** Points between `p` and the very end, for climbing up on something. */
  tail: V3[];
  r?: number;
  /** Goes on from the end of a cord, so it needs no whipping there. */
  runsOn: boolean;
}
export interface Route {
  points: V3[];
  /** Radius at both ends. */
  r: [number, number];
  /** Is this end tied on? (Then it gets a red whipping.) */
  tied: [boolean, boolean];
}

const flat = (d: V3): V3 | undefined => {
  const l = Math.hypot(d.x, d.z);
  return l < 1e-3 ? undefined : v3(d.x / l, 0, d.z / l);
};

/** Direction out of the end of a cord, away from it. */
function outward(c: Contact): V3 | undefined {
  const { def, rot, params } = c.part;
  if (def.id === 'kanone' || def.id === 'rakete') return qRot(rot, v3(-1, 0, 0));
  if (!isCord(c.part) || (c.share > 1e-6 && c.share < 1 - 1e-6)) return undefined;
  if (c.share < 0.5) return qRot(rot, v3(-1, 0, 0));
  return qRot(rot, def.id === 'zuendschnur' ? v3(1, 0, 0) : v3(0, 0, params['richtung'] === 'rechts' ? 1 : -1));
}

function endAt(c: Contact, other: Contact): End {
  const id = c.part.def.id;
  const ground = v3(c.pos.x, c.part.pos.y + LIES, c.pos.z);
  const out = outward(c);
  const r = RADIUS[id];
  if (out) return { p: ground, out, tail: [], runsOn: true, ...(r ? { r } : {}) };
  // Something right above or below has no side: go off at right angles to the cord.
  const n = flat(sub(other.pos, c.pos)) ?? qRot((isCord(c.part) ? c : other).part.rot, v3(0, 0, 1));
  const by = (d: number, y = LIES): V3 => v3(c.pos.x + n.x * d, c.part.pos.y + y, c.pos.z + n.z * d);
  switch (id) {
    case 'kerze':
      return { p: by(RING + 0.0015), out: n, tail: [], runsOn: false };
    case 'streichholz':
      return { p: by(0.008), tail: [by(0.0055, 0.0095), by(0.002, 0.016)], runsOn: false };
    case 'ballon':
      return { p: by(0.0245), out: n, tail: [by(0.0225, 0.014), by(0.015, 0.0225), by(0.003, 0.023)], runsOn: false };
    case 'haengegewicht':
    case 'pendelhammer':
      return { p: by(0.016), out: n, tail: [by(0.012, 0.0095), by(0.003, 0.0135)], runsOn: false };
    case 'knallfrosch': {
      // Around the cracker to where its fuse sticks out, and up to it.
      const c0 = v3(c.part.pos.x, c.part.pos.y, c.part.pos.z);
      const [from, to] = [Math.atan2(n.z, n.x), Math.atan2(LUNTE.z, PAPER)];
      const turn = Math.atan2(Math.sin(to - from), Math.cos(to - from));
      const side = (a: number): V3 => {
        const [x, z] = [Math.cos(a), Math.sin(a)];
        const k = PAPER / Math.pow(x ** 8 + z ** 8, 1 / 8);
        return add(c0, v3(x * k, LIES, z * k));
      };
      const steps = Math.ceil(Math.abs(turn) / 0.35);
      const around = Array.from({ length: steps }, (_, i) => side(from + (turn * (i + 1)) / steps));
      const up = [v3(PAPER, 0.022, LUNTE.z), v3(PAPER, 0.052, LUNTE.z), v3(0.0425, 0.069, LUNTE.z), LUNTE].map((p) => add(c0, p));
      return { p: side(from), ...(steps ? {} : { out: n }), tail: [...around, ...up], runsOn: false };
    }
    default: { // a cord, somewhere along its way: butt against its side
      // The end of a cord that points elsewhere needs room to turn, so its piece arrives from where that end points to.
      const o = outward(other);
      const lean = o ? 0.9 * Math.min(1, 1 + dot(o, n)) : 0;
      return { p: by(0.0025), out: o && lean > 0.05 ? flat(add(n, scale(o, lean)))! : n, tail: [], runsOn: false };
    }
  }
}

/** Course of the piece in the world, from a to b; null if the two already touch. */
function route(a: Contact, b: Contact): Route | null {
  const [s, e] = [endAt(a, b), endAt(b, a)];
  const way = sub(e.p, s.p);
  const l = dist(e.p, s.p);
  if (l < 0.0015 && !e.tail.length) return null;
  const points: V3[] = [];
  const K = 10;
  const m = 1.2 * l;
  const [from, to] = [s.out ? scale(s.out, m) : way, e.out ? scale(e.out, -m) : way];
  for (let i = 0; i <= K; i++) {
    const t = i / K;
    const [t2, t3] = [t * t, t * t * t];
    points.push(add(
      add(scale(s.p, 2 * t3 - 3 * t2 + 1), scale(from, t3 - 2 * t2 + t)),
      add(scale(e.p, 3 * t2 - 2 * t3), scale(to, t3 - t2)),
    ));
  }
  const r = s.r ?? RADIUS[a.part.def.id] ?? 0.0035;
  return { points: [...points, ...e.tail], r: [r, e.r ?? r], tied: [!s.runsOn, !e.runsOn] };
}

// ------------------------------------------------------------------------------------------------ when it burns

/** Seconds that fire takes from one part to the next; the piece burns in exactly this time. */
export const JUMP = IGNITE_TIME;
/** Seconds after which the cord around a lit candle passes fire on. */
const FOOT_HOT = 0.3;

/** Fire in or at this contact, as the picture shows it: has it caught fire there? */
export function caught(c: Contact): boolean {
  const st = c.part.state;
  switch (c.part.def.id) {
    case 'zuendschnur':
    case 'zuendschnurkurve': {
      const rest = restOf(c.part);
      for (let i = 0; i < rest.length; i += 2) if (rest[i]! <= c.share + 1e-6 && rest[i + 1]! >= c.share - 1e-6) return false;
      return true;
    }
    case 'streichholz': return st['lit'] === true || st['burnt'] === true;
    case 'kanone': return st['lit'] === true || st['fired'] === true;
    case 'rakete': return st['lit'] === true || st['done'] === true;
    case 'knallfrosch': return st['lit'] === true || st['exploded'] === true;
    case 'kerze': return st['lit'] === true;
    default: return false; // ropes and strings only take fire
  }
}
/** Time in seconds from catching fire to passing it on. */
export const delayOf = (c: Contact): number => (c.part.def.id === 'kerze' ? FOOT_HOT : 0);

/** Does this contact pass fire on once it has caught it? */
export const passesOn = (c: Contact): boolean => c.part.def.id in GIVES;

/** Has the water got to this contact, so that it cannot catch fire any more? */
export function soaked(w: SimWorld, c: Contact): boolean {
  let best: Ignitable | undefined;
  for (const g of w.ignitables) if (g.part === c.part && (!best || dist(g.pos(), c.pos) < dist(best.pos(), c.pos))) best = g;
  return best?.wet === true || c.part.state['nass'] === true;
}
