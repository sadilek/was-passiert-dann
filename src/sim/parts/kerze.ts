import { registerPart } from '../registry.ts';
import type { Ignitable } from '../types.ts';
import { CORD_Y, douse, GHOST, HEAT_R_ROUND, IGNITE_R, IGNITE_R_ROUND, IGNITE_TIME } from './_feuer.ts';
import { heatedByCord, tiesOf } from './_knoten.ts';
import { BEAM_Y } from './laser.ts';

/**
 * The wick stands exactly in the way of a beam and the wax ends a centimetre below it, so a laser on the same level
 * visibly lights the wick. `flameY`: where the flame is hottest, near its tip.
 */
export const CANDLE = { h: 0.085, r: 0.02, dish: 0.04, wickY: BEAM_Y, wickTop: 0.1, flameY: 0.13 };
/** The cord that winds down the candle takes this long from the foot to the wick … */
const CLIMB = 0.5;
/** … and this long after lighting the foot is hot. */
const FOOT_DELAY = 0.3;
/** Air speed in m/s that blows the flame out, and how long it has to last. */
const BLOW = 0.4;
const BLOW_TIME = 0.25;

/**
 * Candle in a brass dish with a fuse cord winding from the wick down to the foot, so it takes part in the ground-level
 * ignition rule although its flame is 13 cm up.
 * state: lit · docht 0…1 progress of the spark climbing the cord · wind 0…1 how close the flame is to going out ·
 * nass: water has put it out, nothing lights it again
 */
registerPart({
  id: 'kerze', name: 'Kerze', blurb: 'Brennt geduldig. Hat etwas gegen Wind.', category: 'feuer', yawStep: 360,
  defaultParams: { an: true },
  paramSpecs: [{ key: 'an', label: 'Brennt schon', values: [{ value: true, label: 'Ja' }, { value: false, label: 'Nein' }] }],
  bounds: () => [
    { c: [0, 0.005, 0], h: [CANDLE.dish, 0.005, CANDLE.dish] },
    { c: [0, 0.07, 0], h: [CANDLE.r, 0.07, CANDLE.r] }, // up to the tip of the flame
  ],
  build(b, p) {
    const C = b.R.ColliderDesc;
    b.collider(b.root, C.cylinder(0.005, CANDLE.dish), { material: 'metall', at: [0, 0.005, 0] });
    b.collider(b.root, C.cylinder(CANDLE.h / 2, CANDLE.r), { material: 'stoff', at: [0, CANDLE.h / 2, 0] });
    // Only for beams to end at. It stops them whether the candle burns or not.
    const thread = b.collider(b.root, C.cylinder((CANDLE.wickTop - CANDLE.h) / 2, 0.0015), {
      material: 'stoff', at: [0, (CANDLE.wickTop + CANDLE.h) / 2, 0], groups: GHOST,
    });
    const st = b.part.state;
    let burning = 0;
    let climbing = false;
    let blown = 0;
    st['lit'] = p['an'] === true;
    st['docht'] = st['lit'] ? 1 : 0;
    st['wind'] = 0;
    st['nass'] = false;

    const foot = b.toWorld([0, CORD_Y, 0]);
    const wick = b.toWorld([0, CANDLE.wickY, 0]);
    const flame = b.toWorld([0, CANDLE.flameY, 0]);
    const windy = () => b.world.airSpeedAt(flame, b.root) >= BLOW;
    const light = () => {
      st['lit'] = true;
      st['docht'] = 1;
      climbing = false;
      burning = 0;
      blown = 0;
      b.emit('ignite', { pos: wick });
    };
    b.heat({ pos: () => flame, radius: 0.05, active: () => st['lit'] === true });
    b.heat({ pos: () => foot, radius: HEAT_R_ROUND, active: () => st['lit'] === true && burning >= FOOT_DELAY });
    b.ignitable({
      pos: () => wick, radius: IGNITE_R, time: IGNITE_TIME, beam: thread, active: () => !st['lit'] && !st['nass'] && !windy(),
      onIgnite: light,
    });
    const base: Ignitable = b.ignitable({
      pos: () => foot, radius: IGNITE_R_ROUND, time: IGNITE_TIME, beam: false, tie: true,
      accepts: (h) => !tiesOf(b.world).cords.has(h.part) || heatedByCord(b.world, base, h),
      active: () => !st['lit'] && !climbing && !windy(),
      onIgnite: () => {
        climbing = true;
        b.emit('ignite', { pos: foot, strength: 0.4, data: { ort: 'fuss' } });
      },
    });
    b.wettable({
      pos: () => foot, rim: CANDLE.wickY - CORD_Y,
      onWet: () => {
        const spark = climbing;
        climbing = false;
        st['docht'] = 0;
        st['wind'] = 0;
        st['lit'] ||= spark;
        douse(b, spark ? foot : wick);
      },
    });
    return {
      tick(dt) {
        if (climbing) {
          st['docht'] = Math.min(1, (st['docht'] as number) + dt / CLIMB);
          if (st['docht'] >= 1) light();
          return;
        }
        if (!st['lit']) return;
        burning += dt;
        blown = windy() ? blown + dt : Math.max(0, blown - dt);
        st['wind'] = Math.min(1, blown / BLOW_TIME);
        if (blown < BLOW_TIME) return;
        st['lit'] = false;
        st['docht'] = 0;
        st['wind'] = 0;
        b.emit('extinguish', { pos: wick });
      },
    };
  },
});
