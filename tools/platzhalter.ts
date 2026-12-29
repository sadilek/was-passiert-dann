import { readFileSync } from 'node:fs';
import type { BrowserContext } from 'playwright-core';

/**
 * The second notebook with stand-ins instead of its real levels, for tests of the interface: as many stages are
 * "delivered" as asked for, whatever GELIEFERT says. Every stand-in is a level of the first notebook with another number
 * in the room of its stage. The titles are the planned ones (docs/LEVELS2.md): they have to fit on the page.
 */
export async function platzhalter(context: BrowserContext, stages: number): Promise<void> {
  const titles = Object.fromEntries([...readFileSync(new URL('../docs/LEVELS2.md', import.meta.url), 'utf8').matchAll(/^(\d+)\. \*\*(.+?)\.?\*\*/gm)].map((m) => [m[1]!, m[2]!]));
  await context.route(/\/src\/levels\/index\.ts/, async (route) => {
    const response = await route.fetch();
    const text = await response.text();
    const out = text.replace(/GELIEFERT = \d+/, `GELIEFERT = ${stages}`).replace(/const ETAPPEN = \[[^\]]*\]/, `const ETAPPEN = Array.from({ length: 10 }, (_, s) => Array.from({ length: 10 }, (_, i) => {
      const l = BAND1[(s * 7 + i) % 16];
      return { ...l, n: 21 + s * 10 + i, world: ['werkstatt', 'dachboden', 'kueche', 'labor', 'sternwarte'][s % 5], title: (${JSON.stringify(titles)})[21 + s * 10 + i] ?? l.title };
    }))`);
    if (out === text) throw new Error('src/levels/index.ts sieht anders aus als erwartet');
    await route.fulfill({ response, body: out });
  });
}
