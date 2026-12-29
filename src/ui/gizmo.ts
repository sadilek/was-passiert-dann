import { getPart, GRAVITY, GRID, paramsOf, snap } from '../sim/index.ts';
import type { Placement } from '../sim/index.ts';
import { CANNON, muzzleAt } from '../sim/parts/kanone.ts';
import { CATAPULT } from '../sim/parts/katapult.ts';
import { TOASTER } from '../sim/parts/toaster.ts';
import { MAGNET } from '../sim/parts/magnet.ts';
import { FAN } from '../sim/parts/ventilator.ts';
import type { EditResult, Editor } from '../game/editor.ts';
import { button, clamp, finger, h } from './dom.ts';
import { icon } from './icons.ts';
import { sound } from './sound.ts';
import { convex, corners, distance, extent } from './stage.ts';
import type { Cover, Stage } from './stage.ts';

const NS = 'http://www.w3.org/2000/svg';
/** Options that bend something to one side: where its exit points to, along the part's own z. Same for all parts that have them. */
const SIDE: Record<string, number> = { links: -1, rechts: 1 };
export const SWATCH: Record<string, string> = { rot: '#c8402f', blau: '#3f78c9', gruen: '#4e9a58', gelb: '#e0b93a' };

/**
 * Handles of the selected part: a ring on the table with an arrow in running direction and a knob to turn it, a knob above
 * floating parts (drag it to raise), and a small plate with everything as buttons. The knobs never lie on the part itself. All of it is DOM above the canvas,
 * so it never competes with the camera.
 */
export class Gizmo {
  readonly el = h('div', { class: 'griffe', hidden: true });
  private svg = document.createElementNS(NS, 'svg');
  private ring = document.createElementNS(NS, 'path');
  private ringBack = document.createElementNS(NS, 'path');
  /** Plumb line of a part in the air, and what it hits: heights are hard to tell from the front. */
  private stem = document.createElementNS(NS, 'path');
  private mark = document.createElementNS(NS, 'path');
  /** Which way is forward: a small arrow on the ring, and for parts that throw or blow the beginning of the way through the air. */
  private front = document.createElementNS(NS, 'path');
  private flight = document.createElementNS(NS, 'path');
  private flightBack = document.createElementNS(NS, 'path');
  /** How far it hears, as a circle on the table, and the middle of everything in it that can be loud: that is what counts. */
  private range = document.createElementNS(NS, 'path');
  private heard = document.createElementNS(NS, 'path');
  private turnKnob = h('button', { type: 'button', class: 'knauf drehen', tabindex: -1, 'aria-label': 'Drehen, ziehen' }, icon('rechtsrum'));
  private liftKnob = h('button', { type: 'button', class: 'knauf heben', tabindex: -1, 'aria-label': 'Höhe, ziehen' }, icon('hoeher'));
  private plate = h('div', { class: 'schild', role: 'toolbar', 'aria-label': 'Gewähltes Teil' });
  private key = '';
  private size = { w: 0, h: 0 };
  /** Where the plate stands, and the pose for which that was chosen. */
  private spot: Spot = 'ueber';
  private spotFor = '';
  /** "Left" and "right" are those of the ball. On screen that may be anywhere: arrows show it, and turn with the camera. */
  private arrows: { el: HTMLElement; label: HTMLElement; side: number; angle: number }[] = [];
  private rem = 0;
  /** When a place for the plate was last looked for. */
  private looked = 0;
  private dragging = false;
  /** Degrees between the running direction and the knob on the ring. */
  private aside = 0;

