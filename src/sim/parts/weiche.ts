import { acos, asin, atan2, clamp, cos, cross, deg, dot, len, norm, qAxis, qInv, qMul, qRot, sin, sub, v3 } from '../math.ts';
import type { V3 } from '../math.ts';
import { registerPart } from '../registry.ts';
import type { BodyRef } from '../types.ts';
import {
  addMesh, bendSeats, cellBoxes, dampSwing, eachBallIn, ENTRY_DROP, EXIT_LIP, GROOVE, LIP, PLANK, RAIL_HALF, smoothstep, TRACK_WOOD,
} from './bahn.ts';
import type { Mesh, Section } from './bahn.ts';

/**
 * Switch: two curves that share their inlet. In: (-0.15, 0.05, 0) heading +X, out: (0, 0, -0.15) heading -Z (links) or
 * (0, 0, 0.15) heading +Z (rechts). Whatever comes in at -X throws the tongue over once it is past it, so the next ball
 * goes the other way. A ball that comes back through an exit pushes the tongue aside like a train that trails a switch,
 * and the tongue springs back behind it.
 *
 * The floor is the lower of the two grooves. Between them stays a ridge along z = 0 that grows into the frog, the point at
 * FROG where the outer walls of both lanes meet. There the tongue hangs on its pin.
 */
export const WEICHE = { r: 0.15, h: 0.05, wall: 0.05 };
/** Tongue: distance of its pin from the origin, its length and how far it swings to either side. */
export const ZUNGE = { x: -0.02, l: 0.062, angle: deg(25), top: 0.0765, thick: 0.0024 };
/**
 * Post in the triangle behind the frog with a round dial and the arrow on top. The rim of the dial reaches over the walls of
 * both lanes, high enough for every ball.
 */
export const STELLWERK = { x: 0.018, r: 0.031, h: 0.085, dial: 0.007, post: 0.022 };
/** Seconds the tongue needs from one side to the other. */
const SWING = 0.06;

/** See kurve.ts. */
const STEER = 0.85;
const FLANK = asin(0.04 / GROOVE);
const OUTER = deg(68);
const { r: R } = WEICHE;
const HALF = RAIL_HALF;
/** Angle in the bend at which the outer wall of a lane reaches the middle. */
const FROG = acos(R / (R + HALF));
const LENGTH = (R * Math.PI) / 2;

type Side = 'links' | 'rechts';
const other = (s: Side): Side => (s === 'links' ? 'rechts' : 'links');
/** +1 = left, as in kurve.ts. */
const sign = (s: Side): 1 | -1 => (s === 'links' ? 1 : -1);

export const weicheLine = (a: number): number => WEICHE.h - ENTRY_DROP - (WEICHE.h - ENTRY_DROP - EXIT_LIP) * (a / (Math.PI / 2));

/** Cross-section of the left lane at angle a from the inner lip to the middle or the outer lip: [offset outwards, height]. */
function profile(a: number): [number, number][] {
  const u = a / (Math.PI / 2);
  const w = smoothstep((1 - u) / 0.1);
  const angle = FLANK + (OUTER - FLANK) * w;
  const lip = LIP + (WEICHE.wall - LIP) * w;
  const arc = (f: number): [number, number] => [GROOVE * sin(f), GROOVE * (1 - cos(f))];
  const out: [number, number][] = [[-(HALF - 0.006), LIP]];
  for (let i = -6; i <= 0; i++) out.push(arc((-FLANK * i) / -6));
  if (a > FROG - 1e-9) {
    for (let i = 1; i <= 7; i++) out.push(arc((angle * i) / 7));
    out.push([HALF - 0.006 + 0.005 * w, lip], [HALF, lip]);
    return out;
  }
  // As far as the middle: the other lane begins there.
  const end = R / cos(a) - R;
  if (end < 1e-6) return out;
  const limit = asin(Math.min(end, GROOVE * sin(OUTER)) / GROOVE);
  const n = Math.ceil(limit / deg(11));
  for (let i = 1; i <= n; i++) out.push(arc((limit * i) / n));
  const top = out[out.length - 1]!;
  if (end > top[0] + 1e-6) out.push([end, top[1] + ((end - top[0]) / (HALF - top[0])) * (WEICHE.wall - top[1])]);
  return out;
}

