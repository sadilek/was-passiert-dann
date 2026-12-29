import { atan2, deg, qAxis, v3 } from '../math.ts';
import { registerPart } from '../registry.ts';
import { breakableRope, hinge, plateBox, Strand, strikePlate, toLocal } from './mechanik.ts';

/**
 * Hammer on a one-sided gallows, origin directly below the axle. It is held back towards -X by a thread that ends at an
 * eyelet on the grid (local x = -0.40). Cutting or burning the thread or a push on the plate at -X lets it swing; at the
 * lowest point its flat face moves in +X direction, 5 cm above the base.
 * state: cut · brennt · geloest · winkel (degrees, negative = held back) · faden (points, part-local)
 */
export const HAMMER = { axle: 0.55, arm: 0.5, held: deg(-60), kg: 1.5, r: 0.045, half: 0.05, ring: -0.4, back: -0.5, post: -0.11 };

registerPart({
  id: 'pendelhammer', name: 'Pendelhammer', blurb: 'Wartet am Faden auf seinen großen Schwung.', category: 'mechanik', yawStep: 45,
  // Both ends of its base; the origin lies in front of it.
  feet: () => [{ x: 0, z: HAMMER.post }, { x: HAMMER.back + 0.034, z: -0.045 }],
  bounds: () => {
    const { axle, ring, back, post } = HAMMER;
    return [
      plateBox(back),
      { c: [back + 0.034, 0.01, -0.045], h: [0.022, 0.01, 0.085] },
      // Tongue with the eyelet, narrow enough for a candle on either side.
      { c: [(back + 0.05 + ring + 0.01) / 2, 0.01, 0], h: [(ring + 0.01 - back - 0.05) / 2, 0.01, 0.01] },
      { c: [-0.22, 0.01, post], h: [0.27, 0.01, 0.02] },
      { c: [0, (axle + 0.03) / 2, post], h: [0.02, (axle + 0.03) / 2, 0.02] },
      { c: [0, axle, -0.05], h: [0.012, 0.012, 0.065] },
    ];
  },
  build(b) {
    const { axle, arm, held, kg, r, half, ring, back, post } = HAMMER;
    const C = b.R.ColliderDesc;
    const st = b.part.state;
    const wood = (at: [number, number, number], h: [number, number, number]) => b.collider(b.root, C.cuboid(...h), { material: 'holz', at });
    wood([back + 0.04, 0.0075, -0.045], [0.014, 0.0075, 0.085]);
    wood([(back + 0.05 + ring + 0.01) / 2, 0.004, 0], [(ring + 0.01 - back - 0.05) / 2, 0.004, 0.01]);
    wood([-0.22, 0.0075, post], [0.26, 0.0075, 0.02]);
    wood([0, (axle + 0.03) / 2, post], [0.02, (axle + 0.03) / 2, 0.02]);
    wood([0, axle, -0.05], [0.01, 0.01, 0.06]);

    const hammer = b.body('hammer', { at: [0, axle, 0], rot: qAxis(v3(0, 0, 1), held), ccd: true, angularDamping: 0.02 });
    b.collider(hammer, C.cuboid(0.007, (arm - r) / 2, 0.007), { material: 'holz', at: [0, -(arm - r) / 2, 0], mass: 0.06 });
    const head = b.collider(hammer, C.roundCylinder(half - 0.004, r - 0.004, 0.004), {
      material: 'metall', at: [0, -arm, 0], rot: qAxis(v3(0, 0, 1), Math.PI / 2), mass: kg, friction: 0.1, restitution: 0.2,
    });
    head.setRestitutionCombineRule(b.R.CoefficientCombineRule.Min);
    hammer.rb.setBodyType(b.R.RigidBodyType.Fixed, false);

    const eye = v3(ring, 0.01, 0);
    const hook = v3(0, -arm + r, 0);
    const hookAt = () => toLocal(b.part, b.pointOn(hammer, hook));
    const start = hookAt();
    let strand: Strand | null = null;
    st['geloest'] = false;
    st['winkel'] = -60;
    st['faden'] = new Strand(start, eye, 10, () => start).points();
    const rope = breakableRope(b, eye, start, (_, how) => {
      st['geloest'] = true;
      strand = new Strand(start, eye, 10, hookAt);
      hammer.rb.setBodyType(b.R.RigidBodyType.Dynamic, true);
      hinge(b, hammer, [0, axle, 0], held - 0.02, deg(115));
      // A push on the plate has already been announced by the plate itself.
      if (how !== 'geloest') b.emit('trigger', { pos: b.toWorld(start) });
    });
    const plate = strikePlate(b, back, () => rope.release());
    let swung = false;
    let last = -60;
    return {
      tick() {
        plate.tick();
        rope.tick();
        if (!strand) return;
        strand.tick();
        st['faden'] = strand.points();
        const e = toLocal(b.part, b.pointOn(hammer, v3(0, -1, 0)));
        const a = (atan2(e.x, axle - e.y) * 180) / Math.PI;
        st['winkel'] = a;
        // One mighty blow, then it settles quickly instead of sweeping the table for minutes.
        if (!swung && a > -20 && a < last) {
          swung = true;
          hammer.rb.setAngularDamping(2.5);
        }
        last = a;
      },
    };
  },
});
