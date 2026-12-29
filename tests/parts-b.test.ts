import { beforeAll, describe, expect, it } from 'vitest';
import { checkPlacement, getPart, initPhysics, qInv, qRot, qYaw, runLevel, SimWorld, v3 } from '../src/sim/index.ts';
import type { ParamValue, Placement, SimEvent, V3 } from '../src/sim/index.ts';
import { segmentHitsBox, CUT_ZONE } from '../src/sim/parts/schere.ts';

beforeAll(() => initPhysics());

type Param = Record<string, ParamValue>;
const P = (id: string, part: string, x: number, y = 0, z = 0, yaw = 0, params: Param = {}): Placement => ({ id, part, x, y, z, yaw, params });
/** Rotates a whole layout about the origin (off the grid for 45°, on purpose). */
const turn = (l: Placement[], yaw: number): Placement[] => l.map((p) => {
  const q = qRot(qYaw(yaw), v3(p.x, 0, p.z));
  return { ...p, x: q.x, z: q.z, yaw: (p.yaw + yaw) % 360 };
});
const BODY: Record<string, string> = { aufziehauto: 'karosserie', haengegewicht: 'gewicht', domino: 'stein1', dominoriese: 'stein1' };

interface Run { w: SimWorld; events: SimEvent[]; at(id: string): V3; standing(id: string): number; state(id: string): Record<string, unknown> }

/** Runs a layout rotated by yaw. `kick` gives bodies an initial velocity in the unrotated frame. */
function run(
  list: Placement[], seconds: number,
  o: { yaw?: number; kick?: Record<string, [number, number, number]>; each?: (r: Run) => void; until?: (r: Run) => boolean } = {},
): Run {
  const yaw = o.yaw ?? 0;
  const w = new SimWorld(turn(list, yaw));
  const body = (id: string) => {
    const p = w.part(id);
    return p.bodies.get(BODY[p.def.id] ?? (p.bodies.has('kugel') ? 'kugel' : 'stein1'))!;
  };
  for (const [id, v] of Object.entries(o.kick ?? {})) body(id).rb.setLinvel(qRot(qYaw(yaw), v3(...v)), true);
  const r: Run = {
    w, events: [],
    at: (id) => qRot(qInv(qYaw(yaw)), body(id).rb.translation()),
    standing: (id) => [...w.part(id).bodies.values()]
      .filter((b) => b.name.startsWith('stein') && qRot(b.rb.rotation(), v3(0, 1, 0)).y > 0.9).length,
    state: (id) => w.part(id).state,
  };
  for (let i = 0; i < seconds * 240; i++) {
    w.step();
    r.events.push(...w.drainEvents());
    o.each?.(r);
    if (o.until?.(r)) break;
  }
  return r;
}

const RADIUS: Record<string, number> = { murmel: 0.03, stahlkugel: 0.035, gummiball: 0.05, bowlingkugel: 0.09 };
const BALLS = Object.keys(RADIUS);
const YAWS = [0, 45, 90, 135, 180, 225, 270, 315];

/** First table contact (local x, z) and highest point of the underside of ball `b` after `ready` holds. */
function flight(list: Placement[], ball: string, ready: (r: Run) => boolean, o: Parameters<typeof run>[2] = {}): { x: number; z: number; top: number } {
  const res = { x: NaN, z: NaN, top: 0 };
  let on = false;
  run(list, 4, {
    ...o,
    each: (r) => {
      on ||= ready(r);
      if (!on) return;
      const p = r.at('b');
      const y = p.y - RADIUS[ball]!;
      res.top = Math.max(res.top, y);
      if (Number.isNaN(res.x) && res.top > 0.12 && y < 0.004) Object.assign(res, { x: p.x, z: p.z });
    },
    until: () => !Number.isNaN(res.x),
  });
  return res;
}
const domino = (x: number): Placement => P('ausloeser', 'domino', x);
const PUSH = { ausloeser: [0.4, 0, 0] as [number, number, number] };

