import * as THREE from 'three/webgpu';

// Never runs. Vite looks for dependencies in the main thread only; found later, in the worker, they make the dev server
// rebuild its cache and reload the page, also for everybody else who uses the same cache.
if (import.meta.env.DEV && globalThis.location?.hash === '#nie') {
  void import('three/addons/loaders/EXRLoader.js');
  void import('three/addons/loaders/HDRLoader.js');
}

const MAX = 4;
const pool: (Worker | undefined)[] = [];
const waiting = new Map<number, { done(image: unknown): void; fail(e: Error): void }>();
let next = 0;
let idle: ReturnType<typeof setTimeout> | undefined;

function worker(): Worker {
  const w = new Worker(new URL('./environment-decode.worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = ({ data }: MessageEvent<{ id: number; image?: unknown; error?: string }>) => {
    const job = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.error) job?.fail(new Error(data.error));
    else job?.done(data.image);
    // Worlds change rarely: do not keep the workers' memory.
    clearTimeout(idle);
    if (!waiting.size) idle = setTimeout(() => { for (const x of pool.splice(0)) x?.terminate(); }, 5000);
  };
  return w;
}

/** Loads an .exr or .hdr file as a half-float texture, unpacked in a worker. */
export async function loadHdr(url: string): Promise<THREE.DataTexture> {
  clearTimeout(idle);
  const id = next++;
  const at = id % MAX;
  const w = (pool[at] ??= worker());
  const image = await new Promise<{ data: Uint16Array; width: number; height: number; format: THREE.PixelFormat; type: THREE.TextureDataType; flipY: boolean }>((done, fail) => {
    waiting.set(id, { done: done as (i: unknown) => void, fail });
    w.postMessage({ id, url: new URL(url, location.href).href });
  });
  const t = new THREE.DataTexture(image.data as never, image.width, image.height, image.format, image.type);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.flipY = image.flipY;
  t.colorSpace = THREE.LinearSRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
