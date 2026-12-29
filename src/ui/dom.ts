import { icon } from './icons.ts';
import type { IconName } from './icons.ts';

type Child = Node | string | null | undefined | false;
type Attrs = Record<string, string | number | boolean | null | undefined | ((e: never) => void)>;

/** h('button', { class: 'x', onclick: fn, 'aria-label': '…' }, child, …) */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (typeof v === 'function') el.addEventListener(k.slice(2), v as unknown as EventListener);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  put(el, ...children);
  return el;
}

export function put(el: Element, ...children: Child[]): void {
  el.append(...children.filter((c): c is Node | string => Boolean(c) || c === ''));
}

export interface ButtonOpts {
  icon?: IconName;
  label?: string;
  /** Accessible name for icon-only buttons; also shown as a hint with the key. */
  name?: string;
  key?: string;
  class?: string;
  on: (e: MouseEvent) => void;
}

export function button(o: ButtonOpts): HTMLButtonElement {
  return h('button', {
    type: 'button', class: o.class ?? 'btn', 'aria-label': o.label ? null : o.name, 'data-hint': o.name, 'data-key': o.key,
    'aria-keyshortcuts': o.key ? KEYS[o.key] ?? o.key : null, onclick: o.on as (e: never) => void,
  }, o.icon && icon(o.icon), o.label && h('span', {}, o.label));
}
const KEYS: Record<string, string> = { Leertaste: 'Space', Entf: 'Delete' };

/** Is the player using a finger right now? Then nothing speaks of keys, and "tippen" replaces "klicken". */
let touching = matchMedia('(pointer: coarse)').matches;
window.addEventListener('pointerdown', (e) => (touching = e.pointerType === 'touch'), { capture: true, passive: true });
export const finger = (): boolean => touching;

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export function clearNode(el: Element): void {
  el.replaceChildren();
}

/** Restarts a CSS animation class. */
export function replay(el: Element, cls: string): void {
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
}
