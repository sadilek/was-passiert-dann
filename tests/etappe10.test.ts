/** Levels 111–120: solvable as designed, every part needed, reproducible, track parts snap in. Broad searches: `npm run levels`. */
import { beforeAll, describe, expect, it } from 'vitest';
import { Editor } from '../src/game/editor.ts';
import { Session } from '../src/game/session.ts';
import { etappe10 } from '../src/levels/etappe10/index.ts';
import { checkPlacement, initPhysics, runLevel, withIds } from '../src/sim/index.ts';
import type { LevelDef, Placement } from '../src/sim/index.ts';

beforeAll(() => initPhysics());

const level = (n: number): LevelDef => etappe10.find((l) => l.n === n)!;
const problems = (l: LevelDef, placed: Placement[]) =>
  placed.flatMap((p, i) => checkPlacement(p, [...l.fixed, ...placed.filter((_, j) => j !== i)], l.area).map((x) => `${p.id} ${p.part}: ${x}`));

it('covers levels 111 to 120', () => {
  expect(etappe10.map((l) => l.n)).toEqual([111, 112, 113, 114, 115, 116, 117, 118, 119, 120]);
});

it('uses each of the ten new parts', () => {
  const used = new Set(etappe10.flatMap((l) => [...l.fixed, ...l.solution].map((p) => p.part)));
  for (const part of ['weiche', 'blasebalg', 'giesskanne', 'blume', 'drehspiegel', 'hoerrohr', 'paternoster', 'klappbruecke', 'kuckucksuhr', 'relais']) expect(used, part).toContain(part);
});

describe.each(etappe10.map((l) => [l.n, l.title, l] as const))('Level %i „%s“', (_n, _title, l) => {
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
  }, 60_000);

  it('needs every part of the solution', () => {
    expect(runLevel(l, []).solved).toBe(false);
    for (const p of solution) expect(runLevel(l, solution.filter((o) => o !== p)).solved, p.part).toBe(false);
  }, 60_000);
});

it('Level 115: a magnet without an ear never drops the ball into the basket', () => {
  const l = level(115);
  const [magnet] = l.solution;
  for (const ruhe of ['an', 'aus']) for (const x of [0, 0.05, 0.1, 0.15, 0.2])
    expect(runLevel(l, withIds([{ ...magnet!, x, params: { ...magnet!.params, ruhe } }])).solved, `${ruhe} bei ${x}`).toBe(false);
}, 60_000);

it('Level 117: only a stack of the right height carries the ball across', () => {
  const l = level(117);
  for (const n of [1, 2, 4, 5]) {
    const placed = Array.from({ length: n }, (_, i) => ({ ...l.solution[0]!, y: i * 0.1 }));
    expect(runLevel(l, withIds(placed)).solved, `${n} Eisblöcke`).toBe(false);
  }
}, 60_000);

it('Level 120: the finale lasts long enough to be a finale', () => {
  const { time } = runLevel(level(120), withIds(level(120).solution));
  expect(time).toBeGreaterThan(25);
  expect(time).toBeLessThan(40);
}, 60_000);

it.each([[112, 'klappbruecke'], [118, 'klappbruecke'], [120, 'weiche']] as const)('Level %i: %s snaps into its gap', (n, part) => {
  const l = level(n);
  const p = l.solution.find((o) => o.part === part)!;
  const s = new Session();
  s.load(l);
  const e = new Editor(s);
  const draft = { ...e.draft(l.inventory.find((i) => i.part === part)!), params: { ...p.params } };
  expect(e.joints([draft]).map((j) => j.group[0]!)).toContainEqual(expect.objectContaining({ x: p.x, y: p.y, z: p.z, yaw: p.yaw }));
});
