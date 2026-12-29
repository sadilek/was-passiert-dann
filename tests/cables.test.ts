import { beforeAll, describe, expect, it } from 'vitest';
import { Cables } from '../src/render/cables.ts';
import { initPhysics, SimWorld, TABLE } from '../src/sim/index.ts';
import type { Placement } from '../src/sim/index.ts';

const p = (id: string, part: string, x: number, z: number, yaw = 0, params: Placement['params'] = {}): Placement => ({ id, part, x, y: 0, z, yaw, params });

/** Centre line of every visible cable, taken from its rings (11 vertices each, plugs follow behind). */
function lines(c: Cables): [number, number, number][][] {
  return c.group.children.filter((o) => o.visible).map((o) => {
    const g = (o as unknown as { geometry: { getAttribute(k: string): { count: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number } } }).geometry;
    const [pos, art] = [g.getAttribute('position'), g.getAttribute('art')];
    const out: [number, number, number][] = [];
    for (let i = 0; i + 10 < pos.count && art.getX(i) === 0; i += 11) {
      const s: [number, number, number] = [0, 0, 0];
      for (let k = 0; k < 10; k++) {
        s[0] += pos.getX(i + k) / 10;
        s[1] += pos.getY(i + k) / 10;
        s[2] += pos.getZ(i + k) / 10;
      }
      out.push(s);
    }
    return out;
  });
}

const SCENES: Record<string, Placement[]> = {
  'Toaster zwischen Schalter und Lampe': [p('s', 'schalter', -0.6, 0.1), p('t', 'toaster', 0, 0.1, 0, { wurf: 'hoch' }), p('l', 'lampe', 0.5, 0.1), p('d', 'druckplatte', 0.2, 0.4, 0, { channel: 'blau' })],
  'Quer im Weg': [p('s', 'schalter', -0.5, 0, 180), p('b', 'foerderband', 0, 0, 90), p('v', 'ventilator', 0.5, 0, 180), p('g', 'grammophon', 0.2, -0.4)],
  'Dicht an dicht': [p('s', 'schalter', 0, 0), p('l', 'lampe', 0.15, 0, 90), p('v', 'ventilator', -0.2, 0.05, 270), p('m', 'magnet', 0.4, 0.3, 90)],
};

beforeAll(initPhysics);

describe('Stoffkabel', () => {
  for (const [name, scene] of Object.entries(SCENES)) it(name, () => {
    const world = new SimWorld(scene);
    const cables = new Cables();
    cables.update(world, 0);
    const all = lines(cables);
    expect(all.length).toBeGreaterThan(0);
    for (const line of all) {
      const [a, b] = [line[0]!, line.at(-1)!];
      line.forEach((q, i) => {
        expect(q.every(Number.isFinite)).toBe(true);
        expect(q[1]).toBeGreaterThan(0.001);
        expect(Math.abs(q[0])).toBeLessThan(TABLE.hx);
        expect(Math.abs(q[2])).toBeLessThan(TABLE.hz);
        const prev = line[i - 1];
        if (prev) expect(Math.hypot(q[0] - prev[0], q[1] - prev[1], q[2] - prev[2])).toBeLessThan(0.02);
        const near = Math.min(Math.hypot(q[0] - a[0], q[2] - a[2]), Math.hypot(q[0] - b[0], q[2] - b[2]));
        if (near < 0.06) return;
        for (const part of world.parts.values()) for (const box of part.def.bounds(part.params)) {
          const yaw = (scene.find((s) => s.id === part.id)!.yaw * Math.PI) / 180;
          const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
          const [dx, dz] = [q[0] - part.pos.x, q[2] - part.pos.z];
          const [x, z] = [dx * cos - dz * sin, dx * sin + dz * cos];
          const inside = Math.abs(x - box.c[0]) < box.h[0] && Math.abs(q[1] - part.pos.y - box.c[1]) < box.h[1] && Math.abs(z - box.c[2]) < box.h[2];
          expect(inside, `${name}: Kabel steckt in ${part.id} bei ${q.map((v) => v.toFixed(3)).join(' ')}`).toBe(false);
        }
      });
    }
    cables.dispose();
    world.free();
  });

  it('gleiche Aufstellung, gleiches Kabel; verschobenes Teil, neues Kabel', () => {
    const scene = SCENES['Quer im Weg']!;
    const cables = new Cables();
    const [w1, w2] = [new SimWorld(scene), new SimWorld(scene)];
    cables.update(w1, 0);
    const first = JSON.stringify(lines(cables));
    cables.update(w2, 0);
    expect(JSON.stringify(lines(cables))).toBe(first);
    const w3 = new SimWorld(scene.map((q) => (q.id === 'v' ? { ...q, z: 0.2 } : q)));
    cables.update(w3, 0);
    expect(JSON.stringify(lines(cables))).not.toBe(first);
    for (const w of [w1, w2, w3]) w.free();
    cables.dispose();
  });
});
