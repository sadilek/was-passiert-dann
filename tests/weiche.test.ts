import { beforeAll, describe, expect, it } from 'vitest';
import '../src/sim/parts/bande.ts';
import '../src/sim/parts/bau.ts';
import '../src/sim/parts/kugeln.ts';
import '../src/sim/parts/kurve.ts';
import '../src/sim/parts/rampe.ts';
import '../src/sim/parts/schiene.ts';
import { attach, exitsOf, trackJoint } from '../src/sim/parts/anschluss.ts';
import type { Cursor } from '../src/sim/parts/anschluss.ts';
import { WEICHE_MESH } from '../src/sim/parts/weiche.ts';
import { deg } from '../src/sim/math.ts';
import { checkPlacement, snap } from '../src/sim/placement.ts';
import { getPart } from '../src/sim/registry.ts';
import type { Params, Placement, SimEvent } from '../src/sim/types.ts';
import { initPhysics, SimWorld } from '../src/sim/world.ts';

beforeAll(() => initPhysics());

const HZ = 240;
const BALLS = ['murmel', 'stahlkugel'] as const;
const YAWS = [0, 90, 180, 270];
const SIDES = ['links', 'rechts'] as const;
type Side = (typeof SIDES)[number];
const other = (s: Side): Side => (s === 'links' ? 'rechts' : 'links');

/** Turns a point given for yaw 0. */
const spin = (yaw: number, x: number, z: number) => {
  const c = Math.cos(deg(yaw));
  const s = Math.sin(deg(yaw));
  return { x: x * c + z * s, z: -x * s + z * c };
};
const H = 0.4;
interface Shot { part: string; x: number; y: number; z: number; vx: number; vz: number; t?: number }

/**
 * A switch (or another part) with a rail on every end. Balls are thrown in with a speed, each at its time; everything is
 * given for yaw 0 and relative to the part.
 */
function bench(part: string, params: Params, yaw: number, shots: Shot[], seconds: number) {
  const put = (id: string, p: string, x: number, y: number, z: number, turn = 0, prm?: Params): Placement => {
    const q = spin(yaw, x, z);
    return { id, part: p, x: snap(q.x), y: snap(H + y), z: snap(q.z), yaw: (yaw + turn + 360) % 360, ...(prm ? { params: prm } : {}) };
  };
  const parts = [put('w', part, 0, 0, 0, 0, params), put('ein', 'schiene', -0.3, 0.05, 0)];
  exitsOf(trackJoint(part, params)!).forEach((e) => parts.push(put(e.turn > 0 ? 'links' : 'rechts', 'schiene', 0, -0.05, e.turn > 0 ? -0.3 : 0.3, e.turn)));
  for (const p of parts) expect(checkPlacement(p, parts)).toEqual([]);
  // Waiting balls lie far away on the table.
  const balls = shots.map((s, i): Placement => ({ id: `b${i}`, part: s.part, x: 1, y: 0, z: -0.6 + 0.1 * i, yaw: 0 }));
  const w = new SimWorld([...parts, ...balls]);
  const events: SimEvent[] = [];
  const rb = balls.map((b) => w.part(b.id).bodies.get('kugel')!.rb);
  const out: { where: string; v: number; t: number }[][] = shots.map(() => []);
  const zone = shots.map(() => '');
  const trace: { x: number; y: number; z: number; v: number }[][] = shots.map(() => []);
  for (let i = 0; i < seconds * HZ; i++) {
    shots.forEach((s, n) => {
      if (i !== Math.round((s.t ?? 0) * HZ)) return;
      const r = rb[n]!.collider(0).radius();
      const p = spin(yaw, s.x, s.z);
      const v = spin(yaw, s.vx, s.vz);
      rb[n]!.setTranslation({ x: p.x, y: H + s.y + r, z: p.z }, true);
      rb[n]!.setLinvel({ x: v.x, y: 0, z: v.z }, true);
      rb[n]!.setAngvel({ x: v.z / r, y: 0, z: -v.x / r }, true);
    });
    w.step();
    events.push(...w.drainEvents());
    shots.forEach((s, n) => {
      if (i <= (s.t ?? 0) * HZ) return;
      const p = rb[n]!.translation();
      const lv = rb[n]!.linvel();
      const v = Math.hypot(lv.x, lv.y, lv.z);
      const q = spin(-yaw, p.x, p.z);
      trace[n]!.push({ x: q.x, y: p.y - H - rb[n]!.collider(0).radius(), z: q.z, v });
      const now = p.y < H - 0.12 ? 'unten' : q.z < -0.16 ? 'links' : q.z > 0.16 ? 'rechts' : q.x < -0.16 ? 'davor' : 'drin';
      if (now !== zone[n]) out[n]!.push({ where: (zone[n] = now), v, t: i / HZ });
    });
  }
  const state = { ...w.part('w').state };
  w.free();
  return { out, state, trace, events: events.filter((e) => e.part === 'w') };
}
/** Just before the inlet, rolling in. */
const into = (part: string, v: number, t = 0, x = -0.22): Shot => ({ part, x, y: 0.05 + (-0.15 - x) / 6 + 0.002, z: 0, vx: v, vz: 0, t });
/** From the rail behind an exit, rolling back. */
const back = (part: string, side: Side, v: number, t = 0): Shot =>
  ({ part, x: 0, y: -0.012, z: side === 'links' ? -0.24 : 0.24, vx: 0, vz: side === 'links' ? v : -v, t });