  constructor(
    private stage: Stage, private editor: Editor,
    private host: { report(r: EditResult): void; free(): { top: number; bottom: number; sides: Cover[]; papers: Cover[] }; did(w: 'gedreht' | 'gehoben' | 'geloescht' | 'gesetzt'): void },
  ) {
    addEventListener('resize', () => (this.rem = 0)); // it depends on the height, see ui.css
    this.svg.setAttribute('class', 'ring');
    this.svg.setAttribute('aria-hidden', 'true');
    this.ringBack.setAttribute('class', 'dunkel');
    this.stem.setAttribute('class', 'lot');
    this.mark.setAttribute('class', 'treffer');
    this.front.setAttribute('class', 'vorn');
    this.flight.setAttribute('class', 'wurf');
    this.flightBack.setAttribute('class', 'dunkel wurf');
    this.range.setAttribute('class', 'weite');
    this.heard.setAttribute('class', 'gehoert');
    this.svg.append(this.range, this.heard, this.ringBack, this.flightBack, this.stem, this.mark, this.ring, this.front, this.flight);
    this.el.append(this.svg, this.turnKnob, this.liftKnob, this.plate);
    this.drag(this.turnKnob, (p, start) => {
      const step = getPart(p.part).yawStep;
      const angle = (e: PointerEvent): number | null => {
        const hit = this.stage.onPlane(e.clientX, e.clientY, p.y);
        return hit && (Math.atan2(-(hit.z - p.z), hit.x - p.x) * 180) / Math.PI;
      };
      const from = angle(start) ?? p.yaw;
      let last = p.yaw;
      return (e) => {
        const now = angle(e);
        if (now === null) return;
        const yaw = Math.round((p.yaw + now - from) / step) * step;
        if ((yaw - last) % 360 === 0) return;
        last = yaw;
        const r = this.editor.turnTo(p.id, yaw);
        this.host.report(r);
        if (r.ok) {
          sound.ui('drehen');
          this.host.did('gedreht');
        } else if (r.message) sound.ui('ungueltig');
      };
    });
    this.drag(this.liftKnob, (p, start) => {
      const a = this.stage.project(p);
      const b = this.stage.project({ ...p, y: p.y + 0.1 });
      const perPixel = 0.1 / Math.max(8, a.y - b.y);
      return (e) => {
        const now = this.editor.get(p.id);
        if (!now) return;
        const steps = Math.round((snap(p.y + (start.clientY - e.clientY) * perPixel) - now.y) / GRID);
        for (let i = 0; i < Math.abs(steps); i++) if (!this.editor.raise(p.id, Math.sign(steps)).ok) return;
        if (steps) {
          sound.ui('raster');
          this.host.did('gehoben');
        }
      };
    });
  }

  private drag(knob: HTMLElement, begin: (p: Placement, e: PointerEvent) => (e: PointerEvent) => void): void {
    let step: ((e: PointerEvent) => void) | null = null;
    knob.addEventListener('pointerdown', (e) => {
      const p = this.editor.get(this.editor.selected);
      if (!p || e.button !== 0) return;
      e.preventDefault();
      knob.setPointerCapture(e.pointerId);
      this.editor.begin();
      this.dragging = true;
      this.el.classList.add('aktiv');
      step = begin(p, e);
    });
    knob.addEventListener('pointermove', (e) => step?.(e));
    knob.addEventListener('lostpointercapture', () => {
      if (!step) return;
      step = null;
      this.dragging = false;
      this.el.classList.remove('aktiv');
      this.editor.commit();
    });
  }

  private act(fn: (id: string) => EditResult, ok: () => void): () => void {
    return () => {
      const id = this.editor.selected;
      if (!id) return;
      const r = fn(id);
      this.host.report(r);
      if (r.ok) ok();
      else sound.ui('ungueltig');
    };
  }

  /** Same commands as the buttons, for the keyboard. */
  readonly rotate = (dir: number) => this.act((id) => this.editor.rotate(id, dir), () => {
    sound.ui('drehen');
    this.host.did('gedreht');
  })();
  readonly raise = (dir: number) => this.act((id) => this.editor.raise(id, dir), () => {
    sound.ui('raster');
    this.host.did('gehoben');
  })();
  readonly remove = this.act((id) => this.editor.remove(id), () => {
    sound.ui('loeschen');
    this.host.did('geloescht');
  });
  readonly duplicate = this.act((id) => this.editor.duplicate(id), () => {
    sound.ui('setzen');
    this.host.did('gesetzt');
  });
  /** Cycles the first option; `value` sets one directly. */
  readonly option = (key?: string, value?: string | number | boolean) => this.act((id) => {
    const o = this.editor.options(this.editor.get(id)!);
    const s = key ? o.find((x) => x.spec.key === key) : o[0];
    if (!s) return { ok: false };
    const i = s.spec.values.findIndex((x) => x.value === s.value);
    return this.editor.setParam(id, s.spec.key, value ?? s.spec.values[(i + 1) % s.spec.values.length]!.value);
  }, () => sound.ui('klick'))();

