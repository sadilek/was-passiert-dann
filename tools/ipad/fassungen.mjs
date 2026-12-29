/**
 * Many versions one after the other in Chrome without any remote control: each page reports to the server by itself and opens
 * the next one. Every version has another main program. A debugger changes how service workers take over, so this finds what
 * tools/ipad/mac.ts cannot, above all while the machine is busy. Fails if a start hangs for two minutes or an old program goes on.
 *
 *   node tools/ipad/fassungen.mjs pipeline/cache/ipad/mac 60
 *   --von dist-heimnetz/spiel    each time the change from this build to the new one, on a device that has it completely;
 *                                the browser is closed in between, like the app on the tablet
 *   --spur <datei>               also notes what the page and the service worker wait for, all of it in this file
 *   --post                       the pages report through the service worker as well: more work for it at the worst moment
 *   --stellvertreter             small files under the names of old programs, as tools/heimnetz.ts leaves them; --von always does
 *   --zwischenlager              programs come with the header of tools/heimnetz.ts, so the browser may keep old ones itself
 *   --taub                       every worker leaves the first request for its main program open for 90 s and answers no message for
 *                                half a minute. Longer would only show that Chrome does not replace a worker with an open request.
 *
 * A saved game of both notebooks lies on the device and must still be the same after every start.
 * The pages report over a WebSocket: everything else goes through the service worker, and one that is stuck would swallow it.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants, cpSync, createReadStream, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { STELLVERTRETER } from '../../src/app/stellvertreter.ts';
import { stellvertreter } from './stellvertreter.ts';

const a = process.argv.slice(2), opt = (k) => (a.includes(`--${k}`) ? a[a.indexOf(`--${k}`) + 1] : undefined);
const dist = resolve(a[0]), N = Number(a[1] ?? 50), von = opt('von') && resolve(opt('von')), SPUR = opt('spur'), POST = a.includes('--post'), LAGERT = a.includes('--zwischenlager'), TAUB = a.includes('--taub'), KLEINE = !!von || a.includes('--stellvertreter');
const HAENGT = 120_000;
const arbeit = mkdtempSync(join(tmpdir(), 'wpd-fassungen-'));
const spiel = JSON.stringify({ version: 2, current: 20, levels: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [i + 1, { solved: true, noHint: i % 2 === 0, par: i % 3 === 0, hints: 0, bestTime: 7.5 + i, bestParts: 3, table: [] }])),
  machines: [{ id: 'm1', name: 'Probe', world: 'labor', parts: [{ part: 'glocke', x: 0.1, y: 0, z: 0.2, yaw: 90 }], saved: 1766800000000 }], sandbox: { world: 'kueche', parts: [] },
  settings: { quality: 'hoch', volume: { musik: 0.1, effekte: 0.2, raum: 0.3, stimme: 0.4 }, motion: 'an', captions: true, aloud: false, follow: false }, seen: ['probe'] });
const spiel2 = JSON.stringify({ version: 1, current: 23, levels: { 21: { solved: true, noHint: true, par: false, hints: 0, bestTime: 9, table: [] }, 22: { solved: true, noHint: false, par: true, hints: 2, table: [] } }, seen: ['probe'] });
const klon = (x, y) => cpSync(x, y, { recursive: true, mode: constants.COPYFILE_FICLONE });

/** Runs in the page before everything else. */
function probe(V, spur, post, spiel, spiel2) {
  const s = (ms) => new Promise((r) => setTimeout(r, ms)), schlange = [], offen = new Map(), id = Math.random().toString(36).slice(2, 6);
  const ws = new WebSocket(`ws://${location.host}/spur`);
  const sag = (o) => { const t = JSON.stringify({ v: V, seite: id, ms: Math.round(performance.now()), ...o }); ws.readyState === 1 ? ws.send(t) : schlange.push(t); if (post) return fetch('nichts', { method: 'POST', body: t }); };
  ws.onopen = () => { for (const t of schlange.splice(0)) ws.send(t); };
  const weiter = new Promise((r) => { ws.onmessage = r; });
  const sw = navigator.serviceWorker, wie = performance.getEntriesByType('navigation')[0]?.type, frist = (p, ms) => Promise.race([p, s(ms).then(() => 'keine Antwort')]);
  if (wie === 'navigate') sessionStorage.clear();
  if (!localStorage.getItem('probe.spiel')) for (const [k, t] of [['was-passiert-dann', spiel], ['was-passiert-dann.band2', spiel2], ['probe.spiel', '1']]) localStorage.setItem(k, t);
  /** What the player would miss. */
  const stand = () => {
    const [d, e] = ['', '.band2'].map((x) => JSON.parse(localStorage.getItem(`was-passiert-dann${x}`) ?? '{}')), kurz = (l) => Object.entries(l ?? {}).filter(([, r]) => r.solved).map(([n, r]) => [n, r.noHint, r.par, r.bestTime ?? 0].join());
    return JSON.stringify([d.current, kurz(d.levels), d.machines, d.settings, d.seen?.includes('probe'), e.current, kurz(e.levels)]);
  };
  sag({ da: wie, steuert: sw.controller?.state, merkt: { ...sessionStorage } });
  addEventListener('error', (e) => sag(e.message ? { fehler: e.message } : { fehlt: String(e.target?.src ?? e.target?.href).split('/').pop() }), true);
  addEventListener('unhandledrejection', (e) => sag({ fehler: String(e.reason?.message ?? e.reason) }));
  addEventListener('pagehide', () => sag({ geht: 1 }));
  sw.addEventListener('controllerchange', () => sag({ wechsel: sw.controller?.state }));
  if (spur) {
    let nr = 0;
    const merke = (was, p) => { const i = ++nr, t = performance.now(); offen.set(i, [was, t]); const f = (x) => { offen.delete(i); const d = performance.now() - t; if (d > 500) sag({ langsam: was, dauer: Math.round(d) }); return x; }; p.then(f, f); return p; };
    const huelle = (o, k, name) => { const alt = o[k]; o[k] = function (...x) { return merke(`${name}.${k} ${typeof x[0] === 'string' ? x[0].split('/').pop() : x[0]?.url?.split('/').pop() ?? ''}`, alt.apply(this, x)); }; };
    huelle(ServiceWorkerContainer.prototype, 'getRegistration', 'sw'); huelle(ServiceWorkerContainer.prototype, 'register', 'sw'); huelle(ServiceWorkerRegistration.prototype, 'update', 'reg');
    huelle(CacheStorage.prototype, 'open', 'caches'); huelle(Cache.prototype, 'match', 'cache'); huelle(Cache.prototype, 'keys', 'cache'); huelle(Cache.prototype, 'put', 'cache'); huelle(window, 'fetch', 'fenster');
    const pm = ServiceWorker.prototype.postMessage;
    ServiceWorker.prototype.postMessage = function (m, x) { sag({ anWorker: m, stand: this.state }); return pm.call(this, m, x); };
    const reload = Location.prototype.reload; // cannot be replaced in every browser
    void reload;
  }
  const fertig = () => { const l = document.querySelector('#laden'); return l ? l.matches('.fertig, .bereit, .fehler') : document.readyState !== 'loading'; };
  void (async () => {
    const reg = await sw.getRegistration();
    sag({ start: 1, gilt: reg?.active?.state, wartet: reg?.waiting?.state, holt: reg?.installing?.state });
  })();
  void (async () => {
    for (let t = 5; !fertig(); t += 5) {
      await s(5000);
      if (fertig()) break;
      const reg = await frist(sw.getRegistration(), 1000);
      sag({ stand: t, gilt: reg?.active?.state ?? reg, wartet: reg?.waiting?.state, holt: reg?.installing?.state, steuert: sw.controller?.state, seite: document.readyState, laden: document.querySelector('#laden')?.className, wort: document.querySelector('.schritt')?.textContent,
        geladen: performance.getEntriesByType('resource').length, zuletzt: performance.getEntriesByType('resource').slice(-3).map((e) => `${e.name.split('/').pop()}@${Math.round(e.responseEnd)}`), offen: [...offen.values()].map(([w, x]) => `${w} seit ${Math.round(performance.now() - x)}`) });
    }
  })();
  void (async () => {
    while (!fertig()) await s(50);
    if (document.querySelector('#laden.fehler')) return sag({ fehler: 'klemmt' });
    const titel = Math.round(performance.now());
    sag({ titel });
    document.querySelector('#laden.bereit button')?.click();
    const voll = () => localStorage.getItem('probe.voll');
    if (voll()) while (!(await sw.getRegistration())?.waiting) await s(50);
    else while (!(await caches.open((await caches.keys()).find((k) => k.startsWith('wpd')) ?? 'x').then((c) => c.keys())).some((r) => r.url.endsWith('/fertig'))) await s(200);
    // Does the program fit the files? If not, the game has to notice by itself and load again.
    const ich = document.querySelector('script[type=module][src]').src.replace(new URL('.', location.href).href, '');
    const passt = () => frist(sw.getRegistration().then((reg) => new Promise((r) => { const { port1, port2 } = new MessageChannel(); port1.onmessage = (e) => r(!!e.data.dateien[ich]); reg.active.postMessage('verzeichnis', [port2]); })), 5000);
    // The version before these safeguards does not: it plays this once with the files of the new one.
    let gemischt = false;
    for (let i = 0; !gemischt && !(await passt()); i++) { if (i > 50 && V[0] !== 'a') return sag({ fehler: 'altes Programm läuft weiter' }); gemischt = i > 50; await s(100); }
    localStorage.setItem('probe.voll', '1');
    await sag({ fertig: V, titel, gemischt, spielstand: stand() });
    await weiter;
    open(location.href); close();
  })();
}

