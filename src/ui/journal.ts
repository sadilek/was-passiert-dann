import type { LevelDef } from '../sim/index.ts';
import { hasPart } from '../sim/index.ts';
import { LEVEL_COUNT, letterAfter, levelsOf, LEVELS_PER_WORLD, stageOf, STAGES } from '../game/progress.ts';
import type { Progress } from '../game/progress.ts';
import { spur } from '../app/vorfall.ts';
import { openPage } from './dialog.ts';
import type { Page } from './dialog.ts';
import { h, wait } from './dom.ts';
import { icon, stars } from './icons.ts';
import { cover, stamp } from './marken.ts';
import { sketch } from './sketch.ts';
import { drawing, unpacked } from './pictures.ts';
import { sound } from './sound.ts';
import { stopTale, Tale } from './tale.ts';
import { ANSAGEN, ETAPPENSEITEN, levelId, POST, RAEUME } from './texte.ts';

export interface JournalHost {
  levels: LevelDef[];
  progress: Progress;
  current: number;
  /** Opens the second notebook at this stage, cover first. */
  stage?: number;
  motion: boolean;
  /** Read the page aloud when it opens. */
  aloud: boolean;
  open(n: number): void;
  /** Building without a goal. */
  sandbox(): void;
  /** Reads the letter at the end of a stage once more. */
  letter(stage: number): void;
  /** The player has seen the page of this stage. */
  viewed(stage: number): void;
}

const two = (n: number) => String(n).padStart(2, '0');

/** Adele's drawing of a level. Until there is one: a photo (public/levels/NN.webp) or a plan of the fixed parts. */
export function levelPicture(l: LevelDef): HTMLElement {
  return h('span', { class: 'bild' }, drawing(levelId(l.n), () => {
    const box = h('span', {}, sketch(l.fixed.filter((p) => hasPart(p.part)), { ground: { hx: 1.05, hz: 0.5 } }));
    const img = new Image();
    img.alt = '';
    img.draggable = false;
    img.src = `${import.meta.env.BASE_URL}levels/${two(l.n)}.webp`;
    img.decode().then(() => box.replaceChildren(img), () => undefined);
    return box;
  }));
}

/** A double page: a room of the house, or a stage of the journey. */
interface Chapter {
  id: string;
  titel: string;
  text: string[];
  levels: number[];
  /** 0 for a room. */
  stage: number;
}
const ROOMS: Chapter[] = RAEUME.map((r, i) => ({ ...r, stage: 0, levels: Array.from({ length: LEVELS_PER_WORLD }, (_, k) => i * LEVELS_PER_WORLD + k + 1) }));
const JOURNEY: Chapter[] = ETAPPENSEITEN.map((e, i) => ({ ...e, stage: i + 1, levels: levelsOf(i + 1) }));

