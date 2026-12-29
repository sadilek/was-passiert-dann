import type RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { DT, FLOOR_Y, GRAVITY } from './constants.ts';
import { add, dist, scale, sub, v3 } from './math.ts';
import type { V3 } from './math.ts';
import type { ColliderInfo, WaterJet } from './types.ts';
import type { SimWorld } from './world.ts';

/**
 * Water (docs/PARTS.md, "Wasserregel"). A jet falls in an arc until it meets something solid; there it leaves a round
 * puddle that stays for the rest of the run. Whatever has its contact point in the puddle is wet from then on: it does
 * not catch fire any more, and parts that want to know (`Wettable`) go out, drink or whatever they like.
 */
export const PUDDLE = {
  /** Radius when the first drop lands and after `grow` seconds. The grid keeps clear of 0.09: 8 cm are wet, 10 cm dry. */
  r0: 0.05, r: 0.09, grow: 1,
  /** Contact points this far below and above the ground under the puddle lie in it. */
  below: 0.02, above: 0.08,
};
/** Seconds per piece of the arc. */
const PIECE = 1 / 60;

/** Where a drop is `t` seconds after it left the rose. */
const drop = (o: V3, v: V3, t: number): V3 => v3(o.x + v.x * t, o.y + v.y * t - (GRAVITY / 2) * t * t, o.z + v.z * t);

/** Follows a jet to the first solid that counts. Returns the arc, and the seconds a drop needs to get there. */
function fall(w: SimWorld, j: WaterJet, counts: (c: ColliderInfo) => boolean): { path: V3[]; time: number; landed: boolean } {
  const o = j.origin();
  const v = j.velocity();
  const path = [o];
  for (let i = 1; ; i++) {
    const a = path[path.length - 1]!;
    const b = drop(o, v, i * PIECE);
    const d = sub(b, a);
    const l = dist(a, b);
    const hit = w.rapier.castRay(
      new w.R.Ray(a, scale(d, 1 / l)), l, true, w.R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined,
      (c: RAPIER.Collider) => {
        const info = w.colliderInfo(c);
        // Colliders that touch nothing are only there for laser beams.
        return !!info && info.part !== j.part && (c.collisionGroups() & 0xffff) !== 0 && counts(info);
      },
    );
    if (hit) {
      path.push(add(a, scale(d, hit.timeOfImpact / l)));
      return { path, time: (i - 1 + hit.timeOfImpact / l) * PIECE, landed: true };
    }
    path.push(b);
    if (b.y < FLOOR_Y) return { path, time: i * PIECE, landed: false };
  }
}

export function updateWater(w: SimWorld): void {
  if (w.jets.length === 0) return;
  for (const j of w.jets) {
    if (!j.active()) {
      if (j.since > 0) j.over += DT;
      continue;
    }
    j.since += DT;
    j.over = 0;
    j.path = fall(w, j, () => true).path;
    // Things that get wet let the water run down on them. Everything else that stands still keeps it off what is below.
    const { path, time, landed } = fall(w, j, (c) => !c.body.rb.isDynamic() && !w.wettables.some((g) => g.part === c.part));
    if (j.since < time) continue;
    j.puddle = landed
      ? { at: path[path.length - 1]!, r: Math.min(PUDDLE.r, PUDDLE.r0 + (PUDDLE.r - PUDDLE.r0) * ((j.since - time) / PUDDLE.grow)) }
      : null;
  }
  for (const { puddle, origin } of w.jets) {
    if (!puddle) continue;
    const lies = (p: V3): boolean => {
      const dx = p.x - puddle.at.x;
      const dz = p.z - puddle.at.z;
      const y = p.y - puddle.at.y;
      return dx * dx + dz * dz <= puddle.r * puddle.r && y >= -PUDDLE.below && y <= PUDDLE.above;
    };
    for (const g of w.wettables) {
      if (g.wet || !lies(g.pos()) || origin().y < g.pos().y + (g.rim ?? 0)) continue;
      g.wet = true;
      g.onWet();
    }
    for (const g of w.ignitables) if (!g.wet && g.soaks !== false && g.active() && lies(g.pos())) g.wet = true;
  }
}
