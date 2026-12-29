import { add, scale, sq } from '../math.ts';
import { registerPart } from '../registry.ts';
import type { BodyRef } from '../types.ts';
import { dead, holdBalls, KANAL, spec, stackOn, Touching } from './strom.ts';

/** Launch velocities (forward, up). Every load gets exactly this velocity, whatever it weighs. */
export const TOASTER = { l: 0.28, w: 0.16, h: 0.2, delay: 2, hoch: [0, 3] as const, vorn: [1, 2.6] as const };
/** The toast accelerates over this many ticks, so nothing on it bounces or tilts. */
const N = 6;

registerPart({
  id: 'toaster', name: 'Toaster', blurb: 'Zwei Sekunden rösten, dann fliegt alles, was oben liegt.', category: 'strom', yawStep: 45,
  defaultParams: { channel: 'rot', wurf: 'hoch' },
  paramSpecs: [KANAL, spec('wurf', 'Wurf', ['hoch', 'senkrecht'], ['vorn', 'nach vorn'])],
  bounds: () => [{ c: [0, TOASTER.h / 2, 0], h: [TOASTER.l / 2, TOASTER.h / 2, TOASTER.w / 2] }],
  supports: () => [{ x: 0, z: 0, hx: 0.1, hz: 0.05, y: TOASTER.h, only: 'lose' }],
  build(b, p) {
    const s = b.part.state;
    s['heating'] = false;
    s['popped'] = false;
    s['rest'] = TOASTER.delay;
    const C = b.R.ColliderDesc;
    b.collider(b.root, C.roundCuboid(TOASTER.l / 2 - 0.01, TOASTER.h / 2 - 0.011, TOASTER.w / 2 - 0.01, 0.01), {
      material: 'metall', at: [0, TOASTER.h / 2 - 0.001, 0],
    });
    const toast = b.body('toast', { kind: 'kinematic' });
    const touching = new Touching();
    const col = dead(b.collider(toast, C.cuboid(0.12, 0.02, 0.06), {
      material: 'papier', at: [0, TOASTER.h - 0.02, 0], friction: 0.8, onContact: touching.onContact,
    }));
    col.setActiveCollisionTypes(b.R.ActiveCollisionTypes.DEFAULT);
    const [vx, vy] = TOASTER[p['wurf'] as 'hoch' | 'vorn'];
    const v = add(b.dirToWorld([vx, 0, 0]), { x: 0, y: vy, z: 0 });
    let left = Math.round(TOASTER.delay * 240);
    let k = 0;
    let load: BodyRef[] = [];
    return {
      onSignal(on) {
        if (!on || s['heating'] || s['popped']) return;
        s['heating'] = true;
        b.emit('click', { strength: 0.6 });
      },
      tick(dt) {
        if (k === 0) holdBalls(touching.colliders(), 40, dt, 6);
        if (s['heating']) {
          s['rest'] = --left / 240;
          if (left > 0) return;
          s['heating'] = false;
          s['popped'] = true;
          load = stackOn(b.world, touching.bodies());
          for (const o of load) o.rb.wakeUp();
          b.emit('launch', { pos: b.toWorld([0, TOASTER.h, 0]), strength: vy });
          k = 1;
        }
        if (k === 0) return;
        if (k <= N) {
          toast.rb.setNextKinematicTranslation(b.toWorld([0, ((vy * N) / 480) * sq(k / N), 0]));
          k++;
          return;
        }
        for (const o of load) {
          if (!o.alive) continue;
          o.rb.setLinvel(v, true);
          o.rb.setAngvel(scale(v, 0), true);
        }
        load = [];
        k = 0;
      },
    };
  },
});
