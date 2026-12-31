import type { Geraet } from '../game/geraet.ts';
import { STELLVERTRETER, TEIL } from './stellvertreter.ts';
import { antwort, dateienFuer, FERTIG, hashVon, NEBENBEI, NETZ, NUR_MESSLAUF, speicherName, speicherUrl, verzeichnisVon } from './verzeichnis.ts';
import type { Verzeichnis } from './verzeichnis.ts';

/*
 * Service worker of the built game; src/app/build.ts bundles it to sw.js and puts the list of files in front. The page
 * itself loads the files for playing without internet (vorrat.ts), because iPadOS ends a service worker that works for
 * long. This one only serves them. Registered as sw.js?geraet=tablet, since a worker cannot see the touch screen.
 */

interface LebensEreignis extends Event { waitUntil(p: Promise<unknown>): void }
interface AbrufEreignis extends LebensEreignis { request: Request; respondWith(r: Response | Promise<Response>): void }
interface Arbeiter {
  registration: ServiceWorkerRegistration;
  location: Location;
  clients: { claim(): Promise<void> };
  skipWaiting(): Promise<void>;
  addEventListener(type: 'install' | 'activate', f: (e: LebensEreignis) => void): void;
  addEventListener(type: 'fetch', f: (e: AbrufEreignis) => void): void;
  addEventListener(type: 'message', f: (e: LebensEreignis & MessageEvent<string>) => void): void;
}
declare const __DATEIEN__: Verzeichnis;

const sw = self as unknown as Arbeiter;
const scope = sw.registration.scope;
const geraet = (new URL(sw.location.href).searchParams.get('geraet') ?? 'rechner') as Geraet;
const speicher = () => caches.open(speicherName(scope));

/**
 * What a page gets that asks for a main program this version does not have. Either it belongs to the version before and was
 * still loading while this one took over: then loading again is enough. Or index.html was missing here and came from the
 * server, which has a newer version already: then nothing of the game runs that could fetch that one, so it is done here. With
 * the mark „complete“ gone, the new worker may install although files are missing; the game fetches them later.
 */
const HAUPTDATEI = /^assets\/index-[^/]+\.js$/;
const NOCHMAL = `const k = 'wpd.nachgeladen', n = Number(sessionStorage.getItem(k) ?? 0), schlaf = (ms) => new Promise((r) => setTimeout(r, ms));
sessionStorage.setItem(k, n + 1);
if (n < 3) location.reload();
else if (n < 6) {
  await (await caches.open(${JSON.stringify(speicherName(scope))})).delete(${JSON.stringify(speicherUrl(scope, FERTIG))});
  const reg = await navigator.serviceWorker.getRegistration();
  await reg.update();
  for (let i = 0; i < 600 && !reg.waiting; i++) await schlaf(100);
  reg.waiting?.postMessage('uebernehmen');
  await Promise.race([new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r)), schlaf(5000)]);
  location.reload();
}`;

sw.addEventListener('install', (e) => e.waitUntil((async () => {
  const c = await speicher();
  const da = new Set((await c.keys()).map((r) => r.url));
  const fehlt = dateienFuer(__DATEIEN__, geraet).filter((d) => !da.has(speicherUrl(scope, d.hash)));
  // Whoever could play without internet still can after an update: the page first loads everything new, then asks again.
  if (sw.registration.active && da.has(speicherUrl(scope, FERTIG)) && fehlt.length) throw new Error(`Neue Version: es fehlen noch ${fehlt.length} Dateien`);
  const kern = new Set(__DATEIEN__.kern);
  await Promise.all(fehlt.filter((d) => kern.has(d.pfad)).map(async (d) => {
    const r = await fetch(new URL(d.pfad, scope), { cache: 'no-cache' });
    const data = await r.arrayBuffer();
    if (!r.ok || (await hashVon(data)) !== d.hash) throw new Error(`${d.pfad} passt nicht zu dieser Version`);
    await c.put(speicherUrl(scope, d.hash), antwort(data, r, d.pfad));
  }));
})()));

