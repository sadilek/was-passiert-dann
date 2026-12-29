import { installiert } from './index.ts';

/**
 * In the browser of a telephone held sideways the bars at the top and at the bottom leave 250 pixels for the table. So there the
 * first tap makes the page fill the screen and turns it sideways, even if the telephone is not to turn by itself. Whoever leaves
 * that is left alone; a button leads back. An iPhone cannot do it and has to put the game on the home screen instead.
 *
 * `data-vollbild` at the root: this is a telephone, and the browser still takes its share. Then the button is worth showing.
 */
export const vollbildGeht = (): boolean => document.fullscreenEnabled && !installiert();
export const imVollbild = (): boolean => document.fullscreenElement !== null;

const telefon = (): boolean => matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 500;

export async function vollbild(an = true): Promise<void> {
  try {
    if (!an) return await document.exitFullscreen();
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    if (telefon()) await (screen.orientation as { lock?(o: string): Promise<void> }).lock?.('landscape');
  } catch {
    // Not allowed at the moment, or it does not turn. The game goes on as it is.
  }
}

/** Call once at the start. */
export function vollbildBeimTippen(): void {
  if (!telefon() || !vollbildGeht()) return;
  let von = true, weg = -Infinity;
  const zeig = (): void => { document.documentElement.toggleAttribute('data-vollbild', !imVollbild()); };
  zeig();
  const knopf = Object.assign(document.createElement('button'), { type: 'button', className: 'taste haupt vollbild', textContent: 'Quer im Vollbild spielen' });
  document.querySelector('#drehen')?.append(knopf);
  knopf.addEventListener('click', () => void vollbild());
  document.addEventListener('visibilitychange', () => { if (document.hidden) weg = performance.now(); });
  document.addEventListener('fullscreenchange', () => {
    zeig();
    // Changing to another app ends it as well, and that does not mean anything.
    if (!imVollbild()) setTimeout(() => { von &&= imVollbild() || document.hidden || performance.now() - weg < 2000; }, 1000);
  });
  document.addEventListener('click', (e) => {
    if (von && !imVollbild() && !(e.target as Element).closest?.('a, .vollbild')) void vollbild();
  }, { capture: true });
}
