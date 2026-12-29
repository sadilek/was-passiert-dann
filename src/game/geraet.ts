import tabletDateien from './tablet-dateien.json';

/**
 * Two sets of files (docs/IPAD.md): 'rechner' uses public/ as it is, 'tablet' prefers the small copies in public/tablet/.
 * Phones count as tablets. For testing: `?geraet=tablet`.
 */
export type Geraet = 'tablet' | 'rechner';

let current: Geraet | undefined;

export function geraet(): Geraet {
  return (current ??= detect());
}

function detect(): Geraet {
  if (typeof navigator === 'undefined' || typeof location === 'undefined') return 'rechner'; // Node: tests and tools
  const url = new URLSearchParams(location.search).get('geraet');
  if (url === 'tablet' || url === 'rechner') return url;
  const ua = navigator.userAgent;
  if (/iPad|iPhone|iPod|Android/.test(ua)) return 'tablet';
  // iPadOS pretends to be a Mac; no Mac has a touch screen.
  return /Macintosh/.test(ua) && navigator.maxTouchPoints > 1 ? 'tablet' : 'rechner';
}

/** Written by `npm run tablet`: every path below public/tablet/. */
const small: ReadonlySet<string> = new Set(tabletDateien);

/** Only `?messlauf` turns this on: rooms come from public/tablet-klein/, to see what the sharp textures cost. */
let klein = false;
export function kleineTexturen(an: boolean): void {
  klein = an;
}

let astc = true;
/** The pictures in the small models are ASTC, which tablets read and most graphics cards of computers do not. Those get the big models. */
export function ohneAstc(): void {
  astc = false;
}

/**
 * Path of a file for this device, relative to public/: `datei('envs/labor/room.glb')` → 'tablet/envs/labor/room.glb' on
 * the tablet if that copy exists, otherwise the path itself. Put `import.meta.env.BASE_URL` in front of the result, not
 * of the argument.
 */
export function datei(pfad: string): string {
  if (geraet() !== 'tablet' || (!astc && pfad.endsWith('.glb'))) return pfad;
  // Drawings are smaller as AVIF, which every tablet with WebGPU can read.
  const p = [pfad, pfad.replace(/\.webp$/, '.avif')].find((x) => small.has(x));
  return p ? `${klein && p.startsWith('envs/') ? 'tablet-klein' : 'tablet'}/${p}` : pfad;
}
