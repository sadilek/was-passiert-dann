import { beforeAll, describe, expect, it } from 'vitest';
import '../src/sim/parts/bande.ts';
import '../src/sim/parts/bau.ts';
import '../src/sim/parts/korb.ts';
import '../src/sim/parts/kugeln.ts';
import '../src/sim/parts/kurve.ts';
import '../src/sim/parts/looping.ts';
import '../src/sim/parts/rampe.ts';
import '../src/sim/parts/rohr.ts';
import '../src/sim/parts/schiene.ts';
import '../src/sim/parts/trichter.ts';
import { attach, trackJoint } from '../src/sim/parts/anschluss.ts';
import type { Cursor } from '../src/sim/parts/anschluss.ts';
import { DT } from '../src/sim/constants.ts';
import { deg } from '../src/sim/math.ts';
import type { V3 } from '../src/sim/math.ts';
import { checkPlacement, paramsOf, snap, supportHeights } from '../src/sim/placement.ts';
import { getPart } from '../src/sim/registry.ts';
import type { Params, Placement } from '../src/sim/types.ts';
import { initPhysics, SimWorld } from '../src/sim/world.ts';

beforeAll(() => initPhysics());

// Only this family is imported, so these tests do not depend on the state of the other parts.

const BALLS = { murmel: 0.03, stahlkugel: 0.035 } as const;
type Ball = keyof typeof BALLS;
const BOTH = Object.keys(BALLS) as Ball[];
const YAWS = [0, 90, 180, 270];
type Piece = [string, Params?];

const at = (part: string, x: number, y: number, z: number, yaw = 0, params?: Params): Placement =>
  ({ id: `${part}@${x}/${y}/${z}/${yaw}`, part, x, y, z, yaw, ...(params ? { params } : {}) });

const fwd = (yaw: number) => ({ x: Math.cos(deg(yaw)), z: -Math.sin(deg(yaw)) });
/** Offsets of p from a joint: along the heading, to the right of it, and height of the ball's lowest point above it. */
function relTo(c: Cursor, p: V3, r: number) {
  const f = fwd(c.yaw);
  const dx = p.x - c.x;
  const dz = p.z - c.z;
  return { ahead: dx * f.x + dz * f.z, right: -dx * f.z + dz * f.x, up: p.y - r - c.y };
}

interface Sample { t: number; p: V3; v: V3 }

function simulate(parts: Placement[], ballId: string, seconds: number, opts: { push?: V3; until?: (p: V3) => boolean } = {}) {
  const w = new SimWorld(parts);
  const body = w.part(ballId).bodies.get('kugel')!;
  const r = body.rb.collider(0).radius();
  if (opts.push) {
    body.rb.setLinvel(opts.push, true);
    body.rb.setAngvel({ x: opts.push.z / r, y: 0, z: -opts.push.x / r }, true);
  }
  const path: Sample[] = [];
  for (let i = 0; i < seconds / DT; i++) {
    path.push({ t: w.time, p: body.rb.translation(), v: body.rb.linvel() });
    if (opts.until?.(path[path.length - 1]!.p)) break;
    w.step();
  }
  const state = Object.fromEntries([...w.parts].map(([k, p]) => [k, { ...p.state }]));
  w.free();
  return { path, state, r, last: path[path.length - 1]! };
}

/** Lays track pieces end to end, starting at the origin, and moves the whole thing so that it fits on the table. */
function chain(pieces: Piece[], yaw: number, baseY: number) {
  const parts: Placement[] = [];
  const joints: Cursor[] = [{ x: 0, y: 0, z: 0, yaw }];
  for (const [part, params] of pieces) {
    const { placement, next } = attach(joints[joints.length - 1]!, part, params);
    parts.push({ ...placement, id: `${parts.length}-${part}` });
    joints.push(next);
  }
  const mid = (k: 'x' | 'z') => snap((Math.min(...joints.map((j) => j[k])) + Math.max(...joints.map((j) => j[k]))) / 2);
  const m = { x: mid('x'), y: Math.min(...joints.map((j) => j.y)) - baseY, z: mid('z') };
  for (const q of [...parts, ...joints]) {
    q.x = snap(q.x - m.x);
    q.y = snap(q.y - m.y);
    q.z = snap(q.z - m.z);
  }
  return { parts, joints };
}

const expectValid = (parts: Placement[], area?: { hx: number; hz: number }) => {
  for (const p of parts) expect({ id: p.id, problems: checkPlacement(p, parts, area) }).toEqual({ id: p.id, problems: [] });
};
const speed = (v: V3) => Math.hypot(v.x, v.y, v.z);

