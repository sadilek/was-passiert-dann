import type * as THREE from 'three/webgpu';
import type { LevelDef, WorldId } from '../sim/types.ts';
import { geraet, kleineTexturen } from '../game/geraet.ts';
import { installiert, ladeWenn, leitung, neueVersion, neueVersionLaedt, onNeueVersion, onNeueVersionLaedt, onVorrat, starteApp, version, vorrat } from './index.ts';
import { Farben } from './farben.ts';
import { kosten, Stoppuhr } from './durchgaenge.ts';
import type { Spanne } from './durchgaenge.ts';
import { etappe, etappeMit } from './zimmer.ts';
import { ARTEN, Marken, neueShader } from './marken.ts';
import { gemerkteStufe, immerVoll, karteDa } from './rueckkehr.ts';
import type { Art } from './marken.ts';
import { NUR_MESSLAUF } from './verzeichnis.ts';
import { zuhause } from './zuhause.ts';

/**
 * `?messlauf`: plays the biggest machine of every room by itself and shows on one page how the device copes, so that a
 * single screenshot answers everything (docs/IPAD.md). Nothing may keep that page from appearing: every step is on its
 * own, the state is saved before and after each one, and if the system throws the page out in the middle of a room, the
 * next start notes that and goes on with the following room. `?messlauf=neu` starts from scratch.
 */

const KEY = 'wpd.messlauf';
/** Longest run of one machine and longest wait for a room, in seconds. */
const LAUF = 12, WARTEN = 90;
/** Seconds after the curtain opens that count as fading in, and frames for measuring a picture that stands still. */
const AUFBLENDEN = 2, STILL = 40, RUHE = 3;
/** The room of which public/tablet-klein/ has a second set, and seconds for getting warm and for measuring it. */
const VERGLEICH: WorldId = 'labor', WARM = 3, MESSEN = 5;
/**
 * Megabytes of our own textures and buffers, shader modules that lie around at the same time and command buffers that the
 * card has not finished: a little more than it is now. iPadOS ends the graphics process at 300 MB, but no page can ask how
 * much that one has. The modules and command buffers fill it, the textures count for the page (docs/IPAD.md, „Speicher“).
 */
const SPEICHER = 350, MODULE = 40, BEFEHLE = 16;
/** After so many losses the test run gives up. */
const GENUG = 8;
const VOLL = 'steht, volle Auflösung', KLEINER = 'steht, ×0,62';
const RAEUME: Record<WorldId, string> = { werkstatt: 'Werkstatt', dachboden: 'Dachboden', kueche: 'Küche', labor: 'Labor', sternwarte: 'Sternwarte' };

interface Schritt {
  welt: WorldId; level: number; stand: 'offen' | 'läuft' | 'fertig' | 'fehler';
  laden?: number; wechsel?: number; mittel?: number; schlecht?: number; laengstes?: number; js?: number; gpu?: number;
  bild?: string; speicher?: number; module?: number; befehle?: number; notiz: string[];
  /** What it is doing, kept so that a loss of the graphics or a restart can be told apart, and how often it was lost. */
  gerade?: string; verluste?: number;
  /** Seconds per kind of work, for loading the room and for changing to another level in it. */
  anteile?: Record<string, Partial<Record<Art, number>>>;
  /** Shaders translated before the picture appears, for the same steps, and seconds until the ones in the background are done. */
  shader?: Record<string, number>; hinten?: number;
  /** The longest frame while the room appears, and when. */
  auf?: number; aufWann?: string; aufStand?: Stand;
  /** Frames of the run that took longer than 50 ms, the worst first. The first one contains the press on start. */
  ruckler?: { ms: number; js: number; nach: number; was: string; stand?: Stand }[];
  /** Milliseconds that the press on start takes, before the first frame. */
  start?: number;
  /** GPU milliseconds per frame and pass: in the run, then of the last picture in several variants. */
  durchgaenge?: Record<string, Record<string, number>>;
  /** Seconds for preparing the shaders of the room, now and in the run before. */
  farben?: number; farbenDavor?: number;
  /** Frames while nothing happens and in the run: does the processor or the graphics card hold things up? */
  takt?: Record<string, Takt>;
}

/** Milliseconds: between two frames on average and at worst, of JavaScript per frame, of the graphics card by the engine's own watch. */
interface Takt { abstand: number; laengster: number; js: number; jsMax: number; gpu: number | null; stufe: number }

/** Milliseconds during a frame in which the page did not answer, and in which nothing of it ran at all, see Klopfer. */
interface Stand { seite: number; alles: number }

/** One turn of the comparison between sharp and small textures. */
interface Textur { klein: boolean; laden: number; bilder: number; speicher: number; kosten: Record<string, number> }

/** What the loop has seen since somebody started to listen. */
interface Mitschnitt { von: number; bilder: { t: number; dt: number; js: number }[]; ereignisse: { t: number; was: string; leise: boolean }[]; verdeckt: boolean }
interface Lauf { /** Date.now() at the start. */ zeit?: number; /** Preparing the shaders in the run before this one. */ davor?: Partial<Record<WorldId, number>>; begonnen: string; version?: string | null; schritte: Schritt[] | null; neustarts: number; verlassen: boolean; start?: number; technik: [string, string][]; fehler: string[]; gesendet?: boolean; texturen?: Textur[]; vergleich?: 'läuft' | 'fertig' | string; /** Every loss of the graphics, wherever it happened. */ verluste?: string[]; /** How modest the game itself is on this device at the moment. */ sparstufe?: number }

const frisch = (): Lauf => ({ zeit: Date.now(), begonnen: new Date().toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }), schritte: null, neustarts: 0, verlassen: false, technik: [], fehler: [] });
let lauf: Lauf = frisch();

function lies(): Lauf | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') as Lauf | null;
  } catch {
    return null;
  }
}
function merke(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(lauf));
  } catch {
    // Private mode: works all the same, it just cannot go on after a restart.
  }
}

const zahl = (n: number | undefined, stellen = 0): string => (n === undefined || !Number.isFinite(n) ? '–' : n.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen }));
const mal = (n: number): string => (n === 1 ? 'einmal' : `${n}-mal`);
const text = (e: unknown): string => (e instanceof Error ? e.message : String(e)).slice(0, 160);
function frist<T>(p: Promise<T>, sekunden: number, was: string): Promise<T> {
  return Promise.race([p, new Promise<never>((_, fail) => setTimeout(() => fail(new Error(`${was}: nach ${sekunden} s abgebrochen`)), sekunden * 1000))]);
}
/**
 * Knocks on the page from a second thread. A long frame with little JavaScript has one of three reasons, and only from outside
 * can they be told apart: the page did not answer (the browser cleared its memory), not even the knocking went on (the system
 * had stopped everything), or both went on, and then it was the graphics card.
 */
