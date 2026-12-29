import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Editor } from '../src/game/editor.ts';
import { Session } from '../src/game/session.ts';
import { LEVELS } from '../src/levels/index.ts';
import { Cables } from '../src/render/cables.ts';
import type { Engine } from '../src/render/engine.ts';
import { BEFORE } from '../src/render/moving.ts';
import { initPhysics, SimWorld, withIds } from '../src/sim/index.ts';
import type { LevelDef, Placement } from '../src/sim/index.ts';
import type { BenchHost } from '../src/ui/bench.ts';
import { Glide } from '../src/ui/glide.ts';
import { homePose, Stage } from '../src/ui/stage.ts';
import { cameraIn } from './kamera-lauf.ts';

/** A part in the hand is where the pointer is: in the very next picture, and without building a world for every cell it passes. */

const FRAME = 1000 / 60;
let Bench: typeof import('../src/ui/bench.ts').Bench;
let now = 0;
beforeAll(async () => {
  await initPhysics();
  Object.assign(globalThis, {
    window: { addEventListener: () => {}, performance }, // without its clock the physics engine gives up
    matchMedia: () => ({ matches: false, addEventListener: () => {} }), document: { addEventListener: () => {}, documentElement: {} },
    innerWidth: 1366, innerHeight: 1024,
  });
  ({ Bench } = await import('../src/ui/bench.ts'));
});
afterEach(() => { vi.restoreAllMocks(); });

type Ghost = { x: number; y: number; z: number } | null;
function table(l: LevelDef, parts: Omit<Placement, 'id'>[]) {
  now = performance.now();
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const { camera, rig } = cameraIn(l.world, 1366, 1024);
  rig.set(homePose(l, []));
  rig.update(0);
  camera.updateMatrixWorld();
  const seen = { ghost: null as Ghost, worlds: 0 };
  const canvas = { addEventListener: () => {}, focus: () => {}, style: {} } as unknown as HTMLCanvasElement;
  const stage = new Stage({ camera, setGhost: (p: Ghost) => { seen.ghost = p; }, highlight: () => {}, pick: () => ({ part: null, point: null }) } as unknown as Engine, canvas);
  const session = new Session();
  session.load(l, parts);
  session.on('change', () => { seen.worlds++; });
  const editor = new Editor(session);
  const host = { active: () => true, overTray: (_x, y) => y > 1000, carrying: () => {}, say: () => {}, inspect: () => {}, did: () => {}, back: () => {} } satisfies BenchHost;
  const bench = new Bench(stage, editor, host);
  const inner = bench as unknown as { lift(p: object): void; follow(c: object, e: object): void };
  return {
    bench, editor, session, stage, seen,
    lift(p: Placement) {
      const at = stage.project(p);
      inner.lift({ id: p.id, pointer: 1, x: at.x, y: at.y, touch: false });
      return at;
    },
    /** One turn of the loop in main.ts: the event, the hand, the time that passes. */
    frame(at?: { x: number; y: number }) {
      if (at) inner.follow(bench.carry!, { clientX: at.x, clientY: at.y, timeStamp: now, altKey: false });
      session.update(FRAME / 1000);
      bench.frame();
      now += FRAME;
    },
  };
}

const level = (n: number): LevelDef => LEVELS.find((l) => l.n === n)!;
const empty = (): LevelDef => ({ ...level(1), fixed: [], inventory: [{ part: 'klotz', count: 3 }, { part: 'schalter', count: 1 }] });
const block = { part: 'klotz', x: -0.6, y: 0, z: 0.2, yaw: 0 };

