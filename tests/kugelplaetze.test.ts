import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { allParts, checkPlacement, getPart, initPhysics, SimWorld, supportHeights } from '../src/sim/index.ts';
import type { Params, Placement } from '../src/sim/index.ts';

/** Where the editor lets a ball lie, it lies on the part, not in it. */

beforeAll(() => initPhysics());

const BALLS = ['murmel', 'stahlkugel', 'gummiball', 'bowlingkugel'];
const r2 = (v: number) => Math.round(v * 100) / 100 + 0;
const variants = (id: string): Params[] => (getPart(id).paramSpecs ?? []).filter((s) => s.key !== 'channel')
  .reduce<Params[]>((all, s) => all.flatMap((p) => s.values.map((v) => ({ ...p, [s.key]: v.value }))), [{}]);

/** All places on, in and under a part that a ball may take. */
function places(part: Placement, ball: string): Placement[] {
  const out: Placement[] = [];
  for (let i = -7; i <= 7; i++) for (let k = -7; k <= 7; k++) {
    const [x, z] = [r2(i * 0.05), r2(k * 0.05)];
    for (const y of supportHeights(x, z, [part], 'kugeln')) {
      const p = { id: 'b', part: ball, x, y, z, yaw: 0 };
      // Next to a part on the bare table only the box test counts, and that one marble shows.
      if ((y > 0 || ball === 'murmel') && !checkPlacement(p, [part]).length) out.push(p);
    }
  }
  return out;
}

describe('Plätze für Kugeln', () => {
  const parts = allParts().filter((d) => d.category !== 'kugeln').map((d) => d.id);

  it.each(parts)('%s: keine Kugel steckt im Körper', (id) => {
    for (const params of variants(id)) for (const y of getPart(id).floating ? [0, 0.3] : [0]) for (const kind of BALLS) {
      const part = { id: 'p', part: id, x: 0, y, z: 0, yaw: 0, params };
      for (const at of places(part, kind)) {
        const w = new SimWorld([part, at]);
        const col = w.part('b').bodies.get('kugel')!.rb.collider(0);
        const [c, r] = [col.translation(), col.radius()];
        let near = Infinity;
        w.rapier.forEachCollider((o) => {
          if (o.handle === col.handle || o.isSensor()) return;
          const q = o.projectPoint(c, true)!;
          near = Math.min(near, q.isInside ? 0 : Math.hypot(q.point.x - c.x, q.point.y - c.y, q.point.z - c.z));
        });
        w.free();
        // On sharp edges the ball is put down up to a quarter of its radius too low; the first steps push it out gently.
        expect(near / r, `${kind} auf ${id} ${JSON.stringify(params)} bei ${at.x}/${r2(at.y - y)}/${at.z}`).toBeGreaterThan(0.7);
      }
    }
  });

  // Not on a bend: in level 38 the ball would skip the whole machine there. The editor lets it lie next to the bend instead.
  it.each(['schiene', 'rampe', 'weiche', 'klappbruecke'])('%s: trägt eine Kugel über ihre ganze Länge', (id) => {
    for (const params of variants(id)) {
      if (params['ruhe'] === 'oben') continue;
      const part = { id: 'p', part: id, x: 0, y: 0.3, z: 0, yaw: 0, params };
      const w = new SimWorld([part]);
      const solid = w.part('p');
      // Lane of the track: a marble from above touches it and has the walls on both sides.
      for (let i = -5; i <= 5; i++) for (let k = -5; k <= 5; k++) {
        const [x, z] = [r2(i * 0.05), r2(k * 0.05)];
        const down = (dx: number, dz: number): number => {
          let top = -Infinity;
          w.rapier.forEachCollider((o) => {
            if (o.isSensor() || ![...solid.bodies.values()].some((b) => b.rb.handle === o.parent()?.handle)) return;
            const t = o.castRay(new RAPIER.Ray({ x: x + dx, y: 2, z: z + dz }, { x: 0, y: -1, z: 0 }), 2, true);
            if (t >= 0) top = Math.max(top, 2 - t);
          });
          return top;
        };
        const mid = down(0, 0);
        const round = Array.from({ length: 8 }, (_, n) => down(0.03 * Math.cos((n * Math.PI) / 4), 0.03 * Math.sin((n * Math.PI) / 4)));
        const sides = [0, 1, 2, 3].filter((n) => round[n]! > mid + 0.004 && round[n + 4]! > mid + 0.004).length;
        if (mid < 0.3 || mid > 0.56 || !sides || round.some((h) => h === -Infinity)) continue;
        expect(supportHeights(x, z, [part], 'kugeln').length, `${id} ${JSON.stringify(params)} bei ${x}/${z}`).toBeGreaterThan(1);
      }
      w.free();
    }
  });
});
