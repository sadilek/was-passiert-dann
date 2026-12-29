/**
 * Shows every room as the Mac and as the iPad see it, side by side, and measures the iPad set on this Mac:
 * graphics memory (Engine.speicher) and GPU time per frame (timestamps).
 *
 *   npx tsx tools/ipad/vergleich.ts                  all rooms → .shots/ipad/vgl-<raum>-<blick>.jpg (left iPad, right Mac)
 *   npx tsx tools/ipad/vergleich.ts labor,kueche     only these
 *   npx tsx tools/ipad/vergleich.ts --teile korb,kanone   single parts from close by → .shots/ipad/teil-<name>.jpg
 *   … --teile kanone --roh                           the left one with the files of the Mac: is it the file or the renderer?
 *   tools/gpu.sh npx tsx tools/ipad/vergleich.ts --messen     numbers only; run it through the lock, otherwise they are wrong
 */
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { createServer } from 'vite';
import type { Speicher } from '../../src/render/engine-device.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const messen = args.includes('--messen');
const teile = args.includes('--teile') ? args[args.indexOf('--teile') + 1]!.split(',') : null;
const only = teile ? ['-'] : args.find((a) => !a.startsWith('--'))?.split(',');
const rooms = readdirSync(join(root, 'public/envs')).filter((w) => !/^[_.]/.test(w) && existsSync(join(root, 'public/envs', w, 'room.glb')) && (!only || only.includes(w)));
const out = join(root, '.shots/ipad');
mkdirSync(out, { recursive: true });

/** Target, azimuth, polar angle, distance; `crop` shows the middle of the picture pixel by pixel. */
const BLICKE = {
  gesamt: { target: [0, 0.06, 0], azimuth: 6, polar: 56, distance: 2.8, crop: false },
  nah: { target: [-0.35, 0.06, 0.05], azimuth: 24, polar: 58, distance: 0.95, crop: true },
  links: { target: [0, 0.2, 0], azimuth: 62, polar: 78, distance: 2.2, crop: false },
  rechts: { target: [0, 0.2, 0], azimuth: -62, polar: 78, distance: 2.2, crop: false },
} as const;

