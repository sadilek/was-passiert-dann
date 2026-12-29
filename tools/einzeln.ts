/**
 * What does a single ball do on its own? Lays every ball of the shelf on every place of the table, one at a time, and notes
 * which goals it reaches that nothing reaches without it. A test player won level 30 with a marble that had missed the
 * belt and lay on the ledge below it; neither the random search nor tools/nahe.ts had tried that place.
 *
 *   npm run levels -- 30 --einzeln          (see validate-levels.ts)
 *
 * Every hit is then put into the solution in place of its ball: does it still win with one or two of the other parts
 * missing, or with a part of the shelf in place of another? That is a loophole. A goal that a ball reaches alone is not one by
 * itself (it may well be the idea of the level), so those are only listed.
 *
 * A ball that only skips a step in between (presses a plate, turns a mirror) reaches no goal alone and is missed by this.
 * `--gruendlich` therefore also puts every ball on every place of the solution with one other part missing. Takes up to half
 * an hour per level.
 */
import { AREA, checkPlacement, getPart, goalMet, GRID, runLevel, SimWorld, snap, supportHeights, supportKind, TICK_RATE, withIds } from '../src/sim/index.ts';
import type { InventoryItem, LevelDef, Placement } from '../src/sim/index.ts';

export interface Fund { kugel: string; ziele: string; plaetze: number; wieLoesung: boolean; beispiel: string; loch?: string }

const BALLS = new Set(['murmel', 'stahlkugel', 'bowlingkugel', 'gummiball']);

