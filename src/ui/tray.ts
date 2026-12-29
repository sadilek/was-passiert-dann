import { cardOf, getPart } from '../sim/index.ts';
import type { InventoryItem, PartCategory } from '../sim/index.ts';
import type { Session } from '../game/session.ts';
import type { Engine } from '../render/engine.ts';
import type { Bench } from './bench.ts';
import { button, h, replay } from './dom.ts';
import { SWATCH } from './gizmo.ts';
import { partIcon, prepare, shadowed } from './sketch.ts';
import { variantOf } from './variant.ts';

const GROUPS: { name: string; cats: PartCategory[] }[] = [
  { name: 'Kugeln', cats: ['kugeln'] }, { name: 'Bahn', cats: ['bahn', 'bau'] }, { name: 'Mechanik', cats: ['mechanik'] },
  { name: 'Strom', cats: ['strom', 'licht'] }, { name: 'Feuer und Luft', cats: ['feuer', 'luft'] }, { name: 'Ziele', cats: ['ziel'] },
];

/** The shelf with the parts that are left. Drag a part out, or click it and then click the table. */
export class Tray {
  readonly el = h('section', { class: 'leiste', 'aria-label': 'Teile' });
  private list = h('ul', { class: 'teile' });
  private tabs = h('div', { class: 'faecher', role: 'group', 'aria-label': 'Fächer' });
  private note = h('p', { class: 'erklaerung', 'aria-hidden': 'true' });
  private entries: { item: InventoryItem; button: HTMLButtonElement; count: HTMLElement; li: HTMLLIElement; left: number }[] = [];
  private group = 0;
  tapped: InventoryItem | null = null;
  private sandbox = false;
  private listeners = new AbortController();
  /** Speed of the shelf after a swipe, pixels per millisecond. */
  private glide = 0;

