import { beforeAll, describe, expect, it } from 'vitest';
import {
  attach, checkPlacement, dist, getPart, initPhysics, paramsOf, qRot, qYaw, registerPart, SimWorld, v3,
} from '../src/sim/index.ts';
import type { Params, Placement, SimEvent, V3 } from '../src/sim/index.ts';
import { cabinAt } from '../src/sim/parts/paternoster.ts';

const PARTS = [
  'schalter', 'druckplatte', 'ventilator', 'magnet', 'foerderband', 'toaster', 'wecker', 'lampe', 'laser', 'spiegel',
  'fotozelle', 'roboter', 'grammophon', 'drehspiegel', 'hoerrohr', 'paternoster', 'relais',
];
const YAWS = [0, 45, 90, 135, 180, 225, 270, 315];
const R: Record<string, number> = { murmel: 0.03, stahlkugel: 0.035, gummiball: 0.05, bowlingkugel: 0.09 };
const BALLS = Object.keys(R);

beforeAll(async () => {
  await initPhysics();
  registerPart({
    id: '_wuerfel', name: 'Klötzchen', blurb: '', category: 'bau', yawStep: 45, bounds: () => [{ c: [0, 0.03, 0], h: [0.03, 0.03, 0.03] }],
    build(b) {
      b.collider(b.body('stein1', { at: [0, 0.03, 0] }), b.R.ColliderDesc.cuboid(0.03, 0.03, 0.03), { material: 'holz' });
    },
  });
  registerPart({
    id: '_brett', name: 'Brett', blurb: '', category: 'bau', yawStep: 45, bounds: () => [],
    build(b) {
      b.collider(b.root, b.R.ColliderDesc.cuboid(0.4, 0.005, 0.06), { material: 'holz', at: [0, -0.005, 0] });
    },
  });
  registerPart({
    id: '_klotz', name: 'Klotz', blurb: '', category: 'bau', yawStep: 45, bounds: () => [{ c: [0, 0.05, 0], h: [0.05, 0.05, 0.05] }],
    build(b) {
      b.collider(b.root, b.R.ColliderDesc.cuboid(0.05, 0.05, 0.05), { material: 'holz', at: [0, 0.05, 0] });
    },
  });
});

/** A scene described in its own frame and then rotated as a whole, to prove that yaw does not matter. */
class Scene {
  list: Placement[] = [];
  w!: SimWorld;
  events: SimEvent[] = [];
  constructor(public yaw = 0) {}
  add(id: string, part: string, x: number, y: number, z: number, params: Params = {}, yaw = 0): this {
    const p = qRot(qYaw(this.yaw), v3(x, y, z));
    this.list.push({ id, part, x: p.x, y: p.y, z: p.z, yaw: this.yaw + yaw, params });
    return this;
  }
  build(): this {
    this.w = new SimWorld(this.list);
    return this;
  }
  /** Runs until `until` holds; returns the time of that, or -1 after `seconds`. */
  run(seconds: number, until?: () => boolean): number {
    if (!this.w) this.build();
    for (let i = Math.round(seconds * 240); i > 0; i--) {
      this.w.step();
      this.events.push(...this.w.drainEvents());
      if (until?.()) return this.w.time;
    }
    return -1;
  }
  state(id: string) {
    return this.w.part(id).state;
  }
  rb(id: string) {
    const p = this.w.part(id);
    return (p.bodies.get('kugel') ?? p.bodies.get('stein1') ?? p.bodies.get('karosserie'))!.rb;
  }
  /** Position in the scene's own frame. */
  pos(id: string): V3 {
    return qRot(qYaw(-this.yaw), this.rb(id).translation());
  }
  vel(id: string): V3 {
    return qRot(qYaw(-this.yaw), this.rb(id).linvel());
  }
  /** Sets a ball rolling with this velocity (own frame). */
  roll(id: string, vx: number, vz = 0): this {
    if (!this.w) this.build();
    const r = R[this.w.part(id).def.id]!;
    this.rb(id).setLinvel(qRot(qYaw(this.yaw), v3(vx, 0, vz)), true);
    this.rb(id).setAngvel(qRot(qYaw(this.yaw), v3(vz / r, 0, -vx / r)), true);
    return this;
  }
  signal(on: boolean, channel = 'rot'): this {
    if (!this.w) this.build();
    this.w.setSignal(this.w.stage, on, channel);
    return this;
  }
  count(type: string, part?: string): number {
    return this.events.filter((e) => e.type === type && (!part || e.part === part)).length;
  }
}

describe('Familie C: Vertrag', () => {
  it.each(PARTS)('%s: bounds enthalten alle festen Collider, Texte und Params sind vollständig', (id) => {
    const def = getPart(id);
    expect(def.name && def.blurb).toBeTruthy();
    const variants: Params[] = [{}];
    for (const s of def.paramSpecs ?? []) {
      expect(s.values.some((v) => v.value === def.defaultParams![s.key])).toBe(true);
      for (const v of s.values) variants.push({ [s.key]: v.value });
    }
    for (const params of variants) {
      const w = new SimWorld([{ id: 'p', part: id, x: 0, y: 0.5, z: 0, yaw: 0, params }]);
      const boxes = def.bounds(paramsOf({ part: id, params }));
      const outside: string[] = [];
      for (let x = -0.4; x <= 0.4; x += 0.0143) for (let y = 0.002; y <= 0.7; y += 0.0143) for (let z = -0.4; z <= 0.4; z += 0.0143) {
        let hit = false;
        w.rapier.intersectionsWithPoint({ x, y: y + 0.5, z }, (c) => {
          const o = w.colliderInfo(c);
          hit ||= o?.part.id === 'p' && !o.body.rb.isDynamic();
          return !hit;
        });
        if (hit && !boxes.some((b) => [x, y, z].every((v, i) => Math.abs(v - b.c[i]!) <= b.h[i]! + 0.002))) {
          outside.push([x, y, z].map((v) => v.toFixed(3)).join('/'));
        }
      }
      expect(outside).toEqual([]);
      w.free();
    }
  });

  it('gleiche Aufstellung ergibt bitgleiche Läufe', () => {
    const go = () => {
      const s = new Scene(45).add('b', 'foerderband', 0, 0, 0).add('k', 'stahlkugel', -0.2, 0.1, 0).add('s', 'schalter', 0.45, 0, 0)
        .add('v', 'ventilator', -0.4, 0, 0.4).add('g', 'gummiball', -0.1, 0, 0.4);
      s.run(5);
      return [...s.w.bodies].map((b) => JSON.stringify(b.rb.translation())).join();
    };
    expect(go()).toBe(go());
  });
});

describe('Kanäle', () => {
  it('ein Teil kann einen zweiten Kanal treiben; mehrere Quellen sind ODER-verknüpft', () => {
    const s = new Scene().add('r', 'lampe', 0, 0, 0).add('b', 'lampe', 0.4, 0, 0, { channel: 'blau' }).build();
    const [r, b] = [s.w.part('r'), s.w.part('b')];
    s.w.setSignal(r, true, 'blau');
    expect([r.state['on'], b.state['on']]).toEqual([false, true]);
    s.w.setSignal(b, true);
    s.w.setSignal(r, false, 'blau');
    expect(b.state['on']).toBe(true);
    s.w.setSignal(b, false);
    expect(b.state['on']).toBe(false);
    s.w.setSignal(r, true);
    expect(r.state['on']).toBe(true);
  });
});