/** In front of sw.js: notes every event that is open for long, and everything it does while it takes over. */
function probeWorker(V) {
  const alt = self.addEventListener.bind(self), offen = new Map(), holen = self.fetch.bind(self), id = Math.random().toString(36).slice(2, 6);
  let nr = 0;
  const sag = (o) => void holen('spur', { method: 'POST', body: JSON.stringify({ worker: V, wid: id, ...o }) }).catch(() => {});
  sag({ lebt: 1 });
  const zaehl = { delete: [0, 0], keys: [0, 0], match: [0, 0], put: [0, 0] };
  for (const k of Object.keys(zaehl)) { const f = Cache.prototype[k]; Cache.prototype[k] = function (...x) { zaehl[k][0]++; const p = f.apply(this, x), e = () => { zaehl[k][1]++; }; p.then(e, e); return p; }; }
  self.addEventListener = (typ, f) => alt(typ, (e) => {
    const i = ++nr, t = Date.now(), was = `${typ}${i} ${typ === 'fetch' ? `${e.request.mode} ${e.request.url.split('/').pop().slice(0, 40)}` : typ === 'message' ? e.data : ''}`, wichtig = typ !== 'fetch' || e.request.mode === 'navigate' || /index-/.test(e.request.url);
    const auf = (p) => { offen.set(`${was}#${offen.size}`, t); const k = [...offen.keys()].at(-1), zu = () => { offen.delete(k); if (wichtig) sag({ zu: was, dauer: Date.now() - t }); }; Promise.resolve(p).then(zu, zu); return p; };
    if (e.waitUntil) { const w = e.waitUntil.bind(e); e.waitUntil = (p) => w(auf(p)); }
    if (e.respondWith) { const r = e.respondWith.bind(e); e.respondWith = (p) => r(auf(p)); }
    if (wichtig) sag({ auf: was, gilt: self.registration.active?.state, wartet: self.registration.waiting?.state });
    f(e);
  });
  setInterval(() => { const lang = [...offen].filter(([, t]) => Date.now() - t > 2000); if (lang.length) sag({ lange: lang.slice(0, 8).map(([k, t]) => `${k} ${Date.now() - t}`), zahl: lang.length, speicher: zaehl }); }, 3000);
}

