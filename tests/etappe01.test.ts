/** Levels 21–30: solvable as designed, every part needed, reproducible, track parts snap in. Broad searches: `npm run levels`. */
import { beforeAll, describe, expect, it } from 'vitest';
import { Editor } from '../src/game/editor.ts';
import { Session } from '../src/game/session.ts';
import { etappe01 } from '../src/levels/etappe01/index.ts';
import { checkPlacement, initPhysics, runLevel, SimWorld, withIds } from '../src/sim/index.ts';
import type { LevelDef, Placement } from '../src/sim/index.ts';

beforeAll(() => initPhysics());

const level = (n: number): LevelDef => etappe01.find((l) => l.n === n)!;
const problems = (l: LevelDef, placed: Placement[]) =>
  placed.flatMap((p, i) => checkPlacement(p, [...l.fixed, ...placed.filter((_, j) => j !== i)], l.area).map((x) => `${p.id} ${p.part}: ${x}`));
/** Smallest time in seconds between two balls passing the points; below 0.2 s both would take the same way. */
function spacing(l: LevelDef): number {
  const w = new SimWorld(l.fixed, withIds(l.solution));
  const at = new Map<string, number>();
  let min = Infinity;
  for (let i = 0; i < (l.timeout ?? 20) * 240; i++) {
    w.step();
    for (const e of w.drainEvents()) {
      if (e.type !== 'trigger' || e.partType !== 'weiche') continue;
      min = Math.min(min, (e.tick - (at.get(e.part) ?? -Infinity)) / 240);
      at.set(e.part, e.tick);
    }
  }
  w.free();
  return min;
}

it('covers levels 21 to 30', () => {
  expect(etappe01.map((l) => l.n)).toEqual([21, 22, 23, 24, 25, 26, 27, 28, 29, 30]);
});

describe.each(etappe01.map((l) => [l.n, l.title, l] as const))('Level %i „%s“', (_n, _title, l) => {
  const solution = withIds(l.solution);

  it('is built correctly', () => {
    expect(problems(l, solution)).toEqual([]);
    expect(l.fixed.flatMap((p) => checkPlacement(p, l.fixed.filter((o) => o !== p), l.area).map((x) => `${p.id}: ${x}`))).toEqual([]);
    expect(l.parParts).toBeLessThanOrEqual(l.solution.length);
  });

  it('has texts that can be read aloud', () => {
    expect(l.title.split(' ').length).toBeLessThanOrEqual(3);
    expect(l.hints).toHaveLength(3);
    for (const text of [l.title, l.goalText, l.story, ...l.hints]) expect(text).not.toMatch(/^.?$|[()„“"/]|\d|Kanal|z\. ?B\./);
  });

  it('is solved by its solution, twice in exactly the same way', () => {
    const a = runLevel(l, solution);
    const b = runLevel(l, solution);
    expect(a.solved).toBe(true);
    expect([b.hash, b.time]).toEqual([a.hash, a.time]);
  });

  it('needs every part of the solution', () => {
    expect(runLevel(l, []).solved).toBe(false);
    for (const p of solution) expect(runLevel(l, solution.filter((o) => o !== p)).solved, p.part).toBe(false);
  });
});

it.each([21, 23, 26, 30])('Level %i: balls pass the points at least 0.4 s apart', (n) => {
  expect(spacing(level(n))).toBeGreaterThanOrEqual(0.4 - 1e-6);
});

it.each([[21, 'weiche'], [21, 'kurve'], [30, 'weiche']] as const)('Level %i: %s snaps into its gap', (n, part) => {
  const l = level(n);
  const p = l.solution.find((o) => o.part === part)!;
  const s = new Session();
  s.load(l);
  const e = new Editor(s);
  const draft = { ...e.draft(l.inventory.find((i) => i.part === part)!), params: { ...p.params } };
  expect(e.joints([draft]).map((j) => j.group[0]!)).toContainEqual(expect.objectContaining({ x: p.x, y: p.y, z: p.z, yaw: p.yaw }));
});