describe('schalter', () => {
  it.each(BALLS)('%s legt ihn ab 0,1 m/s um, in jeder Drehung und 5 cm daneben, und er bleibt an', (ball) => {
    for (const yaw of YAWS) for (const v of [0.1, 0.4, 1.5, 3]) for (const z of [0, 0.05]) {
      const s = new Scene(yaw).add('s', 'schalter', 0, 0, 0).add('k', ball, -0.25, 0, z).roll('k', v);
      expect(s.run(4, () => s.state('s')['on'] === true), `yaw ${yaw} v ${v} z ${z}`).toBeGreaterThan(0);
      s.run(1);
      expect(s.state('s')['on']).toBe(true);
      expect(s.count('click', 's')).toBe(1);
      expect(s.w.isOn('rot')).toBe(true);
      s.w.free();
    }
  });
  it('ein fallender Domino legt ihn aus 10 und 15 cm um', () => {
    for (const yaw of YAWS) for (const x of [-0.1, -0.15]) {
      const s = new Scene(yaw).add('s', 'schalter', 0, 0, 0).add('d', 'domino', x, 0, 0).build();
      const t = s.rb('d').translation();
      s.rb('d').applyImpulseAtPoint(qRot(qYaw(yaw), v3(0.02, 0, 0)), { ...t, y: 0.11 }, true);
      expect(s.run(3, () => s.state('s')['on'] === true)).toBeGreaterThan(0);
    }
  });
  it('reagiert weder von selbst noch auf Stöße von hinten', () => {
    const idle = new Scene().add('s', 'schalter', 0, 0, 0);
    expect(idle.run(10, () => idle.state('s')['on'] === true)).toBe(-1);
    const back = new Scene().add('s', 'schalter', 0, 0, 0).add('k', 'stahlkugel', 0.3, 0, 0).roll('k', -1.5);
    expect(back.run(3, () => back.state('s')['on'] === true)).toBe(-1);
  });
  it('meldet einen Stoß von der falschen Seite, einmal je Stoß, und nie beim Umlegen', () => {
    for (const yaw of YAWS) for (const [x, z, vx, vz] of [[0.3, 0, -1, 0], [-0.03, 0.25, 0, -0.8], [0.02, -0.25, 0, 0.8], [0.2, 0.2, -0.7, -0.7]] as const) {
      const s = new Scene(yaw).add('s', 'schalter', 0, 0, 0).add('k', 'stahlkugel', x, 0, z).build();
      s.rb('k').setLinvel(qRot(qYaw(yaw), v3(vx, 0, vz)), true);
      s.run(2);
      expect([s.state('s')['on'], s.count('custom', 's')], `yaw ${yaw} von ${x}/${z}`).toEqual([false, 1]);
      s.w.free();
    }
    for (const ball of BALLS) for (const v of [0.15, 0.4, 1.5, 3]) for (const z of [0, 0.05]) {
      const s = new Scene().add('s', 'schalter', 0, 0, 0).add('k', ball, -0.25, 0, z).roll('k', v);
      s.run(3);
      expect([s.count('click', 's'), s.count('custom', 's')], `${ball} ${v} ${z}`).toEqual([1, 0]);
      s.w.free();
    }
  });
});

describe('druckplatte', () => {
  it('wiegt richtig', () => {
    const want: Record<string, number> = { gummiball: 0, murmel: 0.2, stahlkugel: 1, bowlingkugel: 3 };
    for (const ball of BALLS) for (const gewicht of [0.2, 1, 3]) {
      const s = new Scene().add('d', 'druckplatte', 0, 0, 0, { gewicht }).add('k', ball, 0, 0.2, 0);
      s.run(2);
      expect(s.state('d')['on'], `${ball} ${gewicht}`).toBe(gewicht <= want[ball]!);
      expect(s.count('signal')).toBe(gewicht <= want[ball]! ? 1 : 0);
    }
  });
  it('zählt auch, was obenauf steht', () => {
    const s = new Scene().add('d', 'druckplatte', 0, 0, 0, { gewicht: 0.2 }).add('a', '_wuerfel', 0, 0.02, 0).add('b', '_wuerfel', 0, 0.08, 0);
    s.run(1);
    expect(s.state('d')['kg']).toBeCloseTo(2 * 0.1404, 3);
    expect(s.state('d')['on']).toBe(true);
  });
  it('lässt das Aufziehauto hinüber, es drückt sie dabei', () => {
    for (const yaw of YAWS) for (const x of [0.45, 0.55, 0.6, 0.65]) for (const z of [0, 0.05]) {
      const s = new Scene(yaw).add('d', 'druckplatte', x, 0, z).add('a', 'aufziehauto', 0, 0, 0).build();
      s.rb('a').setLinvel(qRot(qYaw(yaw), v3(0.3, 0, 0)), true);
      expect(s.run(4, () => s.state('d')['on'] === true), `x ${x} z ${z}`).toBeGreaterThan(0);
      s.run(4);
      const at = s.rb('a').translation();
      expect(Math.hypot(at.x, at.z), `x ${x} z ${z}`).toBeGreaterThan(x + 0.3);
      expect([s.state('d')['on'], s.count('signal', 'd')]).toEqual([false, 2]);
      s.w.free();
    }
  });
  it('fängt Kugeln von 0,35 bis 1,2 m/s, schnellere lösen nur kurz aus', () => {
    for (const yaw of YAWS) for (const ball of ['murmel', 'stahlkugel', 'bowlingkugel']) for (const v of [0.4, 0.8, 1.2, 1.8]) {
      const s = new Scene(yaw).add('d', 'druckplatte', 0, 0, 0).add('k', ball, -0.25, 0, 0).roll('k', v);
      expect(s.run(2, () => s.state('d')['on'] === true)).toBeGreaterThan(0);
      const on = s.w.time;
      s.run(4 - on);
      expect(s.state('d')['on'], `${ball} ${v}`).toBe(v < 1.5);
    }
  });
});

