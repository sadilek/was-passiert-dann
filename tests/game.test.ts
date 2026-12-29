import * as THREE from 'three/webgpu';
import { beforeAll, describe, expect, it } from 'vitest';
import { attach, checkPlacement, getPart, initPhysics, supportHeights } from '../src/sim/index.ts';
import type { LevelDef, Placement } from '../src/sim/index.ts';
import { Editor } from '../src/game/editor.ts';
import { Progress } from '../src/game/progress.ts';
import { parseSave, Save } from '../src/game/save.ts';
import { Session } from '../src/game/session.ts';
import { decodeMachine, encodeMachine } from '../src/game/share.ts';
import { gaps, reach, Trail } from '../src/game/trail.ts';
import { level21 } from '../src/levels/etappe01/level21.ts';
import { level22 } from '../src/levels/etappe01/level22.ts';
import { level24 } from '../src/levels/etappe01/level24.ts';
import { level28 } from '../src/levels/etappe01/level28.ts';
import { BAND1, ETAPPEN, LEVELS } from '../src/levels/index.ts';
import { blocked, homePose, shiftPose } from '../src/ui/stage.ts';
import { variantOf } from '../src/ui/variant.ts';
import { cameraIn } from './kamera-lauf.ts';

beforeAll(() => initPhysics());

const level = (l: Partial<LevelDef> = {}): LevelDef => ({
  n: 1, world: 'werkstatt', title: 't', goalText: '', story: '', goal: [], fixed: [], solution: [], hints: ['', '', ''], parParts: 2,
  inventory: ['domino', 'klotz', 'stahlkugel', 'rampe', 'schiene', 'kurve', 'laser'].map((part) => ({ part, count: 5 })), ...l,
});
function bench(l: Partial<LevelDef> = {}, parts: Omit<Placement, 'id'>[] = []): { s: Session; e: Editor } {
  const s = new Session();
  const e = new Editor(s);
  s.load(level(l), parts);
  return { s, e };
}
const at = (part: string, x: number, y: number, z: number, yaw = 0, params?: Placement['params']) => ({ part, x, y, z, yaw, ...(params ? { params } : {}) });
const valid = (s: Session) => s.placements.every((p) => !checkPlacement(p, [...s.level.fixed, ...s.placements.filter((o) => o !== p)]).length);

describe('Name eines Teils in der Leiste', () => {
  it('sagt auch für sich allein etwas, nie nur Ja oder Nein', () => {
    for (const l of [...BAND1, ...ETAPPEN.flat()]) for (const { part } of l.inventory) for (const { key, values } of getPart(part).paramSpecs ?? []) {
      const words = values.map((v) => variantOf({ part, params: { [key]: v.value } }));
      expect(words.filter((w) => /^(ja|nein|aus|)$/i.test(w) && !(part === 'kerze' && w === 'aus')), `${part}.${key}`).toEqual([]);
      expect(new Set(words).size, `${part}.${key}`).toBe(values.length);
    }
  });
  it('unterscheidet, was nebeneinander liegt', () => {
    for (const l of [...BAND1, ...ETAPPEN.flat()]) {
      const names = l.inventory.map((i) => `${getPart(i.part).name} ${variantOf(i)}`);
      expect(new Set(names).size, `Level ${l.n}: ${names.join(', ')}`).toBe(names.length);
    }
  });
});

