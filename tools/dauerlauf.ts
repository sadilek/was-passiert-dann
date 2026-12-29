/**
 * Plays the built game for a long time in one page, as a child on the sofa does, and notes after every step what is still
 * held: does anything keep growing? (docs/IPAD.md, „Speicher“, is about the peaks; this is about leaks.)
 *
 *   npx tsx tools/dauerlauf.ts                       builds into pipeline/cache/dauer/dist, then all scenes
 *   --dist <ordner>    an existing build             --url http://…   a running server         --dev    a dev server of its own
 *   --szene alle,neustart,raum,wieder,frei,seiten    only these       --runden 2     how often „alle“ goes through
 *   --level 1,5,9      other levels for „alle“       --mal 10         repetitions in the other scenes
 *   --lesbar           build without minifying, for --abzug           --abzug        heap snapshots before and after
 *   --rechner          the desktop set               --schnell        leaves a level 1 s after the win
 *   --titel            back to the title after every level            --punkte 1       device pixels per CSS pixel, default 2
 *   --bremse 20        a slow device: the processor twenty times slower, and somebody else keeps the graphics card busy
 *   Writes .shots/render/dauer/<szene>[-rechner][-bremse][-dev].json and draws the values over time next to it (tools/dauerlauf-bild.ts).
 *
 * alle       every level: open, solve, run, card, on to the next one; now and then back to the title
 * neustart   the same level started and stopped again and again
 * raum       there and back between two rooms
 * wieder     „Noch einmal ansehen“ again and again
 * frei       free building: parts in, out, moved, run
 * seiten     Tagebuch and Einstellungen opened and closed
 */
import { execFile } from 'node:child_process';
import { mkdirSync, writeFileSync, createWriteStream } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium } from 'playwright-core';
import { build, createServer, preview } from 'vite';
import type { DevApi } from '../src/game/devapi.ts';
import { bild } from './dauerlauf-bild.ts';

declare global {
  interface Window { __game: DevApi; __zaehler: () => Record<string, number> }
}

const a = process.argv.slice(2);
const opt = (k: string, d = ''): string => (a.includes(`--${k}`) ? (a[a.indexOf(`--${k}`) + 1] ?? '') : d);
const hat = (k: string): boolean => a.includes(`--${k}`);
const hier = dirname(fileURLToPath(import.meta.url)), aus = resolve('.shots/render/dauer');
const dist = resolve(opt('dist', `pipeline/cache/dauer/${hat('lesbar') ? 'lesbar' : 'dist'}`));
const szenen = opt('szene', 'alle,neustart,raum,wieder,frei,seiten').split(',');
const levels = opt('level') ? opt('level').split(',').map(Number) : Array.from({ length: 20 }, (_, i) => i + 1);
const runden = Number(opt('runden', '2')), mal = Number(opt('mal', '10')), bremse = Number(opt('bremse', '1'));
mkdirSync(aus, { recursive: true });

const dev = hat('dev') ? await createServer({ logLevel: 'silent', server: { port: 0, hmr: false, watch: null } }) : null;
await dev?.listen();
if (!opt('dist') && !opt('url') && !dev) await build({ logLevel: 'warn', build: { outDir: dist, emptyOutDir: true, minify: !hat('lesbar') } });
const server = opt('url') || dev ? null : await preview({ preview: { port: 0, host: '127.0.0.1' }, build: { outDir: dist }, logLevel: 'error' });
const url = opt('url') || dev?.resolvedUrls!.local[0] || `http://127.0.0.1:${(server!.httpServer.address() as { port: number }).port}/`;

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const oben = await browser.newBrowserCDPSession();
const lauf = promisify(execFile);

/** MiB of a process as macOS counts them, which is also what iPadOS goes by. */
async function mib(pid: number): Promise<number> {
  const { stdout } = await lauf('/usr/bin/footprint', ['-p', String(pid)]).catch(() => ({ stdout: '' }));
  const m = /Footprint:\s*([\d.]+)\s*(KB|MB|GB)/.exec(stdout);
  return m ? Number(m[1]) * { KB: 1 / 1024, MB: 1, GB: 1024 }[m[2] as 'KB']! : 0;
}

type Zeile = Record<string, number | string>;
let schlecht = 0;