class Klopfer {
  private static readonly ABSTAND = 8;
  private seite: [von: number, bis: number][] = [];
  private alles: [von: number, bis: number][] = [];
  private zuletzt = 0;

  constructor() {
    const src = `setInterval(() => postMessage(performance.timeOrigin + performance.now()), ${Klopfer.ABSTAND})`;
    const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    w.onmessage = (e: MessageEvent<number>) => {
      const kam = performance.now(), ging = e.data - performance.timeOrigin;
      if (kam - ging > Klopfer.ABSTAND) this.seite.push([ging, kam]);
      if (this.zuletzt && ging - this.zuletzt > 3 * Klopfer.ABSTAND) this.alles.push([this.zuletzt, ging]);
      this.zuletzt = ging;
    };
  }

  /** The longest standstill of either kind between two moments. Ask only when the knocks of that time have arrived. */
  stand(von: number, bis: number): Stand {
    const laengster = (l: [number, number][]) => Math.round(l.reduce((a, [x, y]) => Math.max(a, Math.min(y, bis) - Math.max(x, von)), 0));
    return { seite: laengster(this.seite), alles: laengster(this.alles) };
  }

  leer(): void {
    this.seite.length = this.alles.length = 0;
  }
}
const naechstesBild = () => new Promise<number>((r) => requestAnimationFrame(r));

// ---------------------------------------------------------------------------------------------------------------- page

const tafel = document.createElement('div');
tafel.id = 'messlauf';
const stil = document.createElement('style');
stil.textContent = `
#messlauf { position: fixed; inset: 0; z-index: 100; overflow: auto; font: 15px/1.4 system-ui, sans-serif; color: #e9e4d8;
  padding: max(18px, env(safe-area-inset-top)) max(22px, env(safe-area-inset-right)) max(14px, env(safe-area-inset-bottom)) max(22px, env(safe-area-inset-left)); }
#messlauf.fertig { background: #10161e; }
#messlauf:not(.fertig) { inset: auto 0 0 0; background: #10161ecc; }
#messlauf h1 { font-size: 22px; margin: 0 0 2px; } #messlauf p { margin: 2px 0 8px; }
#messlauf table { border-collapse: collapse; width: 100%; font-variant-numeric: tabular-nums; margin: 6px 0 10px; }
#messlauf th, #messlauf td { text-align: right; padding: 4px 7px; border-bottom: 1px solid #ffffff22; vertical-align: top; }
#messlauf :is(th, td):is(:first-child, :last-child) { text-align: left; } #messlauf th { font-weight: 500; color: #b9b3a4; }
#messlauf .gut { color: #9fd89a; } #messlauf .schlecht { color: #ff9d86; font-weight: 600; }
#messlauf .gross { font-weight: 700; color: #ffd98a; }
#messlauf dl { display: grid; grid-template-columns: max-content 1fr; gap: 1px 14px; margin: 0; font-size: 13px; columns: 2; }
#messlauf dt { color: #b9b3a4; } #messlauf dd { margin: 0; overflow-wrap: anywhere; }
#messlauf button { font: inherit; color: inherit; background: #ffffff1f; border: 0; border-radius: 9px; padding: 9px 16px; margin: 0 8px 0 0; }`;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, inhalt: (Node | string)[] | string = [], klasse = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.append(...(typeof inhalt === 'string' ? [inhalt] : inhalt));
  if (klasse) e.className = klasse;
  return e;
};
const zeige = (s: string): void => tafel.replaceChildren(el('h1', 'Messlauf'), el('p', s));

function ergebnis(): void {
  const s = lauf.schritte ?? [];
  const ok = (v: boolean) => (v ? 'gut' : 'schlecht');
  const zelle = (inhalt: string, gut?: boolean) => el('td', inhalt, gut === undefined ? '' : ok(gut));
  const zeilen = s.map((r) => el('tr', [
    el('td', `${RAEUME[r.welt]} (Level ${r.level})`),
    zelle(zahl(r.laden, 1), r.laden === undefined ? undefined : r.laden <= 6), zelle(zahl(r.wechsel, 1), r.wechsel === undefined ? undefined : r.wechsel <= 1.5),
    zelle(zahl(r.mittel), r.mittel === undefined ? undefined : r.mittel >= 55), zelle(zahl(r.schlecht), r.schlecht === undefined ? undefined : r.schlecht >= 30),
    zelle(zahl(r.laengstes), r.laengstes === undefined ? undefined : r.laengstes <= 50), zelle(`${zahl(r.auf)}${r.aufWann ? ` ${r.aufWann}` : ''}`, r.auf === undefined ? undefined : r.auf <= 50), zelle(zahl(r.js, 1)), zelle(zahl(r.gpu, 1)), zelle(r.bild ?? '–'), zelle(zahl(r.speicher), r.speicher === undefined ? undefined : r.speicher <= SPEICHER), zelle(zahl(r.module), r.module === undefined ? undefined : r.module <= MODULE), zelle(zahl(r.befehle), r.befehle === undefined ? undefined : r.befehle <= BEFEHLE),
    zelle([r.stand === 'fertig' ? '' : r.stand, ...((r.hinten ?? 0) > 1 ? [`${zahl(r.hinten, 1)} s Shader im Hintergrund`] : []), ...r.notiz].filter(Boolean).join('; ') || 'in Ordnung', r.stand === 'fertig' && !r.notiz.length),
  ]));
  const { verluste = [], sparstufe = 0 } = lauf;
  const alles = s.length > 0 && !verluste.length && !lauf.fehler.length && s.every((r) => r.stand === 'fertig' && r.mittel! >= 55 && r.schlecht! >= 30 && r.laden! <= 6 && r.speicher! <= SPEICHER && r.module! <= MODULE && r.befehle! <= BEFEHLE) && !lauf.neustarts;
  const technik = el('dl');
  for (const [k, v] of lauf.technik) technik.append(el('dt', k), el('dd', v));
  const neu = el('button', 'Noch einmal messen');
  neu.onclick = () => {
    lauf = { ...frisch(), davor: davon() };
    merke();
    location.reload();
  };
  const kopie = el('button', 'Als Text kopieren');
  kopie.onclick = () => void navigator.clipboard?.writeText(JSON.stringify(lauf, null, 1)).then(() => (kopie.textContent = 'Kopiert'));
  const spiel = el('button', 'Zum Spiel');
  spiel.onclick = () => location.replace(location.pathname); // see „Gerät messen“ in settings.ts
  tafel.classList.add('fertig');
  tafel.replaceChildren(
    el('h1', `Messlauf „Was passiert dann?“, ${lauf.begonnen}, ${installiert() ? 'als App' : 'im Browser'}`),
    el('p', lauf.version ? `Version ${lauf.version}` : 'Version unbekannt (ohne Service Worker)'),
    el('p', alles ? 'Alles im grünen Bereich.' : s.length ? 'Rot markierte Werte liegen außerhalb der Ziele.' : 'Es ließ sich kein Raum messen.', ok(alles)),
    ...lauf.fehler.map((f) => el('p', f, 'schlecht')),
    ...(sparstufe ? [el('p', `Gemessen ist das volle Bild. Das Spiel selbst läuft auf diesem Gerät gerade in Sparstufe ${sparstufe}, mit ${sparstufe > 1 ? 'der Hälfte' : 'zwei Dritteln'} der Bildpunkte, weil es die Grafik mehrmals verloren hat.`, 'schlecht')] : []),
    ...(verluste.length ? [el('p', `Die Grafik ging ${mal(verluste.length)} verloren:`, 'schlecht'), ...verluste.map((v) => el('p', v, 'schlecht'))] : s.length ? [el('p', 'Die Grafik ging nie verloren.', 'gut')] : []),
    ...(lauf.neustarts ? [el('p', `Das System hat die Seite ${mal(lauf.neustarts)} neu geladen.`, 'schlecht')] : s.length ? [el('p', 'Das System hat die Seite nicht neu geladen.', 'gut')] : []),
    el('table', [
      el('tr', ['Raum', 'Laden s', 'Wechsel s', 'Bilder/s Mittel', '1 % schlechteste', 'längstes ms', 'Aufblenden: längstes ms', 'Rechnen ms', 'Grafik ms', 'Auflösung', 'Texturen und Puffer MB', 'Shadermodule', 'offene Befehlspuffer', 'Bemerkung'].map((h) => el('th', h))), ...zeilen]),
    ...ruckler(s), ...takte(s), ...texturen(), ...jeDurchgang(s), ...farben(s), ...woraus(s), technik, el('p', [spiel, neu, kopie]),
  );
  document.documentElement.dataset['messlauf'] = 'fertig';
  if (!lauf.gesendet) void sende();
}