  private fill(p: Placement): void {
    const def = getPart(p.part);
    const opts = this.editor.options(p);
    const left = this.editor.stock(p);
    const key = JSON.stringify([p.id, p.params, left > 0, def.floating ? p.y : 0]);
    if (key === this.key) return;
    this.key = key;
    const held = (document.activeElement as HTMLElement | null)?.closest('.schild') ? (document.activeElement as HTMLElement).dataset['hint'] : undefined;
    const cell = (...c: (Node | string | null | false)[]) => h('div', { class: 'gruppe' }, ...c);
    this.arrows = [];
    this.plate.replaceChildren(
      h('strong', { class: 'name' }, def.name),
      ...[
        def.yawStep !== 360 && cell(
          button({ icon: 'linksrum', name: 'Links herum drehen', key: 'R', on: () => this.rotate(1) }),
          button({ icon: 'rechtsrum', name: 'Rechts herum drehen', key: 'Umschalt + R', on: () => this.rotate(-1) }),
        ),
        def.floating && cell(
          button({ icon: 'tiefer', name: 'Tiefer', key: 'Q', on: () => this.raise(-1) }),
          h('output', { class: 'hoehe', title: 'Höhe über dem Tisch' }, `${Math.round(p.y * 100)} cm`),
          button({ icon: 'hoeher', name: 'Höher', key: 'E', on: () => this.raise(1) }),
        ),
        ...opts.map(({ spec, value }) => {
          const id = `opt-${spec.key}`;
          const colour = spec.values.every((x) => String(x.value) in SWATCH);
          const sides = spec.values.every((x) => String(x.value) in SIDE);
          return h('fieldset', { class: `wahl${colour ? ' farben' : ''}${sides ? ' pfeile' : ''}` }, h('legend', {}, spec.label), ...spec.values.map((x) => {
            const face = h('span', {}, colour ? '' : sides ? icon('hoeher') : x.label);
            const label = h('label', {
              'data-hint': colour ? `${spec.label}: ${x.label}` : null, ...(colour ? { style: `--farbe:${SWATCH[String(x.value)]}` } : {}),
            }, h('input', {
              type: 'radio', name: id, checked: x.value === value, 'aria-label': x.label, 'data-hint': `${spec.key}${x.value}`, onchange: () => this.option(spec.key, x.value),
            }), face);
            if (sides) this.arrows.push({ el: face, label, side: SIDE[String(x.value)]!, angle: NaN });
            return label;
          }));
        }),
        cell(
          left > 0 && button({ icon: 'doppelt', name: 'Verdoppeln', key: 'D', on: this.duplicate }),
          button({ icon: 'weg', name: 'Zurück in die Leiste', key: 'Entf', on: this.remove }),
        ),
      ].filter((x): x is HTMLDivElement | HTMLFieldSetElement => Boolean(x)),
    );
    if (held) this.plate.querySelector<HTMLElement>(`[data-hint="${held}"]`)?.focus();
    this.size = { w: this.plate.offsetWidth, h: this.plate.offsetHeight };
  }

