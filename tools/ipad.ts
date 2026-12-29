/**
 * The built game in the iOS simulator, with real touches (docs/IPAD.md, „Prüfen“).
 *
 *   npm run ipad                          builds, creates its own devices, runs the whole check, pictures in .shots/ipad/
 *   npm run ipad -- --dist <ordner>       takes an existing build made by this tool instead of building
 *   npm run ipad -- --geraet duo|ipad     only one of the devices
 *   npm run ipad -- --offen               stays open and carries out commands: curl 127.0.0.1:4599/befehl -d '{"was":"js","code":"1+1"}'
 *   npm run ipad -- --behalten            does not delete the devices afterwards
 *
 * The game is served below /was-passiert-dann/ as on GitHub Pages. A small script in the page takes JavaScript from this
 * tool; touches come from an XCTest runner (tools/ipad/Treiber.swift). Existing simulators are never touched.
 */
import { execFile, spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { build } from 'vite';

const run = promisify(execFile);
const args = process.argv.slice(2);
const opt = (k: string, d = '') => (args.includes(`--${k}`) ? (args[args.indexOf(`--${k}`) + 1] ?? d) : d);
const has = (k: string) => args.includes(`--${k}`);
const SPIEL = 4598, STEUER = 4599, PFAD = '/was-passiert-dann/';
const URL0 = `http://127.0.0.1:${SPIEL}${PFAD}`;
const AUS = resolve(opt('out', '.shots/ipad'));
const DIST = resolve(opt('dist', 'pipeline/cache/ipad/dist'));
mkdirSync(AUS, { recursive: true });

/** The only runtime with current WebKit on this Mac knows just one device; iPads exist with iOS 18 only (docs/IPAD.md). */
const GERAETE = {
  duo: { name: 'wpd-duo', typ: 'iPhone Duo', runtime: 'com.apple.CoreSimulator.SimRuntime.iOS-27-1' },
  ipad: { name: 'wpd-ipad', typ: 'com.apple.CoreSimulator.SimDeviceType.iPad-Pro--12-9-inch---3rd-generation-', runtime: 'com.apple.CoreSimulator.SimRuntime.iOS-18-5' },
};
type Name = keyof typeof GERAETE;
const simctl = async (...a: string[]) => (await run('xcrun', ['simctl', ...a], { maxBuffer: 1 << 26 })).stdout.trim();

// ------------------------------------------------------------------------------------------------------------- servers

const TYPEN: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.webm': 'audio/webm' };
const anfragen: string[] = [];
let spiel: Server | null = null;

function liefere(q: IncomingMessage, r: ServerResponse): void {
  const path = decodeURIComponent(new URL(q.url!, URL0).pathname);
  let file = path.startsWith(PFAD) ? join(DIST, path.slice(PFAD.length) || 'index.html') : '';
  if (file && !file.startsWith(DIST)) file = '';
  anfragen.push(`${q.method} ${path}`);
  if (!file || !existsSync(file) || statSync(file).isDirectory()) return void r.writeHead(404, { 'content-type': 'text/html' }).end('404');
  const { size } = statSync(file), type = TYPEN[extname(file)] ?? 'application/octet-stream';
  const head = { 'content-type': type, 'cache-control': 'max-age=600', 'accept-ranges': 'bytes' };
  const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range ?? '');
  if (m) {
    const [a, b] = [Number(m[1]), m[2] ? Number(m[2]) : size - 1];
    r.writeHead(206, { ...head, 'content-range': `bytes ${a}-${b}/${size}`, 'content-length': b - a + 1 });
    createReadStream(file, { start: a, end: b }).pipe(r);
  } else {
    r.writeHead(200, { ...head, 'content-length': size });
    if (q.method === 'HEAD') r.end();
    else createReadStream(file).pipe(r);
  }
}
async function spielAn(): Promise<void> {
  if (spiel) return;
  spiel = createServer(liefere);
  await new Promise<void>((d) => spiel!.listen(SPIEL, '127.0.0.1', d));
}
/** Aeroplane mode: nobody answers any more. */
async function spielAus(): Promise<void> {
  const s = spiel;
  spiel = null;
  s?.closeAllConnections();
  await new Promise((d) => (s ? s.close(d) : d(0)));
}

