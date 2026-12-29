import { beforeAll, describe, expect, it } from 'vitest';
import { checkPlacement, dist, getPart, initPhysics, qRot, qYaw, SimWorld, snap, v3 } from '../src/sim/index.ts';
import type { Params, Placement, SimEvent } from '../src/sim/index.ts';
import { ROSE, SPOT_X } from '../src/sim/parts/giesskanne.ts';
import { RISE, SWELL, UPRIGHT } from '../src/sim/parts/blume.ts';

/** Water: watering can, puddle, what goes out and what drinks (docs/PARTS.md, "Wasserregel"). */
beforeAll(() => initPhysics());

const at = (id: string, part: string, x: number, y: number, z: number, yaw = 0, params?: Params): Placement => ({
  id, part, x, y, z, yaw, ...(params ? { params } : {}),
});
/** Position of something `x|z` in front of a can that stands at the origin. */
const before = (yaw: number, x: number, z = 0) => qRot(qYaw(yaw), v3(x, 0, z));

class Rig {
  w: SimWorld;
  events: SimEvent[] = [];
  /** A can at the origin (id `g`), and a marble that rolls into its plate 0.2 s after `wait`. High up only with yaw 0. */
  constructor(list: Placement[], yaw = 0, y = 0, readonly wait = 0) {
    const k = before(yaw, -0.25);
    this.w = new SimWorld([
      ...(y > 0 ? [0, -0.3].map((x) => at(`unten${x}`, 'podest', x, 0, 0, 0, { hoehe: y })) : []),
      at('g', 'giesskanne', 0, y, 0, yaw), at('k', 'murmel', k.x, y, k.z), ...list,
    ]);
    this.yaw = yaw;
  }
  private yaw: number;
  run(seconds: number, until?: () => boolean): this {
    for (let i = 0; i < Math.round(seconds * 240) && !until?.(); i++) {
      if (this.w.tick === Math.round(this.wait * 240)) {
        const d = before(this.yaw, 0.5);
        this.w.part('k').bodies.get('kugel')!.rb.setLinvel(d, true);
      }
      this.w.step();
      this.events.push(...this.w.drainEvents());
    }
    return this;
  }
  state(id: string) {
    return this.w.part(id).state;
  }
  light(id: string, i = 0): this {
    this.w.ignitables.filter((g) => g.part.id === id)[i]!.onIgnite();
    return this;
  }
  of(type: string, id: string): SimEvent[] {
    return this.events.filter((e) => e.type === type && e.part === id);
  }
}

