import sharp from 'sharp';
import type { Material, Mesh, Node, Primitive, Texture, TextureInfo } from '@gltf-transform/core';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP, KHRTextureBasisu } from '@gltf-transform/extensions';
import { compactPrimitive, dedup, getTextureColorSpace, listTextureSlots, prune, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import type { V3 } from './sicht.ts';
import { decode, encodeAll, estimate } from './textur.ts';
import type { Auftrag } from './textur.ts';

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

export interface Vorgabe {
  /** Upper limit for the triangles of the whole file. */
  triangles: number;
  /** For pieces that would visibly suffer from that limit. */
  trianglesMost?: number;
  /** Pixels per metre for a few points of a surface, and how often they are in the picture. */
  need(points: V3[], normals: V3[] | null): { density: number; share: number };
  /** Texels per screen pixel, by kind of texture. */
  texels: { farbe: number; normal: number; orm: number };
  maxPx: number;
  /** Materials whose textures are not made smaller. */
  keep?: RegExp;
  /** Bytes that all textures together may take in the file. */
  bytes: number;
  /** Rooms: extras like clearcoat on small props cost a shader each and are not visible from the table. */
  plain: boolean;
}

export interface Bericht { triangles: number; before: number; error: number; scale: number; textures: number; gpuTextures: number; gpuMesh: number; list: string[]; lost: string[] }

interface Piece {
  /** Vertices of the primitive that this connected piece uses, and its triangles in local numbering. */
  verts: Uint32Array; index: Uint32Array;
  pos: Float32Array; attr: Float32Array;
  density: number; share: number; area: number;
  /** Metres per texture unit of both texture coordinates; 0 = none. */
  uv: [number, number];
  /** Upper limit for the simplification error, so that wires and small things do not vanish. */
  most: number;
  /** Radius of a wire or rod; Infinity for everything else. */
  radius: number;
  /** Second largest and largest side of the bounding box. */
  wide: number; extent: number;
  /** Keeps every triangle: the game bends or burns it down vertex by vertex. */
  whole: boolean;
  /** Metal or lacquer: mirrors show every bend in the normals. */
  shiny?: boolean;
  /** Per vertex: PROTECT where the texture has a seam. */
  guard: Uint8Array;
  /** Per vertex: 1 on a sharp edge. */
  edge: Uint8Array;
}
/** meshopt_SimplifyVertex_Protect: with 'Permissive', keep the discontinuity at this vertex. */
const PROTECT = 2;
/** Deviation in screen pixels from which on one sees it. */
const SEEN = 0.7;
/**
 * Fuses, cords, wicks and matches: a straight stretch of them looks superfluous, but the ember needs its vertices. And the
 * brass barrel of the cannon: on a long polished cylinder every thinned-out ring shows as streaks in the reflection.
 */
const GANZ = /^(schnur|lunte|docht|zuendholz|rohr$)/;
interface Wish { t: Texture; job: Auftrag; keep: boolean; full: number; bytes: number; weight: number }
interface Surface { prim: Primitive; pieces: Piece[]; double: boolean }

const STRIDE = 7; // normal, uv0, uv1

export async function modell(src: string, dst: string, v: Vorgabe): Promise<Bericht> {
  const doc = await io.read(src);
  const root = doc.getRoot();
  const surfaces: Surface[] = [];
  const done = new Set<Mesh>();
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh || done.has(mesh)) continue;
    done.add(mesh);
    for (const prim of mesh.listPrimitives()) if (prim.getMode() === 4) surfaces.push(survey(prim, node, v));
  }
  if (v.plain) for (const m of root.listMaterials()) simplifyMaterial(m);
  await alphaModes(root.listMaterials(), surfaces);

  await shine(surfaces);

  const before = surfaces.reduce((s, x) => s + x.pieces.reduce((t, p) => t + p.index.length / 3, 0), 0);
  const { error, triangles, lost } = simplify(surfaces, v.triangles, v.trianglesMost ?? v.triangles);

  // Textures
  const wishes: Wish[] = [];
  for (const t of root.listTextures()) {
    const slots = listTextureSlots(t);
    if (!slots.length) continue;
    const art = getTextureColorSpace(t) === 'srgb' ? 'farbe' : slots.some((s) => /normal/i.test(s)) ? 'normal' : 'orm';
    const alpha = art === 'farbe' && slots.includes('baseColorTexture')
      && t.listParents().some((m) => m.propertyType === 'Material' && (m as Material).getBaseColorTexture() === t && (m as Material).getAlphaMode() !== 'OPAQUE');
    const [width, height] = t.getSize()!;
    const { ratio, dense, pixels } = wanted(t, width, height, surfaces);
    // Never seen from the permitted cameras: still a little, in case one gets a glimpse.
    const least = Math.min(1, 192 / Math.max(width, height));
    // The view from a window and the like shine by themselves: no lightmap hides a coarse encoding there.
    const glow = slots.includes('emissiveTexture');
    const job = { image: t.getImage()!, art, alpha, width, height, near: glow || dense > 850, name: t.getName() || t.getURI() } as const;
    const keep = !!v.keep && t.listParents().some((m) => m.propertyType === 'Material' && v.keep!.test(m.getName()));
    const full = keep ? 1 : Math.min(1, Math.max(ratio, least) * v.texels[art], v.maxPx / Math.max(width, height));
    wishes.push({ t, job, keep, full, bytes: estimate({ ...job, width: width * full, height: height * full }),
      // What is close to the player counts more, and blurred colour is noticed before blurred gloss.
      weight: Math.max(pixels, 200) * Math.min(3, Math.max(0.5, (dense / 800) ** 1.5)) * { farbe: 1, normal: 0.6, orm: 0.35 }[art] * (glow ? 4 : 1) });
  }
  /*
   * Which texture gets how many of the bytes? Sharpness s (1 = one texel per screen pixel) is worth weight · log s and costs
   * bytes · s², so the best split is s² ~ weight / bytes: a wood grain that repeats across half the picture stays sharp,
   * an atlas of which one corner is visible does not.
   */
  const sharpness = (w: Wish, price: number) => (w.keep ? 1 : Math.min(1, Math.max(0.3, Math.sqrt(w.weight / (w.bytes * price)))));
  const sized = (price: number) => wishes.map((w) => {
    const f = w.full * sharpness(w, price);
    // WebGPU wants whole blocks: 6 pixels for ASTC 6×6, 4 for ETC2.
    const side = (n: number) => Math.max(12, Math.min(Math.floor(n / 12), Math.round((n * f) / 12)) * 12);
    return [w.t, { ...w.job, width: side(w.job.width), height: side(w.job.height) }] as const;
  });
  let price = 1e-3;
  const same = new Set<Uint8Array>();
  for (; price < 1e6; price *= 1.05) {
    same.clear();
    if (sized(price).reduce((n, [, j]) => n + (same.has(j.image) ? 0 : (same.add(j.image), estimate(j))), 0) <= v.bytes) break;
  }
  const colour = wishes.filter((w) => w.job.art === 'farbe'), weigh = (f: (w: Wish) => number) => colour.reduce((n, w) => n + w.weight * f(w), 0);
  const scale = colour.length ? weigh((w) => sharpness(w, price)) / weigh(() => 1) : 1;
  const jobs = new Map<Texture, Auftrag>(sized(price));
  const made = await encodeAll([...jobs.values()]);
  const list: string[] = [];
  let gpuTextures = 0;
  const counted = new Set<string>();
  for (const [t, job] of jobs) {
    const r = made.get(job)!;
    t.setImage(r.data).setMimeType('image/ktx2');
    if (!counted.has(r.key)) gpuTextures += r.gpu;
    counted.add(r.key);
    list.push(`${job.near ? 'nah ' : 'fern'}\t${r.width}×${r.height}\t${r.codec}\t${(r.data.length / 1024).toFixed(0)} KB\t${job.name}`);
  }
  for (const e of root.listExtensionsUsed()) if (e.extensionName === EXTTextureWebP.EXTENSION_NAME) e.dispose();
  if (jobs.size) doc.createExtension(KHRTextureBasisu).setRequired(true);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  for (const { prim } of surfaces) compactPrimitive(prim);
  await doc.transform(dedup({ propertyTypes: ['Accessor', 'Texture', 'Material'] as never, keepUniqueNames: false }),
    prune({ keepAttributes: true, keepExtras: true, keepLeaves: true, keepSolidTextures: true }), reorder({ encoder: MeshoptEncoder, target: 'size' }));
  await io.write(dst, doc);

  let gpuMesh = 0;
  for (const a of root.listAccessors()) {
    // WebGPU has no formats with three 8 or 16 bit components; three.js pads them to four.
    const size = a.getComponentSize(), n = a.getElementSize();
    gpuMesh += a.getCount() * size * (size < 4 && n === 3 ? 4 : n);
  }
  return { triangles, before, error, scale, textures: jobs.size, gpuTextures, gpuMesh, list: list.sort(), lost };
}