describe('Editor', () => {
  it('dreht ein Teil im Gedränge und bringt es an seinen Platz zurück', () => {
    // Two blocks leave room for a ramp along x only: every other heading pushes it aside.
    const { s, e } = bench({}, [at('klotz', 0, 0, 0.1), at('klotz', 0, 0, -0.1), at('schiene', 0, 0, 0)]);
    const id = s.placements.find((p) => p.part === 'schiene')!.id;
    const start = { ...e.get(id)! };
    const said: (string | undefined)[] = [];
    for (let turn = 0; turn < 2; turn++) {
      let far = 0;
      for (let i = 0; i < 360 / getPart('schiene').yawStep; i++) {
        const r = e.rotate(id, 1);
        expect(r.ok).toBe(true);
        said.push(r.message);
        const p = e.get(id)!;
        far = Math.max(far, Math.hypot(p.x - start.x, p.z - start.z));
        if (p.yaw % 180 === 0) expect(p).toMatchObject({ x: start.x, z: start.z });
      }
      expect(far).toBeGreaterThan(0);
      expect(far).toBeLessThanOrEqual(0.16);
      expect(e.get(id)).toMatchObject({ x: start.x, y: start.y, z: start.z, yaw: start.yaw });
    }
    expect(said.some((t) => t?.includes('gerückt'))).toBe(true);
    // Moved by hand it has a new place, and the old one is forgotten.
    e.rotate(id, 1);
    e.nudge(id, 0.05, 0);
    const moved = { ...e.get(id)! };
    e.remove(s.placements.find((p) => p.part === 'klotz')!.id);
    e.remove(s.placements.find((p) => p.part === 'klotz')!.id);
    e.rotate(id, 1);
    expect(e.get(id)).toMatchObject({ x: moved.x, z: moved.z });
  });

  it('hebt ein Bahnteil nach dem Drehen auf die Höhe der Bahn, an die es dann passt', () => {
    const l = ETAPPEN.flat().find((x) => x.n === 80)!;
    const [, points] = l.solution as [Placement, Placement];
    const s = new Session();
    const e = new Editor(s);
    s.load(l, [{ ...points, y: 0, yaw: 0 }]);
    const id = s.placements[0]!.id;
    const steps = [1, 2, 3, 4, 5, 6].map(() => {
      const { message } = e.rotate(id, 1);
      const { x, y, z, yaw } = e.get(id)!;
      expect([x, z]).toEqual([points.x, points.z]);
      return [yaw, y, message];
    });
    const there = [180, 0.05, 'Passt an die Bahn: Das Teil ist auf 5 cm gerückt.'];
    // Turned on, it goes back down to where the player had put it.
    expect(steps).toEqual([[90, 0, undefined], there, [270, 0, undefined], [0, 0, undefined], [90, 0, undefined], there]);
    e.undo();
    expect(e.get(id)).toMatchObject({ y: 0, yaw: 90 });
    // Same on the ring. More than two steps away it is not meant.
    for (const [y, to] of [[0.15, 0.05], [0.2, 0.2]] as const) {
      s.load(l, [{ ...points, y, yaw: 270 }]);
      e.turnTo(s.placements[0]!.id, 180);
      expect(s.placements[0], `von ${y}`).toMatchObject({ y: to, yaw: 180 });
    }
    // What was joined keeps its height, whichever way it is turned.
    const rail = at('schiene', 0, 0.1, 0);
    const t = bench({ fixed: [{ ...at('schiene', -0.3, 0.15, 0), id: 'davor' }, { ...at('schiene', 0, 0.1, 0.3, 90), id: 'daneben' }] }, [rail]);
    for (let i = 0; i < 4; i++) {
      t.e.rotate(t.s.placements[0]!.id, 1);
      expect(t.s.placements[0]).toMatchObject({ x: 0, y: 0.1, z: 0 });
    }
  });

  it('sagt am Drehring dasselbe wie am Drehknopf', () => {
    const table = [at('klotz', 0, 0, 0.1), at('klotz', 0, 0, -0.1), at('schiene', 0, 0, 0)];
    const [a, b] = [bench({}, table), bench({}, table)];
    const rail = (s: typeof a.s) => s.placements.find((p) => p.part === 'schiene')!;
    const step = getPart('schiene').yawStep;
    for (let i = 1; i <= 360 / step; i++) {
      const [ring, button] = [a.e.turnTo(rail(a.s).id, i * step), b.e.rotate(rail(b.s).id, 1)];
      expect(ring).toEqual(button);
      expect({ ...rail(a.s), id: '' }).toEqual({ ...rail(b.s), id: '' });
    }
    // Walled in on all sides it stays as it is, and says why.
    const walls = [-0.4, -0.3, -0.2, -0.1, 0.1, 0.2, 0.3, 0.4].flatMap((z) => [-0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3].map((x) => ({ ...at('klotz', x, 0, z), id: `w${x}/${z}` })));
    const c = bench({ fixed: walls }, [at('schiene', 0, 0, 0)]);
    const before = { ...rail(c.s) };
    expect(c.e.turnTo(before.id, 90)).toEqual({ ok: false, message: 'Zum Drehen ist es hier zu eng.' });
    expect(rail(c.s)).toEqual(before);
  });
  it('setzt ein Teil und nimmt es schrittweise zurück', () => {
    const { s, e } = bench();
    expect(e.place(at('domino', 0.1, 0, 0)).ok).toBe(true);
    const id = s.placements[0]!.id;
    expect(e.selected).toBe(id);
    e.rotate(id, 1);
    e.nudge(id, 0.05, 0);
    expect(s.placements[0]).toMatchObject({ x: 0.15, yaw: getPart('domino').yawStep });
    e.undo();
    e.undo();
    expect(s.placements[0]).toMatchObject({ x: 0.1, yaw: 0, id });
    e.undo();
    expect(s.placements).toHaveLength(0);
    expect(e.canUndo).toBe(false);
    for (let i = 0; i < 3; i++) expect(e.redo()).toBe(true);
    expect(s.placements[0]).toMatchObject({ x: 0.15, yaw: getPart('domino').yawStep });
  });

  it('eine abgebrochene Bewegung hinterlässt keine Spur', () => {
    const { s, e } = bench({}, [at('domino', 0, 0, 0)]);
    const p = s.placements[0]!;
    e.begin();
    e.apply([{ ...p, x: 0.3 }]);
    e.apply([{ ...p, x: 0.5 }]);
    expect(e.undo()).toBe(false);
    e.cancel();
    expect(s.placements[0]!.x).toBe(0);
    expect(e.canUndo).toBe(false);
  });

  it('kennt die Plätze, in die eine Kugel gehört', () => {
    const { s, e } = bench({ inventory: [{ part: 'murmel', count: 2 }, { part: 'katapult', count: 1 }] }, [at('katapult', 0.3, 0, 0, 90)]);
    const bowl = getPart('katapult').supports!(getPart('katapult').defaultParams ?? {}).find((r) => r.only)!;
    const seats = e.seats([e.draft(s.level.inventory[0]!)]);
    expect(seats.length).toBeGreaterThan(0);
    // Turned by a quarter: the bowl behind the arm (-X) is in front of the base now (+Z).
    for (const q of seats) expect([q.to, Math.hypot(q.x - (0.3 + bowl.z), q.z - (-bowl.x)) < 0.08]).toEqual([s.placements[0]!.id, true]);
  });

  it('findet neben einem besetzten Platz den nächsten freien und nie einen ungültigen', () => {
    const { s, e } = bench({}, [at('domino', 0, 0, 0)]);
    const spot = e.nearest([{ id: 'neu', ...at('domino', 0, 0, 0) }], 0, 0)![0]!;
    expect(spot.x !== 0 || spot.z !== 0).toBe(true);
    expect(Math.hypot(spot.x, spot.z)).toBeLessThanOrEqual(0.11);
    expect(checkPlacement(spot, s.placements)).toEqual([]);
  });

  it('nimmt beim Verschieben mit, was auf dem Teil steht', () => {
    const top = supportHeights(0, 0, [{ id: 'b', ...at('klotz', 0, 0, 0) }], 'lose').at(-1)!;
    expect(top).toBeGreaterThan(0);
    const { s, e } = bench({}, [at('klotz', 0, 0, 0), at('domino', 0, top, 0)]);
    expect(s.placements).toHaveLength(2);
    const [board, stone] = s.placements as [Placement, Placement];
    expect(e.riders(board.id).map((r) => r.id)).toEqual([stone.id]);
    e.nudge(board.id, 0, 0.1);
    expect(s.placements.find((p) => p.id === stone.id)).toMatchObject({ y: top, z: 0.1 });
    e.undo();
    e.remove(board.id);
    expect(s.placements).toHaveLength(1);
    expect(s.placements[0]).toMatchObject({ part: 'domino', y: 0 });
    expect(valid(s)).toBe(true);
  });

  it('verdoppelt nur, solange der Vorrat reicht', () => {
    const { s, e } = bench({ inventory: [{ part: 'domino', count: 2 }] }, [at('domino', 0, 0, 0)]);
    expect(e.duplicate(s.placements[0]!.id).ok).toBe(true);
    const r = e.duplicate(s.placements[0]!.id);
    expect(r.ok).toBe(false);
    expect(r.message).toContain('Mehr davon');
    expect(valid(s)).toBe(true);
  });

  it('nennt den Grund, wenn etwas nicht passt', () => {
    const { e } = bench({}, [at('domino', 0, 0, 0)]);
    expect(e.reason({ id: 'neu', ...at('domino', 0, 0, 0) })).toContain('im Weg: Dominostein');
    expect(e.reason({ id: 'neu', ...at('domino', 0.5, 0.2, 0) })).toContain('festen Grund');
    expect(e.reason({ id: 'neu', ...at('domino', 1.3, 0, 0) })).toContain('Tischkante');
    expect(e.reason({ id: 'neu', ...at('domino', 0.5, 0, 0) })).toBeUndefined();
  });

  it('bietet Bahnteilen genau die Plätze an, die attach() vorsieht', () => {
    const ramp = at('rampe', 0, 0.2, 0, 0, { groesse: 'gross' });
    const { s, e } = bench({ fixed: [{ id: 'r', ...ramp }] });
    const behind = attach(attach({ x: -0.25, y: 0.45, z: 0, yaw: 0 }, 'rampe', ramp.params).next, 'schiene').placement;
    const joints = e.joints([e.draft(s.level.inventory.find((i) => i.part === 'schiene')!)]);
    expect(joints.length).toBeGreaterThanOrEqual(2);
    expect(joints.map((j) => j.group[0]!)).toContainEqual(expect.objectContaining({ x: behind.x, y: behind.y, z: behind.z, yaw: behind.yaw }));
    for (const j of joints) expect(checkPlacement(j.group[0]!, s.level.fixed)).toEqual([]);
  });

  it('rastet an beiden Ausgängen einer Weiche ein und die Weiche mit jedem ihrer Enden', () => {
    const lay = (p: Placement) => `${p.x}/${p.y}/${p.z}/${p.yaw}`;
    const inventory = ['schiene', 'weiche'].map((part) => ({ part, count: 5 }));
    for (const yaw of [0, 90, 180, 270]) for (const start of ['links', 'rechts']) {
      const { s, e } = bench({ inventory, fixed: [{ id: 'w', ...at('weiche', 0, 0.2, 0, yaw, { start }) }] });
      const rail = e.draft(s.level.inventory[0]!);
      const enter = attach({ x: 0, y: 0, z: 0, yaw }, 'weiche').placement;
      const inlet = { x: -enter.x, y: 0.2 - enter.y, z: -enter.z, yaw };
      const spots = () => e.joints([rail]).map((j) => lay(j.group[0]!)).sort();
      const behind = [0, 1].map((exit) => attach(attach(inlet, 'weiche', undefined, exit).next, 'schiene').placement as Placement);
      expect(spots()).toHaveLength(3);
      for (const b of behind) expect(spots()).toContain(lay(b));
      // An exit that is taken is no longer on offer, the other one still is.
      e.place(behind[1]!);
      expect(spots()).toContain(lay(behind[0]!));
      expect(spots()).not.toContain(lay(behind[1]!));
    }
    // The other way round: behind a rail, or before it with either exit.
    const { s, e } = bench({ inventory, fixed: [{ id: 'r', ...at('schiene', 0, 0.2, 0) }] });
    const got = e.joints([e.draft(s.level.inventory[1]!)]).map((j) => lay(j.group[0]!)).sort();
    expect(got).toEqual(['-0.3/0.25/0/270', '-0.3/0.25/0/90', '0.3/0.15/0/0']);
  });

  it('sagt Bescheid, wenn ein Teil beim Heben Höhen überspringt', () => {
    // A bridge right above the track: there is room only on top of it again.
    const { s, e } = bench({ fixed: [{ id: 'oben', ...at('schiene', 0, 0.2, 0, 90) }] }, [at('schiene', 0, 0, 0)]);
    const id = s.placements[0]!.id;
    const steps: [number, string | undefined][] = [];
    for (let i = 0; i < 8; i++) {
      const r = e.raise(id, 1);
      expect(r.ok).toBe(true);
      steps.push([e.get(id)!.y, r.message]);
    }
    const jump = steps.findIndex(([y], i) => y - (steps[i - 1]?.[0] ?? 0) > 0.051);
    expect(jump).toBeGreaterThanOrEqual(0);
    expect(steps[jump]![1]).toBe(`Zu eng dazwischen: Das Teil ist gleich auf ${Math.round(steps[jump]![0] * 100)} cm gerückt.`);
    expect(steps.filter(([, m]) => m)).toHaveLength(1);
    expect(e.raise(id, 1).message).toBeUndefined();
  });

  it('bietet ein Bahnende nicht an, an dem schon etwas hängt', () => {
    const { s, e } = bench({ fixed: [{ id: 'a', ...at('schiene', 0, 0.2, 0) }] });
    const rail = e.draft(s.level.inventory.find((i) => i.part === 'schiene')!);
    const next = e.joints([rail]).find((j) => j.group[0]!.x > 0)!.group[0]!;
    const { id: _id, ...draft } = next;
    e.place(draft);
    // The two of them have one free end each.
    const left = e.joints([rail]).map((j) => j.group[0]!.x).sort((a, b) => a - b);
    expect(left).toEqual([-0.3, 0.6]);
  });

  it('übersteht 150 zufällige Handgriffe ohne ungültigen Tisch, und alles lässt sich zurücknehmen', () => {
    const { s, e } = bench();
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let i = 0; i < 150; i++) {
      const p = s.placements[rnd(Math.max(1, s.placements.length))];
      const act = rnd(8);
      if (act < 3 || !p) {
        const item = s.level.inventory[rnd(s.level.inventory.length)]!;
        const spot = e.nearest([e.draft(item, getPart(item.part).floating ? 0.2 : 0)], (rnd(48) - 24) / 20, (rnd(24) - 12) / 20);
        if (spot) e.place(spot[0]!);
      } else if (act === 3) e.rotate(p.id, rnd(2) ? 1 : -1);
      else if (act === 4) e.nudge(p.id, (rnd(3) - 1) * 0.05, (rnd(3) - 1) * 0.05);
      else if (act === 5) e.raise(p.id, rnd(2) ? 1 : -1);
      else if (act === 6) e.remove(p.id);
      else if (rnd(2)) e.undo();
      else e.redo();
      expect(valid(s), `Schritt ${i}`).toBe(true);
    }
    while (e.undo());
    expect(s.placements).toHaveLength(0);
  });
});