describe('Gießkanne', () => {
  it('kippt nach einem Stoß auf die Platte und gießt zwei Sekunden, einmal je Lauf', () => {
    const r = new Rig([]).run(0.15);
    expect(r.state('g')).toMatchObject({ kipp: 0, giesst: false, leer: false });
    let poured = 0;
    let first = NaN;
    for (let i = 0; i < 240 * 6; i++) {
      r.run(1 / 240);
      if (!r.state('g')['giesst']) continue;
      poured += 1 / 240;
      first = Number.isNaN(first) ? r.w.time : first;
    }
    const knock = r.of('trigger', 'g');
    expect(knock).toHaveLength(1);
    expect(first - knock[0]!.tick / 240).toBeCloseTo(0.4, 1);
    expect(poured).toBeCloseTo(2, 1);
    expect(r.state('g')).toMatchObject({ kipp: 1, giesst: false, leer: true, rest: 0 });
  });

  it('läuft ohne Stoß nicht aus', () => {
    const r = new Rig([at('kerze', 'kerze', 0.25, 0, 0)], 0, 0, 99).run(4);
    expect(r.state('g')).toMatchObject({ kipp: 0, leer: false });
    expect(r.state('kerze')['lit']).toBe(true);
  });

  it('trifft in jeder Drehung 0,25 vor sich, von weiter oben etwas weiter', () => {
    for (const yaw of [0, 45, 90, 135, 180, 225, 270, 315]) {
      const r = new Rig([], yaw).run(3);
      const p = before(yaw, SPOT_X);
      expect(dist(r.w.jets[0]!.puddle!.at, p), `${yaw}°`).toBeLessThan(0.001);
      expect(r.w.jets[0]!.puddle!.r).toBeCloseTo(0.09, 6);
    }
    for (const [y, x] of [[0.1, 0.267], [0.2, 0.282], [0.3, 0.294], [0.4, 0.305]] as const) {
      const r = new Rig([], 0, y).run(3);
      expect(r.w.jets[0]!.puddle!.at.x, `${y} hoch`).toBeCloseTo(x, 3);
      expect(r.state('g')['fleck']).toEqual([expect.closeTo(x, 3), expect.closeTo(-y, 3), expect.closeTo(0, 6)]);
    }
  });

  it('macht nass, was höchstens eine Zelle neben der Mitte liegt, zwei Zellen daneben nie', () => {
    const count = { wet: 0, dry: 0 };
    for (const yaw of [0, 45, 270]) {
      const c = before(yaw, SPOT_X);
      for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
        const T = at('t', 'kerze', snap(snap(c.x) + i * 0.05), 0, snap(snap(c.z) + j * 0.05));
        const d = Math.hypot(T.x - c.x, T.z - c.z);
        if (checkPlacement(T, [at('g', 'giesskanne', 0, 0, 0, yaw)]).length > 0) continue;
        expect(d < 0.082 || d > 0.099, `${d}`).toBe(true); // nothing on the grid is a close call
        const r = new Rig([T], yaw).run(3);
        expect(r.state('t')['nass'], `${yaw}° ${T.x}|${T.z}`).toBe(d < 0.09);
        if (d < 0.09) count.wet++;
        else count.dry++;
      }
    }
    expect(count.wet).toBeGreaterThan(25);
    expect(count.dry).toBeGreaterThan(60);
  }, 60_000);

  it('gießt auf Podeste, Klötze und Schienen, und was darunter liegt, bleibt trocken', () => {
    const up = new Rig([at('p', 'podest', 0.3, 0, 0, 0, { hoehe: 0.2 }), at('t', 'kerze', 0.3, 0.2, 0)], 0, 0.4).run(3);
    expect(up.state('t')).toMatchObject({ lit: false, nass: true });
    // a candle that stands higher than the rose reaches keeps its flame
    const high = new Rig([at('p', 'podest', 0.25, 0, 0, 0, { hoehe: 0.1 }), at('t', 'kerze', 0.25, 0.1, 0)]).run(3);
    expect(high.state('t')['lit']).toBe(true);
    const roof = new Rig([at('s', 'schiene', 0.25, 0.1, 0), at('t', 'zuendschnur', 0.25, 0, 0, 90)]).run(3);
    expect(roof.w.jets[0]!.puddle!.at.y).toBeGreaterThan(0.08);
    expect(roof.state('t')['nass']).toEqual([]);
  });

  it('hält mit ihrem Hals nichts fest, was darunter durchrollt', () => {
    const r = new Rig([at('b', 'bowlingkugel', 0.12, 0, 0.3)], 0, 0, 0);
    r.w.part('b').bodies.get('kugel')!.rb.setLinvel(v3(0, 0, -0.5), true);
    r.run(0.5);
    let top = 0;
    for (let i = 0; i < 480; i++) {
      r.run(1 / 240);
      const v = r.w.part('b').bodies.get('kugel')!.rb.linvel();
      top = Math.max(top, Math.hypot(v.x, v.y, v.z));
    }
    expect(top).toBeLessThan(1);
  });
});

