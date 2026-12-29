import type { Save } from '../game/save.ts';
import { tonfassung } from '../game/variante.ts';
import { button, h, wait } from './dom.ts';
import { icon } from './icons.ts';
import { onAudio, sound, voice } from './sound.ts';
import { onSystemVoice, systemVoice } from './systemstimme.ts';

export interface TaleHost {
  save: Save;
  calm(): boolean;
}
let host: TaleHost | null = null;
export const setupTales = (h: TaleHost): void => void (host = h);

/** Characters per second of the pen if the sound module does not say how long it takes. */
const PEN = 34;
/** Ink of the words that have not been read yet. */
const PALE = 0.36;
/** Pauses after punctuation, counted in characters. */
const weight = (w: string): number => w.length + (/[.!?…]["“]?$/.test(w) ? 9 : /[,;:]$/.test(w) ? 4 : 1);
const ENDS = /[.!?…]["“]?$/;

/**
 * Ways to tell a text: her recording, the pen that writes it (sound of `pur`, only by itself), or the voice of the device
 * for everything without a recording.
 */
type Way = 'aufnahme' | 'feder' | 'geraet';

let active: Tale | null = null;

/**
 * A text that can be read aloud. The whole text is in the page from the beginning, so screen readers and layout never
 * wait. While somebody reads, the words darken along; the pen uncovers them one by one. A click on the text completes it.
 */
export class Tale {
  readonly lines: HTMLParagraphElement[];
  /** Reads it aloud, or stops that; hidden if there is no voice for it. */
  readonly sign: HTMLButtonElement;
  private words: HTMLElement[] = [];
  private motions: Animation[] = [];
  private turn = 0;
  private asked = false;
  private way: Way | null = null;
  /** A voice has read it to the end. */
  heard = false;

  constructor(readonly id: string, text: string[], o: { hand?: boolean; sign?: string } = {}) {
    this.lines = text.map((t) => {
      const p = h('p', { class: o.hand === false ? null : 'hand' });
      t.split(/\s+/).forEach((w, i) => {
        const s = h('span', { class: 'wort' }, w);
        this.words.push(s);
        p.append(i ? ' ' : '', s);
      });
      return p;
    });
    this.sign = button({ icon: 'ton', name: 'Vorlesen', class: `btn vorlesen ${o.sign ?? ''}`, on: () => (active === this && this.way !== 'feder' ? this.stop() : this.read()) });
    this.sign.dataset['stimme'] = id;
    signs.set(this.sign, () => this.draw());
    this.draw();
  }

  private get recorded(): boolean {
    return tonfassung() === 'plus' && voice.has(this.id);
  }
  private draw(): void {
    // The pen is nothing to stop: while it writes, the sign still offers to read aloud.
    const on = active === this && this.way !== 'feder';
    this.sign.hidden = !this.recorded && !systemVoice.available;
    this.sign.classList.toggle('spricht', on);
    this.sign.replaceChildren(icon(on ? 'stopp' : 'ton'));
    this.sign.dataset['hint'] = on ? 'Anhalten' : 'Vorlesen';
    this.sign.setAttribute('aria-label', this.sign.dataset['hint']);
  }

  /** Clicking the paper completes the text. */
  on(paper: HTMLElement): void {
    paper.addEventListener('click', (e) => !(e.target as Element).closest('button, a') && this.complete());
  }

  /** By itself: with "Alles vorlesen" always, otherwise only the first time. True if told to the end. */
  async begin(): Promise<boolean> {
    if (host?.save.aloud) return this.offer();
    return host?.save.data.seen.includes(this.key) ? false : this.play(false);
  }
  /**
   * By itself, if the player likes to be read to. Whoever has switched that on hears everything; as the factory setting
   * it covers only what Adele has recorded. True if told to the end.
   */
  async offer(): Promise<boolean> {
    if (!host?.save.aloud) return false;
    const chosen = host.save.data.settings.aloud === true;
    return chosen || this.recorded ? this.play(chosen) : false;
  }
  /** Because the player wants to hear it. */
  read(): void {
    void this.play(true);
  }
  private get key(): string {
    return `${tonfassung() === 'plus' ? 'stimme' : 'feder'}:${this.id}`;
  }

  private async play(asked: boolean): Promise<boolean> {
    active?.stop();
    this.asked = asked;
    const way: Way | null = this.recorded ? 'aufnahme' : asked ? (systemVoice.available ? 'geraet' : null) : tonfassung() === 'pur' ? 'feder' : null;
    // Without motion there is no writing to accompany.
    if (!way || (way === 'feder' && calm())) return false;
    active = this;
    this.way = way;
    const mine = ++this.turn;
    this.draw();
    if (way === 'geraet') await this.aloud(mine);
    else await this.timed(mine, way === 'feder', asked);
    if (mine !== this.turn) return false;
    this.heard ||= (this.way as Way | null) !== 'feder';
    this.end();
    return true;
  }

  /** Recording or pen: the sound module says how long it takes. */
  private async timed(mine: number, pen: boolean, asked: boolean): Promise<void> {
    const { key } = this;
    const move = !calm();
    if (move) this.hold(pen ? 0 : PALE);
    const total = this.words.reduce((s, w) => s + weight(w.textContent), 0);
    const sounding = voice.speak(this.id);
    let seconds = await Promise.race([sounding, wait(pen ? 900 : 2500).then(() => -1)]);
    if (mine !== this.turn) return;
    if (pen) seconds = seconds > 0 ? seconds : total / PEN;
    // The recording is still on its way: the text does not wait for it any longer.
    const late = seconds < 0;
    if (late) {
      this.clear();
      seconds = await sounding;
      if (mine !== this.turn) return;
    }
    if (seconds > 0) host?.save.once(key);
    else {
      this.clear();
      if (!asked || !systemVoice.available) return;
      this.way = 'geraet';
      await this.aloud(mine);
      return;
    }
    if (move && !late) this.move(seconds, total, pen);
    await wait(seconds * 1000);
  }

  /** Voice of the device: it only tells when a sentence begins, so the words darken sentence by sentence. */
  private async aloud(mine: number): Promise<void> {
    const groups: HTMLElement[][] = [];
    for (const p of this.lines) {
      let g: HTMLElement[] = [];
      for (const w of p.querySelectorAll<HTMLElement>('.wort')) {
        g.push(w);
        if (!ENDS.test(w.textContent)) continue;
        groups.push(g);
        g = [];
      }
      if (g.length) groups.push(g);
    }
    const move = !calm();
    if (move) this.hold(PALE);
    // Recordings and the pen tell the music by themselves to step back.
    sound.hush(true);
    const of = new Map(this.words.map((w, i) => [w, i]));
    await systemVoice.speak(groups.map((g) => g.map((w) => w.textContent).join(' ')), host?.save.data.settings.volume.stimme ?? 1, (n) => {
      if (mine !== this.turn || !this.motions.length) return;
      for (const w of groups[n]!) {
        const i = of.get(w)!;
        this.motions[i]!.cancel();
        this.motions[i] = w.animate([{ opacity: PALE }, { opacity: 1 }], { duration: 260 });
      }
    });
    if (mine === this.turn) sound.hush(false);
  }

  private hold(opacity: number): void {
    this.clear();
    this.motions = this.words.map((w) => w.animate([{ opacity }, { opacity }], { duration: 1, fill: 'forwards' }));
  }
  private move(time: number, total: number, pen: boolean): void {
    this.clear();
    let at = 0;
    this.motions = this.words.map((w) => {
      const n = weight(w.textContent);
      const delay = (at / total) * time * 1000;
      const duration = Math.max(60, (Math.min(n, w.textContent.length + 1) / total) * time * 1000);
      at += n;
      // Before the pen arrives nothing may show, not even a swash that reaches out of the word to the left.
      return pen
        ? w.animate([{ clipPath: 'inset(-40% 120% -40% -20%)' }, { clipPath: 'inset(-40% -20% -40% -20%)' }], { delay, duration, fill: 'backwards' })
        : w.animate([{ opacity: PALE }, { opacity: 1 }], { delay, duration: Math.min(260, duration), fill: 'backwards' });
    });
  }
  private clear(): void {
    for (const m of this.motions) m.cancel();
    this.motions = [];
  }

  /** The whole text at once. The pen falls silent, a voice goes on. */
  complete(): void {
    if (tonfassung() === 'pur' && !this.asked) this.stop();
    else this.clear();
  }
  stop(): void {
    if (active !== this) return;
    this.turn++;
    voice.stop();
    systemVoice.stop();
    if (this.way === 'geraet') sound.hush(false);
    this.end();
  }
  private end(): void {
    this.clear();
    if (active === this) active = null;
    this.draw();
  }
}

const calm = (): boolean => host?.calm() ?? false;

export const stopTale = (): void => active?.stop();
/** Is a voice to be heard right now, or a pen? */
export const telling = (): boolean => active !== null;

const signs = new WeakMap<Element, () => void>();
const redraw = (): void => document.querySelectorAll('[data-stimme]').forEach((b) => signs.get(b)?.());
onAudio(redraw);
onSystemVoice(redraw);
// The clock of the words would run on in the background, the voice would not.
document.addEventListener('visibilitychange', () => document.hidden && stopTale());
