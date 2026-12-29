import type { Mixer } from './mixer.ts';

type Hit = [sound: string, level: number, rate?: number];

/** Names used by the interface (German) plus the ones from the sound brief. */
export const UI: Record<string, Hit[]> = {
  hover: [['ui_hover', -36]],
  klick: [['ui_klick', -27]],
  greifen: [['ui_greifen', -26]],
  nehmen: [['ui_greifen', -26]],
  einrasten: [['ui_einrasten', -24]],
  setzen: [['ui_einrasten', -24]],
  raster: [['ui_raster', -33]],
  drehen: [['ui_drehen', -27]],
  ungueltig: [['ui_ungueltig', -25]],
  loeschen: [['ui_loeschen', -26]],
  rueckgaengig: [['ui_greifen', -28, 0.84]],
  blaettern: [['ui_seite', -24]],
  seite: [['ui_seite', -24]],
  auf: [['ui_seite', -26, 0.94]],
  zu: [['ui_seite', -29, 1.12]],
  start: [['ui_start', -21]],
  zurueck: [['ui_zurueck', -24]],
  stern: [['ui_stern', -19]],
  tipp: [['ui_tipp', -22]],
  // The music already answers with its finale.
  geschafft: [],
};
/** Dragging across the grid must not rattle. */
const PAUSE: Record<string, number> = { raster: 0.045, hover: 0.06, ungueltig: 0.15, drehen: 0.05 };

export class UiSounds {
  private last = new Map<string, number>();
  private star = 0;

  constructor(private mixer: Mixer) {}

  play(name: string): void {
    const hits = UI[name];
    if (!hits) return;
    const now = this.mixer.ctx.currentTime;
    const before = this.last.get(name) ?? -9;
    if (now - before < (PAUSE[name] ?? 0)) return;
    this.last.set(name, now);
    // Three stars in a row climb a chord.
    this.star = name === 'stern' && now - before < 1.5 ? Math.min(2, this.star + 1) : 0;
    for (const [sound, level, rate] of hits) {
      this.mixer.play(sound, {
        level, bus: 'ui', rate: (rate ?? 1) * (name === 'stern' || name === 'start' ? 1 : 0.98 + Math.random() * 0.04),
        ...(name === 'stern' ? { variant: this.star } : {}),
      });
    }
  }
}
