import { readFileSync, writeFileSync } from 'node:fs';
import { KHR_DF_CHANNEL_RGBSDA_BLUE, KHR_DF_CHANNEL_RGBSDA_GREEN, KHR_DF_CHANNEL_RGBSDA_RED, KHR_DF_MODEL_RGBSDA, KHR_DF_PRIMARIES_BT709,
  KHR_DF_SAMPLE_DATATYPE_EXPONENT, KHR_DF_TRANSFER_LINEAR, KHR_SUPERCOMPRESSION_NONE, VK_FORMAT_E5B9G9R9_UFLOAT_PACK32, createDefaultContainer, write } from 'ktx-parse';
import { DataUtils, HalfFloatType } from 'three';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { basis } from './basis.ts';

/** Linear RGB, three floats per pixel, row 0 at the top. */
export interface Hdr { data: Float32Array; width: number; height: number }

export async function readHdr(file: string): Promise<Hdr> {
  const b = readFileSync(file);
  if (file.endsWith('.ktx2')) return basis.hdr(b);
  const buffer = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  const loader = file.endsWith('.exr') ? new EXRLoader() : new HDRLoader();
  const r = loader.setDataType(HalfFloatType).parse(buffer as never) as { data: Uint16Array; width: number; height: number };
  const { width, height } = r;
  const out = new Float32Array(width * height * 3);
  // EXRLoader hands out the bottom row first, HDRLoader the top row.
  const flip = file.endsWith('.exr');
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const s = ((flip ? height - 1 - y : y) * width + x) * 4;
    for (let c = 0; c < 3; c++) out[(y * width + x) * 3 + c] = DataUtils.fromHalfFloat(r.data[s + c]!);
  }
  return { data: out, width, height };
}

/**
 * Smaller copy, each pixel the mean of the area it covers. Pixels with weight 0 (outside of all lightmap charts) do not
 * count; those that see nothing else are filled from their neighbours, so that filtering at a chart's edge never picks
 * up black.
 */
export function shrink(img: Hdr, width: number, height: number, weight?: Float32Array): Hdr {
  const sum = new Float64Array(width * height * 4);
  const spans = (from: number, to: number) => Array.from({ length: to }, (_, i) => {
    const a = (i * from) / to, b = ((i + 1) * from) / to;
    const out: [number, number][] = [];
    for (let k = Math.floor(a); k < Math.ceil(b - 1e-9); k++) out.push([k, Math.min(b, k + 1) - Math.max(a, k)]);
    return out;
  });
  const xs = spans(img.width, width), ys = spans(img.height, height);
  for (let y = 0; y < height; y++) for (const [sy, wy] of ys[y]!) for (let x = 0; x < width; x++) for (const [sx, wx] of xs[x]!) {
    const s = sy * img.width + sx, d = (y * width + x) * 4;
    const w = wx * wy * (weight ? weight[s]! : 1);
    if (!w) continue;
    for (let c = 0; c < 3; c++) sum[d + c]! += img.data[s * 3 + c]! * w;
    sum[d + 3]! += w;
  }
  fill(sum, width, height);
  const data = new Float32Array(width * height * 3);
  for (let i = 0; i < width * height; i++) for (let c = 0; c < 3; c++) data[i * 3 + c] = sum[i * 4 + c]! / Math.max(1e-9, sum[i * 4 + 3]!);
  return { data, width, height };
}

/**
 * Takes single texels that shine out of their surroundings (paths of light that the renderer has found only once) back to
 * the fourth brightest one around them. The edge of a sunbeam is brighter in more than three of 25 texels and stays.
 *
 * @returns how many there were
 */
export function despeckle({ data, width, height }: Hdr): number {
  const lum = new Float32Array(width * height), near = new Float32Array(24);
  for (let i = 0; i < lum.length; i++) lum[i] = Math.max(data[i * 3]!, data[i * 3 + 1]!, data[i * 3 + 2]!);
  let found = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x, v = lum[i]!;
    if (v < 0.05) continue;
    let n = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const nx = x + dx, ny = y + dy;
      if ((dx || dy) && nx >= 0 && ny >= 0 && nx < width && ny < height && lum[ny * width + nx]! > 0) near[n++] = lum[ny * width + nx]!;
    }
    if (n < 8) continue; // a tiny chart
    const usual = near.subarray(0, n).sort()[n - 4]!;
    if (v <= usual * 2.5) continue;
    for (let c = 0; c < 3; c++) data[i * 3 + c]! *= usual / v;
    found++;
  }
  return found;
}

