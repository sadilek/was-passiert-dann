import { beforeAll, describe, expect, it } from 'vitest';
import { add, deg, dist, qAxis, qInv, qMul, qRot, qYaw, sub, v3 } from '../src/sim/math.ts';
import type { V3 } from '../src/sim/math.ts';
import { checkPlacement, snap } from '../src/sim/placement.ts';
import { getPart, registerPart } from '../src/sim/registry.ts';
import type { Params, Placement, SimEvent } from '../src/sim/types.ts';
import { initPhysics, SimWorld } from '../src/sim/world.ts';
// Only the parts under test, so that work in progress on other families cannot break this file.
import '../src/sim/parts/domino.ts';
import '../src/sim/parts/kugeln.ts';
import '../src/sim/parts/laser.ts';
import '../src/sim/parts/rampe.ts';
import '../src/sim/parts/ballon.ts';
import '../src/sim/parts/eisblock.ts';
import '../src/sim/parts/kaktus.ts';
import '../src/sim/parts/kanone.ts';
import '../src/sim/parts/kerze.ts';
import '../src/sim/parts/knallfrosch.ts';
import '../src/sim/parts/rakete.ts';
import '../src/sim/parts/spiegel.ts';
import '../src/sim/parts/streichholz.ts';
import '../src/sim/parts/zuendschnur.ts';

// ------------------------------------------------------------------------------------------------ test fixtures

/** Steady jet of 4 m/s along +X, 15 cm above the base. */
registerPart({
  id: 'test-wind', name: '', blurb: '', category: 'luft', yawStep: 45, bounds: () => [],
  build(b) {
    const o = b.toWorld([0, 0.15, 0]);
    const d = b.dirToWorld([1, 0, 0]);
    b.wind({ origin: () => o, dir: () => d, length: 1.2, radius: 0.15, speed: 4, active: () => true });
  },
});
registerPart({
  id: 'test-wand', name: '', blurb: '', category: 'bau', yawStep: 45, bounds: () => [],
  build: (b) => void b.collider(b.root, b.R.ColliderDesc.cuboid(0.02, 0.2, 0.2), { material: 'holz', at: [0, 0.2, 0] }),
});
/** Flap of 50 g hinged at its -X edge, resting on a stop; state.on once something lifts it by 20°. */
registerPart({
  id: 'test-klappe', name: '', blurb: '', category: 'mechanik', yawStep: 90, bounds: () => [],
  build(b) {
    b.part.state['on'] = false;
    const flap = b.body('klappe');
    b.collider(flap, b.R.ColliderDesc.cuboid(0.1, 0.005, 0.06), { material: 'holz', at: [0.1, 0, 0], mass: 0.05 });
    const j = b.world.rapier.createImpulseJoint(
      b.R.JointData.revolute(v3(), v3(), v3(0, 0, 1)), b.root.rb, flap.rb, true,
    ) as import('@dimforge/rapier3d-deterministic-compat').RevoluteImpulseJoint;
    j.setLimits(0, 1.4);
    return {
      tick() {
        if (qRot(flap.rb.rotation(), v3(0, 1, 0)).y < Math.cos(0.35)) b.part.state['on'] = true;
      },
    };
  },
});

const YAWS = [0, 45, 90, 135, 180, 225, 270, 315];
const at = (id: string, part: string, x: number, y: number, z: number, yaw = 0, params?: Params): Placement => ({
  id, part, x, y, z, yaw, ...(params ? { params } : {}),
});
/** The same layout turned around the origin. Positions snap to the grid, as in the editor. */
const turned = (list: Placement[], yaw: number, grid = true): Placement[] => list.map((p) => {
  const q = qRot(qYaw(yaw), v3(p.x, 0, p.z));
  return { ...p, x: grid ? snap(q.x) : q.x, z: grid ? snap(q.z) : q.z, yaw: getPart(p.part).yawStep === 360 ? 0 : (p.yaw + yaw) % 360 };
});

class Rig {
  w: SimWorld;
  events: SimEvent[] = [];
  constructor(list: Placement[]) {
    this.w = new SimWorld(list);
  }
  run(seconds: number, until?: () => boolean): this {
    for (let i = 0; i < Math.round(seconds * 240) && !until?.(); i++) {
      this.w.step();
      this.events.push(...this.w.drainEvents());
    }
    return this;
  }
  state(id: string) {
    return this.w.part(id).state;
  }
  pos(id: string, body: string): V3 {
    const b = this.w.part(id).bodies.get(body)!;
    return b.alive ? b.rb.translation() : b.prevPos;
  }
  up(id: string, body: string): number {
    return qRot(this.w.part(id).bodies.get(body)!.rb.rotation(), v3(0, 1, 0)).y;
  }
  /** Lights ignition point `i` of a part by hand. */
  light(id: string, i = 0): this {
    this.w.ignitables.filter((g) => g.part.id === id)[i]!.onIgnite();
    return this;
  }
  time(type: string, id: string): number {
    const e = this.events.find((x) => x.type === type && x.part === id);
    return e ? e.tick / 240 : NaN;
  }
  free(): void {
    this.w.free();
  }
}

