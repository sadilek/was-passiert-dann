export type Quality = 'tablet' | 'niedrig' | 'mittel' | 'hoch' | 'ultra';

/** Everything the renderer derives from the quality level. Change numbers here, not in the passes. */
export interface QualitySettings {
  /** Canvas pixels. The browser scales the rest, so a 6K display never decides the cost. */
  outputPixels: number;
  /** Pixels rendered per frame before temporal upscaling. */
  internalPixels: number;
  /** Lower bound for the dynamic resolution, as a fraction of the internal size. */
  minDynamic: number;
  temporal: boolean;
  shadowMap: number;
  shadowTaps: number;
  contactSteps: number;
  /** Samples for the wide, faint shadow of the light that comes in through the windows; 0 = off. */
  skyTaps: number;
  /** Edge length of the shadow cube of the strongest effect light; 0 = off. */
  lightShadow: number;
  aoSamples: number;
  /** Reflections: resolution relative to the internal size; 0 = off. */
  ssr: number;
  godraySteps: number;
  dof: boolean;
  /** Number of dynamic effect lights shaded at the same time. */
  effectLights: number;
  dust: number;
  anisotropy: number;
  /**
   * One forward pass with 4× multisampling instead of the deferred chain (post-forward.ts). Made for tile-based GPUs:
   * nothing but the finished picture leaves the tile memory.
   */
  forward: boolean;
}

export const QUALITY: Record<Quality, QualitySettings> = {
  // 1.5 device-independent pixels of the 12.9" iPad. The display has 2, but nobody sees that in motion; the GPU does.
  tablet: {
    outputPixels: 2049 * 1536, internalPixels: 2049 * 1536, minDynamic: 0.62, temporal: false, shadowMap: 1536, shadowTaps: 12,
    contactSteps: 0, skyTaps: 10, lightShadow: 0, aoSamples: 0, ssr: 0, godraySteps: 0, dof: false, effectLights: 3, dust: 0.35, anisotropy: 4, forward: true,
  },
  niedrig: {
    outputPixels: 1600 * 900, internalPixels: 1280 * 720, minDynamic: 0.7, temporal: true, shadowMap: 1536, shadowTaps: 6,
    contactSteps: 0, skyTaps: 0, lightShadow: 0, aoSamples: 0, ssr: 0, godraySteps: 0, dof: false, effectLights: 2, dust: 0, anisotropy: 4, forward: false,
  },
  mittel: {
    outputPixels: 2560 * 1440, internalPixels: 1706 * 960, minDynamic: 0.7, temporal: true, shadowMap: 2048, shadowTaps: 10,
    contactSteps: 8, skyTaps: 6, lightShadow: 256, aoSamples: 9, ssr: 0, godraySteps: 12, dof: true, effectLights: 4, dust: 0.5, anisotropy: 8, forward: false,
  },
  hoch: {
    outputPixels: 3360 * 1890, internalPixels: 2560 * 1440, minDynamic: 0.62, temporal: true, shadowMap: 3072, shadowTaps: 10,
    contactSteps: 8, skyTaps: 8, lightShadow: 512, aoSamples: 12, ssr: 0.4, godraySteps: 12, dof: true, effectLights: 6, dust: 1, anisotropy: 8, forward: false,
  },
  ultra: {
    outputPixels: 3840 * 2160, internalPixels: 3840 * 2160, minDynamic: 0.6, temporal: true, shadowMap: 4096, shadowTaps: 20,
    contactSteps: 16, skyTaps: 12, lightShadow: 1024, aoSamples: 16, ssr: 0.5, godraySteps: 24, dof: true, effectLights: 8, dust: 1, anisotropy: 16, forward: false,
  },
};

/** WebGL 2 fallback: same look, none of the passes that need compute-class bandwidth. */
export function forWebGL(q: QualitySettings): QualitySettings {
  return { ...q, outputPixels: Math.min(q.outputPixels, 1920 * 1080), internalPixels: Math.min(q.internalPixels, 1600 * 900),
    ssr: 0, godraySteps: 0, contactSteps: 0, skyTaps: 0, lightShadow: 0, dust: 0, shadowTaps: Math.min(q.shadowTaps, 8) };
}