  /** Turns the arrows the way the ball will roll on the screen, the one that points further to the left on the left. */
  private point(p: Placement): void {
    if (!this.arrows.length) return;
    const a = (p.yaw * Math.PI) / 180;
    const at = (z: number) => this.stage.project({ x: p.x + z * Math.sin(a), y: p.y, z: p.z + z * Math.cos(a) });
    const lean = this.arrows.map((o) => {
      const [from, to] = [at(o.side * 0.12), at(o.side * 0.18)];
      const angle = Math.round((Math.atan2(to.x - from.x, from.y - to.y) * 180) / Math.PI);
      if (angle !== o.angle) o.el.style.rotate = `${o.angle = angle}deg`;
      return Math.sin((angle * Math.PI) / 180);
    });
    // One above the other they stay as they are.
    const [l, r] = lean as [number, number];
    const fresh = !this.arrows[0]!.label.style.order;
    if (fresh || Math.abs(l - r) > 0.5) this.arrows.forEach((o, i) => { o.label.style.order = String(l <= r + 0.01 ? i + 1 : 2 - i); });
  }

  hide(): void {
    if (!this.el.hidden) this.el.hidden = true;
    this.key = '';
  }

  /** Where the handles and the plate are on screen: slips of paper keep clear of them. */
  boxes(): DOMRect[] {
    if (this.el.hidden || this.el.classList.contains('traegt')) return [];
    return [this.plate, this.turnKnob, this.liftKnob].filter((e) => !e.hidden).map((e) => e.getBoundingClientRect());
  }

  /** As far as an ear trumpet hears. Height does not matter to it, so the circle lies where nearly everything stands. */
  private listen(p?: Placement): void {
    const far = p?.part === 'hoerrohr' ? paramsOf(p)['weite'] as number : 0;
    const s = this.editor.session;
    const loud = far ? [...s.level.fixed, ...s.placements].filter((o) => LOUD.has(o.part) && Math.hypot(o.x - p!.x, o.z - p!.z) <= far + 0.005) : [];
    trace(this.range, far ? circle(this.stage, p!.x, 0.002, p!.z, far) : '');
    trace(this.heard, loud.map((o) => circle(this.stage, o.x, o.y + 0.002, o.z, 0.016)).join(''));
  }

  /** Straight down from the part to the first thing below it; from a magnet, straight down from its head. */
  private plumb(part: Placement, group: readonly Placement[] = []): void {
    const p = part.part === 'magnet' ? { ...part, y: part.y + MAGNET.pole } : part;
    if (!(getPart(p.part).floating || p !== part) || p.y < 0.001) {
      trace(this.stem, '');
      trace(this.mark, '');
      return;
    }
    const s = this.editor.session;
    const all = [...s.level.fixed, ...s.placements.filter((o) => !group.some((g) => g.id === o.id))];
    const hit = this.stage.below(p, all, p.id);
    const o = all.find((q) => q.id === hit.id);
    const from = this.stage.project(p);
    const to = this.stage.project({ x: p.x, y: hit.y, z: p.z });
    trace(this.stem, `M${from.x.toFixed(1)} ${from.y.toFixed(1)}L${to.x.toFixed(1)} ${to.y.toFixed(1)}`);
    // Something that catches is marked as a whole, everything else only where it is hit.
    const catches = o !== undefined && CATCHES.has(o.part);
    const [at, r] = catches ? [o, extent(o).radius] : [p, 0.022];
    trace(this.mark, circle(this.stage, at.x, hit.y + 0.002, at.z, r));
    this.mark.classList.toggle('faengt', catches);
  }

