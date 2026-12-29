import { beforeAll, describe, expect, it } from 'vitest';
import { Editor } from '../src/game/editor.ts';
import { Session } from '../src/game/session.ts';
import { level69 } from '../src/levels/etappe05/level69.ts';
import { allParts, cardOf, cardsOf, checkPlacement, feetOf, getPart, initPhysics, restHeights } from '../src/sim/index.ts';
import type { LevelDef, Params, PartDef, Placement } from '../src/sim/index.ts';

beforeAll(() => initPhysics());

const at = (part: string, x: number, y: number, z: number, yaw = 0, params?: Params): Placement => ({ id: `${part}${x}/${y}/${z}`, part, x, y, z, yaw, ...(params ? { params } : {}) });
const editor = (fixed: Placement[], inventory: LevelDef['inventory'], own: Placement[] = []): Editor => {
  const s = new Session();
  const e = new Editor(s);
  s.load({ n: 1, world: 'werkstatt', title: 't', goalText: '', story: '', goal: [], fixed, solution: [], hints: ['', '', ''], parParts: 2, inventory }, own);
  return e;
};
const settings = (d: PartDef): Params[] => (d.paramSpecs ?? []).filter((s) => !['channel', 'ausgang'].includes(s.key))
  .reduce<Params[]>((out, s) => out.flatMap((o) => s.values.map((v) => ({ ...o, [s.key]: v.value }))), [{ ...d.defaultParams }]);

describe('Worauf ein Teil steht', () => {
  it('jedes Teil steht dort auf, wo es den Boden berührt', () => {
    for (const d of allParts().filter((p) => !p.floating && !p.id.includes('-'))) for (const params of settings(d)) {
      const floor = d.bounds(params).filter((b) => b.c[1] - b.h[1] < 0.012);
      const feet = feetOf({ part: d.id, x: 0, z: 0, yaw: 0, params });
      const over = feet.every((f) => floor.some((b) => Math.abs(f.x - b.c[0]) <= b.h[0] + 1e-6 && Math.abs(f.z - b.c[2]) <= b.h[2] + 1e-6));
      expect(over, `${d.id} ${JSON.stringify(params)} braucht feet`).toBe(true);
    }
  });

  it('beim Magneten zählt der Fuß, nicht was unter dem Pol steht', () => {
    const block = at('klotz', 0, 0, 0);
    expect(restHeights(at('magnet', 0, 0, 0), [block])).toEqual([0]);
    expect(checkPlacement(at('magnet', 0, 0.1, 0), [block])).toContain('schwebt');
    expect(checkPlacement(at('magnet', 0, 0, 0), [block])).toEqual([]);
    for (const [yaw, x, z] of [[0, 0, 0.2], [90, 0.2, 0], [180, 0, -0.2], [270, -0.2, 0]] as const) {
      expect(restHeights(at('magnet', x, 0, z, yaw), [block]), `${yaw}`).toEqual([0, 0.1]);
      expect(checkPlacement(at('magnet', x, 0.1, z, yaw), [block]), `${yaw}`).toEqual([]);
    }
  });

  it('was auf zwei Beinen steht, braucht unter beiden dieselbe Höhe', () => {
    const [a, b] = feetOf(at('pendelhammer', 0, 0, 0)) as [{ x: number; z: number }, { x: number; z: number }];
    const under = (f: { x: number; z: number }) => at('podest', Math.round(f.x * 20) / 20, 0, Math.round(f.z * 20) / 20, 0, { hoehe: 0.2 });
    expect(restHeights(at('pendelhammer', 0, 0, 0), [under(a)])).toEqual([0]);
    expect(restHeights(at('pendelhammer', 0, 0, 0), [under(a), under(b)])).toEqual([0, 0.2]);
  });
});

