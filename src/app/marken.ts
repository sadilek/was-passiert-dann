import { digest, rehearsed } from '../render/engine-prepare.ts';

/**
 * Where does the loading time go? Collects intervals per kind of work and splits a stretch of time among them, so that
 * the parts add up to the whole. If several things happen at once, the one further up in ARTEN gets the time: what
 * occupies the main thread comes before what runs beside it.
 */
export const ARTEN = ['Shader schreiben', 'Kabel', 'Physik', 'Hochladen', 'Zeichnen', 'Shader übersetzen', 'Texturen umwandeln', 'Modelle entpacken', 'Dateien', 'Rest'] as const;
export type Art = (typeof ARTEN)[number];

type Zeug = Record<string, unknown>;

export class Marken {
  private list: [art: number, von: number, bis: number][] = [];
  private offen = new Map<symbol, [art: number, von: number]>();
  /** How many shaders were written, pipelines translated and so on since `leer()`. */
  zahl: Partial<Record<Art, number>> = {};
  /** Pipelines ordered since `leer()`. */
  shader = 0;

  /** Off during a run, where it would only cost time. */
  an = false;
  /** Shaders that were translated while the stopwatch was off, that is in the middle of a run: each one is a jerk. */
  spaet: string[] = [];

  leer(): void {
    this.an = true;
    this.list = [];
    this.zahl = {};
    this.shader = 0;
    performance.clearResourceTimings();
  }

  private beginne(art: Art): () => void {
    const id = Symbol(), i = ARTEN.indexOf(art), von = performance.now();
    this.offen.set(id, [i, von]);
    return () => {
      const bis = performance.now();
      this.offen.delete(id);
      if (bis - von < 0.05) return; // came from a cache
      this.list.push([i, von, bis]);
      this.zahl[art] = (this.zahl[art] ?? 0) + 1;
    };
  }

  /** From now on every call of this method counts as `art`, until it returns or its promise is settled. */
  horche(object: object, name: string, art: Art): void {
    const o = object as Zeug, f = o[name];
    if (typeof f !== 'function') return;
    const marken = this;
    o[name] = function (this: unknown, ...a: unknown[]): unknown {
      if (!marken.an) {
        if (art === 'Shader übersetzen' && name !== 'createShaderModule') marken.spaet.push(String((a[0] as { label?: string }).label ?? '?').replace(/^renderPipeline_|_\d+$/g, ''));
        return f.apply(this, a);
      }
      if (/^createRenderPipeline/.test(name)) marken.shader++;
      const ende = marken.beginne(art);
      let r: unknown;
      try {
        r = f.apply(this, a);
      } catch (e) {
        ende();
        throw e;
      }
      if (r instanceof Promise) r.then(ende, ende);
      else ende();
      return r;
    };
  }

  /** Seconds per kind between two moments of performance.now(). */
  teile(von: number, bis: number): Record<Art, number> {
    const all: [number, number, number][] = [...this.list, ...[...this.offen.values()].map(([art, t]): [number, number, number] => [art, t, bis])];
    const dateien = ARTEN.indexOf('Dateien');
    for (const e of performance.getEntriesByType('resource')) all.push([dateien, e.startTime, (e as PerformanceResourceTiming).responseEnd]);
    const kanten: [t: number, art: number, plus: number][] = [];
    for (const [art, a, b] of all) {
      const [x, y] = [Math.max(a, von), Math.min(b, bis)];
      if (y > x) kanten.push([x, art, 1], [y, art, -1]);
    }
    kanten.sort((a, b) => a[0] - b[0]);
    const out = Object.fromEntries(ARTEN.map((a) => [a, 0])) as Record<Art, number>;
    const an = ARTEN.map(() => 0);
    let t = von;
    const zaehle = (bis: number) => {
      const i = an.findIndex((n) => n > 0);
      out[ARTEN[i < 0 ? ARTEN.length - 1 : i]!] += (bis - t) / 1000;
      t = bis;
    };
    for (const [at, art, plus] of kanten) {
      zaehle(at);
      an[art]! += plus;
    }
    zaehle(bis);
    return out;
  }
}

/**
 * Lists every shader the first time its text reaches the graphics card. Has to be called before the engine starts. What
 * comes after a room has been prepared is missing in its recording (tools/shader-aufnahme.ts) or differs from it, and
 * then the player waits for it or sees a jerk.
 */
export function neueShader(): string[] {
  const neu: string[] = [], bekannt = new Set<number>();
  const p = (globalThis as { GPUDevice?: { prototype: GPUDevice } }).GPUDevice?.prototype;
  if (!p) return neu;
  const f = p.createShaderModule;
  p.createShaderModule = function (d) {
    const h = digest(d.code);
    if (!bekannt.has(h) && !rehearsed.has(h)) {
      bekannt.add(h);
      neu.push((d.label ?? '').replace(/^(fragment|vertex)_u?_?|_\d+$/g, '') || '?');
    }
    return f.call(this, d);
  };
  return neu;
}