describe('Bahn: Übergänge', () => {
  const LONG: Piece[][] = ['links', 'rechts'].map((richtung) => [
    ['schiene'], ['schiene'], ['kurve', { richtung }], ['schiene'], ['rampe', { groesse: 'klein' }], ['rohr'],
  ]);
  for (const ball of BOTH) {
    for (const yaw of YAWS) {
      it(`${ball}: Schiene→Schiene→Kurve→Schiene→Rampe→Rohr, Drehung ${yaw}`, () => {
        for (const pieces of LONG) {
          const { parts, joints } = chain(pieces, yaw, 0);
          const f = fwd(yaw);
          const start = joints[0]!;
          // On the first rail, 5 cm behind its inlet, at rest.
          const seat = { ...at(ball, snap(start.x + 0.05 * f.x), start.y, snap(start.z + 0.05 * f.z)), id: 'ball' };
          const all = [...parts, seat];
          expectValid(all, { hx: 1.2, hz: 1.2 });
          const end = joints[joints.length - 1]!;
          const { path, r } = simulate(all, 'ball', 8, { until: (p) => relTo(end, p, BALLS[ball]).ahead > 0.1 && p.y < 0.1 });

          let from = 0;
          joints.slice(1).forEach((j, i) => {
            const k = path.findIndex((s, n) => {
              const q = relTo(j, s.p, r);
              return n >= from && q.ahead >= 0 && q.ahead < 0.03 && Math.abs(q.right) < 0.04 && q.up < 0.04;
            });
            expect(k, `${parts[i]!.id} nicht durchlaufen, Ende ${JSON.stringify(path[path.length - 1])}`).toBeGreaterThan(0);
            const q = relTo(j, path[k]!.p, r);
            expect(Math.abs(q.right), `${parts[i]!.id}: seitlich`).toBeLessThan(0.012);
            expect(q.up, `${parts[i]!.id}: springt`).toBeLessThan(0.008);
            expect(q.up, `${parts[i]!.id}: sinkt ein`).toBeGreaterThan(-0.002);
            from = k;
          });
          // Never stops: once it is rolling, it keeps rolling.
          const rolling = path.filter((s) => s.t > 0.3);
          expect(Math.min(...rolling.map((s) => speed(s.v)))).toBeGreaterThan(0.25);
          expect(path[path.length - 1]!.t).toBeLessThan(4);
        }
      });
    }
  }

  const FROM: Piece[] = [['schiene'], ['kurve', { richtung: 'links' }], ['kurve', { richtung: 'rechts' }], ['rampe', { groesse: 'klein' }], ['rampe', { groesse: 'gross' }]];
  const TO: Piece[] = [...FROM, ['rohr'], ['looping']];
  const name = ([p, q]: Piece) => p + (q ? `-${Object.values(q)[0]}` : '');
  for (const a of FROM) {
    it(`${name(a)} → jedes Bahnteil, beide Kugeln, 0,3 bis 1,5 m/s`, () => {
      for (const b of TO) {
        for (const ball of BOTH) {
          for (const v of [0.3, 0.8, 1.5]) {
            const yaw = b[0] === 'schiene' ? 90 : 0;
            const { parts, joints } = chain([['schiene'], a, b], yaw, 0);
            const f = fwd(yaw);
            const seat = { ...at(ball, snap(joints[0]!.x + 0.05 * f.x), joints[0]!.y, snap(joints[0]!.z + 0.05 * f.z)), id: 'ball' };
            const end = joints[3]!;
            const { path, r, last } = simulate([...parts, seat], 'ball', 5, {
              push: { x: v * f.x, y: 0, z: v * f.z },
              until: (p) => {
                const q = relTo(end, p, BALLS[ball]);
                return q.ahead > 0 && q.ahead < 0.05 && Math.abs(q.right) < 0.06 && q.up < 0.1;
              },
            });
            const what = `${name(a)}→${name(b)} ${ball} ${v}: ${JSON.stringify(last)}`;
            const mid = path.find((s) => {
              const q = relTo(joints[2]!, s.p, r);
              return q.ahead > 0 && q.ahead < 0.05 && Math.abs(q.right) < 0.03 && q.up < 0.04;
            });
            expect(mid, what).toBeDefined();
            expect(relTo(joints[2]!, mid!.p, r).up, what).toBeLessThan(0.008);
            // Too slow for the loop: the ball swings back. Everything else must be passed.
            if (b[0] === 'looping') continue;
            const q = relTo(end, last.p, r);
            expect(q.ahead, what).toBeGreaterThan(0);
            expect(Math.abs(q.right), what).toBeLessThan(0.015);
            // Fast balls may take off over the crest of a ramp, but only by a few centimetres.
            expect(q.up, what).toBeLessThan(b[0] === 'rampe' ? 0.06 : 0.03);
          }
        }
      }
    });
  }

  it('Geschwindigkeit entspricht reibungsarmem Rollen: v² ≈ 10/7·g·h', () => {
    for (const ball of BOTH) {
      for (const [groesse, l, h] of [['klein', 0.3, 0.1], ['gross', 0.5, 0.25]] as const) {
        const ramp = at('rampe', 0, 0, 0, 0, { groesse });
        const seat = at(ball, snap(-l / 2 + 0.05), h, 0);
        expectValid([ramp, seat]);
        const { path } = simulate([ramp, seat], seat.id, 3, { until: (p) => p.x > l / 2 });
        const last = path[path.length - 1]!;
        const ideal = Math.sqrt((10 / 7) * 9.81 * (path[0]!.p.y - last.p.y));
        expect(speed(last.v) / ideal).toBeGreaterThan(0.93);
        expect(speed(last.v) / ideal).toBeLessThan(1.02);
      }
    }
  });

  it('verlässt Schiene und Kurve gerade: nach 40 cm Tisch höchstens 1,5 cm neben der Achse', () => {
    for (const ball of BOTH) {
      for (const richtung of ['links', 'rechts']) {
        const { parts, joints } = chain([['schiene'], ['kurve', { richtung }], ['schiene']], 0, 0);
        const seat = { ...at(ball, snap(joints[0]!.x + 0.05), joints[0]!.y, joints[0]!.z), id: 'ball' };
        const end = joints[3]!;
        const { last, r } = simulate([...parts, seat], 'ball', 5, { until: (p) => relTo(end, p, BALLS[ball]).ahead > 0.4 });
        expect(relTo(end, last.p, r).ahead).toBeGreaterThan(0.4);
        expect(Math.abs(relTo(end, last.p, r).right)).toBeLessThan(0.015);
      }
    }
  });

  it('Bowlingkugel und Gummiball schaffen die Rampe', () => {
    for (const ball of ['bowlingkugel', 'gummiball']) {
      const ramp = at('rampe', 0, 0, 0, 0, { groesse: 'gross' });
      const { last } = simulate([ramp, at(ball, -0.2, 0.25, 0)], `${ball}@-0.2/0.25/0/0`, 4, { until: (p) => p.x > 0.6 });
      expect(last.p.x).toBeGreaterThan(0.6);
      expect(Math.abs(last.p.z)).toBeLessThan(0.02);
      expect(speed(last.v)).toBeGreaterThan(1.5);
    }
  });
});

