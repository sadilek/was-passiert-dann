import { onVorrat, vorrat } from '../app/index.ts';
import type { Farben } from '../app/farben.ts';
import { ZIMMER } from '../app/zimmer.ts';
import { h } from './dom.ts';
import { icon } from './icons.ts';
import { raum } from './texte.ts';

/** Setting up: share of the files, the rest are the shaders. Which of them takes longer depends on the network. */
const FILES = 0.6;

/**
 * Loading screen with real progress. Each stage has a weight; inside a stage the bytes that `fetch` has delivered count,
 * and in the room, once the graphics card is watched, also its shaders: with the files on the device they take longer.
 * The markup is in index.html so that it is visible before any script has loaded.
 */
const STAGES = { code: 0.12, physik: 0.08, bild: 0.12, raum: 0.48, teile: 0.2 } as const;
export type Stage = keyof typeof STAGES;
const WORDS: Record<Stage, string> = {
  code: 'Licht an', physik: 'Schwerkraft einstellen', bild: 'Fenster putzen', raum: 'Werkstatt aufschließen', teile: 'Teile auspacken',
};

type Stand = { fertig: number; gesamt: number };

/** Counts what a stretch of loading consists of: bytes from now on and, if given, shaders. */
export class LoadMeter {
  private got = 0;
  private want = 0;
  readonly stop: () => void;

  constructor(private changed: () => void = () => {}) {
    const original = globalThis.fetch;
    const mine = async (...a: Parameters<typeof fetch>) => {
      const r = await original(...a);
      // Compressed on the way, the length says nothing about what arrives here; our own server then tells the real one.
      const size = Number(r.headers.get('x-bytes') ?? r.headers.get('content-length'));
      if (!r.body || r.status !== 200 || !size) return r;
      this.want += size;
      this.changed();
      const body = r.body.pipeThrough(new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
        transform: (chunk, c) => {
          this.got += chunk.length;
          this.changed();
          c.enqueue(chunk);
        },
      }));
      return new Response(body, { status: r.status, statusText: r.statusText, headers: r.headers });
    };
    globalThis.fetch = mine;
    this.stop = () => {
      if (globalThis.fetch === mine) globalThis.fetch = original;
    };
  }

  reset(): void {
    this.got = this.want = 0;
  }
  get files(): number {
    return this.want ? Math.min(1, this.got / this.want) : 0;
  }
  /** 0…0.95. With the files on the device the shaders take longer, so they count more. */
  of(shaders: Stand | null): number {
    return 0.95 * (shaders ? 0.4 * this.files + 0.6 * (shaders.gesamt ? Math.min(1, shaders.fertig / shaders.gesamt) : 0) : this.files);
  }
}

export class Loader {
  private el = document.querySelector<HTMLElement>('#laden')!;
  private bar = this.el.querySelector<HTMLElement>('.fuellstand')!;
  private word = this.el.querySelector<HTMLElement>('.schritt')!;
  private done = 0;
  private stage: Stage = 'code';
  private meter = new LoadMeter(() => this.draw());
  private shown = 0;
  private shaders: (() => Stand) | null = null;
  private clock: ReturnType<typeof setInterval> | undefined;
  /** Everything is ready, only the player's first click is missing. */
  waiting = false;
  private rooms: HTMLElement | null = null;
  private farben: Farben | null = null;