interface Auftrag { was: string; [k: string]: unknown }
/** Two that carry out commands: the page and the XCTest runner. Each asks for the next one and reports back. */
class Gegenstelle {
  private queue: { a: Auftrag; done(v: unknown): void; fail(e: Error): void }[] = [];
  private now: (typeof this.queue)[number] | null = null;
  gesehen = 0;
  bitte(a: Auftrag, sekunden = 60): Promise<unknown> {
    return new Promise((done, fail) => {
      const job = { a, done, fail };
      this.queue.push(job);
      setTimeout(() => {
        this.queue = this.queue.filter((x) => x !== job);
        fail(new Error(`keine Antwort auf ${JSON.stringify(a).slice(0, 120)}`));
      }, sekunden * 1000);
    });
  }
  naechster(): Auftrag | null {
    this.gesehen = Date.now();
    this.now = this.queue.shift() ?? null;
    return this.now?.a ?? null;
  }
  antwort({ ok, wert }: { ok: boolean; wert: unknown }): void {
    if (ok) this.now?.done(wert);
    else this.now?.fail(new Error(String(wert)));
  }
}
const seite = new Gegenstelle(), finger = new Gegenstelle();
const meldungen: string[] = [];

const steuer = createServer((q, r) => {
  let body = '';
  q.on('data', (d) => (body += d));
  q.on('end', async () => {
    const send = (v: unknown) => r.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }).end(JSON.stringify(v));
    try {
      switch (q.url) {
        case '/naechster': return send(finger.naechster() ?? {});
        case '/antwort': return send((finger.antwort(JSON.parse(body)), {}));
        case '/seite/naechster': return send(seite.naechster() ?? {});
        case '/seite/antwort': return send((seite.antwort(JSON.parse(body)), {}));
        case '/seite/meldung': meldungen.push(body); console.log('[seite]', body.slice(0, 500)); return send({});
        case '/befehl': return send(await befehl(JSON.parse(body) as Auftrag));
        default: return send({});
      }
    } catch (e) {
      send({ fehler: (e as Error).message });
    }
  });
});

// No simulator has WebGPU, and iPads with iOS 18 do not even know the name. An empty one makes the game draw with WebGL.
const SONDE = `(() => {
  if (!navigator.gpu) Object.defineProperty(navigator, 'gpu', { value: { requestAdapter: async () => null, getPreferredCanvasFormat: () => 'bgra8unorm' } });
  const S = 'http://127.0.0.1:${STEUER}/seite/';
  const post = (w, v) => fetch(S + w, { method: 'POST', body: typeof v === 'string' ? v : JSON.stringify(v) }).catch(() => {});
  for (const k of ['error', 'warn', 'info']) { const o = console[k]; console[k] = (...a) => { post('meldung', k + ': ' + a.map((x) => x?.stack ? x.message + ' ' + x.stack : String(x)).join(' ')); o(...a); }; }
  addEventListener('error', (e) => post('meldung', 'Fehler: ' + e.message + ' ' + e.filename + ':' + e.lineno));
  addEventListener('unhandledrejection', (e) => post('meldung', 'Fehler: ' + (e.reason?.stack ?? e.reason)));
  (async () => { for (;;) { try { const c = await (await fetch(S + 'naechster')).json();
    if (c.was) { let r; try { r = { ok: true, wert: (await (0, eval)('(async () => (' + c.code + '))()')) ?? null }; } catch (e) { r = { ok: false, wert: String(e) }; } await post('antwort', r); continue; } } catch {}
    await new Promise((d) => setTimeout(d, 250)); } })();
})()`;

// ------------------------------------------------------------------------------------------------------------- devices

let geraet: { id: string; name: Name } | null = null;
let treiber: ChildProcess | null = null;
const eigene = new Set<string>();