describe('Trichter und Rohr', () => {
  it('Trichter fängt aus 5 cm Versatz und lässt mittig fallen', () => {
    for (const ball of BOTH) {
      for (const [x, z] of [[0.05, 0], [-0.05, 0], [0, 0.05], [0, -0.05], [0.05, 0.05]] as const) {
        const b = at(ball, x, 0.8, z);
        const { last, r } = simulate([at('trichter', 0, 0.3, 0), b], b.id, 6, { until: (p) => p.y < 0.25 });
        expect(last.p.y, `${ball} ${x}/${z}`).toBeLessThan(0.25);
        expect(Math.hypot(last.p.x, last.p.z)).toBeLessThan(0.04 - r + 0.012);
      }
    }
  });

  it('Trichter fängt Kugeln, die mit bis zu 2 m/s hineinrollen', () => {
    for (const ball of BOTH) {
      for (const v of [0.5, 1, 1.5, 2]) {
        const b = at(ball, -0.25, 0.4, 0);
        const parts = [at('podest', -0.3, 0, 0, 0, { hoehe: 0.4 }), at('trichter', 0, 0.2, 0), b];
        const { last } = simulate(parts, b.id, 6, { push: { x: v, y: 0, z: 0 }, until: (p) => p.y < 0.2 });
        expect(Math.hypot(last.p.x, last.p.z), `${ball} ${v}`).toBeLessThan(0.02);
      }
    }
  });

  it('Rohr macht aus Fallen Rollen, in allen Drehungen, auch direkt unter dem Trichter', () => {
    for (const ball of BOTH) {
      for (const yaw of YAWS) {
        const parts = [at('trichter', 0, 0.25, 0), at('rohr', 0, 0, 0, yaw)];
        expectValid(parts);
        const b = at(ball, 0.05, 0.6, -0.05);
        const out: Cursor = { x: 0, y: 0, z: 0, yaw };
        const { last, r } = simulate([...parts, b], b.id, 6, { until: (p) => relTo(out, p, BALLS[ball]).ahead > 0.4 && p.y < 0.1 });
        const q = relTo(out, last.p, r);
        expect(q.ahead, `${ball} ${yaw} ${JSON.stringify(last)}`).toBeGreaterThan(0.4);
        expect(Math.abs(q.right)).toBeLessThan(0.05);
        expect(speed(last.v)).toBeGreaterThan(1);
      }
    }
  });

  it('Rohr fängt Kugeln, die von −X mit bis zu 2 m/s hereinrollen', () => {
    for (const ball of BOTH) {
      for (const v of [0.05, 0.5, 1, 1.5, 2]) {
        const b = at(ball, -0.15, 0.2, 0);
        const parts = [at('podest', -0.2, 0, 0, 0, { hoehe: 0.2 }), at('rohr', 0, 0, 0), b];
        expectValid(parts);
        const { path } = simulate(parts, b.id, 5, { push: { x: v, y: 0, z: 0 }, until: (p) => p.x > 0.1 });
        const last = path[path.length - 1]!;
        expect(last.p.x, `${ball} ${v}`).toBeGreaterThan(0.1);
        expect(last.p.y, `${ball} ${v} fliegt über das Rohr`).toBeLessThan(0.06);
        expect(speed(last.v)).toBeGreaterThan(1.1);
      }
    }
  });
});

