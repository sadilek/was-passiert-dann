/**
 * Film camera for the opening film: renders shots of the real game with any lens, position and focus.
 *
 *   tools/cpu.sh npx tsx pipeline/film_plus/kamera.ts murmel labor          stills at the times named in szenen.ts
 *   tools/cpu.sh npx tsx pipeline/film_plus/kamera.ts domino --film         24 frames per second with motion blur
 *   --t 0,1.5     other times for the stills        --dpr 1   quick look (default 2: 4K, scaled down to 1920×1080)
 *
 * Stills go to pipeline/cache/film_plus/bilder/<scene>-<t>.png, films to pipeline/cache/film_plus/engine/<scene>/0000.png …
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import type { Browser } from 'playwright-core';
import sharp from 'sharp';
import { createServer } from 'vite';
import { SZENEN } from './szenen.ts';

const a = process.argv.slice(2);
const opt = (k: string) => (a.includes(`--${k}`) ? a[a.indexOf(`--${k}`) + 1] : undefined);
const film = a.includes('--film');
const dpr = Number(opt('dpr') ?? 2);
const names = a.filter((x, i) => !x.startsWith('--') && !(a[i - 1] ?? '').match(/^--(t|dpr|von|bis)$/));
const ROOT = 'pipeline/cache/film_plus';

const server = await createServer({ logLevel: 'silent', server: { port: 0, hmr: false, watch: null } });
await server.listen();
const url = server.resolvedUrls!.local[0]!;

/** Runs in the page: takes the camera away from the game and advances everything by hand, frame by frame. */
const SETUP = `(async (s) => {
  const g = window.__game, e = g.engine, c = e.controls;
  e.renderer.setAnimationLoop(null);
  const mix = (a, b, k) => Array.isArray(a) ? a.map((x, i) => mix(x, b[i], k)) : a + (b - a) * k;
  const at = (t) => {
    const p = s.cam;
    let i = 0;
    while (i < p.length - 2 && t > p[i + 1].t) i++;
    const A = p[i], B = p[Math.min(i + 1, p.length - 1)];
    let k = B.t > A.t ? Math.min(1, Math.max(0, (t - A.t) / (B.t - A.t))) : 0;
    if (s.ease) k = k * k * (3 - 2 * k);
    const o = {};
    for (const key of ['pos', 'look', 'fov', 'focus', 'blende', 'roll']) {
      const d = { fov: 40, blende: 0.004, roll: 0 }[key];
      const x = A[key] ?? d, y = B[key] ?? d;
      o[key] = x === undefined ? undefined : mix(x, y, k);
    }
    return o;
  };
  const f = window.__film = { t: 0 };
  const V = c.target.constructor;
  let now = at(0);
  c.update = () => {
    now = at(f.t);
    const cam = e.camera;
    cam.position.set(...now.pos);
    cam.up.set(0, 1, 0);
    cam.lookAt(...now.look);
    cam.rotateZ(now.roll * Math.PI / 180);
    cam.fov = now.fov;
    cam.near = 0.02;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    c.target.set(...now.look);
  };
  e.aim = () => {
    const p = new V(...(now.focus ?? now.look)).applyMatrix4(e.camera.matrixWorldInverse);
    e.look.aperture.value = now.blende;
    e.look.sharp.value.set(-p.z, -p.z);
    e.focus = -p.z;
  };
  const cv = e.renderer.domElement;
  const W = 1920, H = 1080;
  const off = new OffscreenCanvas(W, H), ctx = off.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  const toLin = new Float32Array(256).map((_, i) => (i / 255) ** 2.2);
  f.step = async (dt, sim) => {
    if (sim) g.advance(dt);
    f.t += sim ? dt : 0;
    e.render(dt);
    await e.renderer.backend.device.queue.onSubmittedWorkDone();
  };
  f.settle = async (n) => {
    for (let i = 0; i < n; i++) { e.render(1 / 60); await new Promise((r) => requestAnimationFrame(r)); }
  };
  /** Mean of n pictures in linear light, taken while the shutter is open. */
  f.shoot = async (n, dt, sim) => {
    const sum = new Float32Array(W * H * 3);
    for (let i = 0; i < n; i++) {
      // The canvas is only readable in the task that has drawn it, hence no await in between.
      if (sim) { g.advance(dt); f.t += dt; }
      e.render(sim ? dt : 1 / 60);
      ctx.drawImage(cv, 0, 0, W, H);
      const d = ctx.getImageData(0, 0, W, H).data;
      for (let p = 0, q = 0; q < sum.length; p += 4, q += 3) { sum[q] += toLin[d[p]]; sum[q + 1] += toLin[d[p + 1]]; sum[q + 2] += toLin[d[p + 2]]; }
    }
    const im = ctx.createImageData(W, H), o = im.data;
    for (let p = 0, q = 0; q < sum.length; p += 4, q += 3) {
      for (let k = 0; k < 3; k++) o[p + k] = 255 * (sum[q + k] / n) ** (1 / 2.2) + Math.random() * 0.999;
      o[p + 3] = 255;
    }
    ctx.putImageData(im, 0, 0);
    const b = new Uint8Array(await (await off.convertToBlob({ type: 'image/png' })).arrayBuffer());
    let str = '';
    for (let i = 0; i < b.length; i += 32768) str += String.fromCharCode(...b.subarray(i, i + 32768));
    return btoa(str);
  };
})`;

