import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { comparedByHand } from '../src/render/engine-compare.ts';
import type { Recording } from '../src/render/engine-rehearsal.ts';

const DIR = 'public/tablet/shader';

describe('Schattenvergleich von Hand (Android ohne Mali)', () => {
  it('ersetzt in jedem aufgenommenen Shader alle Vergleiche und lässt den Rest, wie er ist', () => {
    let n = 0;
    for (const f of readdirSync(DIR)) for (const code of (JSON.parse(readFileSync(`${DIR}/${f}`, 'utf8')) as Recording).modules) {
      const own = comparedByHand(code);
      if (!code.includes('sampler_comparison')) {
        expect(own).toBe(code);
        continue;
      }
      n++;
      // Another kind of comparison (…CompareLevel, …GatherCompare) would slip through.
      expect(own).not.toMatch(/texture\w*Compare/);
      expect(own.match(/fn vergleichVonHand/g)).toHaveLength(1);
      expect(own.match(/vergleichVonHand\(/g)!.length - 1).toBe(code.match(/textureSampleCompare\(/g)!.length);
    }
    expect(n).toBeGreaterThan(100);
  });
});
