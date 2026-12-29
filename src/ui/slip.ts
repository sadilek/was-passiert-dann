import { h } from './dom.ts';
import type { Cover } from './stage.ts';

export interface Anchor { x: number; y: number }

/** Where a slip may lie around its subject, in order of preference: direction and distance in gaps. */
const PLACES: { x: -1 | 0 | 1; y: -1 | 0 | 1; far: number }[] = [1, 2.2, 3.6, 5.4].flatMap((far) => [
  { x: 0, y: -1, far }, { x: 0, y: 1, far }, { x: 1, y: 0, far }, { x: -1, y: 0, far }, { x: 1, y: -1, far }, { x: -1, y: -1, far },
] as const);

/**
 * A small slip of paper with an ink line to the thing it talks about. Used for the first steps, for explanations of
 * fixed parts, and for the place where a run came to an end. Follows its anchor every frame, and keeps clear of what it
 * explains and of the buttons.
 */
export class Slip {
  readonly el = h('div', { class: 'wink', hidden: true, role: 'status' });
  private line = h('i', { class: 'strich', 'aria-hidden': 'true' });
  private body = h('div', { class: 'worte' });
  private anchor: (() => Anchor | null) | null = null;
  private around: () => Cover[] = () => [];
  private size = { w: 0, h: 0 };
  private place = 0;
  key = '';

  /** `avoid`: what may not be covered on this screen, whatever the slip is about. */
  constructor(private avoid: () => Cover[] = () => []) {
    this.el.append(this.line, this.body);
  }

  /** `around`: what else must stay visible, usually the subject itself. */
  show(key: string, content: (Node | string)[], anchor: () => Anchor | null, around: () => Cover[] = () => []): void {
    this.anchor = anchor;
    this.around = around;
    if (this.key === key) return;
    this.key = key;
    this.body.replaceChildren(...content);
    this.el.hidden = false;
    this.size = { w: this.body.offsetWidth, h: this.body.offsetHeight };
    this.place = -1;
    this.frame();
  }
  hide(key?: string): void {
    if (key !== undefined && key !== this.key) return;
    this.key = '';
    this.anchor = null;
    this.el.hidden = true;
  }

  frame(): void {
    if (this.el.hidden || !this.anchor) return;
    const a = this.anchor();
    this.el.classList.toggle('blind', a === null);
    if (!a) return;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const gap = 2.6 * rem;
    const { w, h: hh } = this.size;
    const keep = [...this.avoid(), ...this.around()];
    const lay = (n: number): { x: number; y: number; price: number } => {
      const p = PLACES[n]!;
      const wish = {
        // Above and below a little to the side, so that the line has a slant.
        x: p.x === 0 ? a.x - w * 0.32 : p.x > 0 ? a.x + gap * p.far : a.x - gap * p.far - w,
        y: p.y === 0 ? a.y - hh / 2 : p.y > 0 ? a.y + gap * p.far : a.y - gap * p.far - hh,
      };
      const x = Math.min(innerWidth - w - rem, Math.max(rem, wish.x));
      const y = Math.min(innerHeight - hh - rem, Math.max(rem, wish.y));
      let price = n * 40 + (Math.abs(wish.x - x) * (p.x ? 2 : 0) + Math.abs(wish.y - y) * 3) * rem;
      if (a.x > x - 6 && a.x < x + w + 6 && a.y > y - 6 && a.y < y + hh + 6) price += w * hh;
      for (const c of keep) {
        const [ox, oy] = [Math.min(x + w, c.right + 6) - Math.max(x, c.left - 6), Math.min(y + hh, c.bottom + 6) - Math.max(y, c.top - 6)];
        if (ox > 0 && oy > 0) price += 300 + ox * oy;
      }
      return { x, y, price };
    };
    // Stays where it is until another place is clearly better; otherwise it would flutter while the camera moves.
    let best = this.place >= 0 ? this.place : 0;
    let at = lay(best);
    for (let n = 0; n < PLACES.length; n++) {
      const q = lay(n);
      if (q.price < at.price - (this.place >= 0 && best === this.place ? 260 : 0)) [best, at] = [n, q];
    }
    this.place = best;
    const { x, y } = at;
    this.body.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    const side = a.y > y && a.y < y + hh;
    const fx = side ? (a.x < x ? x : x + w) : Math.min(x + w - rem, Math.max(x + rem, a.x + w * 0.06));
    const fy = side ? Math.min(y + hh - 0.4 * rem, Math.max(y + 0.4 * rem, a.y)) : a.y > y ? y + hh : y;
    const len = Math.max(0, Math.hypot(a.x - fx, a.y - fy) - 0.3 * rem);
    this.line.style.transform = `translate(${fx}px, ${fy}px) rotate(${Math.atan2(a.y - fy, a.x - fx)}rad)`;
    this.line.style.width = `${len}px`;
  }
}
