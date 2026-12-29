import { HalfFloatType } from 'three';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

/** Downloads and unpacks HDR images away from the main thread; a lightmap takes about half a second of pure computing. */
onmessage = async ({ data }: MessageEvent<{ id: number; url: string }>) => {
  const { id, url } = data;
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${r.status}`);
    const buffer = await r.arrayBuffer();
    const loader = url.endsWith('.exr') ? new EXRLoader() : new HDRLoader();
    const image = loader.setDataType(HalfFloatType).parse(buffer) as { data: Uint16Array };
    postMessage({ id, image }, { transfer: [image.data.buffer as ArrayBuffer] });
  } catch (e) {
    postMessage({ id, error: `${url}: ${(e as Error).message}` });
  }
};