describe('Wasser auf Feuer', () => {
  it('löscht die Kerze für den Rest des Laufs, auch für Flamme und Laser', () => {
    const r = new Rig([at('t', 'kerze', 0.25, 0, 0), at('n', 'kerze', 0.35, 0, 0), at('l', 'laser', 0.25, 0, 0.4, 90)]).run(6);
    expect(r.state('t')).toMatchObject({ lit: false, nass: true });
    expect(r.state('n')['lit']).toBe(true);
    const out = r.of('extinguish', 't');
    expect(out).toHaveLength(1);
    expect(out[0]!.data).toEqual({ nass: true });
  });

  it('macht Trockenes ohne Ereignis nass', () => {
    for (const [part, x, params] of [['kerze', 0.25, { an: false }], ['streichholz', 0.35, {}], ['zuendschnur', 0.25, {}], ['knallfrosch', 0.25, {}]] as const) {
      const r = new Rig([at('t', part, x, 0, 0, part === 'streichholz' ? 180 : 0, params)]).run(3);
      expect(r.events.filter((e) => e.part === 't' && e.type !== 'impact'), part).toEqual([]);
      const nass = r.state('t')['nass'];
      expect(Array.isArray(nass) ? nass.length : nass, part).toBeTruthy();
    }
  });

  it('nimmt dem Streichholz den Zünder: Es geht aus, und kein Stoß entfacht es mehr', () => {
    const lit = new Rig([at('t', 'streichholz', 0.35, 0, 0, 180)]).light('t').run(3);
    expect(lit.state('t')).toMatchObject({ lit: false, burnt: false, nass: true });
    expect(lit.state('t')['rest']).toBeGreaterThan(4);
    const r = new Rig([at('t', 'streichholz', 0.35, 0, 0, 180), at('m', 'murmel', 0.35, 0, 0.2)]).run(3);
    r.w.part('m').bodies.get('kugel')!.rb.setLinvel(v3(0, 0, -0.8), true);
    r.run(0.6);
    expect(r.events.some((e) => e.type === 'impact' && e.tick > 720)).toBe(true);
    expect(r.state('t')['lit']).toBe(false);
  });

  it('nässt die Schnur nur im Fleck; die Flamme hält an dessen Rand, und dahinter brennt sie später vom anderen Ende', () => {
    // two cords in line, the puddle lies in the middle of the first
    const r = new Rig([at('a', 'zuendschnur', 0.25, 0, 0, 90)]).run(3);
    const wet = r.state('a')['nass'] as number[];
    expect(wet).toHaveLength(2);
    expect(wet[0]).toBeCloseTo((0.15 - 0.09) / 0.3, 1);
    expect(wet[1]).toBeCloseTo((0.15 + 0.09) / 0.3, 1);
    r.light('a', 0).run(2);
    expect(r.state('a')['lit']).toBe(false);
    let rest = r.state('a')['rest'] as number[];
    expect(rest).toHaveLength(2);
    expect(rest[0]).toBeCloseTo(wet[0]!, 2);
    expect(rest[1]).toBe(1);
    expect(r.state('a')['burn']).toBeCloseTo(wet[0]!, 2);
    expect(r.of('extinguish', 'a').map((e) => e.data)).toEqual([{ nass: true }]);
    r.run(0.1).light('a', 6).run(2);
    rest = r.state('a')['rest'] as number[];
    expect(rest).toEqual([expect.closeTo(wet[0]!, 2), expect.closeTo(wet[1]!, 2)]);
    expect(r.state('a')['lit']).toBe(false);
  });

  it('löscht eine Flamme, die unter den Strahl gerät, und lässt eine laufen, die schon vorbei ist', () => {
    const past = new Rig([at('a', 'zuendschnur', 0.25, 0, 0, 90)], 0, 0, 0.9).light('a', 6).run(4);
    expect(past.state('a')['burn']).toBe(1);
    const under = new Rig([at('a', 'zuendschnur', 0.25, 0, 0, 90)], 0, 0, 0).light('a', 6).run(4);
    expect(under.state('a')['burn']).toBeLessThan(0.6);
    expect(under.state('a')['lit']).toBe(false);
  });

  it('trennt eine Kette: Über nasse Enden und Knoten springt kein Feuer', () => {
    for (const [z, dry] of [[0, false], [0.3, true]] as const) {
      const r = new Rig([
        at('a', 'zuendschnur', 0.1, 0, z + 0.15, 0), at('b', 'zuendschnur', 0.4, 0, z + 0.15, 0), at('r', 'rakete', 0.65, 0, z + 0.15),
      ]);
      // the cords meet beside the puddle in one case, two cells away from it in the other
      r.run(3).light('a', 0).run(6);
      expect(r.state('r')['done'], `${z}`).toBe(dry || !wetAt(r, 0.25, z + 0.15));
    }
    const r = new Rig([at('a', 'zuendschnur', 0.05, 0, 0.05, 0), at('b', 'zuendschnur', 0.35, 0, 0.05, 0)]).run(3).light('a', 0).run(5);
    expect(r.state('b')['burn']).toBe(0);
  });

  it('hält Kanone, Rakete und Knallfrosch auf, auch wenn die Lunte schon brennt', () => {
    for (const [part, x, key] of [['kanone', 0.4, 'fired'], ['rakete', 0.35, 'done'], ['knallfrosch', 0.25, 'exploded']] as const) {
      const wait = 0;
      for (const early of [false, true]) {
        const r = new Rig([at('t', part, x, 0, 0)], 0, 0, wait);
        if (early) r.run(0.7).light('t');
        r.run(3);
        expect(r.state('t'), `${part} ${early}`).toMatchObject({ [key]: false, lit: false, nass: true });
        expect(r.of('extinguish', 't')).toHaveLength(early ? 1 : 0);
        expect(r.w.ignitables.filter((g) => g.part.id === 't').every((g) => g.wet)).toBe(true);
      }
      // dry, the same fire works
      const dry = new Rig([at('t', part, x, 0, 0)], 0, 0, 99).run(0.7).light('t').run(3);
      expect(dry.state('t')[key], part).toBe(true);
    }
  });

  it('lässt den Knall eines anderen Knallfroschs an einem nassen vorbeigehen', () => {
    const r = new Rig([at('t', 'knallfrosch', 0.25, 0, 0), at('n', 'knallfrosch', 0.35, 0, 0)]).run(3).light('n').run(2.5);
    expect(r.state('n')['exploded']).toBe(true);
    expect(r.state('t')['exploded']).toBe(false);
  });

  it('nässt auch, was erst später in die Pfütze gerät', () => {
    const r = new Rig([at('t', 'knallfrosch', 0.25, 0, 0.3)]).run(4);
    expect(r.state('t')['nass']).toBe(false);
    r.w.part('t').bodies.get('frosch')!.rb.setTranslation(v3(0.27, 0.03, 0.03), true);
    r.run(0.1);
    expect(r.state('t')['nass']).toBe(true);
  });

  it('ändert am Eis nichts: Es schmilzt weiter in drei Sekunden, und Ballonfäden in der Pfütze brennen nicht', () => {
    const ice = new Rig([at('e', 'eisblock', 0.3, 0, 0), at('t', 'kerze', 0.4, 0, 0)]).run(4.2);
    expect(ice.state('e')['done']).toBe(true);
    const b = new Rig([at('b', 'ballon', 0.3, 0, 0, 0, { faden: 0.4 }), at('s', 'zuendschnur', 0.5, 0, 0)]).run(3).light('s', 6).run(4);
    expect(b.state('s')['burn']).toBe(1);
    expect(b.state('b')['frei']).toBe(false);
  });
});

