import { qAxis } from '../math.ts';
import { registerPart } from '../registry.ts';
import { approach, KANAL, spinner, X } from './strom.ts';

/** Goal: a pulse starts the record, then it keeps playing. The horn opens towards +Z (the camera). `phase` = revolutions of the record. */
const RPS = 78 / 60;

registerPart({
  id: 'grammophon', name: 'Grammophon', blurb: 'Mit etwas Strom fängt es sofort an zu singen.', category: 'ziel', yawStep: 45,
  defaultParams: { channel: 'rot' },
  paramSpecs: [KANAL],
  bounds: () => [
    { c: [0, 0.075, 0], h: [0.15, 0.075, 0.15] },
    { c: [0, 0.3, 0], h: [0.12, 0.15, 0.15] },
  ],
  build(b) {
    const s = b.part.state;
    s['done'] = false;
    s['tempo'] = 0;
    s['phase'] = 0;
    const C = b.R.ColliderDesc;
    b.collider(b.root, C.cuboid(0.15, 0.07, 0.15), { material: 'holz', at: [0, 0.07, 0] });
    b.collider(b.root, C.cylinder(0.004, 0.125), { material: 'metall', at: [0, 0.144, 0.01] });
    b.collider(b.root, C.cylinder(0.07, 0.012), { material: 'metall', at: [0, 0.21, -0.135] });
    b.collider(b.root, C.cone(0.11, 0.115), { material: 'metall', at: [0, 0.3, 0], rot: qAxis(X, -Math.PI / 2 - 0.26) });
    const turn = spinner(b, 'platte', [0, 0.148, 0.01], { x: 0, y: 1, z: 0 });
    return {
      onSignal(on) {
        if (!on || s['done']) return;
        s['done'] = true;
        b.emit('done', { pos: b.toWorld([0, 0.32, 0]) });
        b.noise(Infinity);
      },
      tick(dt) {
        if (!s['done']) return;
        s['tempo'] = approach(s['tempo'] as number, 1, dt / 0.8);
        s['phase'] = (s['phase'] as number) + RPS * (s['tempo'] as number) * dt;
        turn(-(s['phase'] as number));
      },
    };
  },
});
