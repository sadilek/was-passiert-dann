import { registerPart } from '../registry.ts';
import { KANAL, spec } from './strom.ts';

/**
 * Height of every beam above the base of laser, mirror and photocell. Not 0.1 sharp: blocks, barriers, belts and the
 * rubber ball end at exactly 0.1, and whether a beam grazing their top edge passes would depend on rounding.
 */
export const BEAM_Y = 0.095;

registerPart({
  id: 'laser', name: 'Laser', blurb: 'Schnurgerade, und nichts für Ballons.', category: 'licht', yawStep: 45,
  defaultParams: { channel: 'rot', dauer: true },
  paramSpecs: [KANAL, spec('dauer', 'Strahl', [true, 'immer an'], [false, 'nur bei Strom'])],
  bounds: () => [{ c: [0, 0.07, 0], h: [0.1, 0.07, 0.04] }],
  build(b, p) {
    const s = b.part.state;
    s['on'] = p['dauer'] === true;
    const C = b.R.ColliderDesc;
    b.collider(b.root, C.cuboid(0.09, 0.03, 0.035), { material: 'metall', at: [0, 0.03, 0] });
    b.collider(b.root, C.cuboid(0.1, 0.04, 0.04), { material: 'metall', at: [0, BEAM_Y, 0] });
    const origin = b.toWorld([0.1, BEAM_Y, 0]);
    const dir = b.dirToWorld([1, 0, 0]);
    b.laser({ origin: () => origin, dir: () => dir, active: () => s['on'] === true });
    return {
      onSignal(on) {
        if (!p['dauer']) s['on'] = on;
      },
    };
  },
});
