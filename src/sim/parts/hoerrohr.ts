import { qAxis, v3 } from '../math.ts';
import { registerPart } from '../registry.ts';
import { KANAL, spec } from './strom.ts';

/** Seconds in which `pegel` gets most of the way up and down. */
const RISE = 0.03;
const FALL = 0.2;

/**
 * Ear trumpet on a contact box, open towards −X: drives its channel as long as anything within `weite` is loud, measured along the table
 * from centre to centre. Height, direction and walls do not matter. How long a noise lasts is up to the part that makes
 * it: `BANG` for a stroke or a bang, longer for an alarm clock, to the end for a gramophone.
 * state: on · pegel 0…1, follows `on` smoothly for the membrane and the sound
 */
registerPart({
  id: 'hoerrohr', name: 'Hörrohr', blurb: 'Hört Krach und macht Strom daraus. Flüstern hilft nicht.', category: 'strom', yawStep: 45, etappe: 5,
  // A block is 0.1 wide.
  cards: [
    { id: 'nah', when: { weite: 0.3 }, text: 'Etwas schwerhörig. Hört Krach nur drei Klötze weit und macht Strom daraus.' },
    { id: 'mittel', when: { weite: 0.6 }, text: 'Hört Krach sechs Klötze weit und macht Strom daraus. Knallt es zweimal kurz hintereinander, hört es nur einen Knall.' },
    { id: 'weit', when: { weite: 1 }, text: 'Hat gute Ohren. Hört Krach zehn Klötze weit und macht Strom daraus.' },
  ],
  defaultParams: { channel: 'rot', weite: 0.6 },
  paramSpecs: [KANAL, spec('weite', 'Hört', [0.3, 'nah'], [0.6, 'mittel'], [1, 'weit'])],
  bounds: () => [
    { c: [0, 0.03, 0], h: [0.05, 0.03, 0.04] },
    { c: [-0.01, 0.142, 0], h: [0.06, 0.082, 0.048] },
  ],
  build(b, p) {
    const s = b.part.state;
    s['on'] = false;
    s['pegel'] = 0;
    const C = b.R.ColliderDesc;
    b.collider(b.root, C.cuboid(0.05, 0.03, 0.04), { material: 'holz', at: [0, 0.03, 0] });
    b.collider(b.root, C.cuboid(0.02, 0.026, 0.0085), { material: 'metall', at: [0.028, 0.086, 0] });
    b.collider(b.root, C.cone(0.039, 0.046), { material: 'metall', at: [-0.007, 0.158, 0], rot: qAxis(v3(0, 0, 1), -2.366) });
    return {
      tick(dt) {
        const on = b.world.noiseAt(b.part.pos, p['weite'] as number, b.part);
        const level = s['pegel'] as number;
        const next = level + ((on ? 1 : 0) - level) * (dt / (on ? RISE : FALL));
        s['pegel'] = next < 1e-3 ? 0 : next;
        if (on === s['on']) return;
        s['on'] = on;
        b.setSignal(on);
      },
    };
  },
});
