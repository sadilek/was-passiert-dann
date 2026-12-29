import { acos, asin, atan2, clamp, cos, hypot, len, qAxis, qMul, sin, sq, tan } from '../math.ts';
import { registerPart } from '../registry.ts';
import type { BodyRef } from '../types.ts';
import { toLocal } from './mechanik.ts';
import { approach, dead, holdBalls, stackOn, Touching, Z } from './strom.ts';

/**
 * Fireside bellows lying on their back: bottom board, nozzle block with a brass nozzle, leather, and a top board hinged at
 * the nozzle block. Full, the top board is level; pressed, its rear end is down, so that a ball that has done its work
 * rolls off backwards by itself and the bellows fill again. They know only two answers: too light (the board gives a few
 * millimetres and comes back) or pressed (all the way down, one gust that is always the same). So the wind does not depend
 * on how well the weight was aimed.
 */
export const BELLOWS = {
  /** Upper side of the top board: full, and its rear edge when pressed (a rail at y + 0 behind it takes over there). */
  full: 0.1, flat: 0.052, thick: 0.012,
  /** Plan of the boards: a half circle of radius `r` around (cx, 0), tapering to half the width `tip` at the hinge. */
  back: -0.1, r: 0.08, cx: -0.02, front: 0.1, tip: 0.04,
  /** End and height of the nozzle. */
  nozzle: 0.15, axis: 0.05,
  /** Whatever weighs at least `min` kg and arrives from above with this momentum (kg·m/s) presses it: a marble from 0.20,
   * not from 0.15, the rubber ball never … */
  punch: 0.515, min: 0.2,
  /** … and so does this much weight (kg) lying on it for HOLD seconds. */
  load: 1,
  /** Less than this (kg) does not keep it from filling again. */
  keep: 0.1,
  /** Seconds for closing, staying shut at least, filling. */
  close: 0.12, shut: 0.4, fill: 0.6,
};
/** Angle of the pressed top board. */
export const SHUT = asin((BELLOWS.full - BELLOWS.flat) / (BELLOWS.front - BELLOWS.back));
const HOLD = 0.03;
/** The centre of something that leans on the board may be this far beyond its edge; a ball has to lie on it. */
const LEAN = 0.15;
/** Angular frequency of the leather under something too light, 1/s. */
const STIFF = 45;
/** How far the board gives (0…1) when something too light lands on it. */
const GIVE = 0.16;
/** One gust: air speed at the nozzle, reach, half width there; bodies above maxMass stand firm (a marble has 0.28 kg). */
export const GUST = { speed: 16, length: 0.9, radius: 0.11, maxMass: 0.25, rise: 0.03, hold: 0.22, end: 0.36 };

/** Strength 0…1 of the gust t seconds after the board gave way. */
export const gust = (t: number): number =>
  t <= 0 || t >= GUST.end ? 0 : Math.min(1, t / GUST.rise, (GUST.end - t) / (GUST.end - GUST.hold));

/** Outline of the boards (x, z): an arc and its two tangents to the corners at the hinge. */
export function outline(): [number, number][] {
  const { r, cx, front, tip } = BELLOWS;
  const a = atan2(tip, front - cx) + acos(r / hypot(front - cx, tip));
  const out: [number, number][] = [[front, -tip]];
  for (let i = 0; i <= 10; i++) {
    const t = -a - (i / 10) * 2 * (Math.PI - a);
    out.push([cx + r * cos(t), r * sin(t)]);
  }
  out.push([front, tip]);
  return out;
}

/**
 * state: druck 0…1 how far it is pressed · hits number of gusts so far · wind 0…1 strength of the current gust
 */
