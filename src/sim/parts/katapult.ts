import { add, clamp, cos, deg, qAxis, qInv, qMul, qRot, scale, sin, sub, v3 } from '../math.ts';
import type { V3 } from '../math.ts';
import { DT, GRAVITY } from '../constants.ts';
import { registerPart } from '../registry.ts';
import type { BodyRef } from '../types.ts';
import { bodiesIn, plateBox, strikePlate } from './mechanik.ts';

/**
 * Catapult. The arm turns about a fixed axle and takes along whatever lies in the spoon; at 45° it lets go with exactly
 * the speed of the chosen tension. So the range does not depend on how precisely the spoon was loaded. Loads above
 * FULL_KG share the same energy and fly less far.
 */
export const CATAPULT = {
  pivot: { x: 0.15, y: 0.045 }, arm: 0.3, back: -0.25, front: 0.2, spoon: 0.055, rim: 0.015,
  speed: { schwach: 1.88, mittel: 2.51, stark: 3.0 } as Record<string, number>, fullKg: 1.6,
  release: deg(45), stop: deg(82),
};
const Z = v3(0, 0, 1);

registerPart({
  id: 'katapult', name: 'Katapult', blurb: 'Löffel laden, Hebel anstoßen, in Deckung gehen.', category: 'mechanik', yawStep: 45,
  defaultParams: { spannung: 'mittel' },
  paramSpecs: [{
    key: 'spannung', label: 'Spannung',
    values: [{ value: 'schwach', label: 'Schwach' }, { value: 'mittel', label: 'Mittel' }, { value: 'stark', label: 'Stark' }],
  }],
  bounds: () => [
    plateBox(CATAPULT.back),
    { c: [-0.02, 0.0125, 0], h: [0.22, 0.0125, 0.065] },
    { c: [-0.15, 0.0425, 0], h: [0.062, 0.0225, 0.062] },
    { c: [0.055, 0.04, 0], h: [0.145, 0.015, 0.02] },
    { c: [0.15, 0.04, 0], h: [0.025, 0.04, 0.05] },
  ],
  supports: () => [{ x: -0.15, z: 0, hx: 0.025, hz: 0.025, y: 0.05, only: 'kugeln' }],
  build(b, p) {
    const { pivot, arm: len, back, front, spoon, rim, fullKg, release, stop } = CATAPULT;
    const v0 = CATAPULT.speed[p['spannung'] as string]!;
    const s = b.part.state;
    s['fired'] = false;
    s['winkel'] = 0;
    const C = b.R.ColliderDesc;
    b.collider(b.root, C.cuboid((front - back - 0.02) / 2, 0.0075, 0.06), { material: 'holz', at: [(front + back + 0.02) / 2, 0.0075, 0] });
    for (const side of [-1, 1]) b.collider(b.root, C.cuboid(0.02, 0.04, 0.008), { material: 'holz', at: [pivot.x, 0.04, side * 0.04] });

    const arm = b.body('arm', { kind: 'kinematic', at: [pivot.x, pivot.y, 0] });
    let blocked = false;
    const onContact = (c: { started: boolean; other: { body: BodyRef } }) => {
      if (c.started && c.other.body.rb.isFixed() && c.other.body.part !== b.part && s['fired']) blocked = true;
    };
    const solid = (at: [number, number, number], half: [number, number, number]) => {
      const col = b.collider(arm, C.cuboid(...half), { material: 'holz', at, friction: 0.6, restitution: 0, onContact });
      // Felt-lined: whatever drops into the spoon stays there.
      col.setRestitutionCombineRule(b.R.CoefficientCombineRule.Min);
    };
    const floor = 0.05 - pivot.y;
    solid([-0.13, 0, 0], [0.12, 0.005, 0.01]);
    solid([-len, floor - 0.005, 0], [spoon + 0.005, 0.005, spoon + 0.005]);
    for (const side of [-1, 1]) {
      solid([-len + side * (spoon + 0.0025), floor + rim / 2, 0], [0.0025, rim / 2, spoon + 0.005]);
      solid([-len, floor + rim / 2, side * (spoon + 0.0025)], [spoon, rim / 2, 0.0025]);
    }

    const axle = b.toWorld([pivot.x, pivot.y, 0]);
    let load: { body: BodyRef; at: V3 }[] = [];
    let speed = 0;
    let phi = 0;
    let thrown = false;
    const pose = (a: number) => qMul(b.part.rot, qAxis(Z, -a));
    const plate = strikePlate(b, back, () => {
      s['fired'] = true;
      load = bodiesIn(b, { c: [-len, floor + 0.06, 0], h: [spoon + 0.01, 0.065, spoon + 0.01] }, arm)
        .map((body) => ({ body, at: qRot(qInv(b.part.rot), sub(body.rb.translation(), axle)) }));
      const kg = load.reduce((m, l) => m + l.body.rb.mass(), 0);
      speed = v0 * Math.min(1, Math.sqrt(fullKg / Math.max(kg, 1e-6)));
    });
    return {
      tick() {
        plate.tick();
        if (!s['fired'] || blocked || phi >= stop) return;
        const wEnd = speed / len;
        const alpha = (wEnd * wEnd) / (2 * release);
        let w = 0;
        if (phi < release) {
          // Constant angular acceleration: w² = 2·alpha·phi.
          w = Math.min(wEnd, Math.sqrt(2 * alpha * phi) + alpha * DT);
        } else {
          const k = clamp((stop - phi) / (stop - release), 0, 1);
          w = wEnd * (0.15 + 0.85 * k);
        }
        phi = Math.min(stop, phi + w * DT);
        arm.rb.setNextKinematicRotation(pose(phi));
        s['winkel'] = phi / stop;
        if (thrown) return;
        const q = pose(phi);
        for (const l of load) {
          if (!l.body.alive) continue;
          const to = add(axle, qRot(q, l.at));
          const v = scale(sub(to, l.body.rb.translation()), 1 / DT);
          l.body.rb.setLinvel({ x: v.x, y: v.y + GRAVITY * DT, z: v.z }, true);
          l.body.rb.setAngvel(v3(), true);
        }
        if (phi < release) return;
        thrown = true;
        const dir = b.dirToWorld([sin(release), cos(release), 0]);
        for (const l of load) if (l.body.alive) l.body.rb.setLinvel(scale(dir, speed), true);
        b.emit('launch', { pos: b.pointOn(arm, [-len, floor, 0]), strength: speed, data: { teile: load.length } });
      },
    };
  },
});
