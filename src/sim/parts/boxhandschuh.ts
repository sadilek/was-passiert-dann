import { registerPart } from '../registry.ts';
import { PLATE, plateBox, Rail, strikePlate } from './mechanik.ts';

/**
 * Spring-loaded boxing glove. The glove is a real 1.5 kg body on a rail: it transfers momentum, so light things fly and
 * heavy ones start to roll. Its face is flat, so whatever it hits leaves exactly in +X direction.
 */
export const GLOVE = { l: 0.2, w: 0.12, h: 0.14, stroke: 0.35, speed: 3.5, mass: 1.5, force: 25, y: 0.067, r: 0.047 };
const FRONT = 0.095;
const WALL = 0.006;

registerPart({
  id: 'boxhandschuh', name: 'Boxhandschuh', blurb: 'Tippe ihn hinten an, und er antwortet vorn.', category: 'mechanik', yawStep: 45,
  bounds: () => [plateBox(-GLOVE.l / 2), { c: [0.006, GLOVE.h / 2, 0], h: [0.094, GLOVE.h / 2, GLOVE.w / 2] }],
  build(b) {
    const { h, w, stroke, speed, mass, force, y, r } = GLOVE;
    const s = b.part.state;
    s['fired'] = false;
    s['hub'] = 0;
    const C = b.R.ColliderDesc;
    const x0 = -GLOVE.l / 2 + PLATE.t + PLATE.stroke;
    const cx = (x0 + GLOVE.l / 2) / 2;
    const hx = (GLOVE.l / 2 - x0) / 2;
    const wall = (at: [number, number, number], half: [number, number, number]) =>
      b.collider(b.root, C.cuboid(...half), { material: 'holz', at });
    wall([cx, WALL / 2, 0], [hx, WALL / 2, w / 2]);
    wall([cx, h - WALL / 2, 0], [hx, WALL / 2, w / 2]);
    for (const side of [-1, 1]) wall([cx, h / 2, side * (w / 2 - WALL / 2)], [hx, h / 2, WALL / 2]);
    wall([x0 + WALL / 2, h / 2, 0], [WALL / 2, h / 2, w / 2]);

    const glove = b.body('handschuh', { at: [0, y, 0], gravityScale: 0, ccd: true });
    const face = b.collider(glove, C.roundCuboid(r - 0.006, r - 0.006, r - 0.006, 0.006), {
      material: 'stoff', at: [FRONT - r, 0, 0], mass, friction: 0.1, restitution: 0.1,
    });
    // Punches, not bounces: the material of the target hardly matters (only the rubber ball insists on its own bounce).
    face.setRestitutionCombineRule(b.R.CoefficientCombineRule.Min);
    const rail = new Rail(b, glove, [1, 0, 0], 0, stroke + (GLOVE.l / 2 - FRONT));
    // Immovable until released.
    glove.rb.setBodyType(b.R.RigidBodyType.Fixed, false);
    let out = false;
    const plate = strikePlate(b, -GLOVE.l / 2, () => {
      out = true;
      s['fired'] = true;
      glove.rb.setBodyType(b.R.RigidBodyType.Dynamic, true);
    });
    let first = true;
    return {
      tick(dt) {
        plate.tick();
        if (!out) return;
        let v = rail.read();
        if (first) v = speed;
        first = false;
        if (rail.s < rail.max) v = Math.min(speed, Math.max(0, v) + (force / mass) * dt);
        rail.write(v);
        s['hub'] = rail.s / rail.max;
      },
    };
  },
});