registerPart({
  id: 'blasebalg', name: 'Blasebalg', blurb: 'Fällt etwas darauf, pustet er. Einmal, aber gründlich.', category: 'mechanik', yawStep: 45,
  etappe: 2,
  bounds: () => [
    { c: [-0.035, 0.05, 0], h: [0.065, 0.05, 0.08] },
    { c: [0.065, 0.05, 0], h: [0.035, 0.05, 0.067] },
    { c: [0.125, BELLOWS.axis, 0], h: [0.025, 0.014, 0.014] },
  ],
  // The board moves during the run, so nothing fixed may stand on it.
  supports: () => [{ x: 0, z: 0, hx: 0.05, hz: 0.05, y: BELLOWS.full, only: 'lose' }],
  build(b) {
    const B = BELLOWS;
    const C = b.R.ColliderDesc;
    const s = b.part.state;
    s['druck'] = 0;
    s['hits'] = 0;
    s['wind'] = 0;
    /** A block of the given plan between two heights, a hair smaller than the bounds so that neighbours do not rub. */
    const block = (y0: number, y1: number, dx = 0) => {
      const pts = outline().flatMap(([x, z]) => [x * 0.995 + dx, y0, z * 0.995, x * 0.995 + dx, y1, z * 0.995]);
      return C.convexHull(new Float32Array(pts))!;
    };
    b.collider(b.root, block(0, 0.035), { material: 'holz' });
    b.collider(b.root, C.cuboid(0.012, 0.039, 0.036), { material: 'holz', at: [0.0875, 0.039, 0] });
    b.collider(b.root, C.cuboid(0.024, 0.012, 0.012), { material: 'metall', at: [0.124, B.axis, 0] });
    const low = B.full - B.thick;
    const board = b.body('deckel', { kind: 'kinematic', at: [B.front, low, 0] });
    const pose = (druck: number) => qMul(b.part.rot, qAxis(Z, SHUT * druck));
    const on = new Touching();
    /** Colliders of baskets that have come down on the board. */
    const baskets = new Map<number, BodyRef>();
    /** Does the body lie on the board, or lean on its edge like a toppled giant, rather than touch its side? */
    const over = (o: BodyRef): boolean => {
      const p = toLocal(b.part, o.rb.isDynamic() ? o.rb.worldCom() : o.rb.translation());
      const out = Math.max(B.back - p.x, p.x - B.front, Math.abs(p.z) - B.r);
      const top = B.full - (B.front - clamp(p.x, B.back, B.front)) * tan(SHUT * (s['druck'] as number));
      const leans = o.rb.isDynamic() && o.rb.collider(0).shapeType() !== b.R.ShapeType.Ball;
      return out < (leans ? LEAN : 0) && p.y > top - 0.005;
    };
    // Padded with leather: nothing bounces on it but the rubber ball.
    const pad = dead(b.collider(board, block(0, B.thick, -B.front), {
      material: 'stoff', friction: 0.5,
      onContact: (c) => {
        on.onContact(c);
        const o = c.other.body;
        if (!c.started) baskets.delete(c.other.collider.handle);
        else if (o.rb.isKinematic() && o.part !== b.part) baskets.set(c.other.collider.handle, o);
        if (!c.started || !o.rb.isDynamic() || !over(o)) return;
        const p = -o.prevVel.y * o.rb.mass();
        if (p >= B.punch && o.rb.mass() >= B.min) press();
        else if (p > 0.02) v += GIVE * STIFF * Math.min(1, p / B.punch);
      },
    }));

    // Baskets are kinematic like the board; by default Rapier does not look at such pairs.
    const T = b.R.ActiveCollisionTypes;
    pad.setActiveCollisionTypes(T.DEFAULT | T.KINEMATIC_FIXED | T.KINEMATIC_KINEMATIC);

    let phase: 'voll' | 'zu' | 'fuellt' = 'voll';
    /** Seconds since the board gave way. */
    let t = 0;
    /** Seconds for which enough weight has been lying on it. */
    let heavy = 0;
    /** Speed (1/s) of the small dip under something too light. */
    let v = 0;
    let from = 0;

    const nozzle = b.toWorld([B.nozzle + 0.001, B.axis, 0]);
    const dir = b.dirToWorld([1, 0, 0]);
    const wind = b.wind({
      origin: () => nozzle, dir: () => dir, length: GUST.length, radius: GUST.radius, speed: 0, maxMass: GUST.maxMass, gust: true,
      active: () => (s['wind'] as number) > 0,
    });
    const press = () => {
      if (phase !== 'voll') return;
      phase = 'zu';
      t = 0;
      from = s['druck'] as number;
      s['hits'] = (s['hits'] as number) + 1;
      b.emit('trigger', { pos: nozzle, strength: 1 });
    };

    return {
      tick(dt) {
        const bodies = on.size + baskets.size === 0 ? [] : [...on.bodies(), ...new Set(baskets.values())].filter(over);
        const load = bodies.length === 0 ? 0 : stackOn(b.world, bodies).reduce((kg, o) => kg + (o.rb.isDynamic() ? o.rb.mass() : 0), 0);
        const before = s['druck'] as number;
        let d = before;
        if (phase === 'voll') {
          // What is too light to press it comes to rest on the padding instead of rolling about for ever.
          if (load > 0) holdBalls(on.colliders().filter((c) => over(c.body) && len(c.body.rb.linvel()) < 0.12), 20, dt, 0.3);
          v += (-STIFF * STIFF * d - 1.1 * STIFF * v) * dt;
          d = clamp(d + v * dt, 0, GIVE);
          if (d === 0 || d === GIVE) v = 0;
          heavy = load >= B.load - 1e-3 ? heavy + dt : 0;
          if (heavy >= HOLD) press();
        }
        if (phase === 'zu') {
          t += dt;
          // Constant acceleration, at the rear just below that of gravity, so that the load stays on the board.
          d = Math.min(1, from + (1 - from) * sq(t / B.close));
          if (t >= B.shut && load < B.keep) phase = 'fuellt';
        }
        if (phase === 'fuellt') {
          t += dt;
          // Something that comes down on it meanwhile pushes it shut again, without wind.
          d = approach(before, load >= B.keep ? 1 : 0, dt / B.fill);
          if (d === 0) {
            phase = 'voll';
            v = 0;
            heavy = 0;
          }
        }
        s['druck'] = d;
        if (d !== before) board.rb.setNextKinematicRotation(pose(d));
        s['wind'] = s['hits'] === 0 ? 0 : gust(t);
        wind.speed = GUST.speed * (s['wind'] as number);
      },
    };
  },
});