/** In front of sw.js: the worst worker there can be. */
function taub() {
  const t = Date.now();
  let erste = true;
  self.addEventListener('message', (e) => { if (e.data === 'verzeichnis' && Date.now() - t < 30000) e.stopImmediatePropagation(); });
  self.addEventListener('fetch', (e) => { if (!/assets\/index-[^/]+\.js$/.test(e.request.url) || !erste) return; erste = false; e.stopImmediatePropagation(); e.respondWith(new Promise((_, nein) => setTimeout(nein, 90000))); });
}

/** A copy of a build that can be changed into version after version. */
function lager(quelle, ordner, name) {
  klon(quelle, ordner);
  const lies = (f) => readFileSync(join(quelle, f), 'utf8'), sw = lies('sw.js'), programm = sw.slice(sw.indexOf('(function')), html = lies('index.html'), haupt = /assets\/(index-[\w-]+\.js)/.exec(html)[1];
  const v = JSON.parse(lies('dateien.json'));
  let davor = haupt;
  return (k) => {
    const setz = (f, b, fuer = 0) => { writeFileSync(join(ordner, f), b); v.dateien[f] = [createHash('sha256').update(b).digest('hex').slice(0, 16), b.length, fuer]; };
    const V = `${name}${k}`, paket = `index-probe${V}.js`;
    setz('index.html', Buffer.from(html.replace(haupt, paket).replace('<head>', `<head><script>(${probe})(${JSON.stringify(V)}, ${!!SPUR}, ${POST}, ${JSON.stringify(spiel)}, ${JSON.stringify(spiel2)})</script>`)));
    for (let i = 0; i < 6; i++) { setz(`audio/plus/stimme/probe-${V}-${i}.webm`, Buffer.from(`${V} ${i}`)); delete v.dateien[`audio/plus/stimme/probe-${name}${k - 1}-${i}.webm`]; }
    // Another program every time: the old one is gone.
    rmSync(join(ordner, 'assets', davor), { force: true });
    if (KLEINE) writeFileSync(join(ordner, 'assets', davor), STELLVERTRETER);
    delete v.dateien[`assets/${davor}`];
    setz(`assets/${paket}`, Buffer.concat([readFileSync(join(quelle, 'assets', haupt)), Buffer.from(`\n//${V}`)]));
    v.kern = v.kern.map((f) => (f === `assets/${davor}` ? `assets/${paket}` : f));
    davor = paket;
    v.version = `fassung${V}`;
    writeFileSync(join(ordner, 'sw.js'), `const __DATEIEN__=${JSON.stringify(v)};${SPUR ? `(${probeWorker})(${JSON.stringify(V)});` : ''}${TAUB ? `(${taub})();` : ''}${programm}`);
    writeFileSync(join(ordner, 'dateien.json'), JSON.stringify(v));
  };
}