/** Splits a primitive into connected pieces and finds out how closely each can be looked at. */
/** Looks up in the textures which pieces are smooth. */
async function shine(surfaces: Surface[]): Promise<void> {
  const S = 256, seen = new Map<Texture, Promise<Buffer>>();
  await Promise.all(surfaces.map(async ({ prim, pieces }) => {
    const m = prim.getMaterial(), t = m?.getMetallicRoughnessTexture();
    if (!m) return;
    const uv1 = m.getMetallicRoughnessTextureInfo()?.getTexCoord() === 1, rough = m.getRoughnessFactor();
    if (!t) {
      for (const p of pieces) p.shiny = rough < 0.35;
      return;
    }
    if (!seen.has(t)) seen.set(t, sharp(t.getImage()!).resize(S, S, { fit: 'fill' }).removeAlpha().raw().toBuffer());
    const px = await seen.get(t)!, at = (u: number) => Math.min(S - 1, Math.floor((u - Math.floor(u)) * S));
    for (const p of pieces) {
      const n = p.verts.length, step = Math.max(1, Math.floor(n / 24));
      let r = 0, metal = 0, k = 0;
      for (let i = 0; i < n; i += step, k++) {
        const o = (at(p.attr[i * STRIDE + (uv1 ? 6 : 4)]!) * S + at(p.attr[i * STRIDE + (uv1 ? 5 : 3)]!)) * 3;
        r += px[o + 1]! / 255;
        metal += px[o + 2]! / 255;
      }
      p.shiny = (r / k) * rough < ((metal / k) * m.getMetallicFactor() > 0.5 ? 0.6 : 0.25);
      if (p.shiny) p.edge.forEach((x, i) => { if (x) p.guard[i] = PROTECT; });
    }
  }));
}