describe('Session', () => {
  it('stellt nach dem Zurücksetzen denselben Aufbau wieder her und bemerkt Stillstand', () => {
    const { s } = bench({ goal: [{ part: 'fest', state: 'done' }], fixed: [{ id: 'fest', ...at('glocke', 1, 0, 0) }] }, [at('domino', 0, 0, 0)]);
    const before = JSON.stringify(s.placements);
    s.start();
    for (let i = 0; i < 200; i++) s.update(1 / 60);
    expect(s.phase).toBe('run');
    expect(s.quietFor).toBeGreaterThan(1.8);
    s.reset();
    expect(s.phase).toBe('build');
    expect(JSON.stringify(s.placements)).toBe(before);
  });

  it('meldet jeden Schritt, auch bei zehn Bildern in der Sekunde und doppeltem Tempo (Level 19: der Strahl streift den Stein nur)', () => {
    const s = new Session();
    s.load(LEVELS.find((l) => l.n === 19)!);
    s.speed = 2;
    s.start();
    const seen: number[] = [];
    s.on('step', () => void (s.world.lasers.some((l) => l.onto === 'parade2') && seen.push(s.world.tick)));
    while (s.phase === 'run' && s.world.time < 3) s.update(0.1);
    expect(seen.length).toBeGreaterThan(5);
    expect(seen.at(-1)! - seen[0]!).toBe(seen.length - 1);
  });

  it('baut die Welt des Laufs in Ruhe vor, läuft damit bitgenau gleich und merkt, wenn sich noch etwas geändert hat', () => {
    const l = LEVELS.find((x) => x.n === 19)!;
    const lauf = (ruhe: number, danach?: (s: Session) => void) => {
      const s = new Session();
      s.load(l, l.solution);
      const erste = s.world;
      for (let i = 0; i < ruhe * 60; i++) s.update(1 / 60);
      expect(s.world).toBe(erste); // building goes on in the world that everybody knows
      danach?.(s);
      expect((s as unknown as { spare: unknown }).spare !== null).toBe(ruhe > 0 && !danach);
      expect(s.start()).toBe(true);
      expect(s.world).not.toBe(erste);
      expect(s.world.tick).toBe(0);
      for (let i = 0; i < 180; i++) s.update(1 / 60);
      return s.world.bodies.map((b) => ({ ...b.rb.translation(), ...b.rb.linvel() }));
    };
    const sofort = lauf(0);
    // The first one of a page tries out a world of its own before that.
    for (let i = 0; i < 2; i++) expect(lauf(2)).toEqual(sofort);
    const ohne = (s: Session) => s.setPlacements(s.placements.slice(1));
    const weniger = lauf(0, ohne);
    expect(weniger.length).toBeLessThan(sofort.length);
    expect(lauf(2, ohne)).toEqual(weniger);
  });

  it('lässt beim Laden weg, was nicht auf den Tisch passt', () => {
    const { s } = bench({}, [at('domino', 0, 0, 0), at('domino', 0, 0, 0), at('domino', 0.5, 0.3, 0), at('gibtsnicht', 0, 0, 0.3)]);
    expect(s.placements).toHaveLength(1);
  });
});

