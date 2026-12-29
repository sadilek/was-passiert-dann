import { describe, expect, it } from 'vitest';
import { DynamicResolution, modest, QUALITY, resolution } from '../src/render/quality.ts';

const VSYNC = 1000 / 60;

/** A screen that shows a frame at the next refresh after it is done. */
function run(d: DynamicResolution, seconds: number, cost: (factor: number, t: number) => number, cap = VSYNC): { changes: number[]; late: number } {
  const changes: number[] = [];
  let late = 0;
  for (let t = 0; t < seconds;) {
    const ms = Math.max(cap, Math.ceil(cost(d.factor, t) / VSYNC - 1e-6) * VSYNC);
    if (ms > VSYNC * 1.25) late += ms / 1000;
    if (d.update(ms / 1000)) changes.push(t);
    t += ms / 1000;
  }
  return { changes, late };
}

describe('dynamic resolution', () => {
  it('stays at full size when there is time', () => {
    const d = new DynamicResolution(0.62);
    expect(run(d, 60, (f) => 12 * f * f).changes).toEqual([]);
    expect(d.factor).toBe(1);
  });

  it('finds its step before anybody sees the picture, one for a table at rest and one for a run', () => {
    const d = new DynamicResolution(0.62);
    expect(d.settle(12, 17)).toBe(false);
    expect(d.factor).toBe(1);
    expect(d.enter(true)).toBe(true);
    expect(d.factor).toBe(0.78);
    d.enter(false);
    expect(d.factor).toBe(1);
    expect(d.settle(20, 30)).toBe(true);
    expect(d.learned).toEqual({ rest: 0.7, run: 0.62 });
  });

  it('settles below the limit without oscillating', () => {
    const d = new DynamicResolution(0.62);
    const { changes, late } = run(d, 600, (f) => 2 + 20 * f * f); // 0.78 → 14.2 ms, 0.88 → 17.5 ms
    expect(d.factor).toBe(0.78);
    // Each failed try is two changes; the pauses in between double.
    expect(changes.filter((t) => t > 300).length).toBeLessThanOrEqual(6);
    expect(late).toBeLessThan(8);
  });

  it('comes back up after a heavy scene, without any GPU time', () => {
    const d = new DynamicResolution(0.62);
    run(d, 30, (f) => 2 + 26 * f * f);
    expect(d.factor).toBeLessThan(0.8);
    run(d, 90, (f) => 1 + 9 * f * f);
    expect(d.factor).toBe(1);
  });

  it('accepts 30 frames per second in low-power mode, in full size, and notices its end', () => {
    const d = new DynamicResolution(0.62);
    run(d, 40, (f) => 10 * f * f, 2 * VSYNC);
    expect(d.factor).toBe(1);
    expect(d.target).toBeCloseTo(1000 / 30);
    const { changes } = run(d, 300, (f) => 10 * f * f, 2 * VSYNC);
    expect(changes).toEqual([]);
    run(d, 5, (f) => 10 * f * f);
    expect(d.target).toBeCloseTo(VSYNC);
    expect(d.factor).toBe(1);
  });

  it('ignores single hiccups', () => {
    const d = new DynamicResolution(0.62);
    const { changes } = run(d, 120, (_, t) => (Math.floor(t * 60) % 40 === 0 ? 40 : 10));
    expect(changes).toEqual([]);
  });
});

describe('dynamic resolution that knows how long the graphics card works', () => {
  /** The card works on one frame while the next is prepared: a frame may take as long as its graphics. */
  const play = (d: DynamicResolution, seconds: number, cost: (factor: number, t: number) => number, cap = VSYNC): { changes: [number, number][]; late: number } => {
    const changes: [number, number][] = [];
    let late = 0;
    let ahead = 0;
    for (let t = 0; t < seconds;) {
      const gpu = cost(d.factor, t);
      ahead += gpu;
      const ms = Math.max(cap, Math.ceil(ahead / VSYNC - 1e-6) * VSYNC);
      ahead = Math.max(0, ahead - ms);
      if (ms > VSYNC * 1.25) late += ms / 1000;
      d.gpu(gpu);
      if (d.update(ms / 1000)) changes.push([t, d.factor]);
      t += ms / 1000;
    }
    return { changes, late };
  };

  it('goes straight to the right step, also from 27 ms', () => {
    const d = new DynamicResolution(0.62);
    d.reset(0.62);
    const { changes, late } = play(d, 120, (f) => 9 + 18 * f * f); // the laboratory on the tablet; 0.62 → 15.9 ms
    expect(changes.length).toBe(1);
    expect(d.factor).toBe(0.62);
    expect(changes[0]![0]).toBeLessThan(2.5);
    expect(late).toBeLessThan(3);
  });

  it('comes back up as soon as there is room, and never tries what cannot work', () => {
    const d = new DynamicResolution(0.62);
    play(d, 20, (f) => 6 + 18 * f * f);
    expect(d.factor).toBeLessThan(0.8);
    const { changes } = play(d, 200, (f) => 4 + 13 * f * f); // 0.88 → 14.1, 1 → 17
    expect(d.factor).toBe(0.78);
    expect(changes.length).toBeLessThanOrEqual(2);
    play(d, 60, (f) => 2 + 8 * f * f);
    expect(d.factor).toBe(1);
  });

  it('keeps one factor for the rest and one for the run', () => {
    const d = new DynamicResolution(0.62);
    const rest = (f: number): number => 3 + 9 * f * f;
    const run = (f: number): number => 7 + 15 * f * f;
    play(d, 10, rest);
    d.enter(true);
    play(d, 10, run);
    const low = d.factor;
    expect(low).toBeLessThan(0.8);
    expect(d.enter(false)).toBe(true);
    expect(d.factor).toBe(1);
    expect(play(d, 20, rest).changes).toEqual([]);
    d.enter(true);
    expect(d.factor).toBe(low);
    expect(play(d, 5, run).late).toBe(0);
    const again = new DynamicResolution(0.62);
    again.reset(0.62, d.learned);
    expect(again.factor).toBe(1);
    again.enter(true);
    expect(again.factor).toBe(low);
  });

  it('tells low-power mode from a card that is too slow', () => {
    const d = new DynamicResolution(0.62);
    play(d, 30, (f) => 10 * f * f, 2 * VSYNC);
    expect(d.factor).toBe(1);
    expect(d.target).toBeCloseTo(1000 / 30);
    play(d, 5, (f) => 10 * f * f);
    expect(d.target).toBeCloseTo(VSYNC);
  });
});

describe('canvas size', () => {
  it('never exceeds the pixels of the display or of the quality level', () => {
    expect(resolution(QUALITY.tablet, 1366, 1024, 2)).toMatchObject({ scale: 1 });
    const { width, height } = resolution(QUALITY.hoch, 3360, 1890, 2);
    expect(width * height).toBeLessThanOrEqual(3360 * 1890 * 1.001);
    expect(resolution(QUALITY.ultra, 800, 600, 1)).toMatchObject({ width: 800, height: 600 });
  });
});

describe('modest picture after losses', () => {
  it('keeps what is written into the shaders of the tablet, because they are recorded', () => {
    const { shadowTaps, skyTaps } = QUALITY.tablet;
    for (const level of [1, 2]) expect(modest(QUALITY.tablet, level)).toMatchObject({ shadowTaps, skyTaps });
    expect(modest(QUALITY.tablet, 2).internalPixels).toBe(QUALITY.tablet.internalPixels / 2);
  });
});
