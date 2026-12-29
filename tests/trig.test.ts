import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as M from '../src/sim/math.ts';

const SIM = join(import.meta.dirname, '../src/sim');
const TRIG = ['sin', 'cos', 'tan', 'asin', 'acos', 'atan2', 'hypot'] as const;

describe('gleiche Ergebnisse in jedem Browser', () => {
  it('die Sim benutzt keine Funktion, deren letzte Stellen der Browser bestimmt', () => {
    const files = readdirSync(SIM, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(50);
    const found: string[] = [];
    for (const f of files) {
      const code = readFileSync(join(SIM, f), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).replace(/(^|\s)\/\/.*$/gm, '$1');
      code.split('\n').forEach((line, i) => {
        // Exact by definition: everything that rounds, compares or counts, and the square root.
        const bad = [...line.matchAll(/\bMath\s*(?:\.\s*(\w+)|\[)|\*\*|\{[^}]*\}\s*=\s*Math\b/g)]
          .filter((m) => !/^(abs|ceil|floor|round|trunc|sign|min|max|sqrt|imul|fround|clz32|PI)$/.test(m[1] ?? ''));
        if (bad.length) found.push(`${f}:${i + 1} ${bad.map((m) => m[0]).join(' ')} → aus math.ts nehmen (${TRIG.join(', ')}, sq)`);
      });
    }
    expect(found).toEqual([]);
  });

  /** Always the same arguments, on several scales. */
  const samples = (n: number): number[] => {
    let s = 1;
    const unit = (): number => {
      s = (Math.imul(s, 1103515245) + 12345) >>> 0;
      return s / 4294967296;
    };
    return Array.from({ length: n }, (_, i) => (unit() * 2 - 1) * [1e-9, 0.01, 0.8, 1, 1.6, 7, 1000, 1e7][i % 8]!);
  };

  it('die eigenen Winkelfunktionen liefern Bit für Bit, womit die Levels bewiesen sind', () => {
    const f = new Float64Array(1);
    const u = new Uint32Array(f.buffer);
    const print = (list: number[]): string => {
      let h = 2166136261;
      for (const x of list) {
        f[0] = x;
        h = Math.imul(Math.imul(h ^ u[0]!, 16777619) ^ u[1]!, 16777619) >>> 0;
      }
      return h.toString(16);
    };
    const all = samples(40_000);
    const inside = all.map((x) => x % 1);
    expect({
      sin: print(all.map(M.sin)), cos: print(all.map(M.cos)), tan: print(all.map(M.tan)), asin: print(inside.map(M.asin)), acos: print(inside.map(M.acos)),
      atan2: print(all.map((x, i) => M.atan2(x, all[(i * 7 + 3) % all.length]!))), hypot: print(all.map((x, i) => M.hypot(x, all[(i * 7 + 3) % all.length]!))),
    }).toEqual({
      sin: 'b5f06633', cos: '710702c0', tan: '42e7a64e', asin: '5d351fdf', acos: '67eda386', atan2: '16410ada', hypot: '2ceb3c6',
    });
  });

  it('und sie stimmen: höchstens zwei Einheiten der letzten Stelle neben Math', () => {
    const near = (name: string, a: number, b: number): void => {
      if (Math.abs(a - b) > 4.5e-16 * Math.max(Math.abs(b), 1e-300)) expect.fail(`${name}: ${a} statt ${b}`);
    };
    const all = samples(80_000).filter((x) => Math.abs(x) < 8e5);
    all.forEach((x, i) => {
      const y = all[(i * 7 + 3) % all.length]!;
      for (const n of ['sin', 'cos', 'tan'] as const) near(`${n}(${x})`, M[n](x), Math[n](x));
      for (const n of ['asin', 'acos'] as const) near(`${n}(${x % 1})`, M[n](x % 1), Math[n](x % 1));
      near(`atan2(${x}, ${y})`, M.atan2(x, y), Math.atan2(x, y));
      near(`hypot(${x}, ${y})`, M.hypot(x, y), Math.hypot(x, y));
    });
  });

  it('auch an den Rändern', () => {
    expect([M.sin(0), M.cos(0), M.tan(0), M.asin(0), M.acos(1), M.atan2(0, 1), M.hypot(0, 0)]).toEqual([0, 1, 0, 0, 0, 0, 0]);
    expect([M.asin(1), M.asin(-1), M.acos(0), M.acos(-1)]).toEqual([Math.PI / 2, -Math.PI / 2, Math.PI / 2, Math.PI]);
    for (const [y, x] of [[0, 1], [0, -1], [-0, -1], [-0, 1], [1, 0], [-1, 0], [1, -0], [0, 0], [0, -0], [1, 1], [1, -1], [-1, -1], [1e-200, 1e200], [1e-200, -1e200], [-1e200, 1e-200], [1e200, -1e-200]] as const) {
      expect(Object.is(M.atan2(y, x), Math.atan2(y, x)), `atan2(${y}, ${x})`).toBe(true);
    }
    for (const x of [NaN, Infinity, -Infinity]) expect([M.sin(x), M.cos(x), M.tan(x), M.asin(x), M.acos(x)]).toEqual([NaN, NaN, NaN, NaN, NaN]);
    expect([M.asin(1.1), M.acos(-1.1), M.atan2(NaN, 1), M.atan2(1, NaN), M.hypot(NaN, 1)]).toEqual([NaN, NaN, NaN, NaN, NaN]);
  });
});
