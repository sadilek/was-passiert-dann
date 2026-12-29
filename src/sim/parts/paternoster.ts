import type RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { add, clamp, cross, dot, qInv, qRot, scale, sub, v3 } from '../math.ts';
import type { V3 } from '../math.ts';
import { registerPart } from '../registry.ts';
import type { BodyRef } from '../types.ts';
import { GHOST } from './_feuer.ts';
import { smooth } from './mechanik.ts';
import { approach, dead, KANAL, spec } from './strom.ts';

/**
 * The shaft stands on x ±0.05, z -0.15…0.05; balls go up at z = 0, empty cabins come down behind them at z = -0.1.
 * `lift`: height of the exit. `loop`: floor of a cabin at the bottom, way between the two runs, radius of the corners.
 */
export const LIFT = { lift: 0.5, h: 0.65, half: 0.05, back: -0.15, mouth: -0.15, out: 0.1, chute: 0.042, cabins: 5, cabin: { w: 0.084, h: 0.09, floor: 0.003 } };
const UP = LIFT.lift - LIFT.cabin.floor;
const BACK = 0.1;
const ROUND = 0.02;
const ARC = (Math.PI / 2) * ROUND;
const LOOP = 2 * (UP + BACK) - 8 * ROUND + 4 * ARC;
/** Way between two cabins. One passes per second. */
export const PITCH = LOOP / LIFT.cabins;
const BIGGEST = 0.036;
/** Seconds to full speed. */
const START = 0.5;

/** Half of the angle by which the entry rails narrow: atan(0.019 / 0.1) / 2. */
const SLANT = { s: 0.0938, c: 0.9956 };

/** Unit quarter circle for t = 0…1 at even speed, without trigonometry (tan(πt/4) as a polynomial, half-angle formula). */
function quarter(t: number): { s: number; c: number } {
  const u = t * (0.7853982 + t * t * (0.161491 + 0.0531108 * t * t));
  const n = 1 + u * u;
  return { s: (2 * u) / n, c: (1 - u * u) / n };
}

/**
 * Where the floor of a cabin is, `way` metres after the corner at which it starts to rise. Cabins always stay upright.
 * Once round: up at z = 0, back at the top, down at z = -0.1, forward at the bottom.
 */
export function cabinAt(way: number): { y: number; z: number } {
  let s = ((way % LOOP) + LOOP) % LOOP;
  const straight = [UP - 2 * ROUND, BACK - 2 * ROUND, UP - 2 * ROUND, BACK - 2 * ROUND];
  // Corner points and directions of the four runs, each after half a corner.
  s += ARC / 2;
  const runs = [
    { y: 0, z: 0, dy: 1, dz: 0 }, { y: UP, z: 0, dy: 0, dz: -1 }, { y: UP, z: -BACK, dy: -1, dz: 0 }, { y: 0, z: -BACK, dy: 0, dz: 1 },
  ];
  for (let i = 0; ; i = (i + 1) % 4) {
    const r = runs[i]!;
    const before = runs[(i + 3) % 4]!;
    if (s < ARC) {
      const { s: a, c } = quarter(s / ARC);
      // From the end of the run before (ROUND ahead of the corner) round to ROUND behind it.
      return {
        y: LIFT.cabin.floor + r.y - before.dy * ROUND * (1 - a) + r.dy * ROUND * (1 - c),
        z: r.z - before.dz * ROUND * (1 - a) + r.dz * ROUND * (1 - c),
      };
    }
    s -= ARC;
    if (s < straight[i]!) return { y: LIFT.cabin.floor + r.y + r.dy * (ROUND + s), z: r.z + r.dz * (ROUND + s) };
    s -= straight[i]!;
  }
}

/** Stations of a ball in cabins (1 = PITCH) relative to the corner where its cabin starts to rise. */
const ENTER = -0.68; // the cabin before has risen above the ball
const LATEST = -0.52; // after that there is not enough time to step in
const INSIDE = -0.22; // the ball stands in the shaft, the floor starts to slide under it …
const ABOARD = -0.1; // … and carries it
const LEAVE = (UP - ROUND * 1.5) / PITCH; // almost level with the exit

interface Rider { body: BodyRef; col: RAPIER.Collider; r: number; cabin: number; start: number; q: number; from: V3; groups: number; aboard: boolean; leave: number }

/**
 * Paternoster lift for balls. They wait between two rails in front of the shaft until there is room between two cabins,
 * step in, are carried up and rolled out on the other side. While they ride, they are led along a fixed path and touch
 * nothing, so nothing can jam; if the exit is taken, they go round once more. The path hangs on the phase alone: without power everything stops where it is.
 * state: on · phase cabins that have passed since the start (one per second) · speed 0…1 · kugeln on board · oben delivered so far
 */