describe('ventilator', () => {
  const blow = (yaw: number, ball: string, d: number, seconds: number) => {
    const s = new Scene(yaw).add('v', 'ventilator', -0.5, 0, 0).add('k', ball, -0.5 + d, 0, 0).signal(true);
    s.run(seconds);
    return s.pos('k').x + 0.5 - d;
  };
  it('bläst den Gummiball weg, die Murmel leicht, Stahl und Bowlingkugel gar nicht', () => {
    for (const yaw of YAWS) {
      expect(blow(yaw, 'gummiball', 0.3, 1)).toBeGreaterThan(0.4);
      const m = blow(yaw, 'murmel', 0.3, 2);
      expect(m).toBeGreaterThan(0.06);
      expect(m).toBeLessThan(0.25);
      expect(Math.abs(blow(yaw, 'stahlkugel', 0.15, 4))).toBeLessThan(1e-3);
      expect(Math.abs(blow(yaw, 'bowlingkugel', 0.2, 4))).toBeLessThan(1e-3);
    }
  });
  it('nimmt einen losen Ballon mit', () => {
    const s = new Scene().add('v', 'ventilator', -0.5, 0, 0).add('b', 'ballon', -0.2, 0, 0, { faden: 'ohne' }).signal(true);
    s.run(1.5);
    const b = [...s.w.part('b').bodies.values()].find((o) => o.rb.isDynamic())!;
    expect(b.rb.translation().x).toBeGreaterThan(0.1);
  });
  it('läuft nur bei Strom an und aus, und Festes gibt Windschatten', () => {
    const s = new Scene().add('v', 'ventilator', -0.5, 0, 0).add('k', 'gummiball', 0, 0, 0).build();
    s.run(1);
    expect(s.pos('k').x).toBeCloseTo(0, 4);
    s.signal(true).run(0.5);
    expect(s.state('v')['spin']).toBe(1);
    s.signal(false).run(1);
    expect(s.state('v')['spin']).toBe(0);
    const calm = new Scene().add('v', 'ventilator', -0.5, 0, 0).add('w', '_klotz', -0.1, 0, 0).add('w2', '_klotz', -0.1, 0.1, 0)
      .add('k', 'gummiball', 0.05, 0, 0).signal(true);
    calm.run(2);
    expect(calm.pos('k').x).toBeCloseTo(0.05, 3);
  });
});

describe('magnet', () => {
  it('hält die Stahlkugel ruhig und lässt sie beim Umschalten senkrecht fallen', () => {
    for (const yaw of YAWS) {
      const s = new Scene(yaw).add('m', 'magnet', 0.1, 0, 0.1).add('k', 'stahlkugel', 0.1, 0.35, 0.1);
      s.run(5);
      expect(s.state('m')['haelt']).toBe(true);
      expect(dist(s.pos('k'), v3(0.1, 0.385, 0.1))).toBeLessThan(1e-3);
      s.signal(true).run(1, () => s.pos('k').y < 0.037);
      expect(s.state('m')['on']).toBe(false);
      expect(Math.hypot(s.pos('k').x - 0.1, s.pos('k').z - 0.1)).toBeLessThan(1e-3);
    }
  });
  it('fängt vorbeirollende und fallende Stahlkugeln, aber keine auf dem Tisch', () => {
    for (const yaw of [0, 45, 270]) for (const v of [0.5, 1, 2]) for (const z of [0, 0.05]) {
      const s = new Scene(yaw).add('m', 'magnet', 0, 0, 0).add('b', '_brett', 0, 0.25, z)
        .add('k', 'stahlkugel', -0.35, 0.25, z).roll('k', v);
      s.run(2);
      expect(s.state('m')['haelt'], `yaw ${yaw} v ${v} z ${z}`).toBe(true);
    }
    for (const x of [0.05, 0.1, 0.15]) {
      const s = new Scene().add('m', 'magnet', 0, 0, 0).add('k', 'stahlkugel', x, 0.9, 0);
      s.run(2);
      expect(s.state('m')['haelt']).toBe(true);
    }
    const table = new Scene().add('m', 'magnet', 0, 0, 0).add('k', 'stahlkugel', 0, 0, 0);
    table.run(3);
    expect(table.pos('k').y).toBeCloseTo(0.035, 3);
  });
  it('ruhe: aus zieht erst mit Signal an; Glas bleibt unbeeindruckt', () => {
    const s = new Scene().add('m', 'magnet', 0, 0, 0, { ruhe: 'aus' }).add('p', '_klotz', 0, 0, 0).add('p2', '_klotz', 0, 0.1, 0)
      .add('k', 'stahlkugel', 0, 0.2, 0);
    s.run(1);
    expect(s.pos('k').y).toBeCloseTo(0.235, 3);
    s.signal(true).run(1);
    expect(s.state('m')['haelt']).toBe(true);
    const glass = new Scene().add('m', 'magnet', 0, 0, 0).add('k', 'murmel', 0, 0.35, 0);
    glass.run(1);
    expect(glass.pos('k').y).toBeLessThan(0.05);
  });
});

describe('foerderband', () => {
  it.each([...BALLS, 'domino', '_wuerfel'])('%s kommt mit 0,3 m/s am Ende an', (part) => {
    for (const yaw of YAWS) {
      const s = new Scene(yaw).add('f', 'foerderband', 0, 0, 0).add('k', part, -0.2, 0.1, 0);
      const t = s.run(4, () => s.pos('k').x > 0.2);
      expect(t).toBeGreaterThan(1.4);
      expect(t).toBeLessThan(1.8);
      expect(s.vel('k').x).toBeCloseTo(0.3, 2);
      expect(Math.abs(s.pos('k').z)).toBeLessThan(0.002);
      // Nothing topples on the way.
      if (part === 'domino') expect(s.pos('k').y).toBeCloseTo(0.16, 3);
    }
  });
  it('bremst schnelle Kugeln auf Bandgeschwindigkeit und fängt seitlich einrollende', () => {
    for (const ball of BALLS) {
      const s = new Scene().add('f', 'foerderband', 0, 0, 0).add('k', ball, -0.24, 0.1, 0).roll('k', 2);
      s.run(4, () => s.pos('k').x > 0.24);
      expect(s.vel('k').x).toBeCloseTo(0.3, 1);
      const side = new Scene().add('f', 'foerderband', 0, 0, 0).add('k', ball, 0, 0.1, -0.05).roll('k', 0, 1.1);
      expect(side.run(3, () => side.pos('k').x > 0.24), ball).toBeGreaterThan(0);
      expect(side.pos('k').y).toBeGreaterThan(0.1);
    }
  });
  it('steht ohne Strom still und nimmt auch schlafende Dominos mit', () => {
    const s = new Scene().add('f', 'foerderband', 0, 0, 0, { dauer: false }).add('k', 'stahlkugel', 0.1, 0.1, 0).add('d', 'domino', -0.15, 0.1, 0);
    s.run(3);
    expect(s.pos('k').x).toBeCloseTo(0.1, 3);
    expect(s.state('f')['phase']).toBe(0);
    s.signal(true).run(1.5);
    expect(s.pos('d').x).toBeGreaterThan(0.15);
    expect(s.state('f')['phase']).toBeGreaterThan(0.3);
  });
  it('führt außermittige Kugeln zur Mitte, sodass sie in eine bündige Kurve passen', () => {
    for (const ball of ['murmel', 'stahlkugel']) for (const z of [-0.05, -0.03, 0.03, 0.05]) for (const yaw of [0, 90]) {
      const s = new Scene(yaw).add('f', 'foerderband', 0, 0, 0).add('kurve', 'kurve', 0.4, 0.05, 0, { richtung: 'links' }).add('k', ball, 0, 0.1, z);
      expect(s.run(5, () => s.pos('k').z < -0.15), `${ball} ${z}`).toBeGreaterThan(0);
    }
  });
  it('nimmt Kugeln aus einer angeschlossenen Schiene auf und gibt sie an die nächste weiter', () => {
    for (const ball of ['murmel', 'stahlkugel']) {
      const a = attach({ x: -0.55, y: 0.3, z: 0, yaw: 0 }, 'schiene');
      const f = attach(a.next, 'foerderband');
      const c = attach(f.next, 'schiene');
      const s = new Scene().add('k', ball, -0.45, 0.3, 0);
      for (const [id, q] of [['a', a.placement], ['f', f.placement], ['c', c.placement]] as const) s.add(id, q.part, q.x, q.y, q.z);
      expect(s.run(8, () => s.pos('k').x > c.next.x), ball).toBeGreaterThan(0);
    }
  });
  it('übergibt aufrecht an das nächste Band', () => {
    const s = new Scene().add('a', 'foerderband', -0.25, 0, 0).add('b', 'foerderband', 0.25, 0, 0).add('d', 'domino', -0.4, 0.1, 0);
    s.run(6, () => s.pos('d').x > 0.4);
    expect(s.pos('d').y).toBeCloseTo(0.16, 3);
  });
});

