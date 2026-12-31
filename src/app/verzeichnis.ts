import type { Geraet } from '../game/geraet.ts';

/** Which device needs a file: 0 = both, 1 = only the tablet, 2 = only the computer. */
export type Satz = 0 | 1 | 2;

/** Every file of a build, written by src/app/build.ts into dateien.json and sw.js. */
export interface Verzeichnis {
  version: string;
  /** Needed to start at all; part of installing the service worker. */
  kern: string[];
  /** path → hash of the contents, bytes, set */
  dateien: Record<string, [hash: string, bytes: number, satz: Satz]>;
}
export interface Datei { pfad: string; hash: string; bytes: number }

/** Requests with this header go straight to the network, past the service worker. */
export const NETZ = 'x-wpd-netz';
/** Folder of the build that only `?messlauf` reads: neither kept for playing offline nor part of the version. */
export const NUR_MESSLAUF = 'tablet-klein/';
/** Published next to the game, never loaded by it: start pictures (iPadOS fetches them when the app is installed), the picture for links, the README's video. */
export const NEBENBEI = /^symbole\/(start-|vorschau)|^video\//;
/** Marks that a version was once completely on the device. */
export const FERTIG = 'fertig';

/**
 * Files are stored by the hash of their contents. A new version therefore fetches only what has changed, and a broken
 * download never replaces anything.
 */
export const speicherName = (scope: string): string => `wpd ${new URL(scope).pathname}`;
export const speicherUrl = (scope: string, hash: string): string => new URL(`__inhalt/${hash}`, scope).href;

export function dateienFuer(v: Verzeichnis, geraet: Geraet): Datei[] {
  const fremd = geraet === 'tablet' ? 2 : 1;
  return Object.entries(v.dateien).filter(([, d]) => d[2] !== fremd).map(([pfad, [hash, bytes]]) => ({ pfad, hash, bytes }));
}

/** First 16 hex digits of SHA-256, as in build.ts. */
export async function hashVon(data: ArrayBuffer): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return Array.from(h.subarray(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Nothing may wait for a worker or for the browser's store without a limit: one that is being replaced may never answer. */
export function frist<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<never>((_, fail) => setTimeout(() => fail(new Error('Der Browser antwortet nicht')), ms))]);
}

/** Asks a service worker which version it has. */
export function verzeichnisVon(w: ServiceWorker, ms = 10_000): Promise<Verzeichnis> {
  return frist(new Promise((done) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = (e: MessageEvent<Verzeichnis>) => done(e.data);
    w.postMessage('verzeichnis', [port2]);
  }), ms);
}

/** What goes into the cache: just the type, so that every later answer looks the same. */
export function antwort(data: ArrayBuffer, von: Response, pfad: string): Response {
  // Not every server knows this type.
  const type = pfad.endsWith('.avif') ? 'image/avif' : (von.headers.get('content-type') ?? 'application/octet-stream');
  return new Response(data, { headers: { 'content-type': type, 'content-length': String(data.byteLength) } });
}
