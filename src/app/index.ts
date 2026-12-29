import { geraet } from '../game/geraet.ts';
import type { WorldId } from '../sim/types.ts';
import { FERTIG, frist, NETZ, speicherName, speicherUrl, verzeichnisVon } from './verzeichnis.ts';
import type { Verzeichnis } from './verzeichnis.ts';
import { Vorrat as Lader } from './vorrat.ts';
import type { Anteile } from './vorrat.ts';
import { zuhause } from './zuhause.ts';

/**
 * The game as an installed web app (docs/IPAD.md): what the interface needs to know. Every value has a getter and an
 * `on…` that calls back on each change and returns the function to unsubscribe.
 *
 * Without a service worker (dev server, plain http) nothing is ever loaded ahead: `vorrat().aktiv` stays false.
 * To see all states on the dev server: `?huelle=laedt`, `?huelle=post`, `?huelle=fertig`, `?huelle=holt`, `?huelle=neu`, `?huelle=installieren`, also combined with commas.
 */

/** Files for playing without internet. */
export interface Vorrat {
  /** false: there is no service worker, show nothing. */
  aktiv: boolean;
  /** 0…1 of all bytes. */
  anteil: number;
  /** Everything is on the device: the game also runs without internet. */
  fertig: boolean;
  /** Bytes in total, e.g. for „noch 60 MB“. */
  gesamt: number;
  /** No connection or no space: loading goes on by itself later. */
  pausiert: boolean;
  /** 0…1 of the files that each room needs. */
  raeume: Anteile;
  /** 0…1 of the five rooms together, without the second notebook. */
  haus: number;
  /** 0…1 of the stages of the second notebook that have been delivered. */
  post: number;
  /** Seconds until the rooms are there at the present speed, after that the stages; null = not known yet. */
  rest: number | null;
}

export class Wert<T> {
  private listeners = new Set<(v: T) => void>();
  constructor(private value: T) {}
  get = (): T => this.value;
  set(v: T): void {
    if (v === this.value) return;
    this.value = v;
    for (const f of this.listeners) f(v);
  }
  on = (f: (v: T) => void): (() => void) => {
    this.listeners.add(f);
    return () => this.listeners.delete(f);
  };
}

const NICHTS: Anteile = { werkstatt: 0, dachboden: 0, kueche: 0, labor: 0, sternwarte: 0 };
const vorratWert = new Wert<Vorrat>({ aktiv: false, anteil: 0, fertig: false, gesamt: 0, pausiert: false, raeume: NICHTS, haus: 0, post: 0, rest: null });
export const vorrat = vorratWert.get;
export const onVorrat = vorratWert.on;

const neu = new Wert(false);
/** A new version is completely loaded and waits. Offer it on the title page only, never during a level. */
export const neueVersion = neu.get;
export const onNeueVersion = neu.on;

let anmeldung: ServiceWorkerRegistration | null = null;

/** Switches to the waiting version; the page reloads. Call it from the title page. */
export async function neueVersionNehmen(): Promise<void> {
  if (!neu.get()) return;
  if (anmeldung?.waiting) {
    const gewechselt = new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
    anmeldung.waiting.postMessage('uebernehmen');
    await Promise.race([gewechselt, new Promise((r) => setTimeout(r, 3000))]);
  }
  location.reload();
}

