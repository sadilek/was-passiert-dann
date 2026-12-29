import { deg, dot, qAxis, sin } from '../math.ts';
import type { V3 } from '../math.ts';
import { registerPart } from '../registry.ts';
import type { ContactInfo } from '../types.ts';
import { STRIKE_MASS, STRIKE_SPEED } from './mechanik.ts';
import { KANAL, velocityAt, Z } from './strom.ts';

/**
 * Knife switch with a lever that leans towards -X. A push towards +X throws it over; it never goes back.
 * The lever is a real hinged body, so whatever hits it is slowed down but not bounced off a wall.
 * A blow from any other side moves nothing; `custom` with `ort: falsch` lets the view and the sound answer it.
 */
const PIVOT = { x: -0.015, y: 0.01 };
const LEN = 0.12;
const REST = deg(17);
const THROWN = deg(-28);
/** Lean (sine) at which the switch snaps: about 8° of travel. */
const SNAP = sin(deg(9));
/** Seconds after a blow until it is certain that it did not throw the lever, and until the next one is answered. */
const SURE = 0.03;
const AGAIN = 0.4;

registerPart({
  id: 'schalter', name: 'Kippschalter', blurb: 'Einmal umgelegt, bleibt er an.', category: 'strom', yawStep: 45,
  defaultParams: { channel: 'rot' },
  paramSpecs: [KANAL],
  bounds: () => [
    { c: [-0.03, 0.06, 0], h: [0.025, 0.06, 0.035] },
    { c: [0.0225, 0.015, 0], h: [0.0275, 0.015, 0.035] },
  ],
  build(b) {
    const s = b.part.state;
    s['on'] = false;
    const C = b.R.ColliderDesc;
    let wrong: { pos: V3; strength: number } | null = null;
    let since = AGAIN;
    const refuse = (c: ContactInfo) => {
      if (s['on'] || wrong || since < AGAIN || c.speed < 2 * STRIKE_SPEED) return;
      if (!c.started || !c.other.body.rb.isDynamic() || c.other.body.rb.mass() < STRIKE_MASS) return;
      wrong = { pos: c.pos, strength: c.speed };
      since = 0;
    };
    b.collider(b.root, C.cuboid(0.0225, 0.015, 0.035), { material: 'holz', at: [0.0275, 0.015, 0], onContact: refuse });

    const lever = b.body('hebel', { at: [PIVOT.x, PIVOT.y, 0], rot: qAxis(Z, REST), gravityScale: 0, angularDamping: 2 });
    const fwd = b.dirToWorld([1, 0, 0]);
    const throwOver = () => {
      if (s['on']) return;
      s['on'] = true;
      joint.configureMotorPosition(THROWN, 0.12, 0.004);
      b.emit('click', { pos: b.pointOn(lever, [0, 0.08, 0]) });
      b.setSignal(true);
    };
    const onContact = (c: ContactInfo) => {
      const o = c.other.body;
      if (!c.started || !o.rb.isDynamic() || o.rb.mass() < STRIKE_MASS) return;
      if (dot(velocityAt(o, c.pos), fwd) >= STRIKE_SPEED) throwOver();
      else refuse(c);
    };
    b.collider(lever, C.cuboid(0.005, 0.048, 0.035), { material: 'metall', at: [0, 0.058, 0], mass: 0.02, friction: 0.2, restitution: 0.05, onContact });
    b.collider(lever, C.cylinder(0.035, 0.007), {
      material: 'holz', at: [0, LEN - 0.007, 0], rot: qAxis({ x: 1, y: 0, z: 0 }, Math.PI / 2), mass: 0.015, friction: 0.2, restitution: 0.05, onContact,
    });
    const joint = b.world.rapier.createImpulseJoint(
      b.R.JointData.revolute({ x: PIVOT.x, y: PIVOT.y, z: 0 }, { x: 0, y: 0, z: 0 }, Z), b.root.rb, lever.rb, true,
    ) as import('@dimforge/rapier3d-deterministic-compat').RevoluteImpulseJoint;
    joint.setContactsEnabled(false);
    joint.setLimits(THROWN, REST);
    joint.configureMotorModel(b.R.MotorModel.ForceBased);
    // Just enough to keep the lever at rest; a ball that merely leans on it does not switch.
    joint.configureMotorPosition(REST + deg(5), 0.03, 0.001);
    return {
      tick(dt) {
        if (s['on']) return;
        const tip = b.pointOn(lever, [0, 1, 0]);
        const o = lever.rb.translation();
        const lean = -((tip.x - o.x) * fwd.x + (tip.z - o.z) * fwd.z);
        since += dt;
        if (lean < SNAP) throwOver();
        else if (wrong && since >= SURE) {
          b.emit('custom', { ...wrong, data: { ort: 'falsch' } });
          wrong = null;
        }
      },
    };
  },
});
