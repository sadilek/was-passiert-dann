import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { STELLVERTRETER } from '../src/app/stellvertreter.ts';
import { dateienFuer, FERTIG, speicherName, speicherUrl } from '../src/app/verzeichnis.ts';
import type { Verzeichnis } from '../src/app/verzeichnis.ts';
import { Vorrat } from '../src/app/vorrat.ts';
import type { Meldung } from '../src/app/vorrat.ts';

/**
 * Ten versions one after the other, with the real service worker (src/app/sw.ts) and the real loader against a server and a
 * cache in memory. The browser's part is played by `Geraet`: which worker is installed, waits, takes over.
 * tools/ipad/mac.ts does the same with the built game in Chrome.
 */
const SCOPE = 'https://spiel.test/', B = (text: string) => new TextEncoder().encode(text);
const hash = (d: Uint8Array) => createHash('sha256').update(d).digest('hex').slice(0, 16);

type Dateien = Map<string, Uint8Array>;
function verzeichnis(d: Dateien): Verzeichnis {
  const dateien = Object.fromEntries([...d].map(([p, b]) => [p, [hash(b), b.length, p.startsWith('tablet/') ? 1 : p.startsWith('rechner/') ? 2 : 0] as [string, number, 0 | 1 | 2]]));
  return { version: hash(B(JSON.stringify(dateien))).slice(0, 12), kern: [...d.keys()].filter((p) => /^(index\.html|assets\/)/.test(p)), dateien };
}

const server = { dateien: new Map() as Dateien, an: true, anfragen: [] as string[], nach: Infinity };
class Speicher {
  readonly da = new Map<string, { data: ArrayBuffer; headers: [string, string][] }>();
  private url = (r: string | Request) => (typeof r === 'string' ? r : r.url);
  keys = async () => [...this.da.keys()].map((u) => new Request(u));
  match = async (r: string | Request) => {
    const x = this.da.get(this.url(r));
    return x && new Response(x.data, { headers: x.headers });
  };
  put = async (r: string | Request, a: Response) => void this.da.set(this.url(r), { data: await a.arrayBuffer(), headers: [...a.headers] });
  delete = async (r: string | Request) => this.da.delete(this.url(r));
}
let speicher = new Map<string, Speicher>();

type Hoerer = Record<string, (e: unknown) => void>;
/** One installed version. */
interface Arbeiter { v: Verzeichnis; hoerer: Hoerer }
let nummer = 0;

class Tablet {
  aktiv: Arbeiter | null = null;
  private global: (Record<string, unknown> & { registration: { active: unknown }; skipWaiting: () => Promise<void> }) | null = null;
  readonly lader = new Vorrat(SCOPE, 'tablet');
  get c(): Speicher { return speicher.get(speicherName(SCOPE))!; }
  get inhalt(): string[] { return [...this.c.da.keys()].filter((u) => u !== speicherUrl(SCOPE, FERTIG)).sort(); }

