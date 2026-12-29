import * as THREE from 'three/webgpu';
import type { Stufe } from '../app/zimmer.ts';
import { geraet } from '../game/geraet.ts';
import { compareByHand } from './engine-compare.ts';
import type { Start } from './engine-prepare.worker.ts';
import { build } from './engine-rehearsal.ts';
import type { Piece, RecordedPipeline, Recording } from './engine-rehearsal.ts';
import { T } from './engine-tsl.ts';
import type { N } from './engine-tsl.ts';

const recordings = new Map<Stufe, Promise<Recording | null>>();

function recordingOf(room: Stufe): Promise<Recording | null> {
  let r = recordings.get(room);
  if (!r) {
    // Only the tablet has recordings; elsewhere compiling is quick.
    r = geraet() !== 'tablet' ? Promise.resolve(null) : fetch(`${import.meta.env.BASE_URL}tablet/shader/${room}.json`)
      .then((a) => (a.ok ? a.json() as Promise<Recording> : null)).catch(() => null);
    recordings.set(room, r);
  }
  return r;
}

/** A short number for a long text. */
export function digest(text: string): number {
  let h = text.length;
  for (let i = 0; i < text.length; i++) h = (Math.imul(h, 31) + text.charCodeAt(i)) | 0;
  return h;
}

/** Shader texts and whole pipelines that the system has been made to know since the page was opened. */
export const rehearsed = new Set<number>();
const built = new Set<string>();

/** A pipeline is built on a graphics device that lives as short as possible. */
interface Workshop { build(p: Piece): Promise<void>; close(): void }

/** So many pipelines are built before the workshop is torn down with everything that WebKit still holds for it. */
const BATCH = 12;
const AT_ONCE = 2;

/**
 * In a thread of its own, because ending a thread is the only way to have WebKit let go of the shader modules at once
 * (see Rehearsal). In the page they stayed until some garbage collection: 100 MB for one room.
 */
async function inThread(device: GPUDevice): Promise<Workshop | null> {
  const worker = new Worker(new URL('./engine-prepare.worker.ts', import.meta.url), { type: 'module' });
  const open = new Map<number, { resolve: () => void; reject: (e: Error) => void }>();
  let n = 0;
  const ready = await new Promise<boolean>((r) => {
    worker.onerror = () => r(false);
    worker.onmessage = ({ data }: MessageEvent<{ id: number; error?: string }>) => {
      if (data.id < 0) return r(!data.error);
      const job = open.get(data.id);
      open.delete(data.id);
      data.error ? job?.reject(new Error(data.error)) : job?.resolve();
    };
    worker.postMessage({ features: [...device.features] as GPUFeatureName[], byHand: compareByHand(device) } satisfies Start);
  });
  if (!ready) {
    worker.terminate();
    return null;
  }
  return {
    build: (p) => new Promise((resolve, reject) => {
      open.set(++n, { resolve, reject });
      worker.postMessage({ id: n, piece: p });
    }),
    close: () => {
      worker.terminate();
      for (const job of open.values()) job.resolve();
    },
  };
}

let threads = true;
const workshop = async (device: GPUDevice): Promise<Workshop> => {
  const w = threads ? await inThread(device) : null;
  threads = w !== null; // WebKit knows graphics in a thread only since Safari 26
  return w ?? { build: (p) => build(device, p), close: () => {} };
};

/**
 * Builds everything that is recorded for a room or for a stage of the second notebook and has not been built yet. What the system still knows from an earlier time
 * is done in no time.
 * @param go asked before each piece: false = wait
 * @param lost resolves when the device is lost
 * @returns true if all is done
 */
export async function prepareRoom(device: GPUDevice, room: Stufe, tell: (share: number) => void, go: () => boolean, lost: Promise<unknown>): Promise<boolean> {
  const rec = await recordingOf(room);
  if (!rec) {
    tell(1);
    return true;
  }
  let gone = false;
  let shop: Workshop | null = null;
  void lost.then(() => {
    gone = true;
    shop?.close();
  });
  const piece = (p: RecordedPipeline): Piece => {
    const groups = p.groups === 'auto' ? p.groups : p.groups.map((_, i) => i);
    return {
      pipeline: { ...p, groups, vertex: { ...p.vertex, module: 0 }, ...(p.fragment ? { fragment: { ...p.fragment, module: 1 } } : {}) },
      modules: [p.vertex.module, ...(p.fragment ? [p.fragment.module] : [])].map((i) => rec.modules[i]!), layouts: p.groups === 'auto' ? [] : p.groups.map((i) => rec.layouts[i]!),
    };
  };
  const text = (p: Piece): string => JSON.stringify([{ ...p.pipeline, name: '' }, p.modules.map((m) => [digest(m), m.length]), p.layouts]);
  // What takes long comes first, so that the bar does not get stuck near the end.
  const weight = (p: Piece): number => 3000 + p.modules.reduce((n, m) => n + m.length, 0);
  // The rooms have most of it in common.
  const todo = rec.pipelines.map(piece).filter((p) => !built.has(text(p))).sort((a, b) => weight(b) - weight(a));
  const all = todo.reduce((n, p) => n + weight(p), 0);
  let done = 0;
  while (todo.length && !gone) {
    if (!go()) {
      await new Promise((r) => setTimeout(r, 100));
      continue;
    }
    shop = await workshop(device);
    if (gone) shop.close();
    let n = 0;
    // Somebody who starts to play needs the memory: then this batch ends early.
    const work = async (): Promise<void> => {
      while (n < BATCH && !gone && go()) {
        const p = todo.shift();
        if (!p) return;
        n++;
        await shop!.build(p).catch((e) => console.warn(`[render] „${p.pipeline.name}“ lässt sich nicht vorbereiten:`, e)); // then the room has to compile it when it needs it
        if (gone) return;
        for (const m of p.modules) rehearsed.add(digest(m));
        built.add(text(p));
        done += weight(p);
        tell(Math.min(1, done / all));
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, work));
    shop.close();
  }
  if (gone) return false;
  recordings.delete(room); // two megabytes of text
  tell(1);
  return true;
}

const OF_THE_CAMERA = [
  'cameraProjectionMatrix', 'cameraProjectionMatrixInverse', 'cameraViewMatrix', 'cameraWorldMatrix', 'cameraNormalMatrix', 'cameraPosition', 'cameraViewport',
] as const;

/**
 * three makes the uniforms of the camera when a shader first asks for them, and lines up the uniforms that all shaders share
 * by age. What the text of a shader looks like would then depend on which one happened to be built before it, and a
 * recording would only fit those who play the levels in the same order. Asking for all of them once gives them a fixed place.
 */
export function lineUpCamera(): void {
  const camera = new THREE.PerspectiveCamera(); // only for the types: every frame brings its own
  for (const name of OF_THE_CAMERA) (T[name] as N).shaderNode.jsFunc({ camera, renderer: {} });
}
