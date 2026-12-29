import type RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { GRID } from '../constants.ts';
import { add, atan2, clamp, cos, cross, dot, len, qInv, qRot, scale, sin, sub, v3 } from '../math.ts';
import type { V3 } from '../math.ts';
import type { BodyRef, Box, ColliderOpts, MaterialId, PartBehavior, PartBuilder, SupportRect } from '../types.ts';
import type { SimWorld } from '../world.ts';

/**
 * Shared geometry of all ball tracks. Every track is one closed, outward-oriented triangle mesh swept from cross-sections;
 * together with FIX_INTERNAL_EDGES this gives a ball no edge to catch on inside a part.
 *
 * Joints (all parts): the running line enters ENTRY_DROP below its nominal grid height and leaves EXIT_LIP above it, so a
 * ball always takes a 2 mm step down between two parts and never a step up. Straight parts leave and enter with JOINT_SLOPE.
 */
export const ENTRY_DROP = 0.001;
export const EXIT_LIP = 0.001;
export const JOINT_SLOPE = 1 / 6;
/** The first centimetre dips below the running line, so that a ball that arrives slightly low is lifted, not stopped. */
const LEAD = { len: 0.008, dip: 0.004 };
/** Thickness of planks under the running line. */
export const PLANK = 0.012;
/** Radius of the groove; larger than every ball that may use rails, so a ball touches it in one place only. */
export const GROOVE = 0.052;
/** Outer half width of rails and curves. */
export const RAIL_HALF = 0.05;
export const LIP = 0.022;

/** One cross-section: `inner` is the running side from left to right, `outer[i]` lies behind `inner[i]`. */
export interface Section {
  inner: V3[];
  outer: V3[];
}
/** Travel direction t and surface normal n; right-hand side is t × n. */
export interface Frame {
  p: V3;
  t: V3;
  n: V3;
}
export interface Mesh {
  vertices: Float32Array;
  indices: Uint32Array;
}

/** Rounds to a thousandth of a millimetre. */
const q = (x: number): number => Math.round(x * 1e6) / 1e6;

class MeshBuilder {
  private v: number[] = [];
  private i: number[] = [];
  add(p: V3): number {
    this.v.push(q(p.x), q(p.y), q(p.z));
    return this.v.length / 3 - 1;
  }
  quad(a: number, b: number, c: number, d: number): void {
    this.i.push(a, b, c, a, c, d);
  }
  done(): Mesh {
    return { vertices: new Float32Array(this.v), indices: new Uint32Array(this.i) };
  }
}

/** Closed solid between consecutive cross-sections. `loop` joins the last to the first instead of capping the ends. */
export function sweep(sections: Section[], loop = false): Mesh {
  const m = new MeshBuilder();
  const n = sections[0]!.inner.length;
  const rings = sections.map((s) => [...s.inner, ...[...s.outer].reverse()].map((p) => m.add(p)));
  const count = 2 * n;
  for (let k = 0; k < sections.length - (loop ? 0 : 1); k++) {
    const a = rings[k]!;
    const b = rings[(k + 1) % rings.length]!;
    for (let j = 0; j < count; j++) m.quad(a[j]!, a[(j + 1) % count]!, b[(j + 1) % count]!, b[j]!);
  }
  if (!loop) {
    const s = rings[0]!;
    const e = rings[rings.length - 1]!;
    for (let j = 0; j < n - 1; j++) {
      m.quad(s[j]!, s[count - 1 - j]!, s[count - 2 - j]!, s[j + 1]!);
      m.quad(e[j]!, e[j + 1]!, e[count - 2 - j]!, e[count - 1 - j]!);
    }
  }
  return m.done();
}

/** Pipe with wall along a path; radii may change from frame to frame. */
export function tube(frames: (Frame & { ri: number; ro: number })[], segments: number): Mesh {
  const m = new MeshBuilder();
  const ring = (f: Frame, r: number) => {
    const side = cross(f.t, f.n);
    return Array.from({ length: segments }, (_, j) => {
      const a = (2 * Math.PI * j) / segments;
      return m.add(add(f.p, add(scale(f.n, r * cos(a)), scale(side, r * sin(a)))));
    });
  };
  const inner = frames.map((f) => ring(f, f.ri));
  const outer = frames.map((f) => ring(f, f.ro));
  for (let j = 0; j < segments; j++) {
    const l = (j + 1) % segments;
    for (let k = 0; k < frames.length - 1; k++) {
      m.quad(inner[k]![l]!, inner[k]![j]!, inner[k + 1]![j]!, inner[k + 1]![l]!);
      m.quad(outer[k]![j]!, outer[k]![l]!, outer[k + 1]![l]!, outer[k + 1]![j]!);
    }
    const e = frames.length - 1;
    m.quad(inner[0]![j]!, inner[0]![l]!, outer[0]![l]!, outer[0]![j]!);
    m.quad(inner[e]![l]!, inner[e]![j]!, outer[e]![j]!, outer[e]![l]!);
  }
  return m.done();
}

