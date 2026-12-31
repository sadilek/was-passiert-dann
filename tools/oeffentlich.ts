/**
 * Checks the game as a visitor of the public page gets it (docs/VEROEFFENTLICHEN.md), on a computer, in the browser of a
 * tablet and on an Android telephone (for which three.js writes shaders of its own, see src/render/engine-compare.ts): it starts, loads nothing ahead, sends nothing, asks no other server, and every message in the console is a failure.
 *
 *   npx tsx tools/oeffentlich.ts dist      a build, before it is published: Chrome takes a local server for sadilek.github.io
 *   npx tsx tools/oeffentlich.ts --echt    the real page
 *
 * Pictures: .shots/oeffentlich/
 */
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright-core';

const live = process.argv.includes('--echt'), dist = process.argv[2] ?? 'dist', bilder = '.shots/oeffentlich', PORT = 9555;
const SEITE = 'https://sadilek.github.io/was-passiert-dann/';
mkdirSync(bilder, { recursive: true });
const T: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.wasm': 'application/wasm', '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.webm': 'video/webm', '.mp4': 'video/mp4', '.txt': 'text/plain; charset=utf-8' };
function zertifikat(): { key: Buffer; cert: Buffer } {
  const d = mkdtempSync(join(tmpdir(), 'wpd-'));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-keyout', join(d, 'k'), '-out', join(d, 'c'), '-subj', '/CN=sadilek.github.io'], { stdio: 'ignore' });
  const z = { key: readFileSync(join(d, 'k')), cert: readFileSync(join(d, 'c')) };
  rmSync(d, { recursive: true });
  return z;
}
let bytes = 0; const posts: string[] = [], fehlt: string[] = [];
const server = live ? null : createServer(zertifikat(), (q, r) => {
  const p = decodeURIComponent(new URL(q.url!, 'https://x').pathname);
  if (q.method !== 'GET' && q.method !== 'HEAD') { posts.push(`${q.method} ${p}`); return void r.writeHead(405).end(); }
  let f = p.startsWith('/was-passiert-dann/') ? normalize(join(dist, p.slice(19) || 'index.html')) : '';
  if (!f || !existsSync(f) || statSync(f).isDirectory()) { fehlt.push(p); return void r.writeHead(404).end(); }
  const n = statSync(f).size, m = /^bytes=(\d*)-(\d*)$/.exec(q.headers.range ?? ''), h: Record<string, string | number> = { 'content-type': T[extname(f)] ?? 'application/octet-stream', 'cache-control': 'max-age=600', 'accept-ranges': 'bytes' };
  const a = m ? Number(m[1] || 0) : 0, b = m && m[2] ? Number(m[2]) : n - 1;
  bytes += b - a + 1;
  r.writeHead(m ? 206 : 200, { ...h, 'content-length': b - a + 1, ...(m ? { 'content-range': `bytes ${a}-${b}/${n}` } : {}) });
  q.method === 'HEAD' ? r.end() : createReadStream(f, { start: a, end: b }).pipe(r);
});
if (server) await new Promise<void>((ok) => server.listen(PORT, '127.0.0.1', () => ok()));
let schlecht = 0;
const sag = (gut: boolean, t: string) => { if (!gut) schlecht++; console.log(gut ? 'ok      ' : 'SCHLECHT', t); };
for (const art of (process.argv.includes('--nur-rechner') ? ['rechner'] : ['rechner', 'tablet', 'telefon'])) {
  bytes = 0; let netz = 0;
  const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--mute-audio', ...(live ? [] : ['--ignore-certificate-errors', `--host-resolver-rules=MAP sadilek.github.io:443 127.0.0.1:${PORT}`])] });
  const c = await b.newContext({ ignoreHTTPSErrors: !live, viewport: { rechner: { width: 1600, height: 900 }, tablet: { width: 1366, height: 1024 }, telefon: { width: 850, height: 246 } }[art]!, hasTouch: art !== 'rechner', ...(art === 'telefon' ? { screen: { width: 891, height: 411 }, isMobile: true, deviceScaleFactor: 2, userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Mobile Safari/537.36' } : {}), ...(art === 'tablet' ? { userAgent: 'Mozilla/5.0 (iPad; CPU OS 26_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1' } : {}) });
  const p = await c.newPage(), meldungen: string[] = [];
  p.on('console', (m) => ['error', 'warning'].includes(m.type()) && meldungen.push(m.text().slice(0, 300)));
  p.on('pageerror', (e) => meldungen.push(`pageerror ${e.message}`));
  p.on('request', (r) => { if (r.method() === 'POST') posts.push(`POST ${r.url()}`); if (!r.url().startsWith(SEITE) && !/^(data|blob):/.test(r.url())) sag(false, `fremde Adresse ${r.url()}`); });
  p.on('response', async (r) => { netz += Number(r.headers()['content-length'] ?? 0); if (r.status() >= 400) sag(false, `${r.status()} ${r.url()}`); });
  const t0 = Date.now();
  await p.goto(SEITE);
  await p.waitForFunction(() => document.querySelector('#laden.bereit') || !document.querySelector('#laden'), undefined, { timeout: 180_000 });
  sag(true, `${art}: geladen nach ${((Date.now() - t0) / 1000).toFixed(1)} s, ${(bytes / 1e6 || netz / 1e6).toFixed(0)} MB`);
  await p.screenshot({ path: join(bilder, `${art}-1-start.png`) });
  if (await p.locator('#laden.bereit button').count()) await p.locator('#laden.bereit button').first().click();
  if (art === 'telefon') {
    // Playwright's own questions count as a gesture, so the film may have begun by itself. Any tap will do, also on the film.
    await p.touchscreen.tap(200, 120);
    sag(await p.waitForFunction(() => document.fullscreenElement, undefined, { timeout: 5000 }).then(() => true, () => false), 'telefon: füllt nach dem ersten Tippen den Bildschirm');
  }
  await p.waitForTimeout(2500);
  await p.screenshot({ path: join(bilder, `${art}-2-film.png`) });
  await p.keyboard.press('Escape'); await p.waitForTimeout(4000);
  const skip = p.getByRole('button', { name: /überspringen/i }); if (await skip.count()) await skip.first().click().catch(() => {});
  await p.waitForTimeout(3000);
  await p.screenshot({ path: join(bilder, `${art}-3-titel.png`) });
  await p.waitForTimeout(25_000);
  sag((bytes || netz) < 260e6, `${art}: nach einer halben Minute auf dem Titelbild ${((bytes || netz) / 1e6).toFixed(0)} MB, kein Vorausladen`);
  await p.getByRole('button', { name: /^Einstellungen/ }).first().click();
  await p.waitForTimeout(1500);
  await p.screenshot({ path: join(bilder, `${art}-4-einstellungen.png`) });
  sag(await p.getByRole('link', { name: 'Quelltext' }).count() === 1 && await p.getByRole('link', { name: 'Lizenzen' }).count() === 1, `${art}: Verweise da`);
  sag(await p.getByRole('button', { name: 'Gerät messen' }).count() === 0, `${art}: „Gerät messen“ fehlt`);
  const liz = await p.evaluate(async () => { const a = [...document.querySelectorAll('a')].find((x) => x.textContent === 'Lizenzen')!; const r = await fetch((a as HTMLAnchorElement).href); return [r.status, (await r.text()).length]; });
  sag(liz[0] === 200 && liz[1]! > 10_000, `${art}: Lizenzen ${liz}`);
  const p2 = await c.newPage(); p2.on('pageerror', (e) => meldungen.push(`pageerror ${e.message}`)); p2.on('console', (m) => m.type() === 'error' && meldungen.push(m.text().slice(0, 300)));
  // Leaving, the game frees its graphics memory, and three.js complains about a clock that it was just reading.
  p.removeAllListeners('console');
  await p.close();
  await p2.goto(`${SEITE}?level=14&alle=1`);
  await p2.waitForFunction(() => !document.querySelector('#laden') || document.querySelector('#laden.fertig'), undefined, { timeout: 180_000 });
  await p2.waitForTimeout(4000);
  await p2.screenshot({ path: join(bilder, `${art}-5-level14.png`) });
  const reg = await p2.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return [r?.scope, !!r?.active, Object.keys(localStorage)]; });
  sag(reg[0] === SEITE && reg[1] === true, `${art}: Service Worker ${JSON.stringify(reg)}`);
  // The service worker is there by now, and it must leave the README's video alone.
  const p3 = await c.newPage();
  await p3.goto(`${SEITE}video/was-passiert-dann.mp4`).catch((e: Error) => meldungen.push(e.message.split('\n')[0]!));
  const film = await p3.waitForFunction(() => { const v = document.querySelector('video'); return v && v.readyState > 1 && v.currentTime > 0.5 && [v.videoWidth, v.videoHeight, Math.round(v.duration)]; }, undefined, { timeout: 30_000 }).then((h) => h.jsonValue(), () => null);
  await p3.screenshot({ path: join(bilder, `${art}-6-video.png`) });
  sag(film !== null, `${art}: Video der README läuft ${film}`);
  sag(!meldungen.length, `${art}: Konsole ${JSON.stringify([...new Set(meldungen)])}`);
  await b.close();
}
sag(!posts.length, `nichts gesendet ${posts}`); if (server) sag(!fehlt.length, `nichts fehlt ${[...new Set(fehlt)]}`);
server?.close(); console.log(schlecht ? `${schlecht} schlecht` : 'Alles in Ordnung'); process.exit(schlecht ? 1 : 0);