describe('Looping', () => {
  const lap = (ball: Ball, v: number, yaw = 0) => {
    const f = fwd(yaw);
    const loop = at('looping', 0, 0, 0, yaw);
    const b = { ...at(ball, snap(-0.3 * f.x), 0, snap(-0.3 * f.z)), id: 'ball' };
    expectValid([loop, b]);
    const { path, r } = simulate([loop, b], 'ball', 4, { push: { x: v * f.x, y: 0, z: v * f.z }, until: (p) => relTo({ x: 0, y: 0, z: 0, yaw }, p, 0).ahead > 0.4 });
    const last = path[path.length - 1]!;
    const q = relTo({ x: 0, y: 0, z: 0, yaw }, last.p, r);
    return { ...q, top: Math.max(...path.map((s) => s.p.y)), v: speed(last.v) };
  };
  it('genug Schwung: rundherum und eine Spur weiter rechts hinaus', () => {
    for (const ball of BOTH) {
      for (const yaw of YAWS) {
        const q = lap(ball, 2.5, yaw);
        expect(q.ahead).toBeGreaterThan(0.4);
        expect(q.right).toBeGreaterThan(0.08);
        expect(q.right).toBeLessThan(0.12);
        expect(q.top).toBeGreaterThan(0.3 - BALLS[ball] - 0.008);
        expect(q.v).toBeGreaterThan(1.9);
      }
    }
  });
  it('zu wenig Schwung: kommt nicht oben an und nicht vorne heraus', () => {
    for (const ball of BOTH) {
      for (const yaw of YAWS) {
        const q = lap(ball, 1.6, yaw);
        expect(q.top).toBeLessThan(0.22);
        expect(q.ahead).toBeLessThan(0);
      }
    }
  });
  it('große Rampe auf 20-cm-Podesthöhe reicht, große Rampe allein nicht', () => {
    for (const ball of BOTH) {
      const run = (y: number) => {
        const parts = y > 0
          ? [at('rampe', -0.7, 0.1, 0, 0, { groesse: 'gross' }), at('rampe', -0.3, 0, 0, 0, { groesse: 'klein' }), at('looping', 0.05, 0, 0)]
          : [at('rampe', -0.4, 0, 0, 0, { groesse: 'gross' }), at('looping', 0.05, 0, 0)];
        const seat = { ...at(ball, y > 0 ? -0.9 : -0.6, 0.25 + (y > 0 ? 0.1 : 0), 0), id: 'ball' };
        expectValid([...parts, seat]);
        return simulate([...parts, seat], 'ball', 6, { until: (p) => p.x > 0.4 }).last.p.x > 0.4;
      };
      expect(run(0)).toBe(false);
      expect(run(0.1)).toBe(true);
    }
  });
});

