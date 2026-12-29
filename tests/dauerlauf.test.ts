import * as THREE from 'three/webgpu';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Session } from '../src/game/session.ts';
import { LEVELS } from '../src/levels/index.ts';
import { discard, keepShapes } from '../src/render/engine-device.ts';
import { Guard, STATE } from '../src/render/engine-guard.ts';
import { initPhysics } from '../src/sim/index.ts';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

beforeAll(() => initPhysics());
afterEach(() => vi.restoreAllMocks());

/** Draws like three: counts the depth and sets nothing back if something throws. An object may draw a scene of its own. */
function maler() {
  const gemalt: string[] = [];
  const r: N = {
    _callDepth: -1, _currentSourceMaterial: null, _renderTarget: null, info: { _calls: [], _createResource() {} }, lighting: { _cache: [], finishRender() { this._cache.pop(); } }, _nodes: { nodeFrame: { renderId: 0 } },
    _renderScene(scene: N) {
      this._callDepth++;
      this.info._calls.push(scene.name);
      this.lighting._cache.push(scene);
      if (scene.kaputt) throw new Error('Szene');
      for (const o of scene.dinge) this.renderObject(o, scene, null, null, o.material);
      this.lighting._cache.pop();
      this.info._calls.pop();
      this._callDepth--;
    },
    renderObject(o: N, _s: N, _c: N, _g: N, m: N) {
      m.side = 2;
      if (o.innen) this._renderScene(o.innen);
      if (o.kaputt) throw new Error('Ding');
      m.side = 0;
      gemalt.push(o.name);
    },
  };
  return { r, gemalt, guard: new Guard(r) };
}
const ding = (name: string, mehr = {}) => ({ name, material: { side: 0 }, ...mehr });
const bild = (name: string, dinge: N[], mehr = {}): N => ({ name, dinge, overrideMaterial: null, ...mehr });

describe('Ein Fehler beim Zeichnen', () => {
  it('kennt noch alles, was three beim Zeichnen verstellt', () => {
    const r: N = new THREE.WebGPURenderer({ canvas: { style: {}, setAttribute() {}, addEventListener() {} } as never });
    expect(STATE.filter((k) => !(k in r))).toEqual([]);
    expect([typeof r._renderScene, typeof r.renderObject, typeof r.lighting.finishRender]).toEqual(['function', 'function', 'function']);
  });

  it('lässt nur das kaputte Ding weg, auch in einem Bild im Bild, und die Tiefe steigt nicht', () => {
    const laut = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { r, gemalt, guard } = maler();
    const schlecht = ding('schlecht', { kaputt: true });
    const szene = bild('aussen', [ding('a'), ding('spiegel', { innen: bild('innen', [ding('b'), schlecht, ding('c')]) }), schlecht, ding('d')]);
    for (let i = 0; i < 100; i++) guard.try(szene, () => r._renderScene(szene));
    expect(gemalt.slice(0, 5)).toEqual(['a', 'b', 'c', 'spiegel', 'd']);
    expect(gemalt).toHaveLength(500);
    expect([r._callDepth, r.info._calls.length, r.lighting._cache.length, schlecht.material.side]).toEqual([-1, 0, 0, 0]);
    expect(laut).toHaveBeenCalledTimes(1);
  });

  it('stellt alles zurück, wenn ein ganzes Bild ausfällt', () => {
    const laut = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { r, gemalt, guard } = maler();
    const szene = bild('aussen', [ding('a')], { kaputt: true });
    for (let i = 0; i < 100; i++) guard.try(szene, () => r._renderScene(szene));
    expect([r._callDepth, r.info._calls.length, r.lighting._cache.length]).toEqual([-1, 0, 0]);
    expect(laut).toHaveBeenCalledTimes(1);
    szene.kaputt = false;
    guard.try(szene, () => r._renderScene(szene));
    expect(gemalt).toEqual(['a']);
  });
});

describe('Aufräumen', () => {
  it('merkt sich zu einem Puffer nicht das Bild, für das er angelegt wurde', () => {
    const r: N = new THREE.WebGPURenderer({ canvas: { style: {}, setAttribute() {}, addEventListener() {} } as never }), { info } = r;
    new Guard(r);
    info._calls.push({ scene: 'ein ganzer Raum' });
    info.createUniformBuffer({ name: 'puffer', byteLength: 16 });
    expect([...info.resources].map((x: N) => [x.type, x.creator])).toEqual([['uniformBuffers', null]]);
    expect(info._calls).toHaveLength(1);
  });

  it('vergisst auch, was eine Ansicht selbst aus der Szene nimmt, aber nicht, was allen gehört', () => {
    const scene = new THREE.Scene(), gruppe = new THREE.Group(), seil = new THREE.Mesh(), rauch = new THREE.Mesh();
    scene.add(gruppe.add(seil), rauch);
    const weg: string[] = [];
    seil.addEventListener('dispose' as never, () => weg.push('seil'));
    rauch.addEventListener('dispose' as never, () => weg.push('rauch'));
    discard({
      objects: () => [gruppe, rauch],
      dispose() {
        seil.removeFromParent();
        gruppe.removeFromParent();
      },
    });
    expect(weg).toEqual(['seil']);
  });

  it('gibt die Formen frei, die eine Ansicht selbst gebaut hat, aber nicht die der Modelle', () => {
    const scene = new THREE.Scene(), modell = new THREE.Mesh(), scheibe = new THREE.Mesh(new THREE.BufferGeometry());
    scene.add(modell.add(scheibe));
    keepShapes(modell.geometry);
    const weg: string[] = [];
    modell.geometry.addEventListener('dispose', () => weg.push('modell'));
    scheibe.geometry.addEventListener('dispose', () => weg.push('scheibe'));
    discard({ objects: () => [modell], dispose: () => void modell.removeFromParent() });
    expect(weg).toEqual(['scheibe']);
  });

  it('gibt die Physikwelten früherer Durchgänge frei, bis auf die letzte', () => {
    const s = new Session();
    s.load(LEVELS.find((l) => l.n === 1)!);
    const frei: number[] = [];
    for (let i = 0; i < 6; i++) {
      const { world } = s, { free } = world;
      world.free = () => {
        frei.push(i);
        free.call(world);
      };
      s.start();
      s.reset();
    }
    s.release();
    const danach = frei.length;
    expect(frei).toEqual([...frei.keys()]); // the oldest first, each of them once
    expect(danach).toBeGreaterThanOrEqual(5);
    s.release();
    expect(frei).toHaveLength(danach);
  });
});
