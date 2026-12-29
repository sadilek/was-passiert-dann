import { GRAVITY } from '../constants.ts';
import { asin, atan2, clamp, cos, dot, len, scale, sin, sq, v3 } from '../math.ts';
import type { V3 } from '../math.ts';
import type { BodyRef } from '../types.ts';
import { registerPart } from '../registry.ts';
import { addMesh, cellBoxes, eachBallIn, EXIT_LIP, groove, place, RAIL_HALF, smoothstep, sweep, SWING_DAMPING, TRACK_WOOD } from './bahn.ts';
import type { Frame, Section } from './bahn.ts';

/**
 * Loop on the table. In: (-0.2, 0, 0) heading +X, out: (0.2, 0, 0.1) heading +X, i.e. one lane further to the right.
 * A rolling ball needs about 2.1 m/s at the entry.
 */
export const LOOPING = { r: 0.15, half: 0.2, shift: 0.1 };
const STEPS = 72;
const FLANK = asin(0.042 / 0.052);
const profile = groove({ r: 0.052, half: RAIL_HALF, angleL: FLANK, angleR: FLANK, lipL: 0.026, lipR: 0.026, rimL: 0.004, rimR: 0.004 });

/**
 * At 2 m/s a ball turns by 4° per tick. The solver resolves each of these as a tiny inelastic impact, which would eat almost
 * half of the energy in one round. The loop gives it back while the ball rolls on the track, minus these losses (J/kg per m).
 */
const FRICTION = 0.3;

/** Centre of the lane and its sideways slope (per metre travelled) at the position of a ball, part-local. */
function lane(p: V3): { z: number; slope: number; round: boolean } {
  if (p.y < 0.1 && p.x <= 0 && p.z < LOOPING.shift / 2) return { z: 0, slope: 0, round: false };
  if (p.y < 0.1 && p.x >= 0 && p.z > LOOPING.shift / 2) return { z: LOOPING.shift, slope: 0, round: false };
  const a = atan2(p.x, LOOPING.r - p.y);
  const t = a < 0 ? 1 + a / (2 * Math.PI) : a / (2 * Math.PI);
  return { z: LOOPING.shift * smoothstep(t), slope: (LOOPING.shift * 6 * t * (1 - t)) / (2 * Math.PI * (LOOPING.r - 0.033)), round: true };
}

const frames: Frame[] = [];
const flat = (x: number, y: number, z: number): Frame => ({ p: v3(x, y, z), t: v3(1, 0, 0), n: v3(0, 1, 0) });
frames.push(flat(-LOOPING.half, -0.003, 0), flat(-LOOPING.half + 0.02, EXIT_LIP, 0), flat(-0.1, EXIT_LIP, 0));
for (let i = 0; i <= STEPS; i++) {
  const a = (2 * Math.PI * i) / STEPS;
  const s = sin(a);
  const c = cos(a);
  frames.push({ p: v3(LOOPING.r * s, EXIT_LIP + LOOPING.r * (1 - c), LOOPING.shift * smoothstep(i / STEPS)), t: v3(c, s, 0), n: v3(-s, c, 0) });
}
frames.push(flat(0.1, EXIT_LIP, LOOPING.shift), flat(LOOPING.half, EXIT_LIP, LOOPING.shift));
export const LOOPING_SECTIONS: Section[] = frames.map((f) => place(profile, f, -0.004));
const MESH = sweep(LOOPING_SECTIONS);
const BOUNDS = cellBoxes([{ sections: LOOPING_SECTIONS }]);

registerPart({
  id: 'looping', name: 'Looping', blurb: 'Nur wer schnell genug ist, bleibt oben kleben.', category: 'bahn', yawStep: 90, floating: true,
  bounds: () => BOUNDS,
  build(b) {
    const side = b.dirToWorld([0, 0, 1]);
    /** Specific energy of each ball in the loop, 0.7 v² + g y. */
    const energy = new Map<BodyRef, number>();
    addMesh(b, MESH, TRACK_WOOD);
    const inside = (p: V3) => Math.abs(p.x) < LOOPING.half && p.y > 0 && p.y < 0.3 && p.z > -RAIL_HALF && p.z < LOOPING.shift + RAIL_HALF;
    return {
      tick(dt) {
        eachBallIn(b, inside, (ball, p) => {
          const { z, slope, round } = lane(p);
          const v = ball.rb.linvel();
          const speed = len(v);
          // Distance from the running surface: a ball that has come off falls freely.
          const gap = LOOPING.r - ball.rb.collider(0).radius() - Math.sqrt(p.x * p.x + sq(LOOPING.r - p.y));
          const before = energy.get(ball);
          if (!round || before === undefined || gap > 0.004 || speed < 0.3) energy.set(ball, 0.7 * speed * speed + GRAVITY * p.y);
          else {
            const keep = before - FRICTION * speed * dt;
            energy.set(ball, keep);
            const f = clamp(Math.sqrt(Math.max(0, keep - GRAVITY * p.y) / (0.7 * speed * speed)), 1, 1.1);
            ball.rb.setLinvel(scale(v, f), true);
            ball.rb.setAngvel(scale(ball.rb.angvel(), f), true);
          }
          // Keep to the middle of the lane while it shifts sideways.
          const drift = dot(ball.rb.linvel(), side) - slope * speed - (z - p.z) * 8;
          ball.rb.applyImpulse(scale(side, -drift * ball.rb.mass() * Math.min(1, SWING_DAMPING * dt)), true);
        });
      },
    };
  },
});
