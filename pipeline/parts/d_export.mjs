// Shrinks a part GLB: textures → WebP (size from material.extras.px), meshes quantized + meshopt. Keeps node names,
// extras and the second UV set (arc length along cords).   node pipeline/parts/d_export.mjs in.glb out.glb [error]
// error: simplify the meshes as long as the surface moves by less than this share of its size, e.g. 0.0001
import { statSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, reorder, simplify, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const [src, dst, error] = process.argv.slice(2);
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(src);
const root = doc.getRoot();
await doc.transform(dedup({ propertyTypes: ['Accessor', 'Texture'] }));

if (error) {
  await MeshoptSimplifier.ready;
  await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0, error: Number(error), lockBorder: false }));
}

let bytes = 0;
const done = new Set();
for (const mat of root.listMaterials()) {
  const px = Number(mat.getExtras().px) || 1024;
  // the baked occlusion lives in the red channel of the roughness/metalness texture
  if (!mat.getOcclusionTexture() && mat.getMetallicRoughnessTexture()) mat.setOcclusionTexture(mat.getMetallicRoughnessTexture());
  for (const [tex, kind] of [
    [mat.getBaseColorTexture(), 'color'], [mat.getEmissiveTexture(), 'color'], [mat.getNormalTexture(), 'normal'],
    [mat.getMetallicRoughnessTexture(), 'orm'], [mat.getOcclusionTexture(), 'orm'],
  ]) {
    if (!tex || done.has(tex)) continue;
    done.add(tex);
    const alpha = kind === 'color' && mat.getAlphaMode() !== 'OPAQUE';
    let img = sharp(Buffer.from(tex.getImage()), { limitInputPixels: false });
    const meta = await img.metadata();
    if (Math.max(meta.width, meta.height) > px) img = img.resize(px, px, { fit: 'inside', kernel: 'lanczos3' });
    if (!alpha) img = img.removeAlpha();
    const q = { color: 86, normal: 90, orm: 80 }[kind] - (px >= 2048 ? 10 : 0); // more pixels hide more
    const buf = await img.webp({ quality: q, smartSubsample: true, effort: 6, alphaQuality: 90 }).toBuffer();
    tex.setImage(new Uint8Array(buf)).setMimeType('image/webp');
    bytes += buf.length;
  }
}
if (done.size) doc.createExtension(ALL_EXTENSIONS.find((e) => e.EXTENSION_NAME === 'EXT_texture_webp')).setRequired(true);
await doc.transform(
  prune({ keepAttributes: true, keepExtras: true, keepLeaves: true }), weld(), reorder({ encoder: MeshoptEncoder }),
  meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 16, quantizeNormal: 10, quantizeTexcoord: 16 }),
);
await io.write(dst, doc);

let tris = 0, calls = 0;
for (const m of root.listMeshes()) for (const p of m.listPrimitives()) {
  calls++;
  tris += (p.getIndices() ?? p.getAttribute('POSITION')).getCount() / 3;
}
console.log(`${dst.split('/').pop()}: ${calls} Draw Calls, ${(tris / 1e3).toFixed(1)} k Dreiecke, ${done.size} Texturen `
  + `${(bytes / 1024).toFixed(0)} KB, Datei ${(statSync(dst).size / 1024).toFixed(0)} KB`);