beforeAll(() => initPhysics());

// ------------------------------------------------------------------------------------------------ ignition rule

describe('Zündregel', () => {
  type Pt = [number, number];
  const line = (n: number): Pt[] => Array.from({ length: n + 1 }, (_, i) => [-0.15 + (0.3 * i) / n, 0]);
  const arc = (sgn: number): Pt[] => [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => [
    -0.15 + 0.15 * Math.sin((t * Math.PI) / 2), sgn * 0.15 * (1 - Math.cos((t * Math.PI) / 2)),
  ]);
  /** Documented contact points (docs/PARTS.md). `rund`: contact is one cell from the axis, on any side. */
  const targets: { part: string; params?: Params; at: Pt[]; rund?: boolean; lit: (s: Record<string, unknown>) => boolean }[] = [
    { part: 'zuendschnur', at: line(6), lit: (s) => s['lit'] === true },
    { part: 'zuendschnurkurve', params: { richtung: 'links' }, at: arc(-1), lit: (s) => s['lit'] === true },
    { part: 'zuendschnurkurve', params: { richtung: 'rechts' }, at: arc(1), lit: (s) => s['lit'] === true },
    { part: 'kanone', at: [[-0.15, 0]], lit: (s) => s['lit'] === true },
    { part: 'rakete', at: [[-0.1, 0]], lit: (s) => s['lit'] === true },
    { part: 'streichholz', at: [[0.1, 0]], lit: (s) => s['lit'] === true },
    { part: 'kerze', params: { an: false }, at: [[0, 0]], rund: true, lit: (s) => (s['docht'] as number) > 0 },
    { part: 'knallfrosch', at: [[0, 0]], rund: true, lit: (s) => s['lit'] === true },
    { part: 'ballon', at: [[0, 0]], rund: true, lit: (s) => s['frei'] === true },
    { part: 'eisblock', at: [[0, 0]], rund: true, lit: (s) => (s['melt'] as number) > 0 },
  ];
  /** `out`: the heat point under test; `start` lights the source so that heat arrives there within a second. */
  const sources: { part: string; params?: Params; out: Pt; rund?: boolean; start: (r: Rig) => void; time: number; yaws: number[] }[] = [
    { part: 'zuendschnur', out: [0.15, 0], start: (r) => r.light('s', 5), time: 1, yaws: [0, 45, 135, 270] },
    { part: 'zuendschnurkurve', params: { richtung: 'links' }, out: [0, -0.15], start: (r) => r.light('s', 4), time: 1, yaws: [0, 45] },
    { part: 'zuendschnurkurve', params: { richtung: 'rechts' }, out: [0, 0.15], start: (r) => r.light('s', 4), time: 1, yaws: [0, 135] },
    { part: 'streichholz', out: [0.1, 0], start: (r) => r.light('s'), time: 0.3, yaws: [0, 225] },
    { part: 'kerze', out: [0, 0], rund: true, start: () => {}, time: 0.6, yaws: [0] },
  ];

  it('zündet bis 8 cm Lücke immer, ab 9 cm nie, in jeder Drehung (alle Rasterlagen rund um den Hitzepunkt)', () => {
    // Every fifth of several thousand small simulations; ALLE_LAGEN=1 runs them all (after changes to the ignition rule).
    const share = process.env['ALLE_LAGEN'] ? 1 : 5;
    let turn = 0;
    const count = { near: 0, far: 0, contact: 0 };
    for (const s of sources) for (const yaw of s.yaws) for (const t of targets) {
      const S = at('s', s.part, 0, 0, 0, yaw, s.params);
      const heat = qRot(qYaw(yaw), v3(s.out[0], 0, s.out[1]));
      const step = getPart(t.part).yawStep;
      for (const tyaw of step === 360 ? [0] : YAWS.filter((y) => y % step === 0)) {
        const pts = t.at.map((p) => qRot(qYaw(tyaw), v3(p[0], 0, p[1])));
        for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) {
          const T = at('t', t.part, snap(snap(heat.x) + i * 0.05), 0, snap(snap(heat.z) + j * 0.05), tyaw, t.params);
          const gap = Math.min(...pts.map((p) => dist(add(v3(T.x, 0, T.z), p), heat))) - (s.rund ? 0.05 : 0) - (t.rund ? 0.05 : 0);
          if (gap > 0.125 || checkPlacement(T, [S]).length > 0) continue;
          // Other points of a burning cord or a neighbouring heat point may legitimately be closer than `out`.
          const others: Pt[] = s.part === 'zuendschnur' ? [[0.1, 0], [0.05, 0], [0, 0]] : s.part === 'zuendschnurkurve' ? arc(s.out[1] < 0 ? -1 : 1).slice(1, 5) : [];
          const pass = others.map((o) => qRot(qYaw(yaw), v3(o[0], 0, o[1])));
          const passGap = Math.min(Infinity, ...pass.flatMap((q) => pts.map((p) => dist(add(v3(T.x, 0, T.z), p), q))));
          const near = gap <= 0.0785;
          if (!near && (gap < 0.09 || passGap <= 0.13)) continue; // nothing promised here
          if (turn++ % share) continue;
          const r = new Rig([S, T]);
          s.start(r);
          r.run(s.time, () => t.lit(r.state('t')));
          const lit = t.lit(r.state('t'));
          r.free();
          const label = `${s.part}@${yaw} → ${t.part}@${tyaw} bei ${T.x}/${T.z}, Lücke ${gap.toFixed(3)}`;
          expect(lit, label).toBe(near);
          if (near) count.near++;
          else count.far++;
          if (gap < 0.02) count.contact++;
        }
      }
    }
    expect(count.contact).toBeGreaterThan(200 / share);
    expect(count.near).toBeGreaterThan(1500 / share);
    expect(count.far).toBeGreaterThan(500 / share);
  }, 300_000); // slow while other jobs keep the machine busy

  it('eine vorbeilaufende Flamme zündet nur, was die Schnur berührt', () => {
    // A second cord parallel to the first, 5 cm away: only the glowing ends reach over, where a piece of cord ties them.
    const r = new Rig([at('a', 'zuendschnur', 0, 0, 0), at('b', 'zuendschnur', 0, 0, 0.05)]).light('a', 3);
    r.run(0.95);
    expect(r.state('b')['burn']).toBe(0);
    r.run(0.3);
    expect(r.state('b')['burn']).toBeGreaterThan(0);
    // A cord that starts at the middle of the first one, in every rotation.
    for (const yaw of YAWS) {
      const t = new Rig(turned([at('a', 'zuendschnur', 0, 0, 0), at('b', 'zuendschnur', 0, 0, 0.15, 90)], yaw)).light('a');
      t.run(1.5);
      expect(t.state('b')['burn'], `Abzweig @${yaw}`).toBeGreaterThan(0);
    }
  });
});

