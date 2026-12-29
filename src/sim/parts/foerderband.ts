import { add, dot, scale, sub } from '../math.ts';
import { registerPart } from '../registry.ts';
import { approach, dead, holdBalls, KANAL, spec, Touching } from './strom.ts';

/**
 * Conveyor belt, top at exactly 0.1. Everything on it takes on 0.3 m/s towards +X. Balls are braked as well (their real
 * counterpart would roll backwards on the belt), and a ball that comes in from the side is caught. While the belt runs, balls
 * drift to its centre line as in a shallow trough: off-centre they would get stuck on the rim of a rail that joins flush.
 */
export const BELT = { l: 0.5, w: 0.14, h: 0.1, belt: 0.12, speed: 0.3, accel: 0.6, centre: 5 };
const T = 0.012;
const R = 0.004;

registerPart({
  id: 'foerderband', name: 'Förderband', blurb: 'Bringt alles gemächlich voran.', category: 'strom', yawStep: 45, floating: true,
  defaultParams: { channel: 'rot', dauer: true },
  paramSpecs: [KANAL, spec('dauer', 'Antrieb', [true, 'läuft immer'], [false, 'nur bei Strom'])],
  bounds: () => [{ c: [0, BELT.h / 2, 0], h: [BELT.l / 2, BELT.h / 2, BELT.w / 2] }],
  supports: () => [{ x: 0, z: 0, hx: BELT.l / 2, hz: BELT.belt / 2, y: BELT.h, moving: true }],
  build(b, p) {
    const s = b.part.state;
    s['on'] = p['dauer'] === true;
    s['speed'] = 0;
    s['phase'] = 0;
    const C = b.R.ColliderDesc;
    b.collider(b.root, C.cuboid(BELT.l / 2 - 0.01, 0.036, BELT.belt / 2), { material: 'metall', at: [0, 0.04, 0] });
    for (const z of [-1, 1]) {
      b.collider(b.root, C.cuboid(BELT.l / 2 - 0.01, 0.047, 0.004), { material: 'metall', at: [0, 0.05, z * (BELT.w / 2 - 0.004)] });
    }
    // The belt slab is told to move by v·dt every step and put back afterwards: contacts see a moving surface, the
    // slab itself never leaves its place.
    const belt = b.body('band', { kind: 'kinematic' });
    const touching = new Touching();
    const col = dead(b.collider(belt, C.roundCuboid(BELT.l / 2 - R, T / 2 - R, BELT.belt / 2 - R, R), {
      material: 'gummi', at: [0, BELT.h - T / 2, 0], friction: 0.9, onContact: touching.onContact,
    }));
    col.setActiveCollisionTypes(b.R.ActiveCollisionTypes.DEFAULT);
    const home = belt.rb.translation();
    const dir = b.dirToWorld([1, 0, 0]);
    const side = b.dirToWorld([0, 0, 1]);
    return {
      onSignal(on) {
        if (!p['dauer']) s['on'] = on;
      },
      tick(dt) {
        const v = approach(s['speed'] as number, s['on'] ? BELT.speed : 0, BELT.accel * dt);
        if (v !== s['speed']) for (const o of touching.bodies()) o.rb.wakeUp();
        s['speed'] = v;
        holdBalls(touching.colliders(), 40, dt, 8, side);
        if (v === 0) return;
        for (const c of touching.colliders()) {
          if (c.collider.shapeType() !== b.R.ShapeType.Ball) continue;
          const off = dot(sub(c.body.rb.translation(), home), side);
          const vel = c.body.rb.linvel();
          const want = -BELT.centre * off;
          // Fast balls are braked by holdBalls first; this only guides those that ride along.
          if (Math.abs(dot(vel, side) - want) < 0.3) c.body.rb.setLinvel(add(vel, scale(side, want - dot(vel, side))), true);
        }
        s['phase'] = (s['phase'] as number) + v * dt;
        belt.rb.setNextKinematicTranslation(add(home, scale(dir, v * dt)));
        b.defer(() => belt.rb.setTranslation(home, true));
      },
    };
  },
});