describe('Teil in der Hand', () => {
  for (const fresh of [true, false]) it(fresh ? 'aus der Leiste: im nächsten Bild unter dem Zeiger' : 'vom Tisch: im nächsten Bild unter dem Zeiger, ohne neue Welt', () => {
    const t = table(empty(), fresh ? [] : [block]);
    let from = t.stage.project({ x: -0.6, y: 0, z: 0.2 });
    if (fresh) t.bench.take(t.session.level.inventory[0]!, 'ziehen', from);
    else from = t.lift(t.session.placements[0]!);
    const to = t.stage.project({ x: 0.6, y: 0, z: 0.2 }), steps = 60;
    const speed = Math.hypot(to.x - from.x, to.y - from.y) / steps;
    for (let i = 1; i <= steps; i++) {
      const at = { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps };
      t.frame(at);
      if (i < 8) continue;
      const shown = fresh ? t.seen.ghost! : t.session.world.parts.get(t.session.placements[0]!.id)!.pos;
      const p = t.stage.project(shown);
      // It may only be ahead, by the two pictures that go by until this one is seen, never behind: that would be a picture late.
      const ahead = ((p.x - at.x) * (to.x - from.x) + (p.y - at.y) * (to.y - from.y)) / (speed * steps) / speed;
      expect(ahead, `Bild ${i}`).toBeGreaterThan(-0.2);
      expect(ahead, `Bild ${i}`).toBeLessThan(2.6);
    }
    expect(t.seen.worlds).toBe(0);
    // The pointer rests: the part stands in its cell, and the world is built for that, once.
    for (let i = 0; i < 20; i++) t.frame();
    const spot = t.bench.carry!.spot![0]!;
    expect(spot).toMatchObject({ x: 0.6, y: 0, z: 0.2 });
    if (fresh) expect(t.seen.ghost).toMatchObject({ x: 0.6, y: 0, z: 0.2 });
    else {
      expect(t.session.world.parts.get(spot.id)!.pos).toEqual({ x: 0.6, y: 0, z: 0.2 });
      expect(t.session.world.displaced.size).toBe(0);
      expect(t.seen.worlds).toBe(1);
    }
    t.bench.drop();
    expect(t.session.placements).toHaveLength(1);
    expect(t.session.placements[0]).toMatchObject({ x: 0.6, y: 0, z: 0.2 });
  });

  it('quer über andere Teile: es bleibt beim Zeiger, statt an jedem Platz zu kleben, und steht in Ruhe auf einem', () => {
    const wall = [-0.2, -0.1, 0, 0.1, 0.2].flatMap((x) => [0.2, 0.3].map((z) => ({ part: 'schalter', x, y: 0, z, yaw: 0 })));
    const t = table({ ...empty(), fixed: withIds(wall.map((p, i) => ({ ...p, id: `w${i}` }))) }, [block]);
    const { id } = t.session.placements[0]!, from = t.lift(t.session.placements[0]!), to = t.stage.project({ x: 0.6, y: 0, z: 0.2 });
    const steps = 60, way = Math.hypot(to.x - from.x, to.y - from.y);
    let beside = 0;
    for (let i = 1; i <= steps; i++) {
      const at = { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps };
      t.frame(at);
      if (i < 8) continue;
      const p = t.stage.project(t.session.world.parts.get(id)!.pos), spot = t.stage.project(t.bench.carry!.spot![0]!);
      expect(((p.x - at.x) * (to.x - from.x) + (p.y - at.y) * (to.y - from.y)) / way / (way / steps), `Bild ${i}`).toBeGreaterThan(-0.2);
      expect(Math.hypot(p.x - at.x, p.y - at.y), `Bild ${i}`).toBeLessThan((2.6 * way) / steps);
      beside = Math.max(beside, Math.hypot(spot.x - at.x, spot.y - at.y));
    }
    expect(beside).toBeGreaterThan((3 * way) / steps); // otherwise nothing was in its way
    for (let i = 0; i < 20; i++) t.frame(t.stage.project({ x: 0, y: 0, z: 0.25 }));
    const { x, y, z } = t.bench.carry!.spot![0]!;
    expect(t.session.world.parts.get(id)!.pos).toEqual({ x, y, z });
    expect(t.editor.reason(t.session.placements[0]!)).toBeFalsy();
  });

  it('losgelassen mitten in der Bewegung: es steht da, wo der Zeiger war, und alles lässt sich zurücknehmen', () => {
    const t = table(empty(), [block]);
    t.lift(t.session.placements[0]!);
    for (let i = 1; i <= 10; i++) t.frame(t.stage.project({ x: -0.6 + i * 0.06, y: 0, z: 0.2 }));
    t.bench.drop();
    expect(t.session.placements[0]).toMatchObject({ x: 0, z: 0.2 });
    expect(t.session.world.parts.get(t.session.placements[0]!.id)!.pos).toEqual({ x: 0, y: 0, z: 0.2 });
    expect(t.session.world.displaced.size).toBe(0);
    expect(t.editor.undo()).toBe(true);
    expect(t.session.placements[0]).toMatchObject({ x: -0.6, z: 0.2 });
  });

  it('abgebrochen: es steht wieder, wo es war', () => {
    const t = table(empty(), [block]);
    const p = t.session.placements[0]!;
    for (const pause of [0, 20]) {
      t.lift(p);
      for (let i = 1; i <= 10; i++) t.frame(t.stage.project({ x: -0.6 + i * 0.06, y: 0, z: 0.2 }));
      for (let i = 0; i < pause; i++) t.frame();
      t.bench.cancel();
      expect(t.session.placements[0]).toMatchObject(block);
      expect(t.session.world.parts.get(p.id)!.pos).toEqual({ x: -0.6, y: 0, z: 0.2 });
    }
    expect(t.editor.canUndo).toBe(false);
  });

  it('über die Leiste und zurück: die Welt kennt es wieder', () => {
    const t = table(empty(), [block, { ...block, y: 0.1, part: 'schalter' }].slice(0, 1));
    const { id } = t.session.placements[0]!;
    t.lift(t.session.placements[0]!);
    t.frame(t.stage.project({ x: 0, y: 0, z: 0.2 }));
    t.frame({ x: 600, y: 1010 });
    expect(t.session.placements).toHaveLength(0);
    t.frame(t.stage.project({ x: 0.2, y: 0, z: 0.2 }));
    expect(t.session.world.parts.has(id)).toBe(true);
    t.frame({ x: 600, y: 1010 });
    t.bench.drop();
    expect(t.session.placements).toHaveLength(0);
    expect(t.editor.undo()).toBe(true);
    expect(t.session.placements[0]).toMatchObject(block);
  });

  it('solange etwas in der Hand ist, wird keine Welt für den nächsten Lauf gebaut', () => {
    const t = table(empty(), [block, { ...block, x: 0.6 }]);
    const spare = () => (t.session as unknown as { spare: unknown }).spare;
    t.lift(t.session.placements[0]!);
    for (let i = 0; i < 90; i++) t.frame();
    expect(spare()).toBeNull();
    t.bench.cancel();
    for (let i = 0; i < 90; i++) t.frame();
    expect(spare()).not.toBeNull();
  });

  it('der Lauf danach ist bitgleich', () => {
    const l = level(1), parts = withIds(l.solution).map(({ id: _id, ...p }) => p);
    const t = table(l, parts);
    const run = (s: Session): string => {
      expect(s.start()).toBe(true);
      for (let i = 0; i < 120; i++) s.update(1 / 60);
      return JSON.stringify([...s.world.parts.values()].flatMap((p) => [...p.bodies.values()].map((b) => b.rb.translation())));
    };
    const first = run(t.session);
    t.session.reset();
    const p = t.session.placements.find((q) => t.stage.project(q).ok)!;
    t.lift(p);
    for (const x of [0.1, 0.2, 0.3, 0.2, 0.1, 0]) t.frame(t.stage.project({ ...p, x: p.x + x }));
    t.session.show([{ ...p, x: p.x + 0.033, yaw: p.yaw + 45 }]);
    t.bench.cancel();
    expect(run(t.session)).toBe(first);
  });
});