export function einzeln(level: LevelDef, until: number, gruendlich = false): { laeufe: number; funde: Fund[] } {
  const area = level.area ?? AREA;
  const solution = withIds(level.solution);
  let laeufe = 0;

  /** Numbers of the goals that are reached at some time. */
  const reached = (placed: Placement[]): Set<number> => {
    laeufe++;
    const w = new SimWorld(level.fixed, placed);
    const got = new Set<number>();
    for (let i = 0; i < until * TICK_RATE; i++) {
      w.step();
      w.drainEvents();
      if (i % 8 === 0) level.goal.forEach((g, k) => got.has(k) || (goalMet(w, [g]) && got.add(k)));
      if (got.size === level.goal.length) break;
    }
    w.free();
    return got;
  };
  const valid = (all: Placement[]) => all.every((p) => checkPlacement(p, [...level.fixed, ...all.filter((q) => q !== p)], area).length === 0);
  const wins = (all: Placement[]) => {
    if (!valid(all)) return false;
    laeufe++;
    return runLevel(level, all, { until: until + 1 }).solved;
  };

  const before = reached([]);
  const funde: Fund[] = [];
  for (const item of level.inventory.filter((i) => BALLS.has(i.part))) {
    const effect = (p: Placement) => [...reached([p])].filter((k) => !before.has(k)).sort((a, b) => a - b).map((k) => level.goal[k]!.part).join(' + ');
    // What the balls of the solution do on their own is no news, wherever they lie.
    const intended = new Set(solution.filter((s) => s.part === item.part && !checkPlacement(s, level.fixed, area).length).map(effect));
    const spots: { p: Placement; key: string }[] = [];
    for (let ix = Math.ceil(-area.hx / GRID); ix <= area.hx / GRID; ix++) {
      for (let iz = Math.ceil(-area.hz / GRID); iz <= area.hz / GRID; iz++) {
        const [x, z] = [snap(ix * GRID), snap(iz * GRID)];
        for (const y of supportHeights(x, z, level.fixed, supportKind(item.part))) {
          // A ball on the bare table only matters if something hits it, there every other place will do.
          if (y === 0 && (ix % 2 || iz % 2)) continue;
          const p: Placement = { id: 'e', part: item.part, x, y, z, yaw: 0, params: { ...item.params } };
          if (checkPlacement(p, level.fixed, area).length) continue;
          const key = effect(p);
          if (key) spots.push({ p, key });
        }
      }
    }
    if (gruendlich) {
      const own = solution.filter((s) => s.part === item.part);
      const bases = own.map((s) => solution.filter((q) => q !== s));
      if (own.length < item.count) bases.push(solution);
      const hits = new Map<string, { n: number; text: string }>();
      for (const base of bases) {
        for (const r of base.filter((q) => q.part !== item.part)) {
          const rest = base.filter((q) => q !== r);
          if (!valid(rest)) continue;
          for (let ix = Math.ceil(-area.hx / GRID); ix <= area.hx / GRID; ix++) {
            for (let iz = Math.ceil(-area.hz / GRID); iz <= area.hz / GRID; iz++) {
              const [x, z] = [snap(ix * GRID), snap(iz * GRID)];
              for (const y of supportHeights(x, z, [...level.fixed, ...rest], supportKind(item.part))) {
                const p: Placement = { id: 'e', part: item.part, x, y, z, yaw: 0, params: { ...item.params } };
                if (checkPlacement(p, [...level.fixed, ...rest], area).length) continue;
                laeufe++;
                if (!runLevel(level, [p, ...rest], { until: until + 1 }).solved) continue;
                const h = hits.get(r.part) ?? { n: 0, text: JSON.stringify([p, ...rest].map(({ part, x, y, z, yaw, params }) => ({ part, x, y, z, yaw, params }))) };
                h.n++;
                hits.set(r.part, h);
              }
            }
          }
        }
      }
      for (const [part, h] of hits) funde.push({ kugel: item.part, ziele: 'alles', plaetze: h.n, wieLoesung: false, beispiel: 'siehe unten', loch: `gewinnt ohne ${part}: ${h.text}` });
    }
    // Neighbouring places with the same effect are one find.
    while (spots.length) {
      const group = [spots.shift()!];
      for (let i = 0; i < group.length; i++) {
        for (let j = spots.length - 1; j >= 0; j--) {
          const [a, b] = [group[i]!, spots[j]!];
          if (a.key === b.key && Math.hypot(a.p.x - b.p.x, a.p.z - b.p.z) < 0.16 && Math.abs(a.p.y - b.p.y) < 0.12) group.push(...spots.splice(j, 1));
        }
      }
      const wieLoesung = intended.has(group[0]!.key);
      const middle = group[Math.floor(group.length / 2)]!.p;
      const loch = runLevel(level, [middle], { until: until + 1 }).solved && solution.length > 1 ? 'gewinnt ganz allein' : easier([group[0]!.p, middle, group.at(-1)!.p].filter((p) => !solution.some((s) => s.part === p.part && Math.hypot(s.x - p.x, s.y - p.y, s.z - p.z) < 0.08)), item);
      funde.push({ kugel: item.part, ziele: group[0]!.key, plaetze: group.length, wieLoesung, beispiel: `${middle.x}/${middle.y}/${middle.z}`, loch });
    }
  }

  /** The solution with a ball of it at one of these places: which other parts are not needed any more? */
  function easier(places: Placement[], item: InventoryItem): string | undefined {
    const others = level.inventory.filter((i) => !BALLS.has(i.part));
    for (const p of new Set(places)) {
      const own = solution.filter((s) => s.part === item.part);
      const starts = own.map((s) => solution.filter((q) => q !== s));
      if (own.length < item.count) starts.push(solution);
      for (const rest of starts) {
        const say = (gone: Placement[], extra = '') => `gewinnt ohne ${gone.map((g) => g.part).join(' + ')}${extra}: ${JSON.stringify([p, ...rest.filter((r) => !gone.includes(r))].map(({ part, x, y, z, yaw, params }) => ({ part, x, y, z, yaw, params })))}`;
        for (let i = 0; i < rest.length; i++) {
          for (let j = i; j < rest.length; j++) {
            const gone = i === j ? [rest[i]!] : [rest[i]!, rest[j]!];
            // One ball instead of another of its kind is the solution moved, not a shorter one.
            if (gone.every((g) => g.part === p.part)) continue;
            if (wins([p, ...rest.filter((r) => !gone.includes(r))])) return say(gone);
          }
        }
        for (const r of rest) {
          for (const q of others.filter((o) => o.part !== r.part && level.solution.filter((s) => s.part === o.part).length < o.count)) {
            let all: NonNullable<Placement['params']>[] = [{ ...q.params }];
            for (const s of getPart(q.part).paramSpecs ?? []) if (!(s.key in (q.params ?? {}))) all = all.flatMap((o) => s.values.map((v) => ({ ...o, [s.key]: v.value })));
            for (const params of all) {
              for (const turn of [0, 90, 180, 270]) {
                if (wins([p, ...rest.filter((o) => o !== r), { ...r, id: 'x', part: q.part, yaw: (r.yaw + turn) % 360, params }])) return say([r], ` (dafür ${q.part})`);
              }
            }
          }
        }
      }
    }
    return undefined;
  }
  return { laeufe, funde: funde.sort((a, b) => Number(!!b.loch) - Number(!!a.loch) || Number(a.wieLoesung) - Number(b.wieLoesung)) };
}