describe('Dominos', () => {
  it('stehen beim Start still', () => {
    const l = [P('a', 'domino', 0), P('r', 'dominoreihe', 0.4, 0, 0, 45), P('k', 'dominokurve', -0.4), P('g', 'dominoriese', 0, 0, 0.4, 45)];
    const w = new SimWorld(l);
    const before = w.bodies.map((b) => b.rb.translation());
    for (let i = 0; i < 1200; i++) w.step();
    w.bodies.forEach((b, i) => {
      const p = b.rb.translation();
      expect(Math.hypot(p.x - before[i]!.x, p.y - before[i]!.y, p.z - before[i]!.z)).toBeLessThan(1e-4);
    });
    expect(w.drainEvents().filter((e) => e.type === 'impact')).toEqual([]);
  });

  it.each(YAWS)('Kette Reihe → Kurve → Reihe → Kurve läuft in beide Richtungen durch (%i°)', (yaw) => {
    for (const richtung of ['links', 'rechts']) {
      const s = richtung === 'rechts' ? 1 : -1;
      const l = [
        P('r1', 'dominoreihe', -0.3), P('k1', 'dominokurve', 0, 0, 0, 0, { richtung }),
        P('r2', 'dominoreihe', 0, 0, s * 0.3, -s * 90), P('k2', 'dominokurve', 0, 0, s * 0.6, -s * 90, { richtung }),
        P('e', 'domino', -0.2, 0, s * 0.6),
      ];
      for (const kick of [{ r1: [0.5, 0, 0] }, { e: [0.5, 0, 0] }] as Record<string, [number, number, number]>[]) {
        const r = run(l, 5, { yaw, kick });
        expect(l.map((p) => r.standing(p.id))).toEqual([0, 0, 0, 0, 0]);
      }
    }
  });

  it('Einzelsteine: bis 10 cm Abstand fällt die Reihe', () => {
    for (const yaw of [0, 45]) {
      for (const d of [0.05, 0.0707, 0.1]) {
        const l = Array.from({ length: 6 }, (_, i) => P(`d${i}`, 'domino', i * d));
        const r = run(l, 4, { yaw, kick: { d0: [0.5, 0, 0] } });
        expect(l.filter((p) => r.standing(p.id)).length).toBe(0);
      }
    }
  });

  it('Reihen, Kurven und Steine schließen im Raster an', () => {
    const row = P('a', 'dominoreihe', 0);
    for (const next of [
      P('b', 'dominoreihe', 0.3), P('b', 'dominokurve', 0.3), P('b', 'domino', 0.15), P('b', 'domino', 0.2), P('b', 'dominoreihe', 0.25, 0, -0.1, 45),
    ]) {
      expect(checkPlacement(next, [row])).toEqual([]);
      expect(run([row, next], 3, { kick: { a: [0.5, 0, 0] } }).standing('b')).toBe(0);
    }
    const diag = P('a', 'dominoreihe', 0, 0, 0, 45);
    const next = P('b', 'dominoreihe', 0.2, 0, -0.2, 45);
    expect(checkPlacement(next, [diag])).toEqual([]);
  });

  it('Riese: Stahlkugel von der kleinen Rampe kippt ihn, Dominos und Gummiball nicht', () => {
    const l = (part: string, x: number) => [P('g', 'dominoriese', 0.2), P('b', part, x)];
    expect(run(l('stahlkugel', 0), 2, { kick: { b: [1.1, 0, 0] } }).standing('g')).toBe(0);
    expect(run(l('stahlkugel', 0), 2, { kick: { b: [0.7, 0, 0] } }).standing('g')).toBe(1);
    expect(run(l('bowlingkugel', 0), 2, { kick: { b: [0.5, 0, 0] } }).standing('g')).toBe(0);
    expect(run(l('gummiball', 0), 2, { kick: { b: [2, 0, 0] } }).standing('g')).toBe(1);
    expect(run(l('dominoreihe', -0.05), 3, { kick: { b: [0.6, 0, 0] } }).standing('g')).toBe(1);
  });
});

describe('Auslöser', () => {
  const fired: Record<string, { front: number; ok: (s: Record<string, unknown>) => boolean }> = {
    boxhandschuh: { front: -0.1, ok: (s) => s['fired'] === true }, schere: { front: -0.15, ok: (s) => s['closed'] === true },
    katapult: { front: -0.25, ok: (s) => s['fired'] === true }, pendelhammer: { front: -0.5, ok: (s) => s['geloest'] === true },
    aufziehauto: { front: -0.08, ok: (s) => (s['rest'] as number) < 1 },
  };
  describe.each(Object.keys(fired))('%s', (part) => {
    const { front, ok } = fired[part]!;
    const near = Math.floor((front - 0.0101) / 0.05) * 0.05;
    it('löst nicht von selbst aus', () => expect(ok(run([P('t', part, 0)], 2).state('t'))).toBe(false));

    it.each([0, 45, 90, 315])('Domino auf den nächsten beiden Rasterplätzen (%i°)', (yaw) => {
      for (const x of [near, near - 0.05]) {
        expect(checkPlacement(P('d', 'domino', Math.round(x * 100) / 100), [P('t', part, 0)])).toEqual([]);
        const r = run([P('t', part, 0), domino(x)], 1.5, { yaw, kick: PUSH });
        expect(ok(r.state('t'))).toBe(true);
        expect(r.events.some((e) => e.type === 'trigger' && e.part === 't')).toBe(true);
      }
    });

    it.each(BALLS)('%s ab 0,1 m/s, auch 5 cm versetzt', (ball) => {
      for (const yaw of [0, 45]) {
        for (const [v, z] of [[0.15, 0], [0.4, 0.03], [1.8, 0]] as const) {
          const r = run([P('t', part, 0), P('b', ball, front - RADIUS[ball]! - 0.01, 0, z)], 1, { yaw, kick: { b: [v, 0, 0] } });
          expect(ok(r.state('t'))).toBe(true);
        }
      }
    });

    it('nicht durch eine ruhig anliegende Kugel', () => {
      expect(ok(run([P('t', part, 0), P('b', 'stahlkugel', front - 0.0355)], 2).state('t'))).toBe(false);
    });
  });

  it('das Aufziehauto löst alle anderen aus, eine Kette aus Auslösern läuft durch', () => {
    for (const part of ['boxhandschuh', 'schere', 'katapult', 'pendelhammer']) {
      const r = run([domino(-1.1), P('a', 'aufziehauto', -1), P('t', part, 0)], 4, { kick: PUSH });
      expect(fired[part]!.ok(r.state('t'))).toBe(true);
    }
    const r = run([domino(-0.9), P('h', 'boxhandschuh', -0.75), P('a', 'aufziehauto', -0.4), P('g', 'glocke', 0.4)], 4, { kick: PUSH });
    expect(r.state('a')['running']).toBe(true);
    expect(r.state('g')['done']).toBe(true);
  });
});

