import { BANG } from '../constants.ts';
import { registerPart } from '../registry.ts';

/**
 * Goal: brass desk bell. Rings when anything touches the dome with at least 0.12 m/s. The dome overhangs its foot, so a
 * marble rolling on the table meets brass first, not wood.
 * state: done · hits
 */
export const BELL = { r: 0.06, h: 0.1, ringSpeed: 0.12, pause: 0.08 };

registerPart({
  id: 'glocke', name: 'Glocke', blurb: 'Ein Treffer, und sie läutet.', category: 'ziel', yawStep: 90,
  bounds: () => [{ c: [0, BELL.h / 2, 0], h: [BELL.r, BELL.h / 2, BELL.r] }],
  build(b) {
    const s = b.part.state;
    s['done'] = false;
    s['hits'] = 0;
    let last = -1;
    const C = b.R.ColliderDesc;
    b.collider(b.root, C.cylinder(0.006, 0.045), { material: 'holz', at: [0, 0.006, 0] });
    const onContact = (c: { started: boolean; speed: number; pos: { x: number; y: number; z: number } }) => {
      if (!c.started || c.speed < BELL.ringSpeed || (last >= 0 && b.world.time - last < BELL.pause)) return;
      last = b.world.time;
      s['hits'] = (s['hits'] as number) + 1;
      b.emit('ring', { pos: c.pos, strength: c.speed });
      b.noise(BANG);
      if (!s['done']) {
        s['done'] = true;
        b.emit('done', { pos: c.pos });
      }
    };
    // Dome: upright cylinder rim plus a sphere on top.
    b.collider(b.root, C.roundCylinder(0.011, 0.052, 0.008), { material: 'metall', at: [0, 0.035, 0], onContact });
    b.collider(b.root, C.ball(0.055), { material: 'metall', at: [0, 0.034, 0], onContact });
    b.collider(b.root, C.cylinder(0.006, 0.01), { material: 'metall', at: [0, 0.094, 0], onContact });
  },
});
