import { dist, scale } from '../math.ts';
import { registerPart } from '../registry.ts';
import { KANAL, spec } from './strom.ts';

/**
 * Electromagnet on a gallows. The origin is the point on the table right below the pole, the post stands far enough
 * to -Z for a funnel or basket (r ≤ 0.15) below the pole. A steel ball hangs with its base exactly at y = 0.35.
 */
export const MAGNET = { pole: 0.42, range: 0.3, strength: 200, post: -0.2 };

registerPart({
  id: 'magnet', name: 'Elektromagnet', blurb: 'Hält Stahl fest. Bis jemand am Strom dreht.', category: 'strom', yawStep: 45,
  cards: [{ id: 'aus', when: { ruhe: 'aus' }, text: 'Schläft noch. Solange er Strom hat, zieht er Stahl an.' }],
  defaultParams: { channel: 'rot', ruhe: 'an' },
  paramSpecs: [KANAL, spec('ruhe', 'Ohne Signal', ['an', 'hält fest'], ['aus', 'aus'])],
  feet: () => [{ x: 0, z: MAGNET.post }],
  bounds: () => [
    { c: [0, 0.01, MAGNET.post], h: [0.06, 0.01, 0.05] },
    { c: [0, 0.3, MAGNET.post], h: [0.0125, 0.3, 0.0125] },
    { c: [0, 0.585, -0.1], h: [0.0125, 0.015, 0.1125] },
    { c: [0, 0.495, 0], h: [0.036, 0.075, 0.036] },
  ],
  build(b, p) {
    const s = b.part.state;
    const rest = p['ruhe'] === 'an';
    s['on'] = rest;
    s['haelt'] = false;
    const C = b.R.ColliderDesc;
    b.collider(b.root, C.cuboid(0.06, 0.01, 0.05), { material: 'holz', at: [0, 0.01, MAGNET.post] });
    b.collider(b.root, C.cuboid(0.0125, 0.3, 0.0125), { material: 'metall', at: [0, 0.3, MAGNET.post] });
    b.collider(b.root, C.cuboid(0.0125, 0.0125, 0.1125), { material: 'metall', at: [0, 0.585, -0.1] });
    b.collider(b.root, C.cylinder(0.05, 0.008), { material: 'metall', at: [0, 0.54, 0] });
    b.collider(b.root, C.cylinder(0.0375, 0.036), { material: 'stahl', at: [0, MAGNET.pole + 0.0375, 0], restitution: 0, friction: 0.8 });
    const pole = b.toWorld([0, MAGNET.pole, 0]);
    b.magnet({ pos: () => pole, range: MAGNET.range, strength: MAGNET.strength, active: () => s['on'] === true });
    return {
      onSignal(on) {
        const now = rest !== on;
        if (now !== s['on']) b.emit('click', { pos: pole, strength: 0.5 });
        s['on'] = now;
      },
      tick(dt) {
        s['haelt'] = false;
        if (!s['on']) return;
        for (const o of b.world.bodies) {
          if (!o.alive || !o.opts.ferrous || !o.rb.isDynamic()) continue;
          const l = dist(o.rb.translation(), pole);
          if (l > 0.15) continue;
          // Eddy currents: without this a caught ball would orbit the pole instead of sticking to it.
          const k = 1 - 12 * dt;
          o.rb.setLinvel(scale(o.rb.linvel(), k), false);
          o.rb.setAngvel(scale(o.rb.angvel(), k), false);
          if (l < 0.05) s['haelt'] = true;
        }
      },
    };
  },
});