describe('Boxhandschuh', () => {
  it.each([0, 45, 270])('schlägt geradeaus und je nach Gewicht (%i°)', (yaw) => {
    const speed: Record<string, number> = {};
    for (const ball of BALLS) {
      const x = 0.1 + Math.ceil(RADIUS[ball]! / 0.05) * 0.05;
      run([P('t', 'boxhandschuh', 0), domino(-0.15), P('b', ball, x)], 1, {
        yaw, kick: PUSH,
        each: (r) => {
          const v = qRot(qInv(qYaw(yaw)), r.w.part('b').bodies.get('kugel')!.rb.linvel());
          speed[ball] = Math.max(speed[ball] ?? 0, v.x);
          expect(Math.abs(v.z)).toBeLessThan(0.05);
        },
      });
    }
    expect(speed['murmel']).toBeGreaterThan(3);
    expect(speed['stahlkugel']).toBeGreaterThan(2.2);
    expect(speed['bowlingkugel']).toBeGreaterThan(1.2);
    expect(speed['bowlingkugel']).toBeLessThan(speed['stahlkugel']!);
  });
  it('erreicht 0,45 vor der Mitte, nicht weiter, und wirft den Riesen um', () => {
    const hit = (x: number) => run([P('t', 'boxhandschuh', 0), domino(-0.15), P('b', 'dominoriese', x)], 2, { kick: PUSH }).standing('b') === 0;
    expect(hit(0.15)).toBe(true);
    expect(hit(0.45)).toBe(true);
    expect(hit(0.5)).toBe(false);
  });
});

describe('Schere und Seile', () => {
  it.each([0, 45, 90])('Schere fällt das Hängegewicht aus allen dokumentierten Plätzen (%i°)', (yaw) => {
    for (const x of [-0.25, -0.2, -0.15]) {
      for (const z of [-0.05, 0, 0.05]) {
        const l = [P('g', 'haengegewicht', 0), P('s', 'schere', x, 0, z), P('ausloeser', 'domino', x - 0.2, 0, z)];
        if (x > -0.2 && z !== 0) continue;
        const r = run(l, 1.5, { yaw, kick: PUSH });
        expect(r.state('g')['cut']).toBe(true);
        expect(r.at('g').y).toBeLessThan(0.01);
        expect(Math.abs(r.at('g').x - 0.15)).toBeLessThan(0.05);
      }
    }
  });
  it('schneidet nur in der Schneidzone', () => {
    expect(segmentHitsBox(v3(0.1, 0, 0), v3(0.1, 0.6, 0), CUT_ZONE)).toBe(true);
    expect(segmentHitsBox(v3(0.25, 0, 0), v3(0.25, 0.6, 0), CUT_ZONE)).toBe(false);
    expect(segmentHitsBox(v3(0.1, 0.2, 0), v3(0.1, 0.6, 0), CUT_ZONE)).toBe(false);
    const r = run([P('g', 'haengegewicht', 0), P('s', 'schere', -0.35), domino(-0.55)], 1.5, { kick: PUSH });
    expect(r.state('s')['closed']).toBe(true);
    expect(r.state('g')['cut']).toBe(false);
  });
  it('Kerze neben dem Seil brennt es durch, zwei Felder weiter nicht; Laser auch', () => {
    for (const [part, foot] of [['haengegewicht', -0.1], ['pendelhammer', -0.4]] as const) {
      const cut = (z: number, yaw = 0) => run([P('g', part, 0), P('k', 'kerze', foot, 0, z)], 2, { yaw }).state('g')['cut'];
      expect(checkPlacement(P('k', 'kerze', foot, 0, 0.05), [P('g', part, 0)])).toEqual([]);
      expect(cut(0.05)).toBe(true);
      expect(cut(0.05, 45)).toBe(true);
      expect(cut(-0.05)).toBe(true);
      expect(cut(0.2)).toBe(false);
    }
    expect(run([P('g', 'haengegewicht', 0), P('l', 'laser', -0.5)], 2).state('g')['cut']).toBe(true);
  });
  it('das Seil steht als Punktkette im Zustand', () => {
    const w = new SimWorld([P('g', 'haengegewicht', 0), P('p', 'pendelhammer', 0.6)]);
    for (const [id, key] of [['g', 'seil'], ['p', 'faden']] as const) {
      const s = w.part(id).state[key] as number[];
      expect(s.length % 3).toBe(0);
      expect(s.every(Number.isFinite)).toBe(true);
    }
  });
});

describe('Pendelhammer', () => {
  it.each([0, 45, 180, 270])('trifft nach +X, egal wie er ausgelöst wird (%i°)', (yaw) => {
    for (const [how, extra] of [
      ['stoss', domino(-0.55)], ['kerze', P('k', 'kerze', -0.4, 0, 0.05)], ['schere', P('s', 'schere', -0.4, 0, 0.15, 90)],
    ] as const) {
      const l = [P('t', 'pendelhammer', 0), P('b', 'stahlkugel', 0.1), extra];
      if (how === 'schere') l.push(P('ausloeser', 'domino', -0.4, 0, 0.35, 90));
      const kick = how === 'schere' ? { ausloeser: [0, 0, -0.4] as [number, number, number] } : how === 'stoss' ? PUSH : {};
      let v = 0;
      const r = run(l, 2, { yaw, kick, each: (s) => { v = Math.max(v, qRot(qInv(qYaw(yaw)), s.w.part('b').bodies.get('kugel')!.rb.linvel()).x); } });
      expect(v).toBeGreaterThan(1.2);
      expect(v).toBeLessThan(1.7);
      expect(Math.abs(r.at('b').z)).toBeLessThan(0.02);
    }
  });
  it('wirft den Riesen um und läutet die Glocke', () => {
    expect(run([P('t', 'pendelhammer', 0), P('b', 'dominoriese', 0.1), domino(-0.55)], 2, { kick: PUSH }).standing('b')).toBe(0);
    expect(run([P('t', 'pendelhammer', 0), P('g', 'glocke', 0.15), domino(-0.55)], 2, { kick: PUSH }).state('g')['done']).toBe(true);
  });
});

