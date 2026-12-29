import type RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { len, qInv, qRot, v3 } from '../math.ts';
import { registerPart } from '../registry.ts';
import type { PartInstance } from '../types.ts';
import { IGNITE_R_ROUND, wakeAll } from './_feuer.ts';

const H = 0.05;
export const MELT_TIME = 3;
const STEPS = 12;
/** Width right before the rest splashes apart, as a share of the original. */
const LAST = 0.5;
/** It melts from the sides; the top stays above laser height (0.095), so a beam can melt it all the way through. */
const LAST_Y = 0.97;
const AXES = ['x', 'y', 'z'] as const;
/** Cosines: up to 10° off it lies on that side, up to 3° even while it still wobbles. */
const LEVEL = 0.985;
const STEADY = 0.9986;
/** Ticks from one step to the next when it makes up for the time in which it leaned. */
const CATCH_UP = 8;

/**
 * Block of ice, immovable while it lasts. Only the seconds under heat count; it does not freeze again.
 * state: melt 0…1 · groesse 1…0.5 current width as a share · done when gone · oben 'y', after a fall also '-y', 'x', '-x',
 * 'z' or '-z': its own axis that points up while it melts. This one keeps its length, the other two shrink.
 */
registerPart({
  id: 'eisblock', name: 'Eisblock', blurb: 'Hält, was er trägt. Bis ihm warm wird.', category: 'bau', yawStep: 90, loose: true,
  bounds: () => [{ c: [0, H, 0], h: [H, H, H] }],
  supports: () => [{ x: 0, z: 0, hx: H, hz: H, y: 2 * H, only: 'lose' }],
  build(b) {
    const st = b.part.state;
    st['melt'] = 0;
    st['groesse'] = 1;
    st['done'] = false;
    st['oben'] = 'y';
    let heated = false;
    let stage = 0;
    let next = 0;
    const body = b.body('eis', { kind: 'fixed' });
    const col = b.collider(body, b.R.ColliderDesc.cuboid(H, H, H), {
      material: 'eis', at: [0, H, 0],
      onBeam: () => {
        heated = true;
      },
    });
    /** The ice block this one stands on, if any: when that one starts to melt, this one has to come down. */
    let below: PartInstance | null | undefined;

    /** Half sizes and middle in its own axes. */
    const half = v3(H, H, H);
    const mid = v3(0, H, 0);
    let up: 'x' | 'y' | 'z' = 'y';
    let sign = 1;
    /**
     * Finds out what is up. False while it tips over or leans on something: then nobody knows on which side it will come to
     * lie, and what has melted off the wrong sides by then would be missing in height, so that the beam passed above it.
     */
    const lies = (): boolean => {
      if (body.rb.isFixed()) return true;
      const u = qRot(qInv(body.rb.rotation()), v3(0, 1, 0));
      const a = AXES.find((x) => Math.abs(u[x]) > LEVEL);
      if (!a || (Math.abs(u[a]) < STEADY && len(body.rb.angvel()) > 0.5)) return false;
      up = a;
      sign = u[a] < 0 ? -1 : 1;
      st['oben'] = sign < 0 ? `-${a}` : a;
      return true;
    };
    const resize = (t: number) => {
      const k = 1 - (1 - LAST) * t;
      const ky = 1 - (1 - LAST_Y) * t;
      st['groesse'] = k;
      // What it stands on is the end of the upright axis; the sides draw back to the middle.
      const foot = mid[up] - sign * half[up];
      for (const a of AXES) {
        // Never grows again, and draws back by two steps at the most if it has come to lie on another side in between.
        half[a] = Math.min(half[a], Math.max(H * (a === up ? ky : k), half[a] - (2 * H * (1 - LAST)) / STEPS));
      }
      mid[up] = foot + sign * half[up];
      col.setHalfExtents(half as RAPIER.Vector);
      col.setTranslationWrtParent(mid as RAPIER.Vector);
      wakeAll(b.world);
    };
    b.ignitable({
      // Fires on every heated tick, so exposure adds up.
      // Ice is wet anyway: water neither melts it nor keeps it from melting.
      pos: () => b.pointOn(body, [0, 0.02, 0]), radius: IGNITE_R_ROUND, time: 1e-6, soaks: false,
      active: () => body.alive && !st['done'],
      onIgnite: () => {
        heated = true;
      },
    });
    return {
      tick(dt) {
        if (st['done']) return;
        if (below === undefined) {
          below = null;
          for (const p of b.world.parts.values()) {
            if (p === b.part || p.def.id !== 'eisblock') continue;
            if (Math.abs(p.pos.y + 2 * H - b.part.pos.y) < 1e-3
              && Math.abs(p.pos.x - b.part.pos.x) < 2 * H && Math.abs(p.pos.z - b.part.pos.z) < 2 * H) below = p;
          }
        }
        if (below && (below.state['melt'] as number) > 0 && body.rb.isFixed()) {
          body.rb.setBodyType(b.R.RigidBodyType.Dynamic, true);
        }
        if (!heated) return;
        heated = false;
        if (st['melt'] === 0) b.emit('melt', { pos: b.pointOn(body, [0, H, 0]), strength: 0.3, data: { beginnt: true } });
        st['melt'] = Math.min(1, (st['melt'] as number) + dt / MELT_TIME);
        const s = Math.floor(st['melt'] * STEPS + 1e-9);
        if (st['melt'] >= 1 - 1e-9) {
          st['melt'] = 1;
          st['done'] = true;
          b.emit('melt', { pos: b.pointOn(body, [0, 0.02, 0]) });
          wakeAll(b.world);
          b.remove(body);
          b.defer(() => wakeAll(b.world));
        } else if (s > stage && b.world.tick >= next && lies()) {
          stage++;
          next = b.world.tick + CATCH_UP;
          resize(stage / STEPS);
        }
      },
    };
  },
});
