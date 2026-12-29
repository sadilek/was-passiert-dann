import { clamp, cos, deg, qAxis, qMul, sin, sq, v3 } from '../math.ts';
import { registerPart } from '../registry.ts';
import type { Box, SupportRect } from '../types.ts';
import {
  addMesh, ballSeats, cellBoxes, dampSwing, eachBallIn, ENTRY_DROP, EXIT_LIP, LIP, PLANK, plankTrack, RAIL_HALF, smoothstep, sweep, TRACK_WOOD,
} from './bahn.ts';
import type { Section } from './bahn.ts';
import { RAIL_PROFILE } from './schiene.ts';
import { KANAL, spec } from './strom.ts';

/**
 * Drawbridge with the joints of a straight rail: in (-0.15, 0.05, 0), out (0.15, 0, 0). The first 9 cm are fixed, there the
 * first ball waits; behind them hangs the leaf. Raised, its running side is the barrier: it swings away from the ball when it
 * comes down and pushes nothing. `tip` leaves room for the end of the leaf, which moves forward a little when it rises.
 */
export const BRUECKE = { l: 0.3, h: 0.05, hinge: -0.06, tip: 0.147, raised: 85, swing: 0.5 };
/**
 * A mast on either side of the hinge, as on a Dutch drawbridge. On each turns a balance beam, parallel to the leaf: a chain of
 * fixed length, always upright, hangs from its front end, `arm` before the axle, and holds the leaf; `tail` behind the axle
 * sits a counterweight. Nothing may cross the middle: a ball that the leaf lifts rolls down it, between the masts. Only the
 * front ends are joined, they always stay above the leaf.
 */
export const PORTAL = { y: 0.215, z: 0.063, post: 0.0045, arm: 0.09, tail: 0.055, beamZ: 0.0557, weight: 0.011, weightZ: 0.0495 };
/** Gearbox with the cable gland on the side of the fixed piece, towards -Z. */
const GEAR = { x: -0.117, y: 0.033, hx: 0.017, hy: 0.013, hz: 0.0075 };

const lineY = (x: number): number => BRUECKE.h - ENTRY_DROP - (BRUECKE.h - ENTRY_DROP - EXIT_LIP) * (x / BRUECKE.l + 0.5);
export const HINGE_Y = lineY(BRUECKE.hinge);
const t = v3(1, 0, 0);

const FIXED = plankTrack((u) => {
  const x = -BRUECKE.l / 2 + u * (BRUECKE.hinge + BRUECKE.l / 2);
  return { p: v3(x, lineY(x), 0), t };
}, () => RAIL_PROFILE, 1, BRUECKE.hinge + BRUECKE.l / 2);

/**
 * The lowered leaf in part space. It starts half a millimetre lower than the fixed piece ends, as at every joint. Its walls
 * start later than its floor, by their height, or they would swing into the walls of the fixed piece.
 */
const LEAF: Section[] = [0, 0.03, BRUECKE.tip - BRUECKE.hinge].map((s, i) => {
  const x = BRUECKE.hinge + s;
  const y = lineY(x) - 0.0005 * (1 - i / 2);
  const under = Math.max(-y, -PLANK);
  const at = ([o, h]: [number, number]) => {
    const up = Number.isNaN(h) ? under : h;
    return v3(x + (i ? 0 : Math.max(0, up)), y + up, o);
  };
  return { inner: RAIL_PROFILE.inner.map(at), outer: RAIL_PROFILE.outer.map(at) };
});
const MESHES = {
  fixed: sweep(FIXED),
  leaf: sweep(LEAF.map((s) => {
    const own = (l: Section['inner']) => l.map((p) => v3(p.x - BRUECKE.hinge, p.y - HINGE_Y, p.z));
    return { inner: own(s.inner), outer: own(s.outer) };
  })),
};

const REACH = Math.sqrt(sq(BRUECKE.tip - BRUECKE.hinge) + sq(LIP));
const WIDE = PORTAL.z + PORTAL.post;
const box = (x0: number, x1: number, y0: number, y1: number, z: number): Box => ({ c: [(x0 + x1) / 2, (y0 + y1) / 2, 0], h: [(x1 - x0) / 2, (y1 - y0) / 2, z] });
/** Everything that the leaf and the beam pass on their way counts as taken. */
const BOUNDS: Box[] = [
  ...cellBoxes([{ sections: FIXED }], RAIL_HALF),
  ...[-0.05, 0, 0.05, 0.1].map((x) => box(x, x + 0.05, Math.max(0, lineY(x + 0.05) - PLANK), HINGE_Y + Math.sqrt(sq(REACH) - sq(Math.max(0, x - BRUECKE.hinge))), RAIL_HALF)),
  box(BRUECKE.hinge - PORTAL.tail - 0.013, BRUECKE.hinge + PORTAL.arm + 0.005, PORTAL.y - PORTAL.tail - 0.012, PORTAL.y + PORTAL.arm + 0.005, PORTAL.beamZ + 0.003),
  box(-0.08, -0.05, 0.01, PORTAL.y + 0.02, WIDE),
  { c: [GEAR.x, GEAR.y, -0.05 - GEAR.hz], h: [GEAR.hx, GEAR.hy, GEAR.hz] },
];
/** A bowling ball does not fit between the masts. */
const seats = ballSeats(BRUECKE.l, lineY).map((s) => ({ ...s, room: PORTAL.z - 0.01 }));
const SEATS: Record<string, SupportRect[]> = { oben: seats.filter((s) => s.x < BRUECKE.hinge - 0.03), unten: seats };

