/**
 * App icons and start pictures (public/symbole/), all taken from the game itself.
 *
 *   npx tsx tools/symbole.ts            everything
 *   npx tsx tools/symbole.ts symbol     only the icon      … start     only the start pictures
 *   --probe 1.0,1.1,1.2                 contact sheet of the icon scene at these seconds → .shots/ipad/symbol-probe.jpg
 *
 * Icon: a steel ball has just rolled into a row of dominoes on the workbench. Start pictures: what iPadOS shows from the
 * tap on the icon until the page paints; they are the loading page without its script, so nothing jumps or flashes.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { createServer } from 'vite';

const args = process.argv.slice(2);
const probe = args.includes('--probe') ? args[args.indexOf('--probe') + 1]!.split(',').map(Number) : null;
const only = args.find((a) => a === 'symbol' || a === 'start');
const out = 'public/symbole';
mkdirSync(out, { recursive: true });

const SZENE = {
  world: 'werkstatt', timeout: 1e9,
  fixed: [
    { id: 'r', part: 'rampe', x: -0.6, y: 0, z: 0, yaw: 0, params: { groesse: 'gross' } },
    { id: 'k', part: 'stahlkugel', x: -0.8, y: 0.25, z: 0, yaw: 0 },
    { id: 'a', part: 'dominoreihe', x: -0.05, y: 0, z: 0, yaw: 0 },
    { id: 'b', part: 'dominoreihe', x: 0.25, y: 0, z: 0, yaw: 0 },
  ],
};
const KAMERA = { target: [-0.04, 0.052, 0], azimuth: 24, polar: 74, distance: 0.36 };
const SEKUNDE = 0.755;
/** Part of the picture that becomes the icon: left, top, side, of 1. The engine does not let the camera closer. */
const AUSSCHNITT = [0.17, 0.225, 0.54] as const;
/** Points and pixel ratio of every iPad since 2017, portrait. */
const IPADS = [[1024, 1366], [1032, 1376], [834, 1194], [834, 1210], [834, 1112], [820, 1180], [810, 1080], [768, 1024], [744, 1133]] as const;

const server = await createServer({ logLevel: 'error', server: { port: 0, hmr: false, watch: null } });
await server.listen();
const url = server.resolvedUrls!.local[0]!;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
try {
  if (only !== 'start') {
    const page = await browser.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 2 });
    await page.goto(new URL('?dev', url).href);
    await page.waitForFunction('window.__game?.ready', undefined, { timeout: 120_000 });
    await page.evaluate(`(async () => { const g = __game; await g.custom(${JSON.stringify(SZENE)}); g.camera(${JSON.stringify(KAMERA)}); g.start(); })()`);
    const at = async (from: number, to: number) => {
      await page.evaluate(`new Promise((r) => { let t = ${from}; const f = () => { const d = Math.min(1 / 60, ${to} - t); if (d <= 1e-6) return r(0); __game.advance(d); t += d; requestAnimationFrame(f); }; f(); })`);
      await page.evaluate(`__game.camera(${JSON.stringify(KAMERA)}); new Promise((r) => { let n = 50; const f = () => (n-- ? requestAnimationFrame(f) : r(0)); f(); })`);
      const shot = await page.screenshot(), { width } = await sharp(shot).metadata();
      const [left, top, side] = AUSSCHNITT.map((k) => Math.round(k * width)) as [number, number, number];
      return sharp(shot).extract({ left, top, width: side, height: side }).toBuffer();
    };
    if (probe) {
      const shots: Buffer[] = [];
      let t = 0;
      for (const s of probe) {
        shots.push(await sharp(await at(t, s)).resize(420, 420).toBuffer());
        t = s;
      }
      await sharp({ create: { width: 424 * shots.length, height: 420, channels: 3, background: '#fff' } })
        .composite(shots.map((input, i) => ({ input, left: i * 424, top: 0 }))).jpeg({ quality: 92 }).toFile('.shots/ipad/symbol-probe.jpg');
      console.log('.shots/ipad/symbol-probe.jpg');
    } else {
      const big = await at(0, SEKUNDE);
      for (const n of [152, 167, 180, 192, 512]) {
        const img = await sharp(big).resize(n, n, { kernel: 'lanczos3' }).modulate({ brightness: 1.08, saturation: 1.12 }).sharpen({ sigma: 0.6 }).removeAlpha().png({ compressionLevel: 9 }).toBuffer();
        writeFileSync(`${out}/symbol-${n}.png`, img);
      }
      console.log(`${out}/symbol-*.png`);
    }
    await page.close();
  }
  if (only !== 'symbol' && !probe) {
    const context = await browser.newContext({ javaScriptEnabled: false, deviceScaleFactor: 2 });
    const page = await context.newPage();
    await page.goto(url);
    for (const [a, b] of IPADS) for (const [w, h] of [[a, b], [b, a]] as const) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(200);
      await sharp(await page.screenshot({ style: 'noscript { display: none }' })).removeAlpha().png({ palette: true, colours: 64, dither: 0, compressionLevel: 9 }).toFile(`${out}/start-${w * 2}x${h * 2}.png`);
    }
    console.log(`${out}/start-*.png`);
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(0);