describe('Wippe', () => {
  const seesaw = (load: string, weight: string, drop: number, yaw = 0) => flight(
    [P('w', 'wippe', 0), P('b', load, 0.25, 0.05), P('g', weight, -0.25, 0.15 + drop)], load, () => true, { yaw });

  it('bleibt in Ruhelage, auch mit Ladung im Löffel', () => {
    for (const ball of BALLS) {
      const r = run([P('w', 'wippe', 0), P('b', ball, 0.25, 0.05)], 2);
      expect(checkPlacement(P('b', ball, 0.25, 0.05), [P('w', 'wippe', 0)])).toEqual([]);
      expect(r.state('w')['winkel']).toBeLessThan(-0.98);
      expect(Math.abs(r.at('b').x - 0.25)).toBeLessThan(0.03);
    }
  });

  // Landing distance on the table, measured from the pivot. The same numbers are in docs/PARTS.md.
  it.each([
    ['stahlkugel', 0.25, 'murmel', 0.64], ['stahlkugel', 0.45, 'murmel', 0.87], ['bowlingkugel', 0.25, 'murmel', 0.78],
    ['stahlkugel', 0.25, 'stahlkugel', 0.4], ['stahlkugel', 0.45, 'stahlkugel', 0.5], ['bowlingkugel', 0.25, 'stahlkugel', 0.6],
    ['bowlingkugel', 0.45, 'stahlkugel', 0.78], ['bowlingkugel', 0.45, 'bowlingkugel', 0.47],
  ])('%s aus %f m wirft %s etwa %f m weit', (weight, drop, load, x) => {
    for (const yaw of [0, 90, 180, 270]) {
      const f = seesaw(load, weight, drop, yaw);
      expect(Math.abs(f.x - x)).toBeLessThan(0.06);
      expect(Math.abs(f.z)).toBeLessThan(0.01);
    }
  });

  it('ein aufgelegtes Gewicht hebt nur, es wirft nicht', () => {
    const r = run([P('w', 'wippe', 0), P('b', 'stahlkugel', 0.25, 0.05), P('g', 'bowlingkugel', -0.25, 0.15)], 0.4);
    expect(r.state('w')['winkel']).toBeGreaterThan(0.9);
    expect(r.at('b').y).toBeGreaterThan(0.17);
    expect(r.events.some((e) => e.type === 'launch')).toBe(false);
  });

  it('Leichtes wirft Schweres nicht', () => {
    expect(seesaw('stahlkugel', 'murmel', 0.45).top).toBeLessThan(0.1);
    expect(seesaw('bowlingkugel', 'stahlkugel', 0.45).top).toBeLessThan(0.12);
  });

  it('das Hängegewicht wirft die Stahlkugel', () => {
    const l = [P('h', 'haengegewicht', -0.4), P('k', 'kerze', -0.5, 0, 0.05), P('w', 'wippe', 0), P('b', 'stahlkugel', 0.25, 0.05)];
    expect(checkPlacement(l[2]!, [l[0]!, l[1]!])).toEqual([]);
    expect(Math.abs(flight(l, 'stahlkugel', () => true).x - 0.59)).toBeLessThan(0.06);
  });
});

describe('Katapult', () => {
  const RANGE: Record<string, number> = { schwach: 0.5, mittel: 0.8, stark: 1.1 };
  it.each(Object.keys(RANGE))('Spannung %s: Wurfweite unabhängig von Kugel, Drehung und Lage im Löffel', (spannung) => {
    for (const yaw of [0, 45, 90]) {
      for (const ball of ['murmel', 'stahlkugel', 'gummiball']) {
        for (const off of [0, 0.015]) {
          const f = flight([P('t', 'katapult', 0, 0, 0, 0, { spannung }), P('b', ball, -0.15 + off, 0.05, off), domino(-0.3)], ball,
            (r) => r.state('t')['fired'] === true, { yaw, kick: PUSH });
          expect(Math.abs(f.x - RANGE[spannung]!)).toBeLessThan(0.04);
          expect(Math.abs(f.z - off)).toBeLessThan(0.02);
        }
      }
    }
  });
  it('Bowlingkugel fliegt kürzer', () => {
    const f = flight([P('t', 'katapult', 0), P('b', 'bowlingkugel', -0.15, 0.05), domino(-0.3)], 'bowlingkugel', (r) => r.state('t')['fired'] === true, { kick: PUSH });
    expect(f.x).toBeGreaterThan(0.4);
    expect(f.x).toBeLessThan(0.6);
  });
  it('fängt eine fallende Kugel im Löffel und wirft sie später', () => {
    const l = [P('t', 'katapult', 0), P('b', 'stahlkugel', -0.15, 0.3), P('a', 'stahlkugel', -0.6)];
    const f = flight(l, 'stahlkugel', (r) => r.state('t')['fired'] === true, { kick: { a: [0.25, 0, 0] } });
    expect(Math.abs(f.x - 0.8)).toBeLessThan(0.05);
  });
});

describe('Trampolin', () => {
  // [tilt, drop height above the skin, landing distance from the centre]
  it.each([[15, 0.2, 0.37], [15, 0.4, 0.68], [15, 0.6, 0.98], [30, 0.2, 0.42], [30, 0.4, 0.74], [30, 0.6, 1.05]])(
    'Neigung %i°, Fallhöhe %f m → %f m', (neigung, h, x) => {
      for (const yaw of [0, 45, 270]) {
        for (const ball of ['murmel', 'stahlkugel', 'gummiball']) {
          let bounced = false;
          const f = flight([P('t', 'trampolin', 0, 0, 0, 0, { neigung }), P('b', ball, 0, 0.1 + h)], ball,
            (r) => (bounced ||= r.events.some((e) => e.type === 'bounce')), { yaw });
          expect(Math.abs(f.x - x)).toBeLessThan(0.03);
          expect(Math.abs(f.z)).toBeLessThan(0.01);
        }
      }
    });
  it('waagerecht: 85 % der Fallhöhe beim ersten Rückprall, die Kugel bleibt auf der Stelle', () => {
    for (const ball of BALLS) {
      let top = 0;
      const r = run([P('t', 'trampolin', 0), P('b', ball, 0, 0.5)], 1, {
        each: (s) => { if ((s.state('t')['hits'] as number) === 1) top = Math.max(top, s.at('b').y - RADIUS[ball]! - 0.1); },
      });
      expect(top / 0.4).toBeGreaterThan(0.8);
      expect(top / 0.4).toBeLessThan(0.9);
      expect(Math.abs(r.at('b').x)).toBeLessThan(0.005);
    }
  });
});

