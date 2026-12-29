import { existsSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import tabletDateien from '../src/game/tablet-dateien.json';

const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const auf = async (userAgent: string, maxTouchPoints: number, search = '') => {
  vi.resetModules();
  vi.stubGlobal('navigator', { userAgent, maxTouchPoints });
  vi.stubGlobal('location', { search });
  return import('../src/game/geraet.ts');
};

describe('geraet', () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllGlobals());

  it('erkennt das iPad, obwohl es sich als Mac meldet', async () => {
    expect((await auf(MAC, 5)).geraet()).toBe('tablet');
    expect((await auf(MAC, 0)).geraet()).toBe('rechner');
    expect((await auf('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/150', 10)).geraet()).toBe('rechner');
    expect((await auf('Mozilla/5.0 (Linux; Android 16; Pixel Tablet) Chrome/150', 5)).geraet()).toBe('tablet');
  });
  it('lässt sich über die Adresse umstellen', async () => {
    expect((await auf(MAC, 0, '?dev&geraet=tablet')).geraet()).toBe('tablet');
    expect((await auf(MAC, 5, '?geraet=rechner')).geraet()).toBe('rechner');
  });
  it('nimmt auf dem Tablet die kleine Fassung, wenn es sie gibt', async () => {
    const t = await auf(MAC, 5);
    expect(t.datei('gibt/es/nicht.glb')).toBe('gibt/es/nicht.glb');
    const r = await auf(MAC, 0);
    for (const f of tabletDateien.slice(0, 5)) {
      expect(t.datei(f)).toBe(`tablet/${f}`);
      expect(r.datei(f)).toBe(f);
    }
  });
  it('nimmt die großen Modelle, wenn die Grafikkarte die Bilder der kleinen nicht lesen kann', async () => {
    const t = await auf(MAC, 5), glb = tabletDateien.find((f) => f.endsWith('room.glb'))!, ktx2 = tabletDateien.find((f) => f.endsWith('.ktx2'))!;
    expect(t.datei(glb)).toBe(`tablet/${glb}`);
    t.ohneAstc();
    expect(t.datei(glb)).toBe(glb);
    expect(t.datei(ktx2)).toBe(`tablet/${ktx2}`);
  });
  it('kennt nur Dateien, die es gibt', () => {
    expect(tabletDateien.filter((f) => !existsSync(`public/tablet/${f}`))).toEqual([]);
  });
});
