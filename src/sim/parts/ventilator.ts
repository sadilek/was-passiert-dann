import { qAxis } from '../math.ts';
import { registerPart } from '../registry.ts';
import { approach, KANAL, spinner, X, Z } from './strom.ts';

/** Table fan. The jet starts at the grille, covers everything from the table top to 0.39 m and fades over 1.2 m. */
export const FAN = { speed: 9, length: 1.2, radius: 0.21, axis: 0.18, front: 0.06, maxMass: 1, up: 0.4, down: 0.8 };

registerPart({
  id: 'ventilator', name: 'Ventilator', blurb: 'Pustet Leichtes vor sich her. Schweres lässt ihn kalt.', category: 'luft', yawStep: 45,
  defaultParams: { channel: 'rot' },
  paramSpecs: [KANAL],
  bounds: () => [
    { c: [0, 0.03, 0], h: [0.07, 0.03, 0.07] },
    { c: [0.005, 0.18, 0], h: [0.045, 0.12, 0.12] },
  ],
  build(b) {
    const s = b.part.state;
    s['on'] = false;
    s['spin'] = 0;
    s['phase'] = 0;
    const C = b.R.ColliderDesc;
    b.collider(b.root, C.cylinder(0.0125, 0.07), { material: 'metall', at: [0, 0.0125, 0] });
    b.collider(b.root, C.cylinder(0.03, 0.015), { material: 'metall', at: [-0.01, 0.055, 0] });
    b.collider(b.root, C.cylinder(0.04, 0.12), { material: 'metall', at: [0.005, FAN.axis, 0], rot: qAxis(Z, Math.PI / 2) });
    const turn = spinner(b, 'rotor', [0.015, FAN.axis, 0], X);
    const origin = b.toWorld([FAN.front, FAN.axis, 0]);
    const dir = b.dirToWorld([1, 0, 0]);
    const wind = b.wind({
      origin: () => origin, dir: () => dir, length: FAN.length, radius: FAN.radius, speed: 0, maxMass: FAN.maxMass,
      active: () => (s['spin'] as number) > 0.05,
    });
    return {
      onSignal(on) {
        s['on'] = on;
      },
      tick(dt) {
        const spin = approach(s['spin'] as number, s['on'] ? 1 : 0, dt / (s['on'] ? FAN.up : FAN.down));
        s['spin'] = spin;
        wind.speed = FAN.speed * spin;
        if (spin > 0) {
          s['phase'] = (s['phase'] as number) + 9 * spin * dt;
          turn(s['phase'] as number);
        }
      },
    };
  },
});
