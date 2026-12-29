import { asin, v3 } from '../math.ts';
import { registerPart } from '../registry.ts';
import {
  addMesh, ballSeats, cellBoxes, ENTRY_DROP, EXIT_LIP, GROOVE, groove, LIP, plankTrack, RAIL_HALF, straightTrack, sweep, TRACK_WOOD,
} from './bahn.ts';

/** Straight wooden rail with a rounded groove. In: (-0.15, 0.05, 0), out: (0.15, 0, 0). */
export const SCHIENE = { l: 0.3, h: 0.05 };
const lineY = (x: number) => SCHIENE.h - ENTRY_DROP - (SCHIENE.h - ENTRY_DROP - EXIT_LIP) * (x / SCHIENE.l + 0.5);
const ANGLE = asin(0.04 / GROOVE);
export const RAIL_PROFILE = groove({ r: GROOVE, half: RAIL_HALF, angleL: ANGLE, angleR: ANGLE, lipL: LIP, lipR: LIP });
const SECTIONS = plankTrack(
  (u) => {
    const x = (u - 0.5) * SCHIENE.l;
    return { p: v3(x, lineY(x), 0), t: v3(1, 0, 0) };
  },
  () => RAIL_PROFILE, 1, SCHIENE.l,
);
const MESH = sweep(SECTIONS);
const BOUNDS = cellBoxes([{ sections: SECTIONS }], RAIL_HALF);

registerPart({
  id: 'schiene', name: 'Schiene', blurb: 'Führt Kugeln geradeaus und sanft bergab.', category: 'bahn', yawStep: 90, floating: true,
  bounds: () => BOUNDS,
  supports: () => ballSeats(SCHIENE.l, lineY),
  build(b) {
    addMesh(b, MESH, TRACK_WOOD);
    return straightTrack(b, SCHIENE.l, 0.045, lineY);
  },
});
