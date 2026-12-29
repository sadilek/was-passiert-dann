/**
 * Photographs every part for the inventory bar: public/icons/<id>[_<param>-<value>…].webp, transparent.
 *
 *   npx tsx tools/icons.ts                      all parts with everything they can be set to (src/render/icon-names.ts)
 *   npx tsx tools/icons.ts wippe stahlkugel     only these parts
 *   --neu        only those that have no file yet
 *   --size 384   edge length in pixels
 *
 * Released builds use these files (Engine.renderIcon); during development the icons are rendered live. Run it again after
 * models, views or inventories have changed. tests/symbole.test.ts tells when one is missing.
 */
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { LEVELS } from '../src/levels/index.ts';
import type { Engine } from '../src/render/engine.ts';
import { neededIcons } from '../src/render/icon-names.ts';

const args = process.argv.slice(2);
const at = args.indexOf('--size');
const size = at < 0 ? 384 : Number(args.splice(at, 2)[1]);
const missing = args.includes('--neu');
if (missing) args.splice(args.indexOf('--neu'), 1);
const out = join(dirname(fileURLToPath(import.meta.url)), '../public/icons');
mkdirSync(out, { recursive: true });

const server = await createServer({ logLevel: 'error', server: { port: 0, hmr: false, watch: null } });
await server.listen();
const browser = await chromium.launch({
  channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
});
let failed = 0;
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  await page.addInitScript('globalThis.__name = (f) => f'); // tsx wraps the functions below in this helper
  page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
  await page.goto(new URL('?dev&qualitaet=niedrig', server.resolvedUrls!.local[0]!).href);
  await page.waitForFunction('window.__game?.ready', undefined, { timeout: 90_000 });
  const jobs = [...neededIcons(LEVELS)].filter(([name, j]) => (!args.length || args.includes(j.part)) && !(missing && existsSync(join(out, `${name}.webp`)))).map(([name, j]) => ({ name, ...j }));
  for (const job of jobs) {
    try {
      const data = await page.evaluate(async ({ part, params, size }) => {
        const engine = (window as unknown as { __game: { engine: Engine } }).__game.engine;
        const img = new Image();
        img.src = await engine.renderIcon(part, params as Record<string, string | number | boolean>, size);
        await img.decode();
        const c = document.createElement('canvas');
        c.width = c.height = size;
        c.getContext('2d')!.drawImage(img, 0, 0);
        return c.toDataURL('image/webp', 0.9);
      }, { ...job, size });
      if (!data.startsWith('data:image/webp')) throw new Error('Browser liefert kein WebP');
      writeFileSync(join(out, `${job.name}.webp`), Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'));
      console.log(`${job.name}.webp`);
    } catch (e) {
      failed++;
      console.log(`FEHLER ${job.name}: ${(e as Error).message.split('\n')[0]}`);
    }
  }
  if (!args.length && !missing) {
    // A variant nobody uses any more must not stay in the release.
    const keep = new Set(jobs.map((j) => `${j.name}.webp`));
    for (const f of readdirSync(out)) if (f.endsWith('.webp') && !keep.has(f)) rmSync(join(out, f));
  }
  console.log(`${jobs.length - failed} Icons in ${out}`);
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
