import * as THREE from 'three/webgpu';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LightPool } from '../src/render/engine-lights.ts';
import { T } from '../src/render/engine-tsl.ts';
import type { ViewContext } from '../src/render/view.ts';
import { vfx } from '../src/render/vfx/index.ts';

// Parts of the renderer look at the address of the page while they are being loaded.
vi.hoisted(() => vi.stubGlobal('location', { hash: '', search: '', href: 'http://localhost/' }));

/** The effects belong to the scene, not to a view: they have to notice by themselves that nobody looks after them. */
describe('Effektspeicher nach einem Levelwechsel', () => {
  vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture());
  const at = { x: 0, y: 0.3, z: 0 };
  let now = 0;
  let scene: THREE.Scene;
  let ctx: ViewContext;
  beforeEach(() => {
    now = 0;
    scene = new THREE.Scene();
    ctx = {
      scene, now: () => now, time: T.uniform(0), lights: new LightPool(4), shake: () => {}, preview: false, detail: () => 1, loadModel: async () => null,
    };
  });
  /** One frame as in Engine.render(): the views first, then the matrices of the whole scene. */
  const frame = (views?: () => void): void => {
    now += 1 / 60;
    views?.();
    scene.updateMatrixWorld();
  };
  const seen = (): string[] => {
    const out: string[] = [];
    vfx(ctx).root.traverse((o) => { if (o !== vfx(ctx).root && o.visible) out.push(o.name); });
    return out;
  };

  it('eine gelöschte Flamme verschwindet sofort, auch bei stehender Zeit', () => {
    const fx = vfx(ctx);
    const [a, b] = [fx.flame({ height: 0.04 }), fx.flame({ height: 0.04 })];
    a.strength = b.strength = 1;
    frame(() => fx.tick(1 / 60));
    expect(seen()).toEqual(['Flammen']);
    a.release();
    expect(seen()).toEqual(['Flammen']);
    b.release();
    expect(seen()).toEqual([]);
  });

  it('Rauch, Funken, Fetzen, Druckwelle, Brandfleck und Strahl bleiben nicht stehen', () => {
    const fx = vfx(ctx);
    const jet = fx.exhaust();
    const fuse = fx.fuse();
    const run = (): void => {
      fx.enter(world);
      jet.power = 1;
      fuse.on = true;
      fx.tick(1 / 60);
    };
    const world = {};
    frame(run);
    fx.explosion({ x: 0, y: 0.03, z: 0 });
    fx.pop(at, 0.11, '#C8372D');
    fx.confetti(at);
    for (let i = 0; i < 4; i++) frame(run);
    expect(seen().length).toBeGreaterThan(7);
    // the views are gone, the new level has none with effects
    jet.release();
    fuse.release();
    frame();
    // smoke and sparks have no size any more; they are taken out of the scene when their time is up
    expect(seen().filter((n) => !['Rauch', 'Funken'].includes(n))).toEqual([]);
    for (let i = 0; i < 60 * 6; i++) frame();
    expect(seen()).toEqual([]);
  });

  it('auch ein neues Level mit Effekten beginnt mit leerem Tisch', () => {
    const fx = vfx(ctx);
    const [first, second] = [{}, {}];
    frame(() => { fx.enter(first); fx.tick(1 / 60); });
    fx.confetti(at);
    frame(() => { fx.enter(first); fx.tick(1 / 60); });
    expect(seen()).toContain('Fetzen konfetti');
    frame(() => { fx.enter(second); fx.tick(1 / 60); });
    expect(seen()).toEqual([]);
  });

  it('beim Zurücksetzen stoßen Triebwerk und Lunte keine letzte Wolke mehr aus', () => {
    const fx = vfx(ctx);
    const [jet, fuse] = [fx.exhaust(), fx.fuse()];
    // like a view: it says what burns only after the effects have had their turn
    const update = (world: object, on: boolean): void => {
      fx.enter(world);
      fx.tick(1 / 60);
      jet.power = on ? 1 : 0;
      fuse.on = on;
      jet.position.set(0, on ? 3 : 0.1, 0);
    };
    const [run, next] = [{}, {}];
    for (let i = 0; i < 30; i++) frame(() => update(run, true));
    expect(seen()).toEqual(expect.arrayContaining(['Rauch', 'Funken']));
    frame(() => update(next, false));
    expect(seen().filter((n) => n !== 'Flammen')).toEqual([]); // the fuse's flame goes out softly
    for (let i = 0; i < 60; i++) frame(() => update(next, false));
    expect(seen()).toEqual([]);
  });

  it('Konfetti fliegt weiter, wenn kein Teil im Level Effekte hat', () => {
    const fx = vfx(ctx);
    for (let i = 0; i < 5; i++) frame();
    fx.confetti(at);
    const mesh = fx.root.getObjectByName('Fetzen konfetti') as THREE.InstancedMesh;
    frame();
    frame();
    const before = mesh.instanceMatrix.array.slice(0, 16 * 50);
    for (let i = 0; i < 10; i++) frame();
    expect(mesh.visible).toBe(true);
    expect([...mesh.instanceMatrix.array.slice(0, 16 * 50)]).not.toEqual([...before]);
  });
});
