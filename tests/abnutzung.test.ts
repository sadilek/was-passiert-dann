import { describe, expect, it } from 'vitest';
import { Abnutzung, LANGE } from '../src/app/abnutzung.ts';

const nach = (starts: number, minuten: number, betrifft = true): Abnutzung => {
  const a = new Abnutzung(betrifft);
  for (let i = 0; i < starts; i++) a.start();
  a.frame(minuten * 60);
  return a;
};

describe('Erneuern der Seite nach langer Spielzeit', () => {
  it('ist erst nach vielen Starts oder langer Zeit fällig', () => {
    expect(nach(99, 44).faellig()).toBe(false);
    expect(nach(100, 0).faellig()).toBe(true);
    expect(nach(0, 45).faellig()).toBe(true);
    expect([nach(199, 89).faellig(LANGE), nach(200, 0).faellig(LANGE)]).toEqual([false, true]);
  });

  it('kommt nach einer Pause früher, nach einem kurzen Blick in eine andere App nicht', () => {
    const a = nach(50, 0);
    expect(a.faellig()).toBe(false);
    a.hintergrund(true, 0);
    expect(a.hintergrund(false, 60_000)).toBe(false);
    a.hintergrund(true, 100_000);
    expect(a.hintergrund(false, 100_000 + 5 * 60_000)).toBe(true);
    const frisch = nach(3, 2);
    frisch.hintergrund(true, 0);
    expect(frisch.hintergrund(false, 9 * 3600_000)).toBe(false);
  });

  it('zählt die Pause ab dem ersten Verschwinden und nur, wenn es eines gab', () => {
    const a = nach(50, 0);
    expect(a.hintergrund(false, 9 * 3600_000)).toBe(false);
    a.hintergrund(true, 0);
    a.hintergrund(true, 4 * 60_000);
    expect(a.hintergrund(false, 6 * 60_000)).toBe(true);
  });

  it('lässt andere Geräte in Ruhe', () => {
    expect(nach(9999, 9999, false).faellig()).toBe(false);
    expect(new Abnutzung().faellig()).toBe(false); // Node is no tablet
  });
});