/** Grows covered pixels outwards ring by ring; what is left after 24 rings gets the mean of everything. */
function fill(px: Float64Array, w: number, h: number): void {
  let open: number[] = [];
  const mean = [0, 0, 0, 0];
  for (let i = 0; i < w * h; i++) {
    if (px[i * 4 + 3]! > 0) for (let c = 0; c < 4; c++) mean[c]! += px[i * 4 + c]!;
    else open.push(i);
  }
  for (let ring = 0; ring < 24 && open.length; ring++) {
    const add: [number, number, number, number][] = [], rest: number[] = [];
    for (const i of open) {
      const x = i % w, y = (i - x) / w, s = [0, 0, 0, 0];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const n = (ny * w + nx) * 4, a = px[n + 3]!;
        if (a > 0) for (let c = 0; c < 3; c++) s[c]! += px[n + c]! / a;
        if (a > 0) s[3]!++;
      }
      if (s[3]) add.push([i, s[0]! / s[3]!, s[1]! / s[3]!, s[2]! / s[3]!]);
      else rest.push(i);
    }
    for (const [i, r, g, b] of add) px.set([r, g, b, 1], i * 4);
    open = rest;
  }
  for (const i of open) px.set([mean[0]! / mean[3]!, mean[1]! / mean[3]!, mean[2]! / mean[3]!, 1], i * 4);
}

/** RGB9E5: 4 bytes per pixel, filterable on every WebGPU device. */
function pack(img: Hdr): Uint8Array {
  const out = new Uint32Array(img.width * img.height);
  for (let i = 0; i < out.length; i++) {
    const [r, g, b] = [0, 1, 2].map((c) => Math.min(65408, Math.max(0, img.data[i * 3 + c]!))) as [number, number, number];
    const max = Math.max(r, g, b);
    let e = Math.max(-16, Math.floor(Math.log2(max || 1e-9))) + 16;
    let unit = 2 ** (e - 24);
    if (Math.round(max / unit) === 512) {
      e++;
      unit *= 2;
    }
    const q = (x: number) => Math.min(511, Math.round(x / unit));
    out[i] = (q(r) | (q(g) << 9) | (q(b) << 18) | (e << 27)) >>> 0;
  }
  return new Uint8Array(out.buffer);
}

/**
 * Writes a KTX2 file with one mip level. `bottomUp` stores the lowest row first, as panoramas need it (flipY = false).
 * Nothing is packed, so the tablet only has to upload it.
 */
export function writeHdr(file: string, img: Hdr, { bottomUp = false } = {}): { gpu: number } {
  const { width, height } = img;
  let raw = pack(img);
  if (bottomUp) {
    const row = width * 4, turned = new Uint8Array(raw.length);
    for (let y = 0; y < height; y++) turned.set(raw.subarray((height - 1 - y) * row, (height - y) * row), y * row);
    raw = turned;
  }
  const k = createDefaultContainer();
  k.vkFormat = VK_FORMAT_E5B9G9R9_UFLOAT_PACK32;
  k.typeSize = 4;
  k.pixelWidth = width;
  k.pixelHeight = height;
  k.pixelDepth = k.layerCount = 0;
  k.faceCount = k.levelCount = 1;
  k.supercompressionScheme = KHR_SUPERCOMPRESSION_NONE;
  const sample = (channelType: number, bitOffset: number, bitLength: number, upper: number, lower = 0) =>
    ({ channelType, bitOffset, bitLength: bitLength - 1, samplePosition: [0, 0, 0, 0], sampleLower: lower, sampleUpper: upper });
  const channels = [KHR_DF_CHANNEL_RGBSDA_RED, KHR_DF_CHANNEL_RGBSDA_GREEN, KHR_DF_CHANNEL_RGBSDA_BLUE];
  k.dataFormatDescriptor = [{
    vendorId: 0, descriptorType: 0, versionNumber: 2, colorModel: KHR_DF_MODEL_RGBSDA, colorPrimaries: KHR_DF_PRIMARIES_BT709,
    transferFunction: KHR_DF_TRANSFER_LINEAR, flags: 0, texelBlockDimension: [0, 0, 0, 0], bytesPlane: [4, 0, 0, 0, 0, 0, 0, 0],
    samples: channels.flatMap((c, i) => [sample(c, i * 9, 9, 256), sample(c | KHR_DF_SAMPLE_DATATYPE_EXPONENT, 27, 5, 31, 15)]),
  }] as never;
  k.levels = [{ levelData: raw, uncompressedByteLength: raw.length }];
  k.keyValue = { KTXwriter: 'was-passiert-dann pipeline/tablet' };
  writeFileSync(file, write(k));
  return { gpu: raw.length };
}