/** Does the point lie in the puddle of the first can? */
function wetAt(r: Rig, x: number, z: number): boolean {
  const p = r.w.jets[0]!.puddle!;
  return Math.hypot(p.at.x - x, p.at.z - z) <= p.r;
}

describe('Blume', () => {
  it('richtet sich auf und blüht, nachdem sie gegossen wurde', () => {
    const r = new Rig([at('t', 'blume', 0.25, 0, 0)]).run(0.6);
    expect(r.state('t')).toMatchObject({ nass: false, wuchs: 0, done: false });
    r.run(6, () => r.state('t')['nass'] === true);
    const wet = r.w.time;
    r.run(6, () => r.state('t')['done'] === true);
    expect(r.w.time - wet).toBeCloseTo(RISE + SWELL, 1);
    r.run(2);
    expect(r.state('t')).toMatchObject({ wuchs: 1, bluete: 1 });
    expect(r.of('done', 't')).toHaveLength(1);
  });

  it('trinkt nur, was von oben in den Topf kommt', () => {
    const pod = at('p', 'podest', 0.25, 0, 0, 0, { hoehe: 0.1 });
    const high = new Rig([pod, at('t', 'blume', 0.25, 0.1, 0)]).run(4);
    expect(high.state('t')['nass']).toBe(false);
    const level = new Rig([at('p', 'podest', 0.3, 0, 0, 0, { hoehe: 0.2 }), at('t', 'blume', 0.3, 0.2, 0)], 0, 0.2).run(5);
    expect(level.state('t')['done']).toBe(true);
  });

  it('mit `licht` steht sie im Dunkeln nur auf; eine Lampe bis 0,35 oder der Laser bringt sie zum Blühen', () => {
    const lamp = (x: number, z: number) => at('l', 'lampe', x, 0, z);
    const flower = at('t', 'blume', 0.25, 0, 0, 0, { licht: true });
    const dark = new Rig([flower, lamp(0.45, 0)]).run(8);
    expect(dark.state('t')).toMatchObject({ nass: true, hell: false, wuchs: 0.5, done: false });
    for (const [x, z, bright] of [[0.45, 0, true], [0.6, 0, true], [0.5, 0.25, true], [0.65, 0, false], [0.55, 0.25, false]] as const) {
      const r = new Rig([flower, lamp(x, z)]).run(4);
      r.w.setSignal(r.w.part('l'), true, 'rot');
      r.run(1.7);
      expect(r.state('t')['done'], `Lampe ${x}|${z}`).toBe(bright);
    }
    const beam = new Rig([flower, at('l', 'laser', 0.25, 0, 0.5, 90, { dauer: true })]).run(4.5);
    expect(beam.state('t')).toMatchObject({ hell: true, done: true });
    const dry = new Rig([at('t', 'blume', 0.25, 0, 0, 0, { licht: true }), lamp(0.45, 0)], 0, 0, 99);
    dry.w.setSignal(dry.w.part('l'), true, 'rot');
    dry.run(4);
    expect(dry.state('t')).toMatchObject({ hell: true, wuchs: 0, done: false });
  });

  /** Laser and photocell (moon) on steps of 0.1, the beam passes over the pot. */
  const barrier = (yaw: number, params: Params) => {
    const [from, to] = [before(yaw, -0.5), before(yaw, 0.5)];
    return [
      at('t', 'blume', 0.25, 0, 0, 0, params), at('l', 'laser', 0.25 + from.x, 0.1, from.z, yaw, { dauer: true }),
      at('f', 'fotozelle', 0.25 + to.x, 0.1, to.z, yaw, { channel: 'blau', bei: 'schatten' }),
    ];
  };

  it('schlaff lässt sie einen Strahl eine Stufe höher vorbei, aufgerichtet steht sie darin', () => {
    for (const yaw of [90, 45, 270]) {
      const r = new Rig(barrier(yaw, { licht: false }));
      r.run(6, () => r.state('t')['nass'] === true);
      expect(r.state('t')['nass']).toBe(true);
      expect(r.state('f'), `${yaw}°, schlaff`).toMatchObject({ hell: true, on: false });
      const wet = r.w.time;
      r.run(6, () => r.state('f')['on'] === true);
      expect(r.w.time - wet, `${yaw}°`).toBeCloseTo(UPRIGHT * 2 * RISE, 1);
      r.run(6);
      expect(r.state('t')['done']).toBe(true);
      expect(r.state('f'), `${yaw}°, aufgerichtet`).toMatchObject({ hell: false, on: true });
    }
    // The same beam is light for one that needs it.
    expect(new Rig(barrier(90, { licht: true })).run(5).state('t')).toMatchObject({ hell: true, done: true });
    // Without water it stays as it is.
    expect(new Rig(barrier(90, { licht: false }), 0, 0, 99).run(4).state('f')).toMatchObject({ hell: true, on: false });
  });

  it('an der aufgerichteten Knospe stößt sich nichts', () => {
    const fly = (list: Placement[]) => {
      const r = new Rig([...list, at('m', 'murmel', 0.25, 0, 0.6)]).run(3);
      const m = r.w.part('m').bodies.get('kugel')!.rb;
      // It clears the stalk (0.19) by half a centimetre, right through the bud.
      m.setTranslation(v3(0.25, 0.225, 0.05), true);
      m.setLinvel(v3(0, 0.12, -2), true);
      r.run(0.1);
      return m.translation();
    };
    const free = fly([]);
    const over = fly([at('t', 'blume', 0.25, 0, 0)]);
    expect(free.z).toBeLessThan(-0.09);
    expect(dist(v3(over.x, over.y, over.z), v3(free.x, free.y, free.z))).toBeLessThan(1e-4);
  });

  it('ein Lichtblitz reicht nicht: Im Dunkeln schließt sich die Knospe wieder', () => {
    const r = new Rig([at('t', 'blume', 0.25, 0, 0, 0, { licht: true }), at('l', 'lampe', 0.45, 0, 0)]).run(4);
    const lamp = r.w.part('l');
    for (let i = 0; i < 4; i++) {
      r.w.setSignal(lamp, true, 'rot');
      r.run(0.3);
      expect(r.state('t')['wuchs']).toBeCloseTo(0.6, 1);
      r.w.setSignal(lamp, false, 'rot');
      r.run(0.5);
      expect(r.state('t')['wuchs']).toBe(0.5);
    }
    expect(r.state('t')['done']).toBe(false);
  });
});

