import { beforeAll, describe, expect, it } from 'vitest';
import { Editor } from '../src/game/editor.ts';
import { matches, Session } from '../src/game/session.ts';
import { level86 } from '../src/levels/etappe07/level86.ts';
import { BAND1, ETAPPEN, LEVELS } from '../src/levels/index.ts';
import type { Engine } from '../src/render/engine.ts';
import { getPart, initPhysics } from '../src/sim/index.ts';
import type { LevelDef, Placement } from '../src/sim/index.ts';
import type { BenchHost } from '../src/ui/bench.ts';
import { blocked, homePose, samples, Stage } from '../src/ui/stage.ts';
import { cameraIn } from './kamera-lauf.ts';

/**
 * Drags track parts from the shelf with the real camera and without any graphics. What counts is what the player sees: the
 * end of the part on an open end of the track in the picture means that end, however high it hangs above the table.
 */

const WINDOWS = [['iPad quer', 1366, 1024], ['iPad hoch', 1024, 1366], ['Mac', 1512, 860]] as const;
type P2 = { x: number; y: number };
type P3 = { x: number; y: number; z: number };

let Bench: typeof import('../src/ui/bench.ts').Bench;
beforeAll(async () => {
  await initPhysics();
  const media = () => ({ matches: false, addEventListener: () => {} });
  Object.assign(globalThis, { window: { addEventListener: () => {} }, matchMedia: media, document: { addEventListener: () => {}, documentElement: {} } });
  ({ Bench } = await import('../src/ui/bench.ts'));
});

function table(l: LevelDef, [, width, height]: (typeof WINDOWS)[number], parts: Omit<Placement, 'id'>[], above = false) {
  Object.assign(globalThis, { innerWidth: width, innerHeight: height });
  const { camera, rig } = cameraIn(l.world, width, height);
  rig.set(above ? { ...homePose(l, []), target: [0, 0, 0], azimuth: 0, polar: 12, distance: 2.7 } : homePose(l, []));
  rig.update(0);
  camera.updateMatrixWorld();
  const canvas = { addEventListener: () => {}, focus: () => {}, style: {} } as unknown as HTMLCanvasElement;
  const stage = new Stage({ camera, setGhost: () => {}, highlight: () => {}, pick: () => ({ part: null, point: null }) } as unknown as Engine, canvas);
  const session = new Session();
  session.load(l, parts);
  const editor = new Editor(session);
  const host = { active: () => true, overTray: () => false, carrying: () => {}, say: () => {}, inspect: () => {}, did: () => {}, back: () => {} } satisfies BenchHost;
  const bench = new Bench(stage, editor, host);
  /** Where a new part of this kind lands for a pointer there, and whether it joins something. */
  const hold = (part: Placement, at: P2, alone = false): { spot: Placement; onto: string | null } | null => {
    const item = l.inventory.find((i) => matches(i, part))!;
    bench.take(item, 'ziehen', { ...at });
    const c = bench.carry!;
    if (alone) {
      c.alt = c.dirty = true;
      bench.frame();
    }
    const out = c.spot ? { spot: c.spot[0]!, onto: c.onto } : null;
    bench.cancel();
    return out;
  };
  const px = (p: P3): P2 => stage.project(p);
  const metre = (p: P3): number => Math.abs(px({ ...p, y: p.y + 0.1 }).y - px(p).y) * 10;
  /** Where a part of the table lands when it is dragged so that its middle is there. */
  const drag = (part: Placement, at: P2): { spot: Placement; onto: string | null } | null => {
    const from = px(part);
    (bench as unknown as { lift(p: object): void }).lift({ id: part.id, pointer: 1, x: from.x, y: from.y, touch: false });
    const c = bench.carry!;
    Object.assign(c, { ...at, way: 500, dirty: true });
    bench.frame();
    const out = c.spot ? { spot: c.spot[0]!, onto: c.onto } : null;
    bench.cancel();
    return out;
  };
  return { editor, hold, drag, px, metre, eye: camera.position };
}
const id = (p: Omit<Placement, 'id'>, i: number): Placement => ({ ...p, id: `l${i}` });
const same = (a: Placement, b: Placement): boolean => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 0.01 && (a.yaw - b.yaw) % 360 === 0;

