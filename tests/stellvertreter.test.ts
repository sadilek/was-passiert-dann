import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STELLVERTRETER } from '../src/app/stellvertreter.ts';
import { stellvertreter } from '../tools/ipad/stellvertreter.ts';

/** The small files under the names of old program parts (docs/IPAD.md, „Neue Versionen“). */
describe('Stellvertreter', () => {
  const ordner = mkdtempSync(join(tmpdir(), 'wpd-stellvertreter-'));
  afterEach(() => {
    vi.useRealTimers();
    rmSync(ordner, { recursive: true, force: true });
  });
  const fassung = (name: string, dateien: string[]) => {
    mkdirSync(join(ordner, name, 'assets'), { recursive: true });
    for (const f of dateien) writeFileSync(join(ordner, name, 'assets', f), name);
    return join(ordner, name);
  };

  it('liegen unter den Namen aller Vorgänger, nie über einem Paket der neuen Fassung', () => {
    const a = fassung('a', ['index-a.js', 'three-1.js', 'schrift-a.woff2', 'engine.worker-a.js', 'basis_transcoder-a.js']), b = fassung('b', ['index-b.js', 'three-1.js']), c = fassung('c', ['index-c.js', 'three-2.js']);
    expect(stellvertreter(join(ordner, 'nichts'), a)).toBe(0);
    expect(stellvertreter(a, b)).toBe(1);
    expect(stellvertreter(b, c)).toBe(3);
    const lies = (f: string) => readFileSync(join(c, 'assets', f), 'utf8');
    expect(readdirSync(join(c, 'assets')).sort()).toEqual(['index-a.js', 'index-b.js', 'index-c.js', 'three-1.js', 'three-2.js']);
    for (const f of ['index-a.js', 'index-b.js', 'three-1.js']) expect(lies(f)).toBe(STELLVERTRETER);
    for (const f of ['index-c.js', 'three-2.js']) expect(lies(f)).toBe('c');
  });

  it('laden dreimal neu, dann steht da, was hilft; nach einer Minute zählt es von vorn', () => {
    vi.useFakeTimers();
    const merkt = new Map<string, string>();
    let geladen = 0, hinweis = '';
    const seite = () => {
      const global: Record<string, unknown> = {}, lade = new Function('document', 'location', 'sessionStorage', 'globalThis', STELLVERTRETER);
      // Two parts of the same page: only one of them loads it again.
      for (let i = 0; i < 2; i++) lade({ querySelector: () => ({ replaceChildren: (t: string) => (hinweis = t) }) }, { reload: () => geladen++ }, { getItem: (k: string) => merkt.get(k) ?? null, setItem: (k: string, v: string) => merkt.set(k, v) }, global);
      vi.advanceTimersByTime(5000);
    };
    for (let i = 0; i < 3; i++) seite();
    expect([geladen, hinweis]).toEqual([3, '']);
    seite();
    expect(geladen).toBe(3);
    expect(hinweis).toMatch(/öffne es noch einmal/);
    vi.advanceTimersByTime(60_000);
    seite();
    expect(geladen).toBe(4);
  });
});