describe('Flaschenzug', () => {
  const lift = (left: string[], right: string | null, yaw = 0, extra: Placement[] = []) => run([
    P('f', 'flaschenzug', 0), P('p', 'podest', 0.5, 0, 0, 0, { hoehe: 0.4 }),
    ...left.map((b, i) => P(`l${i}`, b, -0.25, 0.4 + 0.1 * i)), ...(right ? [P('b', right, 0.25, 0.05)] : []), ...extra,
  ], 5, { yaw });

  it.each([0, 90, 180, 270])('hebt, sobald links mindestens 0,1 kg mehr liegt (%i°)', (yaw) => {
    expect(lift(['murmel'], null, yaw).state('f')['s']).toBeGreaterThan(0.99);
    expect(lift(['murmel'], 'murmel', yaw).state('f')['s']).toBe(-1);
    expect(lift(['murmel'], 'stahlkugel', yaw).state('f')['s']).toBe(-1);
    const r = lift(['stahlkugel'], 'murmel', yaw);
    expect(r.state('f')['s']).toBeGreaterThan(0.99);
    expect(r.at('b').x).toBeGreaterThan(0.36);
  });
  it('gibt die gehobene Kugel über die Kante bei 0,40 ab', () => {
    let y = 0;
    lift(['stahlkugel'], 'murmel').w.free();
    run([P('f', 'flaschenzug', 0), P('l', 'stahlkugel', -0.25, 0.4), P('b', 'murmel', 0.25, 0.05)], 4, {
      each: (r) => { if (!y && r.at('b').x > 0.35) y = r.at('b').y; },
    });
    expect(y).toBeGreaterThan(0.42);
    expect(y).toBeLessThan(0.44);
  });
  it('hebt das Aufziehauto erst mit zwei Murmeln; oben rollt es heraus und fährt los', () => {
    expect(checkPlacement(P('b', 'aufziehauto', 0.25, 0.05), [P('f', 'flaschenzug', 0)])).toEqual([]);
    expect(lift(['murmel'], 'aufziehauto').state('f')['s']).toBe(-1);
    const r = lift(['murmel', 'murmel'], 'aufziehauto');
    expect(r.state('f')['oben']).toBe(true);
    expect(r.state('b')['rest']).toBeLessThan(1);
    expect(r.at('b').x).toBeGreaterThan(0.6);
  });
  it('ein Hindernis unter dem sinkenden Korb hält ihn an, statt zerquetscht zu werden', () => {
    const r = lift(['stahlkugel'], null, 0, [P('d', 'domino', -0.25)]);
    expect(r.state('f')['oben']).toBe(false);
    expect(r.standing('d')).toBe(1);
    expect(r.at('d').y).toBeGreaterThan(0.055);
  });
  it('trägt schwere Lasten, ohne dass sie durch den Boden sinken', () => {
    const r = lift(['bowlingkugel'], 'stahlkugel');
    expect(r.state('f')['oben']).toBe(true);
    expect(r.at('l0').y - 0.09).toBeGreaterThan(0.028);
  });
});

describe('Aufziehauto', () => {
  it.each([0.1, 0.2, 0.3, 0.4])('landet nach einer Stufe von %f m auf den Rädern und bleibt in der Spur', (hoehe) => {
    for (const yaw of [0, 45, 180, 315]) {
      const l = [P('p', 'podest', -0.3, 0, 0, 0, { hoehe }), P('t', 'aufziehauto', -0.25, hoehe), P('ausloeser', 'domino', -0.35, hoehe)];
      const r = run(l, 1.6, { yaw, kick: PUSH });
      const p = r.at('t');
      expect(p.x).toBeGreaterThan(0.35);
      expect(Math.abs(p.y)).toBeLessThan(0.003);
      expect(Math.abs(p.z)).toBeLessThan(0.02);
      expect(r.state('t')['running']).toBe(true);
    }
  });
  it.each([0, 45, 180])('fährt gerade und mit 0,5 m/s (%i°)', (yaw) => {
    const r = run([P('a', 'aufziehauto', -0.9), domino(-1)], 3.5, { yaw, kick: PUSH, until: (s) => s.at('a').x > 0.6 });
    expect(r.at('a').x).toBeGreaterThan(0.6);
    expect(r.w.time).toBeLessThan(3.4);
    expect(Math.abs(r.at('a').z)).toBeLessThan(0.01);
  });
  it('schiebt Kugeln, stößt Dominoreihen an und bleibt am Riesen stehen', () => {
    const go = (p: Placement, t = 3) => run([P('a', 'aufziehauto', -0.8), domino(-0.9), p], t, { kick: PUSH });
    expect(go(P('b', 'stahlkugel', -0.5)).at('b').x).toBeGreaterThan(0.3);
    const chain = run([P('a', 'aufziehauto', -0.8), domino(-0.9), P('r', 'dominoreihe', -0.3), P('g', 'glocke', -0.05)], 3, { kick: PUSH });
    expect(chain.state('g')['done']).toBe(true);
    expect(go(P('g', 'dominoriese', -0.4)).standing('g')).toBe(1);
  });
  it('ein Stoß von vorn startet es nicht', () => {
    expect(run([P('a', 'aufziehauto', 0), P('b', 'stahlkugel', 0.3)], 2, { kick: { b: [-0.8, 0, 0] } }).state('a')['rest']).toBe(1);
  });
});