describe('Kabel eines Teils in der Hand', () => {
  const scene: Placement[] = [{ id: 's', part: 'schalter', x: -0.5, y: 0, z: 0, yaw: 0 }, { id: 'l', part: 'lampe', x: 0.5, y: 0, z: 0, yaw: 0 }, { id: 'b', part: 'klotz', x: 0, y: 0, z: 0.4, yaw: 0 }];
  const vertices = (c: Cables, name = 'position'): Float32Array => ((c.group.children[0] as unknown as { geometry: { getAttribute(k: string): { array: Float32Array } } }).geometry.getAttribute(name).array).slice();
  it('gehen mit dem Stecker mit und liegen danach wie zuvor', () => {
    const w = new SimWorld(scene), c = new Cables();
    c.update(w, 0);
    const laid = vertices(c), build = vi.spyOn(c as unknown as { build(w: SimWorld): void }, 'build');
    const to = (id: string, x: number, z: number): Float32Array => {
      w.displace(w.part(id), { x, y: 0, z }, w.part(id).rot);
      c.update(w, 0);
      return vertices(c);
    };
    expect(to('b', 0.1, 0.4)).toEqual(laid);
    const pulled = to('l', 0.7, 0.3), last = laid.length - 3;
    // The first vertex belongs to the switch, the last to the plug in the lamp.
    for (const i of [0, 1, 2]) expect(pulled[i]).toBeCloseTo(laid[i]!, 5);
    for (const [i, d] of [0.2, 0, 0.3].entries()) expect(pulled[last + i]! - laid[last + i]!).toBeCloseTo(d, 5);
    // The temporal filter has to know where it was in the picture before: otherwise it takes the thin cable for noise, and nothing is left of it.
    expect(vertices(c, BEFORE)).toEqual(laid);
    c.update(w, 0);
    expect(vertices(c)).toEqual(pulled);
    expect(vertices(c, BEFORE)).toEqual(pulled);
    to('l', 0.5, 0).forEach((v, i) => expect(v).toBeCloseTo(laid[i]!, 5));
    // Put back by a new world with everything in its old place: nothing is laid anew there.
    to('l', 0.7, 0.3);
    const same = new SimWorld(scene);
    c.update(same, 0);
    expect(vertices(c)).toEqual(laid);
    same.free();
    expect(build).not.toHaveBeenCalled();
    c.dispose();
    w.free();
  });
  it('folgen dem Strahl eines Lasers, der sich bewegt', () => {
    const w = new SimWorld([{ id: 'a', part: 'laser', x: -0.5, y: 0, z: 0, yaw: 0, params: { dauer: true } }, { id: 'k', part: 'klotz', x: 0.3, y: 0, z: 0, yaw: 0 }]);
    w.aimLasers();
    const end = () => w.lasers[0]!.path.at(-1)!;
    const before = end().x;
    w.displace(w.part('k'), { x: 0.1, y: 0, z: 0 }, w.part('k').rot);
    w.aimLasers();
    expect(end().x).toBeCloseTo(before - 0.2, 4);
    w.displace(w.part('a'), { x: -0.5, y: 0, z: 0.013 }, w.part('a').rot);
    w.aimLasers();
    expect(end().z).toBeCloseTo(0.013, 4);
    w.free();
  });
});

