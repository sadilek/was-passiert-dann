import { button, finger, h } from './dom.ts';
import { sound } from './sound.ts';

export interface Page {
  el: HTMLDialogElement;
  /** Resolves with the dialog's returnValue ('' if dismissed). */
  done: Promise<string>;
  close(value?: string): void;
}

/** A sheet of paper above the scene. Native modal dialog: focus, Esc and the back gesture work by themselves. */
export function openPage(cls: string, title: string, content: (Node | string | null | false)[], opts: { dismiss?: boolean; quiet?: boolean } = {}): Page {
  const id = `t${Math.random().toString(36).slice(2, 8)}`;
  const el = h('dialog', { class: `blatt ${cls}`, 'aria-labelledby': id, closedby: opts.dismiss === false ? 'none' : 'any' });
  const close = (v = '') => el.close(v);
  el.append(...[
    // With a finger the title gets the focus: a text field would call up the on-screen keyboard at once. (Chrome ignores
    // `autofocus` on the dialog itself.)
    h('h1', { id, tabindex: finger() && -1, autofocus: finger() }, title), ...content,
    opts.dismiss !== false && button({ icon: 'zu', name: 'Schließen', class: 'btn schliessen', on: () => close() }),
  ].filter((x): x is Node | string => Boolean(x)));
  if (opts.dismiss === false) el.addEventListener('cancel', (e) => e.preventDefault());
  // Browsers without closedby: click on the backdrop. Compare positions, padding also targets the dialog itself.
  if (opts.dismiss !== false && !('closedBy' in HTMLDialogElement.prototype)) {
    el.addEventListener('click', (e) => {
      if (e.target !== el) return;
      const r = el.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
    });
  }
  const done = new Promise<string>((resolve) => el.addEventListener('close', () => {
    resolve(el.returnValue);
    if (!opts.quiet) sound.ui('zu');
    // Let the exit transition play before the node goes away.
    void Promise.race([Promise.allSettled(el.getAnimations().map((a) => a.finished)), new Promise((r) => setTimeout(r, 900))]).then(() => el.remove());
  }, { once: true }));
  document.body.append(el);
  el.showModal();
  // The focus may be on a button at the end of a long letter.
  el.scrollTop = 0;
  if (!opts.quiet) sound.ui('auf');
  return { el, done, close };
}

/** Asks before something is lost. The safe answer has the focus. */
export async function ask(title: string, text: string, yes: string, no: string): Promise<boolean> {
  const p: Page = openPage('frage', title, [
    h('p', {}, text),
    h('div', { class: 'antworten' },
      h('button', { type: 'button', class: 'taste', autofocus: true, onclick: () => p.close() }, no),
      h('button', { type: 'button', class: 'taste rot', onclick: () => p.close('ja') }, yes)),
  ]);
  return (await p.done) === 'ja';
}

export const anyPageOpen = (): boolean => document.querySelector('dialog[open]') !== null;