interface Ring {
  /** From the middle or the outer lip over the groove to the inner lip and round the back of it. */
  top: V3[];
  /** Underside, from the inner to the outer edge. */
  low: V3[];
}

/** Closed solid of both lanes in one mesh: a ball that crosses from one groove to the other must not find an edge. */
function build(): { mesh: Mesh; sections: Section[] } {
  const angles = [0, 0.008 / R];
  const steps = 26;
  for (let i = 1; i <= steps; i++) {
    const a = ((i / steps) * Math.PI) / 2;
    if (a > angles[1]! * 1.5 && Math.abs(a - FROG) > 0.03) angles.push(a);
  }
  angles.push(FROG);
  angles.sort((a, b) => a - b);
  const rings = angles.map((a, k): Ring => {
    const y = weicheLine(a) - (k === 0 ? 0.004 : 0);
    const at = (o: number, h: number) => v3(-R + (R + o) * sin(a), y + h, -R + (R + o) * cos(a));
    const under = Math.max(-y, -PLANK);
    const prof = profile(a);
    const end = prof[prof.length - 1]![0];
    prof.reverse().push([-HALF, LIP]);
    // Both end faces need the underside point for point below the groove, otherwise their triangles would reach into it.
    const low = k === 0 || k === angles.length - 1 ? [...prof].reverse().map(([o]) => at(o, under)) : [at(-HALF, under), at(-HALF / 2, under), at(end, under)];
    return { top: prof.map(([o, h]) => at(o, h)), low };
  });
  // Everything on the middle lies exactly there, so that both halves share these points.
  rings.forEach(({ top, low }, k) => {
    if (angles[k]! > FROG) return;
    top[0]!.z = 0;
    low[low.length - 1]!.z = 0;
  });
  const vertices: number[] = [];
  const indices: number[] = [];
  const known = new Map<string, number>();
  const put = (p: V3): number => {
    const c = [p.x, p.y, p.z].map((x) => Math.round(x * 1e6) / 1e6 + 0);
    const key = c.join();
    let i = known.get(key);
    if (i === undefined) {
      known.set(key, (i = vertices.length / 3));
      vertices.push(...c);
    }
    return i;
  };
  const tri = (a: V3, b: V3, c: V3) => {
    for (const m of [1, -1]) {
      const [p, q, r] = [a, b, c].map((v) => put(v3(v.x, v.y, v.z * m))) as [number, number, number];
      if (p === q || q === r || r === p) continue;
      if (m > 0) indices.push(p, q, r);
      else indices.push(p, r, q);
    }
  };
  /** Triangles between two polylines with different numbers of points, always across the shorter diagonal. */
  const zip = (a: V3[], b: V3[]) => {
    let i = 0;
    let j = 0;
    while (i < a.length - 1 || j < b.length - 1) {
      const da = i < a.length - 1 ? len(sub(a[i + 1]!, b[j]!)) : Infinity;
      const db = j < b.length - 1 ? len(sub(a[i]!, b[j + 1]!)) : Infinity;
      if (da <= db) tri(a[i]!, b[j]!, a[++i]!);
      else tri(a[i]!, b[j]!, b[++j]!);
    }
  };
  const cap = ({ top, low }: Ring, front: boolean) => {
    const n = top.length - 1;
    for (let i = 0; i < n; i++) {
      const [p, q, r, s] = [top[i]!, top[i + 1]!, low[n - i - 1]!, low[n - i]!];
      if (front) (tri(p, s, r), tri(p, r, q));
      else (tri(p, r, s), tri(p, q, r));
    }
  };
  cap(rings[0]!, false);
  for (let k = 0; k + 1 < rings.length; k++) {
    const [a, b] = [rings[k]!, rings[k + 1]!];
    zip(a.top, b.top);
    zip([a.top[a.top.length - 1]!, a.low[0]!], [b.top[b.top.length - 1]!, b.low[0]!]);
    zip(a.low, b.low);
    if (angles[k]! >= FROG - 1e-9) zip([a.low[a.low.length - 1]!, a.top[0]!], [b.low[b.low.length - 1]!, b.top[0]!]);
  }
  cap(rings[rings.length - 1]!, true);
  // For the editor boxes: running side and underside with equal counts, both lanes.
  const sections: Section[] = [];
  for (const m of [1, -1]) {
    for (const r of m > 0 ? rings : [...rings].reverse()) {
      const pick = (l: V3[]) => Array.from({ length: 8 }, (_, i) => l[Math.round((i / 7) * (l.length - 1))]!).map((p) => v3(p.x, p.y, p.z * m));
      sections.push({ inner: pick(r.top), outer: pick([...r.low].reverse()) });
    }
  }
  return { mesh: { vertices: new Float32Array(vertices), indices: new Uint32Array(indices) }, sections };
}

