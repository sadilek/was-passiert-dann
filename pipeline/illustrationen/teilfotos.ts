/**
 * Photographs parts of the game as references for the illustrations: transparent PNGs from the icon studio of the engine.
 *
 *   npx tsx pipeline/illustrationen/teilfotos.ts domino schiene 'rampe:{"groesse":"klein"}'      → pipeline/cache/illustrationen/teile/*.png
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const OUT = 'pipeline/cache/illustrationen/teile';
mkdirSync(OUT, { recursive: true });
const server = await createServer({ logLevel: 'error', server: { port: 0, hmr: false, watch: null } });
await server.listen();
const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
  await page.goto(new URL('?dev', server.resolvedUrls!.local[0]!).href);
  await page.waitForFunction('window.__game?.ready', undefined, { timeout: 600_000 });
  for (const a of process.argv.slice(2)) {
    const i = a.indexOf(':');
    const part = i < 0 ? a : a.slice(0, i);
    const params = i < 0 ? '{}' : a.slice(i + 1);
    const url = await page.evaluate(`window.__game.engine.renderIcon('${part}', ${params}, 896)`) as string;
    const file = `${OUT}/${part}${i < 0 ? '' : '_' + Object.values(JSON.parse(params)).join('_')}.png`;
    const b64 = url.startsWith('data:') ? url.split(',')[1]! : await page.evaluate(`fetch('${url}').then(r=>r.blob()).then(b=>new Promise(k=>{const f=new FileReader();f.onload=()=>k(f.result.split(',')[1]);f.readAsDataURL(b)}))`) as string;
    writeFileSync(file, Buffer.from(b64, 'base64'));
    console.log(file);
  }
} finally {
  await browser.close();
  await server.close();
}
