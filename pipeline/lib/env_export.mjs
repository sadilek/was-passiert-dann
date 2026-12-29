// Shrinks a room GLB: textures → WebP at the size given by material.extras.px, meshes quantized + meshopt.
//   node pipeline/lib/env_export.mjs in.glb out.glb
import { statSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, reorder, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const [src, dst] = process.argv.slice(2);
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(src);
const root = doc.getRoot();

await doc.transform(dedup({ propertyTypes: ['Accessor', 'Texture'] }));
for (const mesh of root.listMeshes()) {
  const x = mesh.getExtras();
  mesh.setExtras({ ...x, lightmap: x.lightmap || null });
}

const pxOf = (mat) => Number(mat.getExtras().px) || 1024;
const largest = new Map();                       // a texture shared by several materials follows the most demanding one
for (const mat of root.listMaterials()) {
  for (const tex of [mat.getBaseColorTexture(), mat.getEmissiveTexture(), mat.getNormalTexture(), mat.getMetallicRoughnessTexture()]) {
    if (tex) largest.set(tex, Math.max(largest.get(tex) ?? 0, pxOf(mat)));
  }
}

let bytes = 0;
const done = new Set();
for (const mat of root.listMaterials()) {
  const slots = [
    [mat.getBaseColorTexture(), 'color'], [mat.getEmissiveTexture(), 'color'], [mat.getNormalTexture(), 'normal'],
    [mat.getMetallicRoughnessTexture(), 'orm'], [mat.getOcclusionTexture(), 'orm'],
  ];
  // the scan AO is dropped: lightmaps and SSAO already darken creases
  mat.setOcclusionTexture(null);
  for (const [tex, kind] of slots) {
    if (!tex || done.has(tex)) continue;
    done.add(tex);
    const px = largest.get(tex) ?? 1024;
    const alpha = kind === 'color' && mat.getAlphaMode() !== 'OPAQUE';
    let img = sharp(Buffer.from(tex.getImage()), { limitInputPixels: false });
    const meta = await img.metadata();
    const limit = kind === 'orm' ? px / 2 : px;
    // block compression (tablet version, docs/IPAD.md) needs sides divisible by 4
    const k = Math.min(1, limit / Math.max(meta.width, meta.height));
    const w = Math.max(4, Math.round((meta.width * k) / 4) * 4), h = Math.max(4, Math.round((meta.height * k) / 4) * 4);
    if (w !== meta.width || h !== meta.height) img = img.resize(w, h, { fit: 'fill', kernel: 'lanczos3' });
    if (!alpha) img = img.removeAlpha();
    // The table top fills the picture and mirrors the lamps: there a single step of roughness or slope shows, and lossy WebP
    // turns the fine grain of the slate into rectangles. So these two are kept (nearly) as they are.
    const table = mat.getName() === 'u_platte' && kind !== 'color';
    const q = { color: 84, normal: 86, orm: 78 }[kind];
    const buf = await img.webp(table ? (kind === 'orm' ? { lossless: true, effort: 5 } : { nearLossless: true, quality: 60, effort: 5 })
      : { quality: q, smartSubsample: kind !== 'orm', effort: 5, alphaQuality: 90 }).toBuffer();
    tex.setImage(new Uint8Array(buf)).setMimeType('image/webp');
    bytes += buf.length;
  }
}
doc.createExtension(ALL_EXTENSIONS.find((e) => e.EXTENSION_NAME === 'EXT_texture_webp')).setRequired(true);
await doc.transform(
  prune({ keepAttributes: true, keepExtras: true }), weld(), reorder({ encoder: MeshoptEncoder }),
  meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 16, quantizeNormal: 10, quantizeTexcoord: 16 }),
);
await io.write(dst, doc);

let tris = 0, calls = 0, verts = 0;
for (const m of root.listMeshes()) for (const p of m.listPrimitives()) {
  calls++;
  tris += p.getIndices().getCount() / 3;
  verts += p.getAttribute('POSITION').getCount();
}
console.log(`GLB: ${calls} Draw Calls, ${(tris / 1e3).toFixed(0)} k Dreiecke, ${(verts / 1e3).toFixed(0)} k Ecken, `
  + `${done.size} Texturen ${(bytes / 1e6).toFixed(1)} MB, Datei ${(statSync(dst).size / 1e6).toFixed(1)} MB`);