describe('Einrasten nach dem Bild', () => {
  it.each(LEVELS.map((l) => [l.n, l] as const))('Level %i: ein Bahnteil rastet dort ein, wo es im Bild anliegt', (_n, l) => {
    l.solution.forEach((want, i) => {
      const rest = l.solution.filter((_, k) => k !== i);
      for (const w of WINDOWS) {
        const { editor, hold, px } = table(l, w, rest);
        const joint = editor.joints([{ ...id(want, i) }], true).find((j) => same(j.group[0]!, id(want, i)));
        if (!joint) continue;
        const me = joint.group[0]!;
        const name = `${w[0]}: ${want.part} (${me.x}, ${me.y}, ${me.z})`;
        const lands = (at: P2, how: string): void => {
          const got = hold(id(want, i), at);
          // Held even closer to where it would join another end: that one is meant just as well.
          const off = (p: P3): number => Math.hypot(px(p).x - at.x, px(p).y - at.y);
          if (got?.onto && off(got.spot) < off(me)) return;
          expect(got && `${got.spot.x}, ${got.spot.y}, ${got.spot.z}`, `${name}, ${how}`).toBe(`${me.x}, ${me.y}, ${me.z}`);
        };
        // Held where it belongs, and a finger's breadth beside it.
        const at = { ...px(me) };
        for (const [dx, dy] of [[0, 0], [14, 0], [-14, 0], [0, 14], [0, -14]] as const) lands({ x: at.x + dx, y: at.y + dy }, `${dx}/${dy} px daneben`);
        // Moved until its end lies on the open end in the picture, wherever it hangs then.
        for (let k = 0; k < 6; k++) {
          const free = hold(id(want, i), at, true)?.spot;
          if (!free) break;
          const [a, b] = [px({ x: free.x + joint.end.x - me.x, y: free.y + joint.end.y - me.y, z: free.z + joint.end.z - me.z }), px(joint.end)];
          at.x += b.x - a.x;
          at.y += b.y - a.y;
          if (Math.hypot(b.x - a.x, b.y - a.y) < 12) lands(at, 'Ende an Ende');
        }
      }
    });
  });

  it('stellt den Paternoster dahin, wo seine Tür an der Bahn und sein Ausgang am Klotz liegt, auch von oben', () => {
    // 71: nothing but bare table between track and tower. 77: on the podest, a step below the ramp. 80: between points and tower.
    for (const n of [71, 72, 73, 77, 80]) {
      const l = ETAPPEN.flat().find((q) => q.n === n)!;
      const i = l.solution.findIndex((p) => p.part === 'paternoster');
      const want = id(l.solution[i]!, i);
      const rest = l.solution.filter((_, k) => k !== i);
      for (const w of WINDOWS) for (const above of [false, true]) {
        const { hold, drag, editor, px } = table(l, w, [...rest, ...(n === 80 ? [{ ...l.solution[i]!, z: want.z + 0.05 }] : [])], above);
        const at = px(want);
        const name = `Level ${n}, ${w[0]}${above ? ' von oben' : ''}`;
        const lands = (got: Placement | undefined, how: string): void => {
          expect(got && [got.y, got.z, got.yaw], `${name}, ${how}`).toEqual([want.y, want.z, want.yaw]);
          // In level 80 its door may just as well touch the track.
          expect(Math.abs(got!.x - want.x), `${name}, ${how}`).toBeLessThan(n === 80 ? 0.051 : 0.001);
        };
        if (n === 80) {
          // Moved by a step it stays on the podest.
          const on = editor.session.placements.find((p) => p.part === 'paternoster')!;
          for (const [dx, dy] of [[0, 0], [15, 0], [-15, 0], [0, 15], [0, -15]] as const) lands(drag(on, { x: at.x + dx, y: at.y + dy })?.spot, `${dx}/${dy} px daneben verschoben`);
        } else for (const [dx, dy] of [[0, 0], [20, 0], [-20, 0], [0, 20], [0, -20]] as const) lands(hold(want, { x: at.x + dx, y: at.y + dy })?.spot, `${dx}/${dy} px daneben`);
      }
    }
  });

  it('behält die Richtung, in die der Spieler ein Teil gedreht hat, auch wenn es so nur rückwärts anschließt', () => {
    // The flap that opens under whoever comes from behind: its outlet on the outlet of the ramp.
    const [ramp, bridge] = level86.solution as [Placement, Placement];
    const { x: _x, y: _y, z: _z, ...kind } = bridge;
    for (const w of WINDOWS) for (const byHand of [true, false]) {
      const { editor, drag, px } = table(level86, w, [ramp, { ...kind, x: -0.3, y: 0.2, z: 0.4, yaw: byHand ? 0 : 180 }]);
      const lies = editor.session.placements.find((p) => p.part === bridge.part)!;
      if (byHand) editor.turnTo(lies.id, 180);
      const got = drag(editor.get(lies.id)!, px(bridge as Placement))!;
      expect(got.onto).toBe(editor.session.placements[0]!.id);
      // Without a hand on it, it turns to the way the ball goes and hangs a step lower.
      expect([got.spot.x, got.spot.y, got.spot.z, got.spot.yaw], `${w[0]}, ${byHand ? 'gedreht' : 'nicht gedreht'}`).toEqual(byHand ? [0.35, 0.35, 0, 180] : [0.35, 0.3, 0, 0]);
    }
  });

  /** Every stage of both notebooks in which the player gets a ball. */
  const ROLLING = [...BAND1, ...ETAPPEN.flat()].filter((l) => l.inventory.some((i) => getPart(i.part).category === 'kugeln')).map((l) => [l.n, l] as const);
  const balls = (l: LevelDef) => l.solution.filter((p, i) => getPart(p.part).category === 'kugeln' && l.solution.findIndex((q) => q.part === p.part) === i);
  const solid = (l: LevelDef) => l.fixed.filter((p) => getPart(p.part).category === 'bahn' || getPart(p.part).supports);

  it.each(ROLLING)('Level %i: keine Kugel verschwindet unter oder hinter einem festen Teil', (_n, l) => {
    const walls = solid(l);
    for (const w of WINDOWS) {
      const { hold, eye } = table(l, w, []);
      for (const ball of balls(l)) for (let x = 0.1; x < 0.92; x += 0.043) for (let y = 0.1; y < 0.85; y += 0.049) {
        const got = hold(id(ball, 0), { x: x * w[1], y: y * w[2] });
        if (!got || got.onto) continue;
        expect(samples(got.spot).every((q) => blocked(eye, q, walls)), `${w[0]}: ${ball.part} bei ${x.toFixed(2)}/${y.toFixed(2)} liegt unsichtbar auf ${[got.spot.x, got.spot.y, got.spot.z]}`).toBe(false);
      }
    }
  });

  it('lässt eine Kugel in das Loch zwischen Klötzen fallen, auf dessen Öffnung man zeigt', () => {
    // From the tablet's seat the floor of either pit is hidden; what the player points at is the opening.
    for (const [n, top] of [[27, 0.4], [30, 0.1]] as const) {
      const l = LEVELS.find((q) => q.n === n)!;
      const ball = l.solution.find((p) => p.part === 'gummiball')!;
      for (const w of WINDOWS) {
        const { hold, px } = table(l, w, []);
        let [hits, all] = [0, 0];
        for (let i = -4; i <= 4; i++) for (let k = -4; k <= 4; k++) {
          const got = hold(id(ball, 0), px({ x: ball.x + i * 0.01, y: top, z: ball.z + k * 0.01 }));
          all++;
          if (got && got.spot.y === ball.y && Math.abs(got.spot.x - ball.x) < 0.06 && got.spot.z === ball.z) hits++;
        }
        // Upright, a pair of points stands right before the pothole of level 30 and takes most of it.
        expect(hits / all, `Level ${n}, ${w[0]}`).toBeGreaterThan(n === 30 && w[0] === 'iPad hoch' ? 0.2 : 0.65);
      }
    }
  });

  it('stellt ein Teil auf den Klotz, auf dessen Vorderseite man zeigt, nicht dahinter', () => {
    const kinds = ['kerze', 'domino', 'dominoreihe', 'klotz', 'laser', 'murmel', 'rampe', 'trampolin', 'magnet'];
    const l: LevelDef = { ...BAND1[0]!, goal: [], solution: [], inventory: kinds.map((part) => ({ part, count: 1 })), fixed: [
      { id: 'hoch', part: 'podest', x: -0.4, y: 0, z: 0, yaw: 0, params: { hoehe: 0.4 } }, { id: 'nieder', part: 'podest', x: 0.4, y: 0, z: 0, yaw: 0, params: { hoehe: 0.1 } },
      // Two on top of each other: the lower one has no room left, so the upper one is meant.
      { id: 'unten', part: 'podest', x: 0, y: 0, z: -0.4, yaw: 0, params: { hoehe: 0.2 } }, { id: 'oben', part: 'podest', x: 0, y: 0.2, z: -0.4, yaw: 0, params: { hoehe: 0.2 } },
    ] };
    for (const w of WINDOWS) {
      const { hold, px } = table(l, w, []);
      for (const [i, part] of kinds.entries()) for (const [x, top, z] of [[-0.4, 0.4, 0.1], [0.4, 0.1, 0.1], [0, 0.4, -0.3]] as const) {
        const rise = getPart(part).floating ? hold({ id: 'a', part, x: 0, y: 0, z: 0, yaw: 0 }, px({ x: 0.9, y: 0, z: 0.4 }))!.spot.y : 0;
        for (const y of [0.02, 0.08, 0.15, 0.25, 0.35, 0.39]) for (const dx of [-0.08, 0, 0.08]) {
          if (y >= top) continue;
          const got = hold({ id: `t${i}`, part, x: 0, y: 0, z: 0, yaw: 0 }, px({ x: x + dx, y, z }));
          const name = `${w[0]}: ${part} auf ${x}/${y}/${z}`;
          expect(got && got.spot.y - rise, name).toBeCloseTo(top, 5);
          expect(Math.abs(got!.spot.x - x), name).toBeLessThan(0.21);
        }
      }
      // What stands before the block is still reached as before.
      const got = hold({ id: 't', part: 'kerze', x: 0, y: 0, z: 0, yaw: 0 }, px({ x: -0.4, y: 0, z: 0.2 }))!;
      expect([got.spot.x, got.spot.y, got.spot.z], w[0]).toEqual([-0.4, 0, 0.2]);
    }
  });

  it('stapelt Eis und Klötze genau übereinander, schräg und von oben', () => {
    const l117 = ETAPPEN.flat().find((q) => q.n === 117)!;
    const l: LevelDef = { ...l117, inventory: ['eisblock', 'klotz', 'podest'].map((part) => ({ part, count: 4 })) };
    const [x, z] = [-0.4, 0];
    for (const w of WINDOWS) for (const above of [false, true]) for (const [part, below] of [['eisblock', 'eisblock'], ['eisblock', 'klotz'], ['klotz', 'klotz']] as const) for (const n of [1, 2, 3]) {
      const stack = Array.from({ length: n }, (_, i) => id({ part: below, x, y: i / 10, z, yaw: 0 }, i));
      const { hold, px } = table(l, w, stack, above);
      const over = (p: P3, dx = 0, dy = 0) => hold({ id: 't', part, x: 0, y: 0, z: 0, yaw: 0 }, { x: px(p).x + dx, y: px(p).y + dy })!.spot;
      const name = `${w[0]}${above ? ' von oben' : ''}: ${part} auf ${n} ${below}`;
      const middle = { x, y: n / 10, z };
      // The finger stays where it put down the first block, while the top of the tower moves on in the picture.
      for (const dx of [-10, 0, 10]) for (const dy of [-10, 0]) expect(over({ x, y: 0, z }, dx, dy), `${name}, Finger ${dx}/${dy} px neben dem Fuß`).toMatchObject(middle);
      // The front, and the top all over, whatever of it is seen.
      for (const y of [0.01, 0.05, 0.08]) expect(over({ x, y: n / 10 - y, z: z + 0.05 }), `${name}, Vorderseite`).toMatchObject(middle);
      for (const dx of [-0.04, 0, 0.04]) for (const dz of [-0.04, 0, 0.04]) expect(over({ x: x + dx, y: n / 10, z: z + dz }), `${name}, Oberseite ${dx}/${dz}`).toMatchObject(middle);
      // A finger that goes up with the edge of a tower may be a little past it.
      if (n > 1) expect(over({ x, y: n / 10, z: z - 0.06 }), `${name}, Oberkante`).toMatchObject(middle);
      // Whoever wants it a step off points right beside it: at the rim of the top from above, else next to the foot.
      const [top, foot] = [px({ x, y: n / 10, z }), px({ x, y: 0, z })];
      const off = [];
      for (let dx = -60; dx <= 60; dx += 10) for (let py = Math.min(top.y, foot.y) - 60; py <= foot.y + 30; py += 10) off.push(hold({ id: 't', part, x: 0, y: 0, z: 0, yaw: 0 }, { x: foot.x + dx, y: py })?.spot);
      expect(off.filter((s) => s?.y === n / 10 && (s.x !== x || s.z !== z) && Math.hypot(s.x - x, s.z - z) < 0.08).length, `${name}, versetzt`).toBeGreaterThan(5);
    }
    // On a bigger block the player chooses the place; one of the same size goes right on top.
    const { hold, px } = table(l, WINDOWS[0], [id({ part: 'podest', x: 0.4, y: 0, z: 0.4, yaw: 0, params: { hoehe: 0.2 } }, 0)], true);
    for (const [part, dx] of [['klotz', 0.05], ['eisblock', -0.05], ['podest', 0]] as const)
      expect(hold({ id: 't', part, x: 0, y: 0, z: 0, yaw: 0 }, px({ x: 0.4 + (dx || 0.05), y: 0.2, z: 0.4 }))!.spot, `${part} auf einem Podest`).toMatchObject({ x: Math.round((0.4 + dx) * 100) / 100, y: 0.2, z: 0.4 });
  });

  it('nimmt den Tisch neben und hinter einem Klotz, wenn man genau dorthin zeigt', () => {
    const l: LevelDef = { ...BAND1[0]!, goal: [], solution: [], inventory: [{ part: 'klotz', count: 2 }], fixed: [] };
    const there = id({ part: 'klotz', x: 0, y: 0, z: 0, yaw: 0 }, 0);
    for (const w of WINDOWS) for (const above of [false, true]) {
      const { hold, px, eye } = table(l, w, [there], above);
      let [seen, hits] = [0, 0];
      for (let i = -6; i <= 6; i++) for (let k = -6; k <= 6; k++) {
        const at = { x: Math.round(i * 5) / 100 + 0, y: 0, z: Math.round(k * 5) / 100 + 0 };
        // Right behind it the block itself is in the way: there it is the block that the player points at.
        if (Math.max(Math.abs(i), Math.abs(k)) < 2 || blocked(eye, { ...at, y: 0.001 }, [there])) continue;
        seen++;
        const { spot } = hold({ id: 't', part: 'klotz', x: 0, y: 0, z: 0, yaw: 0 }, px(at))!;
        if (spot.x === at.x && spot.y === 0 && spot.z === at.z) hits++;
      }
      expect(seen).toBeGreaterThan(130);
      // One or two lie so close above its edge that the line of sight grazes it.
      expect(seen - hits, `${w[0]}${above ? ' von oben' : ''}`).toBeLessThan(3);
    }
  });

  it('lässt die Druckplatte entlang der Spur ausweichen, nicht zur Seite', () => {
    // Before, it went behind the lane without a word, where no car ever comes.
    const l = LEVELS.find((q) => q.n === 102)!;
    const plate = l.solution.find((p) => p.part === 'druckplatte')!;
    const car = l.fixed.find((p) => p.part === 'aufziehauto')!;
    for (const w of WINDOWS) {
      const { hold, px } = table(l, w, []);
      const lands = (x: number, z: number, y = 0) => {
        const { spot } = hold(id(plate, 0), px({ x, y, z }))!;
        return [spot.x, spot.z];
      };
      // On the car, and in the gap for the last domino behind it: right before the car.
      for (let x = -0.6; x < -0.24; x += 0.05) expect(lands(x, car.z), `${w[0]}: bei ${x.toFixed(2)}`).toEqual([-0.2, car.z]);
      // All over its picture too, though the line of sight only ends behind it.
      for (const x of [-0.46, -0.4, -0.34]) for (const [y, z] of [[0.08, 0.17], [0.08, 0.23], [0.04, 0.24]] as const) expect(lands(x, z, y), `${w[0]}: Auto bei ${x}/${y}/${z}`).toEqual([-0.2, car.z]);
      // Where there is room it stays, before the car and beside it; right beside it, it only moves over a step.
      for (const [x, z] of [[-0.15, 0.2], [0.05, 0.2], [-0.4, 0.05], [-0.2, 0.35]] as const) expect(lands(x, z), `${w[0]}: frei bei ${x}/${z}`).toEqual([x, z]);
      expect(lands(-0.4, 0.3), `${w[0]}: neben dem Auto`).toEqual([-0.4, 0.35]);
    }
  });

  it('legt eine Kugel auf die Weiche, wenn man sie über ihr loslässt, und nicht darunter', () => {
    const l = LEVELS.find((q) => q.n === 30)!;
    const places = l.fixed.filter((p) => p.part === 'weiche').flatMap((p) => getPart('weiche').supports!({}).map((r) => {
      const a = (p.yaw * Math.PI) / 180;
      return [p.x + r.x * Math.cos(a) + r.z * Math.sin(a), p.y + r.y, p.z - r.x * Math.sin(a) + r.z * Math.cos(a)].map((v) => Math.round(v * 100) / 100 + 0) as [number, number, number];
    }));
    expect(places).toHaveLength(10);
    for (const w of WINDOWS) for (const ball of balls(l)) {
      const { hold, px } = table(l, w, []);
      const seen = new Set<string>();
      for (const [x, y, z] of places) {
        const { spot } = hold(id(ball, 0), px({ x, y, z }))!;
        // Two switches overlap in the picture: then it may be the place in front.
        expect(places, `${w[0]}: ${ball.part} über ${x}/${y}/${z}`).toContainEqual([spot.x, spot.y, spot.z]);
        seen.add([spot.x, spot.y, spot.z].join());
      }
      expect(seen.size).toBeGreaterThan(7);
    }
  });

  it.each(LEVELS.map((l) => [l.n, l] as const))('Level %i: nichts sieht verbunden aus, was es nicht ist', (_n, l) => {
    const kinds = l.solution.filter((p, i) => l.solution.findIndex((q) => q.part === p.part) === i);
    for (const w of WINDOWS) {
      const { editor, hold, px, metre } = table(l, w, []);
      for (const kind of kinds) for (let x = 0.12; x < 0.9; x += 0.026) for (let y = 0.1; y < 0.85; y += 0.029) {
        const got = hold(id(kind, 0), { x: x * w[1], y: y * w[2] });
        if (!got || got.onto) continue;
        for (const j of editor.meetings([got.spot], false)) {
          const [m, e] = [j.group[0]!, j.end];
          const mine = { x: got.spot.x + e.x - m.x, y: got.spot.y + e.y - m.y, z: got.spot.z + e.z - m.z };
          const [a, b] = [px(mine), px(e)];
          const looks = Math.hypot(a.x - b.x, a.y - b.y) / metre(e);
          const is = Math.hypot(mine.x - e.x, mine.y - e.y, mine.z - e.z);
          expect(looks < 0.045 && is > 0.08, `${w[0]}: ${kind.part} bei ${[got.spot.x, got.spot.y, got.spot.z]} scheint an ${j.to} zu liegen (${is.toFixed(2)} m entfernt)`).toBe(false);
        }
      }
    }
  }, 240_000);
});
