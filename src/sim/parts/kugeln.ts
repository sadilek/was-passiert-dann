import type RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { v3 } from '../math.ts';
import { registerPart } from '../registry.ts';
import type { MaterialId, PartDef } from '../types.ts';

/** A ball that is put down up to this far above or inside a sloping track lies on it when the run starts. */
const SETTLE = 0.06;

function ball(o: {
  id: string; name: string; blurb: string; r: number; material: MaterialId; density?: number; ferrous?: boolean;
  restitution?: number; bouncy?: boolean; windArea?: number;
}): PartDef {
  return registerPart({
    id: o.id, name: o.name, blurb: o.blurb, category: 'kugeln', yawStep: 360,
    bounds: () => [{ c: [0, o.r, 0], h: [o.r, o.r, o.r] }],
    build(b) {
      const body = b.body('kugel', {
        at: [0, o.r, 0], ccd: true, angularDamping: 0.15, linearDamping: 0.02,
        ...(o.ferrous ? { ferrous: true } : {}), windArea: o.windArea ?? Math.PI * o.r * o.r * 0.5,
      });
      const desc = b.R.ColliderDesc.ball(o.r);
      if (o.bouncy) desc.setRestitutionCombineRule(b.R.CoefficientCombineRule.Max);
      const col = b.collider(body, desc, {
        material: o.material, ...(o.density ? { density: o.density } : {}),
        ...(o.restitution !== undefined ? { restitution: o.restitution } : {}),
        ...(o.material === 'glas' ? { optics: 'clear' as const } : {}),
      });
      return {
        /**
         * The grid knows only 5-cm heights, rails slope in between: lower (or lift) the ball onto what is under it. World
         * queries work only after the first step, so this asks the few hundred colliders one by one.
         */
        settle() {
          const p = body.rb.translation();
          const id = { x: 0, y: 0, z: 0, w: 1 };
          const solids: RAPIER.Collider[] = [];
          b.world.rapier.forEachCollider((c) => {
            if (c.handle !== col.handle && !c.isSensor() && c.collisionGroups() === col.collisionGroups()) solids.push(c);
          });
          const slim = new b.R.Ball(o.r - 0.0005);
          const blocked = (y: number) => solids.some((c) => c.intersectsShape(slim, v3(p.x, y, p.z), id));
          const from = blocked(p.y) ? p.y + SETTLE : p.y;
          if (from > p.y && blocked(from)) return;
          let fall = SETTLE;
          const full = new b.R.Ball(o.r);
          for (const c of solids) {
            const hit = c.castShape(v3(), full, v3(p.x, from, p.z), id, v3(0, -1, 0), 0, SETTLE, true);
            if (hit) fall = Math.min(fall, hit.time_of_impact);
          }
          const to = v3(p.x, from - fall, p.z);
          if (fall === SETTLE || Math.abs(to.y - p.y) < 0.0005) return;
          body.rb.setTranslation(to, true);
          body.prevPos = to;
        },
      };
    },
  });
}

ball({ id: 'murmel', name: 'Glasmurmel', blurb: 'Leicht, glatt und schnell.', r: 0.03, material: 'glas' });
ball({
  id: 'stahlkugel', name: 'Stahlkugel', blurb: 'Schwer und magnetisch. Wirft fast alles um.', r: 0.035,
  material: 'stahl', ferrous: true,
});
ball({
  id: 'gummiball', name: 'Gummiball', blurb: 'Springt, wohin er nicht soll. Oder doch?', r: 0.05,
  material: 'gummi', density: 250, restitution: 0.85, bouncy: true, windArea: 0.02,
});
ball({ id: 'bowlingkugel', name: 'Bowlingkugel', blurb: 'Sehr schwer. Nicht auf die Füße fallen lassen.', r: 0.09, material: 'plastik', density: 1300, restitution: 0.1 });