  /** The browser has found another sw.js: throws if it cannot be installed. */
  async installiere(v: Verzeichnis, dazwischen?: () => Promise<void>): Promise<void> {
    const hoerer: Hoerer = {}, registration = { scope: SCOPE, active: this.aktiv, waiting: null as object | null, installing: null };
    vi.stubGlobal('self', this.global = {
      registration, location: { href: `${SCOPE}sw.js?geraet=tablet` },
      clients: { claim: async () => {} }, skipWaiting: async () => {}, addEventListener: (t: string, f: (e: unknown) => void) => { hoerer[t] = f; },
    });
    vi.stubGlobal('__DATEIEN__', v);
    // A fresh copy of the module each time, as in the browser. It keeps its own list in the meantime.
    vi.resetModules();
    const kopie: string = `../src/app/sw.ts?${++nummer}`;
    await import(/* @vite-ignore */ kopie);
    const warte = async (typ: string) => {
      let p: Promise<unknown> = Promise.resolve();
      hoerer[typ]!({ waitUntil: (x: Promise<unknown>) => { p = x; } });
      await p;
    };
    await warte('install');
    if (dazwischen) {
      await dazwischen();
      registration.waiting = {}; // the next version is already here
    }
    await warte('activate');
    this.aktiv = { v, hoerer };
  }
  /** Tells the newest worker something while `active` still has the page. */
  async nachricht(data: string, active: object, skipWaiting: () => void): Promise<void> {
    const { registration } = this.global!, davor = registration.active;
    registration.active = active;
    this.global!.skipWaiting = async () => skipWaiting();
    let p: Promise<unknown> = Promise.resolve();
    this.aktiv!.hoerer['message']!({ data, ports: [], waitUntil: (x: Promise<unknown>) => { p = x; } });
    await p;
    registration.active = davor;
  }
  /** What the page does when it finds another version (`runde()` in src/app/index.ts). */
  async aktualisiere(melde: (m: Meldung) => void = () => {}): Promise<boolean> {
    const v = verzeichnis(server.dateien);
    if (!(await this.lader.lade(v, melde))) return false;
    await this.installiere(v);
    return true;
  }
  /** Somebody opens this address: what the worker answers with, or null if it leaves that to the server. */
  oeffne(pfad: string, mode = 'navigate'): Promise<Response> | null {
    vi.stubGlobal('__DATEIEN__', this.aktiv!.v);
    let r: Promise<Response> | null = null;
    this.aktiv!.hoerer['fetch']!({ request: { url: SCOPE + pfad, method: 'GET', mode, headers: new Headers() }, waitUntil: () => {}, respondWith: (x: Promise<Response>) => { r = x; } });
    return r;
  }
  /** The game asks for a file; the active worker answers. */
  async hole(pfad: string): Promise<Uint8Array | null> {
    vi.stubGlobal('__DATEIEN__', this.aktiv!.v);
    let r: Promise<Response> | null = null;
    this.aktiv!.hoerer['fetch']!({ request: new Request(SCOPE + pfad), waitUntil: () => {}, respondWith: (x: Promise<Response>) => { r = x; } });
    const a = await r!;
    return a.ok ? new Uint8Array(await a.arrayBuffer()) : null;
  }
}

/** Version n: a stage is added, the program has other names, some files change, one goes away. */
function naechste(alt: Dateien, n: number): Dateien {
  const d = new Map(alt);
  for (const p of d.keys()) if (/^assets\/(index|levels)-/.test(p)) d.delete(p);
  d.set(`assets/index-${n}.js`, B(`start ${n}`));
  d.set(`assets/levels-${n}.js`, B(`levels ${'x'.repeat(20 + n)}`));
  d.set('index.html', B(`<script src="assets/index-${n}.js">`));
  d.set('audio/plus/stimme/index.json', B(`saetze ${n}`));
  const nn = String(n).padStart(2, '0');
  for (let l = 11 + n * 10; l <= 20 + n * 10; l++) {
    d.set(`tablet/illustrationen/plus/level-${l}.avif`, B(`bild ${l}`));
    d.set(`rechner/illustrationen/plus/level-${l}.webp`, B(`grosses bild ${l}`));
    for (const s of ['', '-ziel', '-tipp-1', '-tipp-2', '-tipp-3']) d.set(`audio/plus/stimme/level-${l}${s}.webm`, B(`satz ${l}${s}`));
  }
  d.set(`tablet/models/parts/neu${nn}.glb`, B(`teil ${n}`));
  d.set(`tablet/shader/etappe-${nn}.json`, B(`shader ${n}`));
  if (n % 3 === 0) d.set('tablet/shader/labor.json', B(`shader labor ${n}`));
  if (n === 4) d.delete('tablet/models/parts/alt.glb');
  if (n === 6) d.set('tablet/models/parts/kugel.glb', B('kugel, schöner'));
  return d;
}
const erste = (): Dateien => naechste(new Map([
  ...['werkstatt', 'dachboden', 'kueche', 'labor', 'sternwarte'].flatMap((w): [string, Uint8Array][] => [[`tablet/envs/${w}/room.glb`, B(`raum ${w} ${'.'.repeat(5000)}`)], [`tablet/shader/${w}.json`, B(`shader ${w}`)]]),
  ['assets/engine-a.js', B('engine')], ['tablet/models/parts/kugel.glb', B('kugel')], ['tablet/models/parts/alt.glb', B('alt')],
]), 0);

