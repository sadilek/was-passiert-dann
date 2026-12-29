/**
 * Checks the built game in tablet mode in Chrome on this Mac, before it goes to the iPad. Every console message, every
 * failed request and every page error counts as a failure.
 *
 *   npx tsx tools/ipad/mac.ts                      builds into pipeline/cache/ipad/mac, then checks everything
 *   npx tsx tools/ipad/mac.ts --dist <ordner>      an existing build
 *   npx tsx tools/ipad/mac.ts --url https://…:8443/    a running server (without the offline part)
 *   --nur groesse,aufnahme,titel,verlust,messlauf,einrichten,huelle    only these parts      --rechner    the desktop set instead of the tablet's
 *   --fassungen 40    huelle with so many versions one after the other instead of ten
 *   --langsam 4    slows the main thread of the Messlauf down by this factor, roughly like the tablet
 *
 * groesse   the first start loads no more than before the second notebook (ERSTE_LADUNG in src/app/build.ts)
 * aufnahme  every part and every stage that has been delivered is in the recorded shaders, and the game compiles nothing that is
 *           not in there: all parts in every room, and the new stage. Otherwise the tablet stutters: tools/shader-aufnahme.ts
 * titel     title page: no message, no 404; picture .shots/ipad/mac-titel.png
 * messlauf  ?messlauf through all rooms: no message; picture .shots/ipad/mac-messlauf.png
 * einrichten  the very first start over a slow WLAN: page with the rooms, entering early, nothing loads during a level
 * huelle    service worker: loads everything, starts and opens a level without a server, resumes; then ten versions one after the
 *           other: only what is new comes, what is old goes, the saved game stays; then one that does not start, and the game
 *           fetches the next one all the same, and one whose index.html has been lost
 */
import { createHash } from 'node:crypto';
import { constants, cpSync, createReadStream, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { chromium } from 'playwright-core';
import type { Page } from 'playwright-core';
import { build } from 'vite';
import { ERSTE_LADUNG } from '../../src/app/build.ts';
import { neueTeile } from '../../src/app/lieferung.ts';
import { dateienFuer } from '../../src/app/verzeichnis.ts';
import type { Verzeichnis } from '../../src/app/verzeichnis.ts';
import { etappeMit, etappeVon, reihenfolge, stufeVon } from '../../src/app/zimmer.ts';
import { BAND1, LEVELS, undelivered } from '../../src/levels/index.ts';
import type { Recording } from '../../src/render/engine-rehearsal.ts';
import { allParts } from '../../src/sim/index.ts';

const a = process.argv.slice(2);
const opt = (k: string, d = '') => (a.includes(`--${k}`) ? (a[a.indexOf(`--${k}`) + 1] ?? '') : d);
const dist = resolve(opt('dist', 'pipeline/cache/ipad/mac')), shots = resolve('.shots/ipad');
const nur = opt('nur', 'groesse,aufnahme,titel,verlust,messlauf,einrichten,huelle').split(',');
const geraet = a.includes('--rechner') ? 'rechner' : 'tablet';
mkdirSync(shots, { recursive: true });
if (!opt('dist') && !opt('url')) await build({ logLevel: 'warn', build: { outDir: dist, emptyOutDir: true } });

// ------------------------------------------------------------------------------------------------------------- server

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.webm': 'video/webm', '.mp4': 'video/mp4' };
const BASIS = '/was-passiert-dann/';
let ordner = dist, an = true, bremse = 0;
/** Bytes per second over all connections together, 0 = as fast as it goes. */
let tempo = 0, frei = 0;
let anfragen: string[] = [];
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url!, 'http://x').pathname);
  if (!an) return void req.socket.destroy();
  if (!path.startsWith(BASIS)) return void res.writeHead(404).end();
  const rel = path.slice(BASIS.length) || 'index.html', file = normalize(join(ordner, rel));
  anfragen.push(rel);
  if (req.method === 'POST' && rel === 'messung') return void res.writeHead(200, { 'content-type': TYPES['.json'] }).end('{}'); // as tools/heimnetz.ts
  if (!file.startsWith(ordner + sep) || !existsSync(file) || !statSync(file).isFile()) return void res.writeHead(404).end();
  const go = () => {
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': statSync(file).size, 'cache-control': 'no-cache' });
    if (!tempo) return void createReadStream(file).pipe(res);
    const data = readFileSync(file);
    let at = 0;
    const weiter = () => {
      if (res.destroyed) return;
      const n = Math.min(64 * 1024, data.length - at);
      frei = Math.max(frei, performance.now()) + (n / tempo) * 1000;
      setTimeout(() => {
        const ok = res.write(data.subarray(at, at += n));
        if (at >= data.length) res.end();
        else if (ok) weiter();
        else res.once('drain', weiter);
      }, frei - performance.now());
    };
    weiter();
  };
  bremse ? setTimeout(go, bremse) : go();
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const url = opt('url') || `http://127.0.0.1:${(server.address() as { port: number }).port}${BASIS}`;