describe('toaster', () => {
  it('wirft 2 s nach einem kurzen Impuls alles gleich hoch', () => {
    for (const part of [...BALLS, '_wuerfel', 'domino']) for (const yaw of [0, 45, 270]) {
      const s = new Scene(yaw).add('t', 'toaster', 0, 0, 0).add('k', part, 0.05, 0.2, 0);
      s.run(0.5);
      const y0 = s.pos('k').y;
      s.signal(true).run(0.1);
      s.signal(false);
      const t = s.run(3, () => s.state('t')['popped'] === true);
      expect(t).toBeCloseTo(2.5, 1);
      let top = 0;
      s.run(0.6, () => ((top = Math.max(top, s.pos('k').y - y0)), false));
      expect(top, part).toBeCloseTo(0.495, 2);
      expect(s.count('launch', 't')).toBe(1);
    }
  });
  it('wurf: vorn trifft 0,6 m weiter auf den Tisch', () => {
    for (const ball of BALLS) for (const yaw of YAWS) {
      const s = new Scene(yaw).add('t', 'toaster', 0, 0, 0, { wurf: 'vorn' }).add('k', ball, 0, 0.2, 0).signal(true);
      s.run(2.3);
      s.run(2, () => s.pos('k').y < R[ball]! + 0.005);
      expect(s.pos('k').x).toBeCloseTo(0.6, 1);
    }
  });
});

describe('wecker', () => {
  it.each([2, 5, 10])('klingelt %s s nach einem Impuls und schaltet nur den Ausgangskanal, dauerhaft', (sekunden) => {
    const s = new Scene().add('w', 'wecker', 0, 0, 0, { sekunden, ausgang: 'gelb' }).add('l', 'lampe', 0.4, 0, 0, { channel: 'gelb' })
      .add('r', 'roboter', -0.4, 0, 0, { channel: 'gruen' });
    s.run(0.5);
    s.signal(true).run(0.1);
    s.signal(false).signal(true).signal(false);
    expect(s.state('w')['running']).toBe(true);
    const t = s.run(sekunden + 1, () => s.state('l')['on'] === true);
    expect(t).toBeCloseTo(sekunden + 0.5, 2);
    expect(s.state('w')).toMatchObject({ running: false, rest: 0, done: true, klingelt: true });
    s.run(4);
    expect(s.state('w')['klingelt']).toBe(false);
    expect(s.state('l')['on']).toBe(true);
    expect(s.state('r')['done']).toBe(false);
    expect([s.count('ring', 'w'), s.count('done', 'w')]).toEqual([1, 1]);
  });
  it('startet auch durch einen Stoß, und Ausgang = Eingang ist harmlos', () => {
    const s = new Scene().add('w', 'wecker', 0, 0, 0, { sekunden: 2, ausgang: 'rot' }).add('k', 'murmel', -0.3, 0, 0).roll('k', 0.5);
    expect(s.run(4, () => s.state('w')['done'] === true)).toBeGreaterThan(2);
    s.run(3);
    expect(s.count('ring', 'w')).toBe(1);
  });
});

describe('laser, spiegel, fotozelle', () => {
  it('bleibt über sechs Spiegel auf den Rasterlinien', () => {
    for (const yaw of YAWS) {
      const s = new Scene(yaw).add('l', 'laser', -1.1, 0, 0).add('1', 'spiegel', -0.5, 0, 0, {}, 135).add('2', 'spiegel', -0.5, 0, -0.45, {}, 315)
        .add('3', 'spiegel', 0.2, 0, -0.45, {}, 225).add('4', 'spiegel', 0.2, 0, 0.5, {}, 45).add('5', 'spiegel', 0.8, 0, 0.5, {}, 135)
        .add('6', 'spiegel', 0.8, 0, 0.1, {}, 315).add('f', 'fotozelle', 1.1, 0, 0.1);
      s.run(0.1);
      const want = [[-1, 0], [-0.5, 0], [-0.5, -0.45], [0.2, -0.45], [0.2, 0.5], [0.8, 0.5], [0.8, 0.1], [1.07, 0.1]];
      const path = s.w.lasers[0]!.path.map((p) => qRot(qYaw(-yaw), p));
      expect(path.length).toBe(want.length);
      want.forEach(([x, z], i) => expect(dist(path[i]!, v3(x, 0.095, z))).toBeLessThan(1e-5));
      expect(s.state('f')['on']).toBe(true);
    }
  });
  it('Strahl vor dem ersten Schritt: gleicher Weg wie danach, ohne Wirkung auf den Lauf', () => {
    for (const yaw of YAWS) {
      const scene = () => new Scene(yaw).add('l', 'laser', -0.8, 0, 0).add('1', 'spiegel', 0, 0, 0, {}, 135).add('b', 'ballon', 0, 0, -0.5)
        .add('g', 'murmel', -0.4, 0, 0).add('q', '_klotz', 0.4, 0, 0).add('aus', 'laser', -0.8, 0, 0.4, { dauer: false }).build();
      const [a, b] = [scene(), scene()];
      a.w.aimLasers();
      const path = a.w.lasers[0]!.path;
      expect(path.length).toBe(3);
      expect(a.w.lasers[1]!.path).toEqual([]);
      expect(a.w.drainEvents()).toEqual([]);
      b.run(1 / 240);
      b.w.lasers[0]!.path.forEach((p, i) => expect(dist(p, path[i]!)).toBeLessThan(1e-3));
      a.run(1);
      b.run(1 - 1 / 240);
      const poses = (w: SimWorld) => w.bodies.map((x) => (x.alive ? x.rb.translation() : null));
      expect(poses(a.w)).toEqual(poses(b.w));
    }
  });
  it('die Rückseite des Spiegels und die Seiten der Zelle sind blind', () => {
    const back = new Scene().add('l', 'laser', -0.6, 0, 0).add('s', 'spiegel', 0, 0, 0, {}, 0);
    back.run(0.1);
    expect(back.w.lasers[0]!.path.length).toBe(2);
    for (const yaw of [90, 180, 270]) {
      const s = new Scene().add('l', 'laser', -0.6, 0, 0).add('f', 'fotozelle', 0, 0, 0, {}, yaw);
      s.run(1);
      expect(s.state('f')['on']).toBe(false);
    }
  });
  it('was genau 10 cm hoch ist, blockt in jeder Drehung', () => {
    for (const yaw of YAWS) for (const part of ['_klotz', 'foerderband', 'gummiball', 'domino']) {
      const s = new Scene(yaw).add('l', 'laser', -0.6, 0, 0.05).add('f', 'fotozelle', 0.6, 0, 0.05).add('x', part, 0, 0, 0.05);
      s.run(0.5);
      expect(s.state('f')['on'], `${part} ${yaw}`).toBe(false);
    }
  });
  it('Lichtschranke: Durchgang schaltet für mindestens 0,2 s, Glas nicht', () => {
    const drop = (ball: string, y: number, yaw = 0) => {
      const s = new Scene(yaw).add('l', 'laser', -0.6, 0, 0).add('f', 'fotozelle', 0.6, 0, 0)
        .add('l2', 'laser', -0.6, 0, 0.3).add('s', 'fotozelle', 0.6, 0, 0.3, { channel: 'blau', bei: 'schatten' })
        .add('k', ball, 0, y, 0).add('k2', ball, 0, y, 0.3);
      let off = 0;
      let on = 0;
      s.run(3, () => {
        if (s.w.tick < 3) return false;
        if (!s.state('f')['on']) off++;
        if (s.state('s')['on']) on++;
        return false;
      });
      return [off / 240, on / 240];
    };
    for (const y of [0.3, 0.8, 1.4]) for (const yaw of [0, 45, 90]) for (const t of drop('stahlkugel', y, yaw)) expect(t).toBeGreaterThan(0.2);
    expect(drop('murmel', 0.5)).toEqual([0, 0]);
  });
  it('Strahl von Anfang an: Zelle sofort an, sonst nach 0,2 s; ohne Strahl meldet auch die mit dem Mond nichts', () => {
    const s = new Scene().add('m', 'magnet', 0, 0, 0.3, { ruhe: 'aus' }).add('k', 'stahlkugel', 0, 0.35, 0.3).add('l', 'laser', -0.6, 0, -0.2)
      .add('f', 'fotozelle', 0.6, 0, -0.2);
    s.run(1);
    expect(s.state('m')['haelt']).toBe(true);
    const late = new Scene().add('l', 'laser', -0.6, 0, 0, { dauer: false }).add('f', 'fotozelle', 0.6, 0, 0, { channel: 'blau' })
      .add('x', 'fotozelle', 0.6, 0, 0.2, { channel: 'gelb', bei: 'schatten' });
    late.run(1);
    late.signal(true);
    expect(late.run(1, () => late.state('f')['on'] === true)).toBeCloseTo(1.2, 1);
    expect(late.state('x')['on']).toBe(false);
    late.signal(false).run(0.1);
    expect(late.state('f')['on']).toBe(false);
  });
});