function survey(prim: Primitive, node: Node, v: Vorgabe): Surface {
  const P = prim.getAttribute('POSITION')!, N = prim.getAttribute('NORMAL'), A = prim.getAttribute('TEXCOORD_0'), B = prim.getAttribute('TEXCOORD_1');
  const n = P.getCount(), m = node.getWorldMatrix();
  const index = prim.getIndices() ? Uint32Array.from(prim.getIndices()!.getArray()!) : Uint32Array.from({ length: n }, (_, i) => i);
  const pos = new Float32Array(n * 3), attr = new Float32Array(n * STRIDE);
  const e: number[] = [];
  for (let i = 0; i < n; i++) {
    P.getElement(i, e);
    for (let k = 0; k < 3; k++) pos[i * 3 + k] = m[k]! * e[0]! + m[k + 4]! * e[1]! + m[k + 8]! * e[2]! + m[k + 12]!;
    if (N) {
      N.getElement(i, e);
      const x = [0, 1, 2].map((k) => m[k]! * e[0]! + m[k + 4]! * e[1]! + m[k + 8]! * e[2]!), l = Math.hypot(...x) || 1;
      for (let k = 0; k < 3; k++) attr[i * STRIDE + k] = x[k]! / l;
    }
    for (const [T, at] of [[A, 3], [B, 5]] as const) if (T) {
      T.getElement(i, e);
      attr[i * STRIDE + at] = e[0]!;
      attr[i * STRIDE + at + 1] = e[1]!;
    }
  }
  const same = MeshoptSimplifier.generatePositionRemap(pos, 3);
  // Where the texture has a seam, no edge may collapse across it: the triangle would show a strip through the whole texture.
  const seam = new Uint8Array(n);
  for (let i = 0; i < n; i++) for (let k = 3; k < STRIDE; k++) if (Math.abs(attr[i * STRIDE + k]! - attr[same[i]! * STRIDE + k]!) > 1e-5) seam[same[i]!] = 1;
  // Sharp edges: where the shading breaks by more than 25°. A mirror shows it when one of them is smoothed away.
  const edge = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const a = i * STRIDE, b = same[i]! * STRIDE;
    if (attr[a]! * attr[b]! + attr[a + 1]! * attr[b + 1]! + attr[a + 2]! * attr[b + 2]! < 0.9) edge[same[i]!] = 1;
  }
  const up = Uint32Array.from({ length: n }, (_, i) => i);
  const find = (i: number): number => {
    while (up[i] !== i) i = up[i] = up[up[i]!]!;
    return i;
  };
  for (let i = 0; i < index.length; i += 3) {
    const a = find(same[index[i]!]!);
    up[find(same[index[i + 1]!]!)] = a;
    up[find(same[index[i + 2]!]!)] = a;
  }
  const groups = new Map<number, number[]>();
  for (let i = 0; i < index.length; i += 3) {
    const g = find(same[index[i]!]!);
    let list = groups.get(g);
    if (!list) groups.set(g, (list = []));
    list.push(index[i]!, index[i + 1]!, index[i + 2]!);
  }
  const double = prim.getMaterial()?.getDoubleSided() ?? false;
  const local = new Int32Array(n).fill(-1);
  // Walls and roofs that only cast the shadow around the windows (u_…), and everything that is simple anyway
  const whole = GANZ.test(node.getName()) || /^u_/.test(node.getName()) || /^(u_|himmel)/.test(prim.getMaterial()?.getName() ?? '') || (v.plain && index.length < 200 * 3);
  const pieces = [...groups.values()].map((tri) => {
    const verts: number[] = [];
    const idx = new Uint32Array(tri.length);
    for (let i = 0; i < tri.length; i++) {
      const g = tri[i]!;
      if (local[g]! < 0) {
        local[g] = verts.length;
        verts.push(g);
      }
      idx[i] = local[g]!;
    }
    for (const g of verts) local[g] = -1;
    const p = new Float32Array(verts.length * 3), a = new Float32Array(verts.length * STRIDE);
    verts.forEach((g, i) => {
      p.set(pos.subarray(g * 3, g * 3 + 3), i * 3);
      a.set(attr.subarray(g * STRIDE, (g + 1) * STRIDE), i * STRIDE);
    });
    return { ...measure(Uint32Array.from(verts), idx, p, a, double, A !== null, B !== null, v), guard: Uint8Array.from(verts, (g) => (seam[same[g]!] ? PROTECT : 0)), edge: Uint8Array.from(verts, (g) => edge[same[g]!]!), whole };
  });
  return { prim, pieces, double };
}

