/**
 * Renders the real game in headless Chrome (WebGPU on the real GPU) and saves screenshots.
 *
 *   npm run shot -- --level 3 --solution --t 0,1.5,3 --out .shots/l3          → .shots/l3-0.png, -1.5.png, -3.png
 *   npm run shot -- --parts '[{"id":"a","part":"wippe","x":0,"y":0,"z":0,"yaw":0}]' --world kueche --out .shots/wippe
 * With --level the camera stands where the game puts it in a window of this size, so that nothing lies under the
 * interface (which is not in the picture), upright as well. It stays there; in the game it may move during the run.
 *   --roh             the bare `camera` of the level instead
 *   --cam tx,ty,tz,azimuth,polar,distance   camera (degrees, metres)
 *   --size 1600x900   --settle 60 (frames rendered before each shot, for temporal effects)   --eval 'js in page'
 *   --geraet tablet   iPad Pro 12.9″: tablet files and quality, 1366×1024 at 2×; portrait with --size 1024x1366
 *   --query vergleich=hand   more switches of the page (src/main.ts)
 *   --url http://127.0.0.1:5173   use a running dev server instead of starting one
 */
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { spielblick } from './spielblick.ts';

const a = process.argv.slice(2);
const opt = (k: string, d = '') => {
  const i = a.indexOf(`--${k}`);
  return i < 0 ? d : (a[i + 1] ?? '');
};
const has = (k: string) => a.includes(`--${k}`);
const geraet = opt('geraet');
const [w, h] = opt('size', geraet === 'tablet' ? '1366x1024' : '1600x900').split('x').map(Number) as [number, number];
const out = opt('out', '.shots/shot').replace(/\.png$/, '');
mkdirSync(dirname(out), { recursive: true });

let url = opt('url');
const server = url ? null : await createServer({ logLevel: 'error', server: { port: 0, hmr: false, watch: null } });
if (server) {
  await server.listen();
  url = server.resolvedUrls!.local[0]!;
}
const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: geraet === 'tablet' ? 2 : 1 });
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(`[${m.type()}] ${m.text().slice(0, 600)}`));
  page.on('pageerror', (e) => {
    code = 1;
    console.log(`[pageerror] ${e.message}`);
  });
  await page.goto(new URL(`?dev&entwurf${geraet ? `&geraet=${geraet}` : ''}${opt('query') ? `&${opt('query')}` : ''}`, url).href);
  await page.waitForFunction('window.__game?.ready', undefined, { timeout: 90_000 });
  // Functions run in the page; `g` is window.__game (see src/game/devapi.ts).
  const g = <T,>(js: string) => page.evaluate(`(async () => { const g = window.__game; return ${js} })()`) as Promise<T>;
  if (has('parts')) await g(`await g.custom({ world: '${opt('world', 'werkstatt')}', timeout: 1e9, fixed: ${opt('parts')} })`);
  else {
    const n = Number(opt('level', '1'));
    const [{ pose } = { pose: null }] = has('roh') || has('cam') ? [] : await spielblick(browser, url, [n], { width: w, height: h, geraet });
    await g(`await g.level(${n})`);
    if (pose) {
      await g(`g.camera(${JSON.stringify(pose)})`);
      console.log(`[shot] Blick wie im Spiel: --cam ${[...pose.target, pose.azimuth, pose.polar, pose.distance].map((v) => Number(v.toFixed(3))).join(',')}`);
    }
  }
  if (has('solution')) {
    const ok = await g<boolean[]>('await g.solve()');
    if (ok.includes(false)) console.log('[shot] Lösungsteile abgelehnt:', ok);
  }
  if (has('place')) console.log('[shot] place', await g(`await g.place(${opt('place')})`));
  if (has('cam')) {
    const [x, y, z, azimuth, polar, distance] = opt('cam').split(',').map(Number);
    await g(`g.camera({ target: [${x}, ${y}, ${z}], azimuth: ${azimuth}, polar: ${polar}, distance: ${distance} })`);
  }
  if (has('eval')) console.log('[shot] eval', JSON.stringify(await g(opt('eval'))));
  const settle = Number(opt('settle', '60'));
  let t = 0;
  let started = false;
  for (const s of opt('t', '0').split(',')) {
    const want = Number(s);
    if (want > 0 && !started) {
      started = true;
      if (!(await g<boolean>('g.start()'))) console.log('[shot] start() abgelehnt');
    }
    // Advance in small slices with rendered frames between them so that trails and particles look right.
    while (t < want - 1e-6) {
      const step = Math.min(1 / 30, want - t);
      await page.evaluate(`new Promise(r => { window.__game.advance(${step}); requestAnimationFrame(() => r(0)) })`);
      t += step;
    }
    await page.evaluate(`new Promise(r => { let n = ${settle}; const f = () => (n-- > 0 ? requestAnimationFrame(f) : r(0)); f() })`);
    const file = `${out}${opt('t', '0').includes(',') ? `-${s}` : ''}.png`;
    await page.screenshot({ path: file });
    console.log(`[shot] ${file}`);
  }
  console.log('[shot] state', JSON.stringify(await g('g.state()')).slice(0, 1500));
} catch (e) {
  code = 1;
  console.error(e);
} finally {
  await browser.close();
  await server?.close();
}
process.exit(code);
