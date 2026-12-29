/**
 * Is one part of the solution superfluous as soon as another one stands somewhere else? Takes every part away in turn and moves
 * every other one: close to its place in steps of 5 cm and 45°, on the rest of the table next to what stands there in steps of
 * 10 cm and 90°. Test players found level 113 (without the flower, the watering can 10 cm nearer to the beam) and level 53
 * (without the laser, the photocell as a stop behind the ball) this way; the other searches move too much at once or only balls.
 *
 *   npm run levels -- 113 --knapp 8000        (see validate-levels.ts; at most so many runs, the close places first)
 */
import { AREA, checkPlacement, getPart, GRID, restHeights, runLevel, snap, withIds } from '../src/sim/index.ts';
import type { LevelDef, Placement } from '../src/sim/index.ts';

export interface Knapp { ohne: string; versetzt: string; zahl: number; beispiel: string }

const CLOSE = 0.25, NEXT = 0.35;

export function knapp(level: LevelDef, max: number, until: number, rand: () => number): { laeufe: number; moeglich: number; funde: Knapp[] } {
  const area = level.area ?? AREA;
  const solution = withIds(level.solution);
  const fits = (p: Placement, others: Placement[]) => checkPlacement(p, [...level.fixed, ...others], area).length === 0;
  const shuffle = <T,>(a: T[]): T[] => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j]!, a[i]!];
    }
    return a;
  };
  type Try = { gone: Placement; moved: Placement; from: Placement; rest: Placement[] };
  const close: Try[] = [], far: Try[] = [];
  for (const gone of solution) {
    const left = solution.filter((s) => s !== gone);
    for (const from of left) {
      const rest = left.filter((s) => s !== from);
      // What stood on the missing part cannot be built without it.
      if (!rest.every((p) => fits(p, rest.filter((q) => q !== p)))) continue;
      const def = getPart(from.part);
      const others = [...level.fixed, ...rest];
      const add = (list: Try[], x: number, z: number, step: number) => {
        for (let turn = 0; turn < 360; turn += Math.max(step, def.yawStep)) {
          const yaw = (from.yaw + turn) % 360;
          for (const y of restHeights({ part: from.part, x, z, yaw, params: from.params }, others)) {
            // What hangs keeps its height above the ground.
            for (const h of def.floating && Math.abs(y - from.y) > 0.01 ? [y, from.y] : [y]) list.push({ gone, from, rest, moved: { ...from, x, z, y: snap(h), yaw } });
          }
        }
      };
      const n = Math.round(CLOSE / GRID);
      for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) add(close, snap(from.x + i * GRID), snap(from.z + j * GRID), 45);
      for (let x = snap(-area.hx); x <= area.hx; x = snap(x + 2 * GRID)) {
        for (let z = snap(-area.hz); z <= area.hz; z = snap(z + 2 * GRID)) {
          if (Math.abs(x - from.x) <= CLOSE && Math.abs(z - from.z) <= CLOSE) continue;
          if (others.some((o) => Math.hypot(o.x - x, o.z - z) < NEXT)) add(far, x, z, 90);
        }
      }
    }
  }
  const all = [...shuffle(close), ...shuffle(far)];
  const found = new Map<string, Knapp>();
  let laeufe = 0;
  for (const t of all) {
    if (laeufe >= max) break;
    if (!fits(t.moved, t.rest)) continue;
    laeufe++;
    const placed = [...t.rest, t.moved];
    if (!runLevel(level, placed, { until }).solved) continue;
    const key = `${t.gone.id} ${t.from.id}`;
    const f = found.get(key);
    if (f) f.zahl++;
    else found.set(key, { ohne: t.gone.part, versetzt: t.from.part, zahl: 1, beispiel: JSON.stringify(placed.map(({ part, x, y, z, yaw, params }) => ({ part, x, y, z, yaw, params }))) });
  }
  return { laeufe, moeglich: all.length, funde: [...found.values()].sort((a, b) => b.zahl - a.zahl) };
}
