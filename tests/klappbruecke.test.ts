import { beforeAll, describe, expect, it } from 'vitest';
import '../src/sim/parts/klappbruecke.ts';
import '../src/sim/parts/kugeln.ts';
import '../src/sim/parts/schiene.ts';
import { attach } from '../src/sim/parts/anschluss.ts';
import type { Cursor } from '../src/sim/parts/anschluss.ts';
import { add, deg, qRot, sub, v3 } from '../src/sim/math.ts';
import { checkPlacement, snap } from '../src/sim/placement.ts';
import { getPart } from '../src/sim/registry.ts';
import type { Placement, SimEvent } from '../src/sim/types.ts';
import { initPhysics, SimWorld } from '../src/sim/world.ts';

beforeAll(() => initPhysics());

const HZ = 240;
const BALLS = ['murmel', 'stahlkugel'] as const;
const YAWS = [0, 90, 180, 270];

/** Two rails, the bridge (or a third rail) and one more rail; balls are given by their distance before the middle part. */
function bench(yaw: number, ruhe: 'oben' | 'unten' | null, balls: { part: string; at: number; v?: number }[]) {
  const fwd = { x: Math.round(Math.cos(deg(yaw))), z: -Math.round(Math.sin(deg(yaw))) };
  let c: Cursor = { x: -0.6 * fwd.x, y: 0.4, z: -0.6 * fwd.z, yaw };
  const parts: Placement[] = [];
  for (const part of ['schiene', 'schiene', ruhe ? 'klappbruecke' : 'schiene', 'schiene']) {
    const { placement, next } = attach(c, part, part === 'klappbruecke' ? { ruhe: ruhe! } : undefined);
    parts.push({ ...placement, id: ['ein', 'zu', 'w', 'aus'][parts.length]! });
    c = next;
  }
  const w0 = parts[2]!;
  balls.forEach(({ part, at }, i) => parts.push({
    id: `b${i}`, part, x: snap(w0.x - at * fwd.x), y: snap(w0.y + 0.05 * Math.ceil((at + 0.145) / 0.3)), z: snap(w0.z - at * fwd.z), yaw: 0,
  }));
  for (const p of parts) expect({ id: p.id, bad: checkPlacement(p, parts) }).toEqual({ id: p.id, bad: [] });
  const w = new SimWorld(parts);
  const rb = balls.map((_, i) => w.part(`b${i}`).bodies.get('kugel')!.rb);
  balls.forEach(({ v = 0 }, i) => {
    const r = rb[i]!.collider(0).radius();
    rb[i]!.setLinvel({ x: v * fwd.x, y: 0, z: v * fwd.z }, true);
    rb[i]!.setAngvel({ x: (v * fwd.z) / r, y: 0, z: (-v * fwd.x) / r }, true);
  });
  const events: (SimEvent & { at: number })[] = [];
  /** Position of ball i along the track, 0 = middle of the bridge, height above its base, speed. */
  const where = (i: number) => {
    const p = rb[i]!.translation();
    const v = rb[i]!.linvel();
    return { x: (p.x - w0.x) * fwd.x + (p.z - w0.z) * fwd.z, y: p.y - rb[i]!.collider(0).radius() - w0.y, v: Math.hypot(v.x, v.y, v.z) };
  };
  let ticks = 0;
  const run = (seconds: number, each?: () => void) => {
    for (let i = 0; i < seconds * HZ; i++) {
      w.step();
      ticks++;
      for (const e of w.drainEvents()) if (e.part === 'w') events.push({ ...e, at: ticks / HZ });
      each?.();
    }
  };
  const power = (on: boolean) => w.setSignal(w.part('w'), on);
  const bridge = ruhe ? w.part('w').state : {};
  return { w, run, power, where, events, bridge };
}
const moves = (e: SimEvent[]) => e.filter((q) => q.type === 'custom').map((q) => q.data!['ort']);

