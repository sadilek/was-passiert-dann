import { getPart } from '../sim/index.ts';
import type { Placement } from '../sim/index.ts';
import type { Editor } from '../game/editor.ts';
import type { Save } from '../game/save.ts';
import type { Bench } from './bench.ts';
import { Slip } from './slip.ts';
import type { Anchor } from './slip.ts';
import { extent } from './stage.ts';
import type { Cover, Stage } from './stage.ts';
import { finger } from './dom.ts';
import { Tale, telling } from './tale.ts';
import { ANSAGEN } from './texte.ts';
import type { Ansage } from './texte.ts';

type Did = 'gesetzt' | 'bewegt' | 'gedreht' | 'gehoben' | 'geloescht' | 'blick' | 'gestartet';
interface Step {
  key: string;
  /** Levels in which this may appear for the first time. */
  from: number;
  to: number;
  ends: Did[];
  when(): boolean;
  says(): Ansage;
  at(): Anchor | null;
  /** What it is about and therefore must not cover. */
  about?(): Cover | null | (Cover | null)[];
}

/**
 * First steps, shown one at a time where they happen and gone for good once done. Nothing here depends on the contents
 * of a particular level: every step waits for a situation, not for a level script.
 */
export class Coach {
  private slip: Slip;
  readonly el: HTMLElement;
  private steps: Step[];
  private now: Step | null = null;
  private tale: Tale | null = null;
  /** The slip is there, but somebody is still reading something else. */
  private waits = false;
  /** Milliseconds the current situation has lasted; hints should not pop up mid-gesture. */
  private calm = 0;

  constructor(private save: Save, private editor: Editor, private stage: Stage, bench: () => Bench, els: { shelf(): Element | null; knob: Element; ring(): Element | null; lift(): Element | null; avoid(): Cover[] }) {
    this.slip = new Slip(els.avoid);
    this.el = this.slip.el;
    const s = editor.session;
    const box = (p: Placement): Cover => {
      const b = stage.screenBox(p);
      return { left: b.x0, top: b.y0, right: b.x1, bottom: b.y1 };
    };
    const top = (el: Element | null, side: 'top' | 'left' = 'top'): Anchor | null => {
      const r = el?.getBoundingClientRect();
      if (!r?.width) return null;
      return side === 'top' ? { x: r.left + r.width / 2, y: r.top } : { x: r.left, y: r.top + r.height / 2 };
    };
    // "Good enough" counts: most gaps leave a little room.
    const fills = (q: Placement, p: Omit<Placement, 'id'>) => q.part === p.part && Math.hypot(q.x - p.x, q.z - p.z) < 0.11 && (q.yaw - p.yaw) % 360 === 0;
    const missing = () => s.level.solution.find((p) => !s.placements.some((q) => fills(q, p)));
    const selected = () => editor.get(editor.selected);
    const askew = (q: Placement) => {
      const gap = missing();
      return gap !== undefined && gap.part === q.part && gap.yaw !== q.yaw && !s.level.solution.some((p) => fills(q, p));
    };
    this.steps = [
      {
        key: 'nehmen', from: 1, to: 2, ends: ['gesetzt'], when: () => !s.placements.length && !bench().carry,
        says: () => 'erste-nehmen', at: () => top(els.shelf()),
      },
      {
        key: 'luecke', from: 1, to: 1, ends: ['gesetzt'], when: () => bench().carry !== null && missing() !== undefined,
        says: () => 'erste-luecke', at: () => {
          const p = missing();
          return p ? stage.project({ x: p.x, y: extent({ ...p, id: '' }).top, z: p.z }) : null;
        },
        about: () => {
          const p = missing();
          return p ? box({ ...p, id: '' }) : null;
        },
      },
      {
        key: 'drehen', from: 1, to: 20, ends: ['gedreht'],
        when: () => {
          const p = selected();
          return p !== undefined && getPart(p.part).yawStep !== 360 && (s.level.n > 2 || askew(p));
        },
        says: () => (finger() ? 'erste-drehen-finger' : 'erste-drehen-maus'), at: () => {
          const a = top(els.ring());
          return a && { x: a.x, y: a.y + 4 };
        },
      },
      {
        key: 'starten', from: 1, to: 2, ends: ['gestartet'],
        when: () => s.placements.length > 0 && !bench().carry && s.remaining().every((r) => r.left === 0)
          && (!missing() || !editor.selected),
        says: () => (finger() ? 'erste-starten-finger' : 'erste-starten-maus'), at: () => top(els.knob),
      },
      {
        key: 'blick', from: 2, to: 4, ends: ['blick'], when: () => !bench().carry && !editor.selected && !s.placements.length,
        says: () => (finger() ? 'erste-blick-finger' : 'erste-blick-maus'), at: () => stage.project({ x: 0.15, y: 0, z: 0.45 }),
        about: () => [...s.level.fixed, ...s.level.solution.map((p) => ({ ...p, id: '' }))].map(box),
      },
      {
        key: 'hoehe', from: 2, to: 20, ends: ['gehoben'],
        when: () => {
          const p = selected();
          return p !== undefined && getPart(p.part).floating === true && !this.open('drehen');
        },
        says: () => 'erste-hoehe', at: () => top(els.lift()),
      },
    ];
  }

  private open(key: string): boolean {
    return !this.save.data.seen.includes(`erste:${key}`);
  }

  did(w: Did): void {
    for (const s of this.steps) {
      if (s.ends.includes(w) && this.open(s.key) && (this.now === s || w === 'gesetzt' || w === 'gestartet')) this.save.once(`erste:${s.key}`);
    }
  }

  frame(dt: number, active: boolean, level: number): void {
    const s = active ? this.steps.find((x) => level >= x.from && level <= x.to && this.open(x.key) && x.when()) ?? null : null;
    if (s !== this.now) {
      this.now = s;
      this.calm = 0;
      this.waits = false;
      this.slip.hide();
      this.tale?.stop();
    } else if (s && this.calm < 0.5) {
      this.calm += dt;
      if (this.calm >= 0.5) {
        const id = s.says();
        this.tale = new Tale(id, [ANSAGEN[id]], { hand: false });
        this.slip.show(s.key, [...this.tale.lines, this.tale.sign], () => s.at(), () => [s.about?.() ?? null].flat().filter((c) => !!c));
        this.waits = true;
      }
    }
    if (s && this.waits && !telling()) {
      this.waits = false;
      void this.tale?.offer();
    }
    this.slip.frame();
  }
}