describe('Bande', () => {
  it('lenkt bei 45° um genau 90° um, in allen Richtungen, und die Kugel rollt weiter', () => {
    for (const ball of BOTH) {
      for (const heading of YAWS) {
        for (const [offset, turn] of [[45, -90], [135, 90]] as const) {
          for (const v of [0.5, 1.2, 2.4]) {
            const f = fwd(heading);
            const bande = at('bande', 0, 0, 0, (heading + offset) % 360);
            const b = { ...at(ball, snap(-0.3 * f.x), 0, snap(-0.3 * f.z)), id: 'ball' };
            expectValid([bande, b]);
            const g = fwd(heading + turn);
            const along = (p: V3) => p.x * g.x + p.z * g.z;
            const { last } = simulate([bande, b], 'ball', 3, { push: { x: v * f.x, y: 0, z: v * f.z }, until: (p) => along(p) > 0.4 });
            const what = `${ball} ${heading} ${offset} ${v}: ${JSON.stringify(last)}`;
            expect(along(last.p), what).toBeGreaterThan(0.4);
            // Turning point: one grid cell before the origin.
            expect(last.p.x * f.x + last.p.z * f.z, what).toBeGreaterThan(-0.05 - 0.01);
            expect(last.p.x * f.x + last.p.z * f.z, what).toBeLessThan(-0.05 + 0.012);
            const angle = Math.abs(Math.atan2(last.v.x * f.x + last.v.z * f.z, along(last.v))) * 57.3;
            expect(angle, what).toBeLessThan(2);
            expect(speed(last.v) / v, what).toBeGreaterThan(0.8);
          }
        }
      }
    }
  });
});

describe('Korb', () => {
  it('zählt Kugeln, die liegen bleiben, und ist bei der verlangten Anzahl fertig', () => {
    const korb = { ...at('korb', 0, 0, 0, 0, { anzahl: 2 }), id: 'korb' };
    const one = simulate([korb, { ...at('murmel', 0.05, 0.4, 0), id: 'a' }], 'a', 3);
    expect(one.state['korb']).toMatchObject({ count: 1, done: false });
    const two = simulate([korb, { ...at('murmel', 0.05, 0.4, 0), id: 'a' }, { ...at('stahlkugel', -0.05, 0.5, 0), id: 'b' }], 'a', 3);
    expect(two.state['korb']).toMatchObject({ count: 2, done: true });
  });
  it('zählt keine Kugel, die nur dagegenrollt oder darüberfliegt', () => {
    const korb = { ...at('korb', 0, 0, 0), id: 'korb' };
    for (const [y, v] of [[0, 1], [0.35, 3]] as const) {
      const s = simulate([korb, { ...at('murmel', -0.3, y, 0), id: 'a' }], 'a', 2, { push: { x: v, y: 0, z: 0 } });
      expect(s.state['korb']).toMatchObject({ count: 0, done: false });
    }
  });
  it('jede Kugelsorte bleibt drin, auch der Gummiball', () => {
    for (const ball of ['murmel', 'stahlkugel', 'gummiball', 'bowlingkugel']) {
      for (const h of [0.2, 0.5, 1]) {
        const s = simulate([{ ...at('korb', 0, 0, 0), id: 'korb' }, { ...at(ball, 0, h, 0), id: 'a' }], 'a', 4);
        expect(s.state['korb'], `${ball} ${h}`).toMatchObject({ count: 1, done: true });
      }
    }
  });
});