describe('Klappbrücke', () => {
  it('lässt Kugeln warten, bis Strom kommt', () => {
    for (const part of BALLS) for (const yaw of YAWS) for (const v of [0, 1, 1.8]) {
      const b = bench(yaw, 'oben', [{ part, at: 0.35, v }]);
      const name = `${part} ${yaw} ${v}`;
      b.run(3, () => expect(b.where(0).x, name).toBeLessThan(0));
      const wait = b.where(0);
      expect(wait.x, name).toBeGreaterThan(-0.1);
      expect(wait.x, name).toBeLessThan(-0.07);
      expect(wait.v, name).toBeLessThan(0.01);
      expect(b.bridge, name).toMatchObject({ winkel: 85, offen: true, unten: false });
      expect(moves(b.events), name).toEqual([]);
      b.power(true);
      let t = 0;
      let v1 = 0;
      b.run(1.5, () => {
        if (b.where(0).x < 0.15) t += 1 / HZ;
        else v1 ||= b.where(0).v;
      });
      expect(b.bridge, name).toMatchObject({ winkel: 0, offen: false, unten: true });
      expect(t, name).toBeGreaterThan(0.85);
      expect(t, name).toBeLessThan(1.05);
      expect(v1, name).toBeGreaterThan(0.6);
      expect(v1, name).toBeLessThan(0.8);
      expect(moves(b.events), name).toEqual(['unten']);
      expect(b.events.find((e) => e.type === 'custom')!.at, name).toBeCloseTo(3.5, 1);
      b.w.free();
    }
  });

  it('ist heruntergelassen so schnell wie eine Schiene', () => {
    for (const part of BALLS) for (const yaw of YAWS) for (const v of [0, 1, 1.8]) {
      const [rail, bridge] = ([null, 'unten'] as const).map((ruhe) => {
        const b = bench(yaw, ruhe, [{ part, at: 0.35, v }]);
        let t = 0;
        let v1 = 0;
        let high = 0;
        b.run(1.6, () => {
          const q = b.where(0);
          if (q.x < 0.16) t += 1 / HZ;
          else v1 ||= q.v;
          if (Math.abs(q.x) < 0.15) high = Math.max(high, q.y - (0.049 - (q.x + 0.15) * 0.16));
        });
        b.w.free();
        expect(high, 'hüpft').toBeLessThan(0.006);
        return { t, v1 };
      });
      expect(Math.abs(bridge!.v1 / rail!.v1 - 1)).toBeLessThan(0.03);
      expect(Math.abs(bridge!.t - rail!.t)).toBeLessThan(0.02);
    }
  });

  it('klappt mit `ruhe` unten bei Strom hoch und ohne Strom wieder herunter', () => {
    const b = bench(0, 'unten', [{ part: 'murmel', at: 0.55 }]);
    expect(b.bridge).toMatchObject({ winkel: 0, offen: false, unten: true });
    b.power(true);
    b.run(2);
    expect(b.bridge).toMatchObject({ winkel: 85, offen: true, unten: false });
    expect(b.where(0).x).toBeLessThan(-0.07);
    b.power(false);
    b.run(1.5);
    expect(b.bridge['unten']).toBe(true);
    expect(b.where(0).x).toBeGreaterThan(0.15);
    expect(moves(b.events)).toEqual(['oben', 'unten']);
    // Reported at the free end of the leaf.
    const [top, low] = b.events.filter((e) => e.type === 'custom').map((e) => e.pos!);
    expect(top!.y - low!.y).toBeGreaterThan(0.2);
    expect(low!.x - top!.x).toBeGreaterThan(0.12);
    b.w.free();
  });

  it('dreht mitten in der Bewegung um, ohne zu springen', () => {
    const b = bench(0, 'oben', []);
    let last = 85;
    let most = 0;
    const watch = () => {
      const a = b.bridge['winkel'] as number;
      most = Math.max(most, Math.abs(a - last));
      last = a;
    };
    b.power(true);
    b.run(0.25, watch);
    expect(last).toBeGreaterThan(30);
    expect(last).toBeLessThan(55);
    b.power(false);
    b.run(0.3, watch);
    expect(last).toBe(85);
    expect(most).toBeLessThan(1.2);
    expect(moves(b.events)).toEqual(['oben']);
    b.w.free();
  });

  it('lässt eine ganze Schlange hinüber, auch wenn sie längst eingeschlafen ist', () => {
    for (const part of BALLS) for (const yaw of YAWS) {
      const b = bench(yaw, 'oben', [0.1, 0.2, 0.3, 0.4].map((at) => ({ part, at })));
      b.run(6);
      b.power(true);
      const order: number[] = [];
      b.run(2.5, () => [0, 1, 2, 3].forEach((i) => {
        if (b.where(i).x > 0.16 && !order.includes(i)) order.push(i);
      }));
      expect(order, `${part} ${yaw}`).toEqual([0, 1, 2, 3]);
      b.w.free();
    }
  });

  it('klemmt keine Kugel ein, wenn sie sich unter ihr hebt', () => {
    for (const part of BALLS) for (const v of [0, 1, 1.8]) for (let off = 0.1; off < 1; off += 0.05) {
      const b = bench(0, 'unten', [{ part, at: 0.35, v }]);
      b.run(off);
      b.power(true);
      b.run(3.5);
      const { x, y } = b.where(0);
      const waits = x > -0.1 && x < -0.07 && y < 0.05;
      expect(waits || Math.abs(x) > 0.15 || y < -0.1, `${part} ${v} ${off.toFixed(2)}: x ${x}, y ${y}`).toBe(true);
      b.w.free();
    }
  });

  it('bleibt mit allem, was sich bewegt, in ihrem Raum', () => {
    const boxes = getPart('klappbruecke').bounds({});
    const b = bench(0, 'oben', []);
    const { pos, bodies } = b.w.part('w');
    const check = () => {
      for (const { rb } of bodies.values()) for (let i = 0; i < rb.numColliders(); i++) {
        const c = rb.collider(i);
        const h = c.shapeType() === 1 ? c.halfExtents()! : null;
        const v = h ? [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].flatMap((z) => [x * h.x, y * h.y, z * h.z]))) : [...c.vertices()];
        for (let k = 0; k < v.length; k += 3) {
          const p = add(sub(c.translation(), pos), qRot(c.rotation(), v3(v[k]!, v[k + 1]!, v[k + 2]!)));
          const out = Math.min(...boxes.map((q) => Math.max(Math.abs(p.x - q.c[0]) - q.h[0], Math.abs(p.y - q.c[1]) - q.h[1], Math.abs(p.z - q.c[2]) - q.h[2])));
          expect(out, `${b.bridge['winkel']}°: ${JSON.stringify(p)}`).toBeLessThan(0.003);
        }
      }
    };
    check();
    b.power(true);
    b.run(0.55, check);
    b.w.free();
  });

  it('nimmt vor dem Start nur dort Kugeln auf, wo sie liegen bleiben', () => {
    const at = (ruhe: string) => getPart('klappbruecke').supports!({ ruhe }).map((s) => Math.round(s.x * 100) / 100 + 0);
    expect(at('oben')).toEqual([-0.1]);
    expect(at('unten')).toEqual([-0.1, -0.05, 0, 0.05, 0.1]);
  });

  it('läuft bitgenau gleich ab', () => {
    const run = () => {
      const b = bench(90, 'oben', [{ part: 'murmel', at: 0.3 }, { part: 'stahlkugel', at: 0.5 }]);
      b.run(1);
      b.power(true);
      b.run(1.2);
      const end = [b.where(0), b.where(1)];
      b.w.free();
      return end;
    };
    expect(run()).toEqual(run());
  });
});
