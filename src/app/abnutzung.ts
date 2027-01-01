import { geraet } from '../game/geraet.ts';

/**
 * With every start something stays behind in WebKit, in the page as well as in the graphics process, and only the end of the
 * page brings it back. The game itself keeps nothing. iPadOS ends the graphics process at 300 MB, and then the picture goes
 * dark in the middle of the game (docs/IPAD.md, „Seite erneuern“). So a page that has been played in for long is replaced by
 * a new one before that, when it disturbs nobody: as a level opens, or as the game comes back from the background.
 * `?frisch=0` turns that off, for measuring.
 */

/** So many starts, or so much time in front, and the next level opens in a new page. */
const STARTS = 100, MINUTEN = 45;
/** After such a break nobody minds a few seconds more, so a third of that is enough. */
const PAUSE_MINUTEN = 5;
/** Whoever sticks to one and the same level that much longer gets the new page between two starts. */
export const LANGE = 2;

export class Abnutzung {
  private starts = 0;
  private sekunden = 0;
  private weg: number | null = null;

  /** @param betrifft only WebKit on a tablet has the limit; every browser on an iPad is WebKit */
  constructor(private betrifft = geraet() === 'tablet' && !/Android/.test(navigator.userAgent) && !/[?&]frisch=0\b/.test(location.search)) {}

  start(): void {
    this.starts++;
  }
  frame(dt: number): void {
    this.sekunden += dt;
  }
  /** The game goes to the background (true) or comes back. @returns whether a new page is due after this break */
  hintergrund(verdeckt: boolean, jetzt = Date.now()): boolean {
    if (verdeckt) {
      this.weg ??= jetzt;
      return false;
    }
    const pause = this.weg === null ? 0 : jetzt - this.weg;
    this.weg = null;
    return pause >= PAUSE_MINUTEN * 60_000 && this.faellig(1 / 3);
  }
  /** @param anteil of the usual limits */
  faellig(anteil = 1): boolean {
    return this.betrifft && (this.starts >= STARTS * anteil || this.sekunden >= MINUTEN * 60 * anteil);
  }
}
