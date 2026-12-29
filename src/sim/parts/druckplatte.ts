import { registerPart } from '../registry.ts';
import { toLocal } from './mechanik.ts';
import { approach, dead, holdBalls, KANAL, spec, stackOn, Touching } from './strom.ts';

/**
 * On while at least `gewicht` kg rest on it. The load is the mass of everything that touches the plate plus whatever
 * stands on that, so impacts and bouncing contacts do not blur the threshold. The felt stops balls of up to about 1.4 m/s.
 */
const HOLD = 0.15;
const H = 0.006;
/** Half size of the felt top that brakes balls; the slopes around it do not. Wheels are balls, too, but roll on. */
const TOP = 0.05;

registerPart({
  id: 'druckplatte', name: 'Druckplatte', blurb: 'Gibt Strom, solange genug Gewicht darauf liegt.', category: 'strom', yawStep: 90,
  defaultParams: { channel: 'rot', gewicht: 0.2 },
  paramSpecs: [KANAL, spec('gewicht', 'Gewicht', [0.2, 'ab 0,2 kg'], [1, 'ab 1 kg'], [3, 'ab 3 kg'])],
  bounds: () => [{ c: [0, H / 2, 0], h: [0.075, H / 2, 0.075] }],
  build(b, p) {
    const s = b.part.state;
    s['on'] = false;
    s['kg'] = 0;
    s['druck'] = 0;
    const touching = new Touching();
    const pts: number[] = [];
    // Flat pyramid: 25 mm wide slopes that even a slow marble climbs.
    for (const [r, y] of [[0.075, 0], [TOP, H]] as const) {
      for (const [x, z] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) pts.push(x * r, y, z * r);
    }
    dead(b.collider(b.root, b.R.ColliderDesc.convexHull(new Float32Array(pts))!, {
      material: 'stoff', friction: 0.8, onContact: touching.onContact,
    }));
    const plate = b.body('platte', { kind: 'kinematic' });
    let held = 0;
    return {
      tick(dt) {
        const on = touching.colliders();
        holdBalls(on.filter((o) => {
          if (o.body.rb.numColliders() > 1) return false;
          const l = toLocal(b.part, o.body.rb.translation());
          return Math.abs(l.x) < TOP && Math.abs(l.z) < TOP;
        }), 40, dt, 6);
        let kg = 0;
        if (on.length) for (const o of stackOn(b.world, touching.bodies())) kg += o.rb.mass();
        s['kg'] = kg;
        if (kg >= (p['gewicht'] as number) - 1e-3) held = HOLD;
        else held = Math.max(0, held - dt);
        const now = held > 0;
        if (now !== s['on']) {
          s['on'] = now;
          b.emit('click', { strength: 0.5 });
          b.setSignal(now);
        }
        const d = approach(s['druck'] as number, now ? 1 : 0, dt / 0.06);
        if (d !== s['druck']) plate.rb.setNextKinematicTranslation(b.toWorld([0, -0.003 * d, 0]));
        s['druck'] = d;
      },
    };
  },
});
