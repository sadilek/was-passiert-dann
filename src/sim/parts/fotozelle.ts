import { registerPart } from '../registry.ts';
import { BEAM_Y } from './laser.ts';
import { KANAL, spec } from './strom.ts';

/** Seconds of uninterrupted light until the cell counts as lit. Losing the beam registers at once. */
export const LATCH = 0.2;

/**
 * Photocell; the sensitive window faces -X, where the beam of a laser with the same yaw comes from.
 * It is wide enough for a beam one grid cell beside the centre.
 * `bei: licht`: on while lit. `bei: schatten`: a light barrier, on while an established beam is interrupted.
 */
registerPart({
  id: 'fotozelle', name: 'Fotozelle', blurb: 'Zeigt sie die Sonne, macht sie aus Licht Strom. Zeigt sie den Mond, aus Schatten.', category: 'licht', yawStep: 45,
  defaultParams: { channel: 'rot', bei: 'licht' },
  cards: [{ id: 'mond', when: { bei: 'schatten' }, text: 'Macht Strom, sobald ihr jemand das Licht wegnimmt. Vorher muss sie es gesehen haben.' }],
  paramSpecs: [KANAL, spec('bei', 'Zeigt', ['licht', 'Sonne'], ['schatten', 'Mond'])],
  bounds: () => [{ c: [0, 0.075, 0], h: [0.03, 0.075, 0.06] }],
  build(b, p) {
    const s = b.part.state;
    s['on'] = false;
    s['hell'] = false;
    const C = b.R.ColliderDesc;
    let lit = false;
    let light = 0;
    let armed = false;
    b.collider(b.root, C.cuboid(0.0275, 0.075, 0.06), { material: 'metall', at: [0.0025, 0.075, 0] });
    b.collider(b.root, C.cuboid(0.0025, 0.035, 0.055), {
      material: 'glas', at: [-0.0275, BEAM_Y, 0], onBeam: () => (lit = true),
    });
    return {
      tick(dt) {
        light = lit ? light + dt : 0;
        lit = false;
        // A beam that is there from the very start needs no warm-up, otherwise magnets would drop their load at t=0.
        const bright = light >= LATCH - 1e-9 || (light > 0 && (s['hell'] === true || b.world.tick <= 1));
        s['hell'] = bright;
        armed ||= bright;
        const on = p['bei'] === 'schatten' ? armed && !bright : bright;
        if (on === s['on']) return;
        s['on'] = on;
        b.emit('click', { pos: b.toWorld([-0.03, BEAM_Y, 0]), strength: 0.3 });
        b.setSignal(on);
      },
    };
  },
});
