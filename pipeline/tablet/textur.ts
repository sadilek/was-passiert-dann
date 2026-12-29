import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { zstdDecompressSync } from 'node:zlib';
import { KHR_SUPERCOMPRESSION_NONE, KHR_SUPERCOMPRESSION_ZSTD, read, VK_FORMAT_ASTC_6x6_SRGB_BLOCK, VK_FORMAT_ASTC_6x6_UNORM_BLOCK, write } from 'ktx-parse';
import sharp from 'sharp';
import { basisu, root } from './basis.ts';

/*
 * ASTC 6×6 for everything (3.56 bits per pixel, 41–43 dB, normal maps 38 dB), ready for the graphics card: no level is
 * packed, so the tablet neither transcodes nor unpacks anything, it only uploads. ETC1S (Basis) is a third of the size but
 * has 34–37 dB, normal maps 24–30 dB, and has to be transcoded first. ASTC 8×8 would do for the background, but the
 * KTX2Loader of three.js r188 does not know it.
 */
export type Codec = 'astc';
/** Raise when the encoding changes: it is part of the cache key. */
const VERSION = 4;
const CACHE = join(root, 'pipeline/cache/tablet');

export interface Auftrag {
  image: Uint8Array; art: 'farbe' | 'normal' | 'orm'; alpha: boolean; width: number; height: number; near: boolean; name: string;
}
export interface Ergebnis { key: string; data: Uint8Array; gpu: number; width: number; height: number; codec: Codec }

export async function decode(image: Uint8Array): Promise<{ alpha(u: number, v: number): number }> {
  const { data, info } = await sharp(image).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const wrap = (x: number, n: number) => Math.min(n - 1, Math.floor((x - Math.floor(x)) * n));
  return { alpha: (u, v) => data[(wrap(v, info.height) * info.width + wrap(u, info.width)) * 4 + 3]! / 255 };
}

/** Encodes a few at a time; basisu itself uses several cores. */
export async function encodeAll(jobs: Auftrag[]): Promise<Map<Auftrag, Ergebnis>> {
  mkdirSync(CACHE, { recursive: true });
  const out = new Map<Auftrag, Ergebnis>();
  const busy = new Map<string, Promise<Ergebnis>>();
  const queue = [...jobs];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const spec = await plan(job);
      let p = busy.get(spec.key);
      if (!p) busy.set(spec.key, (p = encode(job, spec)));
      out.set(job, await p);
    }
  }));
  return out;
}

/** Bytes in the file and on the graphics card. */
export function estimate(j: Auftrag): number {
  return (j.width * j.height * 128) / 36 / 6; // 16 bytes per block of 6×6 pixels, plus a third for the mip levels
}

interface Plan { key: string; width: number; height: number; codec: Codec }

async function plan(job: Auftrag): Promise<Plan> {
  let { width, height } = job;
  // Without any structure the smallest size is enough.
  const { channels } = await sharp(job.image).stats();
  if (channels.slice(0, job.alpha ? 4 : 3).every((c) => c.max - c.min <= 3 || c.stdev < 0.35)) width = height = 12;
  const codec: Codec = 'astc';
  const key = createHash('sha256').update(job.image).update(JSON.stringify([VERSION, job.art, job.alpha, width, height, codec])).digest('hex').slice(0, 24);
  return { key, width, height, codec };
}

async function encode(job: Auftrag, { key, width, height, codec }: Plan): Promise<Ergebnis> {
  const file = join(CACHE, `${key}.ktx2`);
  if (!existsSync(file)) {
    const png = join(CACHE, `${key}.${process.pid}.png`), tmp = join(CACHE, `${key}.${process.pid}.ktx2`);
    let img = sharp(job.image).resize(width, height, { fit: 'fill', kernel: 'lanczos3' });
    if (!job.alpha) img = img.removeAlpha();
    writeFileSync(png, await img.png({ compressionLevel: 1 }).toBuffer());
    const args = ['-ldr_6x6', '-effort', '3'];
    if (job.art === 'normal') args.push('-normal_map');
    else if (job.art === 'orm') args.push('-linear');
    if (Math.max(width, height) > 12) args.push('-mipmap', ...(job.art === 'normal' ? ['-mip_renorm'] : []));
    try {
      await basisu([...args, '-file', png, '-output_file', tmp]);
      unpack(tmp);
      renameSync(tmp, file);
    } finally {
      rmSync(png, { force: true });
      rmSync(tmp, { force: true });
    }
  }
  const data = new Uint8Array(readFileSync(file));
  return { key, data, gpu: gpuBytes(data), width, height, codec };
}

/** basisu packs every level with Zstandard. That saves a tenth, but the tablet would have to unpack it on the main thread. */
function unpack(file: string): void {
  const k = read(new Uint8Array(readFileSync(file)));
  if (k.supercompressionScheme === KHR_SUPERCOMPRESSION_NONE) return;
  if (k.supercompressionScheme !== KHR_SUPERCOMPRESSION_ZSTD) throw new Error(`KTX2 mit unerwarteter Verpackung ${k.supercompressionScheme}`);
  for (const l of k.levels) l.levelData = new Uint8Array(zstdDecompressSync(l.levelData));
  k.supercompressionScheme = KHR_SUPERCOMPRESSION_NONE;
  writeFileSync(file, write(k));
}

/** Memory of all mip levels. */
export function gpuBytes(ktx2: Uint8Array): number {
  const k = read(ktx2);
  if (k.vkFormat !== VK_FORMAT_ASTC_6x6_SRGB_BLOCK && k.vkFormat !== VK_FORMAT_ASTC_6x6_UNORM_BLOCK) throw new Error(`KTX2 mit unerwartetem Format ${k.vkFormat}`);
  return k.levels.reduce((n, l) => n + l.uncompressedByteLength, 0);
}
