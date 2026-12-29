import { sq, v3 } from '../math.ts';
import { registerPart } from '../registry.ts';
import { breakableRope, toLocal } from './mechanik.ts';

/**
 * Iron weight on a gallows. The rope runs from an eyelet on the ground (local x = -0.10, on the grid) up over two
 * pulleys and holds the weight 0.15 in front of the origin. Cut or burn the rope anywhere on its long vertical run and
 * the weight falls straight down.
 * state: cut · brennt · gelandet · seil (points from the loose end/eyelet to the weight, part-local)
 */
export const GALLOWS = { h: 0.7, rope: -0.1, x: 0.15, bottom: 0.5, kg: 2, r: 0.04, wh: 0.08 };

registerPart({
  id: 'haengegewicht', name: 'Hängegewicht', blurb: 'Zwei Kilo gute Gründe, das Seil in Ruhe zu lassen.', category: 'mechanik', yawStep: 45,
  bounds: () => {
    const { h, x, bottom, r, wh } = GALLOWS;
    return [
      { c: [0, 0.01, 0], h: [0.06, 0.01, 0.05] },
      // Tongue with the eyelet, narrow enough for a candle on either side.
      { c: [-0.085, 0.01, 0], h: [0.025, 0.01, 0.01] },
      { c: [0, h / 2, 0], h: [0.015, h / 2, 0.015] },
      // Rope above the height of candles and scissors.
      { c: [GALLOWS.rope, 0.43, 0], h: [0.01, 0.27, 0.01] },
      { c: [0.025, h - 0.015, 0], h: [0.145, 0.015, 0.015] },
      { c: [x, (bottom + h) / 2, 0], h: [0.01, (h - bottom) / 2, 0.01] },
      { c: [x, bottom + wh / 2, 0], h: [r, wh / 2, r] },
    ];
  },
  build(b) {
    const { h, rope, x, bottom, kg, r, wh } = GALLOWS;
    const C = b.R.ColliderDesc;
    b.collider(b.root, C.cuboid(0.06, 0.01, 0.05), { material: 'holz', at: [0, 0.01, 0] });
    b.collider(b.root, C.cuboid(0.025, 0.004, 0.01), { material: 'holz', at: [-0.085, 0.004, 0] });
    b.collider(b.root, C.cuboid(0.015, h / 2, 0.015), { material: 'holz', at: [0, h / 2, 0] });
    b.collider(b.root, C.cuboid(0.14, 0.015, 0.015), { material: 'holz', at: [0.025, h - 0.015, 0] });

    const st = b.part.state;
    const top = h - 0.03;
    const eye = bottom + wh;
    const weight = b.body('gewicht', { at: [x, bottom, 0], ccd: true, ferrous: true, angularDamping: 1 });
    b.collider(weight, C.roundCylinder(wh / 2 - 0.004, r - 0.004, 0.004), {
      material: 'stahl', at: [0, wh / 2, 0], mass: kg, restitution: 0.05, friction: 0.5,
      onContact: (c) => {
        if (c.started && st['cut']) st['gelandet'] = true;
      },
    });
    weight.rb.setBodyType(b.R.RigidBodyType.Fixed, false);
    st['gelandet'] = false;
    st['seil'] = [rope, 0.01, 0, rope, top, 0, x, top, 0, x, eye, 0];
    let parted = 0;
    const line = breakableRope(b, v3(rope, 0.01, 0), v3(rope, top, 0), (at) => {
      parted = at.y;
      weight.rb.setBodyType(b.R.RigidBodyType.Dynamic, true);
      b.emit('trigger', { pos: b.toWorld([x, bottom + wh / 2, 0]) });
    });
    const total = top - 0.01;
    return {
      tick() {
        line.tick();
        if (!st['cut']) return;
        // The weight pulls its rope along over the pulleys.
        const e = toLocal(b.part, b.pointOn(weight, [0, wh, 0]));
        const pulled = Math.max(0, Math.sqrt(sq(e.x - x) + sq(e.y - top) + sq(e.z)) - (top - eye));
        const tail = Math.max(0.01, total - (parted - 0.01) - pulled);
        st['seil'] = [rope, top - tail, 0, rope, top, 0, x, top, 0, e.x, e.y, e.z];
      },
    };
  },
});
