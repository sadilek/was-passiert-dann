import { beforeAll, describe, expect, it } from 'vitest';
import '../src/sim/parts/index.ts';
import { initPhysics, SimWorld } from '../src/sim/index.ts';
import type { Placement } from '../src/sim/index.ts';
import { ground, pieces } from '../src/render/views/stuetzen.ts';
import { needsOf } from '../src/render/views/bahn.ts';

const part = (id: string, name: string, x: number, y: number, z: number, params?: Placement['params']): Placement =>
  ({ id, part: name, x, y, z, yaw: 0, ...(params ? { params } : {}) });
const spot = (parts: Placement[], x: number, y: number, z = 0) => {
  const w = new SimWorld([part('ich', 'schiene', 0, 0.6, 0), ...parts]);
  const g = ground(w, 'ich', { x, y, z });
  w.free();
  return g;
};

beforeAll(() => initPhysics());

describe('Stützen', () => {
  it('stehen auf dem Tisch, wenn nichts im Weg ist', () => {
    expect(spot([], 0, 0.6)).toBe(0);
  });
  it('stehen auf einem Podest, aber nicht auf dessen Kante', () => {
    const p = [part('p', 'podest', 0, 0, 0, { hoehe: 0.2 })];
    expect(spot(p, 0, 0.6)).toBeCloseTo(0.2, 6);
    expect(spot(p, 0.148, 0.6)).toBeNull();
    expect(spot(p, 0.18, 0.6)).toBe(0);
  });
  it('durchstoßen keine andere Bahn', () => {
    expect(spot([part('s', 'schiene', 0, 0.2, 0)], 0, 0.6)).toBeNull();
    expect(spot([part('s', 'schiene', 0, 0.2, 0)], 0, 0.6, 0.085)).toBe(0);
  });
  it('stehen auf dem Holzklotz, aber nicht auf Band oder Toaster', () => {
    expect(spot([part('k', 'klotz', 0, 0, 0)], 0, 0.6)).toBeCloseTo(0.1, 6);
    expect(spot([part('f', 'foerderband', 0, 0, 0)], 0, 0.6)).toBeNull();
    expect(spot([part('t', 'toaster', 0, 0, 0)], 0, 0.6)).toBeNull();
  });
  it('stehen nicht neben der Tischplatte', () => {
    expect(spot([], 1.29, 0.6)).toBeNull();
  });
  it('tragen auch ein Förderband an allen vier Ecken, notfalls von der Seite', () => {
    const feet = (...under: Placement[]) => {
      const w = new SimWorld([part('band', 'foerderband', 0, 0.3, 0), ...under]);
      const all = needsOf('foerderband', {})(w.part('band'), w).map((need) => {
        const s = need.find((q) => ground(w, 'band', { x: q.at.x, y: 0.3, z: q.at.z + (q.arm?.z ?? 0) }) !== null)!;
        return [s.at.x, s.at.z + (s.arm?.z ?? 0)].map((v) => Math.round(v * 1000) / 1000);
      });
      w.free();
      return all;
    };
    expect(feet()).toEqual([[-0.165, -0.055], [-0.165, 0.055], [0.165, -0.055], [0.165, 0.055]]);
    // A track runs along under it.
    expect(feet(part('a', 'schiene', -0.1, 0, 0), part('b', 'schiene', 0.2, 0, 0))).toEqual([[-0.165, -0.14], [-0.165, 0.14], [0.165, -0.14], [0.165, 0.14]]);
  });
  it('reichen vom Boden bis zum Gelenk und haben erst ab 12 cm eine Hülse', () => {
    const names = (floor: number) => pieces({ kind: 'unter', at: { x: 0, y: 0, z: 0 } }, floor).map((p) => p.name);
    expect(names(-0.003)).toEqual([]);
    expect(names(-0.02)).toEqual(['spule']);
    expect(names(-0.08)).toEqual(['fuss', 'schaft', 'pfanne', 'kopf']);
    expect(names(-0.4)).toContain('huelse');
  });
});