describe('Glocke', () => {
  it('läutet bei jeder Kugel aus jeder Richtung und beim fallenden Domino', () => {
    for (const ball of BALLS) {
      for (const yaw of YAWS) {
        const r = run([P('g', 'glocke', 0), P('b', ball, -0.2)], 2, { yaw, kick: { b: [0.4, 0, 0] } });
        expect(r.state('g')['done']).toBe(true);
      }
    }
    for (const x of [-0.1, -0.15]) {
      const r = run([P('g', 'glocke', 0), domino(x)], 1.5, { kick: PUSH });
      expect(r.state('g')['done']).toBe(true);
      expect(r.events.some((e) => e.type === 'ring')).toBe(true);
    }
  });
  it('schweigt ohne Treffer', () => expect(run([P('g', 'glocke', 0), P('b', 'stahlkugel', 0.3)], 2).state('g')['done']).toBe(false));
});

describe('Blasebalg', () => {
  const G = P('g', 'blasebalg', 0);
  /** Lets a ball fall from `h` above the top board; more parts in `l`. */
  const drop = (ball: string, h: number, l: Placement[] = [], seconds = 1.5, yaw = 0) =>
    run([G, P('b', ball, 0, 0.1 + h), ...l], seconds, { yaw });

  it.each(YAWS)('Murmel ab 0,20 Fallhöhe drückt ihn, aus 0,15 nicht (%i°)', (yaw) => {
    expect(drop('murmel', 0.15, [], 1, yaw).state('g')['hits']).toBe(0);
    for (const h of [0.2, 0.3, 0.6]) expect(drop('murmel', h, [], 1.5, yaw).state('g')['hits'], `${h}`).toBe(1);
  });
  it('Stahl- und Bowlingkugel drücken ihn durch ihr Gewicht, Gummiball und Domino nie', () => {
    for (const ball of ['stahlkugel', 'bowlingkugel']) for (const h of [0, 0.1, 0.5]) expect(drop(ball, h).state('g')['hits'], `${ball} ${h}`).toBe(1);
    for (const ball of ['gummiball', 'domino']) for (const h of [0, 0.2, 0.9]) expect(drop(ball, h).state('g')['hits'], `${ball} ${h}`).toBe(0);
  });
  it('was ihn gedrückt hat, rollt nach hinten herunter, dann füllt er sich wieder', () => {
    for (const ball of ['murmel', 'stahlkugel', 'bowlingkugel']) {
      const r = drop(ball, 0.2, [], 2);
      expect(r.at('b').x, ball).toBeLessThan(-0.6);
      expect(Math.abs(r.at('b').z), ball).toBeLessThan(0.02);
      expect(r.state('g')['druck'], ball).toBe(0);
    }
  });
  it('was zu leicht ist, bleibt auf ihm liegen', () => {
    const r = drop('murmel', 0.1, [], 4);
    expect(Math.hypot(r.at('b').x, r.at('b').z)).toBeLessThan(0.02);
    expect(r.at('b').y).toBeCloseTo(0.13, 2);
    // A second one falling on it does the rest.
    expect(run([G, P('b', 'murmel', 0, 0.1), P('c', 'stahlkugel', 0, 0.4)], 1.5).state('g')['hits']).toBe(1);
  });
  it('drückt jede Kugel, die nach dem Füllen kommt, erneut', () => {
    // From the side, so that the first ball has room to roll off backwards. It takes 1.1 s until the bellows are ready again.
    const track = [
      P('p', 'schiene', 0, 0.1, 0.25, 90), P('b', 'stahlkugel', 0, 0.15, 0.2),
      P('q', 'schiene', 0, 0.15, 0.55, 90), P('r', 'schiene', 0, 0.2, 0.85, 90), P('c', 'stahlkugel', 0, 0.25, 0.95),
    ];
    const at: number[] = [];
    const r = run([G, ...track], 4, { kick: { b: [0, 0, -0.5] } });
    for (const e of r.events) if (e.type === 'trigger') at.push(e.tick / 240);
    expect(at.length).toBe(2);
    expect(r.state('g')).toMatchObject({ hits: 2, druck: 0, wind: 0 });
  });
  it('das Hängegewicht und ein umgeworfener Riese drücken ihn', () => {
    for (const yaw of [0, 90, 180, 270]) {
      const r = run([P('g', 'blasebalg', 0.2, 0, 0, yaw), P('h', 'haengegewicht', 0), P('k', 'kerze', -0.15)], 2);
      expect(r.state('g')['hits'], `${yaw}`).toBe(1);
    }
    for (const x of [-0.25, -0.3]) for (const [ball, v] of [['stahlkugel', 1.2], ['stahlkugel', 1.75], ['bowlingkugel', 1]] as const) {
      const r = run([G, P('r', 'dominoriese', x), P('b', ball, x - 0.2)], 3, { kick: { b: [v, 0, 0] } });
      expect(r.state('g')['hits'], `${ball} ${x}`).toBe(1);
    }
  });
  it('der Korb des Flaschenzugs drückt ihn, wenn genug darin liegt', () => {
    for (const [ball, hits] of [['murmel', 0], ['stahlkugel', 1], ['bowlingkugel', 1]] as const) {
      const r = run([P('g', 'blasebalg', -0.25), P('f', 'flaschenzug', 0), P('b', ball, -0.25, 0.4)], 3);
      expect(r.state('g')['hits'], ball).toBe(hits);
      expect(r.w.part('f').bodies.get('korb1')!.rb.translation().y, ball).toBeGreaterThan(0.1);
    }
  });
  it('am Tisch rollt nichts gegen ihn, das ihn drückt', () => {
    for (const ball of BALLS) for (const yaw of [0, 90, 180]) {
      const r = run([{ ...G, yaw }, P('b', ball, -0.4)], 2, { kick: { b: [1.2, 0, 0] } });
      expect(r.state('g')['hits'], `${ball} ${yaw}`).toBe(0);
    }
  });

  const kick = (part: string, x: number, z = 0, params: Param = {}) => {
    let v = 0;
    const r = run([G, P('s', 'bowlingkugel', 0, 0.1), P('b', part, x, 0, z, 0, params)], 1.5, {
      each: (q) => { v = Math.max(v, q.w.part('b').bodies.get(part === 'domino' ? 'stein1' : part === 'ballon' ? 'ballon' : 'kugel')!.rb.linvel().x); },
    });
    return { v, r };
  };
  it('bläst den Gummiball weg, Murmel und Stahlkugel rühren sich nicht', () => {
    for (const [x, v] of [[0.25, 2.2], [0.35, 1.9], [0.55, 1.3], [0.75, 0.8], [0.95, 0.42]] as const) expect(Math.abs(kick('gummiball', x).v - v), `${x}`).toBeLessThan(0.1);
    expect(kick('gummiball', 0.35, 0.15).v).toBeLessThan(0.01);
    for (const ball of ['murmel', 'stahlkugel', 'bowlingkugel']) expect(kick(ball, 0.35).v, ball).toBeLessThan(0.01);
    expect(kick('ballon', 0.35, 0, { faden: 'ohne' }).v).toBeGreaterThan(1);
  });
  it('wirft Dominos bis 0,7 vor der Düse um, der Ventilator nie', () => {
    for (const x of [0.2, 0.35, 0.55, 0.75, 0.85]) expect(kick('domino', x).r.standing('b'), `${x}`).toBe(0);
    for (const x of [0.95, 1.05]) expect(kick('domino', x).r.standing('b'), `${x}`).toBe(1);
    const fan = run([P('v', 'ventilator', 0), P('b', 'domino', 0.2), P('d', 'domino', -0.3), P('s', 'schalter', -0.2)], 3, { kick: { d: [0.4, 0, 0] } });
    expect(fan.state('v')['on']).toBe(true);
    expect(fan.standing('b')).toBe(1);
  });
  it.each(YAWS)('löscht Kerzen bis 0,9 vor der Düse, nicht hinter einem Klotz (%i°)', (yaw) => {
    const lit = (x: number, z = 0, l: Placement[] = []) =>
      run([G, P('s', 'bowlingkugel', 0, 0.1), P('k', 'kerze', x, 0, z), ...l], 1, { yaw }).state('k')['lit'];
    for (const x of [0.2, 0.5, 0.8, 1]) for (const z of [0, 0.05, -0.05]) expect(lit(x, z), `${x} ${z}`).toBe(false);
    for (const [x, z] of [[1.15, 0], [0.5, 0.2], [-0.3, 0]] as const) expect(lit(x, z), `${x} ${z}`).toBe(true);
    for (const x of [0.35, 0.45, 0.65]) expect(lit(x, 0, [P('q', 'klotz', 0.2)]), `Klotz ${x}`).toBe(true);
  });
});