const davon = (): Partial<Record<WorldId, number>> => Object.fromEntries((lauf.schritte ?? []).filter((x) => x.farben).map((x) => [x.welt, x.farben!]));

/** The server at home (tools/heimnetz.ts) keeps the results in a file; anywhere else nothing happens. */
async function sende(): Promise<void> {
  if (import.meta.env.DEV || !zuhause()) return;
  const r = await fetch(new URL('messung', new URL(import.meta.env.BASE_URL, location.href)), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(lauf) }).catch(() => null);
  if (!r?.ok || !(r.headers.get('content-type') ?? '').includes('json')) return;
  lauf.gesendet = true;
  merke();
  tafel.querySelector('h1')?.after(el('p', 'Das Ergebnis liegt schon auf dem Mac, ein Bildschirmfoto ist nicht nötig.', 'gut'));
}

const summe = (k?: Record<string, number>): number | undefined => (k ? Object.values(k).reduce((a, b) => a + b, 0) : undefined);

/** Sharp against small textures, in turn, because a warm device gets slower: only a difference in both rounds counts. */
function texturen(): Node[] {
  const t = lauf.texturen ?? [], fehlt = lauf.vergleich && lauf.vergleich !== 'fertig' ? [el('p', `Vergleich der Texturen: ${lauf.vergleich}`, 'schlecht')] : [];
  if (t.length < 4) return fehlt;
  const mehr = [0, 2].map((i) => summe(t[i]!.kosten)! - summe(t[i + 1]!.kosten)!), mittel = (mehr[0]! + mehr[1]!) / 2;
  const klar = mehr[0]! * mehr[1]! > 0 && mehr.every((x) => Math.abs(x) >= 0.2);
  const mit = Object.keys(t[0]!.kosten).length > 0;
  const satz = !mit ? 'Das Gerät misst keine Grafikzeit, es zählen nur die Bilder je Sekunde.'
    : klar ? `Scharfe Texturen kosten ${zahl(mittel, 1)} ms je Bild (${mehr.map((x) => zahl(x, 1)).join(' und ')}).`
      : `Kein klarer Unterschied zwischen scharfen und kleinen Texturen (${mehr.map((x) => zahl(x, 1)).join(' und ')} ms).`;
  return [...fehlt, el('table', [
    el('tr', [`Texturen im ${RAEUME[VERGLEICH]}`, 'Laden s', 'Bilder/s', 'Grafik ms', 'davon Bild', 'Speicher MB'].map((h) => el('th', h))),
    ...t.map((x) => el('tr', [x.klein ? 'klein' : 'scharf', zahl(x.laden, 1), zahl(x.bilder), mit ? zahl(summe(x.kosten), 1) : '–', mit ? zahl(x.kosten['Bild'], 1) : '–', zahl(x.speicher)].map((v) => el('td', v)))),
  ]), el('p', satz)];
}

/** Whoever takes longer than the screen gives them, 16.7 ms, holds the picture up. */
function takte(schritte: Schritt[]): Node[] {
  const mit = schritte.filter((r) => r.takt);
  if (!mit.length) return [];
  return [el('table', [
    el('tr', ['Takt', 'Bildabstand ms', 'längster ms', 'JavaScript ms', 'höchstens ms', 'Grafik ms', 'Auflösung'].map((h) => el('th', h))),
    ...mit.flatMap((r) => Object.entries(r.takt!).map(([wann, t]) => el('tr', [
      `${RAEUME[r.welt]} (Level ${r.level}), ${wann}`, zahl(t.abstand, 1), zahl(t.laengster), zahl(t.js, 1), zahl(t.jsMax, 1), zahl(t.gpu ?? undefined, 1), `×${zahl(t.stufe, 2)}`,
    ].map((x) => el('td', x))))),
  ])];
}

/** The jerks of the run and what had just happened. */
function ruckler(schritte: Schritt[]): Node[] {
  const zeilen = schritte.flatMap((r) => [
    ...(r.auf! > 50 ? [[`${RAEUME[r.welt]}, Aufblenden`, `${zahl(r.auf)} ms`, '–', `${zahl(r.aufStand?.seite)} ms`, `${zahl(r.aufStand?.alles)} ms`, '–', r.aufWann ?? '']] : []),
    ...(r.ruckler ?? []).slice(0, 3).map((x) => [`${RAEUME[r.welt]}, im Lauf`, `${zahl(x.ms)} ms`, `${zahl(x.js)} ms`, `${zahl(x.stand?.seite)} ms`, `${zahl(x.stand?.alles)} ms`, `${zahl(x.nach, 1)} s`, x.was]),
  ]);
  if (!zeilen.length) return [];
  return [el('table', [el('tr', ['Ruckler', 'Bild', 'davon Rechnen', 'Seite stand', 'alles stand', 'nach', 'kurz davor'].map((h) => el('th', h))), ...zeilen.map((z) => el('tr', z.map((x) => el('td', x))))])];
}