/**
 * For a device that has lost its graphics more than once: a third, then half of the pixels less, and smaller shadows. On the
 * tablet the number of shadow samples stays, because it is part of the shader text: with another one the recordings
 * (engine-prepare.ts) would not fit, and it would have to compile when it can least afford it.
 */
export function modest(q: QualitySettings, level: number): QualitySettings {
  if (!level) return q;
  const px = level > 1 ? 0.5 : 0.68;
  const taps = q.forward ? {} : { shadowTaps: Math.min(q.shadowTaps, 8), skyTaps: Math.min(q.skyTaps, 6) };
  return { ...q, ...taps, outputPixels: q.outputPixels * px, internalPixels: q.internalPixels * px, shadowMap: Math.min(q.shadowMap, 1024), lightShadow: 0, ssr: 0, effectLights: Math.min(q.effectLights, 2), dust: 0 };
}

/** Discrete steps keep render targets from being reallocated all the time. */
const STEPS = [1, 0.88, 0.78, 0.7, 0.62, 0.55];
const FULL = 1000 / 60;
const HALF = 1000 / 30;
/** Seconds without trouble before a higher resolution is tried, at first and at most. */
const PATIENCE = { first: 8, most: 128 };
/** Seconds after a step up in which trouble means: that was too much. */
const TRIAL = 12;
/** Share of the graphics time that does not depend on the resolution: triangles, shadow maps. */
const FIXED = 0.35;
/** Graphics time as a share of the time per frame: too much, what to aim for, and what the next step may take. */
const LOAD = { late: 0.93, aim: 0.85, up: 0.8 };

/** So many left-out frames in a short time are no accident. */
const GAPS = 4;
/** While sparing: times to ask for in one go, and the seconds until the next go, or if frames come late. */
const PROBE = { times: 20, every: 6, late: 3 };

/** Factors for a table at rest and for a run. */
export interface Learned { rest: number; run: number }

/**
 * Chooses a resolution factor. With the time that the graphics card works on a frame (`gpu()`) it can tell what a step
 * will bring and goes straight to the right one. Without, it has only the time between frames: down when they come late,
 * up by trying, and if a try fails, the next one has to wait twice as long, so the picture settles instead of
 * oscillating.
 *
 * A card may also be late although its times look fine, because others draw with it as well. That shows in frames that
 * are left out (`missed()`).
 *
 * In low-power mode the system allows 30 frames per second and no resolution helps. Then 30 becomes the goal, at the
 * full resolution, until frames come faster again.
 *
 * A run costs more than a table at rest, so each has a factor of its own, and the change comes with the start of the run
 * instead of a moment after the first late frames.
 *
 * On a tablet every time costs memory (engine-clock.ts), so there it is `sparing`: at rest it asks for none and lives on
 * what it was told when the room appeared (`settle()`, `know()`), during a run it asks now and then. In between, only
 * left-out frames can prove that the card is overloaded.
 *
 * Tell it only about frames of a game that is under way: while something loads or compiles, late frames mean nothing.
 */
export class DynamicResolution {
  enabled = true;
  factor = 1;
  /** Milliseconds a frame may take at the moment. */
  target = FULL;
  sparing = false;
  private i = 0;
  private trouble = 0;
  private calm = 0;
  private hold = 1.5;
  private trial = 0;
  private patience = PATIENCE.first;
  private mean = FULL;
  private quick = 0;
  private slow = 0;
  /** Smoothed graphics milliseconds at the present step, and how many frames went into it. */
  private cost = 0;
  private samples = 0;
  /** The card has told a time at least once. What settle() is given may come from the page. */
  private timed = false;
  /** Frames were left out before the next one; how often that has happened, one forgotten each second. */
  private gap = false;
  private gaps = 0;
  private running = false;
  /** What the other of the two states has learned. */
  private other: { factor: number; patience: number; cost: number } | null = null;
  /** While sparing: whether it is asking right now, and the seconds since. */
  private asking = false;
  private since = 0;

  constructor(private min: number) {}