describe('Weiche Bewegung in der Hand', () => {
  const M = 0.05 / 22, cell = (x: number) => ({ x: Math.round(x / 22) * 0.05, y: 0, z: 0 }), at = (x: number) => ({ x: x * M, y: 0, z: 0 });
  it('langsam bleibt das Teil im Raster, und beim Anhalten steht es nach 0,2 s genau darin', () => {
    const g = new Glide();
    let t = 0, x = 0;
    for (; t < 1500; t += FRAME) {
      g.point(t, x += 0.4, 0);
      const s = g.next(t, cell(x), at(x));
      expect(Math.abs(s.x - cell(x).x)).toBeLessThan(0.0501);
    }
    for (let i = 0; i < 60; i++, t += FRAME) g.point(t, x += 12, 0), g.next(t, cell(x), at(x));
    for (const end = t + 200; t < end; t += FRAME) g.next(t, cell(x), at(x));
    expect(g.next(t, cell(x), at(x))).toEqual(cell(x));
  });
  it('liegt der Platz weit neben dem Zeiger, zeigt es bei vorsichtiger Hand den Platz, bei schneller den Zeiger', () => {
    const seat = { x: 0.4, y: 0.1, z: 0 };
    for (const [speed, place] of [[1.6, true], [8, false]] as const) {
      const g = new Glide();
      let s = seat;
      const free = (i: number) => ({ x: 0.25 + i * 0.0005, y: 0.1, z: 0 });
      for (let i = 0; i < 30; i++) {
        g.point(i * FRAME, i * speed, 0);
        s = g.next(i * FRAME, seat, free(i));
      }
      if (place) expect(s).toEqual(seat);
      else expect(s.x).toBeCloseTo(free(29).x, 2);
    }
  });
});
