import { build, Rehearsal } from './engine-rehearsal.ts';
import type { Piece } from './engine-rehearsal.ts';

/** First the features of the page's device, then one pipeline after the other; see inThread() in engine-prepare.ts. */
let device: GPUDevice | null = null;

self.onmessage = async ({ data }: MessageEvent<GPUFeatureName[] | { id: number; piece: Piece }>) => {
  const id = Array.isArray(data) ? -1 : data.id;
  try {
    if (Array.isArray(data)) {
      device = await (await navigator.gpu.requestAdapter())!.requestDevice({ requiredFeatures: data });
      new Rehearsal(device, false);
    } else await build(device!, data.piece);
    self.postMessage({ id });
  } catch (e) {
    self.postMessage({ id, error: e instanceof Error ? e.message : String(e) });
  }
};
