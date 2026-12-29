/**
 * Looks for loopholes where a child finds them: parts at their most obvious places. The random search of validate-levels.ts
 * (--cheese) almost never hits these, because it spreads the parts evenly over the table; test players found all of
 * them by hand (a marble laid right on the last ramp, a block as a wedge, a curve instead of the points).
 *
 *   npm run levels -- 30 --nahe 1000        (see validate-levels.ts)
 *
 * Obvious places are: a free end of a track that the part fits to, a bowl, basket or groove, and close to a part that is
 * already there. Three searches: every part alone; the solution with one or two parts taken away and put somewhere else,
 * or replaced by what is left in the shelf; and any mixture of parts. A hit is reported unless it has the parts of the solution
 * about where the solution has them. Not every hit is a loophole: the same thought at another place is fine. Somebody has to
 * look at each kind once.
 */
import { Editor } from '../src/game/editor.ts';
import type { Session } from '../src/game/session.ts';
import { matches } from '../src/game/session.ts';
import { AREA, checkPlacement, getPart, restHeights, runLevel, snap, withIds } from '../src/sim/index.ts';
import type { InventoryItem, LevelDef, Placement } from '../src/sim/index.ts';

export interface Treffer { art: string; fehlt: number; teile: number; zahl: number; beispiel: string }
export interface Ergebnis { laeufe: number; wieLoesung: number; treffer: Treffer[] }

const BALLS = new Set(['murmel', 'stahlkugel', 'bowlingkugel', 'gummiball']);

/** `until`: seconds after which a run is given up. */
export function nahe(level: LevelDef, tries: number, rand: () => number, until = level.timeout): Ergebnis {
  const area = level.area ?? AREA;
  const solution = withIds(level.solution);
  const table = { level, placements: [] as Placement[], phase: 'build', on: () => () => {} };
  const editor = new Editor(table as unknown as Session);
  const pick = <T,>(a: readonly T[]): T => a[Math.floor(rand() * a.length)]!;
  let id = 0;

  const fits = (p: Placement, placed: Placement[]) => checkPlacement(p, [...level.fixed, ...placed], area).length === 0;
  const settings = (item: InventoryItem): Placement['params'][] => {
    let all: NonNullable<Placement['params']>[] = [{ ...item.params }];
    for (const s of getPart(item.part).paramSpecs ?? []) {
      if (!(s.key in (item.params ?? {}))) all = all.flatMap((q) => s.values.map((v) => ({ ...q, [s.key]: v.value })));
    }
    return all;
  };
  const draft = (item: InventoryItem, params: Placement['params']): Placement => ({ id: `n${id++}`, part: item.part, x: 0, y: 0, z: 0, yaw: 0, params });

  /** Ends of tracks, bowls, baskets, grooves. */
  const made = (d: Placement, placed: Placement[]): Placement[] => {
    table.placements = placed;
    return [...editor.joints([d]).map((j) => j.group[0]!), ...editor.seats([d]).map((s) => ({ ...d, x: s.x, y: s.y, z: s.z })).filter((p) => fits(p, placed))];
  };
  /** Somewhere close to another part. */
  const near = (d: Placement, placed: Placement[]): Placement | null => {
    const def = getPart(d.part);
    const ball = BALLS.has(d.part);
    const reach = ball ? 0.45 : 0.3;
    const others = [...level.fixed, ...placed];
    const step = Math.max(def.yawStep, 45);
    for (let i = 0; i < 40; i++) {
      const o = pick(others);
      const [x, z] = [snap(o.x + (rand() * 2 - 1) * reach), snap(o.z + (rand() * 2 - 1) * reach)];
      // Up on things rather than on the bare table.
      const height = rand() < 0.6 ? 1 : rand();
      const level = def.floating && rand() < 0.5;
      const yaw = def.yawStep >= 360 ? 0 : (Math.floor((rand() * 360) / step) * step) % 360;
      const hs = restHeights({ ...d, x, z, yaw }, others);
      if (!hs.length) continue;
      const y = level ? snap(o.y) : hs[Math.min(hs.length - 1, Math.floor(height * hs.length))]!;
      const p = { ...d, x, y, z, yaw };
      if (fits(p, placed)) return p;
    }
    return null;
  };
  const somewhere = (item: InventoryItem, placed: Placement[]): Placement | null => {
    const d = draft(item, pick(settings(item)));
    const special = rand() < 0.6 ? made(d, placed) : [];
    return special.length ? pick(special) : near(d, placed);
  };

  const same = (a: Placement, b: Placement) => a.part === b.part && Math.hypot(a.x - b.x, a.z - b.z) <= 0.16 && Math.abs(a.y - b.y) < 0.12;
  const found = new Map<string, Treffer>();
  const seen = new Set<string>();
  const out: Ergebnis = { laeufe: 0, wieLoesung: 0, treffer: [] };
  const attempt = (placed: Placement[]) => {
    const text = JSON.stringify(placed.map(({ part, x, y, z, yaw, params }) => ({ part, x, y, z, yaw, params })));
    if (!placed.length || seen.has(text)) return;
    seen.add(text);
    out.laeufe++;
    if (!runLevel(level, placed, { until }).solved) return;
    const rest = [...placed];
    const missing = solution.filter((s) => {
      const i = rest.findIndex((p) => same(p, s));
      if (i >= 0) rest.splice(i, 1);
      return i < 0;
    });
    if (!missing.length) {
      out.wieLoesung++;
      return;
    }
    const names = (l: Placement[]) => l.map((p) => p.part).sort().join(' + ');
    const art = `ohne ${names(missing)}${rest.length ? `, dafür woanders ${names(rest)}` : ''}`;
    const known = found.get(art);
    if (known) {
      known.zahl++;
      if (text.length < known.beispiel.length) known.beispiel = text;
    } else found.set(art, { art, fehlt: missing.length, teile: placed.length, zahl: 1, beispiel: text });
  };

  // 1. Every part alone.
  for (const item of level.inventory) {
    for (const params of settings(item)) {
      for (const p of made(draft(item, params), [])) attempt([p]);
      for (let i = 0; i < 40; i++) {
        const p = near(draft(item, params), []);
        if (p) attempt([p]);
      }
    }
  }
  const shelf = (placed: Placement[]): InventoryItem[] => {
    const left = level.inventory.flatMap((i) => Array.from({ length: i.count }, () => i));
    for (const p of placed) {
      const i = left.findIndex((q) => matches(q, p));
      if (i >= 0) left.splice(i, 1);
    }
    return left;
  };
  const fill = (placed: Placement[], count: number) => {
    const all = [...placed];
    for (let i = 0; i < count; i++) {
      const left = shelf(all);
      if (!left.length) break;
      const p = somewhere(pick(left), all);
      if (p) all.push(p);
    }
    // What stood on a part that is gone hangs in the air now.
    return all.every((p) => fits(p, all.filter((q) => q !== p))) ? all : [];
  };
  for (let i = 0; i < tries; i++) {
    if (i % 3) {
      // 2. Almost the solution.
      const away = Math.min(solution.length, 1 + Math.floor(rand() * 2));
      const kept = [...solution];
      for (let k = 0; k < away; k++) kept.splice(Math.floor(rand() * kept.length), 1);
      attempt(fill(kept, Math.floor(rand() * (away + 1))));
    } else attempt(fill([], 2 + Math.floor(rand() * Math.max(1, solution.length - 1)))); // 3. Any mixture.
  }
  out.treffer = [...found.values()].sort((a, b) => a.teile - b.teile || b.fehlt - a.fehlt || b.zahl - a.zahl);
  return out;
}
