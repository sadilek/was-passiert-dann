import { vollbild } from '../app/vollbild.ts';
import { getPart } from '../sim/index.ts';
import type { LevelDef } from '../sim/index.ts';
import { button, clamp, h, replay } from './dom.ts';
import { icon } from './icons.ts';
import type { Cover } from './stage.ts';
import { Tale } from './tale.ts';
import { levelId } from './texte.ts';

export interface HudHost {
  journal(): void;
  settings(): void;
  undo(): void;
  redo(): void;
  clear(): void;
  hint(): void;
  machines(): void;
  rooms(): void;
  go(): void;
  speed(v: number): void;
  follow(on: boolean): void;
  story(): void;
  /** 1 closer, -1 farther, 0 back to the seat. */
  look(d: 1 | 0 | -1): void;
  /** From straight above, and back again. */
  above(): void;
}
export const SPEEDS: [number, string, string][] = [[0.25, '¼', 'Viertel Tempo'], [0.5, '½', 'Halbes Tempo'], [1, '1', 'Normales Tempo'], [2, '2', 'Doppeltes Tempo']];

/** Only to be seen on a telephone, as long as the browser takes up half of the height (src/app/vollbild.ts). */
export const fullscreenButton = (): HTMLButtonElement => button({ icon: 'vollbild', name: 'Vollbild', class: 'btn vollbild', on: () => void vollbild() });

/** Pixels between the line above the shelf and whatever it makes way for. */
const CLEAR = 8;