function measure(verts: Uint32Array, index: Uint32Array, pos: Float32Array, attr: Float32Array, double: boolean, hasA: boolean, hasB: boolean, v: Vorgabe): Omit<Piece, 'whole' | 'guard' | 'edge'> {
  const tris = index.length / 3;
  const c0 = [pos[0]!, pos[1]!, pos[2]!];
  let area = 0, volume = 0, uvA = 0, uvB = 0;
  const areas = new Float32Array(tris);
  for (let t = 0; t < tris; t++) {
    const [i, j, k] = [index[t * 3]!, index[t * 3 + 1]!, index[t * 3 + 2]!];
    const at = (q: number) => [pos[q * 3]! - c0[0]!, pos[q * 3 + 1]! - c0[1]!, pos[q * 3 + 2]! - c0[2]!];
    const a = at(i), b = at(j), c = at(k);
    const ab = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!], ac = [c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!];
    const x = [ab[1]! * ac[2]! - ab[2]! * ac[1]!, ab[2]! * ac[0]! - ab[0]! * ac[2]!, ab[0]! * ac[1]! - ab[1]! * ac[0]!];
    area += areas[t] = Math.hypot(...x) / 2;
    volume += (a[0]! * x[0]! + a[1]! * x[1]! + a[2]! * x[2]!) / 6;
    const flat = (o: number) => Math.abs((attr[j * STRIDE + o]! - attr[i * STRIDE + o]!) * (attr[k * STRIDE + o + 1]! - attr[i * STRIDE + o + 1]!)
      - (attr[k * STRIDE + o]! - attr[i * STRIDE + o]!) * (attr[j * STRIDE + o + 1]! - attr[i * STRIDE + o + 1]!)) / 2;
    if (hasA) uvA += flat(3);
    if (hasB) uvB += flat(5);
  }
  // A few points spread evenly over the area
  const points: V3[] = [], normals: V3[] = [];
  const want = Math.min(tris, tris > 2000 ? 40 : 12);
  let run = 0, next = area / want / 2;
  for (let t = 0; t < tris && points.length < want; t++) {
    run += areas[t]!;
    if (run < next) continue;
    while (next <= run) next += area / want;
    const p: V3 = [0, 0, 0], n: V3 = [0, 0, 0];
    for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) {
      p[k]! += pos[index[t * 3 + c]! * 3 + k]! / 3;
      n[k]! += attr[index[t * 3 + c]! * STRIDE + k]!;
    }
    points.push(p);
    normals.push(n);
  }
  const { density, share } = v.need(points, double ? null : normals);
  return { verts, index, pos, attr, density, share, area, uv: [uvA > 0 ? Math.sqrt(area / uvA) : 0, uvB > 0 ? Math.sqrt(area / uvB) : 0],
    ...most(pos, index, area, Math.abs(volume)) };
}

