import type * as THREE from 'three/webgpu';

/** One pass of the graphics card, in milliseconds of its own clock. */
export interface Spanne { name: string; start: number; end: number }

interface Backend {
  beginTimer(): object | null;
  endTimer(t: object | null): Promise<{ start: number | null; end: number | null } | null>;
  beginRender(context: unknown): unknown;
}

/**
 * Times every pass by itself. three times whatever is drawn between the start and the end of a timer, so each pass gets
 * a timer of its own. A pass is called what the scene or the quad is called that it draws.
 */
export class Stoppuhr {
  private spannen: Spanne[] | null = null;
  private wartet: Promise<void>[] = [];

  constructor(renderer: THREE.WebGPURenderer) {
    const backend = renderer.backend as unknown as Backend, stapel: string[] = [];
    const { render } = renderer, begin = backend.beginRender;
    renderer.render = (scene, camera) => {
      stapel.push(scene.name.replace(/ ?\d+$/, '') || 'Endbild');
      try {
        render.call(renderer, scene, camera);
      } finally {
        stapel.pop();
      }
    };
    backend.beginRender = (context) => {
      const ziel = this.spannen;
      if (!ziel) return begin.call(backend, context);
      const name = stapel.at(-1) ?? 'Endbild', t = backend.beginTimer();
      try {
        return begin.call(backend, context);
      } finally {
        this.wartet.push(backend.endTimer(t).then((r) => {
          if (r && r.start !== null && r.end !== null) ziel.push({ name, start: r.start, end: r.end });
        }, () => {}));
      }
    };
  }

  /** Everything drawn from now on is timed. */
  an(): void {
    this.spannen = [];
    this.wartet = [];
  }

  /** @returns the passes since `an()`; empty if the device cannot time them */
  async aus(): Promise<Spanne[]> {
    const { spannen } = this;
    this.spannen = null;
    // The last results are only read back with the next frames.
    await Promise.race([Promise.all(this.wartet), new Promise((r) => setTimeout(r, 1500))]);
    return [...(spannen ?? [])];
  }
}

/**
 * Milliseconds the card was busy with each kind of pass, added up. A tablet starts with the triangles of the next pass
 * while it still fills the pixels of the last one, so a pass only counts from the end of the one before it.
 */
export function kosten(spannen: Spanne[]): Record<string, number> {
  const out: Record<string, number> = {};
  let bis = -Infinity;
  for (const s of [...spannen].sort((a, b) => a.end - b.end || a.start - b.start)) {
    out[s.name] = (out[s.name] ?? 0) + Math.max(0, s.end - Math.max(bis, s.start));
    bis = Math.max(bis, s.end);
  }
  return out;
}