describe('Weiche', () => {
  it('ist ein geschlossener Körper ohne Kanten im Inneren', () => {
    const { indices } = WEICHE_MESH;
    const edges = new Map<string, number>();
    for (let i = 0; i < indices.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) {
      const k = `${indices[i + a]},${indices[i + b]}`;
      edges.set(k, (edges.get(k) ?? 0) + 1);
    }
    for (const [k, n] of edges) {
      const [a, b] = k.split(',');
      expect([k, n, edges.get(`${b},${a}`)]).toEqual([k, 1, 1]);
    }
  });

  it.each(BALLS)('%s läuft so schnell und so ruhig hindurch wie durch die Kurve', (part) => {
    for (const v of [0.3, 0.6, 1, 1.5, 2]) {
      const bend = bench('kurve', { richtung: 'links' }, 0, [into(part, v)], 2).out[0]!.find((o) => o.where === 'links')!;
      for (const start of SIDES) for (const yaw of YAWS) {
        const { out, trace, state } = bench('weiche', { start }, yaw, [into(part, v)], 1.2);
        const name = `${v} m/s ${start} ${yaw}`;
        const end = out[0]!.find((o) => o.where === start);
        expect(end, `${name}: ${JSON.stringify(out[0])}`).toBeDefined();
        expect(end!.v / bend.v, name).toBeGreaterThan(0.93);
        expect(end!.v / bend.v, name).toBeLessThan(1.07);
        expect(state, name).toMatchObject({ seite: other(start), anzahl: 1, winkel: start === 'links' ? 1 : -1 });
        for (const p of trace[0]!) if (p.x > -0.15 && Math.abs(p.z) < 0.15) expect(p.y, name).toBeLessThan(0.06);
        const last = trace[0]!.find((p) => Math.abs(p.z) > 0.15)!;
        expect(Math.abs(last.x), `${name}: seitlich`).toBeLessThan(0.014);
      }
    }
  });

  it.each(BALLS)('schickt eine Kugel nach der anderen abwechselnd nach links und rechts (%s, alle 0,3 s)', (part) => {
    for (const v of [0.5, 0.8, 1.2, 2]) for (const start of SIDES) {
      const { out, state, events } = bench('weiche', { start }, 0, Array.from({ length: 6 }, (_, i) => into(part, v, i * 0.3)), 3);
      const went = out.map((o) => o.find((q) => q.where === 'links' || q.where === 'rechts')?.where);
      expect(went, `${v} m/s`).toEqual([0, 1, 2, 3, 4, 5].map((i) => (i % 2 ? other(start) : start)));
      expect(state).toMatchObject({ seite: start, anzahl: 6 });
      const flips = events.filter((e) => e.type === 'trigger');
      expect(flips.map((e) => e.data!['seite'])).toEqual([1, 2, 3, 4, 5, 6].map((i) => (i % 2 ? other(start) : start)));
      for (const e of flips) expect(e.strength).toBeGreaterThan(v * 0.9);
    }
  });

  it('zählt auch Kugeln, die dicht aneinander kommen, und lässt keine stecken', () => {
    for (const part of BALLS) for (const v of [0.5, 1, 2]) for (const gap of [0.075, 0.1, 0.13]) {
      const { out, state } = bench('weiche', { start: 'links' }, 0, [into(part, v), into(part, v, 0, -0.22 - gap)], 2);
      const name = `${part} ${v} m/s, ${gap} m`;
      for (const o of out) expect(o.some((q) => q.where === 'links' || q.where === 'rechts'), name).toBe(true);
      expect(state['anzahl'], name).toBe(2);
    }
  });

  it.each(BALLS)('lässt %s rückwärts hindurch, ohne sich zu merken, dass sie da war', (part) => {
    for (const v of [1.8, 2.2]) for (const start of SIDES) for (const from of SIDES) for (const yaw of [0, 90]) {
      // Long enough to leave the inlet, too short to come back.
      const { out, state, events } = bench('weiche', { start }, yaw, [back(part, from, v)], 0.7);
      const name = `${v} m/s von ${from}, Zunge ${start}`;
      expect(out[0]!.map((o) => o.where).filter((q) => q !== 'unten'), name).toEqual([from, 'drin', 'davor']);
      expect(state, name).toMatchObject({ seite: start, anzahl: 0, winkel: start === 'links' ? -1 : 1 });
      expect(events.filter((e) => e.type === 'trigger')).toHaveLength(from === start ? 0 : 2);
    }
  });

  it('verliert rückwärts mit fremder Zunge nicht mehr Tempo als mit passender', () => {
    for (const from of SIDES) {
      const v = SIDES.map((start) => bench('weiche', { start }, 0, [back('stahlkugel', from, 2)], 0.7).out[0]!.at(-1)!.v);
      expect(Math.min(...v) / Math.max(...v)).toBeGreaterThan(0.95);
    }
  });

  it('schickt eine Kugel, die mitten in der Weiche umkehrt, dorthin zurück, wo sie herkam', () => {
    for (const part of BALLS) for (const start of SIDES) for (const from of SIDES) for (const v of [0.4, 0.6, 0.8, 0.9, 1, 1.1]) {
      const { out, state } = bench('weiche', { start }, 0, [back(part, from, v)], 2.5);
      const name = `${part} ${v} m/s von ${from}, Zunge ${start}`;
      const way = out[0]!.map((o) => o.where).filter((q) => q !== 'unten');
      if (state['anzahl'] === 0) expect(way.at(-1), name).toBe(from);
      // It got past the tongue and rolled in again.
      else expect([way.at(-1), state['anzahl']], name).toEqual([start, 1]);
    }
  });

  it('Spitzkehre: erst nach links in die Sackgasse, beim zweiten Mal nach rechts', () => {
    const c: Cursor = { x: -0.8, y: 0.3, z: 0, yaw: 0 };
    const ramp = attach(c, 'rampe', { groesse: 'gross' });
    const sw = attach(ramp.next, 'weiche', { start: 'links' });
    const dead = sw.next;
    for (const ball of BALLS) {
      const parts: Placement[] = [
        { id: 'rampe', ...ramp.placement }, { id: 'w', ...sw.placement },
        { id: 'bande', part: 'bande', x: dead.x, y: 0, z: snap(dead.z - 0.1), yaw: 90 },
        { id: 'b', part: ball, x: -0.75, y: 0.3, z: 0, yaw: 0 },
      ];
      for (const p of parts) expect(checkPlacement(p, parts)).toEqual([]);
      const w = new SimWorld(parts);
      const rb = w.part('b').bodies.get('kugel')!.rb;
      const way: string[] = [];
      for (let i = 0; i < 6 * HZ; i++) {
        w.step();
        const { x, z } = rb.translation();
        const now = z < -0.1 ? 'links' : z > 0.1 ? 'rechts' : x < sw.placement.x - 0.17 ? 'davor' : '';
        if (now && way.at(-1) !== now) way.push(now);
      }
      expect(way, ball).toEqual(['davor', 'links', 'davor', 'rechts']);
      expect(w.part('w').state).toMatchObject({ seite: 'links', anzahl: 2 });
      w.free();
    }
  });

  /** Rail and switch, the ball on or above the rim (o = distance from the middle, on the closed side). */
  const onRim = (part: string, start: Side, yaw: number, x: number, o: number, v: number, above = 0): Shot & { start: Side; yaw: number } =>
    ({ part, x, y: 0.05 - (x + 0.15) / 6 + 0.024 + above, z: start === 'links' ? o : -o, vx: v, vz: 0, start, yaw });
  const goes = (shot: ReturnType<typeof onRim>, seconds = 2.5) => {
    const { out, state } = bench('weiche', { start: shot.start }, shot.yaw, [shot], seconds);
    return { way: out[0]!.map((q) => q.where).filter((q) => q !== 'davor' && q !== 'drin' && q !== 'unten'), state };
  };

  it.each(BALLS)('schickt %s auch vom Rand der gesperrten Seite dorthin, wohin der Pfeil zeigt', (part) => {
    for (const start of SIDES) for (const yaw of YAWS) for (const v of [0.3, 0.6, 0.9, 1.3]) for (const o of [0.04, 0.045, 0.05]) {
      const { way, state } = goes(onRim(part, start, yaw, -0.2, o, v));
      const name = `${v} m/s, ${o} m neben der Mitte, Pfeil ${start}, ${yaw}°`;
      expect(way, name).toEqual([start]);
      expect(state, name).toMatchObject({ seite: other(start), anzahl: 1 });
    }
  });

  it.each(BALLS)('schickt %s nach dem Pfeil, wenn sie vor der Zunge auf den Rand fällt', (part) => {
    for (const start of SIDES) for (const yaw of [0, 90]) for (const x of [-0.14, -0.125, -0.11]) for (const o of [0.03, 0.04, 0.05]) for (const above of [0.01, 0.05, 0.1]) {
      const { way, state } = goes(onRim(part, start, yaw, x, o, 0, above));
      const name = `x ${x}, ${o} m neben der Mitte, aus ${above} m, Pfeil ${start}, ${yaw}°`;
      expect(way, name).toEqual([start]);
      expect(state, name).toMatchObject({ seite: other(start), anzahl: 1 });
    }
  });

  it('teilt mit drei Weichen vier Kugeln auf vier Bahnen auf', () => {
    for (const ball of BALLS) for (const yaw of YAWS) {
      const c: Cursor = { ...spin(yaw, -0.45, 0), y: 0.35, yaw };
      const feed = attach(c, 'schiene');
      const first = attach(feed.next, 'weiche', { start: 'links' });
      const parts: Placement[] = [{ id: 'ein', ...feed.placement }, { id: 'w', ...first.placement }];
      const ends: Cursor[] = [];
      [0, 1].forEach((e) => {
        const from = attach(feed.next, 'weiche', { start: 'links' }, e).next;
        const second = attach(from, 'weiche', { start: 'links' });
        parts.push({ id: `w${e}`, ...second.placement });
        ends.push(second.next, attach(from, 'weiche', { start: 'links' }, 1).next);
      });
      ends.forEach((end, i) => parts.push({ id: `aus${i}`, ...attach(end, 'schiene').placement }));
      for (const p of parts) expect(checkPlacement(p, parts)).toEqual([]);
      const w = new SimWorld([...parts, ...[0, 1, 2, 3].map((i): Placement => ({ id: `b${i}`, part: ball, x: 1.1, y: 0, z: -0.3 + 0.1 * i, yaw: 0 }))]);
      const f = spin(yaw, 0.6, 0);
      const s = spin(yaw, -0.37, 0);
      const rbs = [0, 1, 2, 3].map((i) => w.part(`b${i}`).bodies.get('kugel')!.rb);
      const got = rbs.map(() => -1);
      for (let i = 0; i < 4 * HZ; i++) {
        rbs.forEach((rb, n) => {
          if (i !== Math.round(n * 0.4 * HZ)) return;
          const r = rb.collider(0).radius();
          rb.setTranslation({ x: s.x, y: 0.35 - 0.08 / 6 + r + 0.002, z: s.z }, true);
          rb.setLinvel({ x: f.x, y: 0, z: f.z }, true);
          rb.setAngvel({ x: f.z / r, y: 0, z: -f.x / r }, true);
        });
        w.step();
        rbs.forEach((rb, n) => {
          const p = rb.translation();
          const k = ends.findIndex((e) => Math.hypot(p.x - e.x, p.z - e.z) < 0.03 && Math.abs(p.y - e.y) < 0.06);
          if (k >= 0) got[n] = k;
        });
      }
      expect(got, `${ball} ${yaw}`).toEqual([0, 2, 1, 3]);
      w.free();
    }
  });

  it('bleibt bei gleichem Ablauf bitgenau gleich', () => {
    const run = () => bench('weiche', { start: 'rechts' }, 90, [into('murmel', 1), into('stahlkugel', 1.3, 0.35), back('murmel', 'links', 1.9, 1)], 2).trace;
    expect(run()).toEqual(run());
  });

  it('erscheint erst mit ihrer Etappe', () => expect(getPart('weiche').etappe).toBe(1));
});
