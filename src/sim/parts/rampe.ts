import { asin, v3 } from '../math.ts';
import { registerPart } from '../registry.ts';
import { addMesh, ballSeats, cellBoxes, dropLine, groove, memo, plankTrack, straightTrack, sweep, TRACK_WOOD } from './bahn.ts';

/**
 * Ramp with a rounded entry and run-out. In: (-l/2, h, 0), out: (l/2, 0, 0). The groove is flat enough for the bowling
 * ball (r = 0.09), which rolls between the lips without touching them.
 */
export const RAMPE = { klein: { l: 0.3, h: 0.1 }, gross: { l: 0.5, h: 0.25 } } as const;
export const RAMPE_HALF = 0.06;
const R = 0.095;
const ANGLE = asin(0.048 / R);
export const RAMPE_PROFILE = groove({ r: R, half: RAMPE_HALF, angleL: ANGLE, angleR: ANGLE, lipL: 0.0155, lipR: 0.0155, rimL: 0.008, rimR: 0.008 });

export const rampeGeometry = memo((size) => {
  const { l, h } = RAMPE[size as keyof typeof RAMPE];
  const y = dropLine(l, h);
  const sections = plankTrack((u) => ({ p: v3((u - 0.5) * l, y(u), 0), t: v3(1, 0, 0) }), () => RAMPE_PROFILE, 30, l);
  return {
    l, h, y, sections, mesh: sweep(sections),
    bounds: cellBoxes([{ sections }], RAMPE_HALF),
  };
});

registerPart({
  id: 'rampe', name: 'Rampe', blurb: 'Bringt Kugeln in Schwung.', category: 'bahn', yawStep: 45, floating: true,
  defaultParams: { groesse: 'gross' },
  paramSpecs: [{ key: 'groesse', label: 'Größe', values: [{ value: 'klein', label: 'Klein' }, { value: 'gross', label: 'Groß' }] }],
  bounds: (p) => rampeGeometry(p['groesse'] as string).bounds,
  supports: (p) => {
    const g = rampeGeometry(p['groesse'] as string);
    return ballSeats(g.l, (x) => g.y(x / g.l + 0.5));
  },
  build(b, p) {
    const g = rampeGeometry(p['groesse'] as string);
    addMesh(b, g.mesh, TRACK_WOOD);
    return straightTrack(b, g.l, RAMPE_HALF, (x) => g.y(x / g.l + 0.5));
  },
});
