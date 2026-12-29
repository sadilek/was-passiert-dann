import { registerPart } from '../registry.ts';
import type { Ignitable } from '../types.ts';
import { douse, HEAT_R, IGNITE_R, IGNITE_TIME } from './_feuer.ts';
import { heatedByCord, tiesOf } from './_knoten.ts';
import { STRIKE_MASS, STRIKE_SPEED } from './mechanik.ts';

export const MATCH_TIME = 6;

/**
 * Matchbox screwed to the table with one match sticking out at +X. A knock from any side strikes it, by the
 * same rule as the strike plates of the mechanics family.
 * Once the head is wet, a knock no longer strikes it. state: lit · burnt · rest seconds left · nass
 */
registerPart({
  id: 'streichholz', name: 'Streichholzschachtel', blurb: 'Ein kräftiger Schubs genügt, und es zischt.',
  category: 'feuer', yawStep: 45,
  bounds: () => [
    { c: [0, 0.02, 0], h: [0.06, 0.02, 0.03] },
    { c: [0.075, 0.02, 0], h: [0.015, 0.006, 0.006] },
  ],
  build(b) {
    const C = b.R.ColliderDesc;
    const st = b.part.state;
    st['lit'] = false;
    st['burnt'] = false;
    st['rest'] = MATCH_TIME;
    st['nass'] = false;
    const head = b.toWorld([0.1, 0.02, 0]);
    const strike = () => {
      if (st['lit'] || st['burnt'] || st['nass']) return;
      st['lit'] = true;
      b.emit('ignite', { pos: head });
    };
    b.collider(b.root, C.cuboid(0.06, 0.02, 0.03), {
      material: 'papier', at: [0, 0.02, 0],
      onContact: (c) => {
        const rb = c.other.body.rb;
        if (c.started && c.speed >= STRIKE_SPEED && (!rb.isDynamic() || rb.mass() >= STRIKE_MASS)) strike();
      },
    });
    b.collider(b.root, C.cuboid(0.015, 0.004, 0.004), { material: 'holz', at: [0.075, 0.02, 0] });
    b.heat({ pos: () => head, radius: HEAT_R, active: () => st['lit'] === true });
    const tip: Ignitable = b.ignitable({
      pos: () => head, radius: IGNITE_R, time: IGNITE_TIME, tie: true, active: () => !st['lit'] && !st['burnt'], onIgnite: strike,
      accepts: (h) => !tiesOf(b.world).cords.has(h.part) || heatedByCord(b.world, tip, h),
    });
    b.wettable({ pos: () => head, onWet: () => douse(b, head) });
    return {
      tick(dt) {
        if (!st['lit']) return;
        st['rest'] = Math.max(0, (st['rest'] as number) - dt);
        if (st['rest'] > 0) return;
        st['lit'] = false;
        st['burnt'] = true;
        b.emit('extinguish', { pos: head });
      },
    };
  },
});
