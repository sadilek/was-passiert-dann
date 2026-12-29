import { cos, deg, qAxis, sin, v3 } from '../math.ts';
import { registerPart } from '../registry.ts';
import type { Box, PartBuilder } from '../types.ts';

/**
 * Dominoes. A stone falls along its local ±X. Mass of a stone: 0.131 kg (Rapier weighs a round
 * cuboid without its rounded edge). They start awake: bodies created asleep are woken
 * by Rapier in the first step without contacts, sink 5 mm into the table and hop.
 */
export const DOMINO = { h: 0.12, w: 0.06, d: 0.018 };
const R = 0.001;

function stone(b: PartBuilder, name: string, x: number, z: number, yaw: number): void {
  const { h, w, d } = DOMINO;
  const body = b.body(name, { at: [x, h / 2, z], rot: qAxis(v3(0, 1, 0), deg(yaw)), gustArea: [h * w, d * w, h * d] });
  b.collider(body, b.R.ColliderDesc.roundCuboid(DOMINO.d / 2 - R, DOMINO.h / 2 - R, DOMINO.w / 2 - R, R), {
    material: 'plastik', density: 1200, friction: 0.35, restitution: 0.1,
  });
}

registerPart({
  id: 'domino', name: 'Dominostein', blurb: 'Einer fällt, alle fallen.', category: 'mechanik', yawStep: 45, loose: true,
  bounds: () => [{ c: [0, DOMINO.h / 2, 0], h: [DOMINO.d / 2, DOMINO.h / 2, DOMINO.w / 2] }],
  build: (b) => stone(b, 'stein1', 0, 0, 0),
});

/** Five stones, 6 cm apart, so that rows placed 0.3 m apart continue without a seam. */
const ROW = [-0.12, -0.06, 0, 0.06, 0.12];

registerPart({
  id: 'dominoreihe', name: 'Dominoreihe', blurb: 'Fünf Steine in Reih und Glied. Fallen gern gemeinsam.',
  category: 'mechanik', yawStep: 45, loose: 'reihe',
  bounds: () => ROW.map((x) => ({ c: [x, DOMINO.h / 2, 0], h: [DOMINO.d / 2, DOMINO.h / 2, DOMINO.w / 2] })),
  build: (b) => ROW.forEach((x, i) => stone(b, `stein${i + 1}`, x, 0, 0)),
});

/** Quarter circle from the middle of the -X edge of a 0.3 m tile to the middle of a side edge. */
export const CURVE = { r: 0.15, n: 6 };

/** Pose of stone i. side = -1: left (towards -Z), +1: right (towards +Z). */
export function curveStone(i: number, side: number): { x: number; z: number; yaw: number } {
  const a = ((i + 0.5) / CURVE.n) * 90;
  return {
    x: -CURVE.r + CURVE.r * sin(deg(a)), z: side * (CURVE.r - CURVE.r * cos(deg(a))), yaw: -side * a,
  };
}

registerPart({
  id: 'dominokurve', name: 'Dominokurve', blurb: 'Sechs Steine, die um die Ecke denken.', category: 'mechanik', yawStep: 45, loose: 'reihe',
  defaultParams: { richtung: 'links' },
  paramSpecs: [{
    key: 'richtung', label: 'Richtung', values: [{ value: 'links', label: 'Links' }, { value: 'rechts', label: 'Rechts' }],
  }],
  feet: (p) => Array.from({ length: CURVE.n }, (_, i) => curveStone(i, p['richtung'] === 'rechts' ? 1 : -1)),
  bounds: (p) => Array.from({ length: CURVE.n }, (_, i): Box => {
    const s = curveStone(i, p['richtung'] === 'rechts' ? 1 : -1);
    const c = Math.abs(cos(deg(s.yaw)));
    const n = Math.abs(sin(deg(s.yaw)));
    return {
      c: [s.x, DOMINO.h / 2, s.z],
      h: [(c * DOMINO.d + n * DOMINO.w) / 2, DOMINO.h / 2, (n * DOMINO.d + c * DOMINO.w) / 2],
    };
  }),
  build(b, p) {
    for (let i = 0; i < CURVE.n; i++) {
      const s = curveStone(i, p['richtung'] === 'rechts' ? 1 : -1);
      stone(b, `stein${i + 1}`, s.x, s.z, s.yaw);
    }
  },
});

/** 2.25 kg (oak with a lead core). Dominoes never tip it; a steel ball from any ramp, a glove or a hammer does. */
export const GIANT = { h: 0.3, w: 0.15, d: 0.05 };

registerPart({
  id: 'dominoriese', name: 'Riesendomino', blurb: 'Schwer zu überzeugen. Dann aber richtig.', category: 'mechanik', yawStep: 45, loose: true,
  bounds: () => [{ c: [0, GIANT.h / 2, 0], h: [GIANT.d / 2, GIANT.h / 2, GIANT.w / 2] }],
  build(b) {
    const r = 0.003;
    const body = b.body('stein1', { at: [0, GIANT.h / 2, 0] });
    b.collider(body, b.R.ColliderDesc.roundCuboid(GIANT.d / 2 - r, GIANT.h / 2 - r, GIANT.w / 2 - r, r), {
      material: 'holz', density: 1000, friction: 0.5, restitution: 0.1,
    });
  },
});
