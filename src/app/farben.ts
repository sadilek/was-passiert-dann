import type { Engine } from '../render/engine.ts';
import type { WorldId } from '../sim/types.ts';
import { darfLaden, naechstesLevel, Wert } from './index.ts';
import { reihenfolge, ZIMMER } from './zimmer.ts';
import type { Stufe } from './zimmer.ts';

/** Share of the time: four rooms have nearly all shaders in common, so the first one takes long and the others are quick. */
const GEWICHT: Record<WorldId, number> = { werkstatt: 0.5, dachboden: 0.05, kueche: 0.05, labor: 0.35, sternwarte: 0.05 };

/** A stage of the second notebook only has what no room has, see tools/shader-aufnahme.ts. */
const ETAPPE = 0.03;

const stand = new Wert<number | null>(null);
/** 0…1 while the shaders of all rooms are being prepared and that takes longer than a moment, otherwise null. */
export const farben = stand.get;
export const onFarben = stand.on;

/**
 * Prepares the shaders of all rooms and stages at every start. Whether the system still knows them from the last time cannot be
 * asked, so nothing is remembered: if it does, this is over at once.
 */
export class Farben {
  /** 0…1 per room and stage, as far as known. */
  readonly raeume: Partial<Record<Stufe, number>> = {};
  /** All that is to be done. */
  private folge: Stufe[] = ZIMMER;
  private reihe: Promise<void> = Promise.resolve();
  private seit = 0;

  constructor(private engine: Engine) {}

  /** 0…1 of the time for all rooms. */
  get anteil(): number {
    return ZIMMER.reduce((s, z) => s + GEWICHT[z] * (this.raeume[z] ?? 0), 0);
  }

  /** The same with the stages of the second notebook. */
  private get gesamt(): number {
    const post = this.folge.filter((s) => !(ZIMMER as Stufe[]).includes(s));
    return (this.anteil + post.reduce((n, s) => n + ETAPPE * (this.raeume[s] ?? 0), 0)) / (1 + ETAPPE * post.length);
  }

  /** Seconds until all rooms are done if it goes on like this without a pause; null = not known yet. */
  get rest(): number | null {
    const n = this.anteil, t = (performance.now() - this.seit) / 1000;
    return n > 0.9999 ? 0 : this.seit && n > 0.03 && t > 3 ? (t * (1 - n)) / n : null;
  }

  /** One after the other, never two at once. @param immer do not wait for a quiet moment (the page for setting up covers everything) */
  raum(w: Stufe, immer: () => boolean = () => false): Promise<void> {
    return (this.reihe = this.reihe.then(async () => {
      if (this.raeume[w] === 1) return;
      const von = performance.now();
      this.seit ||= von;
      const melde = (n: number) => {
        this.raeume[w] = Math.min(0.999, n);
        if (performance.now() - von > 1000 || stand.get() !== null) stand.set(this.gesamt);
      };
      melde(0);
      try {
        // Cut short means that the graphics were lost: once more when they are back, but not forever.
        for (let i = 0; i < 3; i++) {
          if (await this.engine.vorbereiten(w, melde, () => immer() || darfLaden())) break;
          await new Promise((r) => setTimeout(r, 3000));
        }
      } catch (e) {
        console.info('[app] Vorbereiten:', w, e instanceof Error ? e.message : e);
      }
      this.raeume[w] = 1; // either way the room itself translates whatever is still missing
    }));
  }

  async alle(immer?: () => boolean): Promise<void> {
    const [level, { LEVELS }] = await Promise.all([naechstesLevel(), import('../levels/index.ts')]);
    this.folge = reihenfolge(level, LEVELS);
    for (const w of this.folge) await this.raum(w, immer);
    stand.set(null);
  }
}