/** Adele's notebooks: the first has a double page for each room with four machines, the second one for each stage with ten. */
export function openJournal(host: JournalHost): Page {
  const { progress } = host;
  const volumes = progress.band2 ? [ROOMS, JOURNEY] : [ROOMS];
  /** Not delivered yet, not reached yet, or open. */
  const state = (c: Chapter) => !c.stage || progress.stageOpen(c.stage) && progress.delivered(c.stage) ? 'offen' : progress.delivered(c.stage) ? 'zu' : 'unterwegs';
  const farthest = JOURNEY.findLastIndex((c) => state(c) === 'offen');
  /** The page at which each volume lies open. */
  const at = [Math.min(ROOMS.length - 1, Math.floor((host.current - 1) / LEVELS_PER_WORLD)), (host.stage ?? (stageOf(host.current) || farthest + 1)) - 1];
  let vol = volumes.length > 1 && (host.stage || host.current > LEVEL_COUNT) ? 1 : 0;
  const here = () => volumes[vol]![at[vol]!]!;

  const left = h('div', { class: 'seite links' });
  const right = h('div', { class: 'seite rechts' });
  const spread = h('div', { class: 'doppelseite' }, left, right);
  const register = h('nav', { class: 'register' });
  const free = h('button', { type: 'button', class: 'reiter frei', disabled: !progress.sandbox, 'data-hint': progress.sandbox ? null : 'Öffnet sich nach Level 4', onclick: () => {
    sound.ui('klick');
    page.close('frei');
    host.sandbox();
  } }, 'Freies Bauen');
  /** Both volumes by name, side by side: the way back to the old machines has to be seen without searching for it. */
  const shelf = h('nav', { class: 'baende', 'aria-label': 'Tagebücher' }, ...['Erstes Tagebuch', 'Reisetagebuch'].map((name, i) =>
    h('button', { type: 'button', class: `band leder-${i + 1}`, onclick: () => void swap(i) }, h('span', {}, name), ' ', h('small', {}, `Level ${[ROOMS, JOURNEY][i]![0]!.levels[0]}–${[ROOMS, JOURNEY][i]!.at(-1)!.levels.at(-1)}`))));
  const tabs = volumes.map((v) => v.map((c, i) => {
    const used = c.stage > 0 && progress.letter(c.stage);
    const far = c.stage ? state(c) !== 'offen' : !progress.unlocked(c.levels[0]!);
    return h('button', { type: 'button', class: `reiter${c.stage ? ' briefmarke' : ''}${far ? ' fern' : ''}`, 'aria-label': c.stage ? c.titel : null, 'data-hint': c.stage ? c.titel : null, onclick: () => void turn(i) }, c.stage ? stamp(c.stage, used) : c.titel);
  }));

  let told: Tale | null = null;
  const tell = () => host.aloud && void told?.offer();

  /** So many machines until the next letter; once it has come it can be read again. */
  const post = (stage: number) => {
    const need = letterAfter(stage), got = Math.min(need, progress.count(stage)), come = progress.letter(stage);
    // All ten run, but Adele counts those as well that were left out on the way.
    if (stage === STAGES && got === need && !come) {
      const left = progress.missing === 1 ? 'Noch eine Maschine' : `Noch ${progress.missing} Maschinen`;
      return h('p', { class: 'frankiert', role: 'img', 'aria-label': `${left}, dann kommt ein Brief` }, left, icon('post'));
    }
    const signs = [...Array.from({ length: need }, (_, i) => h('i', { class: i < got ? 'da' : null })), icon('post')];
    return come ? h('button', { type: 'button', class: 'frankiert da', 'aria-label': `Brief lesen: ${POST[stage - 1]!.titel}`, 'data-hint': 'Brief lesen', onclick: () => {
      sound.ui('klick');
      page.close('brief');
      host.letter(stage);
    } }, ...signs) : h('p', { class: 'frankiert', role: 'img', 'aria-label': `${got} von ${need} Maschinen laufen, dann kommt ein Brief` }, ...signs);
  };
  /** @param lands this very page will lie open on the left */
  const fillLeft = (el: HTMLElement, c: Chapter, lands = el === left) => {
    const s = state(c), note = s === 'offen' ? null : `noch-${s}` as const;
    const got = c.levels.reduce((s, n) => s + progress.stars(n), 0);
    const sum = h('p', { class: 'stand' }, stars(1, 1), ` ${got} von ${c.levels.length * 3}`);
    const tale = new Tale(note ?? c.id, note ? [ANSAGEN[note]] : c.text);
    tale.lines.forEach((p) => tale.on(p));
    if (lands) told = tale;
    el.classList.toggle('leer', note !== null);
    el.replaceChildren(
      h('header', {}, h('h2', {}, c.titel), tale.sign, c.stage ? '' : sum),
      ...(c.stage && !note ? [h('div', { class: 'postweg' }, post(c.stage), sum)] : []),
      ...tale.lines, note ? h('div', { class: 'luftpost' }, icon('post')) : drawing(c.id),
    );
    if (lands && c.stage && !note) host.viewed(c.stage);
  };
  const fillRight = (el: HTMLElement, c: Chapter) => {
    const s = state(c), dran = c.levels.includes(host.current) ? host.current : progress.open(c.stage)[0];
    el.replaceChildren(h('ol', { class: `plaene${c.stage ? ' zehn' : ''}`, start: c.levels[0] }, ...c.levels.map((n) => {
      const l = host.levels.find((x) => x.n === n);
      const open = progress.unlocked(n) && s === 'offen';
      const ready = open && l !== undefined;
      // In a stage three are open at a time; which ones are missing for the others is nothing that could be said in short.
      const text = ready ? l.title : c.stage && !open ? '' : !open ? `Erst ${n - 1} lösen` : 'Diese Seite fehlt noch';
      return h('li', {}, h('button', {
        type: 'button', class: `plan${ready ? '' : ' zu'}${n === dran && ready ? ' dran' : ''}`, 'data-level': n, disabled: !ready,
        'aria-label': text ? null : `Level ${n}, noch zu`, autofocus: n === dran && ready, onclick: () => {
          sound.ui('klick');
          page.close('level');
          host.open(n);
        },
      }, ready ? levelPicture(l) : h('span', { class: 'bild' }, s === 'unterwegs' ? null : icon(open ? 'tagebuch' : 'schloss')),
      h('span', { class: 'nr' }, String(n)), h('span', { class: 'was' }, text), ready ? stars(progress.stars(n)) : null));
    })));
  };
  /** Binding, register and which volume is in front. */
  const bind = () => {
    page.el.classList.toggle('band-2', vol === 1);
    page.el.classList.toggle('zwei', volumes.length > 1);
    register.setAttribute('aria-label', vol ? 'Haltestellen' : 'Räume');
    register.replaceChildren(...tabs[vol]!, ...(vol ? [] : [free]));
    [...shelf.children].forEach((b, i) => b.setAttribute('aria-current', String(i === vol)));
  };
  const mark = () => tabs[vol]!.forEach((t, i) => t.setAttribute('aria-current', String(i === at[vol])));
  const fill = () => {
    fillLeft(left, here());
    fillRight(right, here());
  };

  /** What stands on one page goes over to another. Never two pages with the same drawings: every one of them costs graphics memory. */
  const pass = (from: HTMLElement, to: HTMLElement) => {
    to.replaceChildren(...from.childNodes);
    to.classList.toggle('leer', from.classList.contains('leer'));
  };

  let busy = false;
  const flat = () => !host.motion || getComputedStyle(spread).getPropertyValue('--einzeln').trim() === '1';
  /**
   * One loose leaf turns over: its front is what lay there before, its back the new page. It lies still until everything
   * that will be seen is unpacked.
   */
  const leaf = (forward: boolean, front: HTMLElement, back: HTMLElement, cls = '') => {
    const el = h('div', { class: `wendeblatt ${forward ? 'vor' : 'nach'} ${cls}`, inert: true }, front, back);
    spread.append(el);
    const move = el.getAnimations();
    for (const a of move) a.pause();
    return async () => {
      await unpacked(spread);
      for (const a of move) a.play();
      await Promise.race([Promise.allSettled(move.map((a) => a.finished)), wait(1200)]);
      el.remove();
    };
  };
  const turn = async (i: number) => {
    // Before Hamburg comes the observatory: the two volumes are one long book.
    if (i < 0 && vol === 1) return swap(0, ROOMS.length - 1);
    if (i >= ROOMS.length && vol === 0) return swap(1, 0);
    const from = here(), to = volumes[vol]![i];
    if (!to || to === from || busy) return;
    stopTale();
    sound.ui('blaettern');
    const forward = i > at[vol]!;
    at[vol] = i;
    mark();
    spur(`Seite ${to.titel}`);
    if (flat()) {
      fill();
      tell();
      return;
    }
    busy = true;
    const front = h('div', { class: `seite ${forward ? 'rechts' : 'links'}` });
    const back = h('div', { class: `seite ${forward ? 'links' : 'rechts'} rueck` });
    pass(forward ? right : left, front);
    if (forward) fillLeft(back, to, true);
    else fillRight(back, to);
    const turned = leaf(forward, front, back);
    if (forward) fillRight(right, to);
    else fillLeft(left, to);
    await turned();
    pass(back, forward ? left : right);
    busy = false;
    tell();
  };
  /** This volume opens: its cover turns over like a page. */
  const unfold = async () => {
    if (flat()) return;
    busy = true;
    const back = h('div', { class: 'seite links rueck' });
    pass(left, back);
    page.el.classList.add('geschlossen');
    const turned = leaf(true, h('div', { class: 'seite' }, cover(vol ? 2 : 1)), back, 'deckblatt');
    await turned();
    pass(back, left);
    page.el.classList.remove('geschlossen');
    busy = false;
  };
  const swap = async (to: number, page = at[to]!) => {
    if (busy || to === vol || !volumes[to]) return;
    stopTale();
    sound.ui('blaettern');
    vol = to;
    at[vol] = page;
    spur(`${vol ? 'Reisetagebuch' : 'Erstes Tagebuch'}, ${here().titel}`);
    bind();
    mark();
    fill();
    await unfold();
    tell();
  };

  const page = openPage('buch', 'Adeles Tagebuch', [volumes.length > 1 && h('div', { class: 'decke' }), volumes.length > 1 && shelf, register, spread]);
  bind();
  mark();
  fill();
  void (host.stage && host.motion ? unfold() : Promise.resolve()).then(tell);
  void page.done.then(stopTale);
  page.el.addEventListener('keydown', (e) => {
    if (e.key === 'PageDown') void turn(at[vol]! + 1);
    if (e.key === 'PageUp') void turn(at[vol]! - 1);
  });
  // Swiping turns the page, as in a real book.
  let down: Touch | null = null;
  spread.addEventListener('touchstart', (e) => (down = e.touches.length === 1 ? e.touches[0]! : null), { passive: true });
  spread.addEventListener('touchend', (e) => {
    const up = e.changedTouches[0]!;
    if (!down || down.identifier !== up.identifier) return;
    const x = up.clientX - down.clientX;
    if (Math.abs(x) > 60 && Math.abs(x) > 2 * Math.abs(up.clientY - down.clientY)) void turn(at[vol]! - Math.sign(x));
    down = null;
  }, { passive: true });
  return page;
}