function most(pos: Float32Array, index: Uint32Array, area: number, volume: number): { most: number; radius: number; wide: number; extent: number } {
  const size = [0, 1, 2].map((k) => {
    let lo = Infinity, hi = -Infinity;
    for (let i = k; i < pos.length; i += 3) {
      lo = Math.min(lo, pos[i]!);
      hi = Math.max(hi, pos[i]!);
    }
    return hi - lo;
  }).sort((a, b) => b - a) as V3;
  // Little surface for its length: a wire or rod, also a bent one. Volume / surface is half its radius. An open sheet, a
  // wall with a window for example, has no volume either, but it is no wire.
  const radius = area > 0 && area < 0.4 * size[0] ** 2 && !sheet(pos, index) ? (volume / area) * 2 : Infinity;
  return { most: Math.max(2e-5, Math.min(size[1] * 0.3, radius * 0.6)), radius, wide: size[1], extent: size[0] };
}

/** Open at many edges, unlike a tube that is only open at its ends. */
function sheet(pos: Float32Array, index: Uint32Array): boolean {
  const same = MeshoptSimplifier.generatePositionRemap(pos, 3), open = new Set<number>(), n = pos.length / 3;
  for (let i = 0; i < index.length; i++) {
    const a = same[index[i]!]!, b = same[index[i % 3 === 2 ? i - 2 : i + 1]!]!;
    const key = Math.min(a, b) * n + Math.max(a, b);
    if (!open.delete(key)) open.add(key);
  }
  return open.size > index.length / 3 / 4;
}

function areaOf(pos: Float32Array, index: Uint32Array): number {
  let sum = 0;
  for (let t = 0; t < index.length; t += 3) {
    const [i, j, k] = [index[t]! * 3, index[t + 1]! * 3, index[t + 2]! * 3];
    const a = [0, 1, 2].map((c) => pos[j + c]! - pos[i + c]!), b = [0, 1, 2].map((c) => pos[k + c]! - pos[i + c]!);
    sum += Math.hypot(a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!) / 2;
  }
  return sum;
}

/** Thorns and bristles thinner than a pixel: one triangle, seen from both sides, from end to end. */
function thorn({ pos }: Piece): Uint32Array {
  const dist = (a: number, b: number) => Math.hypot(pos[a * 3]! - pos[b * 3]!, pos[a * 3 + 1]! - pos[b * 3 + 1]!, pos[a * 3 + 2]! - pos[b * 3 + 2]!);
  const all = Array.from({ length: pos.length / 3 }, (_, i) => i), farthest = (f: (i: number) => number) => all.reduce((x, i) => (f(i) > f(x) ? i : x), 0);
  const a = farthest((i) => dist(i, 0)), b = farthest((i) => dist(i, a));
  // The point that is farthest from the straight line between the ends: the longest way round
  const c = farthest((i) => dist(i, a) + dist(i, b));
  return Uint32Array.of(a, b, c, b, a, c);
}

/**
 * Finds the smallest error (in screen pixels) that meets the budget and replaces the indices. If the error would be
 * visible, the piece gets more triangles, up to `most`.
 */
