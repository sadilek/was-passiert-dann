import { add, clamp, deg, qAxis, qMul, sq, sub, v3 } from '../math.ts';
import type { V3 } from '../math.ts';
import { registerPart } from '../registry.ts';
import type { Box } from '../types.ts';
import { GHOST, plateBox, PLATE, strikePlate, toLocal } from './mechanik.ts';

/**
 * Big tailor's scissors on a stand, blades level at 0.10 above the base. A push on the plate closes them; everything
 * cuttable that crosses the cutting zone is cut when the blades meet.
 */
export const SCISSORS = { l: 0.3, y: 0.1, open: deg(16), time: 0.12 };
/** Cutting zone in part-local coordinates. */
export const CUT_ZONE: Box = { c: [0.1, 0.1, 0], h: [0.075, 0.035, 0.055] };

/** Does the segment a–b touch the box? (slab test) */
export function segmentHitsBox(a: V3, b: V3, box: Box): boolean {
  let t0 = 0;
  let t1 = 1;
  const d = sub(b, a);
  for (const [o, v, c, h] of [[a.x, d.x, box.c[0], box.h[0]], [a.y, d.y, box.c[1], box.h[1]], [a.z, d.z, box.c[2], box.h[2]]] as const) {
    if (Math.abs(v) < 1e-9) {
      if (Math.abs(o - c) > h) return false;
      continue;
    }
    const p = (c - h - o) / v;
    const q = (c + h - o) / v;
    t0 = Math.max(t0, Math.min(p, q));
    t1 = Math.min(t1, Math.max(p, q));
  }
  return t0 <= t1;
}

registerPart({
  id: 'schere', name: 'Schere', blurb: 'Kurz, scharf und sehr endgültig.', category: 'mechanik', yawStep: 45,
  feet: () => [{ x: -0.07, z: 0 }],
  bounds: () => [
    plateBox(-SCISSORS.l / 2),
    { c: [-0.07, 0.045, 0], h: [0.065, 0.045, 0.035] },
    { c: [0.005, 0.1, 0], h: [0.14, 0.012, 0.04] },
  ],
  build(b) {
    const s = b.part.state;
    s['closed'] = false;
    s['winkel'] = 1;
    const C = b.R.ColliderDesc;
    const { y, open, time } = SCISSORS;
    b.collider(b.root, C.cuboid(0.05, 0.006, 0.035), { material: 'holz', at: [-0.07, 0.006, 0] });
    b.collider(b.root, C.cylinder(0.04, 0.012), { material: 'metall', at: [-0.03, 0.05, 0] });
    // Solid core along the blades, so that nothing rolls or falls through them.
    b.collider(b.root, C.cuboid(0.075, 0.006, 0.01), { material: 'stahl', at: [0.07, y, 0], groups: GHOST });
    const Y = v3(0, 1, 0);
    const blades = [-1, 1].map((side) => {
      const body = b.body(side < 0 ? 'klinge1' : 'klinge2', { kind: 'kinematic', at: [0, y, 0], rot: qAxis(Y, side * open) });
      b.collider(body, C.cuboid(0.0725, 0.002, 0.008), { material: 'stahl', at: [0.0725, side * 0.002, 0] });
      b.collider(body, C.cuboid(0.055, 0.003, 0.006), { material: 'metall', at: [-0.06, side * 0.002, side * -0.004], groups: GHOST });
      return { body, side };
    });
    let t = -1;
    const plate = strikePlate(b, -SCISSORS.l / 2, () => {
      t = 0;
    });
    return {
      tick(dt) {
        plate.tick();
        if (t < 0 || s['closed']) return;
        t += dt;
        const k = 1 - sq(clamp(t / time, 0, 1));
        s['winkel'] = k;
        for (const { body, side } of blades) body.rb.setNextKinematicRotation(qMul(b.part.rot, qAxis(Y, side * open * k)));
        if (t < time) return;
        s['closed'] = true;
        b.emit('impact', { pos: b.toWorld([0.05, y, 0]), strength: 1, data: { a: 'stahl', b: 'stahl', mass: 0.2 } });
        for (const c of b.world.cuttables) {
          if (c.part === b.part || !c.active()) continue;
          if (segmentHitsBox(toLocal(b.part, c.a()), toLocal(b.part, c.b()), CUT_ZONE)) c.onCut();
        }
      },
    };
  },
});
