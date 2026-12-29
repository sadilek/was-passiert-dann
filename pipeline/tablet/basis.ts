import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { DataUtils } from 'three';
import type { Hdr } from './hdr.ts';

/* Basis Universal: the encoder is the binary that pipeline/lib/env_ktx.py fetches (Homebrew bottle, checked by its
   hash); the decoder is the one that ships with the game. */

export const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const run = promisify(execFile);

let ready: Promise<string> | undefined;
export function encoder(): Promise<string> {
  return (ready ??= (async () => {
    const { stdout } = await run(join(root, 'pipeline/.venv/bin/python'), ['-c', 'from pipeline.lib.env_ktx import encoder; print(encoder())'], { cwd: root });
    const bin = stdout.trim();
    if (!existsSync(bin)) throw new Error('basisu fehlt; pipeline/setup.sh ausführen');
    return bin;
  })());
}

export async function basisu(args: string[]): Promise<string> {
  try {
    return (await run(await encoder(), args, { maxBuffer: 1 << 26 })).stdout;
  } catch (e) {
    const { stdout, stderr } = e as { stdout?: string; stderr?: string };
    throw new Error(`basisu ${args.join(' ')}\n${(stdout ?? '').slice(-800)}${(stderr ?? '').slice(-800)}${stdout === undefined ? String(e) : ''}`);
  }
}

const RGBA_HALF = 25;
interface Ktx2File {
  isValid(): boolean; isHDR(): boolean; getWidth(): number; getHeight(): number; startTranscoding(): number;
  getImageTranscodedSizeInBytes(level: number, layer: number, face: number, format: number): number;
  transcodeImage(dst: Uint8Array, level: number, layer: number, face: number, format: number, flags: number, c0: number, c1: number): number;
  close(): void; delete(): void;
}
interface Transcoder { KTX2File: new (b: Uint8Array) => Ktx2File; initializeBasis(): void }
let transcoder: Promise<Transcoder> | undefined;

export const basis = {
  async load(): Promise<Transcoder> {
    return (transcoder ??= new Promise((done) => {
      const js = readFileSync(join(root, 'public/basis/basis_transcoder.js'), 'utf8');
      const make = new Function('require', '__dirname', '__filename', 'process', `${js}\nreturn BASIS;`)(undefined, '', '', undefined) as (m: object) => void;
      const m = { wasmBinary: readFileSync(join(root, 'public/basis/basis_transcoder.wasm')), onRuntimeInitialized: () => {
        (m as unknown as Transcoder).initializeBasis();
        // Not the module itself: it has a `then` of its own and would be unwrapped for ever.
        done({ KTX2File: (m as unknown as Transcoder).KTX2File, initializeBasis() {} });
      } };
      make(m);
    }));
  },
  /** UASTC HDR 4×4, as the final bakes write it. */
  async hdr(file: Uint8Array): Promise<Hdr> {
    const { KTX2File } = await basis.load();
    const k = new KTX2File(new Uint8Array(file));
    if (!k.isValid() || !k.isHDR()) throw new Error('keine HDR-Textur im Basis-Format');
    const width = k.getWidth(), height = k.getHeight();
    if (!k.startTranscoding()) throw new Error('startTranscoding');
    const dst = new Uint8Array(k.getImageTranscodedSizeInBytes(0, 0, 0, RGBA_HALF));
    if (!k.transcodeImage(dst, 0, 0, 0, RGBA_HALF, 0, -1, -1)) throw new Error('transcodeImage');
    k.close();
    k.delete();
    const half = new Uint16Array(dst.buffer);
    const data = new Float32Array(width * height * 3);
    for (let i = 0; i < width * height; i++) for (let c = 0; c < 3; c++) data[i * 3 + c] = DataUtils.fromHalfFloat(half[i * 4 + c]!);
    return { data, width, height };
  },
};
