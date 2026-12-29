import { qAxis } from '../math.ts';
import { registerPart } from '../registry.ts';
import type { ContactInfo } from '../types.ts';
import { AUSGANG, isHit, KANAL, spec, spinner, X, Z } from './strom.ts';

/**
 * Alarm clock: a pulse on `channel` or a knock starts it once, after `sekunden` it rings and switches `ausgang` on for good.
 * The dial faces +Z (the camera) and shows the remaining seconds: 0 to 10, one turn of the hand is ten seconds.
 */
const RING = 3;

registerPart({
  id: 'wecker', name: 'Wecker', blurb: 'Zählt herunter, klingelt und schaltet dann den nächsten Stromkreis.', category: 'strom', yawStep: 45,
  defaultParams: { channel: 'rot', ausgang: 'blau', sekunden: 5 },
  paramSpecs: [KANAL, AUSGANG, spec('sekunden', 'Zeit', [2, '2 Sekunden'], [5, '5 Sekunden'], [10, '10 Sekunden'])],
  bounds: () => [
    { c: [0, 0.075, 0], h: [0.07, 0.075, 0.035] },
    { c: [0, 0.168, 0], h: [0.06, 0.018, 0.025] },
  ],
  build(b, p) {
    const s = b.part.state;
    const total = Math.round((p['sekunden'] as number) * 240);
    let left = total;
    let ringing = 0;
    Object.assign(s, { running: false, rest: p['sekunden'], done: false, klingelt: false });
    const start = () => {
      if (s['running'] || s['done']) return;
      s['running'] = true;
      b.emit('click', { strength: 0.4 });
    };
    const onContact = (c: ContactInfo) => {
      if (isHit(c)) start();
    };
    const C = b.R.ColliderDesc;
    b.collider(b.root, C.cylinder(0.034, 0.07), { material: 'metall', at: [0, 0.08, 0], rot: qAxis(X, Math.PI / 2), onContact });
    for (const x of [-1, 1]) {
      b.collider(b.root, C.cuboid(0.01, 0.0125, 0.02), { material: 'metall', at: [x * 0.04, 0.0125, 0], onContact });
      b.collider(b.root, C.ball(0.025), { material: 'metall', at: [x * 0.034, 0.155, 0], onContact });
    }
    const turn = (rest: number) => -rest / 10;
    const hand = spinner(b, 'zeiger', [0, 0.08, 0.03], Z, turn(p['sekunden'] as number));
    return {
      onSignal(on) {
        if (on) start();
      },
      tick(dt) {
        if (s['running']) {
          left--;
          s['rest'] = left / 240;
          hand(turn(left / 240));
          if (left > 0) return;
          Object.assign(s, { running: false, done: true, klingelt: true });
          ringing = RING;
          b.emit('ring', { pos: b.toWorld([0, 0.16, 0]) });
          b.noise(RING);
          b.emit('done');
          b.setSignal(true, p['ausgang'] as string);
        } else if (ringing > 0) {
          ringing -= dt;
          s['klingelt'] = ringing > 0;
        }
      },
    };
  },
});
