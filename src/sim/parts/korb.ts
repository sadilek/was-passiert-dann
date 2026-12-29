import { DT } from '../constants.ts';
import { cos, qAxis, scale, sin, sub, tan, v3 } from '../math.ts';
import { registerPart } from '../registry.ts';
import type { BodyRef } from '../types.ts';
import { isBall, roundBoxes } from './bahn.ts';

/** Goal: wicker basket. state.count = balls that have come to stay, state.done once there are `anzahl` of them. */
export const KORB = { r: 0.12, wall: 0.01, h: 0.15, floor: 0.012, stay: 0.4 };
const STAVES = 16;

registerPart({
  id: 'korb', name: 'Korb', blurb: 'Hier sollen die Kugeln hinein. Und drin bleiben.', category: 'ziel', yawStep: 360, floating: false,
  defaultParams: { anzahl: 1 },
  paramSpecs: [{ key: 'anzahl', label: 'Kugeln', values: [1, 2, 3].map((n) => ({ value: n, label: n === 1 ? 'Eine Kugel' : `${n} Kugeln` })) }],
  bounds: () => roundBoxes([{ r: KORB.r, y0: 0, y1: KORB.h }]),
  build(b, p) {
    const s = b.part.state;
    s['count'] = 0;
    s['done'] = false;
    const C = b.R.ColliderDesc;
    const rule = b.R.CoefficientCombineRule.Multiply;
    const mid = KORB.r - KORB.wall / 2;
    const half = mid * tan(Math.PI / STAVES) + 0.002;
    for (let i = 0; i < STAVES; i++) {
      const a = (2 * Math.PI * i) / STAVES;
      b.collider(b.root, C.cuboid(KORB.wall / 2, KORB.h / 2, half).setRestitutionCombineRule(rule), {
        material: 'stoff', at: [mid * cos(a), KORB.h / 2, -mid * sin(a)], rot: qAxis(v3(0, 1, 0), a), friction: 0.4,
      });
    }
    b.collider(b.root, C.cylinder(KORB.floor / 2, KORB.r - 0.002).setRestitutionCombineRule(rule), {
      material: 'stoff', at: [0, KORB.floor / 2, 0], friction: 0.9,
    });
    /** Balls inside and the seconds each has been there. */
    const inside = new Map<BodyRef, number>();
    b.collider(b.root, C.cylinder((KORB.h - KORB.floor) / 2, KORB.r - KORB.wall), {
      material: 'stoff', at: [0, (KORB.h + KORB.floor) / 2, 0], sensor: true,
      onContact: (c) => {
        if (!isBall(b, c.other.body)) return;
        if (c.started) inside.set(c.other.body, 0);
        else inside.delete(c.other.body);
      },
    });
    return {
      tick() {
        let count = 0;
        for (const [ball, t] of inside) {
          if (!ball.alive) {
            inside.delete(ball);
            continue;
          }
          // The bowling ball sticks out at the top; what matters is that the centre is well inside.
          const d = sub(ball.rb.translation(), b.part.pos);
          const inTime = d.y < KORB.h - 0.02 && d.x * d.x + d.z * d.z < KORB.r * KORB.r ? t + DT : 0;
          inside.set(ball, inTime);
          if (inTime >= KORB.stay) count++;
          // Straw lining: takes the bounce out of anything that has dropped in.
          const v = ball.rb.linvel();
          if (inTime > 0) ball.rb.setLinvel(v.y > 0 ? v3(v.x * 0.98, v.y * 0.9, v.z * 0.98) : scale(v, 0.995), false);
        }
        if (count === s['count']) return;
        if (count > (s['count'] as number)) b.emit('custom', { strength: count, data: { korb: count } });
        s['count'] = count;
        if (!s['done'] && count >= Number(p['anzahl'])) {
          s['done'] = true;
          b.emit('done');
        }
      },
    };
  },
});
