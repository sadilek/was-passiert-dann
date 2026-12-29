import { registerPart } from '../registry.ts';
import type { ContactInfo } from '../types.ts';
import { isHit, KANAL } from './strom.ts';

/** Goal: tin robot, wakes up on a pulse or a knock. Faces +Z (the camera). `wach` = seconds since then, for the animation. */
registerPart({
  id: 'roboter', name: 'Blechroboter', blurb: 'Schläft. Strom oder ein Schubs hilft.', category: 'ziel', yawStep: 45,
  defaultParams: { channel: 'rot' },
  paramSpecs: [KANAL],
  bounds: () => [{ c: [0, 0.15, 0], h: [0.08, 0.15, 0.05] }],
  build(b) {
    const s = b.part.state;
    s['done'] = false;
    s['wach'] = 0;
    const wake = () => {
      if (s['done']) return;
      s['done'] = true;
      b.emit('done', { pos: b.toWorld([0, 0.25, 0]) });
    };
    const onContact = (c: ContactInfo) => {
      if (isHit(c)) wake();
    };
    const C = b.R.ColliderDesc;
    for (const x of [-1, 1]) {
      b.collider(b.root, C.cuboid(0.022, 0.04, 0.045), { material: 'metall', at: [x * 0.032, 0.04, 0], onContact });
      b.collider(b.root, C.cuboid(0.01, 0.05, 0.015), { material: 'metall', at: [x * 0.07, 0.14, 0], onContact });
    }
    b.collider(b.root, C.cuboid(0.06, 0.06, 0.045), { material: 'metall', at: [0, 0.14, 0], onContact });
    b.collider(b.root, C.cuboid(0.045, 0.05, 0.035), { material: 'metall', at: [0, 0.25, 0], onContact });
    return {
      onSignal(on) {
        if (on) wake();
      },
      tick(dt) {
        if (s['done']) s['wach'] = (s['wach'] as number) + dt;
      },
    };
  },
});