  constructor(private session: Session, private engine: Engine, private bench: () => Bench) {
    // Without them the shelf looks complete when the last visible part happens to end at its edge.
    const push = (dir: 1 | -1) => this.list.scrollBy({ left: dir * this.list.clientWidth * 0.75, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    this.el.append(
      this.tabs, this.note, this.list,
      button({ icon: 'links', name: 'Teile weiter links', class: 'schub links', on: () => push(-1) }),
      button({ icon: 'rechts', name: 'Teile weiter rechts', class: 'schub rechts', on: () => push(1) }),
    );
    this.list.addEventListener('scroll', () => this.fade(), { passive: true });
    new ResizeObserver(() => this.fade()).observe(this.list);
    // An ordinary mouse wheel only knows up and down.
    this.list.addEventListener('wheel', (e) => {
      if (this.bench().carry || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
      this.list.scrollLeft += e.deltaMode === 0 ? e.deltaY : e.deltaY * 40;
    }, { passive: true });
  }

  /** Rebuilds for the current level. */
  build(sandbox: boolean): void {
    this.sandbox = sandbox;
    this.group = 0;
    this.listeners.abort();
    this.listeners = new AbortController();
    this.tabs.hidden = !sandbox;
    this.tabs.replaceChildren(...(sandbox ? GROUPS.map((g, i) => {
      const n = this.session.level.inventory.filter((x) => g.cats.includes(getPart(x.part).category)).length;
      return h('button', { type: 'button', 'aria-pressed': i === 0 ? 'true' : 'false', disabled: n === 0, onclick: () => this.open(i) }, g.name);
    }) : []));
    this.entries = this.session.level.inventory.map((item, i) => this.entry(item, i));
    this.arrange();
    this.refresh();
  }

  private open(i: number): void {
    this.group = i;
    [...this.tabs.children].forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
    this.arrange();
  }

  private arrange(): void {
    const show = this.entries.filter((e) => !this.sandbox || GROUPS[this.group]!.cats.includes(getPart(e.item.part).category));
    this.list.replaceChildren(...show.map((e) => e.li));
    this.list.scrollLeft = 0;
    show.forEach((e, i) => e.button.dataset['nr'] = i < 9 ? String(i + 1) : '');
    this.fade();
  }

  private entry(item: InventoryItem, i: number) {
    const def = getPart(item.part);
    const variant = variantOf(item);
    const count = h('span', { class: 'anzahl' });
    const button = h('button', { type: 'button', class: 'teil', 'data-part': item.part }, partIcon(this.engine, item.part, { ...item.preset, ...item.params }), this.cable(item), count);
    prepare(this.engine, item.part, { ...item.preset, ...item.params });
    const text = () => this.explain(`${def.name}${variant ? ` (${variant})` : ''}`, cardOf(item.part, item.params).text, button);
    button.addEventListener('pointerenter', (e) => e.pointerType !== 'touch' && text());
    // Only what the focus has shown goes with it: a tapped part gives the focus to the table right away.
    let focused = false;
    button.addEventListener('focus', () => { focused = button.matches(':focus-visible'); if (focused) text(); });
    button.addEventListener('pointerleave', () => this.explain(null));
    button.addEventListener('blur', () => focused && this.explain(null));
    this.gesture(button, item, text);
    const li = h('li', {}, button);
    li.style.setProperty('--i', String(i));
    return { item, button, count, li, left: -1 };
  }

  /** A piece of the cable that will hang on it, if several of a kind lie side by side and differ in that. */
  private cable({ part, params }: InventoryItem): SVGSVGElement | '' {
    const channels = this.session.level.inventory.filter((i) => i.part === part).map((i) => i.params?.['channel']);
    if (new Set(channels).size < 2 || !params?.['channel']) return '';
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'kabel');
    svg.style.setProperty('--farbe', SWATCH[String(params['channel'])] ?? '');
    svg.setAttribute('viewBox', '0 0 34 18');
    svg.setAttribute('aria-hidden', 'true');
    const way = '<path class="NAME" d="M5 12.5C10 2.5 15 3.5 17.5 9S24.5 15 29 5.5"/>';
    svg.innerHTML = ['rand', 'mantel', 'glanz'].map((n) => way.replace('NAME', n)).join('');
    return svg;
  }

  /**
   * Drag out of the shelf. With a finger, sideways moves a shelf that overflows, upwards takes the part; and so does a
   * finger that began sideways and then leaves the shelf, because the way to the table is mostly a slanting one. The
   * browser's own scrolling would not let go of the finger any more, therefore this does it by itself.
   */
  private gesture(b: HTMLButtonElement, item: InventoryItem, text: () => void): void {
    let start: { x: number; y: number; id: number; touch: boolean; last?: number; at?: number } | null = null;
    let dragged = false;
    const left = () => this.entries.find((e) => e.item === item)!.left > 0;
    b.addEventListener('pointerdown', (e) => {
      dragged = false;
      this.glide = 0;
      if (e.button !== 0) return;
      start = { x: e.clientX, y: e.clientY, id: e.pointerId, touch: e.pointerType === 'touch' };
      if (start.touch) b.releasePointerCapture(e.pointerId);
    });
    const watch = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      const [dx, dy] = [Math.abs(e.clientX - start.x), Math.abs(e.clientY - start.y)];
      if (Math.hypot(dx, dy) < (start.touch ? 8 : 4)) return;
      dragged = true;
      if (start.touch && this.list.classList.contains('rollt') && (start.last !== undefined || dx > dy) && e.clientY > this.list.getBoundingClientRect().top - 8) {
        const way = (start.last ?? start.x) - e.clientX;
        const ms = Math.max(1, e.timeStamp - (start.at ?? e.timeStamp - 16));
        this.list.scrollLeft += way;
        this.glide = this.glide * 0.4 + (way / ms) * 0.6;
        start.last = e.clientX;
        start.at = e.timeStamp;
        return;
      }
      const s = start;
      start = null;
      if (left()) this.bench().take(item, 'ziehen', { x: e.clientX, y: e.clientY, id: s.id, touch: s.touch });
    };
    const { signal } = this.listeners;
    window.addEventListener('pointermove', watch, { signal });
    const end = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      // A finger that rests before it lets go has stopped the shelf.
      if (start.last !== undefined && e.timeStamp - start.at! < 60) this.roll();
      start = null;
    };
    window.addEventListener('pointerup', end, { signal });
    window.addEventListener('pointercancel', end, { signal });
    b.addEventListener('click', (e) => {
      if (dragged || !left()) return;
      const keys = e.detail === 0;
      if (!keys) text();
      const c = this.bench().carry;
      // A second tap on the same part puts it back.
      if (c?.item === item && c.how === 'klicken' && c.touch) {
        this.bench().cancel();
        this.explain(null);
        return;
      }
      this.bench().take(item, keys ? 'tasten' : 'klicken', { x: e.clientX, y: e.clientY, touch: (e as PointerEvent).pointerType === 'touch' });
    });
  }