class Memory implements Pick<Storage, 'getItem' | 'setItem'> {
  map = new Map<string, string>();
  getItem = (k: string) => this.map.get(k) ?? null;
  setItem = (k: string, v: string) => void this.map.set(k, v);
}

describe('Startwerte aus der Leiste', () => {
  it('stehen in den Einstellknöpfen und lassen sich ändern', () => {
    const items = LEVELS.flatMap((l) => l.inventory.filter((i) => i.preset).map((i) => ({ l, i })));
    expect(items.length).toBeGreaterThan(0);
    for (const { l, i } of items) {
      const s = new Session();
      s.load(l);
      const e = new Editor(s);
      const draft = e.draft(i);
      const spot = l.solution.find((p) => p.part === i.part)!;
      const { id, ok } = e.place({ ...draft, x: spot.x, y: spot.y, z: spot.z, yaw: spot.yaw });
      expect(ok, `${l.n}: ${i.part}`).toBe(true);
      const wants = Object.entries(i.preset!);
      for (const [key, value] of wants) {
        const o = e.options(e.get(id!)!).find((x) => x.spec.key === key)!;
        expect(o.value, `${l.n}: ${i.part}.${key}`).toBe(value);
        expect(o.spec.values.map((v) => v.value), `${l.n}: ${i.part}.${key}`).toContain(value);
        const other = o.spec.values.find((v) => v.value !== value)!.value;
        e.setParam(id!, key, other);
        expect(e.options(e.get(id!)!).find((x) => x.spec.key === key)!.value).toBe(other);
      }
      // Changed or not, it is still the same part of the shelf.
      expect(s.remaining().find((r) => r.item === i)!.left).toBe(i.count - 1);
    }
  });
});