/** Permanent controls around the scene: enamel and brass. Everything on paper lives elsewhere. */
export class Hud {
  readonly top = h('header', { class: 'kopf' });
  readonly knob: HTMLButtonElement;
  readonly run = h('div', { class: 'fahrt', role: 'group', 'aria-label': 'Lauf' });
  /** Closer, farther, everything: for players without wheel and keys. */
  readonly view = h('div', { class: 'blicke', role: 'group', 'aria-label': 'Blick' });
  /** Title and goal of the level, to be read aloud. */
  goal: Tale | null = null;
  readonly note = h('div', { class: 'meldung', role: 'status' });
  readonly reason = h('div', { class: 'grund', 'aria-hidden': 'true' });
  readonly live = h('div', { class: 'nur-vorlesen', 'aria-live': 'polite' });
  private aboveB: HTMLButtonElement;
  private undoB: HTMLButtonElement;
  private redoB: HTMLButtonElement;
  private clearB: HTMLButtonElement;
  private hintB: HTMLButtonElement;
  private boxB: HTMLButtonElement;
  private roomB: HTMLButtonElement;
  /** One sign for each thing to do, if a level asks for several. They light up during the run. */
  private jobs: HTMLLIElement[] = [];
  private title: HTMLButtonElement;
  private task = h('div', { class: 'aufgabe' });
  private speeds: HTMLInputElement[] = [];
  private followI: HTMLInputElement;
  private knobText = h('span', {}, 'Start');
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private host: HudHost, private picture: (p: { part: string; params?: Record<string, string | number | boolean> }) => HTMLElement) {
    this.title = h('button', { type: 'button', class: 'worum', onclick: () => host.story() });
    this.undoB = button({ icon: 'zurueck', name: 'Rückgängig', key: 'Strg + Z', on: () => host.undo() });
    this.redoB = button({ icon: 'vor', name: 'Wiederholen', key: 'Strg + Umschalt + Z', on: () => host.redo() });
    this.clearB = button({ icon: 'leeren', name: 'Tisch leeren', on: () => host.clear() });
    this.hintB = button({ icon: 'tipp', name: 'Tipp', key: 'T', on: () => host.hint() });
    this.boxB = button({ icon: 'speichern', label: 'Speichern', name: 'Meine Maschinen', class: 'btn wort', on: () => host.machines() });
    this.roomB = button({ icon: 'welt', label: 'Raum', name: 'Anderer Raum', class: 'btn wort', on: () => host.rooms() });
    this.top.append(
      button({ icon: 'tagebuch', name: 'Tagebuch', class: 'btn frei', on: () => host.journal() }), this.task,
      h('div', { class: 'werkzeug', role: 'toolbar', 'aria-label': 'Aufbau' }, this.undoB, this.redoB, this.clearB),
      h('div', { class: 'werkzeug' }, this.hintB, this.roomB, this.boxB, fullscreenButton(), button({ icon: 'einstellungen', name: 'Einstellungen', on: () => host.settings() })),
    );
    new ResizeObserver(() => this.fit()).observe(this.task);
    this.aboveB = button({ icon: 'oben', name: 'Von oben', key: 'A', on: () => host.above() });
    this.above(false);
    this.view.append(
      this.aboveB, button({ icon: 'naeher', name: 'Näher heran', class: 'btn lupe', on: () => host.look(1) }), button({ icon: 'ferner', name: 'Weiter weg', class: 'btn lupe', on: () => host.look(-1) }),
      button({ icon: 'blick', name: 'Alles zeigen', on: () => host.look(0) }),
    );
    this.knob = h('button', { type: 'button', class: 'startknopf', 'aria-keyshortcuts': 'Space', onclick: () => host.go() },
      h('span', { class: 'scheibe' }, icon('start', 'ico zeichen')), this.knobText);
    this.followI = h('input', { type: 'checkbox', role: 'switch', onchange: () => host.follow(this.followI.checked) });
    this.run.append(
      h('fieldset', { class: 'wahl tempo' }, h('legend', { class: 'nur-vorlesen' }, 'Tempo'), ...SPEEDS.map(([v, t, name]) => {
        const i = h('input', { type: 'radio', name: 'tempo', 'aria-label': name, onchange: () => host.speed(v) });
        this.speeds.push(i);
        return h('label', { 'data-hint': name }, i, h('span', {}, t));
      })),
      h('label', { class: 'folge', 'data-hint': 'Kamera folgt', 'data-key': 'F' }, this.followI, icon('folgen'), h('span', { class: 'nur-vorlesen' }, 'Kamera folgt')),
    );
  }

  /** Tells the stylesheet where the goal ends: Adele's slip lies below it, however many lines it takes. */
  private fit(): void {
    if (this.task.offsetHeight) document.documentElement.style.setProperty('--aufgabe', `${this.top.offsetTop + this.task.offsetTop + this.task.offsetHeight}px`);
  }

  level(l: LevelDef, sandbox: boolean, name?: string): void {
    this.title.replaceChildren(...(sandbox
      ? [h('strong', {}, name ?? 'Freies Bauen')]
      : [h('strong', {}, h('span', { class: 'zahl' }, String(l.n)), l.title), h('span', { class: 'ziel' }, l.goalText)]));
    this.title.disabled = sandbox;
    this.goal = sandbox ? null : new Tale(`${levelId(l.n)}-ziel`, [/[.!?]$/.test(l.title) ? l.title : `${l.title}.`, l.goalText]);
    this.jobs = l.goal.length < 2 ? [] : l.goal.map((g) => {
      const p = l.fixed.find((f) => f.id === g.part)!;
      return h('li', { 'data-teil': getPart(p.part).name }, this.picture(p), icon('haken'));
    });
    this.done([]);
    this.task.replaceChildren(this.title, this.jobs.length ? h('ul', { class: 'auftraege', 'aria-label': 'Aufträge' }, ...this.jobs) : '', this.goal?.sign ?? '');
    this.fit();
    this.hintB.hidden = sandbox;
    this.boxB.hidden = !sandbox;
    this.roomB.hidden = !sandbox;
  }
  /** Which of several things to do have been done in this run. */
  done(list: boolean[]): void {
    this.jobs.forEach((li, i) => {
      const on = list[i] === true;
      if (li.classList.contains('da') === on && li.hasAttribute('aria-label')) return;
      li.classList.toggle('da', on);
      li.setAttribute('aria-label', `${li.dataset['teil']}: ${on ? 'geschafft' : 'noch offen'}`);
    });
  }

  history(undo: boolean, redo: boolean, any: boolean): void {
    // aria-disabled keeps the focus where it is when the last step has been taken back.
    this.undoB.setAttribute('aria-disabled', String(!undo));
    this.redoB.setAttribute('aria-disabled', String(!redo));
    this.clearB.setAttribute('aria-disabled', String(!any));
  }

  state(s: 'start' | 'aufbau' | 'ende'): void {
    this.knob.dataset['zustand'] = s;
    this.knobText.textContent = { start: 'Start', aufbau: 'Zurück', ende: 'Beenden' }[s];
    this.knob.querySelector('.zeichen')!.replaceWith(icon(s === 'start' ? 'start' : 'aufbau', 'ico zeichen'));
    this.run.toggleAttribute('inert', s === 'start');
  }
  tempo(v: number): void {
    SPEEDS.forEach(([s], i) => {
      this.speeds[i]!.checked = s === v;
    });
  }
  /** The view from above is on: the same button leads back. */
  above(on: boolean): void {
    this.aboveB.setAttribute('aria-pressed', String(on));
    this.aboveB.dataset['hint'] = on ? 'Zurück zum schrägen Blick' : 'Von oben';
    this.aboveB.setAttribute('aria-label', 'Von oben');
  }
  following(on: boolean): void {
    this.followI.checked = on;
  }

  /** One line above the shelf. */
  say(text: string | null, opts: { action?: { label: string; go(): void }; stay?: boolean } = {}): void {
    clearTimeout(this.timer);
    this.note.classList.toggle('sichtbar', text !== null);
    if (text === null) return;
    this.shift = { x: 0, y: 0 };
    this.note.style.transform = '';
    this.note.replaceChildren(h('span', {}, text), ...(opts.action ? [h('button', { type: 'button', class: 'verweis', onclick: opts.action.go }, opts.action.label)] : []));
    replay(this.note, 'neu');
    if (!opts.stay) this.timer = setTimeout(() => this.note.classList.remove('sichtbar'), 1800 + text.length * 55);
  }

  /** By how much the line has moved aside. */
  private shift = { x: 0, y: 0 };
  /**
   * The line keeps clear of the tools around the selected part, which stay where the finger is: it goes beside them, or above
   * them if there is no room between the `sides`. Once per frame, but it only moves when it is in the way.
   */
  giveWay(tools: Cover[], sides: Cover[]): void {
    const { x, y } = this.shift;
    const r = this.note.getBoundingClientRect();
    const hits = (a: { x: number; y: number }, list: Cover[]) => list.filter((c) =>
      c.left < r.right - x + a.x + CLEAR && c.right > r.left - x + a.x - CLEAR && c.top < r.bottom - y + a.y + CLEAR && c.bottom > r.top - y + a.y - CLEAR);
    if (!hits(this.shift, tools).length) return;
    const least = { x: 0, y: 0 };
    const own = hits(least, tools);
    const ways = own.length ? [
      { x: Math.max(...own.map((c) => c.right)) - (r.left - x) + CLEAR + 1, y: 0 }, { x: Math.min(...own.map((c) => c.left)) - (r.right - x) - CLEAR - 1, y: 0 },
      { x: 0, y: Math.min(...own.map((c) => c.top)) - (r.bottom - y) - CLEAR - 1 },
    ] : [least];
    const inside = (a: { x: number; y: number }) => r.left - x + a.x > CLEAR && r.right - x + a.x < innerWidth - CLEAR;
    this.shift = ways.find((a) => inside(a) && !hits(a, [...tools, ...sides]).length) ?? ways.at(-1)!;
    this.note.style.transform = `translate(${this.shift.x}px, ${this.shift.y}px)`;
  }

  /** Takes this very message back, if it still stands there. */
  unsay(text: string): void {
    if (this.note.textContent === text) this.say(null);
  }

  /** Why the carried part does not fit: next to `box`, its rectangle on the screen, never on top of it. */
  why(text: string | null, box?: { x0: number; y0: number; x1: number; y1: number }): void {
    this.reason.classList.toggle('sichtbar', text !== null);
    if (text === null || !box) return;
    if (this.reason.textContent !== text) {
      this.reason.textContent = text;
      this.live.textContent = text;
    }
    const w = this.reason.offsetWidth, tall = this.reason.offsetHeight, gap = 14, rim = 12;
    const y = box.y0 - gap - tall;
    let at: [number, number];
    if (y >= rim) at = [(box.x0 + box.x1 - w) / 2, y];
    // No room above. Not below either: that is where the finger is.
    else if (box.x1 + gap + w <= innerWidth - rim) at = [box.x1 + gap, box.y0];
    else if (box.x0 - gap - w >= rim) at = [box.x0 - gap - w, box.y0];
    else at = [(box.x0 + box.x1 - w) / 2, box.y1 + gap];
    this.reason.style.transform = `translate(${clamp(at[0], rim, innerWidth - w - rim)}px, ${clamp(at[1], rim, innerHeight - tall - rim)}px)`;
  }
}