for (const szene of szenen) {
  const akte = [szene, hat('rechner') && 'rechner', bremse > 1 && 'bremse', dev && 'dev'].filter(Boolean).join('-');
  const context = await browser.newContext({ viewport: { width: 1366, height: 1024 }, deviceScaleFactor: Number(opt('punkte', '2')), hasTouch: true, locale: 'de-DE' });
  const page = await context.newPage();
  page.setDefaultTimeout(180_000);
  let tot = '';
  /** Text → how often: an error in every frame would otherwise fill the output. */
  const klagen = new Map<string, number>();
  const klage = (t: string): void => void klagen.set(t.slice(0, 220), (klagen.get(t.slice(0, 220)) ?? 0) + 1);
  page.on('crash', () => { tot = 'Seite abgestürzt'; });
  page.on('pageerror', (e) => klage(`[Ausnahme] ${e.message}`));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) klage(`[${m.type()}] ${m.text()}`); });
  await context.addInitScript(() => localStorage.setItem('was-passiert-dann', JSON.stringify({ version: 2, seen: ['vorspann'] })));
  await context.addInitScript('globalThis.__name = (f) => f'); // tsx wraps named functions in it
  await context.addInitScript({ path: join(hier, 'dauerlauf-zaehler.js') });
  const cdp = await context.newCDPSession(page);
  await cdp.send('HeapProfiler.enable');
  const last = bremse > 1 ? await context.newPage() : null;

  const t0 = Date.now(), verlauf: Zeile[] = [], zeilen: Zeile[] = [];
  const s = (): number => Math.round((Date.now() - t0) / 100) / 10;
  const muell = (): Promise<unknown> => cdp.send('HeapProfiler.collectGarbage');
  let seite = 0, grafik = 0, schritt = 'Start', ende = false;
  const prozesse = async (): Promise<void> => {
    const { processInfo } = await oben.send('SystemInfo.getProcessInfo');
    const am = (type: string): number => processInfo.filter((p) => p.type === type).sort((x, y) => y.cpuTime - x.cpuTime)[0]?.id ?? 0;
    [seite, grafik] = [am('renderer'), am('GPU')];
  };
  /** Once a second, without tidying up: this is what the system sees. */
  const waechter = (async () => {
    while (!ende) {
      if (seite) verlauf.push({ s: s(), schritt, seite: await mib(seite), grafik: await mib(grafik) });
      await new Promise((r) => setTimeout(r, 1000));
    }
  })();

  const miss = async (name: string): Promise<Zeile> => {
    // What the collector took is reported in a task of its own, and may set free something else.
    for (let i = 0; i < 3; i++) {
      await muell();
      await page.waitForTimeout(120);
    }
    const heap = (await cdp.send('Runtime.getHeapUsage')) as { usedSize: number; embedderHeapUsedSize?: number; backingStorageSize?: number };
    const dom = await cdp.send('Memory.getDOMCounters');
    const z: Zeile = {
      name, s: s(), heapMB: heap.usedSize / 1e6, dinge: (heap.embedderHeapUsedSize ?? 0) / 1e6, felderMB: (heap.backingStorageSize ?? 0) / 1e6,
      ...(await page.evaluate(() => window.__zaehler())), dom: dom.nodes, hoerer: dom.jsEventListeners, dokumente: dom.documents, seiteMB: await mib(seite), grafikMB: await mib(grafik),
    };
    const davor = zeilen.at(-1);
    if (davor) z['bilderJeS'] = (Number(z['bilder']) - Number(davor['bilder'])) / (Number(z['s']) - Number(davor['s']));
    zeilen.push(z);
    writeFileSync(join(aus, `${akte}.json`), JSON.stringify({ szene, zeilen, verlauf }, null, 1));
    const f = (k: string, n = 0): string => `${k} ${Number(z[k] ?? 0).toFixed(n)}`;
    console.log(`  ${String(z['s']).padStart(6)} s ${name.padEnd(26)} ${f('heapMB', 1)}  ${f('felderMB')}  ${f('seiteMB')}  ${f('grafikMB')}  ${f('puffer')}  ${f('texturen')}  ${f('zeichenobjekte')}  ${f('bindegruppen')}  ${f('shaderzustaende')}  ${f('threePipelines')}  ${f('audioknoten')}  ${f('physikwelten')}  ${f('dom')}  ${f('hoerer')}  ${f('stau')}  ${f('bilderJeS')}`);
    return z;
  };
  const abzug = async (name: string): Promise<void> => {
    if (!hat('abzug')) return;
    await muell();
    const datei = createWriteStream(join(aus, `${akte}-${name}.heapsnapshot`));
    const nimm = (e: { chunk: string }): void => void datei.write(e.chunk);
    cdp.on('HeapProfiler.addHeapSnapshotChunk', nimm);
    await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false });
    cdp.off('HeapProfiler.addHeapSnapshotChunk', nimm);
    await new Promise((r) => datei.end(r));
  };

  // ---------------------------------------------------------------- what a player does
  const warte = (sek: number): Promise<void> => page.waitForTimeout(sek * 1000);
  const frei = (): Promise<unknown> => page.waitForFunction(() => !window.__game.app!.busy && !window.__game.engine.recovering);
  const level = async (n: number): Promise<void> => {
    schritt = `Level ${n} öffnen`;
    await page.evaluate((k) => window.__game.app!.openLevel(k), n);
    await frei();
  };
  const loese = (): Promise<void> => page.evaluate(async () => {
    const { session, engine } = window.__game;
    session.load(session.level, session.level.solution);
    await engine.sync(session);
  });
  const los = async (): Promise<void> => {
    for (let i = 0; i < 8 && (await page.evaluate(() => window.__game.session.phase)) === 'build'; i++) { // the first press may only end the opening flight
      await page.keyboard.press('Space');
      await warte(0.15);
    }
  };
  const karte = (): Promise<unknown> => page.waitForFunction(() => document.querySelector<HTMLElement>('.karte:not([hidden])') !== null || !['run', 'won'].includes(window.__game.session.phase), undefined, { timeout: 90_000 });
  const gewinne = async (n: number): Promise<string> => {
    schritt = `Level ${n} läuft`;
    await los();
    await page.waitForFunction(() => window.__game.session.phase !== 'run', undefined, { timeout: 90_000 });
    if (hat('schnell')) await warte(1);
    else {
      await karte();
      await warte(2.5);
    }
    return page.evaluate(() => window.__game.session.phase);
  };
  const titel = async (): Promise<void> => {
    schritt = 'Titelbild';
    await page.evaluate(() => window.__game.app!.openTitle());
    await frei();
    await warte(1);
  };

  const SZENEN: Record<string, () => Promise<void>> = {
    async alle() {
      for (let r = 1; r <= runden; r++) {
        for (const n of levels) {
          await level(n);
          await loese();
          const phase = await gewinne(n);
          if (phase !== 'won') klage(`Level ${n} endet mit „${phase}“`);
          if (hat('titel')) await titel();
          await miss(`${r}. Runde, Level ${n}`);
        }
        await titel();
        await miss(`${r}. Runde, Titelbild`);
      }
    },
    async neustart() {
      await level(levels.length < 20 ? levels[0]! : 4);
      await loese();
      for (let i = 0; i <= mal; i++) {
        schritt = `Start ${i}`;
        await los();
        await warte(3);
        await page.keyboard.press('Space');
        await warte(1.5);
        await miss(i ? `Neustart ${i}` : 'einmal gelaufen');
        if (i === 0) await abzug('vorher');
      }
      await abzug('nachher');
    },
    async raum() {
      const [x, y] = levels.length < 20 ? levels : [1, 5];
      await level(x!);
      await warte(1.5);
      await level(y!);
      await warte(1.5);
      await level(x!);
      await warte(1.5);
      await miss('einmal hin und zurück');
      await abzug('vorher');
      for (let i = 1; i <= mal; i++) {
        await level(y!);
        await warte(1.5);
        await level(x!);
        await warte(1.5);
        await miss(`${i}. Mal hin und zurück`);
      }
      await abzug('nachher');
    },
    async wieder() {
      const n = levels.length < 20 ? levels[0]! : 1;
      await level(n);
      await loese();
      await gewinne(n);
      for (let i = 0; i <= mal; i++) {
        schritt = `Wiederholung ${i}`;
        await page.locator('.karte button', { hasText: 'Noch einmal ansehen' }).click();
        await warte(0.5);
        await karte();
        await warte(2);
        await miss(i ? `Wiederholung ${i}` : 'einmal wiederholt');
        if (i === 0) await abzug('vorher');
      }
      await abzug('nachher');
    },
    async frei() {
      await page.evaluate(() => window.__game.app!.openSandbox({ world: 'werkstatt', parts: [] }));
      await frei();
      for (let i = 0; i <= mal; i++) {
        schritt = `Bauen ${i}`;
        await page.evaluate(async () => {
          const { session, engine } = window.__game;
          const parts = ['domino', 'domino', 'domino', 'rampe', 'wecker', 'kerze', 'ballon', 'ventilator', 'streichholz', 'glocke'];
          for (const [k, part] of parts.entries()) {
            if (!session.add({ part, x: -1 + (k % 5) * 0.45, y: 0, z: k < 5 ? -0.3 : 0.3, yaw: 0 })) throw new Error(`${part} passt nicht`);
            await engine.sync(session);
            await new Promise((r) => setTimeout(r, 60));
          }
        });
        await warte(0.5);
        await los();
        await warte(2.5);
        await page.keyboard.press('Space');
        await warte(1.2);
        await page.evaluate(async () => {
          const { session, engine } = window.__game;
          for (const p of [...session.placements]) session.removePart(p.id);
          await engine.sync(session);
        });
        await warte(0.5);
        await miss(i ? `${i}. Mal gebaut` : 'einmal gebaut');
        if (i === 0) await abzug('vorher');
      }
      await abzug('nachher');
    },
    async seiten() {
      await titel();
      for (let i = 0; i <= mal; i++) {
        for (const name of ['Tagebuch', 'Einstellungen']) {
          schritt = name;
          await page.locator('nav[aria-label=Hauptmenü] button', { hasText: name }).first().click();
          await warte(1.2);
          await page.keyboard.press('Escape');
          await warte(0.8);
        }
        await miss(i ? `${i}. Mal auf und zu` : 'einmal auf und zu');
        if (i === 0) await abzug('vorher');
      }
      await abzug('nachher');
    },
  };

  /** From the title on, not before: starting is not what is measured here. */
  const bremsen = async (): Promise<void> => {
    if (!last) return;
    await last.goto(`${url}manifest.webmanifest`).catch(() => {}); // WebGPU needs a real address
    await last.evaluate(async (schritte) => {
      const g = globalThis as unknown as { navigator: { gpu: { requestAdapter(): Promise<{ requestDevice(): Promise<GPUDevice> }> } } };
      const device = await (await g.navigator.gpu.requestAdapter()).requestDevice();
      const buffer = device.createBuffer({ size: 65536 * 4, usage: 128 });
      const module = device.createShaderModule({ code: `@group(0) @binding(0) var<storage, read_write> a: array<f32>;
        @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) i: vec3u) { var x = a[i.x] + f32(i.x); for (var k = 0; k < ${schritte}; k++) { x = sin(x * 1.1) + cos(x); } a[i.x] = x; }` });
      const pipeline = device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'main' } });
      const bindGroup = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer } }] });
      const runde = (): void => {
        const e = device.createCommandEncoder(), p = e.beginComputePass();
        p.setPipeline(pipeline);
        p.setBindGroup(0, bindGroup);
        p.dispatchWorkgroups(1024);
        p.end();
        device.queue.submit([e.finish()]);
        void device.queue.onSubmittedWorkDone().then(runde);
      };
      for (let i = 0; i < 3; i++) runde();
    }, bremse * 10_000);
    await page.bringToFront();
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: bremse });
  };

  console.log(`\n${szene}${!server ? ` (${url})` : `, gebaute Ausgabe ${dist}`}`);
  try {
    await page.goto(`${url}?geraet=${hat('rechner') ? 'rechner' : 'tablet'}&sw=0&alle=1${server ? '' : '&dev&ui=1'}`);
    await page.waitForFunction(() => window.__game?.ready && document.querySelector('#laden')?.matches('.fertig, .bereit') !== false);
    await prozesse();
    // Behind the title the shaders of all rooms are prepared.
    schritt = 'Shader aller Räume';
    for (let vorher = -1, ruhig = 0; ruhig < 4;) {
      await warte(1.5);
      const jetzt = await page.evaluate(() => window.__zaehler()['threePipelines']! + window.__zaehler()['shadermodule']!);
      ruhig = jetzt === vorher ? ruhig + 1 : 0;
      vorher = jetzt;
    }
    await miss('Titelbild');
    await bremsen();
    await SZENEN[szene]!();
  } catch (e) {
    console.log(`  ABBRUCH bei „${schritt}“ nach ${s()} s: ${tot || (e as Error).message.split('\n')[0]}`);
    schlecht++;
  }
  ende = true;
  await waechter;
  writeFileSync(join(aus, `${akte}.json`), JSON.stringify({ szene, ausgabe: `${server ? 'Gebaute Ausgabe' : 'Dev-Server'}, ${hat('rechner') ? 'Rechner' : 'Tablet'}-Fassung${bremse > 1 ? `, Prozessor ${bremse}-fach gebremst, Grafikkarte nebenher belegt` : ''}.`, zeilen, verlauf, klagen: [...klagen], tot }, null, 1));
  console.log(`  ${await bild(join(aus, `${akte}.json`), browser)}`);
  for (const [k, zahl] of klagen) console.log(`  ${zahl}× ${k}`);

  // From the first comparable state to the last one.
  const [von, bis] = [zeilen[1], zeilen.at(-1)];
  if (von && bis && von !== bis) {
    console.log(`  Von „${von['name']}“ bis „${bis['name']}“ (${verlauf.at(-1)?.['s']} s), was sich verändert hat:`);
    for (const [k, w] of Object.entries(bis)) {
      const v = Number(von[k] ?? 0), d = Number(w) - v;
      if (typeof w === 'number' && !/^(s|bilder|bilderJeS|stau)$/.test(k) && Math.abs(d) > Math.max(0.05, v * 0.001)) console.log(`    ${k.padEnd(18)} ${v.toFixed(1).padStart(10)} → ${Number(w).toFixed(1).padStart(10)}   ${d > 0 ? '+' : ''}${d.toFixed(1)}`);
    }
  }
  await context.close().catch(() => {});
}
await browser.close();
await server?.close();
await dev?.close();
process.exit(schlecht ? 1 : 0);
