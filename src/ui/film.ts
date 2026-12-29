import { vorhanden } from '../app/vorhanden.ts';
import { variante } from '../game/variante.ts';
import type { Variante } from '../game/variante.ts';
import { h, wait } from './dom.ts';
import { VORSPANN } from './texte.ts';

/**
 * Opening film (docs/VORSPANN.md): public/film/<edition>/vorspann.mp4. Until the one for `mix` is there, the film of `pur`
 * stands in. Without any film nothing here shows.
 */
const path = (v: Variante) => `film/${v}/vorspann.mp4`;
const which = ((): Variante | null => {
  const v = variante();
  return (v === 'mix' ? (['mix', 'pur'] as const) : [v]).find((x) => vorhanden(path(x))) ?? null;
})();
export const filmAvailable = (): boolean => which !== null;

let loaded: HTMLVideoElement | null = null;
const video = (v: Variante): HTMLVideoElement =>
  (loaded ??= h('video', { src: import.meta.env.BASE_URL + path(v), preload: 'auto', playsinline: true, disablepictureinpicture: true, disableremoteplayback: true, 'data-film': v }));
/** Starts loading, so that the film begins at once on the click that follows. */
export const warmFilm = (): void => void (which && video(which));

export interface FilmHost {
  /** 0…1 */
  volume: number;
  /** Also describe the noises. */
  captions: boolean;
  calm: boolean;
  /** The film hides the scene (true), or lets it show again (false). */
  covers(on: boolean): void;
}

/** Longest time without a picture before the player is let into the game. */
const PATIENCE = 8000;
const KEEP = /^(Shift|Alt|AltGraph|Control|Meta|Tab|CapsLock|Fn|F\d+|Audio.*|Media.*|Brightness.*)$/;

/** Plays it over everything else. Resolves when the title is visible again. */
export async function playFilm(host: FilmHost): Promise<void> {
  if (!which) return;
  const stop = new AbortController();
  const { signal } = stop;
  const film = video(which);
  const lines = VORSPANN[which];
  let over = false;

  const line = h('p', { class: 'filmtext' });
  const skip = h('button', { type: 'button', class: 'ueberspringen', autofocus: true }, 'Überspringen');
  const el = h('dialog', { class: 'film', 'aria-label': 'Vorspann', closedby: 'none' }, film, line, skip);
  document.body.append(el);
  el.showModal();

  let end = (_soft: boolean): void => undefined;
  const done = new Promise<boolean>((resolve) => {
    end = (soft) => {
      if (over) return;
      over = true;
      resolve(soft);
    };
  });

  // ---- sound, falls back to a silent film if the browser insists
  let silent = false;
  const start = async () => {
    film.volume = host.volume;
    // iPads ignore `volume`, but they do know silence.
    film.muted = silent || host.volume < 0.01;
    try {
      await film.play();
    } catch (e) {
      if (silent || (e as Error).name !== 'NotAllowedError') throw e;
      silent = film.muted = true;
      await film.play();
    }
  };

  // ---- nobody waits for a film that does not come
  let hung: ReturnType<typeof setTimeout> | undefined;
  const waiting = () => {
    clearTimeout(hung);
    hung = setTimeout(() => end(false), PATIENCE);
  };
  film.addEventListener('waiting', waiting, { signal });
  film.addEventListener('playing', () => clearTimeout(hung), { signal });
  film.addEventListener('ended', () => end(true), { signal });
  film.addEventListener('error', () => end(false), { signal });
  waiting();

  // ---- any key, click or touch leaves
  const born = performance.now();
  el.addEventListener('click', (e) => {
    if (e.detail > 1 && performance.now() - born < 700) return;
    end(false);
  });
  el.addEventListener('cancel', (e) => {
    e.preventDefault();
    end(false);
  });
  window.addEventListener('keydown', (e) => {
    if (KEEP.test(e.key) || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    e.preventDefault();
    end(false);
  }, { signal });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) film.pause();
    else void film.play().catch(() => undefined);
  }, { signal });

  // ---- pointer and buttons fade away while nobody touches anything
  let idle: ReturnType<typeof setTimeout> | undefined;
  const awake = () => {
    el.classList.remove('ruhe');
    clearTimeout(idle);
    idle = setTimeout(() => el.classList.add('ruhe'), 2800);
  };
  el.addEventListener('pointermove', awake);
  awake();

  // ---- subtitles: her words always, unless they are written in the picture; noises only if the player wants that
  let raf = 0;
  const read = () => {
    raf = requestAnimationFrame(read);
    const t = film.currentTime;
    const z = lines.find((x) => t >= x.von && t < x.bis && (x.geraeusch ? host.captions : !x.imBild));
    const text = z?.text ?? '';
    if (line.textContent === text) return;
    line.textContent = text;
    line.classList.toggle('geraeusch', Boolean(z?.geraeusch));
  };
  raf = requestAnimationFrame(read);

  film.currentTime = 0;
  start().catch(() => end(false));
  void wait(700).then(() => over || host.covers(true));

  const soft = await done;
  // The last picture stands still and melts into the title.
  host.covers(false);
  clearTimeout(hung);
  clearTimeout(idle);
  cancelAnimationFrame(raf);
  line.textContent = '';
  const seconds = host.calm ? 0.2 : soft ? 1.8 : 0.5;
  // Two frames, so that the scene is there before the curtain opens.
  await wait(60);
  const loud = film.volume;
  const from = performance.now();
  const quieter = setInterval(() => {
    film.volume = loud * Math.max(0, 1 - (performance.now() - from) / (seconds * 1000));
  }, 30);
  await el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: seconds * 1000, easing: 'ease-in-out', fill: 'forwards' }).finished.catch(() => undefined);
  clearInterval(quieter);
  stop.abort();
  film.pause();
  el.close();
  el.remove();
  // 25 MB: let the browser forget them, its cache keeps the file.
  film.removeAttribute('src');
  film.load();
  loaded = null;
}