/** Started from the home screen. Settled at the start: a page that fills the screen later looks just the same to `display-mode`. */
const VOM_HOME_BILDSCHIRM = typeof matchMedia !== 'undefined' && typeof navigator !== 'undefined'
  && ((navigator as { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches);
export const installiert = (): boolean => VOM_HOME_BILDSCHIRM;

const hinweis = new Wert(kannInstallieren());
/** Safari on the iPad, not yet on the home screen: worth a hint „Teilen → Zum Home-Bildschirm“. */
export const installierbar = hinweis.get;
export const onInstallierbar = hinweis.on;

function kannInstallieren(): boolean {
  if (typeof navigator === 'undefined' || !('standalone' in navigator)) return false; // only Safari's engine on iOS has it
  return geraet() === 'tablet' && !installiert();
}

const laedt = new Wert<number | null>(null);
/** A new version is being loaded in the background, 0…1; null = none. */
export const neueVersionLaedt = laedt.get;
export const onNeueVersionLaedt = laedt.on;

/**
 * Waits until all files of a room are on the device. Resolves at once with false where nothing is loaded ahead; the game
 * then fetches the files itself.
 */
export async function zimmerDa(w: WorldId): Promise<boolean> {
  while (vorratWert.get().raeume[w] < 0.99999) {
    if (!laeuftApp) return false;
    await new Promise((r) => setTimeout(r, 100));
  }
  return true;
}
let laeuftApp = false;

let lader: Lader | null = null;
/** For the test run: what has come over the network so far. */
export const leitung = (): { bytes: number; sekunden: number } | null => (lader && lader.tempo.bytes > 5e6 ? { bytes: lader.tempo.bytes, sekunden: lader.tempo.sekunden } : null);

let darf: () => boolean = () => true;
/** The interface says when files may be loaded and shaders prepared, so that it never disturbs somebody who plays. */
export function ladeWenn(f: () => boolean): void {
  darf = f;
}
export const darfLaden = (): boolean => darf();

/** The level the player will play next, from the saved game. */
export async function naechstesLevel(): Promise<number> {
  const [{ LEVELS }, { Save }, { LEVEL_COUNT, Progress }] = await Promise.all([import('../levels/index.ts'), import('../game/save.ts'), import('../game/progress.ts')]);
  const p = new Progress(new Save(), LEVELS), n = p.resume;
  return n === LEVEL_COUNT && p.solved(n) ? n + 1 : n; // its solution may still be on the table
}

const TAKT = 60 * 60_000;
const basis = (): string => new URL(import.meta.env.BASE_URL, location.href).href;
const moeglich = (): boolean => typeof navigator !== 'undefined' && 'serviceWorker' in navigator && !import.meta.env.DEV && new URLSearchParams(location.search).get('sw') !== '0';

/** Which version is running; null without a service worker. */
export async function version(): Promise<string | null> {
  const w = moeglich() ? navigator.serviceWorker.controller : null;
  return w ? verzeichnisVon(w).then((v) => v.version, () => null) : null;
}

/**
 * Call first thing at the start: if a new version has been waiting since the last time, it takes over now, before
 * anything is loaded. The page reloads then and the promise never settles.
 */
export async function wechsleBeimStart(): Promise<void> {
  const KEY = 'wpd.gewechselt';
  if (!moeglich() || !navigator.serviceWorker.controller) return;
  navigator.serviceWorker.addEventListener('controllerchange', () => void passtNoch());
  try {
    const reg = await frist(navigator.serviceWorker.getRegistration(basis()), 3000);
    if (!reg?.waiting || Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < 60_000) return;
    sessionStorage.setItem(KEY, String(Date.now()));
    anmeldung = reg;
    neu.set(true);
    await neueVersionNehmen();
    await new Promise(() => {});
  } catch {
    // Then the old one goes on.
  } finally {
    await passtNoch();
  }
}

/**
 * On a busy device the change takes longer than neueVersionNehmen() waits. Then the page that loads again is still the old
 * one, while the new version already hands out the files, and the parts of the old program are gone. So the page loads once
 * more, unless somebody has touched the game already: then it only offers to. The name of the main file says which program this is.
 */
async function passtNoch(): Promise<void> {
  const KEY = 'wpd.nachgeladen';
  try {
    const ich = document.querySelector<HTMLScriptElement>('script[type=module][src]')?.src.slice(basis().length);
    // Not the controller: this page may still be tied to the worker before, which is gone.
    const reg = await frist(navigator.serviceWorker.getRegistration(basis()), 3000);
    if (!reg?.active) return;
    await aufgeraeumt(reg, 5000);
    const { dateien } = await verzeichnisVon(reg.active, 3000);
    if (!ich || dateien[ich]) {
      if (!gestartet) sessionStorage.removeItem(KEY);
      return;
    }
    const wieOft = Number(sessionStorage.getItem(KEY) ?? 0);
    if (gestartet && !sofort && navigator.userActivation?.hasBeenActive !== false) return neu.set(true);
    if (wieOft >= 3) return;
    sessionStorage.setItem(KEY, String(wieOft + 1));
  } catch {
    return; // no answer: nothing to compare with
  }
  location.reload();
  await new Promise(() => {});
}

/**
 * Registers the service worker and keeps the files for playing without internet up to date. main.ts calls it when the
 * first picture is on the screen, so that it does not compete with loading the game.
 *
 * @param o.sofort take a new version as soon as it is loaded instead of offering it (the test run does so); the last call counts
 * @returns when the server has been asked once and everything from it is on the device, or when there is no connection
 */
export function starteApp(o: { sofort?: boolean } = {}): Promise<void> {
  sofort = o.sofort ?? false;
  if (sofort) void neueVersionNehmen(); // it may have been waiting for a while
  return (gestartet ??= starte());
}
let gestartet: Promise<void> | null = null, sofort = false;

/**
 * The game does not get as far as its first picture. If that is the fault of this version, reloading does not help, because
 * everything comes from the device: so take the next version as soon as the server has it.
 */
export function startetNicht(): void {
  darf = () => true;
  void starteApp({ sofort: true });
}

const EINGERICHTET = 'wpd.eingerichtet';
/** Is this the first start on a tablet, or was the first one broken off before the player could enter? */
export async function erstesMal(): Promise<boolean> {
  if (!moeglich() || !alles()) return false;
  try {
    if (localStorage.getItem(EINGERICHTET)) return false;
    const c = await frist(caches.open(speicherName(basis())), 5000);
    return !(await frist(c.match(speicherUrl(basis(), FERTIG)), 5000));
  } catch {
    return false; // private mode: nothing can be kept anyway
  }
}
/** The player has entered the house; from now on what is missing follows in the background. */
export function eingerichtet(): void {
  try {
    localStorage.setItem(EINGERICHTET, '1');
  } catch {
    // Then the page comes once more.
  }
}
/** In a browser tab the files come as they are needed; it would be half a gigabyte. At home that does not matter to a tablet. */
const alles = (): boolean => installiert() || (geraet() === 'tablet' && zuhause());

async function starte(): Promise<void> {
  if (!('serviceWorker' in navigator) || new URLSearchParams(location.search).get('sw') === '0') return;
  const scope = basis();
  if (import.meta.env.DEV) {
    // Left over from a built version on the same port: it would serve old files.
    for (const r of await navigator.serviceWorker.getRegistrations()) if (r.scope === scope) await r.unregister();
    return;
  }
  laeuftApp = alles();
  const ladend = lader = new Lader(scope, geraet(), darfLaden, naechstesLevel);
  try {
    anmeldung = await navigator.serviceWorker.register(`${scope}sw.js?geraet=${geraet()}`, { updateViaCache: 'none' });
  } catch (e) {
    console.info('[app] Ohne Service Worker:', (e as Error).message);
    laeuftApp = false;
    return;
  }
  const reg = anmeldung;
  // The very first installation fails if there is no space or if the server gets another version at that moment. Then the
  // loading page must not wait for the files: the game fetches them itself this time.
  reg.installing?.addEventListener('statechange', (e) => {
    if ((e.target as ServiceWorker).state === 'redundant' && !reg.active) laeuftApp = false;
  });
  // iPadOS otherwise deletes the files and the saved game when space runs out.
  if (geraet() === 'tablet' || installiert()) void navigator.storage?.persist?.();
  const wartet = () => {
    if (!reg.waiting || !navigator.serviceWorker.controller) return;
    neu.set(true);
    if (sofort) void neueVersionNehmen();
  };
  reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', wartet));
  wartet();

  let arbeitet = false, misslungen = false, zuletzt = 0;
  const runde = async () => {
    if (arbeitet) return;
    arbeitet = true;
    misslungen = false;
    try {
      const jetzt = await verzeichnisVon((await frist(navigator.serviceWorker.ready, 60_000)).active!);
      // Ask the server first: whoever has an old version half loaded wants the new one, not the rest of the old one.
      let server: Verzeichnis | null = null;
      if (Date.now() - zuletzt > 60_000) {
        const r = await fetch(`${scope}dateien.json`, { cache: 'no-store', headers: { [NETZ]: '1' }, signal: AbortSignal.timeout(20_000) }).catch(() => null);
        if (r?.ok) {
          server = (await r.json()) as Verzeichnis;
          zuletzt = Date.now();
        }
      }
      if (server && server.version !== jetzt.version && !reg.waiting) {
        await aufgeraeumt(reg);
        if (alles()) laedt.set(0);
        if (!alles() || (await ladend.lade(server, (m) => laedt.set(m.anteil)))) {
          await aufgeraeumt(reg);
          await frist(reg.update(), 60_000);
          // Its files are all here, so it is installed at once. Whoever is told „ready“ now must find it waiting.
          for (let i = 0; i < 100 && !reg.waiting; i++) await new Promise((r) => setTimeout(r, 100));
          wartet();
        }
        laedt.set(null);
      } else if (alles() && !vorratWert.get().fertig) await ladend.lade(jetzt, (m) => vorratWert.set({ aktiv: true, ...m }));
    } catch {
      // No internet, or a worker that did not answer; the next round tries again.
      misslungen = true;
      laedt.set(null);
    } finally {
      arbeitet = false;
    }
  };
  setInterval(() => void runde(), TAKT);
  addEventListener('online', () => void runde());
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void runde());
  // A pause because of a short interruption should not last an hour.
  setInterval(() => (misslungen || vorratWert.get().pausiert) && navigator.onLine && void runde(), 30_000);
  await runde();
}

/** A worker that is taking over deletes old files. What is loaded for the next version meanwhile would be lost again. */
async function aufgeraeumt(reg: ServiceWorkerRegistration, ms = 30_000): Promise<void> {
  for (let i = 0; i < ms / 100 && reg.active?.state === 'activating'; i++) await new Promise((r) => setTimeout(r, 100));
}

if (import.meta.env.DEV && typeof location !== 'undefined') {
  const zeig = new Set(new URLSearchParams(location.search).get('huelle')?.split(',') ?? []);
  if (zeig.has('laedt')) vorratWert.set({ aktiv: true, anteil: 0.43, fertig: false, gesamt: 410e6, pausiert: false, raeume: { ...NICHTS, werkstatt: 1, dachboden: 0.6 }, haus: 0.43, post: 0, rest: 70 });
  if (zeig.has('fertig')) vorratWert.set({ aktiv: true, anteil: 1, fertig: true, gesamt: 410e6, pausiert: false, raeume: { werkstatt: 1, dachboden: 1, kueche: 1, labor: 1, sternwarte: 1 }, haus: 1, post: 1, rest: 0 });
  if (zeig.has('post')) vorratWert.set({ aktiv: true, anteil: 0.97, fertig: false, gesamt: 460e6, pausiert: false, raeume: { werkstatt: 1, dachboden: 1, kueche: 1, labor: 1, sternwarte: 1 }, haus: 1, post: 0.43, rest: 5 });
  if (zeig.has('neu')) neu.set(true);
  if (zeig.has('holt')) laedt.set(0.4);
  if (zeig.has('installieren')) hinweis.set(true);
}
