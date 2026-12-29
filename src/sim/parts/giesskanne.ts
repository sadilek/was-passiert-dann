import { GRAVITY } from '../constants.ts';
import { clamp, cos, deg, qAxis, qLerp, qMul, qRot, sin, v3 } from '../math.ts';
import { registerPart } from '../registry.ts';
import { bodiesIn, GHOST, plateBox, smooth, strikePlate, toLocal } from './mechanik.ts';

/**
 * Long-spouted watering can hanging in a fork, pivot at `pivot`. The rose is `reach` away from the pivot, `rest` above the
 * horizontal; tipping by `tilt` brings it level with the pivot, and there it pours, once, for `time` seconds.
 */
export const CAN = {
  plate: -0.15, pivot: [-0.01, 0.17] as const, reach: 0.2, rest: 35, tilt: 35, tipping: 0.5, time: 2, r: 0.042, h: 0.1,
};
/** Where the water leaves, part-local. */
export const ROSE = v3(CAN.pivot[0] + CAN.reach * cos(deg(CAN.rest - CAN.tilt)), CAN.pivot[1] + CAN.reach * sin(deg(CAN.rest - CAN.tilt)), 0);
/** Where the water lands on ground level with the can, part-local x. */
export const SPOT_X = 0.25;
/** Downward speed at the rose; the forward speed follows from the spot. */
const DOWN = 0.2;
const FALL = (-DOWN + Math.sqrt(DOWN * DOWN + 2 * GRAVITY * ROSE.y)) / GRAVITY;
/** The first drops come before the can has come to rest. */
const EARLY = 0.1;

/**
 * Watering can. A knock on the plate tips it over; it pours for two seconds and stays tipped over, empty.
 * state: kipp 0…1 · giesst · rest seconds of water left · leer · fleck [x,y,z] where the water lands, part-local
 */
registerPart({
  id: 'giesskanne', name: 'Gießkanne', blurb: 'Ein Stoß, und sie gießt. Danach ist sie leer und zufrieden.', category: 'mechanik', yawStep: 45,
  etappe: 3,
  bounds: () => [
    plateBox(CAN.plate),
    { c: [-0.035, 0.12, 0], h: [0.07, 0.12, 0.06] }, // fork and can
    { c: [0.12, 0.23, 0], h: [0.08, 0.08, 0.025] }, // the spout and its way down
  ],
  build(b) {
    const s = b.part.state;
    s['kipp'] = 0;
    s['giesst'] = false;
    s['rest'] = CAN.time;
    s['leer'] = false;
    s['fleck'] = [SPOT_X, 0, 0];
    const C = b.R.ColliderDesc;
    const [px, py] = CAN.pivot;
    b.collider(b.root, C.cuboid(0.07, 0.006, 0.055), { material: 'metall', at: [-0.035, 0.006, 0] });
    for (const side of [-1, 1]) b.collider(b.root, C.cuboid(0.012, 0.09, 0.004), { material: 'metall', at: [px, 0.09, side * 0.055] });
    // The can turns inside its fork, so this stands in for it in every position.
    b.collider(b.root, C.ball(0.055), { material: 'metall', at: [px, py, 0] });

    const Z = v3(0, 0, 1);
    const level = b.part.rot;
    const tipped = qMul(level, qAxis(Z, deg(-CAN.tilt)));
    const can = b.body('kanne', { kind: 'kinematic', at: [px, py, 0] });
    const along = qAxis(Z, deg(CAN.rest));
    const mid = qRot(along, v3(CAN.reach / 2 + 0.03, 0, 0));
    const spout = b.collider(can, C.cuboid(CAN.reach / 2 - 0.03, 0.008, 0.01), {
      material: 'metall', at: [mid.x, mid.y, 0], rot: along,
    });

    const rose = b.toWorld(ROSE);
    const speed = b.dirToWorld([(SPOT_X - ROSE.x) / FALL, -DOWN, 0]);
    const jet = b.water({ origin: () => rose, velocity: () => speed, active: () => s['giesst'] === true });
    let t = -1;
    const plate = strikePlate(b, CAN.plate, () => {
      t = 0;
      // On its way down the spout must not press anything into the table.
      spout.setCollisionGroups(GHOST);
    });
    let solid = true;
    return {
      tick(dt) {
        plate.tick();
        if (t < 0) return;
        t += dt;
        if (s['kipp'] !== 1) {
          solid = false;
          s['kipp'] = smooth(t / CAN.tipping);
          can.rb.setNextKinematicRotation(qLerp(level, tipped, s['kipp']));
        } else if (!solid && bodiesIn(b, { c: [0.1, 0.17, 0], h: [0.16, 0.1, 0.1] }).length === 0) {
          solid = true;
          spout.setCollisionGroups(0xffffffff);
        }
        if (s['leer']) return;
        s['rest'] = clamp(CAN.time - (t - CAN.tipping + EARLY), 0, CAN.time);
        s['giesst'] = s['rest'] < CAN.time && s['rest'] > 1e-9;
        s['leer'] = s['rest'] <= 1e-9;
        if (jet.puddle) {
          const p = toLocal(b.part, jet.puddle.at);
          s['fleck'] = [p.x, p.y, p.z];
        }
      },
    };
  },
});
