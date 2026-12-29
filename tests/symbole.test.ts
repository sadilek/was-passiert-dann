import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEVELS, undelivered } from '../src/levels/index.ts';
import { iconName, neededIcons } from '../src/render/icon-names.ts';
import { allParts, getPart } from '../src/sim/index.ts';

const files = new Set(readdirSync('public/icons'));
const needed = neededIcons(LEVELS);

describe('Symbole der Bauteile (sonst: npx tsx tools/icons.ts --neu)', () => {
  it('sind für jedes Bauteil da, auch umgestellt, im Regal und in den Zielen', () => {
    expect([...needed].filter(([n, j]) => !files.has(`${n}.webp`) && !undelivered(getPart(j.part))).map(([n]) => n)).toEqual([]);
    for (const p of allParts()) expect(needed.has(iconName(p.id, getPart(p.id).defaultParams ?? {})), p.id).toBe(true);
    // The same way as the interface asks (ui/tray.ts, ui/hud.ts).
    for (const l of LEVELS) {
      for (const i of l.inventory) expect(needed.has(iconName(i.part, { ...getPart(i.part).defaultParams, ...i.preset, ...i.params })), `Level ${l.n}: ${i.part}`).toBe(true);
      for (const g of l.goal) {
        const p = l.fixed.find((f) => 'part' in g && f.id === g.part);
        if (p) expect(needed.has(iconName(p.part, { ...getPart(p.part).defaultParams, ...p.params })), `Level ${l.n}: Ziel ${p.id}`).toBe(true);
      }
    }
  });
  it('sind ganze Bilder, und keines liegt umsonst da', () => {
    for (const f of files) {
      const b = readFileSync(`public/icons/${f}`);
      expect([b.toString('latin1', 0, 4), b.toString('latin1', 8, 12), b.readUInt32LE(4) + 8], f).toEqual(['RIFF', 'WEBP', b.length]);
    }
    expect([...files].filter((f) => f.endsWith('.webp') && !needed.has(f.slice(0, -5)))).toEqual([]);
  });
});