/**
 * Where the time on the graphics card goes: every pass of every room, in the run and in the picture that stands still,
 * then the same picture with things left out. „Als Text kopieren“ has everything in full.
 */
function jeDurchgang(schritte: Schritt[]): Node[] {
  const mit = schritte.filter((r) => r.durchgaenge);
  if (!mit.length) return [];
  const zeilen = ['im Lauf', VOLL, KLEINER].flatMap((wie) => mit.flatMap((r) => (r.durchgaenge![wie] ? [{ was: `${RAEUME[r.welt]}, ${wie}`, k: r.durchgaenge![wie] }] : [])));
  const am = (name: string) => Math.max(...zeilen.map((z) => z.k[name] ?? 0));
  const namen = [...new Set(zeilen.flatMap((z) => Object.keys(z.k)))].filter((n) => am(n) >= 0.05).sort((a, b) => am(b) - am(a));
  const proben = [...new Set(mit.flatMap((r) => Object.keys(r.durchgaenge!)))];
  return [
    el('table', [
      el('tr', ['Grafik, ms je Bild', 'zusammen', ...namen].map((h) => el('th', h))),
      ...zeilen.map((z) => el('tr', [el('td', z.was), el('td', zahl(summe(z.k), 1)), ...namen.map((n) => el('td', (z.k[n] ?? 0) < 0.05 ? '·' : zahl(z.k[n], 1)))])),
    ]),
    el('table', [
      el('tr', ['Grafik zusammen, ms', ...proben].map((h) => el('th', h))),
      ...mit.map((r) => el('tr', [el('td', RAEUME[r.welt]), ...proben.map((p) => el('td', zahl(summe(r.durchgaenge![p]), 1)))])),
    ]),
  ];
}

/** How long preparing the shaders takes: now, and in the run before this one, that is before a restart. */
function farben(schritte: Schritt[]): Node[] {
  const mit = schritte.filter((r) => r.farben);
  if (!mit.length) return [];
  return [el('table', [
    el('tr', ['Shader vorbereiten, s', 'jetzt', 'im Lauf davor'].map((h) => el('th', h))),
    ...mit.map((r) => el('tr', [RAEUME[r.welt], zahl(r.farben, 1), zahl(r.farbenDavor, 1)].map((x) => el('td', x)))),
  ])];
}

/** What the loading time consists of; the longest part of each line stands out. */
function woraus(schritte: Schritt[]): Node[] {
  const zeilen = schritte.flatMap((r) => Object.entries(r.anteile ?? {}).map(([was, a]) => ({ was: `${RAEUME[r.welt]}, ${was}`, a, n: r.shader?.[was] })));
  if (!zeilen.length) return [];
  return [el('table', [
    el('tr', ['Sekunden für', 'zusammen', 'Shader', ...ARTEN].map((h) => el('th', h))),
    ...zeilen.map(({ was, a, n }) => {
      const werte = ARTEN.map((k) => a[k] ?? 0), summe = werte.reduce((x, y) => x + y, 0), max = Math.max(...werte);
      return el('tr', [el('td', was), el('td', zahl(summe, 1)), el('td', zahl(n)), ...werte.map((v) => el('td', v < 0.05 ? '·' : zahl(v, 1), v === max && summe > 1.5 ? 'gross' : ''))]);
    }),
  ])];
}

// ------------------------------------------------------------------------------------------------------------- device

/** The parts of WebGPU that say what the device can do; the DOM library does not know them. */
interface Karte { info?: Record<string, string>; features: Set<string>; limits: Record<string, number> }

async function technik(): Promise<void> {
  const add = (k: string, v: unknown) => lauf.technik.push([k, String(v)]);
  lauf.technik = [];
  add('Gerät', `${geraet()}, ${navigator.maxTouchPoints} Finger, ${innerWidth}×${innerHeight} bei ${devicePixelRatio}×, ${installiert() ? 'vom Home-Bildschirm' : 'im Browser'}`);
  add('Browser', navigator.userAgent.replace(/^Mozilla\/5\.0 /, ''));
  add('Kerne', navigator.hardwareConcurrency ?? '?');
  const gpu = (navigator as { gpu?: { requestAdapter(o?: object): Promise<Karte | null>; getPreferredCanvasFormat(): string } }).gpu;
  if (!gpu) {
    add('WebGPU', 'fehlt');
    lauf.fehler.push('Dieser Browser hat kein WebGPU. Ohne das startet das Spiel hier nicht.');
  } else {
    try {
      const a = await frist(gpu.requestAdapter({ powerPreference: 'high-performance' }), 15, 'WebGPU');
      if (!a) throw new Error('kein Adapter');
      const { info, features: f, limits: l } = a;
      add('Grafik', [info?.['vendor'], info?.['architecture'], info?.['device'], info?.['description']].filter(Boolean).join(' ') || 'ohne Namen');
      add('Kompression', ['astc', 'etc2', 'bc'].filter((k) => f.has(`texture-compression-${k}`)).join(', ') || 'keine');
      add('Kann', [...f].filter((k) => !k.startsWith('texture-compression')).sort().join(', '));
      add('Grenzen', `Texturen ${l['maxTextureDimension2D']}, je Stufe ${l['maxSampledTexturesPerShaderStage']} Texturen und ${l['maxSamplersPerShaderStage']} Sampler, ${l['maxColorAttachmentBytesPerSample']} Byte Farbziele, ${l['maxBindGroups']} Gruppen, Puffer ${Math.round((l['maxBufferSize'] ?? 0) / 2 ** 20)} MB`);
    } catch (e) {
      add('WebGPU', text(e));
      lauf.fehler.push(`WebGPU startet nicht: ${text(e)}`);
    }
  }
  const l = leitung();
  if (l) {
    const antwort = performance.getEntriesByType('resource').map((e) => (e as PerformanceResourceTiming).responseStart - (e as PerformanceResourceTiming).requestStart).filter((x) => x > 0).sort((x, y) => x - y);
    add('Leitung', `${zahl(l.bytes / 1e6)} MB in ${zahl(l.sekunden)} s, ${zahl(l.bytes / 1e6 / Math.max(0.1, l.sekunden), 1)} MB/s, Antwort nach ${zahl(antwort[antwort.length >> 1])} ms`);
  }
  add('Ton', new Audio().canPlayType('audio/webm; codecs="opus"') ? 'WebM/Opus geht' : 'WebM/Opus fehlt');
  try {
    const { usage = 0, quota = 0 } = (await navigator.storage?.estimate?.()) ?? {};
    const dauer = await navigator.storage?.persisted?.();
    const v = vorrat();
    add('Speicherplatz', `${Math.round(usage / 1e6)} von ${Math.round(quota / 1e6)} MB, ${dauer ? 'dauerhaft' : 'nicht dauerhaft'}; ${v.fertig ? 'spielt ohne Internet' : v.aktiv ? `${Math.round(v.anteil * 100)} % für unterwegs geladen` : 'kein Vorrat für unterwegs'}`);
  } catch {
    // Not important enough to say anything
  }
}

