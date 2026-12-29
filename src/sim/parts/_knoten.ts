import { dist } from '../math.ts';
import type { V3 } from '../math.ts';
import type { HeatSource, Ignitable, PartInstance } from '../types.ts';
import type { SimWorld } from '../world.ts';
import { FLAME_R, HEAT_R } from './_feuer.ts';

/**
 * Where cords are tied to each other, to candles and to matches (docs/PARTS.md, "Zündregel"). Between cords fire passes
 * at these ties and nowhere else, in both directions, and the views draw a piece of cord at every one of them
 * (`render/views/_anschluss.ts`). So picture and effect cannot disagree.
 *
 * All of these parts are screwed to the table, so the ties follow from the layout alone.
 */
export interface Tie {
  /** Spot on a cord. */
  a: Ignitable;
  /** End of another cord, foot of a candle or head of a match. */
  b: Ignitable;
  d: number;
}
export interface Ties {
  list: Tie[];
  /** The spots of every cord, in order. */
  cords: Map<PartInstance, Ignitable[]>;
}

/** The spot closest to `at`. Equally close ones: the first along the cord, whatever the rounding of the part's rotation. */
export function nearestSpot(spots: Ignitable[], at: V3): Ignitable {
  let best = spots[0]!;
  let d = dist(best.pos(), at);
  for (const g of spots) {
    const e = dist(g.pos(), at);
    if (e < d - 1e-6) [best, d] = [g, e];
  }
  return best;
}

const known = new WeakMap<SimWorld, Ties>();
export function tiesOf(w: SimWorld): Ties {
  let out = known.get(w);
  if (!out) known.set(w, (out = findTies(w)));
  return out;
}

/**
 * For `Ignitable.accepts` of everything that cords are tied to: heat of a cord counts only if the two are tied. A flame
 * counts wherever it passes within its short reach, a glowing spot only if the tie is right there.
 */
export function heatedByCord(w: SimWorld, g: Ignitable, h: HeatSource): boolean {
  return tiesOf(w).list.some(({ a, b }) => {
    const [own, other] = a === g ? [a, b] : [b, a];
    return own === g && other.part === h.part && (h.radius === FLAME_R || dist(h.pos(), other.pos()) < 1e-6);
  });
}

function findTies(w: SimWorld): Ties {
  const cords = new Map<PartInstance, Ignitable[]>();
  for (const g of w.ignitables) {
    if (g.share !== undefined) cords.set(g.part, [...(cords.get(g.part) ?? []), g]);
  }
  const found: Tie[] = [];
  for (const [cord, spots] of cords) for (const b of w.ignitables) {
    if (!b.tie || b.part === cord) continue;
    const a = nearestSpot(spots, b.pos());
    const d = dist(a.pos(), b.pos());
    if (d <= HEAT_R + b.radius && !found.some((t) => t.a === b && t.b === a)) found.push({ a, b, d });
  }
  // One tie is enough where two cords meet: no second one further apart within 5 cm along both of them.
  const near = (p: Ignitable, q: Ignitable): boolean =>
    p === q || (p.part === q.part && p.share !== undefined && Math.abs(p.share - q.share!) * (cords.get(p.part)!.length - 1) < 1.5);
  const list: Tie[] = [];
  for (const t of found.sort((x, y) => x.d - y.d)) {
    if (!list.some((o) => o.d < t.d - 1e-5 && ((near(o.a, t.a) && near(o.b, t.b)) || (near(o.a, t.b) && near(o.b, t.a))))) list.push(t);
  }
  return { list, cords };
}