describe('drehspiegel', () => {
  /** Laser from -X onto the turntable at the origin. The plane first looks at the laser and to -Z (yaw 135). */
  const table = (yaw = 0) => new Scene(yaw).add('l', 'laser', -0.6, 0, 0).add('d', 'drehspiegel', 0, 0, 0, { channel: 'blau' }, 135);
  const ends = (s: Scene) => {
    const p = s.w.lasers[0]!.path;
    const e = qRot(qYaw(-s.yaw), p.at(-1)!);
    return [p.length, ...[e.x, e.z].map((v) => Math.round(v * 100) / 100 + 0)];
  };

  it('steht still wie ein Spiegel und dreht sich je Impuls um eine Vierteldrehung gegen den Uhrzeigersinn', () => {
    for (const yaw of YAWS) {
      const s = table(yaw).build();
      s.run(0.1);
      const seen = [ends(s)];
      for (let i = 1; i <= 4; i++) {
        s.signal(true, 'blau').run(0.45);
        expect(s.state('d')).toMatchObject({ dreht: true, stellung: i - 1 });
        s.signal(false, 'blau').run(0.1);
        expect(s.state('d')).toMatchObject({ dreht: false, stellung: i % 4, winkel: 90 * i, offen: 0 });
        seen.push(ends(s));
      }
      const left = 6 - 0.5;
      // To -Z, to +Z, twice against the blind back, and round again.
      expect(seen.map(([n]) => n)).toEqual([3, 3, 2, 2, 3]);
      expect(seen[0]).toEqual([3, 0, -left]);
      expect(seen[1]).toEqual([3, 0, left]);
      expect(seen[4]).toEqual(seen[0]);
      expect(s.count('trigger', 'd')).toBe(4);
      const path = s.w.lasers[0]!.path[2]!;
      expect(dist(path, qRot(qYaw(yaw), v3(0, 0.095, -left)))).toBeLessThan(2e-4);
    }
  });
  it('sagt beim Bauen voraus, wohin der Strahl nach der nächsten Vierteldrehung geht, und ändert dabei nichts', () => {
    const quarter = qYaw(90);
    const next = (s: Scene) => s.w.aimTurned(s.w.part('d').bodies.get('spiegel')!, quarter).map((p) => p.map((q) => qRot(qYaw(-s.yaw), q)));
    for (const yaw of YAWS) for (let turn = 0; turn < 360; turn += 45) for (const dauer of [true, false]) {
      const s = new Scene(yaw).add('l', 'laser', -0.6, 0, 0, { dauer }).add('d', 'drehspiegel', 0, 0, 0, { channel: 'blau' }, turn)
        .add('w', '_klotz', 0, 0, 0.5).build();
      s.w.aimLasers();
      const before = JSON.stringify([s.w.lasers[0]!.path, s.w.part('d').state, s.w.part('d').bodies.get('spiegel')!.rb.rotation()]);
      const seen = next(s);
      expect(JSON.stringify([s.w.lasers[0]!.path, s.w.part('d').state, s.w.part('d').bodies.get('spiegel')!.rb.rotation()])).toBe(before);
      // The real thing: let it turn, with the laser on.
      s.signal(true, 'blau').signal(true, 'rot').run(0.6);
      const path = s.w.lasers[0]!.path.map((p) => qRot(qYaw(-yaw), p));
      const label = `yaw ${yaw}, Spiegel ${turn}, dauer ${dauer}`;
      // Then edge-on: rounding decides whether the beam passes along the glass or comes back from its edge. Nothing to show.
      const edge = turn % 180 === 0;
      expect(seen.length, label).toBe(!edge && path.length > 2 ? 1 : 0);
      if (seen[0]) for (const i of [0, 1]) expect(dist(seen[0][i]!, path[i + 1]!), label).toBeLessThan(3e-4);
    }
    // The first piece only, up to the next mirror.
    const two = new Scene().add('l', 'laser', -0.6, 0, 0).add('l2', 'laser', 0.6, 0, -0.5, {}, 180).add('s', 'spiegel', 0, 0, -0.5, {}, -45)
      .add('d', 'drehspiegel', 0, 0, 0, {}, 135).add('e', 'spiegel', 0, 0, 0.4, {}, 45).build();
    const pieces = next(two);
    expect(pieces.map((p) => p.map((q) => [q.x, q.z].map((v) => Math.round(v * 100) / 100 + 0)))).toEqual([[[0, 0], [0, 0.4]]]);
    // Level 52: both hang on one circuit and turn together. Alone, the second one never sees the light.
    const pair = new Scene().add('l', 'laser', -1, 0, 0.35, { dauer: false }).add('a', 'drehspiegel', 0, 0, 0.35, {}, 45)
      .add('b', 'drehspiegel', 0, 0, -0.05, {}, 225).add('f', 'fotozelle', 0.55, 0, -0.05, { channel: 'gelb' }).build();
    const [a, b] = ['a', 'b'].map((id) => pair.w.part(id).bodies.get('spiegel')!);
    expect(pair.w.aimTurned(b!, quarter)).toEqual([]);
    const [piece] = pair.w.aimTurned(b!, quarter, [a!]);
    expect(piece!.map((q) => [q.x, q.z].map((v) => Math.round(v * 100) / 100 + 0))).toEqual([[0, -0.05], [0.52, -0.05]]);
  });
  it('merkt sich Impulse, die während der Drehung kommen, und führt sie nacheinander aus', () => {
    const s = table().build();
    for (let i = 0; i < 3; i++) s.signal(true, 'blau').run(0.05), s.signal(false, 'blau').run(0.05);
    expect(s.state('d')['offen']).toBe(2);
    s.run(1.15);
    expect(s.state('d')).toMatchObject({ dreht: true, stellung: 2 });
    s.run(1);
    expect(s.state('d')).toMatchObject({ dreht: false, stellung: 3, winkel: 270 });
  });
  it('ein Stoß zählt einmal, auch wenn die Kugel liegen bleibt; war sie weg, zählt sie wieder', () => {
    for (const yaw of YAWS) for (const ball of BALLS) {
      const s = new Scene(yaw).add('d', 'drehspiegel', 0, 0, 0).add('k', ball, -0.35, 0, 0);
      s.roll('k', 0.6).run(4);
      expect([ball, yaw, s.count('trigger', 'd')]).toEqual([ball, yaw, 1]);
      s.rb('k').setTranslation(qRot(qYaw(yaw), v3(-0.5, R[ball]!, 0)), true);
      s.roll('k', 0.6).run(2);
      expect([ball, yaw, s.count('trigger', 'd')]).toEqual([ball, yaw, 2]);
    }
    const soft = new Scene().add('d', 'drehspiegel', 0, 0, 0).add('k', 'murmel', -0.16, 0, 0);
    soft.roll('k', 0.06).run(2);
    expect(soft.count('trigger', 'd')).toBe(0);
  });
  it('ein Domino stößt ihn aus jeder Richtung einmal an und lehnt danach außerhalb des Spiegelkreises', () => {
    for (const yaw of YAWS) for (const x of [0.15, 0.2]) for (const turn of [0, 45]) {
      const s = new Scene(yaw).add('d', 'drehspiegel', 0, 0, 0, {}, turn).add('r', 'dominoreihe', -x - 0.12, 0, 0).build();
      const row = s.w.part('r').bodies;
      const first = row.get('stein1')!.rb;
      first.applyImpulseAtPoint(qRot(qYaw(yaw), v3(0.02, 0, 0)), { ...first.translation(), y: 0.11 }, true);
      let nearest = 1;
      s.run(3, () => {
        const b = row.get('stein5')!.rb;
        for (const cx of [-1, 1]) for (const cz of [-1, 0, 1]) {
          const p = b.translation();
          const q = qRot(b.rotation(), v3(cx * 0.009, 0.06, cz * 0.03));
          if (p.y + q.y > 0.08) nearest = Math.min(nearest, Math.hypot(p.x + q.x, p.z + q.z));
        }
        return false;
      });
      expect([yaw, x, turn, s.count('trigger', 'd')]).toEqual([yaw, x, turn, 1]);
      expect(nearest).toBeGreaterThan(0.08);
    }
  });
  it('der Strahl überstreicht alles dazwischen: Ballon platzt, Faden reißt, Docht und Seil brennen, die Zelle schweigt', () => {
    for (const yaw of YAWS) {
      // The beam goes from -Z past the laser to +Z, so everything within reach stands on the laser's side.
      const s = table(yaw).add('b', 'ballon', -0.5, -0.24, -0.5).add('t', 'ballon', -0.7, 0, -0.25).add('k', 'kerze', -0.95, 0, 0.55, { an: false })
        .add('g', 'haengegewicht', -0.35, 0, 0.5, {}, 90).add('f', 'fotozelle', -0.25, 0, -0.6, { channel: 'rot' }, 112.5)
        .add('b2', 'ballon', 0.5, -0.24, 0.3).build();
      const hit = () => [s.state('b')['popped'], s.state('t')['frei'], s.state('k')['lit'], s.state('g')['brennt']];
      s.run(0.3);
      expect(hit()).toEqual([false, false, false, false]);
      s.signal(true, 'blau').run(0.55);
      expect(hit(), `yaw ${yaw}`).toEqual([true, true, true, true]);
      expect(s.state('b2')['popped']).toBe(false);
      expect(s.count('click', 'f')).toBe(0);
    }
  });
});

