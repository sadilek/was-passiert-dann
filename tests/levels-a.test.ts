/** Levels 1–10: solvable as designed, not solvable by doing nothing, reproducible. Broad searches: `npm run levels`. */
import { beforeAll, describe, expect, it } from 'vitest';
import { Editor } from '../src/game/editor.ts';
import { Session } from '../src/game/session.ts';
import { LEVELS } from '../src/levels/index.ts';
import { checkPlacement, initPhysics, runLevel, SimWorld, withIds } from '../src/sim/index.ts';
import type { LevelDef, Placement } from '../src/sim/index.ts';

beforeAll(() => initPhysics());

const mine = LEVELS.filter((l) => l.n <= 10);
const problems = (l: LevelDef, placed: Placement[]) =>
  placed.flatMap((p, i) => checkPlacement(p, [...l.fixed, ...placed.filter((_, j) => j !== i)], l.area).map((x) => `${p.id} ${p.part}: ${x}`));

it('covers levels 1 to 10', () => {
  expect(mine.map((l) => l.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

describe.each(mine.map((l) => [l.n, l.title, l] as const))('Level %i „%s“', (_n, _title, l) => {
  const solution = withIds(l.solution);

  it('is built correctly', () => {
    expect(problems(l, solution)).toEqual([]);
    expect(l.fixed.flatMap((p) => checkPlacement(p, l.fixed.filter((o) => o !== p), l.area).map((x) => `${p.id}: ${x}`))).toEqual([]);
    expect(l.hints).toHaveLength(3);
    for (const text of [l.title, l.goalText, l.story, ...l.hints]) expect(text.length).toBeGreaterThan(0);
  });

  it('is solved by its solution, twice in exactly the same way', () => {
    const a = runLevel(l, solution);
    const b = runLevel(l, solution);
    expect(a.solved).toBe(true);
    expect(a.time).toBeGreaterThan(4.5);
    expect(a.time).toBeLessThan(25);
    expect([b.hash, b.time]).toEqual([a.hash, a.time]);
  });

  it('is not solved without parts', () => {
    expect(runLevel(l, []).solved).toBe(false);
  });
});

it('Flaschenzug: a ball that leaves the wall of the basket but still lies on its floor keeps its weight', () => {
  // Level 8: the second marble hits the inner wall of the basket first. The pulley has to go all the way up.
  const l = mine.find((x) => x.n === 8)!;
  const w = new SimWorld(l.fixed, withIds(l.solution));
  for (let i = 0; i < 240 * 5; i++) w.step();
  expect(w.part('zug').state['oben']).toBe(true);
  w.free();
});

it('Level 2: every piece snaps into its gap, whichever comes first', () => {
  const l = mine.find((x) => x.n === 2)!;
  for (const p of l.solution) {
    const s = new Session();
    s.load(l);
    const e = new Editor(s);
    const draft = { ...e.draft(l.inventory.find((i) => i.part === p.part)!), params: { ...p.params } };
    expect(e.joints([draft]).map((j) => j.group[0]!)).toContainEqual(expect.objectContaining({ x: p.x, y: p.y, z: p.z, yaw: p.yaw }));
  }
});

it('Level 10: the switch does not fit on the belt or the toaster, where the marble itself would throw it', () => {
  const l = mine.find((x) => x.n === 10)!;
  const others = [...l.fixed, ...withIds(l.solution).filter((p) => p.part === 'toaster')];
  for (const x of [-0.6, -0.4, -0.2, -0.1]) for (const z of [-0.4, -0.3]) for (const y of [0.2, 0.25]) {
    for (const yaw of [90, 270]) expect(checkPlacement({ id: 's', part: 'schalter', x, y, z, yaw, params: { channel: 'blau' } }, others, l.area)).not.toEqual([]);
  }
});