describe('Kuckucksuhr', () => {
  const U = P('u', 'kuckucksuhr', 0);
  /** Winds the clock up at the start by a pulse on its channel. */
  const strike = (l: Placement[], seconds: number, yaw = 0, params: Param = {}, each?: (r: Run) => void) => {
    let on = false;
    return run([{ ...U, params }, ...l], seconds, {
      yaw,
      each: (r) => {
        if (!on) r.w.part('u').behavior.onSignal!(true);
        on = true;
        each?.(r);
      },
    });
  };

  it.each([3, 6, 9])('ruft nach %i Sekunden dreimal im Sekundentakt', (sekunden) => {
    const r = strike([], sekunden + 3.5, 0, { sekunden });
    const calls = r.events.filter((e) => e.type === 'ring');
    expect(calls.map((e) => e.data?.['ruf'])).toEqual([1, 2, 3]);
    calls.forEach((e, i) => expect(e.tick / 240).toBeCloseTo(sekunden + i, 1));
    expect(r.events.filter((e) => e.type === 'trigger').length).toBe(1);
    expect(r.events.filter((e) => e.type === 'done').length).toBe(1);
    expect(r.state('u')).toMatchObject({ running: false, done: true, rufe: 3, raus: 0, rest: 0 });
  });
  it('bleibt ohne Anstoß stehen und lässt sich nur einmal aufziehen', () => {
    expect(run([U], 5).state('u')).toMatchObject({ running: false, rest: 3, rufe: 0, done: false });
    const r = strike([], 12, 0, {}, (x) => {
      if (x.w.tick === 1800) x.w.part('u').behavior.onSignal!(true);
    });
    expect(r.state('u')['rufe']).toBe(3);
  });
  it.each(YAWS)('ein Stoß aus jeder Richtung zieht sie auf (%i°)', (yaw) => {
    for (const [x, z, vx, vz] of [[-0.2, 0, 0.3, 0], [0.2, 0, -0.3, 0], [0, 0.2, 0, -0.3], [0, -0.2, 0, 0.3]] as const) {
      expect(run([U, P('b', 'gummiball', x, 0, z)], 1, { yaw, kick: { b: [vx, 0, vz] } }).state('u')['running'], `${x} ${z}`).toBe(true);
    }
    expect(run([U, P('d', 'domino', -0.15)], 1, { yaw, kick: { d: [0.4, 0, 0] } }).state('u')['running']).toBe(true);
  });
  it.each([0, 45, 270])('stößt geradeaus und je nach Gewicht (%i°)', (yaw) => {
    const speed: Record<string, number> = {};
    for (const ball of BALLS) {
      strike([P('b', ball, 0.2)], 3.4, yaw, {}, (r) => {
        const v = qRot(qInv(qYaw(yaw)), r.w.part('b').bodies.get('kugel')!.rb.linvel());
        speed[ball] = Math.max(speed[ball] ?? 0, v.x);
        expect(Math.abs(v.z)).toBeLessThan(0.05);
      });
    }
    expect(speed['gummiball']).toBeGreaterThan(2.8);
    expect(speed['murmel']).toBeGreaterThan(1.6);
    expect(speed['stahlkugel']).toBeGreaterThan(0.8);
    expect(speed['bowlingkugel']).toBeGreaterThan(0.5);
    expect(speed['bowlingkugel']).toBeLessThan(speed['stahlkugel']!);
  });
  it('wirft Riesen und Dominoreihen um, reicht aber nicht bis 0,25', () => {
    for (const stone of ['domino', 'dominoriese']) {
      for (const x of [0.1, 0.15, 0.2]) expect(strike([P('d', stone, x)], 5).standing('d'), `${stone} ${x}`).toBe(0);
      expect(strike([P('d', stone, 0.25)], 6).standing('d'), stone).toBe(1);
    }
    for (const x of [0.25, 0.3]) expect(strike([P('d', 'dominoreihe', x)], 5).standing('d'), `Reihe ${x}`).toBe(0);
  });
  it('gibt vor einem Klotz nach und kommt trotzdem dreimal', () => {
    for (const x of [0.15, 0.2]) {
      let out = 0;
      const r = strike([P('k', 'klotz', x, 0, 0, 90)], 6, 0, {}, (q) => (out = Math.max(out, q.state('u')['raus'] as number)));
      expect(out).toBeLessThan(0.7);
      expect(r.state('u')).toMatchObject({ rufe: 3, done: true, raus: 0 });
    }
  });
  it('das Hörrohr hört drei einzelne Rufe', () => {
    let on = false;
    const at: number[] = [];
    strike([P('h', 'hoerrohr', 0.3, 0, 0.4, 0, { channel: 'blau' })], 6, 0, {}, (r) => {
      const now = r.state('h')['on'] as boolean;
      if (now && !on) at.push(Math.round(r.w.tick / 240));
      on = now;
    });
    expect(at).toEqual([3, 4, 5]);
  });
});

