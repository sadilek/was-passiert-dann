import { add, cos, scale, sin, v3 } from '../math.ts';
import type { V3 } from '../math.ts';
import { registerPart } from '../registry.ts';
import { addMesh, dampSwing, eachBallIn, roundBoxes, sweep } from './bahn.ts';
import type { Section } from './bahn.ts';

/** Funnel. Catches at the rim (y = 0.2, r = 0.15) and drops the ball through the spout at (0, 0, 0). */
export const TRICHTER = { r: 0.146, hole: 0.04, h: 0.2, collar: 0.17, spout: 0.05, wall: 0.004 };
const SEGMENTS = 48;

/** Radius/height pairs from the rim down to the spout. */
export const TRICHTER_INNER: [number, number][] = [
  [TRICHTER.r, TRICHTER.h], [TRICHTER.r - 0.002, TRICHTER.collar], [0.05, 0.062], [0.043, TRICHTER.spout], [TRICHTER.hole, 0.035], [TRICHTER.hole, 0],
];
const OUTER = TRICHTER_INNER.map(([r, y], i): [number, number] => [r + TRICHTER.wall, i === 0 || i === TRICHTER_INNER.length - 1 ? y : y - 0.003]);

const sections: Section[] = Array.from({ length: SEGMENTS }, (_, k) => {
  const a = (2 * Math.PI * k) / SEGMENTS;
  const dir = v3(cos(a), 0, sin(a));
  const at = ([r, y]: [number, number]): V3 => add(scale(dir, r), v3(0, y, 0));
  return { inner: TRICHTER_INNER.map(at), outer: OUTER.map(at) };
});
const MESH = sweep(sections, true);
const BOUNDS = roundBoxes([
  { r: 0.15, y0: 0.15, y1: 0.2 }, { r: 0.135, y0: 0.11, y1: 0.15 }, { r: 0.095, y0: 0.06, y1: 0.11 }, { r: 0.055, y0: 0.045, y1: 0.06 }, { r: 0.045, y0: 0, y1: 0.045 },
]);

registerPart({
  id: 'trichter', name: 'Trichter', blurb: 'Fängt Kugeln und lässt sie genau in der Mitte fallen.', category: 'bahn', yawStep: 360, floating: true,
  bounds: () => BOUNDS,
  build(b) {
    addMesh(b, MESH, { material: 'metall', friction: 0.2 });
    const inSpout = (p: V3) => p.y > -0.02 && p.y < 0.075 && Math.abs(p.x) < TRICHTER.hole && Math.abs(p.z) < TRICHTER.hole;
    // The spout straightens the fall, whatever the ball did in the cone before.
    return { tick: (dt) => eachBallIn(b, inSpout, (ball) => {
      dampSwing(ball, v3(1, 0, 0), dt, 60);
      dampSwing(ball, v3(0, 0, 1), dt, 60);
    }) };
  },
});
