import { build, Rehearsal } from './engine-rehearsal.ts';
import type { Piece } from './engine-rehearsal.ts';

export interface Start { features: GPUFeatureName[]; byHand: boolean }

/** First what the page knows about its device, then one pipeline after the other; see inThread() in engine-prepare.ts. */
let device: GPUDevice | null = null;

self.onmessage = async ({ data }: MessageEvent<Start | { id: number; piece: Piece }>) => {
  const id = 'features' in data ? -1 : data.id;
  try {
    if ('features' in data) {
      device = await (await navigator.gpu.requestAdapter())!.requestDevice({ requiredFeatures: data.features });
      new Rehearsal(device, false, data.byHand);
    } else await build(device!, data.piece);
    self.postMessage({ id });
  } catch (e) {
    self.postMessage({ id, error: e instanceof Error ? e.message : String(e) });
  }
};
