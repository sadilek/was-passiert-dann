import { atan2, cos, qAxis, sin, sq, v3 } from '../math.ts';
import type { V3 } from '../math.ts';
import { registerPart } from '../registry.ts';
import type { Box, Ignitable, PartBehavior, PartBuilder } from '../types.ts';
import {
  AFTERGLOW, CORD_Y, FLAME_R, GHOST, HEAT_R, IGNITE_R, IGNITE_TIME,
} from './_feuer.ts';
import { heatedByCord, nearestSpot, tiesOf } from './_knoten.ts';

/** Metres per second. */
export const FUSE_SPEED = 0.15;
const CURVE_R = 0.15;
/** Resolution of wet stretches. */
const WET_CELL = 0.01;
/** A flame this close (along the cord) will arrive soon anyway; no second ignition there. */
const MIN_FRONT_GAP = 0.1;

/** Unburnt piece of cord between arc lengths a and b; fa/fb tell whether that end is burning. */
interface Piece { a: number; b: number; fa: boolean; fb: boolean }

/**
 * A cord along `at(s)`, s in 0…length. It can catch fire at both ends and anywhere in between; every ignition point
 * sends flames in both directions. Other cords, candles and matches are tied on at the nearest spot, see `_knoten.ts`.
 * Water soaks it centimetre by centimetre: a flame dies where the wet stretch begins, and what is dry behind it can
 * still be lit from the other side.
 *
 * state: burn 0…1 burnt share · lit · rest [a,b,…] unburnt pieces as shares of the length · funken [x,y,z,…] flames in
 * part-local coordinates · nass [a,b,…] wet stretches as shares of the length
 */
function cord(b: PartBuilder, length: number, at: (s: number) => V3): PartBehavior {
  const st = b.part.state;
  let pieces: Piece[] = [{ a: 0, b: length, fa: false, fb: false }];
  let fronts: number[] = [];
  const publish = () => {
    fronts = pieces.flatMap((p) => [...(p.fa ? [p.a] : []), ...(p.fb ? [p.b] : [])]);
    st['burn'] = Math.min(1, Math.max(0, 1 - pieces.reduce((sum, p) => sum + p.b - p.a, 0) / length));
    st['lit'] = fronts.length > 0;
    st['rest'] = pieces.flatMap((p) => [p.a / length, p.b / length]);
    st['funken'] = fronts.flatMap((s) => {
      const p = at(s);
      return [p.x, p.y, p.z];
    });
  };
  publish();

  /** One entry per centimetre, true where the cord is soaked. Whole centimetres, so that the straight cord has 30. */
  const soaked: boolean[] = Array.from({ length: Math.round(length / WET_CELL) }, () => false);
  const cell = length / soaked.length;
  /** Is the cord wet at s, looking in direction `dir` (±1)? */
  const wetAt = (s: number, dir: number): boolean => soaked[Math.floor(s / cell + dir * 1e-6)] === true;
  st['nass'] = [];

  const n = Math.round(length / 0.05);
  /** Seconds that the two ends still glow: after a flame has arrived there, or has started from there. */
  const glow = [0, 0];
  const canIgnite = (s: number) =>
    pieces.some((p) => s >= p.a - 1e-9 && s <= p.b + 1e-9) && fronts.every((f) => Math.abs(f - s) > MIN_FRONT_GAP);

  const ignite = (s: number) => {
    pieces = pieces.flatMap((p) => {
      if (s < p.a - 1e-9 || s > p.b + 1e-9) return [p];
      return [{ a: p.a, b: s, fa: p.fa, fb: true }, { a: s, b: p.b, fa: true, fb: p.fb }].filter((q) => q.b - q.a > 1e-6);
    });
    if (s < 1e-6) glow[0] = AFTERGLOW;
    if (s > length - 1e-6) glow[1] = AFTERGLOW;
    publish();
    b.emit('ignite', { pos: b.toWorld(at(s)), data: { ort: s / length } });
  };

  const spots: Ignitable[] = Array.from({ length: n + 1 }, (_, i) => {
    const s = (length * i) / n;
    const pos = b.toWorld(at(s));
    const spot: Ignitable = b.ignitable({
      pos: () => pos, radius: IGNITE_R, time: IGNITE_TIME, share: i / n, tie: i === 0 || i === n, active: () => canIgnite(s),
      // Several spots can be in range at once: only the closest one catches fire, and from other cords only if tied to them.
      accepts: (h) => (tiesOf(b.world).cords.has(h.part) ? heatedByCord(b.world, spot, h) : nearestSpot(spots, h.pos()) === spot),
      onIgnite: () => ignite(s),
    });
    return spot;
  });

  for (let i = 0; i < 6; i++) {
    b.heat({ pos: () => b.toWorld(at(fronts[i]!)), radius: FLAME_R, active: () => i < fronts.length });
  }
  [0, length].forEach((s, i) => {
    const pos = b.toWorld(at(s));
    b.heat({ pos: () => pos, radius: HEAT_R, active: () => glow[i]! > 0 });
  });
  /** What is tied to the middle of this cord: once the cord has burnt through there, the knot glows like an end does. */
  let knots: { s: number; glow: number; burnt: boolean }[] | null = null;
  const tieKnots = () => tiesOf(b.world).list.flatMap(({ a, b: other }) => {
    if (a.part !== b.part || a.tie) return [];
    const knot = { s: a.share! * length, glow: 0, burnt: false };
    b.heat({ pos: a.pos, radius: HEAT_R, only: other, active: () => knot.glow > 0 });
    return [knot];
  });

  soaked.forEach((_, i) => {
    const pos = b.toWorld(at((i + 0.5) * cell));
    b.wettable({
      pos: () => pos,
      onWet: () => {
        soaked[i] = true;
        if (i === 0) glow[0] = 0;
        if (i === soaked.length - 1) glow[1] = 0;
        for (const k of knots ?? []) if (wetAt(k.s, 1) || wetAt(k.s, -1)) k.glow = 0;
        st['nass'] = soaked.flatMap((w, k) => [
          ...(w && !soaked[k - 1] ? [k / soaked.length] : []), ...(w && !soaked[k + 1] ? [(k + 1) / soaked.length] : []),
        ]);
      },
    });
  });
  /** Flames that have come to a wet stretch go out there and leave the rest of their piece as it is. */
  const quench = () => {
    let out = -1;
    for (const p of pieces) {
      if (p.fa && wetAt(p.a, 1)) [p.fa, out] = [false, p.a];
      if (p.fb && wetAt(p.b, -1)) [p.fb, out] = [false, p.b];
    }
    if (out < 0) return;
    publish();
    b.emit('extinguish', { pos: b.toWorld(at(out)), data: { nass: true } });
  };

  return {
    tick(dt) {
      glow[0] = Math.max(0, glow[0]! - dt);
      glow[1] = Math.max(0, glow[1]! - dt);
      for (const k of knots ?? []) k.glow = Math.max(0, k.glow - dt);
      if (fronts.length === 0) return;
      knots ??= tieKnots();
      quench();
      if (fronts.length === 0) return;
      const step = FUSE_SPEED * dt;
      for (const p of pieces) {
        const end = p.b;
        const start = p.a;
        if (p.fa) p.a += step;
        if (p.fb) p.b -= step;
        if (p.b - p.a > 1e-6) continue;
        if (p.fa && !p.fb && end > length - 1e-6) glow[1] = AFTERGLOW;
        if (p.fb && !p.fa && start < 1e-6) glow[0] = AFTERGLOW;
      }
      pieces = pieces.filter((p) => p.b - p.a > 1e-6);
      for (const k of knots) {
        if (k.burnt || pieces.some((p) => k.s > p.a && k.s < p.b)) continue;
        k.burnt = true;
        k.glow = AFTERGLOW;
      }
      publish();
      if (fronts.length === 0) {
        if (pieces.length === 0) st['burn'] = 1;
        b.emit('extinguish', { data: { abgebrannt: true } });
      }
    },
  };
}