describe('Maße', () => {
  it('Kanne und Blume passen in Wurfweite nebeneinander, die Tülle bleibt in ihrem Umriss', () => {
    const can = at('g', 'giesskanne', 0, 0, 0);
    for (const x of [0.25, 0.3]) for (const z of [-0.05, 0, 0.05]) expect(checkPlacement(at('t', 'blume', x, 0, z), [can]), `${x}|${z}`).toEqual([]);
    const boxes = getPart('giesskanne').bounds({});
    expect(boxes.some((b) => Math.abs(ROSE.x - b.c[0]) <= b.h[0] && Math.abs(ROSE.y - b.c[1]) <= b.h[1])).toBe(true);
    // room for cords and candles under the spout
    expect(checkPlacement(at('t', 'kerze', 0.15, 0, 0), [can])).toEqual([]);
  });

  it('derselbe Aufbau läuft immer gleich ab, egal in welcher Reihenfolge er hingestellt wurde', () => {
    const list = [
      at('g', 'giesskanne', 0, 0, 0, 45), at('k', 'murmel', -0.25, 0, 0.25), at('a', 'zuendschnur', 0.2, 0, -0.2), at('t', 'kerze', 0.35, 0, -0.05),
      at('f', 'knallfrosch', 0.05, 0, -0.35),
    ];
    const run = (l: Placement[]): string => {
      const w = new SimWorld([], l);
      w.part('k').bodies.get('kugel')!.rb.setLinvel(v3(0.4, 0, -0.4), true);
      for (let i = 0; i < 960; i++) w.step();
      expect(w.part('g').state['leer']).toBe(true);
      return JSON.stringify(list.map((p) => [p.id, w.part(p.id).state, [...w.part(p.id).bodies.values()].map((b) => (b.alive ? b.rb.translation() : 0))]));
    };
    expect(run([...list].reverse())).toBe(run(list));
  });
});