// ------------------------------------------------------------------------------------------------ parts

describe('Zündschnur', () => {
  it('brennt mit 0,15 m/s, von jedem Ende und aus der Mitte', () => {
    for (const [i, t] of [[0, 2], [6, 2], [3, 1]] as const) {
      const r = new Rig([at('s', 'zuendschnur', 0, 0, 0)]).light('s', i);
      r.run(t - 0.05);
      expect(r.state('s')['lit']).toBe(true);
      expect((r.state('s')['funken'] as number[]).length).toBe(i === 3 ? 6 : 3);
      r.run(0.1);
      expect(r.state('s')).toMatchObject({ burn: 1, lit: false, funken: [], rest: [] });
    }
  });

  it('trägt Feuer um Ecken bis zur Rakete, in jeder Drehung gleich schnell', () => {
    const line = [
      at('kerze', 'kerze', -0.6, 0, 0), at('s1', 'zuendschnur', -0.4, 0, 0),
      at('k1', 'zuendschnurkurve', -0.1, 0, 0, 0, { richtung: 'links' }), at('s2', 'zuendschnur', -0.1, 0, -0.3, 90),
      at('rakete', 'rakete', -0.1, 0, -0.55, 90),
    ];
    const times = [0, 90, 180, 270].map((yaw) => {
      const list = turned(line, yaw);
      list.forEach((p, i) => expect(checkPlacement(p, list.filter((_, j) => j !== i)), `${p.id}@${yaw}`).toEqual([]));
      const r = new Rig(list);
      return r.run(12, () => r.state('rakete')['done'] === true).time('launch', 'rakete');
    });
    for (const t of times) expect(t).toBeCloseTo(times[0]!, 2);
  });
});

describe('Laserstrahl', () => {
  it('zündet nur, was er trifft, nicht den Nachbarn', () => {
    // The beam passes over the cracker and ends at the wall right behind it.
    const r = new Rig([at('l', 'laser', -0.4, 0, 0), at('f', 'knallfrosch', 0, 0, 0), at('w', 'test-wand', 0.05, 0, 0)]).run(2);
    expect(r.w.lasers[0]!.onto).toBe('w');
    expect(r.state('f')['lit']).toBe(false);
  });
});

