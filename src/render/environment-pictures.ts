import * as THREE from 'three/webgpu';
import { datei } from '../game/geraet.ts';
import { bildfassung } from '../game/variante.ts';
import { freeAfterUpload } from './engine-device.ts';
import { T } from './engine-tsl.ts';
import type { N } from './engine-tsl.ts';

const FADE = 0.7;

type Material = THREE.MeshStandardNodeMaterial & { plusMap: THREE.Texture; _plusMix: number };
interface Picture { id: string; material: Material; loaded: Promise<boolean> | null; ready: boolean }

/** The same for all pictures, or each of them would need its own shader. */
const COLOR: N = (() => {
  const own = T.materialReference('map', 'texture');
  const c = T.mix(own.rgb, T.materialReference('plusMap', 'texture').rgb, T.materialReference('_plusMix', 'float'));
  return T.vec4(c.mul(T.materialReference('color', 'color')), own.a);
})();

/**
 * Pictures on the walls that exist in both sets of media (docs/VARIANTEN.md): 'pur' shows the texture from the room file,
 * 'plus' public/illustrationen/plus/wand/<id>.webp, which the game uses. Environment.load() waits for fetch(true), so the
 * right picture hangs there from the first frame. Both sit in the same material, or the two would need shaders of their own.
 */
export class WallPictures {
  private pictures: Picture[] = [];
  private textures: THREE.Texture[] = [];

  /** Makes a material switchable. Every picture needs its own material. */
  add(id: string, m: THREE.MeshStandardNodeMaterial, anisotropy: number): void {
    const own = m.map;
    if (!own) {
      console.warn(`[render] Wandbild „${id}“ hat keine Textur`);
      return;
    }
    // Needs an identity of its own: nodes with the same texture share one binding.
    const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    blank.colorSpace = THREE.SRGBColorSpace;
    for (const k of ['wrapS', 'wrapT', 'rotation', 'channel'] as const) (blank as unknown as Record<string, unknown>)[k] = own[k];
    blank.repeat.copy(own.repeat);
    blank.offset.copy(own.offset);
    blank.center.copy(own.center);
    blank.anisotropy = anisotropy;
    // The filters are part of the shader's identity.
    blank.minFilter = THREE.LinearMipmapLinearFilter;
    blank.magFilter = THREE.LinearFilter;
    blank.generateMipmaps = true;
    blank.needsUpdate = true;
    this.textures.push(blank);
    (m as N).colorNode = COLOR;
    const material = Object.assign(m, { plusMap: blank, _plusMix: 0 });
    this.pictures.push({ id, material, loaded: null, ready: false });
  }

  /** Loads what the current edition needs. With `cut` the pictures are there at once, without a fade. */
  async fetch(cut = false): Promise<void> {
    if (bildfassung() !== 'plus') return;
    await Promise.all(this.pictures.map(async (p) => {
      const ok = await (p.loaded ??= this.load(p));
      if (ok && cut) p.material._plusMix = 1;
    }));
  }

  update(dt: number): void {
    const plus = bildfassung() === 'plus';
    for (const p of this.pictures) {
      const goal = plus && p.ready ? 1 : 0;
      const d = goal - p.material._plusMix;
      if (d) p.material._plusMix += Math.sign(d) * Math.min(Math.abs(d), dt / FADE);
    }
  }

  clear(): void {
    for (const t of this.textures) {
      (t.image as Partial<ImageBitmap> | null)?.close?.();
      t.dispose();
    }
    this.textures = [];
    this.pictures = [];
  }

  dispose(): void {
    this.clear();
  }

  /** @returns false if there is no such picture; the embedded one stays then. */
  private async load(p: Picture): Promise<boolean> {
    const r = await fetch(import.meta.env.BASE_URL + datei(`illustrationen/plus/wand/${p.id}.webp`)).catch(() => null);
    // The dev server answers unknown paths with index.html
    if (!r?.ok || !(r.headers.get('content-type') ?? '').startsWith('image/')) return false;
    const image = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).catch(() => null);
    if (!image) return false;
    if (!this.pictures.includes(p)) { // the room is gone
      image.close();
      return false;
    }
    const blank = p.material.plusMap;
    const t = new THREE.Texture(image);
    t.name = `Wandbild ${p.id}`;
    t.colorSpace = THREE.SRGBColorSpace;
    t.flipY = false; // as in glTF
    for (const k of ['wrapS', 'wrapT', 'rotation', 'channel', 'anisotropy'] as const) (t as unknown as Record<string, unknown>)[k] = blank[k];
    t.repeat.copy(blank.repeat);
    t.offset.copy(blank.offset);
    t.center.copy(blank.center);
    t.needsUpdate = true;
    this.textures.push(t);
    freeAfterUpload([t]);
    p.material.plusMap = t;
    p.ready = true;
    return true;
  }
}