  /**
   * The very first start on a tablet: everything is fetched and prepared once, room by room. The player may enter as soon
   * as the workshop is ready; what is missing then follows whenever nobody plays.
   */
  setUp(): void {
    this.rooms = h('ul', { class: 'zimmer' });
    this.word.after(this.rooms);
    this.el.classList.add('einrichten');
    const stop = onVorrat(() => this.setUpDraw());
    this.clock = setInterval(() => (this.el.isConnected ? this.setUpDraw() : (stop(), clearInterval(this.clock))), 250);
    this.setUpDraw();
  }
  /** The shaders count as well from now on. */
  colours(f: Farben): void {
    this.farben = f;
  }
  private setUpDraw(): void {
    const v = vorrat(), colours = this.farben;
    const of = (z: (typeof ZIMMER)[number]) => FILES * v.raeume[z] + (1 - FILES) * (colours?.raeume[z] ?? 0);
    this.shown = Math.max(this.shown, FILES * v.haus + (1 - FILES) * (colours?.anteil ?? 0));
    this.set(this.shown);
    this.rooms!.replaceChildren(...ZIMMER.map((z) => {
      const n = of(z), done = n > 0.9999;
      return h('li', { class: done ? 'offen' : n > 0 ? 'halb' : '' }, h('span', {}, raum(z).titel), done ? icon('haken') : h('small', {}, n > 0 ? `${Math.floor(n * 100)} %` : ''));
    }));
    this.rooms!.hidden = this.waiting && !v.aktiv; // nothing can be stored here
    const all = ZIMMER.every((z) => of(z) > 0.9999);
    // Both go on at the same time.
    const minutes = v.rest === null || !colours || colours.rest === null ? 0 : Math.ceil(Math.max(v.rest, colours.rest) / 60);
    this.el.classList.toggle('pausiert', v.pausiert); // standing still is right now: for the alarm clock in index.html
    this.say(v.pausiert ? 'Kein Internet. Sobald es wieder da ist, geht es weiter.'
      : all ? 'Alle Zimmer sind offen.'
      : this.waiting && !v.aktiv ? ''
      : this.waiting ? 'Die Werkstatt ist offen. Die anderen Zimmer gehen auf, wenn du Pause machst.'
      : `Adeles Haus wird aufgeschlossen. Das dauert nur beim ersten Mal${minutes ? `, noch etwa ${minutes === 1 ? 'eine Minute' : `${minutes} Minuten`}` : ''}.`);
  }
  private say(text: string): void {
    if (this.word.textContent !== text) this.word.textContent = text;
  }

  /** From now on shaders count as well. */
  watch(shaders: () => Stand): void {
    if (this.rooms) return;
    this.shaders = shaders;
    this.clock = setInterval(() => this.draw(), 100);
  }

  picture(img: HTMLElement | null): void {
    if (img) this.el.prepend(img);
  }

  /** Enters a stage; everything before it counts as finished. */
  enter(s: Stage): void {
    this.done = 0;
    for (const [k, w] of Object.entries(STAGES)) {
      if (k === s) break;
      this.done += w;
    }
    this.stage = s;
    this.meter.reset();
    if (this.rooms) return;
    this.word.textContent = WORDS[s];
    this.draw();
  }

  private draw(): void {
    if (this.rooms) return;
    const stand = this.shaders?.() ?? null, inside = this.meter.of(stand);
    if (stand?.gesamt && this.meter.files === 1 && !this.waiting && this.stage === 'raum') this.word.textContent = 'Farben anrühren';
    this.shown = Math.max(this.shown, this.done + STAGES[this.stage] * inside);
    this.set(this.shown);
  }
  private set(v: number): void {
    this.bar.style.scale = `${v.toFixed(3)} 1`;
    this.bar.parentElement!.setAttribute('aria-valuenow', String(Math.round(v * 100)));
  }

  /** Waits for a click or a key: before that, browsers do not let a film make a sound. */
  async gate(label: string): Promise<void> {
    if (!this.rooms) {
      clearInterval(this.clock);
      this.set(1);
      this.word.textContent = '';
      if (navigator.userActivation?.hasBeenActive) return;
    }
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'taste haupt', textContent: label });
    this.el.classList.add('bereit');
    this.rooms ? this.rooms.after(b) : this.word.replaceChildren(b);
    b.focus({ preventScroll: true });
    this.waiting = true;
    const stop = new AbortController();
    await new Promise<void>((resolve) => {
      (this.rooms ? b : this.el).addEventListener('click', () => resolve(), { signal: stop.signal });
      window.addEventListener('keydown', (e) => {
        if (/^(Shift|Alt|AltGraph|Control|Meta|Tab|CapsLock|Escape|v|V|F\d+)$/.test(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
        // Otherwise the same key would also press the first button of what comes next.
        e.preventDefault();
        resolve();
      }, { signal: stop.signal });
    });
    stop.abort();
    this.waiting = false;
  }

  finish(): void {
    clearInterval(this.clock);
    this.meter.stop();
    this.set(1);
    this.el.classList.add('fertig');
    setTimeout(() => this.el.remove(), 1200);
  }

  fail(title: string, text: string): void {
    clearInterval(this.clock);
    this.meter.stop();
    this.el.classList.add('fehler');
    this.word.replaceChildren(Object.assign(document.createElement('strong'), { textContent: title }), document.createElement('br'), text);
  }
}