/** Points of a groove cross-section as [offset to the right, height above the running line]. */
export interface Profile {
  inner: [number, number][];
  /** Same count as inner; NaN height = "underside", filled in by the caller. */
  outer: [number, number][];
}

/**
 * Groove of radius `r` that spans `angleL`…`angleR` (radians), each side topped by a lip at `half - rim`.
 * The even facet count puts a vertex at the bottom: a ball rests in a very flat V and runs exactly on the centre line.
 */
export function groove(o: {
  r: number; half: number; angleL: number; angleR: number; lipL: number; lipR: number; rimL?: number; rimR?: number; steps?: number;
}): Profile {
  const n = o.steps ?? 5;
  const arc: [number, number][] = [];
  for (let i = -n; i <= n; i++) {
    const a = i < 0 ? (o.angleL * i) / n : (o.angleR * i) / n;
    arc.push([o.r * sin(a), o.r * (1 - cos(a))]);
  }
  const inner: [number, number][] = [[-(o.half - (o.rimL ?? 0.006)), o.lipL], ...arc, [o.half - (o.rimR ?? 0.006), o.lipR]];
  const last = inner.length - 1;
  const outer = inner.map(([, h], i): [number, number] =>
    i === 0 || i === last ? [i === 0 ? -o.half : o.half, h] : [-o.half + (2 * o.half * (i - 1)) / (last - 2), NaN]);
  return { inner, outer };
}

/** Places a profile at a frame. `under` is the height of the underside relative to the running line. */
export function place(p: Profile, f: Frame, under: number): Section {
  const side = cross(f.t, f.n);
  const at = ([o, h]: [number, number]) => add(f.p, add(scale(side, o), scale(f.n, Number.isNaN(h) ? under : h)));
  return { inner: p.inner.map(at), outer: p.outer.map(at) };
}

/**
 * Track whose cross-sections stand in vertical planes: rails, ramps, curves. `line(u)` is the running line for u = 0…1.
 * The underside follows PLANK below the line but never drops under the part's base plane.
 */
export function plankTrack(line: (u: number) => { p: V3; t: V3 }, profile: (u: number) => Profile, segments: number, length: number): Section[] {
  const us = [0, LEAD.len / length];
  for (let i = 1; i <= segments; i++) if (i / segments > us[1]! * 1.5) us.push(i / segments);
  return us.map((u, i) => {
    const { p, t } = line(u);
    const y = i === 0 ? p.y - LEAD.dip : p.y;
    return place(profile(u), { p: v3(p.x, y, p.z), t, n: v3(0, 1, 0) }, Math.max(-y, -PLANK));
  });
}

/** Height over u = 0…1 from `h` to 0 with the common joint slope at both ends and the 2 mm joint step built in. */
export function dropLine(l: number, h: number): (u: number) => number {
  const y0 = h - ENTRY_DROP;
  const y1 = EXIT_LIP;
  const m = -JOINT_SLOPE * l;
  return (u) => {
    const a = u * u;
    const b = a * u;
    return y0 * (2 * b - 3 * a + 1) + m * (b - 2 * a + u) + y1 * (3 * a - 2 * b) + m * (b - a);
  };
}

export function addMesh(b: PartBuilder, mesh: Mesh, opts: ColliderOpts, body: BodyRef = b.root): RAPIER.Collider {
  const desc = b.R.ColliderDesc.trimesh(mesh.vertices, mesh.indices, b.R.TriMeshFlags.FIX_INTERNAL_EDGES);
  // Tracks swallow impacts: Multiply keeps even lively balls on the rail (except the rubber ball, which uses Max).
  desc.setRestitutionCombineRule(b.R.CoefficientCombineRule.Multiply);
  return b.collider(body, desc, { restitution: 0.15, ...opts });
}

const known = new WeakMap<BodyRef, boolean>();
/** Any rolling ball, whoever made it (a cannon ball counts, a balloon does not). */
export function isBall(b: PartBuilder, body: BodyRef): boolean {
  let is = known.get(body);
  if (is === undefined) {
    if (body.rb.numColliders() === 0) return false;
    is = body.rb.isDynamic() && body.rb.collider(0).shapeType() === b.R.ShapeType.Ball && body.rb.mass() > 0.05;
    known.set(body, is);
  }
  return is;
}