registerPart({
  id: 'klappbruecke', name: 'Klappbrücke', blurb: 'Steht sie oben, wird gewartet. Das gilt auch für Eilige.', category: 'bahn', yawStep: 90, floating: true, etappe: 7,
  defaultParams: { channel: 'rot', ruhe: 'oben' },
  paramSpecs: [KANAL, spec('ruhe', 'Ohne Strom', ['oben', 'hochgeklappt'], ['unten', 'heruntergelassen'])],
  bounds: () => BOUNDS,
  supports: (p) => SEATS[p['ruhe'] as string] ?? [],
  build(b, p) {
    const s = b.part.state;
    const up = p['ruhe'] !== 'unten';
    /** 0 = down, 1 = up, in time; the angle follows with a soft start and end. */
    let way = up ? 1 : 0;
    let goal = way;
    const angle = () => BRUECKE.raised * smoothstep(way);
    const show = () => {
      s['winkel'] = angle();
      s['offen'] = way === 1;
      s['unten'] = way === 0;
    };
    show();
    const C = b.R.ColliderDesc;
    const pose = () => qAxis(v3(0, 0, 1), deg(angle()));
    addMesh(b, MESHES.fixed, TRACK_WOOD);
    const leaf = b.body('klappe', { kind: 'kinematic', at: [BRUECKE.hinge, HINGE_Y, 0], rot: pose() });
    addMesh(b, MESHES.leaf, TRACK_WOOD, leaf);
    for (const z of [-PORTAL.z, PORTAL.z]) {
      b.collider(b.root, C.cuboid(0.006, PORTAL.y / 2, PORTAL.post), { material: 'holz', at: [BRUECKE.hinge, PORTAL.y / 2 + 0.01, z] });
    }
    b.collider(b.root, C.cuboid(GEAR.hx, GEAR.hy, GEAR.hz), { material: 'metall', at: [GEAR.x, GEAR.y, -0.05 - GEAR.hz] });
    const beam = b.body('balken', { kind: 'kinematic', at: [BRUECKE.hinge, PORTAL.y, 0], rot: pose() });
    for (const z of [-PORTAL.beamZ, PORTAL.beamZ]) {
      b.collider(beam, C.cuboid((PORTAL.arm + PORTAL.tail) / 2, 0.004, 0.002), { material: 'holz', at: [(PORTAL.arm - PORTAL.tail) / 2, 0, z] });
      b.collider(beam, C.cuboid(PORTAL.weight, PORTAL.weight, 0.008), { material: 'metall', at: [-PORTAL.tail, 0, Math.sign(z) * PORTAL.weightZ] });
    }
    b.collider(beam, C.cuboid(0.002, 0.002, PORTAL.beamZ), { material: 'metall', at: [PORTAL.arm, 0, 0] });

    const side = b.dirToWorld([0, 0, 1]);
    const near = (q: { x: number; y: number; z: number }) => Math.abs(q.x) < BRUECKE.l / 2 && Math.abs(q.z) < 0.045 && q.y > lineY(q.x) && q.y < 0.35;
    return {
      onSignal(on) {
        goal = up !== on ? 1 : 0;
      },
      tick(dt) {
        const moving = way !== goal;
        eachBallIn(b, near, (ball, q) => {
          // A ball may have fallen asleep while it was waiting.
          if (moving) ball.rb.wakeUp();
          if (q.y < lineY(q.x) + 0.12 && (q.x < BRUECKE.hinge || way < 0.1)) dampSwing(ball, side, dt);
        });
        if (!moving) return;
        way = clamp(way + (Math.sign(goal - way) * dt) / BRUECKE.swing, 0, 1);
        if (Math.abs(way - goal) < 1e-9) way = goal;
        show();
        for (const body of [leaf, beam]) body.rb.setNextKinematicRotation(qMul(b.part.rot, pose()));
        if (way !== goal) return;
        const a = deg(angle());
        const r = BRUECKE.tip - BRUECKE.hinge;
        const fall = lineY(BRUECKE.tip) - HINGE_Y;
        b.emit('custom', {
          pos: b.toWorld([BRUECKE.hinge + r * cos(a) - fall * sin(a), HINGE_Y + r * sin(a) + fall * cos(a), 0]),
          strength: 1, data: { ort: way === 0 ? 'unten' : 'oben' },
        });
      },
    };
  },
});