describe('Kerze', () => {
  it('fängt am Fuß Feuer und brennt eine halbe Sekunde später', () => {
    const r = new Rig([at('k', 'kerze', 0, 0, 0, 0, { an: false })]).light('k', 1);
    r.run(0.45);
    expect(r.state('k')['lit']).toBe(false);
    r.run(0.1);
    expect(r.state('k')['lit']).toBe(true);
  });
  it('geht im Wind aus, hinter einer Deckung nicht', () => {
    for (const yaw of YAWS) {
      const open = new Rig(turned([at('w', 'test-wind', -0.5, 0, 0), at('k', 'kerze', 0.3, 0, 0)], yaw)).run(1);
      expect(open.state('k')['lit'], `@${yaw}`).toBe(false);
      expect(open.time('extinguish', 'k')).toBeCloseTo(0.25, 1);
      const safe = new Rig(turned([at('w', 'test-wind', -0.5, 0, 0), at('k', 'kerze', 0.3, 0, 0), at('d', 'test-wand', 0, 0, 0)], yaw)).run(1);
      expect(safe.state('k')['lit'], `@${yaw}`).toBe(true);
    }
  });
  /** Where the beam of laser `l` ends. */
  const spot = (r: Rig) => r.w.lasers.find((l) => l.part.id === 'l')!.path.at(-1)!;
  it('Laser und Spiegel treffen den Docht und zünden genau dort, in jeder Drehung', () => {
    const direct = [at('l', 'laser', -0.4, 0, 0), at('k', 'kerze', 0.2, 0, 0, 0, { an: false })];
    const round = [at('l', 'laser', -0.4, 0, 0), at('m', 'spiegel', 0.2, 0, 0, 135), at('k', 'kerze', 0.2, 0, -0.3, 0, { an: false })];
    for (const list of [direct, round]) {
      for (const yaw of YAWS) {
        const setup = turned(list, yaw);
        const k = setup.at(-1)!;
        const r = new Rig(setup);
        const wick = v3(k.x, 0.095, k.z);
        // The build phase already shows the beam ending there.
        r.w.aimLasers();
        expect(dist(spot(r), wick), `@${yaw}`).toBeLessThan(0.002);
        r.run(0.5);
        expect(r.state('k')['lit'], `@${yaw}`).toBe(true);
        const e = r.events.find((x) => x.type === 'ignite')!;
        expect(e.data?.['ort']).toBeUndefined();
        expect(dist(e.pos!, spot(r)), `@${yaw}`).toBeLessThan(0.002);
        r.run(1);
        expect(r.w.lasers[0]!.onto, 'die brennende Kerze hält den Strahl weiter auf').toBe('k');
      }
    }
  });
  it('fängt kein Feuer, wenn der Strahl nur das Wachs, den Teller oder etwas daneben trifft', () => {
    const lit = (lift: number, laser: number, more: Placement[] = []) => {
      const r = new Rig([at('l', 'laser', -0.4, laser, 0), at('k', 'kerze', 0.2, lift, 0, 0, { an: false }), ...more]).run(3);
      return { on: r.state('k')['lit'] === true || (r.state('k')['docht'] as number) > 0, onto: r.w.lasers[0]!.onto };
    };
    for (const lift of [0.02, 0.03, 0.05, 0.07, 0.09]) expect(lit(lift, 0), `Kerze auf ${lift}`).toEqual({ on: false, onto: 'k' });
    expect(lit(0, 0.05).on, 'Strahl über der Kerze').toBe(false);
    expect(lit(0, 0, [at('w', 'test-wand', 0.1, 0, 0)])).toEqual({ on: false, onto: 'w' });
    expect(lit(0.1, 0.1)).toEqual({ on: true, onto: 'k' });
  });
});

describe('Streichholz', () => {
  const roll = (speed: number, yaw: number) => {
    const r = new Rig(turned([at('s', 'streichholz', 0, 0, 0), at('m', 'murmel', -0.15, 0, 0)], yaw));
    const d = qRot(qYaw(yaw), v3(speed, 0, 0));
    r.w.part('m').bodies.get('kugel')!.rb.setLinvel(d, true);
    return r.run(1.5);
  };
  it('zündet ab dem dokumentierten Stoß, in jeder Drehung', () => {
    for (const yaw of YAWS) {
      const hit = roll(0.2, yaw);
      expect(hit.state('s')['lit'], `@${yaw}`).toBe(true);
      expect(roll(0.07, yaw).state('s')['lit'], `@${yaw}`).toBe(false);
    }
  });
  it('zündet durch einen fallenden Dominostein und brennt 6 s', () => {
    const r = new Rig([at('s', 'streichholz', 0, 0, 0), at('d', 'domino', -0.1, 0, 0)]);
    r.w.part('d').bodies.get('stein1')!.rb.applyImpulseAtPoint(v3(0.03, 0, 0), v3(-0.1, 0.11, 0), true);
    r.run(1);
    expect(r.state('s')['lit']).toBe(true);
    r.run(7);
    expect(r.state('s')).toMatchObject({ lit: false, burnt: true });
    expect(r.time('extinguish', 's') - r.time('ignite', 's')).toBeCloseTo(6, 1);
  });
});