let code = 0;
/** One scene in its own browser: a page that has lost the graphics card must not hold up the others. */
async function scene(name: string): Promise<void> {
  const browser = await chromium.launch({
    channel: 'chrome', headless: true,
    args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
  });
  let late: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_, no) => { late = setTimeout(() => no(new Error(`${name}: haengt`)), film ? 1_800_000 : 180_000); });
  try {
    await Promise.race([shoot(name, browser), limit]);
  } finally {
    clearTimeout(late);
    await browser.close();
  }
}

async function shoot(name: string, browser: Browser): Promise<void> {
    const s = SZENEN[name]!;
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: dpr });
    page.on('console', (m) => m.type() === 'error' && !m.text().includes('THREE.TSL') && console.log(`[seite] ${m.text().slice(0, 300)}`));
    page.on('pageerror', (e) => console.log(`[seite] ${e.message}`));
    await page.goto(`${url}?dev&qualitaet=ultra`);
    await page.waitForFunction('window.__game?.ready', undefined, { timeout: 120_000 });
    await page.evaluate(`window.__game.custom(${JSON.stringify({ world: s.welt, timeout: 1e9, fixed: s.teile })})`);
    if (s.js) await page.evaluate(`(async () => { const g = window.__game, e = g.engine; ${s.js} })()`);
    await page.evaluate(`(${SETUP})(${JSON.stringify(s)})`);
    await page.evaluate('window.__film.settle(90)');
    if (!s.steht) await page.evaluate('window.__game.start()');
    // Runs up to the first picture with the camera already in place.
    const lead = s.vorlauf ?? 0;
    const run = async (seconds: number) => {
      for (let left = seconds; left > 1e-6; left -= 1 / 48) await page.evaluate(`window.__game.advance(${Math.min(left, 1 / 48)}), window.__game.engine.render(1 / 48)`);
    };
    await run(lead);
    if (!film) {
      mkdirSync(`${ROOT}/bilder`, { recursive: true });
      let t = 0;
      for (const want of (opt('t')?.split(',').map(Number) ?? s.bilder)) {
        while (t < want - 1e-6) {
          const d = Math.min(1 / 48, want - t);
          await page.evaluate(`window.__film.step(${d}, true)`);
          t += d;
        }
        await page.evaluate('window.__film.settle(40)');
        const file = `${ROOT}/bilder/${name}-${want}.png`;
        await sharp(Buffer.from(await page.evaluate('window.__film.shoot(6, 0, false)') as string, 'base64')).png().toFile(file);
        console.log(`[kamera] ${file}`);
      }
    } else {
      const dir = `${ROOT}/engine/${name}`;
      rmSync(dir, { recursive: true, force: true });
      mkdirSync(dir, { recursive: true });
      const n = Math.round(s.dauer * 24);
      const SUB = 8; // pictures per frame, the shutter is open for half of them
      const zeit = s.zeitlupe ?? 1;
      for (let i = 0; i < n; i++) {
        const png = await page.evaluate(`window.__film.shoot(${SUB / 2}, ${zeit / 24 / SUB}, true)`) as string;
        for (let k = 0; k < SUB / 2; k++) await page.evaluate(`window.__film.step(${zeit / 24 / SUB}, true)`);
        writeFileSync(`${dir}/${String(i).padStart(4, '0')}.png`, Buffer.from(png, 'base64'));
        if (i % 24 === 0) console.log(`[kamera] ${name} ${i}/${n}`);
      }
      console.log(`[kamera] ${dir} fertig`);
    }
    console.log('[kamera] Zustand', JSON.stringify(await page.evaluate('window.__game.state()')).slice(0, 700));
}

try {
  for (const name of names) if (!SZENEN[name]) throw new Error(`Szene ${name} fehlt in szenen.ts`);
  for (const name of names) {
    await scene(name).catch(async (e) => {
      console.log(`[kamera] ${e.message}, zweiter Versuch`);
      await scene(name);
    });
  }
} catch (e) {
  code = 1;
  console.error(e);
} finally {
  await server.close();
}
process.exit(code);
