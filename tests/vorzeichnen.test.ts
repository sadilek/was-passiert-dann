import * as THREE from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => vi.stubGlobal('location', { hash: '', search: '', href: 'http://localhost/' }));
const { exposed, together } = await import('../src/render/engine-shaders.ts');

/** To have their shaders compiled, hidden things are made visible for a moment. None of them may stay so. */
describe('Vorzeichnen', () => {
  const setup = (): { effects: THREE.Object3D; wave: THREE.Mesh; part: THREE.Object3D } => {
    const [effects, wave, part] = [new THREE.Group(), new THREE.Mesh(), new THREE.Group()];
    wave.visible = false;
    effects.add(wave);
    return { effects, wave, part };
  };

  it('zeigt Verstecktes nur, solange übersetzt wird', () => {
    const { effects, wave } = setup();
    wave.frustumCulled = true;
    exposed(effects, true, () => expect([wave.visible, wave.frustumCulled]).toEqual([true, false]));
    expect([effects.visible, wave.visible, wave.frustumCulled]).toEqual([true, false, true]);
  });

  it('auch wenn mehrere Teile dieselben Effekte mitbringen', () => {
    const { effects, wave, part } = setup();
    const twice = new THREE.Object3D();
    twice.children = [effects, part, effects, effects];
    exposed(twice, true, () => expect(wave.visible).toBe(true));
    expect(wave.visible).toBe(false);
    expect(together([effects, part, effects]).children).toEqual([effects, part]);
  });

  it('auch wenn das Übersetzen scheitert', () => {
    const { effects, wave } = setup();
    expect(() => exposed(effects, true, () => { throw new Error('verloren'); })).toThrow('verloren');
    expect(wave.visible).toBe(false);
  });
});