describe('Ballon', () => {
  it('hängt ruhig am Faden', () => {
    for (const faden of [0.2, 0.4]) {
      const r = new Rig([at('b', 'ballon', 0, 0, 0, 0, { faden })]);
      const y = r.pos('b', 'ballon').y;
      r.run(4);
      expect(dist(r.pos('b', 'ballon'), v3(0, y, 0))).toBeLessThan(0.002);
    }
  });
  it('steigt ohne Faden mit 0,4 m/s auf 1,4 m und bleibt dort', () => {
    const r = new Rig([at('b', 'ballon', 0, 0, 0, 0, { faden: 'ohne' })]).run(1);
    const y1 = r.pos('b', 'ballon').y;
    r.run(1);
    expect(r.pos('b', 'ballon').y - y1).toBeCloseTo(0.4, 2);
    r.run(4);
    expect(r.pos('b', 'ballon').y).toBeCloseTo(1.4, 2);
    r.run(5);
    expect(dist(r.pos('b', 'ballon'), v3(0, 1.4, 0))).toBeLessThan(0.005);
  });
  it('kommt frei, wenn der Faden brennt oder geschnitten wird, und platzt dabei nicht', () => {
    const burnt = new Rig([at('b', 'ballon', 0, 0, 0), at('k', 'kerze', 0.1, 0, 0)]).run(5);
    expect(burnt.state('b')).toMatchObject({ frei: true, popped: false });
    const laser = new Rig([at('b', 'ballon', 0.3, 0, 0), at('l', 'laser', -0.3, 0, 0)]).run(5);
    expect(laser.state('b')).toMatchObject({ frei: true, popped: false });
    const cut = new Rig([at('b', 'ballon', 0, 0, 0, 0, { faden: 0.4 })]).run(0.5);
    cut.w.cuttables[0]!.onCut();
    cut.run(4);
    expect(cut.state('b')['frei']).toBe(true);
    for (const r of [burnt, laser, cut]) expect(r.pos('b', 'ballon').y).toBeGreaterThan(1.3);
  });
  it('drückt mit der Oberseite eine Klappe über sich auf, in jeder Drehung und leicht versetzt', () => {
    for (const yaw of [0, 90, 180, 270]) for (const dx of [0, 0.05]) {
      const r = new Rig(turned([at('b', 'ballon', dx, 0, 0, 0, { faden: 'ohne' }), at('f', 'test-klappe', -0.1, 0.8, 0)], yaw)).run(3);
      expect(r.state('f')['on'], `@${yaw} dx=${dx}`).toBe(true);
    }
    // Without the balloon the flap stays shut.
    expect(new Rig([at('f', 'test-klappe', 0, 0.8, 0)]).run(2).state('f')['on']).toBe(false);
  });
  it('lässt sich vom Wind ablenken und platzt am Kaktus', () => {
    for (const yaw of YAWS) {
      const drift = new Rig(turned([at('w', 'test-wind', -0.5, 0, 0), at('b', 'ballon', -0.2, 0, 0, 0, { faden: 'ohne' })], yaw)).run(6);
      const moved = qRot(qYaw(-yaw), drift.pos('b', 'ballon')).x + 0.2;
      expect(moved, `@${yaw}`).toBeGreaterThan(0.08);
      expect(moved, `@${yaw}`).toBeLessThan(0.6);
    }
    const r = new Rig([at('b', 'ballon', 0, 0, 0, 0, { faden: 'ohne' }), at('k', 'kaktus', 0, 0.5, 0)]).run(3);
    expect(r.state('b')['popped']).toBe(true);
    const wind = new Rig([
      at('w', 'test-wind', -0.5, 0, 0), at('b', 'ballon', -0.2, 0, 0, 0, { faden: 'ohne' }), at('k', 'kaktus', 0, 0, 0),
    ]).run(3);
    expect(wind.state('b')['popped']).toBe(true);
  });
  it('platzt an Laser und Flamme; der Knall wirft Dominos um', () => {
    const laser = new Rig([at('b', 'ballon', 0.3, 0, 0), at('l', 'laser', -0.3, 0.25, 0)]).run(1);
    expect(laser.state('b')['popped']).toBe(true);
    for (const [faden, reach] of [['ohne', 0.35], [0.2, 0.2]] as const) for (const yaw of [0, 90, 180, 270]) {
      const r = new Rig(turned([
        at('b', 'ballon', 0, 0, 0, 0, { faden }), at('near', 'domino', reach, 0, 0), at('far', 'domino', -0.45, 0, 0),
      ], yaw)).run(0.1);
      r.w.poppables[0]!.onPop();
      r.run(2);
      expect(r.up('near', 'stein1'), `${faden}@${yaw}`).toBeLessThan(0.5);
      expect(r.up('far', 'stein1'), `${faden}@${yaw}`).toBeGreaterThan(0.99);
    }
  });
});

