import { add, cos, cross, dot, qAxis, qRot, scale, sin, v3 } from '../math.ts';
import type { V3 } from '../math.ts';
import type { Box } from '../types.ts';
import { registerPart } from '../registry.ts';
import { addMesh, dampSwing, eachBallIn, ENTRY_DROP, EXIT_LIP, sweep, tube } from './bahn.ts';
import type { Section } from './bahn.ts';

/**
 * Pipe bend. The inlet sits exactly above the part's origin at y = 0.2. A hood behind it stops balls that come rolling in
 * from -X, so it takes a ball from a rail (exit at (-0.05, 0.2)) as well as one that falls from above, e.g. from a funnel
 * at y = 0.25. Out: (0.1, 0, 0), horizontal.
 */
export const ROHR = { inlet: 0.2, hood: 0.25, exit: 0.1, ri: 0.0415, mouth: 0.0472, wall: 0.0028 };
/** See kurve.ts. */
const STEER = 0.85;
const SEGMENTS = 28;
const BEND = 14;

const cy = ROHR.ri + EXIT_LIP;
const rb = ROHR.exit - 0.005;
const zAxis = v3(0, 0, 1);
const frame = (x: number, y: number, tx: number, ty: number, ri: number) => {
  const t = v3(tx, ty, 0);
  return { p: v3(x, y, 0), t, n: cross(zAxis, t), ri, ro: ri + ROHR.wall };
};
export const ROHR_FRAMES = [
  frame(0, ROHR.inlet - ENTRY_DROP, 0, -1, ROHR.mouth),
  frame(0, 0.165, 0, -1, 0.0445),
  ...Array.from({ length: BEND + 1 }, (_, i) => {
    const a = (i / BEND) * (Math.PI / 2);
    return frame(rb * (1 - cos(a)), cy + rb * (1 - sin(a)), sin(a), -cos(a), ROHR.ri);
  }),
  frame(ROHR.exit, cy, 1, 0, ROHR.ri),
];
const PIPE = tube(ROHR_FRAMES, SEGMENTS);

export const HOOD_ANGLE = 100;
const hood: Section[] = Array.from({ length: 21 }, (_, i) => {
  const a = ((-HOOD_ANGLE + (2 * HOOD_ANGLE * i) / 20) * Math.PI) / 180;
  const at = (r: number, y: number) => add(scale(v3(cos(a), 0, sin(a)), r), v3(0, y, 0));
  const ri = ROHR.mouth - 0.0006;
  const y0 = ROHR.inlet - ENTRY_DROP;
  return { inner: [at(ri, ROHR.hood), at(ri, y0)], outer: [at(0.05, ROHR.hood), at(0.05, y0)] };
});
const HOOD = sweep(hood);
const box = (x0: number, x1: number, y0: number, y1: number, hz: number): Box => ({ c: [(x0 + x1) / 2, (y0 + y1) / 2, 0], h: [(x1 - x0) / 2, (y1 - y0) / 2, hz] });
const BOUNDS: Box[] = [
  box(-0.05, 0.05, 0.14, ROHR.hood, 0.05), box(-0.045, 0.06, 0.095, 0.14, 0.045), box(-0.045, 0, 0.036, 0.095, 0.045), box(0, ROHR.exit, 0, 0.1, 0.045),
];

registerPart({
  id: 'rohr', name: 'Rohrbogen', blurb: 'Oben hinein, vorne hinaus: macht aus Fallen Rollen.', category: 'bahn', yawStep: 45, floating: true,
  bounds: () => BOUNDS,
  build(b) {
    addMesh(b, PIPE, { material: 'metall', friction: 0.5 });
    // Slippery: a fast ball would otherwise use its spin to climb over the hood.
    const slick = b.R.ColliderDesc.trimesh(HOOD.vertices, HOOD.indices, b.R.TriMeshFlags.FIX_INTERNAL_EDGES)
      .setFrictionCombineRule(b.R.CoefficientCombineRule.Min).setRestitutionCombineRule(b.R.CoefficientCombineRule.Multiply);
    b.collider(b.root, slick, { material: 'metall', friction: 0, restitution: 0.1 });
    const side = b.dirToWorld([0, 0, 1]);
    const fwd = b.dirToWorld([1, 0, 0]);
    const inMouth = (p: V3) => Math.abs(p.x) < 0.05 && Math.abs(p.z) < 0.05 && p.y > ROHR.inlet && p.y < ROHR.hood + 0.02;
    const inside = (p: V3) => p.x > -0.05 && p.x < ROHR.exit && Math.abs(p.z) < 0.04 && p.y > 0 && p.y < ROHR.inlet;
    return {
      /** Same help as in the curve: no swinging from side to side, and the bend turns the motion instead of eating it. */
      tick(dt) {
        // The hood is padded: it takes the speed out of a ball before the impact, which could throw it over the rim.
        eachBallIn(b, inMouth, (ball, p) => {
          const v = dot(ball.rb.linvel(), fwd);
          const room = ROHR.mouth + 0.002 - ball.rb.collider(0).radius() - p.x;
          const limit = Math.max(0, room) * 60;
          if (v > limit) ball.rb.applyImpulse(scale(fwd, (limit - v) * ball.rb.mass()), true);
        });
        eachBallIn(b, inside, (ball, p) => {
          dampSwing(ball, side, dt);
          if (p.x > rb || p.y > cy + rb) return;
          const v = ball.rb.linvel();
          const dx = p.x - rb;
          const dy = p.y - (cy + rb);
          const r = Math.sqrt(dx * dx + dy * dy);
          if (r < 0.04) return;
          // Speed along the bend, positive from the inlet to the exit.
          const x = dot(v, fwd);
          const along = (x * -dy + v.y * dx) / r;
          ball.rb.setLinvel(qRot(qAxis(side, (STEER * along * dt) / r), v), true);
        });
      },
    };
  },
});
