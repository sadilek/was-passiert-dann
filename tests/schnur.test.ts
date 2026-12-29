import { beforeAll, describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels/index.ts';
import { caught, delayOf, JUMP, jointsOf, passesOn, SLOTS } from '../src/render/views/_anschluss.ts';
import type { Contact } from '../src/render/views/_anschluss.ts';
import { checkPlacement, dist, getPart, initPhysics, qRot, qYaw, SimWorld, v3, withIds } from '../src/sim/index.ts';
import type { Params, Placement } from '../src/sim/index.ts';

/** The pieces of cord between two parts: the picture must show a connection exactly where fire passes. */
beforeAll(() => initPhysics());

const at = (id: string, part: string, x: number, z: number, yaw = 0, params?: Params): Placement => ({ id, part, x, y: 0, z, yaw, ...(params ? { params } : {}) });
/** Lights the part so that the fire arrives at this contact: a cord at its other end. */
const light = (w: SimWorld, c: Contact): void => {
  const own = w.ignitables.filter((g) => g.part === c.part);
  const far = c.part.def.id.startsWith('zuendschnur') ? -1 : 1;
  own.reduce((a, b) => (far * dist(b.pos(), c.pos) < far * dist(a.pos(), c.pos) ? b : a)).onIgnite();
};
/** Has fire reached this part at all? */
const burns = (c: Contact): boolean => {
  const st = c.part.state;
  return caught(c) || (st['burn'] as number) > 0 || (st['docht'] as number) > 0 || st['frei'] === true || st['brennt'] === true || st['cut'] === true;
};

describe('Verbindungsstücke', () => {
  it('liegen nur in Lücken: bündige Schnüre treffen sich selbst', () => {
    const flush = new SimWorld([at('a', 'zuendschnur', 0, 0), at('b', 'zuendschnur', 0.3, 0)]);
    expect(jointsOf(flush).map((j) => j.route)).toEqual([null]);
    const gap = new SimWorld([at('a', 'zuendschnur', 0, 0), at('b', 'zuendschnur', 0.35, 0)]);
    const [j] = jointsOf(gap);
    expect([j!.a.share, j!.b.share]).toEqual([1, 0]);
    expect(j!.route!.points[0]!.x).toBeCloseTo(0.15, 6);
    expect(j!.route!.points.at(-1)!.x).toBeCloseTo(0.2, 6);
    const far = new SimWorld([at('a', 'zuendschnur', 0, 0), at('b', 'zuendschnur', 0.4, 0)]);
    expect(jointsOf(far)).toEqual([]);
  });

  it('reichen von der Kerze bis an die Schnur, auch wenn sie bündig steht', () => {
    const [j] = jointsOf(new SimWorld([at('k', 'kerze', 0, 0), at('s', 'zuendschnur', 0.2, 0)]));
    const [a, b] = [j!.route!.points[0]!, j!.route!.points.at(-1)!];
    expect(a.x).toBeCloseTo(0.05, 6); // the end of the cord
    expect(b.x).toBeLessThan(0.0455); // inside the cord around the dish
  });

  it('reichen vom Ende bis an die Mitte einer anderen Schnur, und das Feuer geht in beide Richtungen über', () => {
    for (const yaw of [0, 45, 90, 225]) {
      // "b" ends one cell beside the middle of "a"
      const turn = (x: number, z: number): [number, number] => {
        const q = qRot(qYaw(yaw), v3(x, 0, z));
        return [q.x, q.z];
      };
      const list = [at('a', 'zuendschnur', 0, 0, yaw), at('b', 'zuendschnur', ...turn(0, 0.2), (yaw + 90) % 360)];
      const start = (id: string, i: number): SimWorld => {
        const w = new SimWorld(list);
        w.ignitables.filter((g) => g.part.id === id)[i]!.onIgnite();
        return w;
      };
      const w = new SimWorld(list);
      const [j, ...more] = jointsOf(w);
      expect(more).toEqual([]);
      const [m, e] = j!.a.part.id === 'a' ? [j!.a, j!.b] : [j!.b, j!.a];
      expect([m.share, e.share]).toEqual([0.5, 1]);
      const { points } = j!.route!;
      const [first, last] = [points[0]!, points.at(-1)!].sort((p, q) => dist(p, m.pos) - dist(q, m.pos)) as [typeof m.pos, typeof m.pos];
      // up to the side of the cord (3.5 mm thick to each side), and on from the end of the other
      expect(Math.hypot(first.x - m.pos.x, first.z - m.pos.z)).toBeLessThan(0.0035);
      expect(Math.hypot(last.x - e.pos.x, last.z - e.pos.z)).toBeLessThan(1e-6);

      // the flame passes the middle after 1 s, the end next to it burns 0.1 s later
      const there = start('a', 0);
      while (there.time < 1.05) there.step();
      expect(there.part('b').state['burn']).toBe(0);
      while (there.time < 1.15) there.step();
      expect(there.part('b').state['lit']).toBe(true);
      expect((there.part('b').state['rest'] as number[])[1]).toBeLessThan(1); // from this end on
      // the flame arrives at the end after 2 s, the middle burns 0.1 s later, to both sides
      const back = start('b', 0);
      while (back.time < 2.05) back.step();
      expect(back.part('a').state['burn']).toBe(0);
      while (back.time < 2.2) back.step();
      const rest = back.part('a').state['rest'] as number[];
      expect(rest).toHaveLength(4);
      expect(rest[1]).toBeLessThan(0.5);
      expect(rest[2]).toBeGreaterThan(0.5);
      for (const x of [w, there, back]) x.free();
    }
  });

  it('geben das Feuer auch von einem Ende weiter, das gerade erst angezündet wurde', () => {
    // "a" is lit at the end next to the middle of "b", and the flame runs away from there.
    const w = new SimWorld([at('a', 'zuendschnur', 0.2, 0), at('b', 'zuendschnur', 0, 0, 90)]);
    expect(jointsOf(w).map((j) => [j.a.part.id, j.a.share, j.b.part.id, j.b.share])).toEqual([['b', 0.5, 'a', 0]]);
    w.ignitables.filter((g) => g.part.id === 'a')[0]!.onIgnite();
    while (w.time < 0.2) w.step();
    expect(w.part('b').state['rest']).toHaveLength(4);
    w.free();
    // A candle lights "a", and "b" is tied to the same end of it, out of the candle's reach.
    const k = new SimWorld([at('k', 'kerze', 0, 0), at('a', 'zuendschnur', 0.25, 0.05), at('b', 'zuendschnur', 0.1, 0.25, 270)]);
    expect(jointsOf(k)).toHaveLength(2);
    while (k.time < 0.6) k.step();
    expect(k.part('b').state['lit']).toBe(true);
    k.free();
    // Here "b" is tied on 5 cm further along: the lit end does not reach it directly, the flame has to get there.
    const c = new SimWorld([at('a', 'zuendschnur', 0, 0), at('b', 'zuendschnurkurve', 0, 0.15, 225, { richtung: 'rechts' })]);
    expect(jointsOf(c).some((j) => [j.a, j.b].some((x) => x.part.id === 'a' && Math.abs(x.share - 1 / 6) < 1e-6))).toBe(true);
    c.ignitables.filter((g) => g.part.id === 'a')[0]!.onIgnite();
    while (c.time < 0.25) c.step();
    expect(c.part('b').state['burn']).toBe(0);
    while (c.time < 0.45) c.step();
    expect(c.part('b').state['lit']).toBe(true);
    c.free();
  });

  it('auch von Kerze und Streichholz an die Mitte: beide Richtungen', () => {
    const spots: [Placement, (st: Record<string, unknown>) => boolean][] = [
      [at('x', 'kerze', 0, 0.1, 0, { an: false }), (st) => st['lit'] === true],
      [at('x', 'streichholz', 0, 0.15, 90), (st) => st['lit'] === true || st['burnt'] === true],
    ];
    for (const [p, lit] of spots) {
      for (const from of ['s', 'x']) {
        const w = new SimWorld([at('s', 'zuendschnur', 0, 0), p]);
        expect(jointsOf(w).map((j) => [j.a.part.id, j.a.share, j.b.part.id, !!j.route]), p.part).toEqual([['s', 0.5, 'x', true]]);
        w.ignitables.filter((g) => g.part.id === from)[0]!.onIgnite();
        while (w.time < 2) w.step();
        expect(lit(w.part('x').state), `${p.part} von ${from}`).toBe(true);
        expect(w.part('s').state['burn'], `${p.part} von ${from}`).toBeGreaterThan(0.1);
        w.free();
      }
    }
  });

  it('keine Verbindung, kein Übersprung: knapp daneben und nebeneinander', () => {
    const cases: Record<string, Placement[]> = {
      'zwei Zellen neben der Mitte': [at('a', 'zuendschnur', 0, 0), at('b', 'zuendschnur', 0, 0.25, 90)],
      'Kerze zwei Zellen neben der Mitte': [at('a', 'zuendschnur', 0, 0), at('b', 'kerze', 0, 0.15, 0, { an: false })],
      'Streichholz zwei Zellen neben der Mitte': [at('a', 'zuendschnur', 0, 0), at('b', 'streichholz', 0, 0.2, 90)],
      'Kanone eine Zelle neben der Mitte': [at('a', 'zuendschnur', 0, 0), at('b', 'kanone', 0, 0.2, 270, { winkel: 30 })],
      'auf einem Podest darüber': [at('a', 'zuendschnur', 0, 0), { ...at('b', 'zuendschnur', 0, 0.2, 90), y: 0.1 }],
    };
    for (const [label, list] of Object.entries(cases)) for (const from of ['a', 'b']) {
      const w = new SimWorld(list);
      expect(jointsOf(w), label).toEqual([]);
      const other = from === 'a' ? 'b' : 'a';
      w.ignitables.filter((g) => g.part.id === from)[0]!.onIgnite();
      while (w.time < 3) w.step();
      expect(burns({ part: w.part(other), share: 0, pos: v3() }), `${label}, von ${from}`).toBe(false);
      w.free();
    }
    // Slanting cords side by side are only 3.5 cm apart. What is not tied stays dark until the flame gets to a tie.
    const w = new SimWorld([at('a', 'zuendschnur', 0, 0, 45), at('b', 'zuendschnur', 0.05, 0, 45)]);
    const ends = jointsOf(w).map((j) => [j.a, j.b].filter((c) => c.share === 0 || c.share === 1));
    expect(ends.every((e) => e.length > 0)).toBe(true);
    w.free();
  });

  it('gibt es auch im dichtesten Gewirr an jeder Stelle, an der Feuer springt', () => {
    let seed = 7;
    const roll = (n: number): number => {
      seed = (seed * 48271) % 2147483647;
      return Math.floor((seed / 2147483647) * n);
    };
    const kinds: [string, Params?][] = [
      ['zuendschnur'], ['zuendschnur'], ['zuendschnurkurve', { richtung: 'links' }], ['zuendschnurkurve', { richtung: 'rechts' }], ['kerze', { an: false }], ['streichholz'], ['kanone', { winkel: 30 }],
    ];
    let jumps = 0;
    for (let n = 0; n < (process.env['ALLE_LAGEN'] ? 1500 : 120); n++) {
      const list: Placement[] = [];
      for (let k = 0; k < 60 && list.length < 9; k++) {
        const [part, params] = kinds[roll(kinds.length)]!;
        const p = at(`p${list.length}`, part, roll(13) / 20 - 0.3, roll(13) / 20 - 0.3, getPart(part).yawStep === 360 ? 0 : 45 * roll(8), params);
        if (!checkPlacement(p, list).length) list.push(p);
      }
      const w = new SimWorld(list);
      const joints = jointsOf(w);
      const key = (c: Contact): string => `${c.part.id}:${c.share.toFixed(3)}`;
      const up = new Map<string, string>();
      const root = (k: string): string => (up.has(k) ? root(up.get(k)!) : k);
      const flush = (a: Contact, b: Contact): boolean => dist(a.pos, b.pos) < ([a, b].some((c) => c.part.def.id === 'kerze') ? 0.045 : 0.013);
      for (const { a, b, route } of joints) {
        if (!route && !flush(a, b)) continue;
        if (root(key(a)) !== root(key(b))) up.set(root(key(a)), root(key(b)));
      }
      for (const g of w.ignitables) {
        const lit = g.onIgnite.bind(g);
        g.onIgnite = () => {
          const from = w.heatSources.filter((h) => h.part !== g.part && (!h.only || h.only === g) && h.active() && dist(h.pos(), g.pos()) <= h.radius + g.radius && (g.accepts?.(h) ?? true));
          if (from.some((h) => h.part.def.id in SLOTS || g.part.def.id in SLOTS)) {
            jumps++;
            const seen = from.some((h) => joints.some((j) => [j.a, j.b].some((c) => c.part === h.part && dist(c.pos, h.pos()) < 0.14 && root(key(c)) === root(`${g.part.id}:${(g.share ?? 0).toFixed(3)}`))));
            expect(seen, `${from.map((h) => h.part.id).join()} → ${g.part.id} in ${JSON.stringify(list)}`).toBe(true);
          }
          lit();
        };
      }
      const cords = w.ignitables.filter((g) => g.share !== undefined);
      if (cords.length) cords[roll(cords.length)]!.onIgnite();
      while (w.time < 5) w.step();
      w.free();
    }
    expect(jumps).toBeGreaterThan(100);
  }, 300_000);

  it('gibt es genau dort, wo das Feuer springt, und sie brennen so lange wie der Sprung', () => {
    const givers: [string, Params?][] = [['zuendschnur'], ['zuendschnurkurve', { richtung: 'links' }], ['kerze', { an: false }], ['streichholz']];
    const takers: [string, Params?][] = [
      ...givers, ['zuendschnurkurve', { richtung: 'rechts' }], ['kanone', { winkel: 30 }], ['rakete'], ['knallfrosch'], ['ballon', { faden: 0.2 }], ['haengegewicht'], ['pendelhammer'],
    ];
    let tried = 0;
    const worst: [number, string][] = [];
    const seen = { piece: 0, touch: 0, none: 0 };
    for (const [g, gp] of givers) for (const [t, tp] of takers) for (const [own, yaw] of [[0, 0], [0, 90], [0, 225], [45, 45], [45, 270]] as const) {
      if ((getPart(t).yawStep === 360 && yaw) || (getPart(g).yawStep === 360 && own)) continue;
      for (let ix = -8; ix <= 8; ix++) for (let iz = -7; iz <= 7; iz++) {
        const [a, b] = [at('a', g, 0, 0, own, gp), at('b', t, ix / 20, iz / 20, yaw, tp)];
        if (checkPlacement(b, [a]).length || checkPlacement(a, [b]).length) continue;
        const w = new SimWorld([a, b]);
        const joints = jointsOf(w);
        if (tried++ % (process.env['ALLE_LAGEN'] ? 1 : 11)) { w.free(); continue; }
        const label = `${g}@${own} → ${t} ${ix / 20}/${iz / 20} @${yaw}`;
        if (joints.length) {
          joints.forEach((j) => seen[j.route ? 'piece' : 'touch']++);
          const ways = joints.map((j) => {
            const [here, there] = j.a.part.id === 'a' ? [j.a, j.b] : [j.b, j.a];
            return { here, there, route: j.route, hot: -1 };
          });
          light(w, ways[0]!.here);
          let burnt = -1;
          for (let n = 0; n < 2.7 * 240 && (burnt < 0 || !ways.some((k) => k.hot >= 0 && k.hot < Infinity)); n++) {
            w.step();
            if (burnt < 0 && burns(ways[0]!.there)) burnt = n;
            for (const k of ways) if (k.hot < 0 && caught(k.here)) k.hot = passesOn(k.here) ? n : Infinity;
          }
          expect(burnt, label).toBeGreaterThan(0);
          // The piece starts when `here` has caught fire and is through when `there` does. (Ropes burn in the flame of a
          // candle before its foot is hot.) Where the two touch, that is at the same moment, or as soon as it has caught on.
          if (g !== 'kerze' || !['haengegewicht', 'pendelhammer'].includes(t)) {
            const late = ways.filter((k) => k.hot >= 0 && k.hot < Infinity)
              .map((k) => (burnt - k.hot) / 240 - delayOf(k.here) - (k.route || !g.startsWith('zuend') ? JUMP : 0));
            worst.push([late.reduce((p, q) => (Math.abs(q) < Math.abs(p) ? q : p), 9), label]);
          }
        } else {
          seen.none++;
          // Nothing drawn, so nothing may jump.
          const first = w.ignitables.filter((x) => x.part.id === 'a');
          // in the middle, so that flames arrive at both ends
          (first[Math.floor(first.length / 2)] ?? first[0])!.onIgnite();
          const target = { part: w.part('b'), share: 0, pos: w.part('b').pos };
          for (let n = 0; n < 2.7 * 240 && !burns(target); n++) w.step();
          expect(burns(target), label).toBe(false);
        }
        w.free();
      }
    }
    // Two curves pushed into each other have fire jump in several places at once; that may be out of step.
    const off = worst.filter(([late]) => Math.abs(late) > 0.07);
    expect(off.length, JSON.stringify(off)).toBeLessThan(2);
    expect(seen.piece).toBeGreaterThan(100);
    expect(seen.touch).toBeGreaterThan(5);
    expect(seen.none).toBeGreaterThan(200);
  }, 300_000);

  it('schließen in den Musterlösungen die ganze Feuerkette', () => {
    const chains: Record<number, number> = { 15: 7, 16: 4, 20: 5 };
    for (const [n, parts] of Object.entries(chains)) {
      const l = LEVELS.find((x) => x.n === Number(n))!;
      const w = new SimWorld([...l.fixed, ...withIds(l.solution)]);
      const match = [...w.parts.values()].find((p) => p.def.id === 'streichholz')!;
      const reached = new Set([match.id]);
      for (let grew = true; grew;) {
        grew = false;
        for (const { a, b } of jointsOf(w)) {
          if (reached.has(a.part.id) === reached.has(b.part.id)) continue;
          reached.add(a.part.id).add(b.part.id);
          grew = true;
        }
      }
      expect(reached.size, `Level ${n}: ${[...reached].join(', ')}`).toBe(parts);
      w.free();
    }
  });
});