describe('Eisblock', () => {
  it('schmilzt nach 3 s Hitze, Unterbrechungen zählen nicht mit', () => {
    const r = new Rig([at('e', 'eisblock', 0, 0, 0), at('k', 'kerze', 0.1, 0, 0)]).run(8);
    const melts = r.events.filter((e) => e.type === 'melt').map((e) => e.tick / 240);
    expect(melts).toHaveLength(2);
    expect(melts[1]! - melts[0]!).toBeCloseTo(3, 1);
    // A cord that burns out next to it melts only a part, and that part stays melted.
    const cord = new Rig([at('e', 'eisblock', 0, 0, 0), at('s', 'zuendschnur', -0.2, 0, 0)]).light('s').run(6);
    const m = cord.state('e')['melt'] as number;
    expect(m).toBeGreaterThan(0.15);
    expect(m).toBeLessThan(0.6);
  });
  it('hält eine Kugel auf der Rampe und gibt sie frei', () => {
    for (const yaw of [0, 90, 180, 270]) {
      const list = (heat: boolean) => turned([
        at('rampe', 'rampe', -0.3, 0, 0, 0, { groesse: 'gross' }), at('kugel', 'stahlkugel', -0.4, 0.2, 0),
        at('e', 'eisblock', 0, 0, 0), ...(heat ? [at('k', 'kerze', 0, 0, 0.1)] : []),
      ], yaw);
      const x = (r: Rig) => qRot(qYaw(-yaw), r.pos('kugel', 'kugel')).x;
      expect(x(new Rig(list(false)).run(8)), `@${yaw}`).toBeLessThan(-0.05);
      const r = new Rig(list(true)).run(2.5);
      expect(x(r), `@${yaw}`).toBeLessThan(-0.05);
      r.run(3.5);
      expect(r.state('e')['done']).toBe(true);
      expect(x(r), `@${yaw}`).toBeGreaterThan(0.15);
    }
  });
  it('hält einen Laserstrahl 3 s lang auf und lässt ihn dann durch', () => {
    for (const yaw of YAWS) {
      const r = new Rig(turned([at('l', 'laser', -0.4, 0, 0), at('e', 'eisblock', 0, 0, 0), at('b', 'ballon', 0.3, 0, 0)], yaw)).run(2.9);
      expect(r.state('b')['frei'], `@${yaw}`).toBe(false);
      r.run(0.3);
      expect(r.state('e')['done'], `@${yaw}`).toBe(true);
      expect(r.state('b')['frei'], `@${yaw}`).toBe(true);
    }
  });
  it('lässt fallen, was darauf steht, auch einen zweiten Eisblock', () => {
    const r = new Rig([at('e', 'eisblock', 0, 0, 0), at('e2', 'eisblock', 0, 0.1, 0), at('d', 'domino', 0, 0.2, 0)]).run(1);
    // Heat only the lower one.
    r.run(4, () => {
      if (!r.state('e')['done']) r.light('e');
      return false;
    });
    expect(r.up('d', 'stein1')).toBeGreaterThan(0.99);
    expect(r.state('e')['done']).toBe(true);
    expect(r.pos('e2', 'eis').y).toBeLessThan(0.02);
  });
});

describe('Umgekippter Eisblock', () => {
  /** Lays block `id` on its side, or leans it, around the middle of its place. */
  const tip = (r: Rig, id: string, axis: V3, angle: number, lift = 0): void => {
    const p = r.w.part(id), b = p.bodies.get('eis')!, q = qMul(qAxis(axis, deg(angle)), p.rot);
    const c = qRot(q, v3(0, 0.05, 0));
    b.rb.setBodyType(r.w.R.RigidBodyType.Dynamic, true);
    b.rb.setRotation(q, true);
    b.rb.setTranslation(v3(p.pos.x - c.x, p.pos.y + 0.05 + lift - c.y, p.pos.z - c.z), true);
  };
  /** Lowest and highest point above the table, and its measures across. */
  const extent = (r: Rig, id: string): { low: number; top: number; wide: number } => {
    const c = r.w.part(id).bodies.get('eis')!.rb.collider(0);
    const h = c.halfExtents() as V3, q = c.rotation(), m = c.translation();
    const reach = (d: V3): number => {
      const l = qRot(qInv(q), d);
      return Math.abs(l.x) * h.x + Math.abs(l.y) * h.y + Math.abs(l.z) * h.z;
    };
    const up = reach(v3(0, 1, 0));
    return { low: m.y - up, top: m.y + up, wide: 2 * Math.max(reach(v3(1, 0, 0)), reach(v3(0, 0, 1))) };
  };
  const SIDES: [V3, number, string][] = [
    [v3(0, 0, 1), 90, 'x'], [v3(0, 0, 1), -90, '-x'], [v3(1, 0, 0), -90, 'z'], [v3(1, 0, 0), 90, '-z'], [v3(1, 0, 0), 180, '-y'],
  ];

  it('schmilzt im Strahl wie ein stehender: zur Seite, über Laserhöhe, in 3 s, fest auf dem Tisch', () => {
    for (const [axis, angle, oben] of SIDES) {
      const r = new Rig([at('l', 'laser', -0.4, 0, 0), at('e', 'eisblock', 0, 0, 0), at('b', 'ballon', 0.3, 0, 0)]);
      tip(r, 'e', axis, angle);
      let last = extent(r, 'e');
      r.run(2.9, () => {
        if (r.state('e')['done']) return true;
        const now = extent(r, 'e');
        expect(now.top, oben).toBeGreaterThan(0.095);
        expect(Math.abs(now.low), oben).toBeLessThan(0.0015);
        expect(Math.abs(now.top - last.top), oben).toBeLessThan(0.001);
        last = now;
        return false;
      });
      expect(r.state('e')['oben']).toBe(oben);
      expect(r.state('b')['frei'], oben).toBe(false);
      expect(last.wide, oben).toBeLessThan(0.06);
      r.run(0.4);
      expect(r.state('e')['done'], oben).toBe(true);
      expect(r.state('b')['frei'], oben).toBe(true);
    }
  });
  it('bleibt auch dann über Laserhöhe, wenn er erst schief lehnt und halb geschmolzen umfällt', () => {
    // Leans on a stop, which goes away after two seconds.
    const r = new Rig([at('l', 'laser', -0.4, 0, 0), at('e', 'eisblock', 0, 0, 0), at('d', 'eisblock', 0.1, 0, 0)]);
    tip(r, 'e', v3(0, 0, 1), -50, 0.02);
    r.run(2);
    expect(extent(r, 'e').top).toBeGreaterThan(0.13);
    const melt = r.state('e')['melt'] as number;
    expect(melt).toBeGreaterThan(0.5);
    r.w.part('d').bodies.get('eis')!.rb.setTranslation(v3(0.8, 0, 0.4), true);
    r.run(1.5, () => {
      if (!r.state('e')['done']) expect(extent(r, 'e').top).toBeGreaterThan(0.095);
      return r.state('e')['done'] === true;
    });
    expect(r.state('e')['oben']).toBe('-x');
    expect(r.state('e')['done']).toBe(true);
  });
});