describe('Bauen', () => {
  const ALL: Piece[] = [
    ['schiene'], ['kurve', { richtung: 'links' }], ['kurve', { richtung: 'rechts' }], ['rampe', { groesse: 'klein' }], ['rampe', { groesse: 'gross' }],
    ['rohr'], ['looping'], ['trichter'], ['klotz'], ['bande'], ['korb'], ...[0.1, 0.2, 0.3, 0.4].map((hoehe): Piece => ['podest', { hoehe }]),
  ];
  it('bounds umschließen alle festen Kollider', () => {
    for (const [part, params] of ALL) {
      const p = at(part, 0, 0, 0, 0, params);
      const w = new SimWorld([p]);
      const boxes = getPart(part).bounds(paramsOf(p));
      const inBox = (q: V3) => boxes.some((b) => [q.x, q.y, q.z].every((c, i) => Math.abs(c - b.c[i]!) <= b.h[i]! + 0.0035));
      const root = w.part(p.id).bodies.get('root')!.rb;
      for (let i = 0; i < root.numColliders(); i++) {
        const c = root.collider(i);
        const verts = c.isSensor() ? undefined : (c.shape as { vertices?: Float32Array }).vertices;
        if (!verts) continue;
        for (let k = 0; k < verts.length; k += 3) {
          const q = { x: verts[k]!, y: Math.max(0, verts[k + 1]!), z: verts[k + 2]! };
          expect(inBox(q), `${part} ${JSON.stringify(params)} ${JSON.stringify(q)}`).toBe(true);
        }
      }
      w.free();
    }
  });

  it('unter hohen Enden ist Platz', () => {
    const ramp = at('rampe', 0, 0, 0, 0, { groesse: 'gross' });
    expectValid([ramp, at('klotz', -0.2, 0, 0), at('klotz', -0.2, 0.1, 0)]);
    expect(checkPlacement(at('klotz', 0.1, 0, 0), [ramp])).toContain('ueberlappt');
    expectValid([at('trichter', 0, 0.2, 0), at('klotz', 0.15, 0, 0), at('klotz', -0.15, 0, 0)]);
    // Straight through a loop, below its crown.
    expect(checkPlacement(at('klotz', 0, 0.1, 0.05), [at('looping', 0, 0, 0)])).not.toContain('ueberlappt');
  });

  it('klotz und podest tragen andere Teile', () => {
    const tower = [at('podest', 0, 0, 0, 0, { hoehe: 0.3 }), at('klotz', 0.1, 0.3, 0)];
    expect(supportHeights(0.1, 0, tower)).toEqual([0, 0.3, 0.4]);
    expectValid([...tower, at('murmel', 0.1, 0.4, 0), at('korb', -0.05, 0.3, 0)].slice(0, 3));
    expect(supportHeights(0, 0.1, [at('podest', 0, 0, 0, 90, { hoehe: 0.2 })])).toEqual([0, 0.2]);
    expect(supportHeights(0.15, 0, [at('podest', 0, 0, 0, 90, { hoehe: 0.2 })])).toEqual([0]);
  });

  it('nur Kugeln dürfen auf Schienen und Rampen liegen, und die Reihenfolge des Setzens ist egal', () => {
    const rail = at('schiene', 0, 0.2, 0);
    expect(supportHeights(0, 0, [rail])).toEqual([0]);
    expect(supportHeights(0, 0, [rail], 'kugeln')).toEqual([0, 0.25]);
    const b = at('murmel', 0, 0.25, 0);
    expectValid([rail, b]);
    expect(checkPlacement(at('klotz', 0, 0.25, 0), [rail])).toContain('schwebt');
  });

  it('eine Kugel liegt schon vor dem Start auf der Bahn auf', () => {
    for (const ball of BOTH) {
      const rail = at('schiene', 0, 0.2, 0, 90);
      const b = at(ball, 0, 0.25, -0.1);
      const w = new SimWorld([rail, b]);
      const y0 = w.part(b.id).bodies.get('kugel')!.rb.translation().y - BALLS[ball];
      expect(y0).toBeLessThan(0.225);
      const table = new SimWorld([at(ball, 0.3, 0, 0), at(ball, 0.5, 0.3, 0)]);
      const ys = [...table.parts.values()].map((p) => p.bodies.get('kugel')!.rb.translation().y - BALLS[ball]);
      expect(ys[0]).toBeCloseTo(0, 3);
      // Too far above anything: stays where the level designer put it.
      expect(ys[1]).toBeCloseTo(0.3, 5);
      w.free();
      table.free();
    }
  });

  it('Anschlusstabelle: Ein- und Ausgänge liegen auf dem Raster und in den Grundflächen', () => {
    for (const [part, params] of ALL) {
      const j = trackJoint(part, params);
      if (!j) continue;
      for (const q of [j.in, j.out]) for (const c of [q.x, q.y, q.z]) expect(Math.abs(c - snap(c))).toBeLessThan(1e-9);
    }
  });

  it('ist deterministisch', () => {
    const { parts, joints } = chain([['schiene'], ['kurve', { richtung: 'links' }], ['rampe', { groesse: 'gross' }], ['rohr']], 90, 0);
    const f = fwd(90);
    const seat = { ...at('stahlkugel', snap(joints[0]!.x + 0.05 * f.x), joints[0]!.y, snap(joints[0]!.z + 0.05 * f.z)), id: 'ball' };
    const a = simulate([...parts, seat], 'ball', 3).last;
    const b = simulate([...parts, seat], 'ball', 3).last;
    expect(b).toEqual(a);
  });
});