registerPart({
  id: 'paternoster', name: 'Paternoster', blurb: 'Hält nie an. Kugeln steigen unten ein und oben aus.', category: 'strom', yawStep: 45, etappe: 6,
  defaultParams: { channel: 'rot', dauer: true },
  paramSpecs: [KANAL, spec('dauer', 'Antrieb', [true, 'läuft immer'], [false, 'nur bei Strom'])],
  bounds: () => [
    { c: [0, LIFT.h / 2, -0.05], h: [0.05, LIFT.h / 2, 0.1] },
    { c: [-0.1, 0.02, 0], h: [0.05, 0.02, 0.063] },
    { c: [0.075, 0.505, 0], h: [0.025, 0.035, 0.05] },
  ],
  build(b, p) {
    const s = b.part.state;
    Object.assign(s, { on: p['dauer'] === true, phase: 0, speed: 0, kugeln: 0, oben: 0 });
    const C = b.R.ColliderDesc;
    const { h, half, lift, out, chute } = LIFT;
    const t = 0.0025;
    const wall = (hx: number, hy: number, hz: number, x: number, y: number, z: number) =>
      dead(b.collider(b.root, C.cuboid(hx, hy, hz), { material: 'metall', at: [x, y, z], optics: 'clear', friction: 0.1 }));
    const mid = -0.05;
    // Cage: open lattice, so light passes.
    wall(half, h / 2, t, 0, h / 2, half - t);
    wall(half, h / 2, t, 0, h / 2, LIFT.back + t);
    wall(t, h / 2, 0.1, -half + t, h / 2, mid);
    wall(t, (lift - 0.03) / 2, 0.1, half - t, (lift - 0.03) / 2, mid);
    wall(t, (h - lift + 0.03) / 2, 0.05, half - t, (h + lift - 0.03) / 2, -0.1);
    wall(half, 0.006, 0.1, 0, h - 0.006, mid);
    // Exit with its two sides. It falls by 2 mm, so that a ball that bumps into something does not roll back in.
    b.collider(b.root, C.cuboid((out - chute) / 2, 0.01, 0.048), {
      material: 'metall', at: [(out + chute) / 2, lift - 0.011, 0], rot: { x: 0, y: 0, z: -0.0172, w: 0.99985 }, restitution: 0.1,
    });
    for (const z of [-1, 1]) {
      b.collider(b.root, C.cuboid((out - chute) / 2, 0.02, t), { material: 'metall', at: [(out + chute) / 2, lift + 0.015, z * 0.047], friction: 0.1 });
      // Rails that lead to the gate: 11.5 cm apart at the mouth, 7.7 at the shaft.
      const a = { x: 0, y: z * SLANT.s, z: 0, w: SLANT.c };
      b.collider(b.root, C.cuboid(0.0505, 0.02, t), { material: 'metall', at: [-0.1, 0.02, z * 0.0505], rot: a, friction: 0.1, restitution: 0.1 });
    }

    const inv = qInv(b.part.rot);
    const local = (v: V3) => qRot(inv, sub(v, b.part.pos));
    const riders: Rider[] = [];
    let speed = 0;

    /** Where a ball is that has reached station `q`: its centre, part-local. */
    const seat = (a: Rider, q: number): V3 => {
      const way = q * PITCH;
      if (q < 0) {
        const k = smooth((q - a.start) / (INSIDE - a.start));
        const up = cabinAt(way).y * smooth((q - INSIDE) / (ABOARD - INSIDE));
        return v3(a.from.x * (1 - k), a.r + (a.from.y - a.r) * (1 - k) + up, a.from.z * (1 - k));
      }
      const roll = way - a.leave * PITCH;
      const c = cabinAt(way);
      if (roll <= 0) return v3(0, c.y + a.r, a.leave === LEAVE ? 0 : c.z);
      // Rolls out faster and faster, 0.045 m on the first 0.06 m of the way.
      return v3(12.5 * roll * roll, (roll < (UP / PITCH - LEAVE) * PITCH ? c.y : lift) + a.r, 0);
    };

    /** Is something lying where the ball would come out? */
    const blocked = (a: Rider): boolean => b.world.bodies.some((o) => {
      if (!o.alive || o === a.body || !o.rb.isDynamic() || !o.rb.isEnabled() || riders.some((x) => x.body === o)) return false;
      const at = local(o.rb.translation());
      return at.x > 0 && at.x < half + 2 * BIGGEST && Math.abs(at.z) < 0.07 && Math.abs(at.y - lift - a.r) < 0.08;
    });

    const board = (phase: number): void => {
      for (let i = 0; i < LIFT.cabins; i++) {
        const q = ((phase + i + 1) % LIFT.cabins) - 1;
        if (q < ENTER || q > LATEST || riders.some((a) => a.cabin === i)) continue;
        let best: Rider | null = null;
        for (const body of b.world.bodies) {
          if (!body.alive || !body.rb.isDynamic() || body.rb.numColliders() !== 1 || riders.some((a) => a.body === body)) continue;
          const col = body.rb.collider(0);
          if (col.shapeType() !== b.R.ShapeType.Ball || !body.rb.isEnabled()) continue;
          const r = (col.shape as RAPIER.Ball).radius;
          const at = local(body.rb.translation());
          // At the gate, or (rolled back in from above) inside the shaft.
          if (r > BIGGEST || Math.abs(at.y - r) > 0.02 || Math.abs(at.z) > 0.045 || at.x < -half - r - 0.006 || at.x > half) continue;
          if (!best || at.x > best.from.x) best = { body, col, r, cabin: i, start: q, q, from: at, groups: col.collisionGroups(), aboard: false, leave: LEAVE };
        }
        if (!best) continue;
        best.col.setCollisionGroups(GHOST);
        best.body.rb.setGravityScale(0, true);
        riders.push(best);
      }
    };

    const lead = (a: Rider, q: number, dt: number): boolean => {
      const to = seat(a, q);
      const { rb } = a.body;
      const v = scale(sub(add(b.part.pos, qRot(b.part.rot, to)), rb.translation()), 1 / dt);
      rb.setLinvel(v, true);
      const flat = v3(v.x, 0, v.z);
      rb.setAngvel(scale(cross(v3(0, 1, 0), flat), 1 / a.r), true);
      if (!a.aboard && q >= ABOARD) {
        a.aboard = true;
        b.emit('custom', { pos: rb.translation(), data: { ort: 'auf' } });
      }
      return to.x >= half;
    };

    /** The floor in front of the gate slopes a little: small balls between the rails roll up to it and stay there. */
    const draw = (dt: number): void => {
      const fwd = b.dirToWorld([1, 0, 0]);
      for (const { body, collider } of rails()) {
        const at = local(body.rb.translation());
        const r = (collider.shape as RAPIER.Ball).radius;
        const v = dot(body.rb.linvel(), fwd);
        const want = at.x > -half - r - 0.004 ? 0 : 0.25;
        body.rb.setLinvel(add(body.rb.linvel(), scale(fwd, clamp(want - v, -3 * dt, 1.5 * dt))), true);
      }
    };
    const rails = () => b.world.bodies.flatMap((body) => {
      if (!body.alive || !body.rb.isDynamic() || body.rb.numColliders() !== 1 || riders.some((a) => a.body === body)) return [];
      const collider = body.rb.collider(0);
      if (collider.shapeType() !== b.R.ShapeType.Ball) return [];
      const r = (collider.shape as RAPIER.Ball).radius;
      if (r > BIGGEST) return [];
      const at = local(body.rb.translation());
      return at.x > LIFT.mouth - r / 2 && at.x < -half && Math.abs(at.z) < 0.05 && at.y < 0.05 ? [{ body, collider }] : [];
    });

    return {
      onSignal(on) {
        if (!p['dauer']) s['on'] = on;
      },
      tick(dt) {
        speed = approach(speed, s['on'] ? 1 : 0, dt / START);
        const phase = (s['phase'] as number) + speed * dt;
        s['phase'] = phase;
        s['speed'] = speed;
        draw(dt);
        for (let i = riders.length - 1; i >= 0; i--) {
          const a = riders[i]!;
          a.q += speed * dt;
          // No room at the top: it stays in and goes round once more.
          if (a.q >= a.leave && a.q - speed * dt < a.leave && blocked(a)) a.leave += LIFT.cabins;
          if (!a.body.alive) riders.splice(i, 1);
          else if (lead(a, a.q, dt)) {
            // From the next step on it is an ordinary ball again and keeps the speed it has.
            riders.splice(i, 1);
            a.col.setCollisionGroups(a.groups);
            a.body.rb.setGravityScale(1, true);
            s['oben'] = (s['oben'] as number) + 1;
            b.emit('custom', { pos: a.body.rb.translation(), data: { ort: 'ab' } });
          }
        }
        if (speed > 0) board(phase);
        s['kugeln'] = riders.length;
      },
    };
  },
});