describe('Eisblock als Standfläche', () => {
  it('trägt nur Bewegliches', () => {
    const ice = at('e', 'eisblock', 0, 0, 0);
    for (const part of ['stahlkugel', 'domino', 'knallfrosch', 'eisblock']) expect(checkPlacement(at('p', part, 0, 0.1, 0), [ice]), part).toEqual([]);
    for (const part of ['kerze', 'kaktus', 'streichholz', 'rakete']) expect(checkPlacement(at('p', part, 0, 0.1, 0), [ice]), part).toContain('schwebt');
  });
});

describe('Kanone', () => {
  /** Where the ball first touches the table, measured from the part's origin (docs/PARTS.md). */
  const RANGE = { 0: 0.53, 15: 1.14, 30: 1.65, 45: 1.8 };
  it('trifft laut Tabelle, in jeder Drehung', () => {
    for (const [winkel, range] of Object.entries(RANGE)) for (const yaw of YAWS) {
      const r = new Rig([at('k', 'kanone', 0, 0, 0, yaw, { winkel: Number(winkel) })]).light('k');
      let landed: V3 | null = null;
      r.run(3, () => {
        const p = r.pos('k', 'kugel');
        // The table ends at 1.3/0.7, so measure where the ball passes the height of the table top.
        if (r.state('k')['fired'] && p.y <= 0.0305) landed = p;
        return landed !== null;
      });
      expect(r.time('launch', 'k')).toBeCloseTo(0.5, 1);
      const local = qRot(qYaw(-yaw), landed!);
      expect(local.x, `${winkel}° @${yaw}`).toBeCloseTo(range, 1);
      expect(Math.abs(local.z), `${winkel}° @${yaw}`).toBeLessThan(0.005);
    }
  });
  it('schießt nicht nach hinten, wenn die Mündung versperrt ist', () => {
    for (const yaw of YAWS) for (const winkel of [0, 15]) {
      const r = new Rig(turned([at('k', 'kanone', 0, 0, 0, 0, { winkel }), at('d', 'test-wand', 0.15, 0, 0)], yaw, false)).light('k').run(3);
      expect(qRot(qYaw(-yaw), r.pos('k', 'kugel')).x, `${winkel}° @${yaw}`).toBeGreaterThan(-0.12);
    }
  });
  it('wirft einen Dominostein um, der direkt vor der Mündung steht', () => {
    const r = new Rig([at('k', 'kanone', 0, 0, 0, 0, { winkel: 0 }), at('d', 'domino', 0.15, 0, 0)]).light('k').run(2);
    expect(r.up('d', 'stein1')).toBeLessThan(0.5);
  });
});

describe('Knallfrosch', () => {
  it('knallt nach 1 s, wirft Dominos bis 0,4 m um und schiebt Kugeln nach außen', () => {
    for (const yaw of YAWS) for (const d of [0.1, 0.2, 0.3, 0.4]) {
      const r = new Rig(turned([
        at('k', 'knallfrosch', 0, 0, 0), at('d', 'domino', d, 0, 0), at('m', 'stahlkugel', -d, 0, 0), at('far', 'domino', 0, 0, 0.5, 90),
      ], yaw, false)).light('k');
      r.run(0.95);
      expect(r.state('k')['exploded']).toBe(false);
      r.run(1.5);
      expect(r.state('k')['exploded']).toBe(true);
      expect(r.up('d', 'stein1'), `Domino ${d} @${yaw}`).toBeLessThan(0.5);
      expect(r.up('far', 'stein1')).toBeGreaterThan(0.99);
      expect(-qRot(qYaw(-yaw), r.pos('m', 'kugel')).x, `Kugel ${d} @${yaw}`).toBeGreaterThan(d + 0.1);
    }
  });
  it('steckt den Nachbarn an', () => {
    const r = new Rig([at('a', 'knallfrosch', 0, 0, 0), at('b', 'knallfrosch', 0.1, 0, 0)]).light('a').run(3);
    expect(r.state('b')['exploded']).toBe(true);
  });
});

