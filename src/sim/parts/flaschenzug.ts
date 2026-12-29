import { clamp, deg, qAxis, qInv, qMul, qRot, sub, v3 } from '../math.ts';
import { registerPart } from '../registry.ts';
import type { BodyRef, ColliderInfo, ContactInfo } from '../types.ts';
import { refreshContacts, smooth } from './mechanik.ts';
import { stackOn } from './strom.ts';

/**
 * Two baskets on one rope, one degree of freedom: s follows from the masses lying in the two baskets.
 * Basket `korb1` (-X) starts at the top, `korb2` (+X) at the bottom. Reaching the top, korb2 tips forward and lets its
 * load roll out over the front edge at height EXIT.
 * state: s -1 (start) … 1 · oben (korb2 has arrived at the top)
 */
export const PULLEY = {
  h: 0.8, x: 0.25, travel: 0.37, top1: 0.4, low2: 0.05, exit: 0.4, hx: 0.092, hz: 0.085, kg: 0.4,
  /** Imbalance in kg needed to overcome the friction of the pulleys. */
  slack: 0.1, speed: 0.5, tip: deg(10),
};
const WALL = 0.005;

registerPart({
  id: 'flaschenzug', name: 'Flaschenzug', blurb: 'Das Schwere sinkt, das Leichte steigt. Fast wie im Leben.', category: 'mechanik', yawStep: 90,
  bounds: () => {
    const { h, x, hx, hz, top1, low2, exit } = PULLEY;
    return [
      { c: [0, 0.01, 0], h: [0.06, 0.01, hz] },
      { c: [0, h / 2, 0], h: [0.02, h / 2, 0.02] },
      { c: [0, h - 0.02, 0], h: [x + 0.04, 0.02, 0.02] },
      { c: [-x, top1 + 0.03, 0], h: [hx + 0.003, 0.04, hz] },
      { c: [x, (low2 + 0.03) / 2 + 0.01, 0], h: [hx + 0.003, 0.035, hz] },
      { c: [0.346, exit / 2, 0], h: [0.004, exit / 2, hz] },
    ];
  },
  supports: () => [
    { x: -PULLEY.x, z: 0, hx: 0.03, hz: 0.03, y: PULLEY.top1, only: 'lose' },
    { x: PULLEY.x, z: 0, hx: 0.03, hz: 0.03, y: PULLEY.low2, only: 'lose' },
  ],
  build(b) {
    const { h, x, hx, hz, top1, low2, exit, travel, kg, slack, speed, tip } = PULLEY;
    const C = b.R.ColliderDesc;
    const fixed = (at: [number, number, number], half: [number, number, number]) =>
      b.collider(b.root, C.cuboid(...half), { material: 'holz', at, friction: 0.1, restitution: 0.05 });
    fixed([0, 0.01, 0], [0.06, 0.01, hz]);
    fixed([0, h / 2, 0], [0.02, h / 2, 0.02]);
    fixed([0, h - 0.02, 0], [x + 0.04, 0.02, 0.02]);
    fixed([0.346, exit / 2, 0], [0.004, exit / 2, hz]);

    /** Something fixed or lying below stops a basket instead of being crushed by it. */
    const basket = (name: string, side: number, y: number) => {
      const body = b.body(name, { kind: 'kinematic', at: [side * x, y, 0] });
      // Counted per ball: it often touches floor and wall at once, and leaving one of them is not leaving the basket.
      const touching = new Map<number, { info: ColliderInfo; n: number }>();
      const seen = new Map<BodyRef, number>();
      const onContact = (c: ContactInfo) => {
        if (c.other.part === b.part) return;
        const h = c.other.collider.handle;
        const n = (touching.get(h)?.n ?? 0) + (c.started ? 1 : -1);
        if (n > 0) touching.set(h, { info: c.other, n });
        else touching.delete(h);
      };
      const parts: [[number, number, number], [number, number, number]][] = [
        [[0, -0.004, 0], [hx - 0.004, 0.004, hz]],
        [[-side * (hx - WALL / 2), 0.05, 0], [WALL / 2, 0.05, hz]],
        [[0, 0.015, hz - WALL / 2], [hx - 0.004, 0.015, WALL / 2]],
        [[0, 0.015, -hz + WALL / 2], [hx - 0.004, 0.015, WALL / 2]],
      ];
      if (side < 0) parts.push([[side * (hx - WALL / 2), 0.015, 0], [WALL / 2, 0.015, hz]]);
      for (const [at, half] of parts) {
        const col = b.collider(body, C.cuboid(...half), { material: 'holz', at, friction: 0.4, restitution: 0, onContact });
        col.setRestitutionCombineRule(b.R.CoefficientCombineRule.Min);
      }
      return {
        body,
        /** Mass lying in the basket, and what it bumps into below (-1) or above (+1). */
        look(): { load: number; below: boolean; above: boolean } {
          const floor = body.rb.translation().y;
          const c = b.part.pos;
          const now = b.world.tick;
          let below = false;
          let above = false;
          const inside: BodyRef[] = [];
          for (const [h, { info: o }] of touching) {
            if (!o.body.alive) {
              touching.delete(h);
              continue;
            }
            const p = o.collider.translation();
            if (o.body.rb.isDynamic() && p.y > floor) inside.push(o.body);
            else if (p.y <= floor) below = true;
            else above = true;
          }
          for (const o of stackOn(b.world, inside)) {
            const p = qRot(qInv(b.part.rot), sub(o.rb.translation(), c));
            if (Math.abs(p.x - side * x) < hx + 0.02 && Math.abs(p.z) < hz) seen.set(o, now);
          }
          // A bouncing ball counts for a moment after it last touched the basket.
          let load = 0;
          for (const [o, t] of seen) {
            if (now - t > 60 || !o.alive) seen.delete(o);
            else load += o.rb.mass();
          }
          return { load, below, above };
        },
      };
    };
    const one = basket('korb1', -1, top1);
    const two = basket('korb2', 1, low2);
    const st = b.part.state;
    st['s'] = -1;
    st['oben'] = false;
    let s = 0;
    let v = 0;
    let moving = false;
    return {
      tick(dt) {
        const l1 = one.look();
        const l2 = two.look();
        const pull = (l1.load - l2.load) * 9.81;
        const drag = slack * 9.81;
        const m = l1.load + l2.load + 2 * kg;
        // Coulomb friction: holds against small imbalances, slows down everything else.
        if (v === 0 && Math.abs(pull) <= drag) v = 0;
        else {
          const next = v + ((pull - Math.sign(v || pull) * drag) / m) * dt;
          v = v !== 0 && next * v < 0 && Math.abs(pull) <= drag ? 0 : next;
        }
        // Governor: brisk in the middle, gentle at both ends.
        const cap = Math.min(speed, 0.1 + 4 * (v > 0 ? travel - s : s));
        v = clamp(v, -cap, cap);
        if ((v > 0 && (l1.below || l2.above)) || (v < 0 && (l2.below || l1.above))) v = 0;
        const to = clamp(s + v * dt, 0, travel);
        if (to === 0 || to === travel) v = 0;
        if (to !== s) {
          s = to;
          one.body.rb.setNextKinematicTranslation(b.toWorld([-x, top1 - s, 0]));
          two.body.rb.setNextKinematicTranslation(b.toWorld([x, low2 + s, 0]));
          two.body.rb.setNextKinematicRotation(qMul(b.part.rot, qAxis(v3(0, 0, 1), -tip * smooth((s - travel + 0.05) / 0.045))));
          st['s'] = (2 * s) / travel - 1;
        }
        if (s > travel - 0.06) refreshContacts(two.body);
        if (!moving && s > 0.01) {
          moving = true;
          b.emit('trigger', { pos: b.toWorld([0, h, 0]) });
        }
        const top = s >= travel - 1e-4;
        if (top && !st['oben']) b.emit('impact', { pos: b.toWorld([x, top1, 0]), strength: 0.4, data: { a: 'holz', b: 'metall', mass: kg } });
        st['oben'] = top;
      },
    };
  },
});