function simplify(surfaces: Surface[], budget: number, most: number): { error: number; triangles: number; lost: string[] } {
  const run = (px: number): { index: Uint32Array[][]; count: number } => {
    let count = 0;
    const index = surfaces.map((s) => s.pieces.map((p) => {
      // Seldom in the picture: up to three times as coarse. Never: only its shadow could be noticed.
      const e = (px / Math.max(p.density, 90)) * (3 - 2 * Math.min(1, p.share / 0.25)) * (p.shiny ? 0.5 : 1);
      const radius = p.radius * Math.max(p.density, 90); // in pixels; the density is 0 for what is never in the picture
      const limit = Math.max(Math.min(e, p.most * (radius < 2.5 ? 1.8 : 1) * Math.max(1, px / 3)), 2e-5);
      // A normal that turns by 23° (2° on polished metal, where the whole room is mirrored) counts like a point that is off by
      // the limit, a texture that slips by 2.5 times the limit as well. On thin rods nobody sees either.
      const thin = Math.min(1, Math.max(0.1, radius / 7));
      const n = (limit * (p.shiny ? 30 : 2.5) * thin) / Math.max(1, px), u = 0.4 * thin;
      // meshopt scales positions to the size of the piece, but not the attributes.
      const weights = [n, n, n, p.uv[0] * u, p.uv[0] * u, (p.uv[1] * u) / 2, (p.uv[1] * u) / 2].map((x) => x / p.extent);
      const out = p.whole || p.index.length < 24 ? p.index
        : px > 0.5 && radius < 0.5 && p.wide * p.density < 4 && p.index.length < 200 ? thorn(p)
          : MeshoptSimplifier.simplifyWithAttributes(p.index, p.pos, 3, p.attr, STRIDE, weights, px > 1 ? p.guard : null, 0, limit, px > 1 ? ['ErrorAbsolute', 'Permissive'] : ['ErrorAbsolute'])[0];
      count += out.length / 3;
      return out;
    }));
    return { index, count };
  };
  let lo = 0.45, hi = 12, best = run(lo), error = lo;
  if (best.count > budget) {
    best = run(hi);
    error = hi;
    if (best.count > budget && most > budget) return simplify(surfaces, most, most);
    if (best.count > budget) throw new Error(`Dreiecke: auch bei ${hi} Bildpunkten Abweichung noch ${best.count} (erlaubt ${budget})`);
    for (let i = 0; i < 6; i++) {
      const mid = Math.sqrt(lo * hi), r = run(mid);
      if (r.count > budget) lo = mid;
      else {
        hi = error = mid;
        best = r;
      }
      if (best.count > budget * 0.97) break;
    }
    if (error > SEEN && most > budget) {
      const fine = run(SEEN);
      if (fine.count > most) return simplify(surfaces, most, most);
      best = fine;
      error = SEEN;
    }
  }
  if (process.env['STUECKE']) surfaces.forEach((s, i) => {
    const h = new Map<string, number>();
    s.pieces.forEach((p, k) => { const key = `${p.index.length / 3}→${best.index[i]![k]!.length / 3}${p.radius < 1 ? ` r${(p.radius * p.density).toFixed(1)}` : ''}`; h.set(key, (h.get(key) ?? 0) + 1); });
    console.log([...h].sort((a, b) => b[1] * Number(b[0].split(/→| /)[1]) - a[1] * Number(a[0].split(/→| /)[1])).slice(0, 14).map(([k, n]) => `${n}× ${k}`).join('  '));
  });
  const lost = surfaces.flatMap(({ prim, pieces }, i) => pieces.flatMap((p, k) => {
    // A big one counts even if it is never seen: a wall that is gone lets the sun in, or keeps it out.
    const now = areaOf(p.pos, best.index[i]![k]!) / p.area;
    return (now < 0.2 || now > 2) && p.area > (p.share > 0 ? 0.02 : 0.5) ? [`${prim.getMaterial()?.getName() ?? '?'} bei ${[0, 1, 2].map((k) => p.pos[k]!.toFixed(2)).join('/')}, ${(p.extent * 100).toFixed(0)} cm, ${p.index.length / 3}→${best.index[i]![k]!.length / 3} Dreiecke: Fläche ${(now * 100).toFixed(0)} %`] : [];
  }));
  surfaces.forEach((s, i) => {
    const total = best.index[i]!.reduce((n, x) => n + x.length, 0);
    const all = new Uint32Array(total);
    let at = 0;
    s.pieces.forEach((p, k) => {
      for (const l of best.index[i]![k]!) all[at++] = p.verts[l]!;
    });
    const old = s.prim.getIndices();
    const acc = old ? old.clone() : s.prim.getAttribute('POSITION')!.clone().setType('SCALAR');
    s.prim.setIndices(acc.setArray(all).setNormalized(false));
  });
  return { error, triangles: best.count, lost };
}