describe('Rakete', () => {
  it('zählt 1,5 s, hebt ab und bläst Leichtes weg', () => {
    const r = new Rig([at('r', 'rakete', 0, 0, 0), at('d', 'domino', 0.15, 0, 0), at('m', 'murmel', 0, 0, 0.15)]).light('r');
    r.run(1.45);
    expect(r.state('r')['done']).toBe(false);
    r.run(0.1);
    expect(r.state('r')['done']).toBe(true);
    r.run(2.95);
    expect(r.state('r')['flight']).toBeGreaterThan(10);
    expect(r.pos('r', 'rakete').y).toBeGreaterThan(10);
    expect(r.up('d', 'stein1')).toBeLessThan(0.5);
    expect(r.pos('m', 'kugel').z).toBeGreaterThan(0.3);
  });
});

describe('alle Teile', () => {
  const variants: [string, Params][] = [
    ['ballon', { faden: 0.2 }], ['ballon', { faden: 0.4 }], ['ballon', { faden: 'ohne' }], ['kaktus', {}], ['kerze', {}],
    ['streichholz', {}], ['zuendschnur', {}], ['zuendschnurkurve', { richtung: 'links' }], ['zuendschnurkurve', { richtung: 'rechts' }],
    ['eisblock', {}], ['kanone', { winkel: 0 }], ['kanone', { winkel: 15 }], ['kanone', { winkel: 30 }], ['kanone', { winkel: 45 }],
    ['knallfrosch', {}], ['rakete', {}],
  ];
  it('bleiben innerhalb ihrer bounds und füllen sie aus', () => {
    for (const [part, params] of variants) {
      const label = `${part} ${JSON.stringify(params)}`;
      const lo = v3(Infinity, Infinity, Infinity);
      const hi = v3(-Infinity, -Infinity, -Infinity);
      const r = new Rig([at('p', part, 0, 0, 0, 0, params)]);
      for (const b of r.w.part('p').bodies.values()) for (let i = 0; i < b.rb.numColliders(); i++) {
        const c = b.rb.collider(i);
        const t = c.translation();
        // Extent along each axis: shoot rays at the collider from outside.
        for (const [k, m, n] of [['x', 'y', 'z'], ['y', 'x', 'z'], ['z', 'x', 'y']] as const) for (const s of [1, -1]) {
          for (let u = -0.12; u <= 0.12; u += 0.005) for (let v = -0.12; v <= 0.12; v += 0.005) {
            const o = { x: t.x, y: t.y, z: t.z };
            o[k] += s;
            o[m] += u;
            o[n] += v;
            const d = v3();
            d[k] = -s;
            const hit = c.castRay(new r.w.R.Ray(o, d), 2, true);
            if (hit < 0) continue;
            lo[k] = Math.min(lo[k], o[k] - s * hit);
            hi[k] = Math.max(hi[k], o[k] - s * hit);
          }
        }
      }
      for (const k of ['x', 'y', 'z'] as const) {
        const i = { x: 0, y: 1, z: 2 }[k];
        const boxes = getPart(part).bounds({ ...getPart(part).defaultParams, ...params });
        const min = Math.min(...boxes.map((q) => q.c[i]! - q.h[i]!));
        const max = Math.max(...boxes.map((q) => q.c[i]! + q.h[i]!));
        expect(lo[k], `${label} ${k} min`).toBeGreaterThan(min - 0.002);
        expect(hi[k], `${label} ${k} max`).toBeLessThan(max + 0.002);
        expect(min, `${label} ${k} min eng`).toBeGreaterThan(lo[k] - 0.03);
        expect(max, `${label} ${k} max eng`).toBeLessThan(hi[k] + 0.045);
      }
      r.free();
    }
  });

  it('laufen zweimal bitgleich ab', () => {
    const list = [
      at('z', 'streichholz', -0.9, 0, 0), at('m', 'murmel', -1.05, 0, 0), at('s1', 'zuendschnur', -0.65, 0, 0),
      at('f', 'knallfrosch', -0.45, 0, 0), at('d', 'domino', -0.25, 0, 0), at('b', 'ballon', -0.2, 0, 0.3), at('b2', 'ballon', -0.45, 0, 0.3, 0, { faden: 'ohne' }),
      at('e', 'eisblock', 0, 0, 0), at('k', 'kerze', 0.1, 0, 0), at('g', 'stahlkugel', 0, 0.1, 0), at('c', 'kanone', 0.3, 0, 0),
    ];
    const run = () => {
      const r = new Rig(list);
      r.w.part('m').bodies.get('kugel')!.rb.setLinvel(v3(0.5, 0, 0), true);
      r.run(8);
      return JSON.stringify([...r.w.bodies.map((b) => (b.alive ? b.rb.translation() : b.prevPos)), r.events.length]);
    };
    expect(run()).toBe(run());
  });

  it('haben deutsche Texte und gültige Optionen', () => {
    for (const [part, params] of variants) {
      const d = getPart(part);
      expect(d.name.length * d.blurb.length).toBeGreaterThan(0);
      for (const k of Object.keys(params)) expect(d.paramSpecs?.find((s) => s.key === k)?.values.some((v) => v.value === params[k])).toBe(true);
    }
  });
});