// -------------------------------------------------------------------------------------------------------------- checks

const probleme: string[] = [];
const sag = (gut: boolean, was: string) => {
  console.log(`${gut ? 'ok    ' : 'FEHLER'} ${was}`);
  if (!gut) probleme.push(was);
};
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });

/** A fresh browser profile; collects everything that goes wrong in it. */
async function profil() {
  const context = await browser.newContext({ viewport: { width: 1366, height: 1024 }, deviceScaleFactor: 2, hasTouch: true, ignoreHTTPSErrors: !!opt('url') });
  await context.addInitScript('globalThis.__name = (f) => f;'); // tsx puts this helper into every function
  // Safari 26 on the iPad does not know this kind of picture, so there the samples of the picture count as memory: 100 MB.
  if (geraet === 'tablet') await context.addInitScript(() => {
    if (typeof GPUTextureUsage === 'undefined') return;
    const names = Object.getOwnPropertyNames(GPUTextureUsage).filter((k) => /^[A-Z_]+$/.test(k) && k !== 'TRANSIENT_ATTACHMENT');
    const rest = Object.fromEntries(names.map((k) => [k, (GPUTextureUsage as unknown as Record<string, number>)[k]]));
    Object.defineProperty(window, 'GPUTextureUsage', { value: rest, configurable: true, writable: true });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(180_000); // other threads render on the same graphics card
  const klagen: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') klagen.push(`[${m.type()}] ${m.text().slice(0, 300)}`); });
  page.on('pageerror', (e) => klagen.push(`[Ausnahme] ${e.message.slice(0, 300)}`));
  page.on('response', (r) => { if (r.status() >= 400) klagen.push(`[${r.status()}] ${r.url()}`); });
  page.on('requestfailed', (r) => { if (!/ERR_ABORTED/.test(r.failure()?.errorText ?? '')) klagen.push(`[${r.failure()?.errorText}] ${r.url()}`); });
  return { page, context, klagen };
}
const still = (klagen: string[], wo: string) => {
  sag(!klagen.length, `${wo}: ${klagen.length ? `${klagen.length} Meldungen` : 'keine Meldung'}`);
  for (const k of [...new Set(klagen)].slice(0, 8)) console.log(`         ${k}`);
  klagen.length = 0;
};
const adresse = (q = '') => `${url}?geraet=${geraet}${q}`;
const offen = (page: Page) => page.waitForFunction('document.querySelector("#laden")?.matches(".fertig, .bereit, .fehler") ?? true', undefined, { timeout: 180_000 });
const vorrat = (page: Page) => page.evaluate(async () => {
  const c = await caches.open((await caches.keys()).find((k) => k.startsWith('wpd'))!);
  return (await c.keys()).filter((r) => r.url.includes('__inhalt/')).length;
});

if (nur.includes('groesse') && !opt('url')) {
  const v = JSON.parse(readFileSync(join(dist, 'dateien.json'), 'utf8')) as Verzeichnis, stufe = stufeVon(BAND1, neueTeile());
  const mb = (gut: (i: number, s: string) => boolean) => [...new Map(dateienFuer(v, geraet).filter((d) => gut(etappeVon(stufe(d.pfad)), stufe(d.pfad))).map((d) => [d.hash, d.bytes])).values()].reduce((n, b) => n + b, 0) / 1e6;
  const erste = mb((_, s) => s === 'werkstatt'), grenze = ERSTE_LADUNG[geraet] + ERSTE_LADUNG.programm;
  sag(erste <= grenze, `Erste Ladung ${erste.toFixed(1)} MB, erlaubt ${grenze.toFixed(1)}; alle Räume ${mb((i) => i === 0).toFixed(0)} MB, Etappen ${mb((i) => i > 0).toFixed(1)} MB`);
}

if (nur.includes('aufnahme') && geraet === 'tablet' && !opt('url')) {
  const stufen = reihenfolge(1, LEVELS), da = new Map<string, Recording>();
  for (const s of stufen) {
    const f = join(dist, 'tablet/shader', `${s}.json`);
    if (existsSync(f)) da.set(s, JSON.parse(readFileSync(f, 'utf8')) as Recording);
    else sag(false, `Shader-Aufnahme: ${s}.json fehlt`);
  }
  const teile = allParts().filter((p) => !undelivered(p)), wo = (i: number) => stufen.filter((s) => (i ? etappeVon(s) === i : !etappeVon(s)));
  const fehlt = teile.flatMap((p) => wo(p.etappe ?? 0).filter((s) => da.has(s) && !da.get(s)!.teile?.includes(p.id)).map((s) => `${p.id} (${s})`));
  sag(!fehlt.length, `Shader-Aufnahme: ${fehlt.length ? `${fehlt.length} Teile kommen nicht vor: ${fehlt.slice(0, 8).join(', ')}` : `alle ${teile.length} Teile kommen vor`}`);

  // Recorded once is not enough: since then a material may have changed. What does the graphics card really get?
  const bekannt = new Set([...da.values()].flatMap((r) => r.modules));
  const { page, context, klagen } = await profil();
  await page.addInitScript(() => {
    const p = GPUDevice.prototype, f = p.createShaderModule, w = window as never as { __wgsl: [string, string][] };
    w.__wgsl = [];
    p.createShaderModule = function (d) {
      w.__wgsl.push([d.label ?? '', d.code]);
      return f.call(this, d);
    };
  });
  await page.goto(adresse('&sw=0&ui=0&level=1'));
  await page.waitForFunction('window.__game?.ready', undefined, { timeout: 180_000 });
  // The newest stage completely, of the others the level with the most different parts.
  const letzte = Math.max(0, ...stufen.map(etappeVon)), sorten = (l: (typeof LEVELS)[number]) => new Set([...l.fixed, ...l.solution].map((p) => p.part)).size;
  const auswahl = stufen.filter((s) => etappeVon(s)).flatMap((s) => {
    const l = LEVELS.filter((x) => etappeMit(x.n) === etappeVon(s)).sort((x, y) => sorten(y) - sorten(x));
    return etappeVon(s) === letzte ? l : l.slice(0, 1);
  }).map((l) => l.n);
  const alles = teile.map((p) => ({ part: p.id, count: 99 }));
  for (const was of [...new Set(BAND1.map((l) => l.world)), ...auswahl]) {
    await page.evaluate(async ([was, inventory]) => {
      const g = (window as never as { __game: import('../../src/game/devapi.ts').DevApi }).__game;
      if (typeof was === 'number') {
        await g.level(was);
        await g.solve();
      } else await g.custom({ world: was, inventory, parParts: 0 });
      await g.engine.ready();
    }, [was, alles] as const);
    const neu = await page.evaluate(() => (window as never as { __wgsl: [string, string][] }).__wgsl.splice(0));
    const fremd = [...new Set(neu.filter(([, code]) => !bekannt.has(code)).map(([name]) => name.replace(/^(fragment|vertex)_u?_?|_\d+$/g, '') || '?'))];
    sag(!fremd.length, `Shader in ${typeof was === 'number' ? `Level ${was}` : `${was} mit allen Teilen`}: ${neu.length} neu${fremd.length ? `, nicht in der Aufnahme: ${fremd.slice(0, 6).join(', ')}. Hilft: npx tsx tools/shader-aufnahme.ts` : ', alle aus der Aufnahme'}`);
  }
  still(klagen, 'Shader-Aufnahme');
  await context.close();
}

if (nur.includes('titel')) {
  const { page, context, klagen } = await profil();
  const t0 = performance.now();
  await page.goto(adresse('&sw=0'));
  await offen(page);
  console.log(`       Titelbild nach ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  await page.waitForTimeout(6000);
  await page.screenshot({ path: join(shots, 'mac-titel.png') });
  sag(!(await page.locator('#laden.fehler').count()), 'Spiel startet');
  still(klagen, 'Titelbild');
  await context.close();
}

// The system takes the graphics away: the picture has to come back by itself, in the same level with the same parts.
if (nur.includes('verlust')) {
  const { page, context } = await profil();
  const cdp = await browser.newBrowserCDPSession();
  await page.goto(adresse('&sw=0'));
  await offen(page);
  await page.getByRole('button', { name: /^Anfangen/ }).click();
  type Spiel = { __game: { app: { mode: string }; session: { level: { n: number }; placements: unknown[]; add(p: object): unknown }; engine: { recovering: boolean; settings: { outputPixels: number }; renderer: { backend: { device: GPUDevice } } } } };
  const stand = () => page.evaluate(() => {
    const g = (window as never as Spiel).__game, veil = document.querySelector('.vorhang');
    return { level: g?.session.level?.n, teile: g?.session.placements.length, weg: g?.engine.recovering ?? true, zu: veil?.classList.contains('zu') ?? true, px: g?.engine.settings.outputPixels };
  }).catch(() => null); // in the middle of a reload
  const wieder = async (name: string, ms = 60_000) => {
    const t0 = Date.now();
    await page.waitForTimeout(150);
    let s = await stand();
    while (Date.now() - t0 < ms && (!s || s.weg || s.zu || s.level !== 1)) {
      await page.waitForTimeout(100);
      s = await stand();
    }
    const dauer = (Date.now() - t0) / 1000;
    await page.waitForTimeout(700);
    const file = join(shots, `verlust-${name}.png`);
    await page.screenshot({ path: file });
    return { s, dauer };
  };
  await wieder('vorher');
  // The solution on the table, as if the player had put it there.
  await page.evaluate(() => {
    const g = (window as never as { __game: { solve(): Promise<unknown> } }).__game;
    return g.solve();
  });
  const vorher = (await stand())!;
  const wege: [string, () => Promise<unknown>][] = [
    ['zerstoert', () => page.evaluate(() => (window as never as Spiel).__game.engine.renderer.backend.device.destroy())],
    ['absturz', () => cdp.send('Browser.crashGpuProcess' as never)],
    ['kein-geraet', () => page.evaluate(() => {
      navigator.gpu.requestAdapter = () => Promise.resolve(null);
      (window as never as Spiel).__game.engine.renderer.backend.device.destroy();
    })],
  ];
  for (const [name, los] of wege) {
    await page.waitForTimeout(500); // everything is saved after 250 ms
    await los().catch((e: Error) => { if (!/context was destroyed/.test(e.message)) console.log(`         ${e.message.slice(0, 200)}`); });
    await page.waitForTimeout(500); // a crash takes a moment to arrive
    const { s, dauer } = await wieder(name);
    sag(!!s && !s.weg && s.level === 1 && s.teile === vorher.teile, `Grafik verloren (${name}): nach ${dauer.toFixed(1)} s wieder da, Level ${s?.level}, ${s?.teile} von ${vorher.teile} Teilen, ${((s?.px ?? 0) / 1e6).toFixed(1)} Mpx`);
  }
  await context.close();
}

if (nur.includes('messlauf')) {
  const { page, context, klagen } = await profil();
  if (opt('langsam')) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(opt('langsam')) });
  await page.goto(adresse('&sw=0&messlauf=neu'));
  await page.waitForFunction('document.documentElement.dataset.messlauf === "fertig"', undefined, { timeout: 900_000 });
  await page.screenshot({ path: join(shots, 'mac-messlauf.png') });
  const l = JSON.parse((await page.evaluate('localStorage.getItem("wpd.messlauf")')) as string) as { schritte: { welt: string; stand: string; laden?: number; mittel?: number; schlecht?: number; speicher?: number; gpu?: number; notiz: string[]; anteile?: Record<string, Record<string, number>> }[] | null; fehler: string[]; vergleich?: string; texturen?: { klein: boolean; laden: number; bilder: number; speicher: number; kosten: Record<string, number> }[] };
  for (const s of l.schritte ?? []) {
    console.log(`       ${s.welt}: geladen in ${s.laden?.toFixed(1)} s, ${s.mittel?.toFixed(0)} B/s, schlechteste ${s.schlecht?.toFixed(0)}, ${s.speicher?.toFixed(0)} MB, Grafik ${s.gpu?.toFixed(1)} ms`);
    for (const [was, t] of Object.entries(s.anteile ?? {})) console.log(`         ${was}: ${Object.entries(t).filter(([, v]) => v > 0.05).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ')}`);
    sag(s.stand === 'fertig' && !s.notiz.length, `Messlauf ${s.welt}: ${s.stand}${s.notiz.length ? `; ${s.notiz.join('; ')}` : ''}`);
  }
  sag(!!l.schritte?.length && !l.fehler.length, `Messlauf insgesamt ${l.fehler.join('; ')}`);
  sag(l.vergleich === 'fertig' && l.texturen?.length === 4, `Vergleich der Texturen (${l.vergleich}): ${(l.texturen ?? []).map((t) => `${t.klein ? 'klein' : 'scharf'} ${Object.values(t.kosten).reduce((a, b) => a + b, 0).toFixed(1)} ms, ${t.laden.toFixed(1)} s, ${t.bilder.toFixed(0)} B/s, ${t.speicher.toFixed(0)} MB`).join(' | ')}`);
  still(klagen, 'Messlauf');
  await context.close();
}

if (nur.includes('einrichten') && !opt('url')) {
  const { page, context, klagen } = await profil();
  const bild = (name: string) => page.screenshot({ path: join(shots, `einrichten-${name}.png`) });
  [tempo, bremse, anfragen] = [10e6, 80, []]; // compressed as at home that would be about 7 MB/s
  const t0 = performance.now(), nach = () => ((performance.now() - t0) / 1000).toFixed(1);
  await page.goto(adresse());
  await page.waitForSelector('#laden.einrichten .zimmer li', { timeout: 30_000 }).catch(() => {});
  sag(!!(await page.locator('#laden.einrichten').count()), 'Erster Start: Seite zum Einrichten');
  await page.waitForTimeout(3000);
  await bild('1');
  await page.waitForSelector('#laden.einrichten.bereit button', { timeout: 300_000 });
  const text = () => page.evaluate(() => [...document.querySelectorAll('#laden .schritt, #laden .zimmer li, .unterwegs p')].map((e) => e.textContent).join(' | '));
  console.log(`       Eintreten nach ${nach()} s: ${await text()}`);
  await page.waitForTimeout(600);
  await bild('2');
  const doppelt = anfragen.filter((f, i) => /\.(glb|ktx2|pak)$/.test(f) && anfragen.indexOf(f) !== i);
  sag(!doppelt.length, `Nichts kommt zweimal: ${doppelt.length ? [...new Set(doppelt)].slice(0, 4).join(', ') : `${anfragen.length} Anfragen`}`);
  await page.getByRole('button', { name: 'Eintreten' }).click();
  await page.waitForTimeout(1500);
  await page.keyboard.press('Escape'); // the film, if there is one
  await page.waitForTimeout(1500);
  await bild('3');
  console.log(`       Titelbild: ${await text()}`);
  await page.getByRole('button', { name: /^Anfangen/ }).click();
  await page.waitForFunction('!document.querySelector(".vorhang.zu") && window.__game?.session.level?.n === 1', undefined, { timeout: 60_000 }).catch(() => {});
  await page.waitForTimeout(4000); // what was on its way may still arrive
  const alle = anfragen;
  anfragen = [];
  await page.waitForTimeout(5000);
  anfragen = anfragen.filter((f) => !f.endsWith('sw.js')); // Chrome looks for a new service worker whenever it likes
  sag(!alle.some((f) => f.includes('tablet-klein')), 'Das Spiel holt nichts, was nur der Messlauf braucht');
  sag(!anfragen.length, `Im Level lädt nichts: ${anfragen.slice(0, 4).join(', ') || 'keine Anfrage in 5 s'}`);
  [tempo, bremse] = [0, 0];
  await page.goto(adresse());
  await offen(page);
  sag(!(await page.locator('#laden.einrichten').count()), 'Zweiter Start: ohne Einrichten');
  // Two seconds without a change: between two rooms the page may say for a moment that it is mixing colours.
  for (let t = 0, ruhig = 0; t < 240 && ruhig < 4; t++) {
    ruhig = /ohne Internet/.test(await text()) ? ruhig + 1 : 0;
    await page.waitForTimeout(500);
  }
  await bild('4');
  sag(/ohne Internet/.test(await text()), `Auf dem Titelbild lädt der Rest zu Ende: ${await text()}`);
  still(klagen, 'Einrichten');
  await context.close();
}

if (nur.includes('huelle') && !opt('url')) {
  type V = { version: string; kern: string[]; dateien: Record<string, [string, number, number]> };
  const v = JSON.parse(readFileSync(join(dist, 'dateien.json'), 'utf8')) as V;
  const satz = geraet === 'tablet' ? 1 : 2, meine = Object.values(v.dateien).filter((d) => d[2] === 0 || d[2] === satz);
  const inhalte = new Set(meine.map((d) => d[0])).size;
  const { page, context, klagen } = await profil();
  bremse = 40; // otherwise everything is there before one can interrupt it
  await page.goto(adresse());
  await offen(page);
  await page.waitForFunction('navigator.serviceWorker.controller || navigator.serviceWorker.ready', undefined, { timeout: 60_000 });
  // Interrupt after some files, then reload: finished files must not come again.
  const warte = async (n: number, wie: string) => {
    for (let t = 0; t < 600; t++) {
      if ((await vorrat(page).catch(() => 0)) >= n) return true;
      await page.waitForTimeout(500);
    }
    sag(false, wie);
    return false;
  };
  await warte(Math.round(inhalte / 3), 'Vorrat wächst');
  const vorher = await vorrat(page);
  klagen.length = 0;
  await page.reload();
  await offen(page);
  anfragen = [];
  bremse = 0;
  sag(await warte(inhalte, 'Vorrat wird vollständig'), `Vorrat vollständig: ${inhalte} Dateien, ${(meine.reduce((s, d) => s + d[1], 0) / 1e6).toFixed(0)} MB`);
  const doppelt = anfragen.filter((f) => v.dateien[f]).length;
  sag(doppelt <= inhalte - vorher + 3, `Nach dem Unterbrechen ging es weiter: ${vorher} waren da, ${doppelt} kamen noch`);
  still(klagen, 'Laden für unterwegs');

  an = false;
  await context.setOffline(true);
  await page.goto(adresse('&level=1'));
  await offen(page);
  await page.waitForTimeout(3000);
  await page.screenshot({ path: join(shots, 'mac-ohne-netz.png') });
  // The loading page goes away once the level is there. Asking for a new version is the one thing that may fail.
  sag(!(await page.locator('#laden:not(.fertig)').count()), 'Ohne Server: Level 1 geht auf');
  for (const k of klagen.filter((k) => !/dateien\.json|sw\.js|Failed to load resource/.test(k)).slice(0, 5)) sag(false, `Ohne Server: ${k}`);
  klagen.length = 0;

  // Ten versions one after the other. Each opens the game anew, as somebody does who plays once a day.
  const spiel = { version: 2, current: 20, levels: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [i + 1, { solved: true, noHint: i % 2 === 0, par: i % 3 === 0, hints: 0, bestTime: 7.5 + i, bestParts: 3, table: [] }])),
    machines: [{ id: 'm1', name: 'Probe', world: 'labor', parts: [{ part: 'glocke', x: 0.1, y: 0, z: 0.2, yaw: 90 }], saved: 1766800000000 }], sandbox: { world: 'kueche', parts: [] },
    settings: { quality: 'hoch', volume: { musik: 0.1, effekte: 0.2, raum: 0.3, stimme: 0.4 }, motion: 'an', captions: true, aloud: false, follow: false }, seen: ['probe'] };
  const spiel2 = { version: 1, current: 23, levels: { 21: { solved: true, noHint: true, par: false, hints: 0, bestTime: 9, table: [] }, 22: { solved: true, noHint: false, par: true, hints: 2, table: [] } }, seen: ['probe'] };
  await context.addInitScript(([a, b]) => {
    if (!location.protocol.startsWith('http') || localStorage.getItem('mac.probe')) return;
    localStorage.setItem('mac.probe', '1');
    localStorage.setItem('wpd.eingerichtet', '1'); // somebody has entered the house long ago
    localStorage.setItem('was-passiert-dann', a!);
    localStorage.setItem('was-passiert-dann.band2', b!);
  }, [JSON.stringify(spiel), JSON.stringify(spiel2)]);
  const spielstand = (p: Page) => p.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('was-passiert-dann') ?? '{}') as typeof spiel, e = JSON.parse(localStorage.getItem('was-passiert-dann.band2') ?? '{}') as typeof spiel2;
    const kurz = (l: object) => Object.entries(l as Record<string, { solved: boolean; noHint: boolean; par: boolean; bestTime?: number }>).filter(([, r]) => r.solved).map(([n, r]) => [n, r.noHint, r.par, r.bestTime ?? 0].join());
    return JSON.stringify([d.current, kurz(d.levels), d.machines, d.settings, d.seen.includes('probe'), e.current, kurz(e.levels)]);
  });
  const soll = JSON.stringify([20, Object.entries(spiel.levels).map(([n, r]) => [n, r.noHint, r.par, r.bestTime].join()), spiel.machines, spiel.settings, true, 23, ['21,true,false,9', '22,false,true,0']]);

  const neu = resolve('pipeline/cache/ipad/mac-neu');
  rmSync(neu, { recursive: true, force: true });
  cpSync(dist, neu, { recursive: true, mode: constants.COPYFILE_FICLONE });
  // The list of files stands in front of the program (src/app/build.ts); the build has made it shorter.
  const swText = readFileSync(join(neu, 'sw.js'), 'utf8'), programm = swText.slice(swText.indexOf('(function'));
  if (!swText.startsWith('const __DATEIEN__=') || programm.length < 1000) throw new Error('sw.js sieht anders aus als erwartet');
  const seite = readFileSync(join(neu, 'index.html'), 'utf8'), haupt = /assets\/index-[\w-]+\.js/.exec(seite)![0], paket = readFileSync(join(neu, haupt), 'utf8');
  const hauptIn = (n: number) => (n ? `assets/index-probe${n}.js` : haupt);
  let w = structuredClone(v), davor = 0;
  const inhalt = (x: V) => new Set(Object.values(x.dateien).filter((d) => d[2] === 0 || d[2] === satz).map((d) => d[0]));
  /** Puts another version on the server and says what it changes. */
  const liefere = (n: number, agx: 'heil' | 'kaputt' = 'heil'): string[] => {
    const x = structuredClone(w), anders: string[] = [];
    const schreibe = (f: string, b: Buffer, fuer = 0) => {
      writeFileSync(join(neu, f), b);
      x.dateien[f] = [createHash('sha256').update(b).digest('hex').slice(0, 16), b.length, fuer];
      anders.push(f);
    };
    const mehr = (f: string) => schreibe(f, Buffer.concat([readFileSync(join(neu, f)), Buffer.from(' ')]), x.dateien[f]![2]);
    // The program has another name every time, and the old one is gone.
    schreibe(hauptIn(n), Buffer.from(`${paket}\n//${n}`));
    schreibe('index.html', Buffer.from(seite.replace(haupt, hauptIn(n))));
    x.kern = x.kern.map((f) => (f === hauptIn(davor) ? hauptIn(n) : f));
    delete x.dateien[hauptIn(davor)];
    rmSync(join(neu, hauptIn(davor)), { force: true });
    davor = n;
    mehr('audio/plus/stimme/index.json');
    if (n % 3 === 1) mehr('manifest.webmanifest');
    const heil = readFileSync(join(dist, 'textures/agx.bin')), farben = agx === 'heil' ? heil : heil.subarray(1);
    if (!readFileSync(join(neu, 'textures/agx.bin')).equals(farben)) schreibe('textures/agx.bin', farben);
    for (let i = 0; i < 6; i++) schreibe(`audio/plus/stimme/probe-${n}-${i}.webm`, Buffer.from(`Fassung ${n}, Satz ${i}`));
    schreibe(`${geraet === 'tablet' ? 'tablet/' : ''}illustrationen/plus/probe-${n}.avif`, Buffer.from(`Fassung ${n}, Bild`), satz);
    // What the version before had brought along goes again, at least half of it.
    for (let i = 0; i < 3; i++) {
      rmSync(join(neu, `audio/plus/stimme/probe-${n - 1}-${i}.webm`), { force: true });
      delete x.dateien[`audio/plus/stimme/probe-${n - 1}-${i}.webm`];
    }
    x.version = `neueversion${n}`;
    writeFileSync(join(neu, 'sw.js'), `const __DATEIEN__=${JSON.stringify(x)};${programm}`);
    writeFileSync(join(neu, 'dateien.json'), JSON.stringify(x));
    w = x;
    return anders.sort();
  };
  // Playwright never answers if the page reloads at the wrong moment.
  const laeuft = (p: Page) => Promise.race([p.waitForTimeout(4000).then(() => null), p.evaluate(async () => {
    const w = navigator.serviceWorker.controller;
    if (!w) return null;
    return new Promise<string | null>((r) => {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = (e: MessageEvent<{ version: string }>) => r(e.data.version);
      setTimeout(() => r(null), 2000); // it may just be taken over by the next one
      w.postMessage('verzeichnis', [port2]);
    });
  }).catch(() => null)]);
  const bis = async (p: Page, version: string, sekunden: number) => {
    let v = await laeuft(p);
    for (let t = 0; t < sekunden * 2 && v !== version; t++, v = await laeuft(p)) await p.waitForTimeout(500);
    return v;
  };
  /** Started from the home screen. A version that has been waiting since the last time takes over at once: the page reloads. */
  const starte = async (version: string) => {
    const p = await context.newPage();
    p.setDefaultTimeout(180_000);
    p.on('pageerror', (e) => klagen.push(`[Ausnahme] ${e.message.slice(0, 300)}`));
    p.on('response', (r) => { if (r.status() >= 400) klagen.push(`[${r.status()}] ${r.url()}`); });
    await p.goto(adresse());
    const jetzt = await bis(p, version, 30);
    await p.waitForTimeout(1000);
    await offen(p).catch(async () => {
      const wo = await Promise.race([p.waitForTimeout(5000).then(() => 'die Seite antwortet nicht'), p.evaluate(async () => {
        const g = await navigator.serviceWorker.getRegistration();
        return JSON.stringify({ laden: document.querySelector('#laden')?.outerHTML.slice(0, 600), steht: document.readyState, sichtbar: document.visibilityState, wartet: g?.waiting?.state, gilt: g?.active?.state, merkt: { ...sessionStorage },
          offen: performance.getEntriesByType('resource').slice(-6).map((e) => `${e.name.split('/').pop()} ${Math.round(e.startTime)} ${Math.round((e as PerformanceResourceTiming).responseEnd)}`), uhr: Math.round(performance.now()) });
      })]).catch((e: Error) => e.message);
      await p.screenshot({ path: join(shots, 'mac-haengt.png'), timeout: 10_000 }).catch(() => {});
      sag(false, `Das Titelbild kommt nicht (Fassung ${jetzt ?? '?'}, erwartet ${version}): ${wo}`);
    });
    return { p, jetzt };
  };
  await page.goto('about:blank');
  ordner = neu;
  an = true;
  await context.setOffline(false);
  let geholt = 0;
  const N = Number(opt('fassungen', '10')), falsch: string[] = [];
  for (let n = 1; n <= N; n++) {
    const anders = liefere(n), t0 = performance.now();
    anfragen = [];
    const { p, jetzt } = await starte(n === 1 ? v.version : `neueversion${n - 1}`);
    if (jetzt !== (n === 1 ? v.version : `neueversion${n - 1}`)) falsch.push(`Fassung ${n - 1} gilt nicht beim nächsten Start (${jetzt ?? 'keine Antwort'})`);
    // Not waitForFunction: it takes the promise itself for a yes.
    let wartet = false;
    for (let t = 0; t < 240 && !wartet; t++) {
      wartet = await p.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => !!r?.waiting));
      if (!wartet) await p.waitForTimeout(500);
    }
    const kamen = [...new Set(anfragen)].filter((x) => !['sw.js', 'dateien.json'].includes(x)).sort();
    geholt += kamen.length;
    console.log(`       Fassung ${n}: ${kamen.length} Dateien in ${((performance.now() - t0) / 1000).toFixed(0)} s`);
    if (!wartet) falsch.push(`Fassung ${n} wird nicht fertig`);
    if (kamen.join() !== anders.join()) falsch.push(`Fassung ${n}: geholt ${kamen.slice(0, 5).join(', ') || 'nichts'} statt ${anders.slice(0, 5).join(', ')}`);
    if ((await spielstand(p)) !== soll) falsch.push(`Fassung ${n}: Spielstand verändert: ${await spielstand(p)}`);
    await p.close();
  }
  const { p: zuletzt, jetzt } = await starte(`neueversion${N}`);
  if (jetzt !== `neueversion${N}`) falsch.push(`Fassung ${N} gilt nicht beim nächsten Start (${jetzt ?? 'keine Antwort'})`);
  const uebrig = await zuletzt.evaluate(async () => {
    const c = await caches.open((await caches.keys()).find((k) => k.startsWith('wpd'))!);
    return (await c.keys()).map((r) => r.url.split('/__inhalt/')[1]!).filter((h) => h !== 'fertig');
  });
  const gewollt = inhalt(w), zuviel = uebrig.filter((h) => !gewollt.has(h)).length;
  if (zuviel || uebrig.length !== gewollt.size) falsch.push(`${zuviel} alte Dateien liegen noch da, ${gewollt.size - (uebrig.length - zuviel)} fehlen`);
  if ((await spielstand(zuletzt)) !== soll) falsch.push('Spielstand am Ende verändert');
  sag(!falsch.length, `${N} neue Fassungen: ${falsch.join('; ') || `${geholt} Dateien geholt, nur die geänderten; ${uebrig.length} liegen da, keine alte; jede gilt beim nächsten Start von selbst; Spielstand unverändert`}`);
  await zuletzt.screenshot({ path: join(shots, 'mac-neue-version.png') });
  still(klagen, 'Neue Fassungen');

  // A version that does not start. Everything comes from the device, so only the game itself can fetch the next one.
  await zuletzt.goto('about:blank');
  const LAEUFT = 'document.querySelector("#laden")?.matches(".fertig") ?? /Tagebuch/.test(document.body?.innerText)';
  const gut = async (p: Page) => (await laeuft(p)) === `neueversion${N + 2}` && !!(await p.evaluate(LAEUFT));
  liefere(N + 1, 'kaputt');
  const { p: vorher2 } = await starte(`neueversion${N}`);
  for (let t = 0; t < 120 && !(await vorher2.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => !!r?.waiting))); t++) await vorher2.waitForTimeout(500);
  await vorher2.close();
  const kranke = await context.newPage();
  await kranke.goto(adresse());
  const klemmt = await kranke.waitForSelector('#laden.fehler', { timeout: 60_000 }).then(() => laeuft(kranke), () => null);
  sag(klemmt === `neueversion${N + 1}`, `Eine kaputte Fassung startet nicht: ${klemmt}`);
  liefere(N + 2);
  await kranke.reload().catch(() => {}); // or closed and opened again
  let geheilt = false;
  for (let t = 0; t < 120 && !geheilt; t++) if (!(geheilt = await gut(kranke).catch(() => false))) await kranke.waitForTimeout(500);
  await kranke.screenshot({ path: join(shots, 'mac-geheilt.png') });
  sag(geheilt, `Danach holt es sich die nächste Fassung von selbst: ${(await laeuft(kranke)) ?? 'keine Antwort'}`);
  sag((await spielstand(kranke)) === soll, 'Spielstand nach der kaputten Fassung unverändert');
  await kranke.close();

  // index.html is lost, and the one on the server belongs to a newer version: nothing of the game can run.
  const dunkel = await context.newPage();
  await dunkel.goto(`${url}dateien.json`); // a page of the same address without the game
  const weg = await dunkel.evaluate(async (h) => (await caches.open((await caches.keys()).find((k) => k.startsWith('wpd'))!)).delete(new URL(`__inhalt/${h}`, location.href).href), w.dateien['index.html']![0]);
  liefere(N + 3);
  await dunkel.goto(adresse()).catch(() => {});
  const gerettet = await bis(dunkel, `neueversion${N + 3}`, 60);
  const hell = await dunkel.waitForFunction(LAEUFT, undefined, { timeout: 60_000 }).then(() => true, () => false);
  await dunkel.screenshot({ path: join(shots, 'mac-gerettet.png') });
  sag(weg && hell && gerettet === `neueversion${N + 3}` && (await spielstand(dunkel)) === soll, `Startseite verloren, auf dem Server liegt schon die nächste Fassung: ${weg ? (gerettet ?? 'keine Antwort') : 'war gar nicht da'}${hell ? ', läuft' : ', bleibt dunkel'}`);
  await dunkel.close();
  klagen.length = 0;

  // One more, and this time the test run has to fetch it before it measures.
  liefere(N + 4);
  await zuletzt.goto(adresse('&messlauf=neu'));
  await zuletzt.waitForFunction('JSON.parse(localStorage.getItem("wpd.messlauf") ?? "{}").version', undefined, { timeout: 120_000 }).catch(() => {});
  const gemessen = (JSON.parse((await zuletzt.evaluate('localStorage.getItem("wpd.messlauf")')) as string) as { version?: string }).version;
  sag(gemessen === `neueversion${N + 4}`, `Messlauf holt zuerst die neue Version: ${gemessen}`);
  rmSync(neu, { recursive: true, force: true });
  await context.close();
}

await browser.close();
server.close();
console.log(probleme.length ? `\n${probleme.length} Probleme` : '\nAlles in Ordnung');
process.exit(probleme.length ? 1 : 0);
