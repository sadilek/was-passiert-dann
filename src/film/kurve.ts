/** Curves for camera moves and hand-made movements. Time in seconds, everything else in the unit of the values. */

export type V3 = [number, number, number];
export type Punkt<X> = readonly [t: number, wert: X];

export const klemme = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
/** 0 → 1 between a and b, without a jolt at either end. */
export const weich = (t: number, a: number, b: number): number => {
  const x = klemme((t - a) / (b - a));
  return x * x * x * (x * (x * 6 - 15) + 10);
};
/** Starts like something that falls. */
export const fallend = (t: number, a: number, b: number): number => klemme((t - a) / (b - a)) ** 2;
export const mische = (a: number, b: number, k: number): number => a + (b - a) * k;

/**
 * Smooth curve through all points (monotone cubic: never swings past a point). At the first and last point it stands
 * still, unless `fliegend` is set: then it runs through both ends, as a camera does that was already moving.
 */
export function bahn(punkte: readonly Punkt<number>[], fliegend = false): (t: number) => number {
  const n = punkte.length;
  if (n === 1) return () => punkte[0]![1];
  const h: number[] = [];
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    h.push(punkte[i + 1]![0] - punkte[i]![0]);
    d.push((punkte[i + 1]![1] - punkte[i]![1]) / h[i]!);
  }
  const m = punkte.map((_, i) => {
    if (i === 0) return fliegend ? d[0]! : 0;
    if (i === n - 1) return fliegend ? d[n - 2]! : 0;
    const [a, b] = [d[i - 1]!, d[i]!];
    if (a * b <= 0) return 0;
    const [w1, w2] = [2 * h[i]! + h[i - 1]!, h[i]! + 2 * h[i - 1]!];
    return (w1 + w2) / (w1 / a + w2 / b);
  });
  return (t) => {
    if (t <= punkte[0]![0]) return punkte[0]![1] + (fliegend ? m[0]! * (t - punkte[0]![0]) : 0);
    if (t >= punkte[n - 1]![0]) return punkte[n - 1]![1] + (fliegend ? m[n - 1]! * (t - punkte[n - 1]![0]) : 0);
    let i = 0;
    while (t > punkte[i + 1]![0]) i++;
    const x = (t - punkte[i]![0]) / h[i]!;
    const [x2, x3] = [x * x, x * x * x];
    return (2 * x3 - 3 * x2 + 1) * punkte[i]![1] + (x3 - 2 * x2 + x) * h[i]! * m[i]! + (3 * x2 - 2 * x3) * punkte[i + 1]![1] + (x3 - x2) * h[i]! * m[i + 1]!;
  };
}

export function bahn3(punkte: readonly Punkt<V3>[], fliegend = false): (t: number) => V3 {
  const f = [0, 1, 2].map((k) => bahn(punkte.map(([t, p]) => [t, p[k]!] as const), fliegend));
  return (t) => [f[0]!(t), f[1]!(t), f[2]!(t)];
}

/** Slow, irregular drift −1…1, the same in every run. */
export const zittern = (t: number, saat: number): number =>
  0.5 * Math.sin(t * 1.13 + saat * 5.1) + 0.3 * Math.sin(t * 2.41 + saat * 9.7) + 0.2 * Math.sin(t * 4.33 + saat * 2.3);

/** Trembling that starts at t0 and dies away. */
export const stoss = (t: number, t0: number, dauer: number, hz: number, saat = 0): number =>
  t < t0 ? 0 : Math.exp((-(t - t0) * 5) / dauer) * Math.sin((t - t0) * hz * 6.2832 + saat);
