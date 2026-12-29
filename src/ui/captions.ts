import { getPart, hasPart } from '../sim/index.ts';
import type { SimEvent } from '../sim/index.ts';
import { h } from './dom.ts';

const STUFF: Record<string, string> = {
  holz: 'Holz', metall: 'Metall', stahl: 'Stahl', glas: 'Glas', gummi: 'Gummi', stein: 'Stein', stoff: 'Stoff', papier: 'Papier',
  plastik: 'Kunststoff', eis: 'Eis',
};
const name = (e: SimEvent) => (hasPart(e.partType) ? getPart(e.partType).name : 'Etwas');

export function text(e: SimEvent): string | null {
  switch (e.type) {
    case 'impact': {
      if (e.strength < 0.7) return null;
      const [a, b] = [STUFF[String(e.data?.['a'])] ?? '', STUFF[String(e.data?.['b'])] ?? ''];
      return a && b ? `${a} schlägt auf ${b}` : 'Aufprall';
    }
    case 'ring': return `${name(e)} läutet`;
    case 'trigger': return `${name(e)} löst aus`;
    case 'click': return 'Schalter klickt';
    case 'signal': return e.data?.['on'] ? 'Strom summt' : 'Strom verstummt';
    case 'ignite': return `${name(e)} zischt und brennt`;
    case 'extinguish': return 'Flamme erlischt';
    case 'explode': return 'Lauter Knall';
    case 'launch': return `${name(e)} faucht los`;
    case 'pop': return `${name(e)} platzt`;
    case 'cut': return 'Faden reißt';
    case 'melt': return 'Eis tropft';
    case 'bounce': return `${name(e)} federt`;
    default: return null;
  }
}

/** Subtitles for sounds: at most three lines, repeats are counted instead of repeated. */
export class Captions {
  readonly el = h('ul', { class: 'untertitel', 'aria-label': 'Geräusche' });
  on = false;
  private lines: { text: string; n: number; at: number; el: HTMLLIElement }[] = [];

  event(e: SimEvent): void {
    if (!this.on) return;
    const t = text(e);
    if (!t) return;
    const now = performance.now();
    const old = this.lines.find((l) => l.text === t);
    if (old) {
      if (now - old.at < 60) return;
      old.n++;
      old.at = now;
      old.el.textContent = `${t} (${old.n}×)`;
      return;
    }
    const el = h('li', {}, t);
    this.el.append(el);
    this.lines.push({ text: t, n: 1, at: now, el });
    if (this.lines.length > 3) this.lines.shift()!.el.remove();
  }

  frame(): void {
    const now = performance.now();
    this.lines = this.lines.filter((l) => {
      if (now - l.at < 2600) return true;
      l.el.remove();
      return false;
    });
  }
  clear(): void {
    this.lines = [];
    this.el.replaceChildren();
  }
}