  /** @param known what has proved right before, for example in the same room */
  reset(min: number, known?: Learned): void {
    this.min = min;
    this.running = this.asking = false;
    this.patience = PATIENCE.first;
    this.target = this.mean = FULL;
    this.trial = this.quick = this.slow = this.cost = 0;
    this.other = known ? { factor: known.run, patience: PATIENCE.first, cost: 0 } : null;
    this.to(this.step(known?.rest ?? 1), 1.5);
  }

  /** Whether it wants to hear how long the graphics card works on the next frame. */
  get asks(): boolean {
    return !this.sparing || (this.enabled && this.asking);
  }

  /** Worth keeping for the next time. */
  get learned(): Learned {
    const other = this.other?.factor ?? this.factor;
    return this.running ? { rest: other, run: this.factor } : { rest: this.factor, run: other };
  }

  /** Call when a run begins or ends. @returns true if `factor` changed */
  enter(running: boolean): boolean {
    if (running === this.running) return false;
    this.running = running;
    const { factor, patience, cost } = this;
    const next = this.other;
    this.other = { factor, patience, cost };
    this.trial = this.trouble = this.calm = this.gaps = this.samples = 0;
    this.asking = running;
    if (!next) return false;
    this.patience = next.patience;
    const i = this.step(next.factor);
    const changed = this.enabled && i !== this.i && this.to(i, 0.3);
    if (next.cost) this.cost = next.cost;
    return changed;
  }

  /** Milliseconds that the graphics card has worked on one frame. */
  gpu(ms: number): void {
    if (!this.timed) this.trouble = this.calm = 0; // counted in other units so far
    this.timed = true;
    // The first ones after a change still belong to the old size.
    const n = ++this.samples - 3;
    if (n > 0) this.cost += (Math.min(ms, 80) - this.cost) * Math.max(0.08, 1 / n);
  }

  /** Milliseconds that the card has worked on a frame at rest, in a room whose resolutions are known. The least counts. */
  know(ms: number): void {
    if (!this.sparing || this.running) return;
    this.timed = true;
    this.cost = this.cost ? Math.min(this.cost, ms) : ms;
  }

  /** The card had not finished enough to begin another frame. */
  missed(): void {
    this.gap = true;
  }

  /**
   * For a picture that nobody sees yet: takes the step that fits the time it needs at rest, and remembers one for the
   * time it needs during a run. @returns true if `factor` changed
   *
   * @param sure the times come from the card and not from the page
   */
  settle(rest: number, run: number, sure = false): boolean {
    if (!this.enabled) return false;
    this.timed ||= sure;
    this.cost = run;
    const factor = STEPS[this.fitting(LOAD.aim)]!;
    this.other = { factor, patience: PATIENCE.first, cost: this.at(factor) };
    this.cost = rest;
    const i = this.fitting(LOAD.aim);
    return i !== this.i && this.to(i, 1);
  }

  /** @returns true if `factor` changed. */
  update(dt: number): boolean {
    if (!this.enabled || dt > 0.25) return false; // tab switch, level load
    const ms = dt * 1000;
    this.hold -= dt;
    this.mean += (Math.min(ms, 60) - this.mean) * 0.04;
    if (this.trial > 0) {
      this.trial -= dt;
      if (this.trial <= 0) this.patience = Math.max(PATIENCE.first, this.patience / 2);
    }
    this.gaps = Math.max(0, this.gaps - dt) + (this.gap ? 1 : 0);
    const late = this.gap || ms > this.target * 1.25;
    this.gap = false;
    if (!this.timed) return this.byPace(dt, ms);
    if (this.sparing && this.running) this.probe(dt, late);
    return (this.samples > 12 || !this.asks) && this.byCard(dt);
  }

  /** Asks for some times now and then, and for more as long as it is not clear what they mean. */
  private probe(dt: number, late: boolean): void {
    if (this.asking) {
      if (this.samples < PROBE.times || this.trouble > 0) return;
      this.asking = false;
      this.since = 0;
    } else if ((this.since += dt) > (late ? PROBE.late : PROBE.every)) {
      this.asking = true;
      this.samples = 0;
    }
  }