// --------------------------------------------------------------------------------------------------------------- steps

async function bereite(): Promise<{ miss(s: Schritt): Promise<void>; vergleiche(): Promise<void>; fertig(): void; levels: LevelDef[] }> {
  const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
  const [{ getPart, initPhysics, withIds }, { Session }, { LEVELS }, { Engine }, { text: geraeusch }] = await Promise.all([
    import('../sim/index.ts'), import('../game/session.ts'), import('../levels/index.ts'), import('../render/engine.ts'), import('../ui/captions.ts')]);
  await initPhysics();
  const neu = neueShader(), session = new Session(), engine = new Engine();
  await karteDa();
  await engine.init(canvas);
  lauf.technik.unshift(['Zeichnet mit', engine.isWebGL ? 'WebGL 2 (Rückfall)' : 'WebGPU']);
  const { renderer } = engine;
  const marken = await beobachte(engine, session);
  const uhr = new Stoppuhr(renderer), vorbereiter = new Farben(engine), klopfer = new Klopfer();
  // Whatever WebGPU or the game complain about belongs on the page: on the tablet nobody sees the console.
  const melde = (m: string) => {
    const s = lauf.schritte?.find((x) => x.stand === 'läuft'), list = s ? s.notiz : lauf.fehler;
    if (list.length < 4 && !list.includes(m)) list.push(m);
  };
  const { error } = console;
  console.error = (...a: unknown[]) => {
    error(...a);
    melde(`Meldung: ${a.map(text).join(' ').replace(/^THREE\.WebGPURenderer: /, '')}`.slice(0, 170));
  };
  addEventListener('unhandledrejection', (e) => melde(`Fehler: ${text(e.reason)}`));
  let phase = 'Start der Grafik', seit = performance.now();
  const jetzt = (was: string) => {
    phase = was;
    seit = performance.now();
  };
  const gerade = (s: Schritt, was: string) => {
    jetzt(was);
    s.gerade = was;
    merke();
  };
  const horche = () => void (engine.renderer.backend as unknown as { device?: { lost?: Promise<{ message: string; reason: string }> } }).device?.lost?.then((e) => {
    const s = lauf.schritte?.find((x) => x.stand === 'läuft');
    // WebKit never tells why. When it happened says most: while loading it points to memory, in the first picture to a job
    // that took more than three seconds.
    const { module, befehle } = engine.spitzen(), stufe = lauf.sparstufe ? `volles Bild (Spiel in Sparstufe ${lauf.sparstufe})` : 'volles Bild';
    const was = [
      `${phase}, nach ${zahl((performance.now() - seit) / 1000, 1)} s`, new Date().toLocaleTimeString('de-DE'), stufe, `Texturen und Puffer ${zahl(engine.speicher().gesamt)} MB`,
      `bis ${module} Shadermodule`, `bis ${befehle} offene Befehlspuffer`, document.hidden && 'Seite im Hintergrund', ...[e.reason, e.message].filter((x) => x && x !== 'unknown').map((x) => x.slice(0, 60)),
    ].filter(Boolean).join(', ');
    const raum = (engine as unknown as { environment?: { source?: WorldId } }).environment?.source;
    (lauf.verluste ??= []).push(`${s ? `${RAEUME[s.welt]}, Level ${s.level}` : raum && RAEUME[raum] ? RAEUME[raum] : 'Ohne Raum'}: ${was}`);
    if (tafel.classList.contains('fertig')) { // the results are already there, and now they are different
      lauf.gesendet = false;
      merke();
      return ergebnis();
    }
    if (s) {
      s.notiz.push(`Grafik verloren: ${was}`);
      s.verluste = (s.verluste ?? 0) + 1;
      s.stand = s.verluste < 2 ? 'offen' : 'fehler'; // once more: does it happen again?
    } else if (lauf.vergleich === 'läuft') lauf.vergleich = 'dabei ging die Grafik verloren';
    weiterNachNeustart();
  });
  horche();
  engine.onLost = (again) => void again.then(horche);

  // Draws all the time, exactly as the game does: a picture that stands still while the next level loads would look like a jerk.
  let mit: Mitschnitt | null = null, bilder = 0, zuletzt = performance.now();
  session.on('sim', (e) => {
    const was = geraeusch(e);
    if (was) mit?.ereignisse.push({ t: performance.now(), was, leise: ['impact', 'bounce', 'signal'].includes(e.type) });
  });
  let ruf = zuletzt;
  renderer.setAnimationLoop(() => {
    const t = performance.now(), dt = t - zuletzt, seither = Math.min(0.1, (t - ruf) / 1000);
    ruf = t;
    session.update(seither);
    if (!engine.render(seither)) return; // left out: then the last picture stood for longer
    zuletzt = t;
    bilder++;
    if (!mit) return;
    if (document.hidden) mit.verdeckt = true;
    mit.bilder.push({ t, dt, js: performance.now() - t });
  });
  const nochBilder = async (n: number) => {
    for (const bis = bilder + n; bilder < bis;) await naechstesBild();
  };
  /** Records until `ende` says so. The first frame belongs to what was before, unless that is what counts. */
  const schneideMit = async (ende: () => boolean, vonAnfang = false): Promise<Mitschnitt> => {
    klopfer.leer();
    const m: Mitschnitt = { von: performance.now(), bilder: [], ereignisse: [], verdeckt: false };
    mit = m;
    while (!ende()) await naechstesBild();
    mit = null;
    if (!vonAnfang) m.bilder.shift();
    await new Promise((r) => setTimeout(r, 30)); // for the last knocks
    return m;
  };
  const sekunden = (n: number) => {
    const bis = performance.now() + n * 1000;
    return () => performance.now() >= bis;
  };
  /** What had just happened when a frame took long: it was drawn after the events of the frame before. */
  const davor = (m: Mitschnitt, b: { t: number; dt: number }): string => {
    const nah = m.ereignisse.filter((e) => e.t > b.t - b.dt - 60 && e.t <= b.t), wichtig = nah.filter((e) => !e.leise);
    const l = [...new Set((wichtig.length ? wichtig : nah).map((e) => e.was))].slice(0, 3);
    if (l.length) return l.join(', ');
    const e = m.ereignisse.findLast((x) => x.t <= b.t && !x.leise);
    return e ? `nichts; ${zahl((b.t - e.t) / 1000, 1)} s vorher: ${e.was}` : 'nichts';
  };

  const oeffne = async (l: LevelDef, s: Schritt, was: string): Promise<number> => {
    const t0 = performance.now();
    marken.leer();
    const merkeAnteile = () => {
      (s.anteile ??= {})[was] = marken.teile(t0, performance.now());
      (s.shader ??= {})[was] = marken.shader;
    };
    // If it hangs, the page is loaded anew after WARTEN seconds; what it was busy with stays.
    const wecker = setTimeout(merkeAnteile, WARTEN * 1000 - 100);
    gerade(s, `${was}: Raum laden`);
    await engine.setWorld(l.world);
    gerade(s, `${was}: Teile laden`);
    session.load(l);
    await engine.sync(session);
    gerade(s, `${was}: erstes Bild`);
    engine.setCamera(l.camera ?? { target: [0, 0.1, 0], azimuth: 20, polar: 62, distance: 2.4 });
    await nochBilder(3);
    await (renderer.backend as unknown as { device?: { queue: { onSubmittedWorkDone(): Promise<void> } } }).device?.queue.onSubmittedWorkDone();
    clearTimeout(wecker);
    merkeAnteile();
    marken.an = false;
    const dauer = (performance.now() - t0) / 1000;
    gerade(s, `${was}: Aufblenden`);
    const m = await schneideMit(sekunden(AUFBLENDEN));
    for (const b of m.bilder) if (b.dt > (s.auf ?? 0)) {
      [s.auf, s.aufWann, s.aufStand] = [b.dt, `(${was.replace(/^Raum mit/, 'nach')}, ${zahl((b.t - m.von) / 1000, 1)} s)`, klopfer.stand(b.t - b.dt, b.t)];
    }
    return dauer;
  };

  /**
   * GPU time per pass of the last picture, which stands still, in variants that need no new shader: all pixels against
   * fewer tells what depends on the resolution, and leaving things out tells what they cost.
   */
  const gegenproben = async (s: Schritt): Promise<void> => {
    const { dynamic, scene } = engine, post = engine.post as unknown as { dynamic: number };
    const raum = (engine as unknown as { environment: { room: THREE.Object3D } }).environment.room;
    const vorher = { an: dynamic.enabled, faktor: post.dynamic };
    dynamic.enabled = false;
    const ohne = (welche: (o: THREE.Object3D) => boolean) => () => {
      const weg: THREE.Object3D[] = [];
      scene.traverseVisible((o) => { if (welche(o)) weg.push(o); });
      for (const o of weg) o.visible = false;
      return () => { for (const o of weg) o.visible = true; };
    };
    const faktor = (f: number) => () => {
      post.dynamic = f;
      return () => { post.dynamic = 1; };
    };
    const klar = (o: THREE.Object3D) => [(o as THREE.Mesh).material ?? []].flat().some((m) => m.transparent);
    const proben: [string, () => () => void][] = [
      [VOLL, faktor(1)], [KLEINER, faktor(0.62)], ['halbe Bildpunkte', faktor(Math.SQRT1_2)],
      ['ohne Durchsichtiges', ohne(klar)], ['ohne Raum', ohne((o) => o === raum)],
      ['ohne Teile', ohne((o) => o.parent === scene && o !== raum && o.name !== 'Himmel' && !(o as THREE.Light).isLight)],
    ];
    post.dynamic = 1;
    for (const [wie, los] of proben) {
      const zurueck = los();
      try {
        await nochBilder(8);
        uhr.an();
        await nochBilder(STILL);
        (s.durchgaenge ??= {})[wie] = jeBild(await uhr.aus(), STILL);
      } finally {
        zurueck();
      }
    }
    post.dynamic = vorher.faktor;
    dynamic.enabled = vorher.an;
  };
  const jeBild = (spannen: Spanne[], n: number) => Object.fromEntries(Object.entries(kosten(spannen)).map(([k, v]) => [k, v / Math.max(1, n)]));

  const miss = async (s: Schritt): Promise<void> => {
    const level = LEVELS.find((l) => l.n === s.level)!;
    engine.spitzen(true);
    {
      gerade(s, 'Shader vorbereiten');
      const zeit = async () => {
        const t0 = performance.now();
        // The biggest machine of a room may be one of the second notebook. Its stage has shaders of its own, and so may the
        // earlier ones that have brought its parts along.
        const post = new Set([etappeMit(level.n), ...[...level.fixed, ...level.solution].map((q) => getPart(q.part).etappe ?? 0)]);
        for (const w of [s.welt, ...[...post].filter(Boolean).sort((x, y) => x - y).map(etappe)]) {
          delete vorbereiter.raeume[w];
          await vorbereiter.raum(w, () => true);
        }
        return (performance.now() - t0) / 1000;
      };
      s.farben = await frist(zeit(), WARTEN, 'Shader vorbereiten');
      s.farbenDavor = lauf.davor?.[s.welt];
      neu.length = 0;
    }
    s.laden = await frist(oeffne(level, s, `Raum mit Level ${level.n}`), WARTEN, 'Laden');
    if ((engine as unknown as { environment: { source: string } }).environment.source !== s.welt) s.notiz.push('Raum fehlt, Testraum gemessen');
    const anderes = LEVELS.find((l) => l.world === s.welt && l.n !== s.level);
    if (anderes) {
      s.wechsel = await frist(oeffne(anderes, s, `dann Level ${anderes.n}`), WARTEN, 'Wechsel');
      await frist(oeffne(level, s, `zurück zu Level ${level.n}`), WARTEN, 'Wechsel');
    }
    if (withIds(level.solution).map(({ id: _id, ...p }) => session.add(p)).includes(null)) s.notiz.push('Lösung nicht vollständig aufgestellt');
    await frist(engine.sync(session), WARTEN, 'Teile');
    gerade(s, 'Shader im Hintergrund');
    // What the game compiles while the player builds is done by the time somebody presses start.
    const t0 = performance.now();
    await frist(engine.ready(), WARTEN, 'Shader im Hintergrund');
    s.hinten = (performance.now() - t0) / 1000;
    await nochBilder(30);
    marken.spaet = [];
    if (geraet() === 'tablet' && neu.length) s.notiz.push(`${neu.length} Shader fehlen in der Aufnahme: ${[...new Set(neu)].slice(0, 5).join(', ')}`);
    gerade(s, 'in Ruhe');
    const takt = (m: Mitschnitt): Takt => {
      const mitte = (f: (b: Mitschnitt['bilder'][number]) => number) => m.bilder.reduce((a, b) => a + f(b), 0) / Math.max(1, m.bilder.length);
      const hoch = (f: (b: Mitschnitt['bilder'][number]) => number) => m.bilder.reduce((a, b) => Math.max(a, f(b)), 0);
      return { abstand: mitte((b) => b.dt), laengster: hoch((b) => b.dt), js: mitte((b) => b.js), jsMax: hoch((b) => b.js), gpu: engine.gpuMs, stufe: engine.dynamic.factor };
    };
    s.takt = { 'in Ruhe': takt(await schneideMit(sekunden(RUHE))) };
    gerade(s, 'im Lauf');
    let gewonnen = 0;
    const ende = sekunden(LAUF);
    uhr.an();
    const t1 = performance.now();
    if (!session.start()) s.notiz.push('Maschine startet nicht');
    s.start = performance.now() - t1;
    const m = await schneideMit(() => {
      if (session.phase !== 'run' && session.phase !== 'build') gewonnen ||= performance.now();
      return ende() || (gewonnen > 0 && performance.now() - gewonnen > 2000);
    }, true);
    if (m.bilder[0]) m.bilder[0].js += s.start;
    s.takt['im Lauf'] = takt(m);
    const spannen = await uhr.aus();
    const l = m.bilder.map((x) => x.dt).sort((x, y) => y - x);
    const mittel = (x: number[]) => x.reduce((p, q) => p + q, 0) / Math.max(1, x.length);
    s.mittel = 1000 / mittel(l);
    s.schlecht = 1000 / mittel(l.slice(0, Math.max(1, Math.ceil(l.length / 100))));
    s.laengstes = l[0]!;
    s.js = mittel(m.bilder.map((x) => x.js));
    s.ruckler = m.bilder.map((b, i) => ({
      ms: b.dt, js: i ? m.bilder[i - 1]!.js : s.start!, nach: Math.max(0, b.t - b.dt - m.von) / 1000, was: i ? davor(m, b) : 'Start', stand: klopfer.stand(b.t - b.dt, b.t),
    }))
      .filter((x) => x.ms > 50).sort((x, y) => y.ms - x.ms).slice(0, 8);
    if (spannen.length > 20) {
      const k = jeBild(spannen, m.bilder.length + 1);
      s.gpu = Object.values(k).reduce((x, y) => x + y, 0);
      (s.durchgaenge ??= {})['im Lauf'] = k;
    }
    const { rest, run } = engine.dynamic.learned;
    s.bild = `${canvas.width}×${canvas.height}, Ruhe ×${zahl(rest, 2)}, Lauf ×${zahl(run, 2)}`;
    s.speicher = engine.speicher().gesamt;
    ({ module: s.module, befehle: s.befehle } = engine.spitzen());
    const u = engine.limits(); // counted on the dev server only
    if (u.textures > 16 || u.samplers > 16) s.notiz.push(`Shader ${u.name} braucht ${u.textures} Texturen, ${u.samplers} Sampler`);
    if (marken.spaet.length) s.notiz.push(`${marken.spaet.length} Shader erst im Lauf übersetzt: ${[...new Set(marken.spaet)].slice(0, 4).join(', ')}`);
    if (m.verdeckt) s.notiz.push('Seite war verdeckt, Bildrate unzuverlässig');
    if (spannen.length > 20) {
      gerade(s, 'Gegenproben');
      await frist(gegenproben(s), WARTEN, 'Gegenproben');
    }
  };

  /** The biggest machine of the room, standing still at full resolution: sharp, small, sharp, small. */
  const vergleiche = async (): Promise<void> => {
    const da = await fetch(`${import.meta.env.BASE_URL}${NUR_MESSLAUF}envs/${VERGLEICH}/env.json`, { method: 'HEAD' }).catch(() => null);
    const n = lauf.schritte?.find((s) => s.welt === VERGLEICH)?.level, level = LEVELS.find((l) => l.n === n);
    if (geraet() !== 'tablet' || !da?.ok || !(da.headers.get('content-type') ?? '').includes('json') || !level) return;
    const { dynamic } = engine, raum = (engine as unknown as { environment: { source: string } }).environment;
    lauf.vergleich = 'läuft';
    lauf.texturen = [];
    merke();
    dynamic.enabled = false;
    try {
      for (const klein of [false, true, false, true]) {
        kleineTexturen(klein);
        jetzt(`Vergleich der Texturen, ${klein ? 'kleine' : 'scharfe'}`);
        const t0 = performance.now();
        raum.source = ''; // otherwise the room counts as loaded
        await engine.setWorld(level.world);
        session.load(level);
        for (const { id: _id, ...p } of withIds(level.solution)) session.add(p);
        await engine.sync(session);
        engine.setCamera(level.camera ?? { target: [0, 0.1, 0], azimuth: 20, polar: 62, distance: 2.4 });
        await nochBilder(3);
        const laden = (performance.now() - t0) / 1000;
        await engine.ready();
        engine.post!.dynamic = 1; // a new one for every room
        await schneideMit(sekunden(WARM));
        uhr.an();
        const m = await schneideMit(sekunden(MESSEN)), spannen = await uhr.aus();
        lauf.texturen.push({ klein, laden, bilder: 1000 / (m.bilder.reduce((p, b) => p + b.dt, 0) / Math.max(1, m.bilder.length)),
          speicher: engine.speicher().gesamt, kosten: jeBild(spannen, m.bilder.length + 1) });
        merke();
      }
      lauf.vergleich = 'fertig';
    } finally {
      kleineTexturen(false);
      dynamic.enabled = true;
      jetzt('nach dem Vergleich der Texturen');
    }
  };
  const fertig = () => {
    jetzt('nach der Messung');
    void renderer.setAnimationLoop(null); // the results cover everything
  };
  return { miss, vergleiche, fertig, levels: LEVELS };
}