describe('Der Magnet in der Hand', () => {
  const magnet = { part: 'magnet', count: 1 };
  it('hängt über der Glocke, auf die man zeigt, und steht dabei auf dem Tisch', () => {
    const e = editor(level69.fixed, level69.inventory);
    const bell = level69.fixed.find((p) => p.part === 'glocke')!;
    const [m] = e.nearest([e.draft(level69.inventory[0]!, 0.1)], bell.x, bell.z)!;
    expect(m).toMatchObject({ x: bell.x, y: 0, z: bell.z });
  });
  it('steigt auf das freie Podest, auf das man zeigt', () => {
    for (const hoehe of [0.1, 0.2, 0.3, 0.4]) for (const yaw of [0, 45, 90, 180, 315]) {
      const e = editor([at('podest', 0, 0, 0, 0, { hoehe })], [magnet]);
      const [m] = e.nearest([{ ...e.draft(magnet, hoehe), yaw }], 0, 0)!;
      expect(m!.y, `${hoehe} ${yaw}`).toBe(hoehe);
      const [f] = feetOf(m!);
      expect(Math.hypot(f!.x, f!.z), `${hoehe} ${yaw}`).toBeLessThan(0.05);
    }
  });
  it('steigt auch hinauf, wenn man auf die Vorderseite des Podests zeigt, und hängt über ihm, wenn man ihn vom Tisch darüberzieht', () => {
    const podest = at('podest', 0, 0, 0, 0, { hoehe: 0.3 });
    expect(editor([podest], [magnet]).nearest([at('magnet', 0, 0, 0)], 0, 0)![0]!.y).toBe(0.3);
    const e = editor([podest], [magnet], [at('magnet', 0.5, 0, 0)]);
    expect(e.nearest([{ ...e.session.placements[0]!, x: 0 }], 0, 0)![0]).toMatchObject({ x: 0, y: 0, z: 0 });
  });
  it('dreht sich auf dem Podest, ohne herunterzufallen, und auf dem Tisch um seinen Pol', () => {
    const e = editor([at('podest', 0, 0, -0.2, 0, { hoehe: 0.3 })], [magnet], [at('magnet', 0, 0.3, 0)]);
    const id = e.session.placements[0]!.id;
    for (let i = 1; i <= 8; i++) {
      expect(e.rotate(id, 1).ok).toBe(true);
      expect(e.get(id)).toMatchObject({ y: 0.3, yaw: (i * 45) % 360 });
    }
    const t = editor([], [magnet], [at('magnet', 0.1, 0, 0.1)]);
    t.rotate(t.session.placements[0]!.id, 1);
    expect(t.session.placements[0]).toMatchObject({ x: 0.1, y: 0, z: 0.1, yaw: 45 });
  });
});

describe('Das Förderband', () => {
  const belt = [at('foerderband', 0, 0, 0)];
  it('trägt nur, was mitfahren kann', () => {
    const carried = allParts().filter((d) => !d.floating && !d.id.includes('-') && restHeights({ part: d.id, x: 0, z: 0, yaw: 0 }, belt).some((h) => h > 0));
    for (const d of carried) expect(d.category === 'kugeln' || Boolean(d.loose), d.id).toBe(true);
    for (const id of ['murmel', 'stahlkugel', 'domino', 'dominoriese', 'dominoreihe', 'aufziehauto']) expect(carried.map((d) => d.id), id).toContain(id);
    expect(checkPlacement(at('hoerrohr', 0, 0.1, 0), belt)).toContain('schwebt');
  });
  it('ein Hörrohr, mit dem man darauf zeigt, kommt daneben auf den Tisch', () => {
    const item = { part: 'hoerrohr', count: 1 };
    const e = editor(belt, [item]);
    expect(e.nearest([e.draft(item, 0.1)], 0, 0)![0]!.y).toBe(0);
  });
});

describe('Was auf der Karte steht', () => {
  it('richtet sich nach dem, was das Level festgelegt hat', () => {
    expect(cardOf('magnet').id).toBe('magnet');
    expect(cardOf('magnet', { channel: 'rot', ruhe: 'an' }).text).toBe(getPart('magnet').blurb);
    expect(cardOf('magnet', { channel: 'rot', ruhe: 'aus' }).id).toBe('magnet-aus');
    expect([0.3, 0.6, 1].map((weite) => cardOf('hoerrohr', { weite }).id)).toEqual(['hoerrohr-nah', 'hoerrohr-mittel', 'hoerrohr-weit']);
    expect(cardOf('fotozelle', { channel: 'rot', bei: 'licht' }).id).toBe('fotozelle');
    expect(cardOf('fotozelle', { channel: 'rot', bei: 'schatten' }).id).toBe('fotozelle-mond');
    expect(['und', 'nicht'].map((art) => cardOf('relais', { a: 'rot', art }).id)).toEqual(['relais-und', 'relais-nicht']);
    // In the workshop of one's own the player sets it, so the card is about all of them.
    expect(cardOf('hoerrohr').id).toBe('hoerrohr');
  });
  it('gibt es nur für Einstellungen, die es gibt, und jede Fassung hat eine eigene Kennung', () => {
    for (const d of allParts()) {
      for (const c of d.cards ?? []) for (const [k, v] of Object.entries(c.when)) expect(d.paramSpecs?.find((s) => s.key === k)?.values.map((o) => o.value), `${d.id} ${k}`).toContain(v);
      const ids = cardsOf(d).map((c) => c.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const c of cardsOf(d)) expect(c.text, d.id).not.toMatch(/[()"„“\d]/);
    }
  });
});