registerPart({
  id: 'zuendschnur', name: 'Zündschnur', blurb: 'Brennt gemächlich von einem Ende zum anderen. Oder von beiden.',
  category: 'feuer', yawStep: 45,
  // 1 cm short at both ends so that cords may meet in corners and T-junctions.
  bounds: () => [{ c: [0, 0.005, 0], h: [0.14, 0.005, 0.01] }],
  build(b) {
    b.collider(b.root, b.R.ColliderDesc.cuboid(0.14, 0.003, 0.004), { material: 'stoff', at: [0, 0.004, 0], groups: GHOST });
    return cord(b, 0.3, (s) => v3(s - 0.15, CORD_Y, 0));
  },
});

/** Sign of the exit's z: links = exit at z -0.15 (left when looking along +X). */
const side = (richtung: unknown) => (richtung === 'rechts' ? 1 : -1);
/** Corner points of the segments; like the straight cord, the curve ends 1 cm early at both ends. */
const SEGMENTS = [0.045, 0.2, 0.4, 0.6, 0.8, 0.955];
const curveAt = (t: number, sgn: number): V3 =>
  v3(-CURVE_R + CURVE_R * sin((t * Math.PI) / 2), CORD_Y, sgn * CURVE_R * (1 - cos((t * Math.PI) / 2)));

registerPart({
  id: 'zuendschnurkurve', name: 'Zündschnurkurve', blurb: 'Eine Zündschnur, die um die Ecke denkt.',
  category: 'feuer', yawStep: 45,
  defaultParams: { richtung: 'links' },
  paramSpecs: [{ key: 'richtung', label: 'Biegung', values: [{ value: 'links', label: 'Links' }, { value: 'rechts', label: 'Rechts' }] }],
  feet: (p) => SEGMENTS.map((t) => curveAt(t, side(p['richtung']))),
  bounds: (p) => {
    const sgn = side(p['richtung']);
    return SEGMENTS.slice(1).map((t1, i): Box => {
      const a = curveAt(SEGMENTS[i]!, sgn);
      const c = curveAt(t1, sgn);
      const pad = 0.003;
      return {
        c: [(a.x + c.x) / 2, 0.005, (a.z + c.z) / 2],
        h: [Math.abs(c.x - a.x) / 2 + pad, 0.005, Math.abs(c.z - a.z) / 2 + pad],
      };
    });
  },
  build(b, p) {
    const sgn = side(p['richtung']);
    for (let i = 0; i < SEGMENTS.length - 1; i++) {
      const a = curveAt(SEGMENTS[i]!, sgn);
      const c = curveAt(SEGMENTS[i + 1]!, sgn);
      const half = Math.sqrt(sq(c.x - a.x) + sq(c.z - a.z)) / 2;
      b.collider(b.root, b.R.ColliderDesc.cuboid(half, 0.003, 0.004), {
        material: 'stoff', at: [(a.x + c.x) / 2, 0.004, (a.z + c.z) / 2], groups: GHOST,
        rot: qAxis(v3(0, 1, 0), atan2(-(c.z - a.z), c.x - a.x)),
      });
    }
    const length = (Math.PI / 2) * CURVE_R;
    return cord(b, length, (s) => curveAt(s / length, sgn));
  },
});