  private byCard(dt: number): boolean {
    // 30 per second although the card could do more: that is the system. And if they come quicker, it is over.
    this.slow = this.mean > HALF * 0.88 && this.cost < FULL * LOAD.late ? this.slow + dt : 0;
    if (this.slow > 2) this.target = HALF;
    if (this.mean < HALF * 0.84) this.target = FULL;
    // The slower clock of low-power mode is no reason to go as far as the limit.
    const limit = Math.min(this.target, FULL * 1.4);
    this.trouble = this.asks && this.cost > limit * LOAD.late ? this.trouble + dt : Math.max(0, this.trouble - dt);
    if (this.hold > 0) return false;
    if (this.trouble > 0.35 || this.gaps > GAPS) {
      this.trouble = this.gaps = 0;
      if (this.i === this.last) return false;
      const i = Math.max(this.fitting(LOAD.aim), this.i + 1);
      if (this.trial > 0) this.patience = Math.min(PATIENCE.most, this.patience * 2);
      this.trial = 0;
      return this.to(i, 0.6);
    }
    if (this.i === 0) return false;
    this.calm = this.at(STEPS[this.i - 1]!) < limit * LOAD.up ? this.calm + dt : 0;
    if (this.calm < this.patience) return false;
    this.trial = TRIAL;
    return this.to(this.i - 1, 0.6);
  }

  private byPace(dt: number, ms: number): boolean {
    const late = ms > this.target * 1.25;
    this.trouble = Math.max(0, this.trouble + (late ? 1 : -0.34));
    // A single hiccup costs two seconds of patience, not all of it.
    this.calm = Math.max(0, this.calm + (late ? -2 : dt));
    if (this.target > FULL) {
      this.quick = ms < HALF * 0.7 ? this.quick + dt : 0;
      if (this.quick > 1) { // the limit is gone
        this.target = FULL;
        this.quick = 0;
      }
    }
    if (this.hold > 0) return false;

    if (this.trouble > (this.trial > 0 ? 5 : 10)) {
      if (this.trial > 0) this.patience = Math.min(PATIENCE.most, this.patience * 2);
      this.trial = 0;
      if (this.i < this.last) return this.to(this.i + 1, 1.5);
      // Everything tried, and still only every second frame: it is not the resolution.
      if (this.target === FULL && this.mean > HALF * 0.88) {
        this.target = HALF;
        return this.to(0, 1.5);
      }
      this.trouble = 0;
      return false;
    }
    if (this.i === 0 || this.calm < this.patience) return false;
    this.trial = TRIAL;
    return this.to(this.i - 1, 0.5);
  }

  private step(factor: number): number {
    return this.lowest((f) => f <= factor + 0.01);
  }

  /** The step with the lowest resolution that is allowed. */
  private get last(): number {
    return this.lowest(() => false);
  }

  /** The first step that will do, or the last one allowed. */
  private lowest(enough: (factor: number) => boolean): number {
    let i = 0;
    while (!enough(STEPS[i]!) && i + 1 < STEPS.length && STEPS[i + 1]! >= this.min) i++;
    return i;
  }

  private fitting(share: number): number {
    const limit = Math.min(this.target, FULL * 1.4) * share;
    return this.lowest((f) => this.at(f) <= limit);
  }

  /** What a frame would take at another resolution. */
  private at(factor: number): number {
    const share = (f: number): number => FIXED + (1 - FIXED) * f * f;
    return (this.cost * share(factor)) / share(this.factor);
  }

  private to(i: number, hold: number): boolean {
    const factor = STEPS[i]!;
    // Until new times arrive, the forecast has to do.
    this.cost = this.cost && this.at(factor);
    this.samples = 0;
    this.asking = this.running;
    this.i = i;
    this.factor = factor;
    this.trouble = this.calm = this.slow = this.gaps = 0;
    this.hold = hold;
    return true;
  }
}

/** Canvas and internal size for a CSS size, never larger than the physical pixels. */
export function resolution(q: QualitySettings, cssW: number, cssH: number, dpr: number): { width: number; height: number; scale: number } {
  const device = cssW * dpr * cssH * dpr;
  const k = Math.sqrt(Math.min(1, q.outputPixels / device));
  const width = Math.max(2, Math.round(cssW * dpr * k));
  const height = Math.max(2, Math.round(cssH * dpr * k));
  return { width, height, scale: Math.min(1, Math.sqrt(q.internalPixels / (width * height))) };
}
