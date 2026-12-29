import { BANG, DT } from '../constants.ts';
import { registerPart } from '../registry.ts';
import type { Box, ContactInfo } from '../types.ts';
import { Rail } from './mechanik.ts';
import { isHit, KANAL, spec } from './strom.ts';

/**
 * Cuckoo clock that stands on the table, its door at ground level. A pulse on `channel` or a knock winds it up, once.
 * After `sekunden` the bird shoots out three times, a second apart, and pushes away what stands in front of the door.
 * Like the boxing glove it is a real body on a rail: it gives light things a good push and only nudges a bowling ball.
 */
export const CUCKOO = {
  /** Front of the resting bird (the shut door), its other end inside the house, how far it comes out. */
  door: 0.068, rear: -0.069, stroke: 0.15,
  /** Middle, half height and half width of the bird. */
  y: 0.048, hy: 0.034, hz: 0.03,
  speed: 2, mass: 0.8, force: 14,
  /** Seconds between two calls, from the start of a call to the way back, and the speed of that. */
  every: 1, stay: 0.38, back: 0.55,
  calls: 3,
};
/** Half sizes of the house: walls, plinth with the weights above it, roof. Same numbers in pipeline/parts/b_kuckucksuhr.py. */
export const HOUSE = { x: 0.07, z: 0.072, plinth: 0.012, side: 0.095, eaves: 0.185, ridge: 0.3 };

const box = (x: number, y0: number, y1: number, z: number, at = 0): Box => ({ c: [0, (y0 + y1) / 2, at], h: [x, (y1 - y0) / 2, z] });
const ROOF = [box(HOUSE.x, HOUSE.eaves, 0.235, HOUSE.side), box(HOUSE.x, 0.235, HOUSE.ridge, 0.05)];
const BOUNDS: Box[] = [box(HOUSE.x, 0, HOUSE.eaves, HOUSE.z), box(0.015, 0, HOUSE.eaves, HOUSE.side), box(HOUSE.x, 0, HOUSE.plinth, HOUSE.side), ...ROOF];

/**
 * state: running from the knock to the end of the last call · rest seconds until the first call · raus 0…1 how far the
 * bird is out · rufe calls so far · done after the last one
 */
registerPart({
  id: 'kuckucksuhr', name: 'Kuckucksuhr', blurb: 'Erst tickt sie. Dann kommt der Kuckuck, dreimal und ohne Rücksicht.', category: 'mechanik', yawStep: 45,
  etappe: 8,
  defaultParams: { channel: 'rot', sekunden: 3 },
  paramSpecs: [KANAL, spec('sekunden', 'Zeit', [3, '3 Sekunden'], [6, '6 Sekunden'], [9, '9 Sekunden'])],
  bounds: () => BOUNDS,
  build(b, p) {
    const K = CUCKOO;
    const C = b.R.ColliderDesc;
    const s = b.part.state;
    Object.assign(s, { running: false, rest: p['sekunden'], raus: 0, rufe: 0, done: false });
    const wait = Math.round((p['sekunden'] as number) / DT);
    const every = Math.round(K.every / DT);
    const start = (): void => {
      if (s['running'] || s['done']) return;
      s['running'] = true;
      b.emit('trigger', { pos: b.toWorld([0, 0.15, 0]), strength: 0.5 });
    };
    const onContact = (c: ContactInfo): void => {
      if (isHit(c)) start();
    };
    // The house around the shaft of the bird: plinth, cheeks, everything above the door, the weights, the roof in two steps.
    const wall = (w: Box) => b.collider(b.root, C.cuboid(...w.h), { material: 'holz', at: w.c, onContact });
    const cheek = (HOUSE.z - 0.034) / 2;
    for (const side of [-1, 1]) {
      wall(box(HOUSE.x, 0, HOUSE.eaves, cheek, side * (HOUSE.z - cheek)));
      wall(box(HOUSE.x, 0, HOUSE.plinth, (HOUSE.side - HOUSE.z) / 2, side * (HOUSE.side + HOUSE.z) / 2));
      wall(box(0.012, 0.04, HOUSE.eaves, 0.01, side * 0.083));
    }
    wall(box(HOUSE.x, 0.088, HOUSE.eaves, 0.034));
    for (const r of ROOF) wall(r);

    const bird = b.body('kuckuck', { at: [0, K.y, 0], gravityScale: 0, ccd: true });
    const breast = b.collider(bird, C.roundCuboid((K.door - K.rear) / 2 - 0.004, K.hy - 0.004, K.hz - 0.004, 0.004), {
      material: 'holz', at: [(K.door + K.rear) / 2, 0, 0], mass: K.mass, friction: 0.1, restitution: 0.1, onContact,
    });
    breast.setRestitutionCombineRule(b.R.CoefficientCombineRule.Min);
    const rail = new Rail(b, bird, [1, 0, 0], 0, K.stroke);
    bird.rb.setBodyType(b.R.RigidBodyType.Fixed, false);

    /** Ticks since the knock. */
    let t = 0;
    let away = false;
    return {
      onSignal(on) {
        if (on) start();
      },
      tick(dt) {
        if (!s['running']) return;
        const since = t++ - wait;
        s['rest'] = Math.max(0, -since * DT);
        if (since < 0) return;
        const call = Math.floor(since / every);
        const at = (since % every) * DT;
        if (since % every === 0 && call < K.calls) {
          const beak = b.toWorld([K.door + 0.02, K.y + 0.01, 0]);
          s['rufe'] = call + 1;
          away = true;
          bird.rb.setBodyType(b.R.RigidBodyType.Dynamic, true);
          b.emit('ring', { pos: beak, data: { ruf: call + 1 } });
          b.noise(BANG, beak);
        }
        if (!away) return;
        let v = rail.read();
        if (at < K.stay) v = at === 0 ? K.speed : rail.s < rail.max ? Math.min(K.speed, Math.max(0, v) + (K.force / K.mass) * dt) : 0;
        else v = -K.back;
        rail.write(v);
        s['raus'] = rail.s / rail.max;
        if (at < K.stay || rail.s > 1e-6) return;
        // Home again: the door is shut and stands firm until the next call.
        away = false;
        s['raus'] = 0;
        bird.rb.setBodyType(b.R.RigidBodyType.Fixed, false);
        if (call + 1 < K.calls) return;
        Object.assign(s, { running: false, done: true });
        b.emit('done');
      },
    };
  },
});
