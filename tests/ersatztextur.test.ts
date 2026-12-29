import * as THREE from 'three/webgpu';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Guard } from '../src/render/engine-guard.ts';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** The real backend of three on a card that refuses ASTC, as every WebGPU does without the feature. */
function karte() {
  const gone: string[] = [];
  let n = 0;
  const device: N = {
    features: new Set(),
    createTexture: ({ format }: { format: string }) => {
      if (format.startsWith('astc')) throw new TypeError(`Use of the '${format}' texture format requires the 'texture-compression-astc' feature`);
      const name = `${format} ${++n}`;
      return { name, destroy: () => gone.push(name) };
    },
  };
  const backend: N = new (THREE as N).WebGPUBackend();
  backend.device = device;
  backend.renderer = { samples: 0, getRenderTarget: () => null };
  new Guard({ backend, info: {}, lighting: { _cache: [] } } as N);
  /** As three does it: afterwards it holds the texture for a proper one, so it says nothing about a substitute when it goes. */
  const texture = (format: THREE.AnyPixelFormat, name: string): THREE.Texture => {
    const t = format === THREE.RGBAFormat ? new THREE.Texture() : new THREE.CompressedTexture([], 6, 6, format as THREE.CompressedPixelFormat);
    t.name = name;
    backend.createTexture(t, { width: 6, height: 6 });
    return t;
  };
  return { backend, gone, texture, gpu: (t: THREE.Texture) => backend.get(t).texture.name as string };
}

describe('Texturen, die die Grafikkarte nicht annimmt', () => {
  let told: string[] = [];
  beforeEach(() => {
    told = [];
    vi.stubGlobal('GPUTextureUsage', { TEXTURE_BINDING: 4, COPY_DST: 2, COPY_SRC: 1, RENDER_ATTACHMENT: 16 });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation((...a) => void told.push(a.join(' ')));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('teilen sich eine Ersatztextur, die bleibt, wenn eine von ihnen geht', () => {
    const { backend, gone, texture, gpu } = karte();
    const [a, b] = [texture(THREE.RGBA_ASTC_6x6_Format, 'Tisch'), texture(THREE.RGBA_ASTC_6x6_Format, 'Wand')];
    expect(gpu(a)).toBe(gpu(b));
    backend.destroyTexture(a, false);
    expect(gone).toEqual([]);
    expect(gpu(texture(THREE.RGBA_ASTC_6x6_Format, 'nächster Raum'))).toBe(gpu(b));
  });

  it('werden gemeldet, je Format einmal', () => {
    const { texture } = karte();
    for (const name of ['Tisch', 'Wand', 'Boden']) texture(THREE.RGBA_ASTC_6x6_Format, name);
    expect(told).toHaveLength(1);
    expect(told[0]).toMatch(/astc-6x6-unorm/);
  });

  it('alle anderen gehen wie bisher', () => {
    const { backend, gone, texture, gpu } = karte();
    const t = texture(THREE.RGBAFormat, 'Holz'), name = gpu(t);
    backend.destroyTexture(t, false);
    expect(gone).toEqual([name]);
    expect(told).toEqual([]);
  });
});