/** Puts the stopwatch on everything that takes time while a level opens. Only here; the game itself runs without it. */
async function beobachte(engine: InstanceType<typeof import('../render/engine.ts').Engine>, session: object): Promise<Marken> {
  const [{ KTX2Loader }, { MeshoptDecoder }, { SimWorld }] = await Promise.all([
    import('three/addons/loaders/KTX2Loader.js'), import('three/addons/libs/meshopt_decoder.module.js'), import('../sim/index.ts')]);
  const m = new Marken(), r = engine.renderer as unknown as { _nodes: object; backend: { device?: { queue: object } } };
  performance.setResourceTimingBufferSize(5000);
  m.horche(r._nodes, 'getForRender', 'Shader schreiben');
  m.horche(engine.cables, 'update', 'Kabel');
  m.horche(session, 'load', 'Physik');
  m.horche(SimWorld.prototype, 'step', 'Physik');
  m.horche(engine, 'render', 'Zeichnen');
  m.horche(KTX2Loader.prototype, '_createTexture', 'Texturen umwandeln');
  m.horche(MeshoptDecoder, 'decodeGltfBufferAsync', 'Modelle entpacken');
  const { device } = r.backend;
  if (device) {
    for (const f of ['createShaderModule', 'createRenderPipeline', 'createRenderPipelineAsync']) m.horche(device, f, 'Shader übersetzen');
    for (const f of ['writeTexture', 'writeBuffer', 'copyExternalImageToTexture']) m.horche(device.queue, f, 'Hochladen');
  }
  return m;
}