describe('Bis hierher', () => {
  /** Did anything get anywhere in the last run? */
  let moved = false;
  /** Runs until nothing moves any more, and tells where the chain ended. */
  const end = (l: LevelDef, parts: Omit<Placement, 'id'>[] = []) => {
    const s = new Session();
    s.load(l, parts);
    expect(s.start()).toBe(true);
    const trail = new Trail(s.world, l.goal, gaps(l, s.placements));
    s.on('sim', (e) => trail.event(e));
    s.on('step', () => trail.watch());
    const from = s.world.bodies.map((b) => ({ ...b.rb.translation() }));
    while (s.phase === 'run' && s.quietFor < 1.8) s.update(1 / 60);
    expect(s.phase).not.toBe('won');
    moved = s.world.bodies.some((b, i) => !b.alive || (from[i] && Math.hypot(b.rb.translation().x - from[i].x, b.rb.translation().z - from[i].z) > 0.05));
    return trail.end();
  };
  /** The reference solution with one part changed. */
  const but = (l: LevelDef, i: number, change: Partial<Placement>) => l.solution.map((p, k) => (k === i ? { ...p, ...change } : p));

  it('zeigt, wo eine Kugel die Bahn verlässt, nicht, wo sie vom Tisch fällt', () => {
    const l = level({ fixed: [{ id: 'bahn', ...at('rampe', 0.6, 0, 0, 0, { groesse: 'gross' }) }, { id: 'kugel', ...at('stahlkugel', 0.4, 0.25, 0) }] });
    const e = end(l)!;
    expect(e.id).toBe('kugel');
    expect(e.x).toBeGreaterThan(0.65);
    expect(e.x).toBeLessThan(0.9);
    expect(end(level({ fixed: [{ id: 'k', ...at('klotz', 0, 0, 0) }] }))).toBeNull();
  });

  it('zeigt hinter der Weiche, wo die Murmel verloren geht, nicht auf die Weiche', () => {
    const [weiche, kurve] = level21.solution as [Placement, Placement];
    const e = end(level21, but(level21, 1, { yaw: kurve.yaw + 180 }))!;
    expect(level21.fixed.find((p) => p.id === e.id)?.part).toBe('murmel');
    expect(e.x - weiche.x).toBeGreaterThan(0.6);
    expect(reach(kurve, e)).toBeLessThan(0.1);
  });

  it('zeigt auf die zweite Bande, wenn die Kugel nach der ersten noch dort ankommt', () => {
    const second = level28.solution[1]!;
    const e = end(level28, but(level28, 1, { yaw: second.yaw + 45 }))!;
    expect(e.id).toBe('kugel');
    expect(reach(second, e)).toBeLessThan(0.1);
  });

  it('zeigt auf das, woran die Kugel auf dem Tisch hängen bleibt, nicht auf das Ende der Schiene', () => {
    const block = level24.solution[0]!;
    const e = end(level24, but(level24, 0, { yaw: block.yaw + 45 }))!;
    expect(e.id).toMatch(/^kugel/);
    expect(reach(block, e)).toBeLessThan(0.1);
  });

  it('zeigt auf die Kugel, die nach der Bahn in einem Graben steckt', () => {
    const lone = (i: number) => end(level22, level22.solution.filter((_, k) => k !== i))!;
    // Between the two low cabinets, half a step away from the end of the ramp.
    const front = lone(1);
    expect(front.id).toBe('kugel');
    expect(Math.hypot(front.x + 0.04, front.z - 0.34)).toBeLessThan(0.05);
    expect(front.y).toBeLessThan(0.1);
    // Behind the high cabinet nobody sees the ball; the edge it fell from is right above it.
    expect(lone(0).y).toBeGreaterThan(0.4);
  });

  it('zählt von zwei Kugeln die, deren Ziel noch fehlt', () => {
    // Beside the block one ball rolls past it; the other one still reaches the lamp.
    const e = end(level24, but(level24, 0, { z: level24.solution[0]!.z + 0.1 }))!;
    expect(e.id).toBe('kugel1');
    expect(e.x).toBeLessThan(0);
  });

  /** A level and its reference solution without the parts of one kind. */
  const without = (n: number, part: string): [LevelDef, LevelDef['solution']] => {
    const l = ETAPPEN.flat().find((x) => x.n === n)!;
    return [l, l.solution.filter((p) => p.part !== part)];
  };

  it('beachtet eine Kugel nicht, die noch auf ihren Einsatz wartet', () => {
    const l = LEVELS.find((x) => x.n === 8)!;
    // The glove misses its marble; the one above the pulley has been waiting for it all the time.
    const e = end(l, but(l, 0, { z: l.solution[0]!.z - 0.1 }))!;
    expect(e.id).toBe('murmel2');
  });

  it('zeigt dahin, wo es weitergeht, wenn ein Teil am falschen Platz auch etwas auslöst', () => {
    // The ear hears the gramophone instead of the clock: the belts run, and the ball waits in front of the missing bellows.
    const l = ETAPPEN.flat().find((x) => x.n === 65)!;
    const [ear, bellows] = l.solution as [Placement, Placement];
    const e = end(l, [{ ...ear, x: 0.7, z: 0.05 }])!;
    expect(e.id).toBe('gummiball');
    expect(reach(bellows, e)).toBeLessThan(0.1);
  });

  it('zeigt auf die Kugel, die am offenen Ziel liegt und nicht hineinkommt', () => {
    // Marble and rubber ball swapped: the marble falls short of its basket and lies against it.
    const l = ETAPPEN.flat().find((x) => x.n === 92)!;
    const [marble, rubber, steel] = l.solution as [Placement, Placement, Placement];
    const e = end(l, [{ ...marble, part: 'gummiball' }, { ...rubber, part: 'murmel' }, steel])!;
    expect(e.x).toBeGreaterThan(0.2);
    expect(Math.abs(e.z - rubber.z)).toBeLessThan(0.05);
    expect(e.y).toBeLessThan(0.1);
  });

  it('zeigt auf den Laser, dessen Strahl nur eine vorbeirollende Kugel streift, nicht in die leere Luft', () => {
    const l = ETAPPEN.flat().find((x) => x.n === 53)!;
    const [laser, cell, bend] = l.solution as [Placement, Placement, Placement];
    const e = end(l, [{ ...laser, x: -0.15, z: -0.15, yaw: 270 }, { ...cell, x: -0.6, z: 0.15, yaw: 270 }, bend])!;
    expect(reach({ ...laser, x: -0.15, z: -0.15, yaw: 270 }, e)).toBeLessThan(0.05);
  });

  it('zeigt auf das, was gefahren oder gerollt ist, ohne an etwas zu stoßen: da, wo es liegt, oder an der Tischkante', () => {
    // The car starts, drives on without the plate that should drop the stone before it, and gets stuck at the giant domino.
    const car = end(...without(102, 'druckplatte'))!;
    expect(car).toMatchObject({ id: 'auto' });
    expect(car.x).toBeGreaterThan(0.3);
    // Without the cushion, the rubber ball rolls over the edge.
    const ball = end(...without(107, 'bande'))!;
    expect(ball.x).toBeGreaterThan(1.2);
    expect(ball.x).toBeLessThan(1.3);
  });

  it('zeigt auf den Schalter, der losgelassen hat, nicht auf das Band, das nur gezuckt hat', () => {
    expect(end(...without(106, 'dominoriese'))!.id).toMatch(/^platte/);
  });

  it('zeigt auf die Murmel, die liegen geblieben ist, nicht auf die Weiche oder die Rampe hinter ihr', () => {
    // One marble does all three rounds. The lower points lie a step too low: it gets stuck in their front arm.
    const l80 = ETAPPEN.flat().find((x) => x.n === 80)!;
    const stuck = end(l80, but(l80, 1, { y: 0 }))!;
    expect(stuck).toMatchObject({ id: 'murmel' });
    expect([stuck.x, stuck.z].map((v) => Math.round(v * 10) / 10)).toEqual([-1, 0.1]);
    // The lift stands right at the basket: two marbles get up, the third one stops before the door.
    const l72 = ETAPPEN.flat().find((x) => x.n === 72)!;
    const [lift] = l72.solution as [Placement];
    const last = end(l72, [{ ...lift, x: 0 }])!;
    expect(last).toMatchObject({ id: 'm3' });
    expect(last.x).toBeGreaterThan(0.17);
    expect(last.x).toBeLessThan(0.4);
    // A wall that has thrown a ball back still says more than the place where it rolled out.
    const l19 = LEVELS.find((x) => x.n === 19)!;
    const wall = l19.solution[0]!;
    expect(reach(wall, end(l19, but(l19, 0, { x: wall.x - 0.1 }))!)).toBeLessThan(0.1);
  });

  it('zeigt auf das letzte erreichte Ziel, wenn das nächste nichts davon gemerkt hat, nicht auf die Gießkanne davor', () => {
    // The flower stands in the beam. The cell behind it is missing, looks another way or stands elsewhere.
    const l = ETAPPEN.flat().find((x) => x.n === 120)!;
    const cell = l.solution.findIndex((p) => p.part === 'fotozelle');
    for (const parts of [l.solution.filter((_, i) => i !== cell), but(l, cell, { yaw: 270 }), but(l, cell, { yaw: 0 }), but(l, cell, { x: 0.3, y: 0, z: -0.1 })])
      expect(end(l, parts)).toMatchObject({ id: 'blume' });
  });

  it('zeigt mit nur einer von zwei Platten auf das Relais, wo die eine auch steht', () => {
    const l = ETAPPEN.flat().find((x) => x.n === 101)!;
    const red = l.solution.find((p) => p.params?.['channel'] === 'rot')!;
    for (const x of [red.x, -0.6]) expect(end(l, [{ ...red, x }])!.id, `Platte bei ${x}`).toBe('relais');
  });

  it('merkt an der Zeitgrenze, ob noch etwas unterwegs ist', () => {
    const at = (l: LevelDef, time: number) => {
      const s = new Session();
      s.load({ ...l, timeout: time }, l.solution);
      s.start();
      const trail = new Trail(s.world, l.goal);
      s.on('sim', (e) => trail.event(e));
      s.on('step', () => trail.watch());
      while (s.phase === 'run') s.update(1 / 60);
      return trail.underWay();
    };
    for (const n of [4, 9, 12, 19, 53]) {
      const l = ETAPPEN.flat().concat(BAND1).find((x) => x.n === n)!;
      const s = new Session();
      s.load(l, l.solution);
      s.start();
      while (s.phase === 'run') s.update(1 / 60);
      expect(at(l, s.world.time - 1), `Level ${n}`).toBe(true);
    }
    // Only the pendulum still swings.
    const l = BAND1.find((x) => x.n === 6)!;
    const s = new Session();
    s.load(l, []);
    s.start();
    const trail = new Trail(s.world, l.goal);
    s.on('sim', (e) => trail.event(e));
    s.on('step', () => trail.watch());
    while (s.phase === 'run') s.update(1 / 60);
    expect([s.quietFor, trail.underWay()]).toEqual([0, false]);
  });

  it('zeigt auf die vorderste einer Schlange, nicht auf die letzte', () => {
    const l = ETAPPEN.flat().find((x) => x.n === 97)!;
    for (const p of l.solution) expect(end(l, [p])!.id, p.part).toBe('erster');
  });

  /**
   * One part of the reference solution is left out; the mark has to be next to the gap. Where something flies or rolls
   * a long way over the bare table from the last part to the missing one, or past the gap to another part, the mark is there:
   * that is how far it got, and pointing at the empty spot would give the solution away. Those are listed with the place
   * that counts. Balls are not looked at: nothing breaks off where one of them is missing.
   */
  const FREE: Record<string, { why: string; x: number; z: number }> = {
    '3/0': { why: 'rolls from the end of the track right across the table', x: -0.6, z: 0.35 },
    '3/1': { why: 'rolls on from the first bumper', x: 1, z: 0.35 },
    '4/0': { why: 'rolls through the gully to the foot of the basket', x: 0.85, z: 0 },
    '7/1': { why: 'jumps from the first trampoline over the cabinet', x: -0.99, z: -0.05 },
    '9/1': { why: 'without its podest the fan cannot stand there either, see 9/2', x: 0.85, z: 0.15 },
    '9/2': { why: 'the switch on the right turns on nothing, the fan belongs to the far left', x: 0.85, z: 0.15 },
    '11/1': { why: 'the marble rolls on to the seesaw, and nobody wakes the weight', x: 0.32, z: -0.16 },
    '14/3': { why: 'the marble leaves its ramp and rolls away', x: -0.55, z: 0.35 },
    '18/0': { why: 'falls off the end of the track and rolls to the foot of the lamp', x: 0.86, z: 0.35 },
    '25/0': { why: 'the first ball leaves the track and rolls through the gap', x: 0.67, z: -0.45 },
    '30/2': { why: 'the last marble leaves the track and rolls away', x: 0.63, z: -0.2 },
    '32/0': { why: 'rolls straight on to the foot of the toaster', x: 0.74, z: -0.3 },
    '40/0': { why: 'the first ball still hits the switch; clock and bowling ball run without the rubber ball', x: 0.37, z: -0.5 },
    '58/0': { why: 'the ball rolls across the whole table to the laser', x: -0.97, z: 0 },
    '59/2': { why: 'the light leaves the table at the last mirror', x: 0.75, z: -0.5 },
    '60/1': { why: 'the second laser burns from the start; the turntable has its back to the first one', x: 0, z: 0.14 },
    '60/2': { why: 'the ball leaves its ramp and rolls away', x: -0.05, z: -0.6 },
    '60/3': { why: 'as 60/2 on the other side', x: 0.05, z: 0.6 },
    '73/1': { why: 'rolls along below the missing lift, to the foot of the last track', x: 0.29, z: 0.2 },
    '77/0': { why: 'both marbles take the left track one right after the other; the second one lies behind the first', x: 0.56, z: -0.36 },
    '102/0': { why: 'the car drives on and gets stuck at the giant domino', x: 0.35, z: 0.21 },
    '113/0': { why: 'the marble leaves its ramp and rolls away', x: -0.82, z: 0.4 },
    '114/1': { why: 'the marble rings the second bell, bounces off and creeps back to the first one', x: -0.99, z: 0.56 },
    '114/2': { why: 'the marble rings the bell at the back and rolls all the way back', x: -0.97, z: -0.08 },
    '115/0': { why: 'the cannonball flies over the basket and off the table; the ear only heard the bang', x: -0.57, z: 0 },
    '118/0': { why: 'marble and toaster are long done when the steel ball on the belt reaches its switch', x: 0.44, z: 0.55 },
    '120/0': { why: 'both marbles fall off the bend and hit the can', x: -0.42, z: 0.18 },
  };
  let turned = 0;
  /** The part of the picture in which the mark is seen well, as in App.bring(). */
  const middle = (w: number, h: number) => ({ left: w * 0.1, top: h * 0.1, right: w * 0.9, bottom: h * 0.86 });
  it.each(LEVELS.map((l) => [l.n, l] as const))('Level %i: liegt nahe an der Lücke, welches Teil auch fehlt', (n, l) => {
    l.solution.forEach((gap, i) => {
      const e = end(l, l.solution.filter((p) => p !== gap));
      // Without some parts the machine does not even begin; then there is no place to show.
      if (!e) return expect(moved, `${n}/${i}: keine Marke`).toBe(false);
      const free = FREE[`${n}/${i}`];
      const name = `Level ${n} ohne ${gap.part} (Teil ${i}): Marke bei ${e.id} (${[e.x, e.y, e.z].map((v) => v.toFixed(2))})`;
      if (free) expect(Math.hypot(e.x - free.x, e.z - free.z), name).toBeLessThan(0.15);
      else if (getPart(gap.part).category !== 'kugeln') expect(reach(gap, e), name).toBeLessThan(0.45);
      // Whoever looks at the other end of the table is taken there, no closer than before, and no part stands before the mark.
      const parts = [...l.fixed, ...l.solution.filter((p) => p !== gap).map((p, k) => ({ ...p, id: `p${k}` }))];
      for (const [w, h] of [[1366, 1024], [1024, 1366], [1512, 860]]) {
        Object.assign(globalThis, { innerWidth: w, innerHeight: h });
        const home = homePose(l, []);
        const from = { ...home, target: [e.x > 0 ? -1.2 : 1.2, home.target[1], home.target[2]] as [number, number, number], distance: home.distance * 0.6 };
        const free = middle(w!, h!);
        const c = shiftPose([e], from, free, parts);
        expect(c.distance, `${name}: Abstand bei ${w} × ${h}`).toBeCloseTo(from.distance, 5);
        const { camera, rig } = cameraIn(l.world, w!, h!);
        rig.set(c);
        rig.update(0);
        const p = new THREE.Vector3(e.x, e.y, e.z).project(camera);
        const [x, y] = [((p.x + 1) / 2) * w!, ((1 - p.y) / 2) * h!];
        expect(x > free.left - 1 && x < free.right + 1 && y > free.top - 1 && y < free.bottom + 1, `${name}: bei ${w} × ${h} an ${x.toFixed(0)}, ${y.toFixed(0)}`).toBe(true);
        expect(blocked(camera.position, e, parts.filter((p) => getPart(p.part).category !== 'kugeln')), `${name}, verdeckt bei ${w} × ${h}`).toBe(false);
        turned += c.azimuth !== home.azimuth || c.polar !== home.polar ? 1 : 0;
      }
    });
  }, 60_000);

  it('dreht die Kamera, wenn etwas vor der Stelle steht', () => expect(turned).toBeGreaterThan(5));

  it('zeigt den letzten gefallenen Stein vor der Lücke', () => {
    const l = LEVELS.find((x) => x.n === 6)!;
    const e = end(l, l.solution.filter((p) => p.part !== 'dominokurve'))!;
    // The row by the wall falls up to the gap where the bend belongs, but no further.
    const bend = l.solution.find((p) => p.part === 'dominokurve')!;
    expect(Math.hypot(e.x - bend.x, e.z - bend.z)).toBeLessThan(0.3);
  });

  it('folgt einem Laserstrahl bis dorthin, wo er hängen bleibt', () => {
    const l = LEVELS.find((x) => x.n === 13)!;
    const e = end(l, l.solution.filter((p) => p.part !== 'spiegel'))!;
    expect(l.fixed.find((p) => p.id === e.id)?.part).toBe('laser');
  });

  it('kennt das Teil, an dem ein Strahl endet', () => {
    const s = new Session();
    s.load(LEVELS.find((x) => x.n === 19)!);
    s.start();
    const seen = new Set<string>();
    while (s.world.time < 2) {
      s.update(1 / 60);
      for (const b of s.world.lasers) if (b.onto) seen.add(b.onto);
    }
    expect([...seen]).toEqual(['zelle', 'parade2']);
    expect(s.world.lasers[0]!.onto).toBeUndefined();
  });
});