  /** The shelf rolls on after a swipe and comes to rest. */
  private roll(): void {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let last = performance.now();
    const step = (t: number) => {
      const ms = Math.min(50, Math.max(0, t - last));
      last = t;
      this.glide *= Math.exp(-ms / 260);
      if (Math.abs(this.glide) < 0.03) return;
      this.list.scrollLeft += this.glide * ms;
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /** Takes the n-th visible part (keys 1–9). */
  take(n: number): void {
    const li = this.list.children[n];
    const e = this.entries.find((x) => x.li === li);
    if (!e || e.left <= 0) return;
    e.li.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    this.explain(null);
    this.bench().take(e.item, 'tasten');
  }

  refresh(): void {
    this.session.remaining().forEach(({ left }, i) => {
      const e = this.entries[i];
      if (!e || e.left === left) return;
      const grew = e.left >= 0 && left > e.left;
      e.left = left;
      const name = getPart(e.item.part).name;
      e.count.textContent = Number.isFinite(left) ? String(left) : '';
      e.button.setAttribute('aria-label', Number.isFinite(left) ? `${name}, noch ${left}` : name);
      e.button.setAttribute('aria-disabled', String(left <= 0));
      if (grew) replay(e.button, 'zurueckgelegt');
    });
  }

  /** Picture of a part. @param lifted with a shadow, for the pointer */
  picture(p: { part: string; params?: InventoryItem['params'] }, lifted = false): HTMLElement {
    return partIcon(this.engine, p.part, p.params, lifted);
  }

  /** Where a part of this kind goes back to, on screen: its place on the shelf, or the shelf if that is scrolled away. */
  slot(item: InventoryItem): { x: number; y: number } {
    const b = this.entries.find((e) => e.item === item)?.button;
    const shelf = this.el.getBoundingClientRect();
    const r = b?.offsetWidth ? b.getBoundingClientRect() : shelf;
    return { x: Math.min(shelf.right - 24, Math.max(shelf.left + 24, r.left + r.width / 2)), y: r.top + r.height * 0.62 };
  }
  land(item: InventoryItem): void {
    const e = this.entries.find((x) => x.item === item);
    if (e) replay(e.button, 'zurueckgelegt');
  }

  private explain(name: string | null, text = '', at?: HTMLElement): void {
    this.note.classList.toggle('sichtbar', name !== null);
    const ui = this.el.parentElement!;
    if (name === null || !at) {
      ui.style.removeProperty('--erklaert');
      return;
    }
    this.note.replaceChildren(h('strong', {}, name), ' ', text);
    const box = this.el.getBoundingClientRect();
    const b = at.getBoundingClientRect();
    const w = this.note.offsetWidth;
    this.note.style.left = `${Math.max(0, Math.min(box.width - w, b.left - box.left))}px`;
    // The line that says what to do next makes room for the card.
    ui.style.setProperty('--erklaert', `${this.note.offsetHeight}px`);
  }

  /** Part that was tapped and now waits for its place on the table. */
  setTapped(item: InventoryItem | null): void {
    if (item === this.tapped) return;
    this.tapped = item;
    for (const e of this.entries) e.button.classList.toggle('gewaehlt', e.item === item);
    const button = this.entries.find((e) => e.item === item)?.button;
    if (item && button) void shadowed(this.engine, item.part, { ...item.preset, ...item.params }, button.firstElementChild!).then((url) => url && button.style.setProperty('--schatten', `url("${url}")`));
    if (!item) this.explain(null);
  }

  /** Marks the shelf as the place to drop a part back. */
  setDrop(on: boolean): void {
    this.el.classList.toggle('aufnahme', on);
    if (on) this.explain(null);
  }

  contains(x: number, y: number): boolean {
    const r = this.el.getBoundingClientRect();
    return y >= r.top - 6 && x >= r.left - 12 && x <= r.right + 12;
  }

  private fade(): void {
    const l = this.list;
    // Only a shelf that overflows may be swiped sideways; otherwise every direction means "take it out".
    l.classList.toggle('rollt', l.scrollWidth > l.clientWidth + 4);
    l.classList.toggle('mehr-links', l.scrollLeft > 4);
    l.classList.toggle('mehr-rechts', l.scrollLeft + l.clientWidth < l.scrollWidth - 4);
  }
}