/** How much smaller may a texture get? Each visible square metre has a say, weighted by how often it is in the picture. */
function wanted(t: Texture, w: number, h: number, surfaces: Surface[]): { ratio: number; dense: number; pixels: number } {
  const votes: [number, number, number][] = [];
  for (const { prim, pieces } of surfaces) {
    const info = infosOf(prim.getMaterial(), t);
    if (!info.length) continue;
    for (const i of info) {
      const s = (i.getExtension('KHR_texture_transform') as { getScale?(): number[] } | null)?.getScale?.() ?? [1, 1];
      for (const p of pieces) {
        const metres = p.uv[i.getTexCoord() === 1 ? 1 : 0];
        if (!metres || !p.area) continue;
        const texels = Math.sqrt(w * h * Math.abs(s[0]! * s[1]!)) / metres;
        votes.push([p.density / texels, p.area * p.share * p.density ** 2, p.density]);
      }
    }
  }
  votes.sort((a, b) => a[0] - b[0]);
  const total = votes.reduce((s, x) => s + x[1], 0);
  if (!total) return { ratio: 0, dense: 0, pixels: 0 };
  let run = 0, dense = 0, ratio = 0;
  for (const [r, weight, density] of votes) {
    if (run < total * 0.85) ratio = r;
    run += weight;
    dense += weight * density;
  }
  return { ratio, dense: dense / total, pixels: total };
}

function infosOf(m: Material | null, t: Texture): TextureInfo[] {
  if (!m) return [];
  const out: (TextureInfo | null)[] = [];
  if (m.getBaseColorTexture() === t) out.push(m.getBaseColorTextureInfo());
  if (m.getEmissiveTexture() === t) out.push(m.getEmissiveTextureInfo());
  if (m.getNormalTexture() === t) out.push(m.getNormalTextureInfo());
  if (m.getOcclusionTexture() === t) out.push(m.getOcclusionTextureInfo());
  if (m.getMetallicRoughnessTexture() === t) out.push(m.getMetallicRoughnessTextureInfo());
  // Clearcoat, sheen and the like use the first texture coordinates throughout.
  if (!out.length && t.listParents().some((p) => m.listExtensions().includes(p as never))) out.push(m.getBaseColorTextureInfo() ?? null);
  return out.filter((x) => x !== null);
}

function simplifyMaterial(m: Material): void {
  if (m.getExtension('KHR_materials_transmission')) return;
  for (const e of m.listExtensions()) if (/clearcoat|specular|ior|sheen|anisotropy/.test(e.extensionName)) m.setExtension(e.extensionName, null);
}

/** Scans are often marked as translucent although the parts of the image in use are not: opaque is cheaper and sorts itself. */
async function alphaModes(materials: Material[], surfaces: Surface[]): Promise<void> {
  for (const m of materials) {
    if (m.getAlphaMode() !== 'BLEND' || m.getBaseColorFactor()[3]! < 0.99) continue;
    const t = m.getBaseColorTexture();
    let lowest = 1;
    if (t) {
      const img = await decode(t.getImage()!);
      for (const s of surfaces) if (s.prim.getMaterial() === m && lowest > 0.96) for (const p of s.pieces) for (let i = 0; i < p.index.length; i += 3) {
        const uv = [0, 1].map((k) => (p.attr[p.index[i]! * STRIDE + 3 + k]! + p.attr[p.index[i + 1]! * STRIDE + 3 + k]! + p.attr[p.index[i + 2]! * STRIDE + 3 + k]!) / 3);
        lowest = Math.min(lowest, img.alpha(uv[0]!, uv[1]!));
      }
    }
    if (lowest > 0.96) m.setAlphaMode('OPAQUE');
  }
}