/**
 * The balls of a world and where each one is in this tick. There are up to forty tracks and each asks in every tick, so
 * the way into the physics engine is taken once for all of them.
 */
interface Balls { tick: number; seen: number; bare: BodyRef[]; list: { body: BodyRef; at: V3 | null }[] }
const balls = new WeakMap<SimWorld, Balls>();
function ballsOf(b: PartBuilder): Balls {
  const w = b.world;
  let k = balls.get(w);
  if (!k) balls.set(w, (k = { tick: -1, seen: 0, bare: [], list: [] }));
  if (k.tick === w.tick && k.seen === w.bodies.length) return k;
  if (k.tick !== w.tick) for (const x of k.list) x.at = null;
  k.tick = w.tick;
  // Bodies without a collider may still get one.
  const fresh = [...k.bare, ...w.bodies.slice(k.seen)];
  k.seen = w.bodies.length;
  k.bare = [];
  for (const body of fresh) {
    if (!body.alive) continue;
    if (isBall(b, body)) k.list.push({ body, at: null });
    else if (!known.has(body)) k.bare.push(body);
  }
  return k;
}
/** To be called after a ball has been put somewhere else in the middle of a tick. */
export function ballMoved(b: PartBuilder, body: BodyRef): void {
  for (const x of ballsOf(b).list) if (x.body === body) x.at = null;
}

/**
 * Calls `fn` for every ball whose centre lies in a track (part-local position), whether it touches the track or is just
 * hopping over a joint. Only for use in `tick`.
 */
export function eachBallIn(b: PartBuilder, inside: (p: V3) => boolean, fn: (ball: BodyRef, local: V3) => void): void {
  const inv = qInv(b.part.rot);
  for (const ball of ballsOf(b).list) {
    if (!ball.body.alive) continue;
    const p = qRot(inv, sub((ball.at ??= ball.body.rb.translation()), b.part.pos));
    if (inside(p)) fn(ball.body, p);
  }
}

/**
 * Damps the sideways swing of a ball in a groove (1/s). Without it a ball leaves a rail after a curve up to 10° off axis,
 * depending on the phase of its swing, which nobody could plan for.
 */
export const SWING_DAMPING = 25;
export function dampSwing(ball: BodyRef, side: V3, dt: number, rate = SWING_DAMPING): void {
  const v = dot(ball.rb.linvel(), side);
  ball.rb.applyImpulse(scale(side, -v * ball.rb.mass() * Math.min(1, rate * dt)), true);
}

// ------------------------------------------------------------------------------------------------ editor volumes

const lerp = (a: V3, b: V3, t: number): V3 => add(scale(a, 1 - t), scale(b, t));

/**
 * Tight editor boxes for swept parts: one column per 5-cm cell of the part's own grid, split where there is a gap in height.
 * Because parts stand on the same grid, a free cell here is a free cell for the neighbours. Straight tracks pass their half
 * width instead and get one box per 5 cm of length.
 */
