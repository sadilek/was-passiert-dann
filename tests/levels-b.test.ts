import { beforeAll, describe, expect, it } from 'vitest';
import { Editor } from '../src/game/editor.ts';
import { Session } from '../src/game/session.ts';
import { LEVELS } from '../src/levels/index.ts';
import { checkPlacement, getPart, initPhysics, runLevel, withIds } from '../src/sim/index.ts';

beforeAll(initPhysics);

/** Levels 11–20. The full proof (single parts left out, tolerance, random search) is `npm run levels -- <n> --cheese 1000`. */
describe.each(LEVELS.filter((l) => l.n >= 11).map((l) => [l.n, l.title, l] as const))('Level %i „%s“', (_n, _title, l) => {
  it('has a solution that may be built, works, and gives the same result every time', () => {
    const sol = withIds(l.solution);
    sol.forEach((p) => expect(checkPlacement(p, [...l.fixed, ...sol.filter((q) => q !== p)], l.area), `${p.part} ${p.x}/${p.y}/${p.z}`).toEqual([]));
    const a = runLevel(l, sol);
    expect(a.solved).toBe(true);
    expect(a.time).toBeLessThan((l.timeout ?? 30) - 2);
    expect(runLevel(l, sol)).toEqual(a);
  }, 60_000);

  it('does not solve itself', () => {
    expect(runLevel(l, []).solved).toBe(false);
  }, 60_000);

  it('starts parts with a preset that can be changed and is not the solution', () => {
    for (const item of l.inventory) for (const [key, value] of Object.entries(item.preset ?? {})) {
      expect(item.params ?? {}).not.toHaveProperty(key);
      expect(getPart(item.part).paramSpecs!.find((s) => s.key === key)!.values.map((v) => v.value)).toContain(value);
      const session = new Session();
      const editor = new Editor(session);
      session.load(l, withIds(l.solution));
      expect(editor.draft(item).params).toMatchObject({ ...item.params, [key]: value });
      // The reference solution with the preset left as it is, on every part of this kind: one of several may well need it.
      // Whatever stands on a part comes down with it.
      for (const { id } of session.placements.filter((p) => p.part === item.part)) expect(editor.setParam(id, key, value).ok).toBe(true);
      expect(session.placements).toHaveLength(l.solution.length);
      expect(runLevel(l, session.placements).solved, `${item.part} ${key} ${value}`).toBe(false);
    }
  }, 60_000);

  it('has complete texts and a start camera', () => {
    expect(l.hints).toHaveLength(3);
    for (const t of [l.title, l.goalText, l.story, ...l.hints]) expect(t.trim().length).toBeGreaterThan(3);
    expect(l.camera).toBeDefined();
  });
});