const fuerTablet = (d: Dateien) => dateienFuer(verzeichnis(d), 'tablet');
const neuIn = (alt: Dateien, neu: Dateien) => {
  const kannte = new Set(fuerTablet(alt).map((x) => x.hash));
  return fuerTablet(neu).filter((x) => !kannte.has(x.hash)).map((x) => x.pfad).sort();
};

describe('Auslieferungen hintereinander', () => {
  let tablet: Tablet;
  beforeAll(async () => {
    vi.stubGlobal('caches', { open: async (n: string) => speicher.get(n) ?? speicher.set(n, new Speicher()).get(n)! });
    vi.stubGlobal('fetch', async (u: string | URL | Request) => {
      const pfad = decodeURIComponent(new URL(u instanceof Request ? u.url : u).pathname.slice(1)), d = server.dateien.get(pfad);
      if (!server.an || server.anfragen.length >= server.nach) throw new TypeError('Failed to fetch');
      server.anfragen.push(pfad);
      return d ? new Response(d.slice(), { headers: { 'content-type': 'x/y' } }) : new Response(null, { status: 404 });
    });
    vi.spyOn(console, 'info').mockImplementation(() => {});
    speicher = new Map();
    tablet = new Tablet();
    server.dateien = erste();
    await tablet.installiere(verzeichnis(server.dateien));
    expect(await tablet.aktualisiere()).toBe(true);
  });
  afterAll(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** Nothing is missing, nothing is left over, and all of it can be played without a server. */
  const stimmt = async (d: Dateien) => {
    expect(tablet.inhalt).toEqual([...new Set(fuerTablet(d).map((x) => speicherUrl(SCOPE, x.hash)))].sort());
    server.an = false;
    for (const { pfad } of fuerTablet(d)) expect(await tablet.hole(pfad), pfad).toEqual(d.get(pfad));
    server.an = true;
  };

  it('zehnmal: nur Neues kommt, Altes geht, alles spielt ohne Netz', async () => {
    await stimmt(server.dateien);
    for (let n = 1; n <= 10; n++) {
      const alt = server.dateien, neu = (server.dateien = naechste(alt, n));
      server.anfragen = [];
      const meldungen: Meldung[] = [];
      expect(await tablet.aktualisiere((m) => meldungen.push(m)), `Fassung ${n}`).toBe(true);
      expect([...server.anfragen].sort(), `Fassung ${n}`).toEqual(neuIn(alt, neu));
      expect(server.anfragen.length).toBeLessThan(80); // of 600 in the end
      expect(meldungen.every((m) => m.anteil >= 0 && m.anteil <= 1 && m.haus <= 1 && m.post <= 1)).toBe(true);
      await stimmt(neu);
      // A page of the old version that is still loading gets a program that loads the page again; the rescue after that is in mac.ts.
      expect(new TextDecoder().decode((await tablet.hole(`assets/levels-${n - 1}.js`))!)).toBe(STELLVERTRETER);
      expect(await tablet.hole(`assets/decode.worker-${n - 1}.js`)).toBeNull();
      const nochmal = new TextDecoder().decode((await tablet.hole(`assets/index-${n - 1}.js`))!), merkt = new Map<string, string>();
      let geladen = 0;
      for (let i = 0; i < 3; i++) await new (Object.getPrototypeOf(async () => {}).constructor as new (...a: string[]) => (...a: unknown[]) => Promise<void>)('sessionStorage', 'location', nochmal)({ getItem: (k: string) => merkt.get(k) ?? null, setItem: (k: string, v: unknown) => merkt.set(k, String(v)) }, { reload: () => geladen++ });
      expect(geladen).toBe(3);
    }
    expect(tablet.inhalt.length).toBeGreaterThan(500);
  });

  it('spricht den alten Service Worker an, bevor es übernimmt, und wartet nicht ewig auf ihn', async () => {
    const reihe: string[] = [];
    let antwortet = true;
    const alt = { postMessage: (m: string, [port]: MessagePort[]) => (reihe.push(m), antwortet && port!.postMessage({})) };
    await tablet.nachricht('uebernehmen', alt, () => reihe.push('übernimmt'));
    expect(reihe).toEqual(['verzeichnis', 'übernimmt']);
    antwortet = false;
    const start = performance.now();
    await tablet.nachricht('uebernehmen', alt, () => reihe.push('übernimmt'));
    expect(reihe).toEqual(['verzeichnis', 'übernimmt', 'verzeichnis', 'übernimmt']);
    expect(performance.now() - start).toBeLessThan(2900); // the page waits for 3 s
  });

  it('unterbrochen: Die alte Fassung spielt weiter, danach fehlt nur der Rest', async () => {
    const alt = server.dateien, neu = (server.dateien = naechste(alt, 11)), soll = neuIn(alt, neu);
    [server.anfragen, server.nach] = [[], 20];
    expect(await tablet.aktualisiere()).toBe(false);
    expect(server.anfragen.length).toBe(20);
    server.nach = Infinity;
    // Even if the browser finds the new worker by itself in the meantime, it must not take over half a version.
    await expect(tablet.installiere(verzeichnis(neu))).rejects.toThrow(/fehlen noch/);
    expect(await tablet.hole('index.html')).toEqual(alt.get('index.html'));
    server.anfragen = [];
    expect(await tablet.aktualisiere()).toBe(true);
    expect(server.anfragen.length).toBeLessThanOrEqual(soll.length - 8); // up to twelve were on their way
    expect(server.anfragen.every((p) => soll.includes(p))).toBe(true);
    await stimmt(neu);
  });

  it('die übernächste kommt, bevor die nächste gilt: Ihre Dateien bleiben liegen', async () => {
    const eins = naechste(server.dateien, 20), zwei = naechste(eins, 21);
    server.dateien = eins;
    expect(await tablet.lader.lade(verzeichnis(eins), () => {})).toBe(true);
    await tablet.installiere(verzeichnis(eins), async () => {
      server.dateien = zwei;
      expect(await tablet.lader.lade(verzeichnis(zwei), () => {})).toBe(true);
    });
    server.anfragen = [];
    await tablet.installiere(verzeichnis(zwei)); // nothing is missing, otherwise it would refuse
    expect(server.anfragen).toEqual([]);
    await stimmt(zwei);
  });

  it('drei Fassungen verpasst: Es kommt gleich die letzte, ohne den Umweg', async () => {
    const alt = server.dateien;
    let neu = alt;
    for (const n of [12, 13, 14]) neu = naechste(neu, n);
    server.dateien = neu;
    server.anfragen = [];
    expect(await tablet.aktualisiere()).toBe(true);
    expect([...server.anfragen].sort()).toEqual(neuIn(alt, neu));
    expect(server.anfragen.some((p) => /-(12|13)\.js$/.test(p))).toBe(false);
    await stimmt(neu);
  });

  it('Wer das Spiel schon kennt, bekommt trotzdem das Video der README und nicht das Spiel', async () => {
    const start = server.dateien.get('index.html')!;
    for (const pfad of ['', '?level=3', 'index.html', 'irgendwas']) expect(new Uint8Array(await (await tablet.oeffne(pfad))!.arrayBuffer()), pfad).toEqual(start);
    // The page that shows the video asks for it once more, in parts.
    for (const mode of ['navigate', 'no-cors']) expect(tablet.oeffne('video/was-passiert-dann.mp4', mode)).toBeNull();
    // From there index.html would not find its own files.
    expect(tablet.oeffne('gibt/es/nicht')).toBeNull();
  });
});
