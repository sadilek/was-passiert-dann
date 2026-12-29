import { add, v3 } from '../math.ts';
import { registerPart } from '../registry.ts';
import { blast, CORD_Y, douse, IGNITE_R, IGNITE_TIME } from './_feuer.ts';

export const COUNTDOWN = 1.5;
/** Climb: height = A·t² + B·t³ (thrust grows as fuel burns off). 0.8 m after 1 s, 5.2 m after 2 s, 16 m after 3 s. */
const A = 0.3;
const B = 0.5;
const GONE = 30;
/** Metres above the pad, `t` seconds after lift-off. */
export const climb = (t: number): number => A * t * t + B * t * t * t;
const EXHAUST_TIME = 1;

/**
 * Goal: tin rocket on its launch pad. Flies on rails (kinematic), so nothing can knock it over or stop it.
 * Water on the fuse puts it out for good, also during the countdown.
 * state: lit · countdown seconds left · flight height above the pad in m · done at lift-off · nass
 */
registerPart({
  id: 'rakete', name: 'Rakete', blurb: 'Lunte an, Abstand halten, nach oben schauen.', category: 'ziel', yawStep: 45,
  bounds: () => [
    { c: [0, 0.25, 0], h: [0.07, 0.25, 0.07] },
    { c: [-0.08, 0.005, 0], h: [0.01, 0.005, 0.01] },
  ],
  build(b) {
    const C = b.R.ColliderDesc;
    const st = b.part.state;
    st['lit'] = false;
    st['countdown'] = COUNTDOWN;
    st['flight'] = 0;
    st['done'] = false;
    st['nass'] = false;
    b.collider(b.root, C.cylinder(0.005, 0.07), { material: 'metall', at: [0, 0.005, 0] });
    const body = b.body('rakete', { kind: 'kinematic' });
    b.collider(body, C.cylinder(0.19, 0.04), { material: 'metall', at: [0, 0.22, 0] });
    b.collider(body, C.cone(0.045, 0.04), { material: 'metall', at: [0, 0.455, 0] });
    b.collider(body, C.cuboid(0.065, 0.03, 0.003), { material: 'metall', at: [0, 0.05, 0] });
    b.collider(body, C.cuboid(0.003, 0.03, 0.065), { material: 'metall', at: [0, 0.05, 0] });

    const fuse = b.toWorld([-0.1, CORD_Y, 0]);
    b.ignitable({
      pos: () => fuse, radius: IGNITE_R, time: IGNITE_TIME, active: () => !st['lit'] && !st['done'],
      onIgnite: () => {
        st['lit'] = true;
        b.emit('ignite', { pos: fuse });
      },
    });
    b.wettable({ pos: () => fuse, onWet: () => douse(b, fuse) });
    b.heat({
      pos: () => body.rb.translation(), radius: 0.08, active: () => st['done'] === true && body.alive,
    });
    let t = 0;
    return {
      tick(dt) {
        if (st['lit']) {
          st['countdown'] = Math.max(0, (st['countdown'] as number) - dt);
          if (st['countdown'] > 1e-9) return;
          st['countdown'] = 0;
          st['lit'] = false;
          st['done'] = true;
          b.emit('launch');
          b.noise(2);
          b.emit('done');
        }
        if (!st['done'] || !body.alive) return;
        t += dt;
        const y = climb(t);
        st['flight'] = y;
        if (y > GONE) {
          b.remove(body);
          return;
        }
        body.rb.setNextKinematicTranslation(add(b.part.pos, v3(0, y, 0)));
        // Exhaust: a steady push instead of one kick. Over a second it adds up to about 2 m/s for very light things.
        if (t < EXHAUST_TIME) blast(b.world, b.toWorld([0, 0.03, 0]), { speed: 6, radius: 0.35, reach: 0.45 }, dt);
      },
    };
  },
});
