import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import type { Coarse, Fine } from './engine-lod.ts';

/** Metres a surface may be off: close to the camera, at the usual distance, and in a shadow map with texels of 2 mm. */
const NEAR = 0.0004;
const FAR = 0.0008;
const SHADOW = 0.0012;

self.onmessage = async ({ data }: MessageEvent<Fine>) => {
  await MeshoptSimplifier.ready;
  const { id, index, pos, attr, shiny } = data;
  const scale = MeshoptSimplifier.getScale(pos, 3) || 1;
  // A normal that turns by 15° (2° on metal, where the whole room is mirrored) or a texture that slips by a few pixels counts
  // like a point that is off by the limit. meshopt scales positions to the size of the piece, but not the attributes.
  const shaded = (limit: number): Uint32Array => {
    const n = (limit * (shiny ? 32 : 4)) / scale;
    const u = 0.12 / scale;
    return MeshoptSimplifier.simplifyWithAttributes(index, pos, 3, attr, 5, [n, n, n, u, u], null, 0, limit, ['ErrorAbsolute'])[0] as Uint32Array;
  };
  const near = shaded(NEAR);
  const far = shaded(FAR);
  const shadow = MeshoptSimplifier.simplify(index, pos, 3, 0, SHADOW, ['ErrorAbsolute', 'Prune', 'Permissive'])[0] as Uint32Array;
  const small = (i: Uint32Array): Uint16Array | Uint32Array => (pos.length / 3 < 65536 ? new Uint16Array(i) : i.slice());
  const out: Coarse = { id, near: small(near), far: small(far), shadow: small(shadow) };
  self.postMessage(out, { transfer: [out.near.buffer, out.far.buffer, out.shadow.buffer] });
};
