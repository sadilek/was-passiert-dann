/**
 * Plays the opening film inside the game and takes pictures of it, with subtitles and the change to the title:
 *   tools/cpu.sh npx tsx pipeline/film_plus/imspiel.ts          → .shots/film_plus/imspiel-<second>.png
 */
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const server = await createServer({ server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', (e) => console.log(`[seite] ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && console.log(`[seite] ${m.text().slice(0, 200)}`));
  await page.goto(`${server.resolvedUrls!.local[0]}?dev&ui=1&film=1&variante=plus`);
  // Begins by itself, after „Eintreten“ if the browser wants a click first.
  for (let i = 0; i < 1200 && !(await page.locator('dialog.film video').count()); i++) {
    await page.locator('#laden button').click({ timeout: 100 }).catch(() => {});
    await page.waitForTimeout(100);
  }
  const info = () => page.evaluate(`(() => { const v = document.querySelector('dialog.film video'); return v ? { src: v.currentSrc.split('/').slice(-3).join('/'), t: v.currentTime, paused: v.paused, muted: v.muted, error: v.error?.message, text: document.querySelector('.filmtext')?.textContent, frames: v.getVideoPlaybackQuality().totalVideoFrames, dropped: v.getVideoPlaybackQuality().droppedVideoFrames } : null; })()`) as Promise<{ t: number } | null>;
  for (const want of [2, 5, 15, 24.5, 26.4, 28]) {
    for (let i = 0; i < 400; i++) {
      const s = await info();
      if (!s || s.t >= want) break;
      await page.waitForTimeout(60);
    }
    await page.screenshot({ path: `.shots/film_plus/imspiel-${want}.png` });
    console.log(want, JSON.stringify(await info()));
  }
  for (const w of [1.2, 4]) {
    await page.waitForTimeout(w * 1000);
    await page.screenshot({ path: `.shots/film_plus/imspiel-danach-${w}.png` });
  }
  console.log('danach', JSON.stringify(await info()));
} catch (e) {
  code = 1;
  console.error(e);
} finally {
  await browser.close();
  await server.close();
}
process.exit(code);
