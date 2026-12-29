import { describe, expect, it } from 'vitest';
import { kosten } from '../src/app/durchgaenge.ts';

describe('GPU-Zeit je Durchgang', () => {
  it('zählt nacheinander gezeichnete Durchgänge voll', () => {
    expect(kosten([{ name: 'Schatten', start: 0, end: 2 }, { name: 'Bild', start: 2, end: 7 }, { name: 'Bild', start: 20, end: 24 }])).toEqual({ Schatten: 2, Bild: 9 });
  });
  it('rechnet Überlappung nur einmal: Dreiecke des nächsten Durchgangs laufen schon, während der letzte füllt', () => {
    const k = kosten([{ name: 'Bild', start: 1, end: 10 }, { name: 'Schatten', start: 0, end: 3 }, { name: 'Endbild', start: 4, end: 12 }]);
    expect(k).toEqual({ Schatten: 3, Bild: 7, Endbild: 2 });
  });
  it('kommt ohne Zeitstempel aus', () => {
    expect(kosten([])).toEqual({});
  });
});