describe('hoerrohr', () => {
  /** Seconds during which it drives its channel, and how often it switched on. */
  const listen = (s: Scene, seconds: number) => {
    let [on, times, before, jump, level] = [0, 0, false, 0, 0];
    s.run(seconds, () => {
      const { on: now, pegel } = s.state('h') as { on: boolean; pegel: number };
      if (now) on++;
      if (now && !before) times++;
      before = now;
      jump = Math.max(jump, Math.abs(pegel - level));
      level = pegel;
      expect(s.w.isOn('gelb')).toBe(now);
      return false;
    });
    expect(jump).toBeLessThan(0.2);
    return [Math.round((on / 240) * 10) / 10, times];
  };
  const ear = (yaw: number, weite: number) => new Scene(yaw).add('h', 'hoerrohr', 0, 0, 0, { channel: 'gelb', weite });

  it('hört jeden Krach bis genau zur Weite, durch Wände und in jeder Drehung', () => {
    for (const yaw of YAWS) for (const [weite, x] of [[0.3, 0.3], [0.6, 0.6], [1, 1]] as const) for (const far of [0, 0.05]) {
      const s = ear(yaw, weite).add('g', 'glocke', x + far, 0, 0).add('w', '_klotz', x / 2, 0, 0).add('k', 'murmel', x + far, 0.3, 0);
      const [on, times] = listen(s, 0.6);
      expect([on! > 0, times]).toEqual(far ? [false, 0] : [true, 1]);
    }
  });
  it('kurzer Krach gibt einen kurzen Impuls, langer hält an', () => {
    const bang = (part: string, params: Params, start: (s: Scene) => void, seconds = 4) => {
      const s = ear(0, 0.6).add('x', part, 0.4, 0, 0, params).build();
      start(s);
      return listen(s, seconds);
    };
    const light = (s: Scene) => s.w.ignitables.find((g) => g.part.id === 'x')!.onIgnite();
    expect(bang('knallfrosch', {}, light)).toEqual([0.5, 1]);
    expect(bang('kanone', {}, light)).toEqual([0.5, 1]);
    expect(bang('ballon', {}, (s) => s.w.poppables[0]!.onPop())).toEqual([0.5, 1]);
    expect(bang('wecker', { sekunden: 2 }, (s) => s.signal(true), 6)).toEqual([3, 1]);
    const [on, times] = bang('grammophon', {}, (s) => s.signal(true).signal(false), 5);
    expect([on! > 4.8, times]).toEqual([true, 1]);
    // Neither rolling balls nor a robot that wakes up count.
    expect(bang('roboter', {}, (s) => s.signal(true))).toEqual([0, 0]);
  });
});