const built = build();
export const WEICHE_MESH = built.mesh;
const half = built.sections.length / 2;
const BOUNDS = [
  ...cellBoxes([{ sections: built.sections.slice(0, half) }, { sections: built.sections.slice(half) }]),
  { c: [STELLWERK.x, STELLWERK.h / 2, 0] as [number, number, number], h: [STELLWERK.r, STELLWERK.h / 2, STELLWERK.r] as [number, number, number] },
];

/** Both lanes, the place before the tongue only once. */
const SEATS = ([1, -1] as const).flatMap((k) => bendSeats(R, k, (u) => weicheLine((u * Math.PI) / 2)).filter((r) => k > 0 || r.z > 0));

/** Position along a lane as an angle, 0 at the inlet, and distance from its centre line (outwards positive). */
function lane(p: V3, k: number): { a: number; o: number } {
  const x = p.x + R;
  const z = p.z * k + R;
  return { a: atan2(x, z), o: Math.sqrt(x * x + z * z) - R };
}
/** Up to here a ball can still go either way; beyond PAST it is clear of the tongue. */
const COMMIT = deg(19);
const PAST = deg(44);
/** On its way back a ball reaches the tongue here. */
const TRAIL = deg(52);

/** Up to this angle in the closed lane, just past the tip of the tongue, a ball on the rim can still be led round the tip. */
const GATE = deg(40);
/** A ball further than this from the middle may miss the tip of the tongue, one in the groove never gets that far. */
const RIM = 0.022;
/** A ball from the rim goes at least this fast until it is past the tongue, against which a rubber one would stay. */
const CREEP = 0.15;
/** How quickly it is led, per second. */
const LEAD = 40;

interface Guest {
  side: Side;
  /** Came in at -X and has not passed the tongue yet. */
  fresh: boolean;
  /** Holds the tongue open on its way back. */
  opens: boolean;
  /** Was led down from the rim. */
  led: boolean;
}

