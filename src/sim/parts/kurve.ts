import { asin, cos, deg, len, norm, qAxis, qRot, sin, v3 } from '../math.ts';
import type { V3 } from '../math.ts';
import { registerPart } from '../registry.ts';
import {
  addMesh, cellBoxes, dampSwing, eachBallIn, ENTRY_DROP, EXIT_LIP, GROOVE, groove, LIP, memo, plankTrack, RAIL_HALF, smoothstep, sweep, TRACK_WOOD,
} from './bahn.ts';

/** Quarter turn. In: (-0.15, 0.05, 0) heading +X, out: (0, 0, ∓0.15) heading -Z (links) or +Z (rechts). */
export const KURVE = { r: 0.15, h: 0.05, wall: 0.05 };
const FLANK = asin(0.04 / GROOVE);
const OUTER = deg(68);
/**
 * Share of the turning that the part does itself by rotating the ball's motion (spin included) along with the track. The
 * rest is left to the wall, so fast balls still lean outwards. Pure contact would cost half of the ball's energy: the
 * solver treats every tick in a bend as a small inelastic impact.
 */
const STEER = 0.85;

export const kurveGeometry = memo((richtung) => {
  const k = richtung === 'links' ? 1 : -1;
  const y = (u: number) => KURVE.h - ENTRY_DROP - (KURVE.h - ENTRY_DROP - EXIT_LIP) * u;
  const sections = plankTrack(
    (u) => {
      const a = (u * Math.PI) / 2;
      return {
        p: v3(-KURVE.r + KURVE.r * sin(a), y(u), -k * KURVE.r * (1 - cos(a))),
        t: v3(cos(a), 0, -k * sin(a)),
      };
    },
    (u) => {
      // The outer wall rises out of the plain rail profile and sinks back to it, so both ends match a rail.
      const w = smoothstep(Math.min(u / 0.2, (1 - u) / 0.1));
      const out = { angle: FLANK + (OUTER - FLANK) * w, lip: LIP + (KURVE.wall - LIP) * w, rim: 0.006 - 0.005 * w };
      const flat = { angle: FLANK, lip: LIP, rim: 0.006 };
      const [l, r] = k > 0 ? [flat, out] : [out, flat];
      return groove({ r: GROOVE, half: RAIL_HALF, angleL: l.angle, angleR: r.angle, lipL: l.lip, lipR: r.lip, rimL: l.rim, rimR: r.rim, steps: 6 });
    },
    24, (KURVE.r * Math.PI) / 2,
  );
  return { sections, mesh: sweep(sections), bounds: cellBoxes([{ sections }]), centre: [-KURVE.r, 0, -k * KURVE.r] as [number, number, number] };
});

registerPart({
  id: 'kurve', name: 'Kurve', blurb: 'Lenkt Kugeln um die Ecke.', category: 'bahn', yawStep: 90, floating: true,
  defaultParams: { richtung: 'links' },
  paramSpecs: [{ key: 'richtung', label: 'Richtung', values: [{ value: 'links', label: 'Nach links' }, { value: 'rechts', label: 'Nach rechts' }] }],
  bounds: (p) => kurveGeometry(p['richtung'] as string).bounds,
  build(b, p) {
    const g = kurveGeometry(p['richtung'] as string);
    addMesh(b, g.mesh, TRACK_WOOD);
    const k = p['richtung'] === 'links' ? 1 : -1;
    const centre = b.toWorld(g.centre);
    const inLane = (q: V3) => {
      const dx = q.x + KURVE.r;
      const dz = q.z + k * KURVE.r;
      const r = Math.sqrt(dx * dx + dz * dz);
      return dx > 0 && dz * k > 0 && Math.abs(r - KURVE.r) < RAIL_HALF && q.y > 0 && q.y < 0.15;
    };
    return {
      tick: (dt) => eachBallIn(b, inLane, (ball) => {
        const at = ball.rb.translation();
        const d = v3(at.x - centre.x, 0, at.z - centre.z);
        const out = norm(d);
        dampSwing(ball, out, dt);
        const v = ball.rb.linvel();
        // Counter-clockwise around +Y is positive (links); the tangent in that sense is y × out.
        const along = v.x * out.z - v.z * out.x;
        const turn = qAxis(v3(0, 1, 0), (STEER * along * dt) / len(d));
        ball.rb.setLinvel(qRot(turn, v), true);
        ball.rb.setAngvel(qRot(turn, ball.rb.angvel()), true);
      }),
    };
  },
});