export function cellBoxes(shapes: { sections: Section[]; loop?: boolean }[], half?: number): Box[] {
  const cells = new Map<string, { ix: number; iz: number; ys: number[] }>();
  const put = (p: V3) => {
    const cx = p.x / GRID;
    const cz = half === undefined ? p.z / GRID : 0.5;
    // Points on a cell border belong to neither side.
    if (Math.abs(cx - Math.round(cx)) < 0.05 || Math.abs(cz - Math.round(cz)) < 0.05) return;
    const ix = Math.floor(cx);
    const iz = Math.floor(cz);
    const key = `${ix},${iz}`;
    let c = cells.get(key);
    if (!c) cells.set(key, (c = { ix, iz, ys: [] }));
    c.ys.push(Math.max(0, p.y));
  };
  for (const { sections, loop } of shapes) {
    for (let k = 0; k < sections.length - (loop ? 0 : 1); k++) {
      const a = sections[k]!;
      const b = sections[(k + 1) % sections.length]!;
      const n = Math.ceil(Math.max(...a.outer.map((p, j) => len(sub(p, b.outer[j]!)))) / 0.004);
      for (let s = 0; s <= n; s++) {
        const row = (side: 'inner' | 'outer') => a[side].map((p, j) => lerp(p, b[side][j]!, s / n));
        const inner = row('inner');
        const outer = row('outer');
        for (let j = 0; j < inner.length; j++) {
          for (let f = 0; f <= 1; f += 0.25) {
            put(lerp(inner[j]!, outer[j]!, f));
            if (j + 1 < inner.length) {
              put(lerp(inner[j]!, inner[j + 1]!, f));
              put(lerp(outer[j]!, outer[j + 1]!, f));
            }
          }
        }
      }
    }
  }
  const spans: { ix: number; z0: number; z1: number; y0: number; y1: number }[] = [];
  for (const c of [...cells.values()].sort((a, b) => a.ix - b.ix || a.iz - b.iz)) {
    c.ys.sort((a, b) => a - b);
    let y0 = c.ys[0]!;
    let y = y0;
    const flush = () => {
      const prev = spans.find((s) => s.ix === c.ix && s.z1 === c.iz && Math.abs(s.y0 - y0) < 0.004 && Math.abs(s.y1 - y) < 0.004);
      if (prev) {
        prev.z1 = c.iz + 1;
        prev.y0 = Math.min(prev.y0, y0);
        prev.y1 = Math.max(prev.y1, y);
      } else spans.push({ ix: c.ix, z0: c.iz, z1: c.iz + 1, y0, y1: y });
    };
    for (const next of c.ys) {
      if (next - y > GRID) {
        flush();
        y0 = next;
      }
      y = next;
    }
    flush();
  }
  return spans.map((s) => ({
    c: [(s.ix + 0.5) * GRID, (s.y0 + s.y1) / 2, half === undefined ? ((s.z0 + s.z1) / 2) * GRID : 0],
    h: [GRID / 2, Math.max(0.001, (s.y1 - s.y0) / 2), half ?? ((s.z1 - s.z0) / 2) * GRID],
  }));
}

/** Stack of discs as boxes: six boxes per layer enclose the circle and exceed it by at most 12 % on the diagonals. */
export function roundBoxes(layers: { r: number; y0: number; y1: number }[]): Box[] {
  const c = [1, 0.966, 0.866, 0.707, 0.5, 0.259];
  return layers.flatMap(({ r, y0, y1 }) => c.map((x, i): Box => ({
    c: [0, (y0 + y1) / 2, 0], h: [r * x, (y1 - y0) / 2, r * c[5 - i]!],
  })));
}

/** Grid positions on a straight track where a ball may be put down before the start. */
export function ballSeats(l: number, line: (x: number) => number): SupportRect[] {
  const out: SupportRect[] = [];
  const n = Math.round(l / 2 / GRID) - 1;
  for (let i = -n; i <= n; i++) {
    const x = i * GRID;
    out.push({ x, z: 0, hx: 0.02, hz: 0.02, y: Math.ceil((line(x) - 0.004) / GRID) * GRID, only: 'kugeln' });
  }
  return out;
}

/**
 * The same on a quarter turn from (-r, 0) to (0, -r·k): grid points next to the middle of the lane, where a ball rolls into
 * the groove by itself. `line` takes the way from the inlet (0) to the outlet (1).
 */
export function bendSeats(r: number, k: 1 | -1, line: (u: number) => number): SupportRect[] {
  const out: SupportRect[] = [];
  const n = Math.round(r / GRID);
  for (let i = 1; i <= n; i++) for (let j = 1; j <= n; j++) {
    if (Math.abs(Math.sqrt(i * i + j * j) - n) * GRID > 0.012) continue;
    const y = line(atan2(i, j) / (Math.PI / 2));
    out.push({ x: (i - n) * GRID, z: k * (j - n) * GRID, hx: 0.02, hz: 0.02, y: Math.ceil((y - 0.004) / GRID) * GRID, only: 'kugeln' });
  }
  return out;
}

/** Behaviour of straight tracks: balls in the groove stop swinging sideways. */
export function straightTrack(b: PartBuilder, l: number, half: number, line: (x: number) => number): PartBehavior {
  const side = b.dirToWorld([0, 0, 1]);
  const inside = (p: V3) => Math.abs(p.x) < l / 2 && Math.abs(p.z) < half && p.y > line(p.x) && p.y < line(p.x) + 0.12;
  return { tick: (dt) => eachBallIn(b, inside, (ball) => dampSwing(ball, side, dt)) };
}

export const smoothstep = (t: number): number => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

/** Caches values that depend only on a part's params. */
export function memo<T>(fn: (key: string) => T): (key: string) => T {
  const m = new Map<string, T>();
  return (key) => {
    let v = m.get(key);
    if (v === undefined) m.set(key, (v = fn(key)));
    return v;
  };
}

export const TRACK_WOOD: { material: MaterialId; friction: number } = { material: 'holz', friction: 0.6 };