// ------------------------------------------------------------------------------------------------------------- server

const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.woff2': 'font/woff2', '.webm': 'video/webm', '.mp4': 'video/mp4' };
let ordner = '', hoer = () => {};
const spur = [], uhr = () => ((performance.now() / 1000).toFixed(2)).padStart(8);
const server = createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).slice(1) || 'index.html', file = join(ordner, rel);
  if (req.method === 'POST') {
    let b = '';
    req.on('data', (d) => (b += d));
    req.on('end', () => { if (rel === 'spur') spur.push(`${uhr()} ${b}`); res.writeHead(200, { 'content-type': T['.json'] }).end('{}'); });
    return;
  }
  if (/index|sw\.js|dateien/.test(rel)) spur.push(`${uhr()}     Server: ${rel}`);
  if (!existsSync(file) || !statSync(file).isFile()) return void res.writeHead(404).end();
  const { size } = statSync(file), immer = LAGERT && rel.startsWith('assets/') && size !== Buffer.byteLength(STELLVERTRETER);
  res.writeHead(200, { 'content-type': T[extname(file)] ?? 'application/octet-stream', 'content-length': size, 'cache-control': immer ? 'public, max-age=31536000, immutable' : 'no-cache' });
  createReadStream(file).pipe(res);
});
// Just enough of a WebSocket: short text messages, never in pieces.
server.on('upgrade', (req, socket) => {
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')}\r\n\r\n`);
  let rest = Buffer.alloc(0);
  const antworte = (t) => { const b = Buffer.from(t); socket.write(Buffer.concat([Buffer.from([0x81, b.length]), b])); };
  socket.on('error', () => {});
  socket.on('data', (d) => {
    rest = Buffer.concat([rest, d]);
    while (rest.length >= 6) {
      let len = rest[1] & 127, at = 2;
      if (len === 126) { len = rest.readUInt16BE(2); at = 4; } else if (len === 127) { len = Number(rest.readBigUInt64BE(2)); at = 10; }
      if (rest.length < at + 4 + len) return;
      const maske = rest.subarray(at, at + 4), text = Buffer.from(rest.subarray(at + 4, at + 4 + len)).map((x, i) => x ^ maske[i % 4]).toString(), art = rest[0] & 15;
      rest = rest.subarray(at + 4 + len);
      if (art === 8) return void socket.end();
      if (art !== 1) continue;
      spur.push(`${uhr()} ${text}`);
      hoer(JSON.parse(text), antworte);
    }
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const adresse = `http://127.0.0.1:${server.address().port}/?geraet=tablet`;

const chrome = (profil) => spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', `--user-data-dir=${profil}`, '--no-first-run', '--no-default-browser-check', '--mute-audio', '--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--disable-popup-blocking', '--window-size=1366,1024', adresse], { stdio: 'ignore' });
let browser = null;
const zu = async () => {
  if (!browser || browser.exitCode !== null) return;
  const weg = new Promise((r) => browser.once('exit', r));
  browser.kill();
  await weg;
};

// -------------------------------------------------------------------------------------------------------------- runs

const zeiten = [], fehler = [], fehlt = [], neuGeladen = { 'wpd.wecker': 0, 'wpd.stellvertreter': 0, 'wpd.nachgeladen': 0 };
const kurz = (d, e) => { const k = (l) => Object.entries(l).map(([n, r]) => [n, r.noHint, r.par, r.bestTime ?? 0].join()); return JSON.stringify([d.current, k(d.levels), d.machines, d.settings, true, e.current, k(e.levels)]); };
const SOLL = kurz(JSON.parse(spiel), JSON.parse(spiel2)), rang = (V) => (V[0] === 'a' ? -1 : Number(V.slice(1)));
/** The newest version on the server, and how often a start still ran the version before although the new one was ready. */
let oben = -1, spaeter = 0, gemischt = 0, liefere;
const naechste = () => liefere(++oben);
/** Waits until a page of this version or a later one is through. `null`: it hangs. */
const bis = (V) => new Promise((done) => {
  let zuletzt = performance.now();
  const start = zuletzt, takt = setInterval(() => { if (performance.now() - zuletzt > HAENGT) { clearInterval(takt); done(null); } }, 1000);
  hoer = (m, antworte) => {
    if (m.da || m.titel || m.fertig) zuletzt = performance.now();
    if (m.da === 'reload') for (const k of Object.keys(neuGeladen)) if (m.merkt?.[k]) neuGeladen[k]++;
    if (m.fehlt) fehlt.push(`${m.v}: ${m.fehlt}`);
    if (m.fehler) { fehler.push(`${m.v}, erwartet ${V}: ${m.fehler}`); console.log(`Fehler bei ${m.v}: ${m.fehler}`); }
    // Every page waits for one more version. The start before may have skipped one.
    if (m.da && rang(m.v) > 0 && rang(m.v) >= oben) naechste();
    if (m.fertig === undefined) return;
    if (m.spielstand !== SOLL) { fehler.push(`${m.v}: Spielstand anders`); console.log(`Spielstand anders bei ${m.v}: ${m.spielstand}`); }
    if (rang(m.fertig) < rang(V)) return m.gemischt ? gemischt++ : spaeter++, antworte('weiter');
    clearInterval(takt);
    done({ dauer: performance.now() - start, antworte, nr: rang(m.fertig) });
  };
});
const ende = async (wie) => {
  hoer = () => {};
  zeiten.sort((x, y) => x - y);
  if (wie !== 'durchgelaufen') console.log(spur.slice(-90).map((z) => z.slice(0, 700)).join('\n'));
  console.log(`${wie}: ${zeiten.length} Starts, jeder mit Wechsel und Laden der nächsten Fassung: Mitte ${(zeiten[zeiten.length >> 1] / 1000).toFixed(1)} s, längster ${(zeiten.at(-1) / 1000).toFixed(1)} s; neu geladen haben Wecker ${neuGeladen['wpd.wecker']}, Stellvertreter ${neuGeladen['wpd.stellvertreter']}, das Spiel selbst ${neuGeladen['wpd.nachgeladen']}; die alte Fassung lief ${spaeter}-mal noch einmal, ${gemischt}-mal mit dem neuen Service Worker; nicht geladen: ${fehlt.join(', ') || 'nichts'}; Fehler: ${fehler.join('; ') || 'keine'}`);
  if (SPUR) writeFileSync(SPUR, spur.join('\n'));
  await zu();
  server.close();
  server.closeAllConnections();
  rmSync(arbeit, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  process.exit(wie === 'durchgelaufen' && !fehler.length ? 0 : 1);
};
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => void ende('abgebrochen'));

/** The page `V` is through and holds the next version ready. */
const warte = async (V) => {
  const r = await bis(V);
  if (!r) await ende(`HÄNGT bei Fassung ${V}`);
  return r;
};
if (!von) {
  ordner = join(arbeit, 'neu');
  liefere = lager(dist, ordner, 'n');
  naechste();
  browser = chrome(join(arbeit, 'profil'));
  for (let k = 0; zeiten.length < N;) {
    const r = await warte(`n${k}`);
    if (r.nr) zeiten.push(r.dauer);
    if (zeiten.length % 20 === 0) console.log(`${zeiten.length}-mal gewechselt nach ${(performance.now() / 1000).toFixed(0)} s`);
    k = r.nr + 1;
    // While a version takes over, the server already has the one after it.
    while (oben <= k) naechste();
    r.antworte('weiter');
  }
} else {
  const alt = join(arbeit, 'alt'), neu = join(arbeit, 'neu'), muster = join(arbeit, 'muster'), profil = join(arbeit, 'profil');
  lager(von, alt, 'a')(0);
  liefere = lager(dist, neu, 'n');
  console.log(`Stellvertreter: ${stellvertreter(alt, neu)}`);
  ordner = alt;
  browser = chrome(muster);
  await warte('a0');
  await zu();
  for (let k = 1; k <= N; k++) {
    klon(muster, profil);
    ordner = neu;
    naechste();
    const V = `n${oben}`;
    browser = chrome(profil);
    const r = await warte('a0');
    naechste();
    // Every other time the page only opens anew instead of the whole browser.
    if (k % 2) await zu(), browser = chrome(profil);
    else r.antworte('weiter');
    zeiten.push((await warte(V)).dauer);
    await zu();
    rmSync(profil, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
    if (k % 10 === 0) console.log(`${k}-mal gewechselt nach ${(performance.now() / 1000).toFixed(0)} s`);
  }
}
await ende('durchgelaufen');
