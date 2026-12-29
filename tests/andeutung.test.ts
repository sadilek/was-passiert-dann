import { beforeAll, describe, expect, it } from 'vitest';
import { AREA, checkPlacement, getPart, initPhysics, paramsOf, runLevel, withIds } from '../src/sim/index.ts';
import type { LevelDef, Placement } from '../src/sim/index.ts';
import { Hint } from '../src/game/hint.ts';
import type { Advice } from '../src/game/hint.ts';
import { BAND1, ETAPPEN, LEVELS } from '../src/levels/index.ts';

beforeAll(() => initPhysics());

const ask = (l: LevelDef, placed: Placement[]): Advice => {
  const hint = new Hint(l, placed);
  return hint.advance()!;
};
const fits = (l: LevelDef, list: Placement[]) =>
  list.every((p) => !checkPlacement(p, [...l.fixed, ...list.filter((o) => o !== p)], l.area ?? AREA).length);
const wins = (l: LevelDef, list: Placement[]) => fits(l, list) && runLevel(l, list).solved;
/** The solution with ids like those of parts the player has put down. */
const solved = (l: LevelDef): Placement[] => withIds(l.solution).map((p, i) => ({ ...p, id: `p${i + 1}` }));
/** Parts of every level that are tried out. WPD_GRUENDLICH=1: all. */
const MUCH = process.env['WPD_GRUENDLICH'] ? Infinity : 1;
const STEPS = [[0.05, 0], [-0.05, 0], [0, 0.05], [0, -0.05]] as const;
const moved = (p: Placement, [dx, dz]: readonly [number, number]): Placement => ({ ...p, x: Math.round((p.x + dx) * 100) / 100, z: Math.round((p.z + dz) * 100) / 100 });

describe('Andeutung nach dem dritten Tipp', () => {
  for (const l of LEVELS) it(`Level ${l.n}: kritisiert nichts, was funktioniert, und findet, was fehlt`, () => {
    const all = solved(l);
    expect(ask(l, all)).toEqual({ type: 'steht' });
    // Everything one cell further, where that works
    if (all.length > 1) for (const d of STEPS) {
      const list = all.map((p) => moved(p, d));
      if (wins(l, list)) expect(ask(l, list), `alles um ${d}`).toEqual({ type: 'steht' });
    }
    // One run costs up to a quarter of a second: in the daily test one part of every level will do.
    let shifted = 0, removed = 0;
    for (const [i, p] of all.entries()) {
      // One part one cell further: it works all the same
      const d = shifted < MUCH ? STEPS.find((q) => wins(l, all.with(i, moved(p, q)))) : undefined;
      if (d) {
        shifted++;
        const list = all.with(i, moved(p, d));
        expect(ask(l, list), `${p.part} um ${d}`).toEqual({ type: 'steht' });
        // … and nobody says a word about it as long as others are missing.
        const gone = (i + 1) % all.length;
        const rest = list.toSpliced(gone, 1).filter((q, _, a) => fits(l, [q, ...a.filter((o) => o !== q)]));
        if (rest.length && !wins(l, rest)) {
          const a = ask(l, rest);
          expect(a, `ohne ${all[gone]!.part}, ${p.part} um ${d}`).toMatchObject({ type: 'fehlt' });
          expect(a, `ohne ${all[gone]!.part}, ${p.part} um ${d}`).not.toHaveProperty('id');
        }
      }
      // Without it, it is what comes next, unless something else fell with it.
      const rest = all.toSpliced(i, 1);
      if (removed >= MUCH || !fits(l, rest)) continue;
      removed++;
      const a = ask(l, rest);
      expect(a).toMatchObject({ type: 'fehlt', next: { part: p.part, x: p.x, y: p.y, z: p.z, yaw: p.yaw } });
      expect(paramsOf((a as { next: Placement }).next)).toEqual(paramsOf(p));
    }
  });

  it('nennt ein Teil, mit dem es nicht geht, und zeigt, wohin es gehört', () => {
    let tried = 0;
    for (const l of BAND1) {
      const all = solved(l);
      let here = 0;
      for (const [i, p] of all.entries()) {
        if (here >= MUCH) break;
        // Turned round where it stands
        const list = all.with(i, { ...p, yaw: (p.yaw + 180) % 360 });
        if (getPart(p.part).yawStep > 180 || !fits(l, list) || runLevel(l, list).solved) continue;
        expect(ask(l, list), `Level ${l.n} ${p.part}`).toMatchObject({ type: 'fehlt', id: p.id, next: { x: p.x, y: p.y, z: p.z, yaw: p.yaw } });
        tried++;
        here++;
      }
    }
    expect(tried).toBeGreaterThan(10);
  }, 600_000);

  it('antwortet bald, wenn die Zeit drängt, und auch dann nicht falsch', () => {
    for (const l of [...LEVELS, ...ETAPPEN[8] ?? []].filter((q) => q.solution.length > 2)) {
      const all = solved(l);
      // Everything stands a little off: that takes the most runs.
      const off = all.map((p, i) => moved(p, STEPS[i % 4]!));
      const hint = new Hint(l, off);
      hint.advance(1);
      hint.hurry();
      const answer = hint.advance()!;
      expect(hint.runs, `Level ${l.n}`).toBeLessThan(2);
      expect(answer.type, `Level ${l.n}`).toBe(wins(l, off) ? 'steht' : 'fehlt');
      // In the middle of its second run
      const late = new Hint(l, off);
      while (late.runs < 2 && !late.answer) late.advance(0);
      late.hurry();
      expect(late.answer, `Level ${l.n}`).not.toBeNull();
      expect(ask(l, all.slice(0, -1)).type).toBe('fehlt');
    }
  }, 600_000);

  it('erkennt in Level 100 die Dominokurve mit der anderen Richtung an', () => {
    const l = ETAPPEN[7]!.find((q) => q.n === 100)!;
    // The same gap, laid from its other end
    const curve = { ...solved(l).find((p) => p.part === 'dominokurve')!, yaw: 270, params: { richtung: 'links' } };
    expect(ask(l, [curve])).toMatchObject({ type: 'fehlt', next: { part: 'hoerrohr' } });
    expect(ask(l, [curve])).not.toHaveProperty('id');
  });

  it('sagt bei einem Teil zu viel, welches im Weg steht', () => {
    // Level 97 has a rubber ball that nobody needs. Behind the gate it lies in the way of the queue.
    const l = ETAPPEN[7]!.find((q) => q.n === 97)!;
    const ball: Placement = { id: 'ball', part: 'gummiball', x: 0.1, y: 0, z: 0, yaw: 0 };
    const spots = [[0.15, 0, 0.05], [0.45, 0, 0], [0.5, 0, 0], [0.6, 0, 0]] as const;
    const list = spots.map(([x, y, z]) => [...solved(l), { ...ball, x, y, z }]).find((a) => fits(l, a) && !runLevel(l, a).solved);
    expect(list).toBeDefined();
    expect(ask(l, list!)).toEqual({ type: 'stoert', id: 'ball' });
  });
});