registerPart({
  id: 'weiche', name: 'Weiche', blurb: 'Eine nach links, die nächste nach rechts. Gerechter geht es nicht.', category: 'bahn', yawStep: 90, floating: true, etappe: 1,
  defaultParams: { start: 'links' },
  paramSpecs: [{ key: 'start', label: 'Erste Kugel', values: [{ value: 'links', label: 'Nach links' }, { value: 'rechts', label: 'Nach rechts' }] }],
  bounds: () => BOUNDS,
  supports: () => SEATS,
  build(b, p) {
    const s = b.part.state;
    const start: Side = p['start'] === 'rechts' ? 'rechts' : 'links';
    s['seite'] = start;
    s['anzahl'] = 0;
    s['winkel'] = -sign(start);
    addMesh(b, WEICHE_MESH, TRACK_WOOD);
    for (const [r, y0, y1] of [[STELLWERK.post, 0.01, STELLWERK.h], [STELLWERK.r, STELLWERK.h - STELLWERK.dial, STELLWERK.h]] as const) {
      b.collider(b.root, b.R.ColliderDesc.cylinder((y1 - y0) / 2, r), { material: 'metall', at: [STELLWERK.x, (y0 + y1) / 2, 0], friction: 0.2 });
    }

    const pose = (w: number) => qAxis(v3(0, 1, 0), -w * ZUNGE.angle);
    const tongue = b.body('zunge', { kind: 'kinematic', at: [ZUNGE.x, 0, 0], rot: pose(-sign(start)) });
    const { l, top, thick: t } = ZUNGE;
    const hull = new Float32Array([[0, 0.055, t], [0, top, t], [-l, 0.041, t / 2], [-l, top, t / 2]]
      .flatMap(([x, y, z]) => [x!, y!, z!, x!, y!, -z!]));
    b.collider(tongue, b.R.ColliderDesc.convexHull(hull)!.setRestitutionCombineRule(b.R.CoefficientCombineRule.Multiply), {
      material: 'metall', friction: 0.05, restitution: 0.1,
    });

    /** Where the tongue stands or is going to: -1 = left … 1 = right, like `winkel`. */
    let goal = -sign(start);
    let w = goal;
    /** Speed of the ball that last made it move. */
    let pace = 0;
    const guests = new Map<BodyRef, Guest>();
    const up = v3(0, 1, 0);
    const inv = qInv(b.part.rot);
    const inside = (q: V3) => q.x > -R - 0.12 && q.x < HALF && Math.abs(q.z) < R + 0.05 && q.y > 0 && q.y < 0.16;

    /** Turns a rolling ball towards the horizontal velocity `to` (part space) by the fraction f. */
    const lead = (ball: BodyRef, to: V3, f: number) => {
      const r = ball.rb.collider(0).radius();
      const goal = qRot(b.part.rot, to);
      const v = ball.rb.linvel();
      const turned = v3(v.x + (goal.x - v.x) * f, v.y, v.z + (goal.z - v.z) * f);
      ball.rb.setLinvel(turned, true);
      const spin = ball.rb.angvel();
      ball.rb.setAngvel(v3(spin.x + (turned.z / r - spin.x) * f, spin.y, spin.z + (-turned.x / r - spin.z) * f), true);
    };
    /**
     * The tongue closes the groove, not the rim above it. A ball that rolls or lands up there on the closed side is led down
     * into the groove before the tongue, so that it goes where the arrow points. Returns false if the ball is not there.
     */
    const rim = (ball: BodyRef, q: V3, v: V3, k: number, dt: number): boolean => {
      const { a, o } = lane(q, -k);
      const r = ball.rb.collider(0).radius();
      if (a > GATE || o < -HALF - 0.012 || q.y - r > weicheLine(Math.max(0, a)) + LIP + 0.01) return false;
      // To where a ball in the middle meets the tongue, the sooner the closer the gate is.
      const way = norm(v3(ZUNGE.x - r / sin(ZUNGE.angle) - q.x, 0, -q.z));
      const speed = Math.sqrt(v.x * v.x + v.z * v.z);
      const to = Math.max(CREEP, (speed + v.x * way.x + v.z * way.z) / 2);
      lead(ball, v3(way.x * to, 0, way.z * to), Math.min(1, (LEAD + (3 * speed) / (R * Math.max(0.01, GATE - a))) * dt));
      return true;
    };

    return {
      tick(dt) {
        let next = s['seite'] as Side;
        let open: Side | null = null;
        const zone: { a: number; reach: number }[] = [];
        const here = new Set<BodyRef>();
        eachBallIn(b, inside, (ball, q) => {
          const v = qRot(inv, ball.rb.linvel());
          let g = guests.get(ball);
          if (q.x < -R) {
            // Still on the track before the inlet: only counts for whether there is time to swing.
            zone.push({ a: (q.x + R) / R, reach: Math.max(0, v.x) / R });
            return;
          }
          if (!g) {
            // Whoever lands on the rim before the tongue has not chosen a lane yet, either.
            const back = q.x > ZUNGE.x || (Math.abs(q.z) > 0.05 && lane(v3(q.x, 0, -Math.abs(q.z)), 1).a > GATE);
            g = back ? { side: q.z < 0 ? 'links' : 'rechts', fresh: false, opens: false, led: false } : { side: goal < 0 ? 'links' : 'rechts', fresh: true, opens: false, led: false };
            guests.set(ball, g);
          }
          here.add(ball);
          // Before the tongue both lanes are still one, and whoever rolls forward there is about to be sent somewhere. That
          // includes a ball that has come back this far and turns round.
          if (lane(q, 1).a < COMMIT && (g.fresh || v.x > 0)) {
            g.fresh = true;
            g.side = goal < 0 ? 'links' : 'rechts';
          }
          const k = sign(g.side);
          const { a, o } = lane(q, k);
          const speed = (v.x * cos(a) - v.z * k * sin(a)) / R;
          if (g.fresh && a > PAST) {
            g.fresh = false;
            s['anzahl'] = (s['anzahl'] as number) + 1;
            next = other(g.side);
            pace = Math.abs(speed) * R;
          }
          g.opens = !g.fresh && speed < 0 && a > COMMIT && (g.opens || a < TRAIL - speed * SWING * 1.4);
          if (g.opens) {
            open = g.side;
            pace = -speed * R;
          }
          if (a <= PAST) zone.push({ a, reach: g.fresh || speed > 0 ? Math.max(0, speed) : 0 });

          if (g.fresh && k * q.z > RIM && rim(ball, q, v, k, dt)) {
            g.led = true;
            return;
          }
          if (Math.abs(o) > HALF) return;
          if (g.led && g.fresh && speed * R < CREEP) lead(ball, v3(CREEP * cos(a), 0, -CREEP * k * sin(a)), LEAD * dt);
          // Leads the ball round the bend, see kurve.ts; backwards just the same.
          const at = ball.rb.translation();
          const c = b.toWorld([-R, 0, -k * R]);
          const d = v3(at.x - c.x, 0, at.z - c.z);
          const out = norm(d);
          dampSwing(ball, out, dt);
          const lv = ball.rb.linvel();
          const along = dot(lv, cross(up, out));
          const rot = qAxis(up, (STEER * along * dt) / len(d));
          ball.rb.setLinvel(qRot(rot, lv), true);
          ball.rb.setAngvel(qRot(rot, ball.rb.angvel()), true);
        });
        for (const ball of guests.keys()) if (!here.has(ball)) guests.delete(ball);
        s['seite'] = next;
        // The tongue moves only if nobody is beside it or will be before it has arrived.
        const want = open ? -sign(open) : -sign(next);
        const free = zone.every((z) => z.a > PAST || z.a + z.reach * SWING * 1.2 < COMMIT);
        if (want !== goal && (open || free)) {
          goal = want;
          b.emit('trigger', { pos: b.toWorld([ZUNGE.x - ZUNGE.l, 0.06, 0]), strength: pace, data: { seite: goal < 0 ? 'links' : 'rechts' } });
        }
        if (w !== goal) {
          w = clamp(w + Math.sign(goal - w) * ((2 * dt) / SWING), -1, 1);
          s['winkel'] = w;
          tongue.rb.setNextKinematicRotation(qMul(b.part.rot, pose(w)));
        }
      },
    };
  },
});