sw.addEventListener('activate', (e) => e.waitUntil((async () => {
  // If the next version is here already, what looks superfluous may belong to that one. It cleans up when its turn comes.
  if (!sw.registration.installing && !sw.registration.waiting) {
    const c = await speicher();
    const behalten = new Set([FERTIG, ...Object.values(__DATEIEN__.dateien).map(([hash]) => hash)].map((h) => speicherUrl(scope, h)));
    await Promise.all((await c.keys()).filter((r) => !behalten.has(r.url)).map((r) => c.delete(r)));
  }
  await sw.clients.claim();
})()));

async function ruhe(): Promise<void> {
  if (!sw.registration.active) return;
  await verzeichnisVon(sw.registration.active, 1200).catch(() => {});
  await new Promise((r) => setTimeout(r, 700));
}

sw.addEventListener('message', (e) => {
  // Chrome ends the worker before as soon as it is idle. If that one is only just starting, or if the page still asks it for
  // files, Chrome forgets to; it then changes much later, in the middle of loading the page again. So wait until it runs and
  // has been left alone for a moment. The page waits for 3 s.
  if (e.data === 'uebernehmen') e.waitUntil(ruhe().then(() => sw.skipWaiting()));
  else if (e.data === 'verzeichnis') e.ports[0]?.postMessage(__DATEIEN__);
});

sw.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (!/^(GET|HEAD)$/.test(request.method) || !url.href.startsWith(scope) || request.headers.has(NETZ)) return;
  let pfad = decodeURIComponent(url.pathname.slice(new URL(scope).pathname.length));
  if (pfad === 'sw.js' || pfad === 'dateien.json' || pfad === 'neu' || pfad.startsWith(NUR_MESSLAUF)) return; // `neu`: emergency exit of tools/heimnetz.ts
  // Not in the list, but on the server: whoever had played before got the game instead of the README's video.
  if (NEBENBEI.test(pfad)) return;
  if (request.mode === 'navigate' && !__DATEIEN__.dateien[pfad]) {
    if (pfad.includes('/')) return; // index.html would not find its own files from there
    pfad = 'index.html';
  }
  const datei = __DATEIEN__.dateien[pfad];
  // The list is complete. The game asks for a few files that need not exist; that must also work without internet.
  if (!datei) {
    const nochmal = HAUPTDATEI.test(pfad) ? NOCHMAL : pfad.startsWith('assets/') && TEIL.test(pfad) ? STELLVERTRETER : null;
    return e.respondWith(nochmal ? new Response(nochmal, { headers: { 'content-type': 'text/javascript' } }) : new Response(null, { status: 404 }));
  }
  e.respondWith((async () => {
    const [hash, bytes] = datei;
    const c = await speicher();
    const da = await c.match(speicherUrl(scope, hash));
    if (request.method === 'HEAD') return da ? new Response(null, { headers: da.headers }) : fetch(request);
    if (da) return request.headers.has('range') ? stueck(da, request.headers.get('range')!, bytes) : da;
    const r = await fetch(request);
    if (r.status === 200) {
      const copy = r.clone();
      e.waitUntil(copy.arrayBuffer().then(async (data) => {
        if ((await hashVon(data)) === hash) await c.put(speicherUrl(scope, hash), antwort(data, copy, pfad));
      }).catch(() => {})); // no space: then from the network again next time
    }
    return r;
  })());
});

/** Safari plays films only from servers that deliver parts of a file. */
async function stueck(r: Response, range: string, bytes: number): Promise<Response> {
  const [, a, b] = /bytes=(\d*)-(\d*)/.exec(range) ?? [];
  const von = a ? Number(a) : Math.max(0, bytes - Number(b || 0));
  const bis = a && b ? Math.min(Number(b), bytes - 1) : bytes - 1;
  if (von > bis) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${bytes}` } });
  const teil = (await r.blob()).slice(von, bis + 1);
  return new Response(teil, { status: 206, headers: { 'content-type': r.headers.get('content-type')!, 'content-length': String(teil.size),
    'content-range': `bytes ${von}-${bis}/${bytes}`, 'accept-ranges': 'bytes' } });
}