/** Runs in the page before anything else. */
function probe(): void {
  const w = window as unknown as Record<string, unknown>;
  if (!('GPUDevice' in window)) return;
  const wrap = (o: object, k: string, f: (old: (...a: never[]) => unknown) => (...a: never[]) => unknown) => {
    const old = (o as Record<string, (...a: never[]) => unknown>)[k]!;
    (o as Record<string, unknown>)[k] = f(old);
  };
  // GPU time: first pass of a frame to the last one. A pass that has its own timestamps keeps them.
  const MAX = 256;
  let set: GPUQuerySet | null = null, used = 0, dev: GPUDevice | null = null, on = false;
  wrap(GPUAdapter.prototype, 'requestDevice', (old) => async function (this: GPUAdapter, d: GPUDeviceDescriptor = {}) {
    const features = new Set<string>([...(d.requiredFeatures ?? [])]);
    if (this.features.has('timestamp-query')) features.add('timestamp-query');
    dev = (await old.call(this, { ...d, requiredFeatures: [...features] } as never)) as GPUDevice;
    if (dev.features.has('timestamp-query')) set = dev.createQuerySet({ type: 'timestamp', count: MAX });
    return dev;
  } as never);
  for (const k of ['beginRenderPass', 'beginComputePass']) wrap(GPUCommandEncoder.prototype, k, (old) => function (this: GPUCommandEncoder, d: GPURenderPassDescriptor = {} as never) {
    if (on && set && used + 2 <= MAX && !d.timestampWrites) {
      d = { ...d, timestampWrites: { querySet: set, beginningOfPassWriteIndex: used++, endOfPassWriteIndex: used++ } };
      names.push(d.label ?? '');
    }
    return old.call(this, d as never);
  } as never);
  let names: string[] = [];
  w.__bild = async (draw: () => void) => {
    if (!set || !dev) return null;
    used = 0;
    names = [];
    on = true;
    draw();
    on = false;
    const n = used, size = n * 8;
    const a = dev.createBuffer({ size, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
    const b = dev.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const e = dev.createCommandEncoder();
    e.resolveQuerySet(set, 0, n, a, 0);
    e.copyBufferToBuffer(a, 0, b, 0, size);
    dev.queue.submit([e.finish()]);
    await b.mapAsync(GPUMapMode.READ);
    const t = [...new BigUint64Array(b.getMappedRange())].map(Number);
    a.destroy();
    b.destroy();
    const pass = names.map((name, i) => ({ name, ms: (t[i * 2 + 1]! - t[i * 2]!) / 1e6 }));
    return { ms: (Math.max(...t) - Math.min(...t)) / 1e6, pass };
  };
}

const server = await createServer({ root, logLevel: 'error', server: { port: 0, hmr: false, watch: null } });
await server.listen();
const url = server.resolvedUrls!.local[0]!;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--enable-webgpu-developer-features', '--use-angle=metal', '--ignore-gpu-blocklist'] });
let failed = 0;

async function open(geraet: 'tablet' | 'rechner') {
  const page = await browser.newPage({ viewport: { width: 1366, height: 1024 }, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => { failed++; console.log(`[${geraet}] ${e.message.slice(0, 300)}`); });
  let told = 0;
  page.on('console', (m) => { if (m.type() === 'error' && told++ < 4) { failed++; console.log(`[${geraet}] ${m.text().slice(0, 400)}`); } });
  await page.addInitScript('globalThis.__name = (f) => f;'); // esbuild's helper is missing in the page
  if (geraet === 'tablet') await page.addInitScript(probe);
  if (geraet === 'tablet' && args.includes('--roh')) await page.route('**/tablet/models/**', async (r) => r.fulfill({ response: await r.fetch({ url: r.request().url().replace('/tablet/', '/') }) }));
  await page.goto(new URL(`?dev&geraet=${geraet}`, url).href);
  await page.waitForFunction('window.__game?.ready', undefined, { timeout: 180_000 });
  return page;
}
type Page = Awaited<ReturnType<typeof open>>;

const world = (page: Page, w: string) => page.evaluate(async (w) => {
  const g = (window as never as { __game: { custom(l: object): Promise<void> } }).__game;
  const f = '/src/sim/index.ts';
  const sim = (await import(/* @vite-ignore */ f)) as { allParts(): { id: string }[] };
  // Every part of the game at once: more than any level has. They overlap, but nothing moves before the start.
  const fixed = sim.allParts().map((p, i) => ({ id: `t${i}`, part: p.id, x: -1.12 + (i % 8) * 0.32, y: 0, z: -0.55 + Math.floor(i / 8) * 0.2, yaw: 0 }));
  await g.custom({ world: w, timeout: 1e9, fixed });
}, w);
const look = (page: Page, b: (typeof BLICKE)[keyof typeof BLICKE], frames: number) => page.evaluate(`new Promise((r) => {
  __game.camera(${JSON.stringify({ target: b.target, azimuth: b.azimuth, polar: b.polar, distance: b.distance })});
  let n = ${frames}; const f = () => (n-- > 0 ? requestAnimationFrame(f) : r(0)); f();
})`);

try {
  const tablet = await open('tablet');
  const mac = messen ? null : await open('rechner');
  for (const part of teile ?? []) {
    const shots = await Promise.all([tablet, mac!].map(async (p) => {
      const h = (await p.evaluate(async (part) => {
        const g = (window as never as { __game: { custom(l: object): Promise<void>; engine: { views: Map<string, { view: { objects(): { traverse(f: (o: object) => void): void }[] } }> } } }).__game;
        await g.custom({ world: 'werkstatt', timeout: 1e9, fixed: [{ id: 't', part, x: 0, y: 0, z: 0, yaw: 0 }] });
        const f = '/src/sim/index.ts';
        const sim = (await import(/* @vite-ignore */ f)) as { getPart(p: string): { size?: { y: number } } };
        return sim.getPart(part).size?.y ?? 0.2;
      }, part)) as number;
      await look(p, { target: [0, Math.min(0.2, h / 2), 0], azimuth: 25, polar: 68, distance: 0.9, crop: true } as never, p === mac ? 70 : 30);
      return p.screenshot();
    }));
    const W = 1000, H = 900;
    const half = await Promise.all(shots.map((s) => sharp(s).extract({ left: 866, top: 574, width: W, height: H }).removeAlpha().toBuffer()));
    const file = join(out, `teil-${part}.jpg`);
    await sharp({ create: { width: 2 * W + 8, height: H, channels: 3, background: '#ffffff' } }).composite(half.map((input, i) => ({ input, left: i * (W + 8), top: 0 }))).jpeg({ quality: 92 }).toFile(file);
    console.log(file);
  }
  for (const w of rooms) {
    const t0 = performance.now();
    await world(tablet, w);
    const laden = (performance.now() - t0) / 1000;
    await look(tablet, BLICKE.gesamt, 90);
    const m = (await tablet.evaluate('__game.engine.speicher()')) as Speicher;
    console.log(`${w}: ${m.gesamt.toFixed(0)} MB auf der GPU (Texturen ${(m.texturen - m.zwischenbilder).toFixed(0)}, Zwischenbilder ${m.zwischenbilder.toFixed(0)}, Puffer ${m.puffer.toFixed(0)}), JS ${m.js.toFixed(0)} MB, geladen in ${laden.toFixed(1)} s`);
    if (args.includes('--liste')) console.log(((await tablet.evaluate('__game.engine.meter.list(16)')) as string[]).map((l) => `   ${l}`).join('\n'));
    if (messen) for (const [name, b] of Object.entries(BLICKE)) {
      await look(tablet, b, 60);
      const r = (await tablet.evaluate(`(async () => {
        const all = [];
        for (let i = 0; i < 40; i++) { await new Promise((r) => requestAnimationFrame(r)); all.push(await __bild(() => __game.engine.render(1 / 60))); }
        all.sort((a, b) => a.ms - b.ms);
        return all[20];
      })()`)) as { ms: number; pass: { name: string; ms: number }[] } | null;
      console.log(`   ${name.padEnd(7)} ${r ? `${r.ms.toFixed(2)} ms  (${r.pass.filter((p) => p.ms > 0.05).map((p) => `${p.name || '?'} ${p.ms.toFixed(2)}`).join(', ')})` : 'keine Zeitstempel'}`);
    }
    if (!mac) continue;
    await world(mac, w);
    for (const [name, b] of Object.entries(BLICKE)) {
      const shots = await Promise.all([tablet, mac].map(async (p) => {
        await look(p, b, p === mac ? 70 : 30);
        return p.screenshot();
      }));
      const W = 960, H = 720;
      const half = await Promise.all(shots.map((s) => (b.crop ? sharp(s).extract({ left: 850, top: 640, width: W, height: H }) : sharp(s).resize(W, H)).removeAlpha().toBuffer()));
      await sharp({ create: { width: 2 * W + 8, height: H, channels: 3, background: '#ffffff' } })
        .composite(half.map((input, i) => ({ input, left: i * (W + 8), top: 0 }))).jpeg({ quality: 92 }).toFile(join(out, `vgl-${w}-${name}.jpg`));
    }
    console.log(`   Bilder: ${join(out, `vgl-${w}-*.jpg`)}`);
  }
} catch (e) {
  failed++;
  console.error(e);
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