/** Shared hint for icon buttons: name and key, after a short rest of the pointer or on keyboard focus. */
export function installHints(): void {
  const tip = h('div', { class: 'hinweis', popover: 'manual', role: 'tooltip' });
  document.body.append(tip);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let warm = 0;
  const hide = () => {
    clearTimeout(timer);
    if (tip.matches(':popover-open')) {
      tip.hidePopover();
      warm = performance.now();
    }
  };
  const show = (el: HTMLElement) => {
    const name = el.dataset['hint'];
    if (!name || el.closest('.wahl input')) return;
    const key = el.dataset['key'];
    // Re-parent into an open dialog: the rest of the page is inert there.
    (el.closest('dialog') ?? document.body).append(tip);
    tip.replaceChildren(name, ...(key ? [h('kbd', {}, key)] : []));
    tip.showPopover();
    const r = el.getBoundingClientRect();
    const below = r.top < innerHeight / 2;
    tip.style.left = `${Math.min(innerWidth - tip.offsetWidth - 8, Math.max(8, (r.left + r.right) / 2 - tip.offsetWidth / 2))}px`;
    tip.style.top = `${below ? r.bottom + 8 : r.top - tip.offsetHeight - 8}px`;
  };
  document.addEventListener('pointerover', (e) => {
    const el = (e.target as Element).closest?.<HTMLElement>('[data-hint]');
    hide();
    if (el && e.pointerType !== 'touch') timer = setTimeout(() => show(el), performance.now() - warm < 300 ? 0 : 450);
  });
  // With a finger: hold a button to see what it is called. Letting go then does nothing.
  let held = false;
  document.addEventListener('pointerdown', (e) => {
    held = false;
    const el = (e.target as Element).closest?.<HTMLElement>('[data-hint]');
    if (!el || e.pointerType !== 'touch') return;
    timer = setTimeout(() => {
      held = true;
      show(el);
    }, 480);
  });
  for (const type of ['pointerup', 'pointercancel'] as const) document.addEventListener(type, (e) => {
    if (e.pointerType !== 'touch') return;
    clearTimeout(timer);
    if (held) timer = setTimeout(hide, 900);
  });
  document.addEventListener('click', (e) => {
    if (!held) return;
    held = false;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
  document.addEventListener('focusin', (e) => {
    const el = (e.target as Element).closest<HTMLElement>('[data-hint]');
    hide();
    if (el?.matches(':focus-visible')) show(el);
  });
  document.addEventListener('focusout', hide);
  document.addEventListener('pointerdown', hide, true);
  document.addEventListener('keydown', (e) => e.key === 'Escape' && hide());
}