/** A lost graphics device or a hanging room leaves the page unusable; the next start continues behind it. */
function weiterNachNeustart(): void {
  lauf.verlassen = true;
  merke();
  location.reload();
}

export async function messlauf(): Promise<void> {
  document.querySelector('#laden')?.remove();
  document.documentElement.toggleAttribute('data-ohne-ui', true);
  document.head.append(stil);
  document.body.append(tafel);
  addEventListener('error', (e) => console.error('[messlauf]', e.message));

  const vonVorn = new URLSearchParams(location.search).get('messlauf') === 'neu', alt = lies();
  if (vonVorn) {
    if (alt?.schritte) {
      lauf = alt;
      lauf = { ...frisch(), davor: davon() };
    }
    // Only this once: the page may be loaded anew in between and then has to go on.
    const url = new URL(location.href);
    url.searchParams.set('messlauf', '');
    history.replaceState(null, '', url);
  }
  // Results of another day are old news; the page is opened to measure.
  if (alt && !vonVorn && Date.now() - (alt.zeit ?? 0) < 3_600_000) {
    lauf = alt;
    const mitten = lauf.schritte?.find((s) => s.stand === 'läuft');
    if (mitten) {
      mitten.stand = 'fehler';
      if (lauf.verlassen) mitten.notiz.push('Seite verlassen');
      else {
        lauf.neustarts++;
        mitten.notiz.push(`System hat die Seite neu geladen${mitten.gerade ? `: ${mitten.gerade}` : ''}`);
      }
    }
    if (lauf.vergleich === 'läuft') {
      lauf.vergleich = lauf.verlassen ? 'die Seite wurde dabei verlassen' : 'das System hat die Seite dabei neu geladen';
      if (!lauf.verlassen) lauf.neustarts++;
    }
    if ((lauf.verluste?.length ?? 0) >= GENUG) {
      for (const s of lauf.schritte ?? []) if (s.stand === 'offen') [s.stand, s.notiz] = ['fehler', [...s.notiz, 'nicht gemessen, die Grafik ging zu oft verloren']];
      lauf.schritte ??= [];
      lauf.vergleich ??= 'ausgelassen';
    }
    if (lauf.schritte && lauf.vergleich && !lauf.schritte.some((s) => s.stand === 'offen')) {
      merke();
      return ergebnis();
    }
  }
  lauf.verlassen = false;
  merke();
  addEventListener('pagehide', () => {
    lauf.verlassen = true;
    merke();
  });

  zeige('Ich sehe nach, ob es eine neuere Fassung gibt.');
  await alleDateien();
  ladeWenn(() => false);
  lauf.version = await version();
  zeige('Ich sehe nach, was das Gerät kann.');
  lauf.fehler = [];
  lauf.sparstufe = gemerkteStufe();
  immerVoll();
  await technik().catch((e: unknown) => lauf.fehler.push(text(e)));
  merke();
  try {
    const { miss, vergleiche, fertig, levels } = await frist(bereite(), WARTEN, 'Start der Grafik');
    lauf.schritte ??= ([...new Set(levels.map((l) => l.world))]).map((welt) => {
      const teile = (l: LevelDef) => l.fixed.length + l.solution.length;
      const level = levels.filter((l) => l.world === welt).sort((a, b) => teile(b) - teile(a))[0]!;
      return { welt, level: level.n, stand: 'offen', notiz: [] };
    });
    for (const [i, s] of lauf.schritte.entries()) {
      if (s.stand !== 'offen') continue;
      s.stand = 'läuft';
      merke();
      zeige(`${RAEUME[s.welt]}, Raum ${i + 1} von ${lauf.schritte.length}. Bitte nichts berühren und das Gerät nicht sperren.`);
      try {
        await miss(s);
        s.stand = 'fertig';
      } catch (e) {
        s.stand = 'fehler';
        s.notiz.push(text(e));
        if (/abgebrochen/.test(text(e))) return weiterNachNeustart();
      }
      merke();
    }
    if (!lauf.vergleich) {
      zeige(`${RAEUME[VERGLEICH]} mit scharfen und mit kleinen Texturen im Vergleich, noch eine Minute.`);
      await frist(vergleiche(), 2 * WARTEN, 'Vergleich').catch((e: unknown) => { lauf.vergleich = text(e); });
      lauf.vergleich ??= 'fertig';
    }
    fertig();
  } catch (e) {
    lauf.fehler.push(`Das Spiel startet nicht: ${text(e)}`);
  }
  merke();
  ergebnis();
}

