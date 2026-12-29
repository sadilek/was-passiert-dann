import { beforeAll, describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels/index.ts';
import { initPhysics, SimWorld, withIds } from '../src/sim/index.ts';

beforeAll(() => initPhysics());

/** A few from different worlds. */
const SOME = LEVELS.filter((l) => l.n % 4 === 3).slice(0, 5);
const build = (l: (typeof LEVELS)[number]): SimWorld => new SimWorld(l.fixed, withIds(l.solution));
const poses = (w: SimWorld): unknown[] => w.bodies.map((b) => (b.alive ? [b.rb.translation(), b.rb.rotation(), b.rb.linvel(), b.rb.angvel()] : null));

describe('Abkürzungen im Takt', () => {
  it('der Schritt ohne die Suche nach zerrissenen Softbodies ist derselbe', () => {
    for (const l of SOME) {
      const [own, rapier] = [build(l), build(l)];
      const inner = rapier as unknown as { queue: import('@dimforge/rapier3d-deterministic-compat').EventQueue; stepRapier(): void };
      inner.stepRapier = () => rapier.rapier.step(inner.queue);
      for (let i = 0; i < 1200; i++) {
        own.step();
        rapier.step();
      }
      expect(own.rapier.softBodies.len(), `Level ${l.n}`).toBe(0);
      expect(poses(own), `Level ${l.n}`).toEqual(poses(rapier));
      expect(own.drainEvents(), `Level ${l.n}`).toEqual(rapier.drainEvents());
      own.free();
      rapier.free();
    }
  });

  /** Compares what every body carries as its previous pose and speed with what it really had. Returns how many were asleep. */
  const checkRead = (w: SimWorld, ticks: number, name: string): number => {
    let slept = 0;
    for (let i = 0; i < ticks; i++) {
      const before = w.bodies.filter((b) => b.alive && !b.rb.isFixed()).map((b) => ({ b, p: b.rb.translation(), r: b.rb.rotation(), v: b.rb.linvel(), asleep: b.rb.isSleeping() }));
      w.step();
      for (const { b, p, r, v, asleep } of before) {
        if (!b.alive) continue;
        if (asleep) slept++;
        const o = b.prevPos, q = b.prevRot, u = b.prevVel;
        if (o.x !== p.x || o.y !== p.y || o.z !== p.z || q.x !== r.x || q.y !== r.y || q.z !== r.z || q.w !== r.w || u.x !== v.x || u.y !== v.y || u.z !== v.z) {
          expect.fail(`${name}, Takt ${i}: ${b.part.def.id}.${b.name}`);
        }
      }
    }
    return slept;
  };

  it('auch wer schläft und nicht mehr gelesen wird, trägt Lage und Tempo von vor dem Schritt', () => {
    let slept = 0;
    for (const l of SOME) {
      const w = build(l);
      slept += checkRead(w, 2400, `Level ${l.n}`);
      w.free();
    }
    expect(slept).toBeGreaterThan(1000);
  });

  it('ebenso Eis, das erst fest ist und fällt, wenn der Block darunter schmilzt', () => {
    const w = new SimWorld([
      { id: 'laser', part: 'laser', x: -0.4, y: 0, z: 0, yaw: 0, params: { dauer: true } },
      ...[0, 0.1, 0.2].map((y, i) => ({ id: `e${i}`, part: 'eisblock', x: 0, y, z: 0, yaw: 0 })),
    ]);
    checkRead(w, 2400, 'Turm');
    // The first two have melted, and the third one is down.
    expect([0, 1].map((i) => w.part(`e${i}`).state['done'])).toEqual([true, true]);
    expect(w.part('e2').bodies.get('eis')!.prevPos.y).toBeLessThan(0.01);
    w.free();
  });

  it('nur den Wurzelkörper eines Bauteils darf der Takt für immer fest nennen', () => {
    const w = new SimWorld([...LEVELS[0]!.fixed, { id: 'turm', part: 'eisblock', x: 1, y: 0, z: 0.5, yaw: 0 }]);
    const read = new Set((w as unknown as { loose: { b: unknown }[] }).loose.map((l) => l.b));
    expect(w.bodies.filter((b) => !read.has(b) && b.name !== 'root')).toEqual([]);
    w.free();
  });
});