describe('Spielstand', () => {
  it('liest von selbst vor, wo es Adeles Stimme gibt, solange niemand gewählt hat', () => {
    const s = new Save(new Memory() as unknown as Storage);
    s.data = parseSave(JSON.stringify({ version: 1, settings: { aloud: false } }));
    expect(s.aloud).toBe(false);
    s.aloudByDefault = () => true;
    expect(s.aloud).toBe(true);
    s.data = parseSave(JSON.stringify({ version: 2, settings: { aloud: false } }));
    expect(s.aloud).toBe(false);
  });

  it('nimmt Unsinn Feld für Feld nicht an', () => {
    const d = parseSave(JSON.stringify({
      version: 1, current: 99, levels: { 1: { solved: true, noHint: 1, par: true, table: [at('domino', 0, 0, 0), { part: 'x' }, 7] }, 21: {}, a: {} },
      machines: [{ name: ' ', parts: 'nein' }, 3], sandbox: [], settings: { quality: 'x', volume: { musik: -1, effekte: 'laut' }, motion: 'an' }, seen: ['a', 1, 'a'],
    }));
    expect(d.current).toBe(20);
    expect(Object.keys(d.levels)).toEqual(['1']);
    expect(d.levels[1]).toMatchObject({ solved: true, noHint: false, par: true });
    expect(d.levels[1]!.table).toHaveLength(1);
    expect(d.machines.map((m) => m.name)).toEqual(['Ohne Namen', 'Ohne Namen']);
    expect(d.settings).toMatchObject({ quality: 'hoch', motion: 'an', volume: { musik: 0, effekte: 0.9, raum: 0.6 } });
    expect(d.seen).toEqual(['a']);
  });

  it('behält Zeitpunkte und zeigt verfälschte als unbekannt', () => {
    const now = Date.UTC(2026, 11, 26);
    const machine = (saved: unknown) => ({ name: 'M', world: 'werkstatt', parts: [], saved });
    // Until now every number was capped at 1e9: that is what older games have on file (12 January 1970).
    const d = parseSave(JSON.stringify({ version: 2, machines: [machine(now), machine(1e9), machine('gestern'), machine(undefined)] }));
    expect(d.machines.map((m) => m.saved)).toEqual([now, 0, 0, 0]);
    expect(parseSave(JSON.stringify(d)).machines[0]!.saved).toBe(now);
  });

  it('hebt einen unlesbaren Stand auf, statt ihn zu überschreiben', () => {
    const m = new Memory();
    m.setItem('was-passiert-dann', '{"levels":');
    const s = new Save(m as unknown as Storage);
    expect(s.damaged).toBe(true);
    s.flush();
    expect(m.getItem('was-passiert-dann.defekt')).toBe('{"levels":');
    expect(new Save(m as unknown as Storage).damaged).toBe(false);
  });

  it('vergibt Sterne nach den Regeln und behält einmal verdiente', () => {
    const s = new Save(new Memory() as unknown as Storage);
    const levels = [level(), level({ n: 2 })];
    const p = new Progress(s, levels);
    expect(p.unlocked(2)).toBe(false);
    s.level(1).hints = 1;
    expect(p.finish(levels[0]!, 9, 2)).toMatchObject({ noHint: false, par: true, fresh: ['solved', 'par'] });
    expect(p.unlocked(2)).toBe(true);
    expect(s.data.current).toBe(2);
    s.level(1).hints = 0;
    expect(p.finish(levels[0]!, 7, 5)).toMatchObject({ noHint: true, par: false, fresh: ['noHint'] });
    expect(p.stars(1)).toBe(3);
    expect(s.level(1)).toMatchObject({ bestTime: 7, bestParts: 2 });
  });
});

describe('Teilen', () => {
  const machine = { name: 'Müll & Söhne', world: 'kueche' as const, parts: [at('rampe', -0.35, 0.05, 0.2, 270, { groesse: 'klein' }), at('domino', 0.15, 0, -0.45, 45)] };

  it('kommt unverändert wieder heraus, als Text, Fragment und ganzer Link', async () => {
    const t = await encodeMachine(machine);
    expect(t).toMatch(/^z[\w-]+$/);
    for (const form of [t, `#maschine=${t}`, ` https://example.org/spiel/#maschine=${t}\n`]) expect(await decodeMachine(form)).toEqual(machine);
  });

  it('weist alles andere ab', async () => {
    const t = await encodeMachine(machine);
    for (const bad of ['', 'hallo', '#maschine=', 'zzzzz', t.slice(0, 20), 'javascript:alert(1)']) expect(await decodeMachine(bad)).toBeNull();
    const bomb = await encodeMachine({ ...machine, name: 'x'.repeat(5_000_000) });
    expect(bomb.length).toBeLessThan(20_000);
    expect(await decodeMachine(bomb)).toBeNull();
  });
});