describe('paternoster', () => {
  const SMALL = ['murmel', 'stahlkugel'];
  it('Kabinen laufen gleichmäßig im Kreis und bleiben im Schacht', () => {
    let [far, near, before] = [0, 1, cabinAt(0)];
    for (let w = 0.0005; w < 3; w += 0.0005) {
      const c = cabinAt(w);
      const step = Math.hypot(c.y - before.y, c.z - before.z) / 0.0005;
      far = Math.max(far, step);
      near = Math.min(near, step);
      before = c;
      expect(c.y >= 0.0029 && c.y <= 0.5001 && c.z <= 0.0001 && c.z >= -0.1001).toBe(true);
    }
    expect(far).toBeLessThan(1.03);
    expect(near).toBeGreaterThan(0.97);
  });
  it('hebt Murmel und Stahlkugel aus jeder Richtung und mit jedem Tempo auf Bahnhöhe', () => {
    for (const yaw of YAWS) for (const ball of SMALL) for (const v of [0.05, 0.4, 1.2, 2.5]) {
      const s = new Scene(yaw).add('p', 'paternoster', 0, 0, 0).add('k', ball, -0.4, 0, 0).add('r', 'schiene', 0.25, 0.45, 0);
      s.roll('k', v);
      let highest = 0;
      let off = 0;
      let last = s.pos('k');
      const t = s.run(12, () => {
        const q = s.pos('k');
        // Never jumps, never hurries.
        expect(dist(q, last) * 240).toBeLessThan(v + 0.7);
        last = q;
        highest = Math.max(highest, q.y);
        if (Math.abs(q.z) > off && q.x > -0.1) off = Math.abs(q.z);
        return q.x > 0.3;
      });
      expect([yaw, ball, v, t > 0]).toEqual([yaw, ball, v, true]);
      expect(t).toBeLessThan(5 + 0.3 / v);
      expect(highest).toBeLessThan(0.5 + R[ball]! + 0.006);
      expect(off).toBeLessThan(0.012);
      expect(s.state('p')).toMatchObject({ oben: 1, kugeln: 0 });
      expect([s.count('custom', 'p')]).toEqual([2]);
      s.w.free();
    }
  });
  it('nimmt mehrere Kugeln nacheinander mit, eine je Kabine', () => {
    // On a slope the queue moves up by itself.
    const s = new Scene().add('p', 'paternoster', 0, 0, 0).add('r1', 'schiene', -0.3, 0, 0).add('r2', 'schiene', -0.6, 0.05, 0);
    for (let i = 0; i < 6; i++) s.add(`k${i}`, SMALL[i % 2]!, -0.2 - 0.1 * i, i < 3 ? 0.05 : 0.1, 0);
    let most = 0;
    const seen: number[] = [];
    s.run(12, () => {
      most = Math.max(most, s.state('p')['kugeln'] as number);
      const n = s.state('p')['oben'] as number;
      if (n > seen.length) seen.push(s.w.time);
      return n === 6;
    });
    expect(seen.length).toBe(6);
    seen.slice(1).forEach((t, i) => expect(t - seen[i]!).toBeGreaterThan(0.8));
    expect(seen[5]! - seen[0]!).toBeLessThan(5.6);
    expect(most).toBeGreaterThan(2);
  });
  it('steht ohne Strom samt Kugel still und fährt mit Strom weiter', () => {
    const s = new Scene().add('p', 'paternoster', 0, 0, 0, { dauer: false }).add('k', 'stahlkugel', -0.1, 0, 0);
    s.run(2);
    expect(s.pos('k').y).toBeCloseTo(0.035, 2);
    s.signal(true).run(2.2);
    s.signal(false).run(0.6);
    const { y } = s.pos('k');
    expect(y).toBeGreaterThan(0.1);
    s.run(2);
    expect(s.pos('k').y).toBeCloseTo(y, 4);
    expect(s.run(4, () => s.signal(true).pos('k').x > 0.1)).toBeGreaterThan(0);
  });
  it('ist oben kein Platz, fährt die Kugel noch eine Runde', () => {
    const s = new Scene().add('p', 'paternoster', 0, 0, 0).add('x', '_klotz', 0.15, 0.5, 0).add('r', 'schiene', -0.3, 0, 0)
      .add('a', 'stahlkugel', -0.09, 0, 0).add('b', 'murmel', -0.2, 0.05, 0).add('c', 'stahlkugel', -0.3, 0.05, 0);
    let fastest = 0;
    s.run(14, () => {
      for (const k of ['a', 'b', 'c']) fastest = Math.max(fastest, Math.hypot(...Object.values(s.vel(k))));
      return false;
    });
    expect(fastest).toBeLessThan(1);
    expect(s.state('p')).toMatchObject({ oben: 1, kugeln: 2 });
    expect(s.pos('a').y).toBeCloseTo(0.534, 2);
  });
  it('was zu groß ist, bleibt unten', () => {
    for (const ball of ['gummiball', 'bowlingkugel']) {
      const s = new Scene().add('p', 'paternoster', 0, 0, 0).add('k', ball, -0.4, 0, 0).roll('k', 0.8);
      s.run(6);
      expect(s.pos('k').y).toBeLessThan(0.15);
      expect(s.pos('k').x).toBeLessThan(-0.05);
    }
  });
});

