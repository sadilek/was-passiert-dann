/**
 * The game ships in one edition, `mix`: pictures, music, voice and sounds made with specialised models, the opening film
 * rendered with the game itself (docs/VARIANTEN.md). It is put together from two complete sets of media, `pur` and `plus`.
 * Where their files are at hand (development, `npm run build:pur`) `?variante=pur|plus` shows one of the two instead.
 * Physics, levels, 3D parts and rooms are the same in all of them.
 */
export type Fassung = 'pur' | 'plus';
export type Variante = 'mix' | Fassung;

const AUS: Record<Variante, { bild: Fassung; ton: Fassung }> = {
  mix: { bild: 'plus', ton: 'plus' },
  pur: { bild: 'pur', ton: 'pur' },
  plus: { bild: 'plus', ton: 'plus' },
};

/** The editions whose files are there, the default first. Filled in by the build (fassung-dateien.ts). */
declare const __FASSUNGEN__: Variante[];

/** What the address asks for, if it is there, otherwise the default. */
export const waehle = (adresse: string, da: Variante[]): Variante => {
  const v = new URLSearchParams(adresse).get('variante');
  return da.find((x) => x === v) ?? da[0] ?? 'pur';
};

const current = waehle(globalThis.location?.search ?? '', __FASSUNGEN__);

try {
  // Until December 2026 the player could choose between the two, and the choice was kept here. It no longer counts.
  window.localStorage.removeItem('wpd.variante');
} catch {
  // Blocked storage, or no browser at all: nothing was kept either.
}

export const variante = (): Variante => current;
/** Where drawings and the pictures on the walls come from. */
export const bildfassung = (): Fassung => AUS[current].bild;
/** Where music, voice, sounds and the sound of the rooms come from. */
export const tonfassung = (): Fassung => AUS[current].ton;