async function oeffne(name: Name): Promise<void> {
  const g = GERAETE[name];
  const list = JSON.parse(await simctl('list', 'devices', '-j')) as { devices: Record<string, { name: string; udid: string }[]> };
  const id = Object.values(list.devices).flat().find((d) => d.name === g.name)?.udid ?? (await simctl('create', g.name, g.typ, g.runtime));
  eigene.add(id);
  // Always like new: a service worker of the last run would serve the last build.
  await simctl('shutdown', id).catch(() => {});
  await simctl('erase', id);
  await simctl('boot', id).catch(() => {});
  await simctl('bootstatus', id);
  geraet = { id, name };
  const dd = resolve('pipeline/cache/ipad/xcode');
  await run('xcodebuild', ['build-for-testing', '-project', 'tools/ipad/Treiber.xcodeproj', '-scheme', 'Treiber', '-destination', `id=${id}`, '-derivedDataPath', dd, 'CODE_SIGNING_ALLOWED=NO'], { maxBuffer: 1 << 27 });
  treiber = spawn('xcodebuild', ['test-without-building', '-project', 'tools/ipad/Treiber.xcodeproj', '-scheme', 'Treiber', '-destination', `id=${id}`, '-derivedDataPath', dd, 'CODE_SIGNING_ALLOWED=NO'], { stdio: 'ignore' });
  finger.gesehen = 0;
  for (let i = 0; i < 900 && !finger.gesehen; i++) await pause(1); // minutes when the machine is busy
  if (!finger.gesehen) throw new Error('Der Treiber meldet sich nicht');
}
async function schliesse(): Promise<void> {
  if (!geraet) return;
  await finger.bitte({ was: 'ende' }, 2).catch(() => {});
  treiber?.kill();
  await simctl('shutdown', geraet.id).catch(() => {});
  geraet = null;
}

const pause = (s: number) => new Promise((r) => setTimeout(r, s * 1000));
const js = <T = unknown>(code: string, sekunden = 60) => seite.bitte({ was: 'js', code }, sekunden) as Promise<T>;
async function bild(name: string): Promise<string> {
  const f = join(AUS, `${name}.png`);
  await simctl('io', geraet!.id, 'screenshot', f);
  return f;
}
async function adresse(url: string): Promise<void> {
  // In the same tab if the game is open: `openurl` makes a new one, and the old one would go on taking commands.
  if (Date.now() - seite.gesehen < 5000 && (await js<number>(`(setTimeout(() => location.assign(${JSON.stringify(url)}), 50), 1)`, 10).catch(() => 0))) return void (await pause(1));
  await simctl('openurl', geraet!.id, url);
}
async function warte(code: string, sekunden: number, was: string): Promise<void> {
  const ende = Date.now() + sekunden * 1000;
  while (Date.now() < ende) {
    if (await js<boolean>(`!!(${code})`, 10).catch(() => false)) return;
    await pause(0.5);
  }
  throw new Error(`${was}: nicht innerhalb von ${sekunden} s`);
}

async function befehl(c: Auftrag): Promise<unknown> {
  switch (c.was) {
    case 'js': return await js(String(c['code']), Number(c['sekunden'] ?? 60));
    case 'bild': return await bild(String(c['name'] ?? 'bild'));
    case 'url': return await adresse(String(c['url'] ?? URL0));
    case 'aus': return await spielAus();
    case 'an': return await spielAn();
    case 'anfragen': return anfragen.splice(0);
    case 'geraet': await schliesse(); return await oeffne(c['name'] as Name);
    case 'bauen': return await baue();
    case 'schluss': return void schluss();
    default: return await finger.bitte(c);
  }
}
async function schluss(code = 0): Promise<void> {
  await schliesse();
  if (!has('behalten')) for (const id of eigene) await simctl('delete', id).catch(() => {});
  process.exit(code);
}

async function baue(): Promise<void> {
  await build({ logLevel: 'warn', build: { outDir: DIST, emptyOutDir: true },
    plugins: [{ name: 'sonde', transformIndexHtml: () => [{ tag: 'script', children: SONDE, injectTo: 'head-prepend' }] }] });
}

for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => void schluss(1));
await new Promise<void>((d) => steuer.listen(STEUER, '127.0.0.1', d));
if (!opt('dist')) await baue();
await spielAn();
if (has('offen')) {
  await oeffne((opt('geraet') || 'duo') as Name);
  console.log(`bereit: ${URL0}, Befehle an http://127.0.0.1:${STEUER}/befehl`);
} else await (await import('./ipad/pruefung.ts')).pruefung({ js, bild, adresse, warte, pause, finger: (a) => finger.bitte(a), oeffne, schliesse, schluss, spielAn, spielAus, anfragen, meldungen, URL0, nur: opt('geraet') as Name | '' });