describe('Kern', () => {
  it('nur lose Teile dürfen auf bewegliche Flächen', () => {
    const f = P('f', 'flaschenzug', 0);
    expect(checkPlacement(P('b', 'domino', 0.25, 0.05), [f])).toEqual([]);
    expect(checkPlacement(P('b', 'glocke', 0.25, 0.05), [f])).toContain('schwebt');
    expect(checkPlacement(P('b', 'domino', 0.25, 0.05), [P('w', 'wippe', 0)])).toContain('schwebt');
  });
  it('alle Teile der Familie sind deterministisch', () => {
    const fixed = [
      P('a', 'aufziehauto', -1), P('k', 'katapult', -0.4), P('b', 'stahlkugel', -0.55, 0.05), P('w', 'wippe', 0.6, 0, 0.4),
      P('h', 'haengegewicht', 0.2, 0, 0.4), P('s', 'schere', 0, 0, 0.4), P('p', 'pendelhammer', 0.5, 0, -0.4), P('f', 'flaschenzug', -0.6, 0, -0.45),
      P('l', 'murmel', -0.85, 0.4, -0.45), P('c', 'boxhandschuh', -0.6, 0, 0.4), P('t', 'trampolin', 0.7, 0, 0, 0, { neigung: 15 }),
      P('g', 'blasebalg', 0.1, 0, -0.45), P('m', 'murmel', 0.1, 0.1, -0.45), P('u', 'kuckucksuhr', 1.05, 0, -0.4, 180), P('v', 'murmel', 0.9, 0, -0.4),
      P('x', 'murmel', 1.05, 0.4, -0.4),
    ];
    const level = { fixed, goal: [{ part: 'k', state: 'nie' }], timeout: 5 };
    const push = [P('d', 'dominoreihe', -1.3)];
    expect(runLevel(level, push).hash).toBe(runLevel(level, push).hash);
  });
  it('jeder feste Collider liegt in bounds', () => {
    for (const id of ['boxhandschuh', 'schere', 'katapult', 'pendelhammer', 'haengegewicht', 'wippe', 'trampolin', 'flaschenzug', 'glocke', 'blasebalg', 'kuckucksuhr']) {
      const variants = getPart(id).paramSpecs?.[0];
      for (const params of variants ? variants.values.map((v) => ({ [variants.key]: v.value })) : [{}]) {
        const w = new SimWorld([P('t', id, 0, 0, 0, 0, params)]);
        const boxes = getPart(id).bounds({ ...getPart(id).defaultParams, ...params });
        const root = w.part('t').bodies.get('root')!.rb;
        for (let i = 0; i < root.numColliders(); i++) {
          const p = root.collider(i).translation();
          expect(boxes.some((b) => [p.x - b.c[0], p.y - b.c[1], p.z - b.c[2]].every((d, k) => Math.abs(d) <= b.h[k]! + 0.003)), `${id} Collider ${i}`).toBe(true);
        }
        w.free();
      }
    }
  });
});