describe('relais', () => {
  const relay = (art: string, params: Params = {}) => new Scene().add('r', 'relais', 0, 0, 0, { art, ...params });
  it('und: an, solange beide Eingänge an sind', () => {
    const s = relay('und').build();
    const seen: boolean[] = [];
    const step = () => (s.run(0.1), seen.push(s.w.isOn('gelb')));
    step();
    s.signal(true, 'rot'), step();
    s.signal(true, 'blau'), step();
    s.signal(false, 'rot'), step();
    s.signal(true, 'rot'), step();
    s.signal(false, 'blau'), step();
    expect(seen).toEqual([false, false, true, false, true, false]);
    expect(s.count('click', 'r')).toBe(4);
  });
  it('nicht: von Anfang an an, ohne Klicken; aus, solange der Eingang an ist; der zweite zählt nicht', () => {
    const s = relay('nicht').build();
    expect(s.run(0.1, () => s.w.isOn('gelb'))).toBeLessThan(0.02);
    s.signal(true, 'blau').run(0.2);
    expect([s.w.isOn('gelb'), s.count('click', 'r')]).toEqual([true, 0]);
    s.signal(true, 'rot').run(0.1);
    expect([s.w.isOn('gelb'), s.state('r')['on'], s.count('click', 'r')]).toEqual([false, false, 1]);
    s.signal(false, 'rot').run(0.1);
    expect([s.w.isOn('gelb'), s.count('click', 'r')]).toEqual([true, 2]);
  });
  it('kein falscher Impuls beim Start: Fotozelle davor, Kette aus Relais, jede Reihenfolge', () => {
    const list: Placement[] = [
      { id: 'l', part: 'laser', x: -0.6, y: 0, z: 0, yaw: 0, params: {} }, { id: 'f', part: 'fotozelle', x: 0.6, y: 0, z: 0, yaw: 0, params: { channel: 'rot' } },
      { id: 'n', part: 'relais', x: 0, y: 0, z: 0.3, yaw: 0, params: { art: 'nicht', a: 'rot', ausgang: 'blau' } },
      { id: 'n2', part: 'relais', x: 0.2, y: 0, z: 0.3, yaw: 0, params: { art: 'nicht', a: 'blau', ausgang: 'gruen' } },
      { id: 'n3', part: 'relais', x: 0.4, y: 0, z: 0.3, yaw: 0, params: { art: 'nicht', a: 'gruen', ausgang: 'gelb' } },
      { id: 'w', part: 'wecker', x: 0, y: 0, z: -0.4, yaw: 0, params: { channel: 'blau', ausgang: 'blau' } },
      { id: 'd', part: 'drehspiegel', x: 0.4, y: 0, z: -0.4, yaw: 0, params: { channel: 'gelb' } },
    ];
    for (let i = 0; i < list.length; i++) {
      const w = new SimWorld([...list.slice(i), ...list.slice(0, i)]);
      const events: SimEvent[] = [];
      for (let t = 0; t < 120; t++) {
        w.step();
        events.push(...w.drainEvents());
      }
      expect([w.isOn('blau'), w.isOn('gruen'), w.isOn('gelb')]).toEqual([false, true, false]);
      expect([w.part('w').state['running'], w.part('d').state['winkel']]).toEqual([false, 0]);
      expect(events.filter((e) => e.type === 'click' && e.partType === 'relais')).toEqual([]);
    }
  });
  it('schaltet es sich selbst ab, summt es nur', () => {
    const s = relay('nicht', { a: 'gelb' });
    s.run(2);
    expect(s.count('click', 'r')).toBeGreaterThan(10);
    expect(s.count('click', 'r')).toBeLessThan(45);
  });
});

describe('Ziele', () => {
  it('lampe leuchtet nur mit Strom, bleibt aber geschafft', () => {
    const s = new Scene().add('l', 'lampe', 0, 0, 0).signal(true);
    s.run(0.1);
    expect(s.state('l')).toMatchObject({ on: true, done: true });
    s.signal(false).run(0.1);
    expect(s.state('l')).toMatchObject({ on: false, done: true });
    expect(s.count('done')).toBe(1);
  });
  it('roboter wacht durch Strom oder Stoß auf, grammophon spielt nach einem Impuls weiter', () => {
    const s = new Scene().add('r', 'roboter', 0, 0, 0).add('g', 'grammophon', 0.5, 0, 0).add('r2', 'roboter', -0.5, 0, 0, { channel: 'blau' })
      .add('k', 'murmel', -0.8, 0, 0).roll('k', 0.3);
    s.run(0.2);
    expect([s.state('r')['done'], s.state('g')['done'], s.state('r2')['done']]).toEqual([false, false, false]);
    s.signal(true).run(0.1);
    s.signal(false).run(2);
    expect([s.state('r')['done'], s.state('g')['done'], s.state('r2')['done']]).toEqual([true, true, true]);
    const p = s.state('g')['phase'] as number;
    s.run(1);
    expect((s.state('g')['phase'] as number) - p).toBeCloseTo(1.3, 2);
    expect(s.count('done')).toBe(3);
  });
});

describe('Kettenreaktion über die ganze Familie', () => {
  it('Kugel → Schalter → Toaster → Lichtschranke → Magnet → Druckplatte → Wecker → Lampe', () => {
    for (const yaw of [0, 180]) {
      const s = new Scene(yaw)
        .add('k', 'murmel', -1, 0, 0).add('s', 'schalter', -0.8, 0, 0).add('t', 'toaster', -0.4, 0, 0)
        .add('w', '_wuerfel', -0.4, 0.2, 0)
        .add('p1', '_klotz', -0.4, 0, 0.4).add('p2', '_klotz', -0.4, 0.1, 0.4).add('p3', '_klotz', -0.4, 0.2, 0.4)
        .add('l', 'laser', -0.4, 0.3, 0.4, {}, 90).add('q1', '_klotz', -0.4, 0, -0.4).add('q2', '_klotz', -0.4, 0.1, -0.4)
        .add('q3', '_klotz', -0.4, 0.2, -0.4).add('f', 'fotozelle', -0.4, 0.3, -0.4, { channel: 'blau', bei: 'schatten' }, 90)
        .add('m', 'magnet', 0.3, 0, 0, { channel: 'blau' }).add('e', 'stahlkugel', 0.3, 0.35, 0)
        .add('d', 'druckplatte', 0.3, 0, 0, { channel: 'gruen', gewicht: 1 })
        .add('c', 'wecker', 0.7, 0, 0.3, { channel: 'gruen', ausgang: 'gelb', sekunden: 2 }).add('z', 'lampe', 0.9, 0, 0, { channel: 'gelb' })
        .roll('k', 0.6);
      const t = s.run(10, () => s.state('z')['done'] === true);
      expect(t, `yaw ${yaw}`).toBeGreaterThan(4);
      expect(t).toBeLessThan(6);
    }
  });
  it('die Bauteile lassen sich dicht an dicht im Raster aufstellen', () => {
    const p = (id: string, part: string, x: number, y = 0, z = 0): Placement => ({ id, part, x, y, z, yaw: 0 });
    const near: [Placement, Placement][] = [
      [p('a', 'domino', -0.1), p('b', 'schalter', 0)],
      [p('a', 'foerderband', 0), p('b', 'foerderband', 0.5)],
      [p('a', 'foerderband', 0), p('b', 'domino', 0.2, 0.1)],
      [p('a', 'toaster', 0), p('b', 'stahlkugel', 0.05, 0.2)],
      [p('a', 'magnet', 0), p('b', 'foerderband', 0, 0.2)],
      [p('a', 'magnet', 0), p('b', 'korb', 0)],
      [p('a', 'magnet', 0), p('b', 'trichter', 0)],
      [p('a', 'magnet', 0), p('b', 'stahlkugel', 0, 0.3)],
      [p('a', 'laser', 0), p('b', 'spiegel', 0.15)],
    ];
    for (const [a, b] of near) expect(checkPlacement(b, [a]).filter((x) => x !== 'schwebt'), `${a.part}+${b.part}`).toEqual([]);
  });
});
