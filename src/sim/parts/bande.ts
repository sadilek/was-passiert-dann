import type RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { DT } from '../constants.ts';
import { add, dot, scale, sub, v3 } from '../math.ts';
import { registerPart } from '../registry.ts';
import type { ContactInfo } from '../types.ts';
import { isBall } from './bahn.ts';

/**
 * Bumper: a thin board with felt on both faces between two posts, facing ±X (strip along Z). At yaw 45° it turns a rolling ball by 90°.
 * The strip is so thin that the ball turns one grid cell (0.05) before the part's origin: it leaves along a grid line again.
 */
export const BANDE = { half: 0.15, h: 0.1, strip: 0.003, post: 0.015, keep: 0.92 };

registerPart({
  id: 'bande', name: 'Bande', blurb: 'Wirft Kugeln zurück wie ein Spiegel das Licht.', category: 'bahn', yawStep: 45, floating: true,
  bounds: () => [
    { c: [0, 0.05, 0], h: [0.005, 0.05, 0.12] },
    { c: [0, 0.05, -0.135], h: [0.015, 0.05, 0.015] },
    { c: [0, 0.05, 0.135], h: [0.015, 0.05, 0.015] },
  ],
  build(b) {
    const n = b.dirToWorld([1, 0, 0]);
    const C = b.R.ColliderDesc;
    const Rule = b.R.CoefficientCombineRule;
    /**
     * A real cushion leaves the ball's old spin untouched, so the ball would curve away and leave at 68° instead of 90°.
     * Mirror the whole motion instead, spin included: angle in = angle out, and rolling stays rolling. The posts do the same,
     * so that a ball that is too wide for the strip (bowling ball) obeys the same rule.
     */
    const mirror = (c: ContactInfo, strip: boolean) => {
      if (!c.started || !isBall(b, c.other.body)) return;
      const ball = c.other.body;
      const v = ball.prevVel;
      const into = dot(v, n);
      const side = dot(sub(ball.prevPos, b.part.pos), n) > 0 ? 1 : -1;
      if (into * side >= 0 || Math.abs(into) < 0.05) return;
      const w = ball.rb.angvel();
      const mirrored = sub(v, scale(n, 2 * into));
      const spin = sub(scale(n, 2 * dot(w, n)), w);
      // The ball flew on for a fraction of the tick; mirror that part of the way too, so the turning point is exact.
      const free = add(ball.prevPos, scale(v, DT));
      const over = BANDE.strip + ball.rb.collider(0).radius() - side * dot(sub(free, b.part.pos), n);
      b.defer(() => {
        if (!ball.alive) return;
        if (strip && over > 0 && over < 0.03) {
          const p = add(free, scale(n, 2 * over * side));
          ball.rb.setTranslation(v3(p.x, ball.rb.translation().y, p.z), true);
        }
        ball.rb.setLinvel(v3(mirrored.x * BANDE.keep, ball.rb.linvel().y, mirrored.z * BANDE.keep), true);
        ball.rb.setAngvel(scale(spin, BANDE.keep), true);
      });
      b.emit('bounce', { pos: c.pos, strength: Math.abs(into) });
    };
    const slick = (d: RAPIER.ColliderDesc) => d.setFrictionCombineRule(Rule.Min).setRestitutionCombineRule(Rule.Max);
    for (const s of [-1, 1]) {
      b.collider(b.root, slick(C.cuboid(BANDE.post, 0.05, BANDE.post)), {
        material: 'holz', at: [0, 0.05, 0.135 * s], friction: 0.05, restitution: 0.5, onContact: (c) => mirror(c, false),
      });
    }
    b.collider(b.root, slick(C.cuboid(BANDE.strip, 0.045, 0.12)), {
      material: 'holz', at: [0, 0.055, 0], friction: 0.02, restitution: 0.8, onContact: (c) => mirror(c, true),
    });
  },
});
