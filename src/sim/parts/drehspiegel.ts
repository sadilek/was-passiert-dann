import { qLerp, qYaw } from '../math.ts';
import { registerPart } from '../registry.ts';
import type { BodyRef, ContactInfo } from '../types.ts';
import { BEAM_Y } from './laser.ts';
import { smooth } from './mechanik.ts';
import { isHit, KANAL, Touching } from './strom.ts';

/**
 * The drum keeps everything that rolls or topples against it away from the turning mirror: a domino leaning on its rim
 * ends 3 mm before the circle the mirror sweeps. A beam passes 2 cm above it.
 */
export const TURNTABLE = { r: 0.1, h: 0.075, y0: 0.08, y1: 0.17, half: 0.079 };
/** Ticks per quarter turn. */
const TURN = 120;
/** Something that has set the mirror turning counts again only after it has been gone for this many ticks. */
const GONE = 60;

/**
 * Mirror on a clockwork drum. Every pulse or knock turns it by 90°, seen from above against the clock, like `yaw`. At rest
 * it is a `spiegel` with yaw + 90°·stellung: plane through the origin, facing +X. Pulses that arrive while it turns are
 * kept and follow one after the other.
 * state: stellung 0…3, changes when a turn is complete · winkel degrees since the start, never decreasing · dreht · offen
 * quarter turns still to come
 */
registerPart({
  id: 'drehspiegel', name: 'Drehspiegel', blurb: 'Ein Klopfen, eine Vierteldrehung. Der Strahl muss mit.', category: 'licht', yawStep: 45, etappe: 4,
  defaultParams: { channel: 'rot' },
  paramSpecs: [KANAL],
  bounds: () => [[0.1, 0.041], [0.088, 0.053], [0.0705, 0.0705], [0.053, 0.088], [0.041, 0.1]].map(([x, z]) => (
    { c: [0, TURNTABLE.y1 / 2, 0], h: [x!, TURNTABLE.y1 / 2, z!] })),
  build(b) {
    const { r, h, y0, y1, half } = TURNTABLE;
    const s = b.part.state;
    Object.assign(s, { stellung: 0, winkel: 0, dreht: false, offen: 0 });
    const C = b.R.ColliderDesc;
    const table = b.body('spiegel', { kind: 'kinematic' });
    const touching = [new Touching(), new Touching(), new Touching()];
    const counted = new Map<BodyRef, number>();
    const knock = (t: Touching) => (c: ContactInfo): void => {
      t.onContact(c);
      if (!isHit(c) || counted.has(c.other.body)) return;
      counted.set(c.other.body, b.world.tick);
      s['offen'] = (s['offen'] as number) + 1;
    };
    b.collider(b.root, C.cylinder(h / 2, r), { material: 'metall', at: [0, h / 2, 0], onContact: knock(touching[0]!) });
    b.collider(table, C.cuboid(0.0045, (y1 - y0) / 2, half), { material: 'metall', at: [-0.0095, (y0 + y1) / 2, 0], onContact: knock(touching[1]!) });
    b.collider(table, C.cuboid(0.0025, (y1 - y0) / 2 - 0.004, 0.075), {
      material: 'glas', at: [-0.0025, (y0 + y1) / 2, 0], optics: 'mirror', onContact: knock(touching[2]!),
    });
    const yaw = (quarter: number) => qYaw(b.part.placement.yaw + 90 * (quarter % 4));
    let quarter = 0;
    let t = 0;
    let high = false;
    return {
      onSignal(on) {
        // A channel that is on from the start is announced twice.
        if (on && !high) s['offen'] = (s['offen'] as number) + 1;
        high = on;
      },
      tick() {
        if (counted.size > 0) {
          const near = new Set(touching.flatMap((x) => x.bodies()));
          for (const [body, last] of counted) {
            if (near.has(body)) counted.set(body, b.world.tick);
            else if (b.world.tick - last > GONE) counted.delete(body);
          }
        }
        if (!s['dreht']) {
          if (s['offen'] === 0) return;
          s['offen'] = (s['offen'] as number) - 1;
          s['dreht'] = true;
          t = 0;
          b.emit('trigger', { pos: b.toWorld([0, BEAM_Y, 0]) });
        }
        t++;
        const share = smooth(t / TURN);
        s['winkel'] = 90 * (quarter + share);
        // Ends on the table values, so errors do not add up from turn to turn.
        table.rb.setNextKinematicRotation(t === TURN ? yaw(quarter + 1) : qLerp(yaw(quarter), yaw(quarter + 1), share));
        if (t < TURN) return;
        quarter++;
        s['stellung'] = quarter % 4;
        s['dreht'] = false;
      },
    };
  },
});