  /** The first piece of the way that something thrown or blown away by this part takes. Where it ends is for the player to find out. Returns its highest point on screen. */
  private fly(p?: Placement): number {
    const way = p ? launch(p) : [];
    let d = '';
    let highest = Infinity;
    if (p && way.length > 1) {
      const a = (p.yaw * Math.PI) / 180;
      const pts = way.map(([x, y]) => this.stage.project({ x: p.x + x * Math.cos(a), y: p.y + y, z: p.z - x * Math.sin(a) }));
      highest = Math.min(...pts.map((o) => o.y)) - 8;
      const [q, e] = [pts.at(-4) ?? pts[0]!, pts.at(-1)!];
      const n = Math.hypot(e.x - q.x, e.y - q.y) || 1;
      const [ux, uy] = [((e.x - q.x) / n) * 13, ((e.y - q.y) / n) * 13];
      const f = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`;
      d = `M${pts.map((o) => f(o.x, o.y)).join('L')}M${f(e.x - ux - uy * 0.62, e.y - uy + ux * 0.62)}L${f(e.x, e.y)}L${f(e.x - ux + uy * 0.62, e.y - uy - ux * 0.62)}`;
    }
    trace(this.flight, d);
    trace(this.flightBack, d);
    return highest;
  }

  /**
   * Per frame, after the camera has moved. `carried`: the part in the hand, which has no handles but a plumb line, and `group`
   * everything that moves with it: the layout still has that where it was.
   */
  frame(visible: boolean, carried?: Placement, group: readonly Placement[] = []): void {
    this.el.classList.toggle('traegt', carried !== undefined);
    if (carried) {
      this.key = '';
      this.el.hidden = false;
      this.plumb(carried, group);
      this.listen(carried);
      this.fly(carried);
      return;
    }
    const p = visible ? this.editor.get(this.editor.selected) : undefined;
    // Asked before anything is written, or the browser would have to lay out the page twice per frame.
    const free = p && this.host.free();
    const highest = this.fly(p);
    this.listen(p);
    if (!p || !free) {
      this.hide();
      return;
    }
    const first = this.el.hidden || this.key === '';
    this.el.hidden = false;
    this.fill(p);
    this.point(p);
    if (first) this.size = { w: this.plate.offsetWidth, h: this.plate.offsetHeight };
    const def = getPart(p.part);
    const { radius, top } = extent(p);
    // On small parts the knob would lie on the part itself; a finger needs more room than a mouse.
    const centre = this.stage.project(p);
    const beside = this.stage.project({ x: p.x + this.stage.engine.camera.matrixWorld.elements[0]! * 0.1, y: p.y, z: p.z + this.stage.engine.camera.matrixWorld.elements[2]! * 0.1 });
    const r = Math.max(radius + 0.035, ((finger() ? 88 : 46) / Math.max(20, Math.hypot(beside.x - centre.x, beside.y - centre.y))) * 0.1);
    const a = (p.yaw * Math.PI) / 180;
    const at = (ang: number, rad: number) => this.stage.project({ x: p.x + Math.cos(ang) * rad, y: p.y + 0.002, z: p.z - Math.sin(ang) * rad });
    const d = circle(this.stage, p.x, p.y + 0.002, p.z, r);
    trace(this.ring, d);
    trace(this.ringBack, d);
    const head = this.stage.project({ ...p, y: top });
    this.plumb(p);
    const rem = this.rem ||= parseFloat(getComputedStyle(document.documentElement).fontSize);
    const hull = convex(corners(p).map((c) => this.stage.project(c)));
    // From the middle of a knob to the outline of the part: a finger on the knob must not cover it.
    const knob = (finger() ? 26 : 1.15 * rem) + 4;
    this.liftKnob.hidden = !def.floating;
    let lift = head.y - 1.6 * rem;
    for (let i = 0; i < 80 && distance(hull, head.x, lift) < knob; i++) lift -= 4;
    this.liftKnob.style.transform = `translate(${head.x.toFixed(1)}px, ${lift.toFixed(1)}px) translate(-50%, -50%)`;

    this.turnKnob.hidden = def.yawStep === 360;
    const pointed = !this.turnKnob.hidden && def.category !== 'bau';
    const ahead = RECEIVES.has(p.part) ? a + Math.PI : a;
    const tip = [at(ahead, r * 1.24), at(ahead + 0.17, r * 1.03), at(ahead - 0.17, r * 1.03)] as const;
    trace(this.front, pointed ? `M${tip.map((q) => `${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join('L')}Z` : '');
    if (!this.dragging && !this.turnKnob.hidden) {
      const spot = (off: number) => at(ahead + (off * Math.PI) / 180, r);
      const room = (off: number): number => {
        const q = spot(off);
        return Math.min(
          distance(hull, q.x, q.y) - knob, pointed ? distance(convex([...tip]), q.x, q.y) - knob + 4 : Infinity,
          def.floating ? Math.hypot(q.x - head.x, q.y - lift) - 2 * knob : Infinity,
          q.y - free.top - knob, free.bottom - knob - q.y, q.x - knob, innerWidth - knob - q.x,
        );
      };
      // As close to the arrow as there is room; it stays where it is until it gets too tight there.
      const best = SIDES.find((off) => room(off) >= 0) ?? SIDES.reduce((x, y) => (room(y) > room(x) ? y : x));
      if (first || room(this.aside) < 0 || Math.abs(this.aside) > Math.abs(best) + 30) this.aside = best;
    }
    const k = at(ahead + (this.aside * Math.PI) / 180, r);
    this.turnKnob.style.transform = `translate(${k.x.toFixed(1)}px, ${k.y.toFixed(1)}px) translate(-50%, -50%)`;

    if (this.dragging) return;
    const box = this.stage.screenBox(p);
    const ringPts = Array.from({ length: 12 }, (_, i) => at((i / 12) * Math.PI * 2, r));
    const [ringLeft, ringRight, ringBottom] = [Math.min(...ringPts.map((q) => q.x)), Math.max(...ringPts.map((q) => q.x)), Math.max(...ringPts.map((q) => q.y))];
    const { w, h: tall } = this.size;
    const up = Math.min(box.y0, highest, def.floating ? lift - 1.4 * rem : head.y) - 0.9 * rem - tall;
    const [middle, level] = [(box.x0 + box.x1) / 2, (Math.min(box.y0, ringPts[0]!.y) + ringBottom) / 2 - tall / 2];
    const [toLeft, toRight] = [Math.min(box.x0, ringLeft) - 2 * rem, Math.max(box.x1, ringRight) + 2 * rem];
    const wish = (s: Spot): [number, number] => {
      switch (s) {
        case 'ueber': return [middle - w / 2, up];
        case 'unter': return [middle - w / 2, Math.max(box.y1, ringBottom) + 1.4 * rem];
        case 'links': return [toLeft - w, level];
        case 'rechts': return [toRight, level];
        case 'hoch': return [middle - w / 2, up - 1.5 * tall];
        case 'linksoben': return [middle - w, up];
        case 'rechtsoben': return [middle, up];
      }
    };
    const place = (s: Spot): { x: number; y: number; off: number } => {
      const [wx, wy] = wish(s);
      const y = clamp(wy, free.top, Math.max(free.top, free.bottom - tall));
      // Beside whatever else lies at the edges at this height.
      let [left, right] = [rem, innerWidth - rem];
      for (const c of free.sides) {
        if (c.bottom < y || c.top > y + tall) continue;
        if ((c.left + c.right) / 2 < innerWidth / 2) left = Math.max(left, c.right + 8);
        else right = Math.min(right, c.left - 8);
      }
      const x = clamp(wx, left, Math.max(left, right - w));
      // Sideways the plate above or below may give way, beside the part it would come to lie on it.
      return { x, y, off: Math.abs(y - wy) + (s === 'links' || s === 'rechts' ? Math.abs(x - wx) : 0) };
    };
    /** How much of the plate lies under a slip of paper. */
    const buried = (c: { x: number; y: number }): number => free.papers.reduce((sum, o) =>
      sum + (Math.max(0, Math.min(o.right, c.x + w) - Math.max(o.left, c.x)) * Math.max(0, Math.min(o.bottom, c.y + tall) - Math.max(o.top, c.y))) / (w * tall), 0);
    // Chosen once for every place of the part, so that the plate does not jump about while the camera moves.
    const pose = [p.id, p.x, p.y, p.z, p.yaw, w, free.papers.length].join();
    const now = place(this.spot);
    const time = performance.now();
    // On a telephone there may be no good place at all, and looking for one in every frame would be felt.
    if (pose !== this.spotFor || (time - this.looked > 250 && (now.off > 0.4 * rem || buried(now) > 0.02))) {
      this.spotFor = pose;
      this.looked = time;
      const s = this.editor.session;
      const others = [...s.level.fixed, ...s.placements].filter((o) => o.id !== p.id).map((o) => this.stage.screenBox(o));
      const covers = (c: { x: number; y: number }): number => others.reduce((sum, o) => {
        const [ox, oy] = [Math.min(o.x1, c.x + w) - Math.max(o.x0, c.x), Math.min(o.y1, c.y + tall) - Math.max(o.y0, c.y)];
        return ox > 0 && oy > 0 ? sum + (ox * oy) / Math.max(1, Math.min((o.x1 - o.x0) * (o.y1 - o.y0), w * tall)) : sum;
      }, 0);
      const cost = SPOTS.map((k, i) => {
        const c = place(k);
        return covers(c) + buried(c) * 8 + (c.off / tall) * 4 + i * 0.06;
      });
      this.spot = SPOTS[cost.indexOf(Math.min(...cost))]!;
    }
    const { x, y } = place(this.spot);
    this.plate.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
}

/** Places for the plate around the part, the best first. */
const SPOTS = ['ueber', 'unter', 'linksoben', 'rechtsoben', 'links', 'rechts', 'hoch'] as const;
type Spot = (typeof SPOTS)[number];
/** Parts that are turned towards something: the arrow shows where they look or listen, which is backwards for the chain. */
const RECEIVES = new Set(['fotozelle', 'hoerrohr']);
/** Degrees beside the arrow at which the knob may sit on the ring. */
const SIDES = Array.from({ length: 19 }, (_, i) => i * 10).flatMap((d) => (d % 180 ? [d, -d] : [d]));

/** Beginning of the flight in part-local x and y. */
function launch(p: Placement): [number, number][] {
  const o = paramsOf(p);
  const arc = (x: number, y: number, vx: number, vy: number, t: number): [number, number][] =>
    Array.from({ length: 15 }, (_, i) => (i / 14) * t).map((s) => [x + vx * s, y + vy * s - (GRAVITY / 2) * s * s]);
  switch (p.part) {
    case 'toaster': {
      const [vx, vy] = TOASTER[o['wurf'] as 'hoch' | 'vorn'];
      return arc(0, TOASTER.h + 0.04, vx, vy, vx ? 0.4 : 0.12);
    }
    case 'kanone': {
      const w = ((o['winkel'] as number) * Math.PI) / 180;
      const from = muzzleAt(o['winkel'] as number);
      return arc(from.x + 0.03 * Math.cos(w), from.y + 0.03 * Math.sin(w), CANNON.speed * Math.cos(w), CANNON.speed * Math.sin(w), 0.07);
    }
    case 'katapult': {
      const v = CATAPULT.speed[o['spannung'] as string]! * Math.SQRT1_2;
      const s = CATAPULT.arm * Math.SQRT1_2;
      return arc(CATAPULT.pivot.x - s, CATAPULT.pivot.y + s, v, v, 0.22);
    }
    case 'ventilator': return arc(FAN.front + 0.03, FAN.axis, 1, 0, 0.26).map(([x]) => [x, FAN.axis]);
    default: return [];
  }
}

/** What makes a noise that an ear trumpet hears. */
const LOUD = new Set(['ballon', 'glocke', 'grammophon', 'kanone', 'knallfrosch', 'kuckucksuhr', 'rakete', 'wecker']);
/** Parts that something is meant to fall into. */
const CATCHES = new Set(['korb', 'trichter', 'flaschenzug', 'trampolin']);

/** Only what has changed is drawn again. */
function trace(path: SVGPathElement, d: string): void {
  if (path.getAttribute('d') !== d) path.setAttribute('d', d);
}

/** A circle lying flat in the room, as a path on screen. */
function circle(stage: Stage, x: number, y: number, z: number, r: number): string {
  let d = '';
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const q = stage.project({ x: x + Math.cos(a) * r, y, z: z - Math.sin(a) * r });
    d += `${i ? 'L' : 'M'}${q.x.toFixed(1)} ${q.y.toFixed(1)}`;
  }
  return `${d}Z`;
}
