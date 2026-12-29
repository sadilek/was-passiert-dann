import { registerPart } from '../registry.ts';
import { KANAL } from './strom.ts';

/** How far it shines on things that need light: 0.35 centre to centre on the same level, with room for 45° parts. */
export const LIGHT_R = 0.37;

/** Goal: lights up while its channel is on. `done` stays true once it has been lit. */
registerPart({
  id: 'lampe', name: 'Glühlampe', blurb: 'Wartet auf eine Erleuchtung.', category: 'ziel', yawStep: 90,
  defaultParams: { channel: 'rot' },
  paramSpecs: [KANAL],
  bounds: () => [
    { c: [0, 0.05, 0], h: [0.06, 0.05, 0.06] },
    { c: [0, 0.2, 0], h: [0.08, 0.1, 0.08] },
  ],
  build(b) {
    const s = b.part.state;
    s['on'] = false;
    s['done'] = false;
    const C = b.R.ColliderDesc;
    b.collider(b.root, C.cylinder(0.02, 0.06), { material: 'holz', at: [0, 0.02, 0] });
    b.collider(b.root, C.cylinder(0.05, 0.022), { material: 'metall', at: [0, 0.09, 0] });
    b.collider(b.root, C.ball(0.08), { material: 'glas', at: [0, 0.22, 0], optics: 'clear' });
    const bulb = b.toWorld([0, 0.22, 0]);
    b.light({ pos: () => bulb, range: LIGHT_R, active: () => s['on'] === true });
    return {
      onSignal(on) {
        s['on'] = on;
        if (!on || s['done']) return;
        s['done'] = true;
        b.emit('done', { pos: b.toWorld([0, 0.22, 0]) });
      },
    };
  },
});