/**
 * Measures the newest version, with all files on the device: loading times only mean something that way. If there is a
 * newer one on the server, the page reloads in here and comes back.
 */
async function alleDateien(): Promise<void> {
  const trotzdem = el('button', 'Nicht warten'), sagt = el('p', 'Ich sehe nach, ob es eine neuere Fassung gibt.');
  tafel.replaceChildren(el('h1', 'Messlauf'), sagt, trotzdem);
  const sag = () => {
    const v = vorrat(), n = neueVersionLaedt();
    if (neueVersion()) sagt.textContent = 'Neue Fassung geladen, ich starte sie.';
    else if (n !== null) sagt.textContent = `Lädt zuerst die neue Fassung: ${Math.floor(n * 100)} %`;
    else if (v.pausiert) sagt.textContent = 'Laden unterbrochen, es geht gleich weiter.';
    else if (v.aktiv && !v.fertig) sagt.textContent = `Lädt zuerst alle Dateien: ${Math.floor(v.anteil * 100)} %`;
  };
  const ab = [onVorrat(sag), onNeueVersion(sag), onNeueVersionLaedt(sag)];
  await Promise.race([
    new Promise<void>((r) => { trotzdem.onclick = () => r(); }),
    (async () => {
      await starteApp({ sofort: true });
      while (vorrat().aktiv && !vorrat().fertig) await new Promise((r) => setTimeout(r, 300)); // interrupted: the next round goes on
      if (neueVersion()) await new Promise((r) => setTimeout(r, 15_000)); // the reload is on its way
    })().catch(() => {}),
  ]);
  for (const f of ab) f();
}
