import { registerPart } from '../registry.ts';
import type { ParamValue } from '../types.ts';

/** Building blocks: fixed, with a flat top on which other parts may stand. */
const EDGE = 0.002;

registerPart({
  id: 'klotz', name: 'Holzklotz', blurb: 'Steht fest wie ein Klotz. Obenauf ist Platz.', category: 'bau', yawStep: 45,
  bounds: () => [{ c: [0, 0.05, 0], h: [0.05, 0.05, 0.05] }],
  supports: () => [{ x: 0, z: 0, hx: 0.05, hz: 0.05, y: 0.1 }],
  build(b) {
    b.collider(b.root, b.R.ColliderDesc.roundCuboid(0.05 - EDGE, 0.05 - EDGE, 0.05 - EDGE, EDGE), { material: 'holz', at: [0, 0.05, 0], friction: 0.6 });
  },
});

export const PODEST = { hx: 0.15, hz: 0.1, heights: [0.1, 0.2, 0.3, 0.4] };
const height = (v: ParamValue | undefined) => Number(v);

registerPart({
  id: 'podest', name: 'Podest', blurb: 'Bringt alles auf Höhe, was hoch hinaus will.', category: 'bau', yawStep: 90,
  defaultParams: { hoehe: 0.2 },
  paramSpecs: [{ key: 'hoehe', label: 'Höhe', values: PODEST.heights.map((h) => ({ value: h, label: `${Math.round(h * 100)} cm` })) }],
  bounds: (p) => {
    const h = height(p['hoehe']) / 2;
    return [{ c: [0, h, 0], h: [PODEST.hx, h, PODEST.hz] }];
  },
  supports: (p) => [{ x: 0, z: 0, hx: PODEST.hx, hz: PODEST.hz, y: height(p['hoehe']) }],
  build(b, p) {
    const h = height(p['hoehe']) / 2;
    b.collider(b.root, b.R.ColliderDesc.roundCuboid(PODEST.hx - EDGE, h - EDGE, PODEST.hz - EDGE, EDGE), {
      material: 'holz', at: [0, h, 0], friction: 0.6,
    });
  },
});
