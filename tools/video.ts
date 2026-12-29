/**
 * The video about the game (public/video/was-passiert-dann.mp4) and the moving picture in the README
 * (docs/bilder/vorschau.webp): the title page, level 1 played with the mouse, and pieces of five other runs. Everything is
 * the real game, picture by picture on a clock that this file moves, so the video is smooth on any computer. The sound comes
 * from the game's own sound code (pipeline/audio/mix.ts).
 *
 *   npx tsx tools/video.ts               everything
 *   npx tsx tools/video.ts --nur kueche,labor     only these scenes again, the rest from the last time
 *   npx tsx tools/video.ts --nur -       only sound and cut
 *   --groesse 960x540                    a quick small one
 * Needs ffmpeg and img2webp (brew install ffmpeg webp).
 */
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import type { Page } from 'playwright-core';
import { createServer } from 'vite';
import type { DevApi } from '../src/game/devapi.ts';
import { spielblick } from './spielblick.ts';

declare global {
  interface Window { __game: DevApi; __uhr: { an(): void; schritt(ms: number): void; jetzt(): number }; __ton: [number, string][]; __zeiger: (x: number, y: number, zu: boolean) => void }
}

const FPS = 30, /** pictures per second in the README */ WPS = 12, WORK = 'pipeline/work/video';
const a = process.argv.slice(2);
const opt = (k: string): string | undefined => (a.includes(`--${k}`) ? a[a.indexOf(`--${k}`) + 1] : undefined);
const [B, H] = (opt('groesse') ?? '1920x1080').split('x').map(Number) as [number, number];
/** Small, so that the interface can still be read in the README. */
const FENSTER = { width: 1280, height: 720 };
const nur = opt('nur')?.split(',');
mkdirSync(WORK, { recursive: true });

/** Runs without interface: from second `von` to second `bis` of the reference solution, while the camera moves in a little. */
const LAEUFE = [
  { name: 'kueche', level: 12, von: 3.7, bis: 7.3, naeher: 0.9, dreh: 5 },
  { name: 'dachboden', level: 6, von: 0.7, bis: 4, naeher: 0.8, dreh: -6 },
  { name: 'labor', level: 14, von: 6, bis: 9.8, naeher: 0.92, dreh: 4 },
  { name: 'roboter', level: 62, von: 4.6, bis: 7.8, naeher: 0.86, dreh: 5 },
  { name: 'rakete', level: 20, von: 11.6, bis: 19.2, naeher: 0.97, dreh: 3, schluss: 4.4 },
];
/** Seconds left out after the bell of level 1. */
const SPRUNG = 1.2;
const NAMEN = ['titel', 'spielen', ...LAEUFE.map((l) => l.name)];

/** A clock for the page that only moves when told to: time, timers, frames and CSS animations. */
const UHR = `(() => {
  const jetzt = performance.now.bind(performance), datum = Date.now.bind(Date), raf = requestAnimationFrame.bind(window), caf = cancelAnimationFrame.bind(window);
  const st = setTimeout.bind(window), ct = clearTimeout.bind(window), si = setInterval.bind(window), ci = clearInterval.bind(window);
  let an = false, t = 0, basis = 0, id = 1e9, bilder = new Map();
  const wecker = new Map(), beginn = new WeakMap();
  performance.now = () => (an ? t : jetzt());
  Date.now = () => (an ? basis + t : datum());
  window.requestAnimationFrame = (f) => (an ? (bilder.set(++id, f), id) : raf(f));
  window.cancelAnimationFrame = (i) => (bilder.delete(i), caf(i));
  window.setTimeout = (f, ms = 0, ...x) => (an ? (wecker.set(++id, { f: () => f(...x), um: t + ms }), id) : st(f, ms, ...x));
  window.setInterval = (f, ms = 0, ...x) => (an ? (wecker.set(++id, { f: () => f(...x), um: t + ms, alle: Math.max(1, ms) }), id) : si(f, ms, ...x));
  window.clearTimeout = window.clearInterval = (i) => { wecker.delete(i); ct(i); ci(i); };
  window.__uhr = {
    an() { t = jetzt(); basis = datum() - t; an = true; },
    jetzt: () => t,
    schritt(ms) {
      t += ms;
      for (const [i, w] of [...wecker].sort((x, y) => x[1].um - y[1].um)) {
        if (w.um > t || !wecker.has(i)) continue;
        w.alle ? (w.um += w.alle) : wecker.delete(i);
        w.f();
      }
      const jetztDran = bilder;
      bilder = new Map();
      for (const f of jetztDran.values()) f(t);
      for (const q of document.getAnimations()) {
        if (!beginn.has(q)) { beginn.set(q, t - Number(q.currentTime ?? 0)); q.pause(); }
        const wo = t - beginn.get(q), ende = q.effect?.getComputedTiming().endTime ?? 0;
        if (Number.isFinite(Number(ende)) && wo >= Number(ende)) q.finish(); else q.currentTime = wo;
      }
    },
  };
})();`;

/** Instead of the sound: a list of what the interface wants to have played, and when. */
const STUMM = `window.__ton = []; export const createAudio = async () => ({ setVolume() {}, ui(n) { window.__ton.push([performance.now(), n]); }, setWorld() {}, canSpeak: () => false, async speak() { return 0; }, stopSpeaking() {} });`;

const ZEIGER = `(() => {
  const z = document.createElement('div');
  z.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;width:34px;height:44px;transform-origin:4px 3px;filter:drop-shadow(0 2px 3px #0009)';
  z.innerHTML = '<svg viewBox="0 0 17 22" width="34" height="44"><path d="M2 1.5v16l4-3.6 2.6 6 2.6-1.1-2.6-5.9h5.4z" fill="#fff" stroke="#111" stroke-width="1.2" stroke-linejoin="round"/></svg>';
  document.documentElement.append(z);
  window.__zeiger = (x, y, zu) => { z.style.transform = 'translate(' + (x - 4) + 'px,' + (y - 3) + 'px) scale(' + (zu ? 0.86 : 1) + ')'; };
})();`;

const server = await createServer({ logLevel: 'error', server: { port: 0, hmr: false, watch: null } });
await server.listen();
const url = server.resolvedUrls!.local[0]!;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--mute-audio'] });

/** One scene: a page of its own, and a file that takes its pictures. */
class Szene {
  bilder = 0;
  private maus: [number, number] = [FENSTER.width * 0.6, FENSTER.height * 0.62];
  private zu = false;
  private constructor(readonly name: string, readonly page: Page, private shot: () => Promise<Buffer>, private ff: ReturnType<typeof spawn>) {}

  static async auf(name: string, query: string): Promise<Szene> {
    const context = await browser.newContext({ viewport: FENSTER, deviceScaleFactor: B / FENSTER.width, locale: 'de-DE' });
    await context.addInitScript({ content: UHR });
    await context.route('**/src/audio/index.ts*', (r) => r.fulfill({ contentType: 'text/javascript', body: STUMM }));
    const page = await context.newPage();
    page.on('pageerror', (e) => console.log(`[${name}]`, e.message));
    await page.goto(new URL(`?dev&qualitaet=ultra${query}`, url).href);
    await page.waitForFunction(() => window.__game?.ready, undefined, { timeout: 240_000 });
    const cdp = await context.newCDPSession(page);
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'png', '-r', String(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-qp', '8', '-pix_fmt', 'yuv444p', `${WORK}/${name}.teil.mkv`], { stdio: ['pipe', 'inherit', 'inherit'] });
    return new Szene(name, page, async () => Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true })).data, 'base64'), ff);
  }
  /** Lets the clock run by one picture without taking it. */
  async schritt(vorher = ''): Promise<void> {
    await this.page.evaluate(`(async () => { ${vorher}; window.__uhr.schritt(${1000 / FPS}); await window.__game.engine.renderer.backend.device.queue.onSubmittedWorkDone(); })()`);
    await new Promise((r) => setTimeout(r, 12));
  }
  async bild(vorher = ''): Promise<void> {
    await this.schritt(vorher);
    const b = await this.shot();
    if (!this.ff.stdin!.write(b)) await new Promise((r) => this.ff.stdin!.once('drain', r));
    this.bilder++;
  }
  async warte(s: number): Promise<void> {
    for (let i = Math.round(s * FPS); i > 0; i--) await this.bild();
  }
  /** Moves the pointer like a hand: slowly off, slowly in. */
  async hin(x: number, y: number, s: number): Promise<void> {
    const [x0, y0] = this.maus, n = Math.max(1, Math.round(s * FPS));
    for (let i = 1; i <= n; i++) {
      const u = i / n, k = u * u * u * (u * (6 * u - 15) + 10);
      this.maus = [x0 + (x - x0) * k, y0 + (y - y0) * k - Math.sin(Math.PI * k) * Math.min(40, Math.abs(x - x0) * 0.06)];
      await this.page.mouse.move(...this.maus);
      await this.bild(`window.__zeiger?.(${this.maus[0]}, ${this.maus[1]}, ${this.zu})`);
    }
  }
  async druck(zu: boolean): Promise<void> {
    this.zu = zu;
    await (zu ? this.page.mouse.down() : this.page.mouse.up());
    await this.bild(`window.__zeiger?.(${this.maus[0]}, ${this.maus[1]}, ${zu})`);
  }
  async fertig(dazu: Record<string, unknown> = {}): Promise<void> {
    this.ff.stdin!.end();
    await new Promise<void>((ok, nein) => this.ff.on('close', (c) => (c ? nein(new Error('ffmpeg')) : ok())));
    renameSync(`${WORK}/${this.name}.teil.mkv`, `${WORK}/${this.name}.mkv`);
    writeFileSync(`${WORK}/${this.name}.json`, JSON.stringify({ dauer: this.bilder / FPS, ...dazu }));
    console.log(`${this.name}: ${(this.bilder / FPS).toFixed(1)} s`);
    await this.page.context().close();
  }
}
const ruhig = (p: Page) => p.waitForFunction(() => !window.__game.app!.busy && !window.__game.app!.touring && !document.querySelector('#laden:not(.fertig)'), undefined, { timeout: 240_000 });

async function titel(): Promise<void> {
  const s = await Szene.auf('titel', '&ui=1');
  await ruhig(s.page);
  await s.page.waitForTimeout(2500);
  await s.page.evaluate(() => window.__uhr.an());
  for (let i = 0; i < 6; i++) await s.schritt();
  await s.warte(3.2);
  await s.fertig();
}

async function spielen(): Promise<void> {
  const s = await Szene.auf('spielen', '&ui=1&level=1'), { page } = s;
  await ruhig(page);
  await page.waitForTimeout(3500);
  await page.evaluate(ZEIGER);
  await page.evaluate(() => window.__uhr.an());
  for (let i = 0; i < 4; i++) await s.schritt();
  await page.evaluate(() => void (window.__ton.length = 0));
  const null_ = await page.evaluate(() => window.__uhr.jetzt());
  await s.hin(560, 470, 0.5);
  const sol = await page.evaluate(() => window.__game.session.level.solution);
  for (const p of sol) {
    const b = (await page.locator('.teile .teil').first().boundingBox())!;
    await s.hin(b.x + b.width / 2, b.y + b.height / 2, 0.55);
    await s.druck(true);
    const [x, y] = await page.evaluate((q) => window.__game.pixel(q.x, q.y, q.z), p);
    await s.hin(x, y, 1);
    const dreh = () => page.evaluate((yaw) => {
      const c = window.__game.app!.bench.carry!;
      return (((yaw - (c.spot?.[0] ?? c.want).yaw) % 360) + 360) % 360;
    }, p.yaw);
    for (let i = 0; i < 24 && await dreh(); i++) {
      await page.mouse.wheel(0, 100);
      await s.warte(0.1);
    }
    await s.warte(0.15);
    await s.druck(false);
    await s.warte(0.3);
  }
  const da = await page.evaluate(() => window.__game.session.placements.length);
  if (da !== sol.length) throw new Error(`${da} von ${sol.length} Teilen liegen`);
  const k = (await page.locator('.startknopf').boundingBox())!;
  await s.hin(k.x + k.width / 2, k.y + k.height / 2, 0.6);
  await s.druck(true);
  await s.druck(false);
  const los = s.bilder / FPS;
  await s.hin(k.x - 30, k.y + k.height + 60, 0.8); // out of the way
  for (let i = 0; !await page.evaluate(() => window.__game.session.phase === 'won'); i++) {
    if (i > 25 * FPS) throw new Error('Level 1 nicht geschafft');
    await s.bild();
  }
  // Between the bell and the card with the stars nothing moves any more: cut.
  await s.warte(1.1);
  const schnitt = s.bilder / FPS;
  for (let i = 0; i < SPRUNG * FPS; i++) await s.schritt();
  await s.warte(2.9);
  await s.fertig({ los, ton: (await page.evaluate(() => window.__ton)).map(([t, n]) => [(t - null_) / 1000, n] as const).map(([t, n]) => [t > schnitt ? Math.max(schnitt, t - SPRUNG) : t, n]) });
}

async function lauf(l: (typeof LAEUFE)[number]): Promise<void> {
  const { pose } = (await spielblick(browser, url, [l.level], { width: 1600, height: 900 }))[0]!;
  const s = await Szene.auf(l.name, ''), { page } = s, dauer = l.bis - l.von;
  const blick = (u: number) => `window.__game.camera(${JSON.stringify({ ...pose, azimuth: pose.azimuth + l.dreh * (u - 0.5), distance: pose.distance * (1 + (l.naeher - 1) * u) })})`;
  await page.evaluate(`(async () => { const g = window.__game; await g.level(${l.level}); ${blick(0)}; const ok = await g.solve(); if (ok.includes(false)) throw new Error('Lösung abgelehnt'); })()`);
  await page.waitForTimeout(2500);
  await page.evaluate(() => window.__uhr.an());
  for (let i = 0; i < 10; i++) await s.schritt();
  await page.evaluate(() => window.__game.start());
  for (let i = Math.round(l.von * FPS); i > 0; i--) await s.schritt(`window.__game.advance(${1 / FPS})`);
  if (l.schluss) {
    await page.evaluate(`(() => {
      const d = document.createElement('div');
      d.id = 'schluss';
      d.style.cssText = 'position:fixed;inset:0;z-index:99;opacity:0;display:grid;place-content:center;text-align:center;color:#f6efdf;background:radial-gradient(ellipse at center,#0b1018e0,#0b1018a0);font-family:Alegreya Sans';
      d.innerHTML = '<div style="font:400 7.4rem/1.05 Federo">Was passiert dann?</div><div style="font-size:2.3rem;margin-top:1.6rem">120 Levels, fünf Räume, echte Physik. Kostenlos im Browser.</div><div style="font-size:2rem;margin-top:1rem;color:#e3c27a">sadilek.github.io/was-passiert-dann</div>';
      document.body.append(d);
      return Promise.all(['7rem Federo', '2rem "Alegreya Sans"'].map((f) => document.fonts.load(f, 'Wäü')));
    })()`);
  }
  const n = Math.round(dauer * FPS);
  for (let i = 0; i < n; i++) {
    const u = i / n, k = l.schluss ? Math.min(1, Math.max(0, (i / FPS - l.schluss) / 0.8)) : 0;
    await s.bild(`${blick(u * u * (3 - 2 * u))}; window.__game.advance(${1 / FPS}); ${l.schluss ? `document.querySelector('#schluss').style.opacity = ${k * k * (3 - 2 * k)}` : ''}`);
  }
  await s.fertig();
}

const run = (cmd: string, args: string[], env: Record<string, string> = {}) => {
  const r = spawnSync(cmd, args, { stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, ...env } });
  if (r.status !== 0) throw new Error(`${cmd} ${args[0]}: ${r.status}`);
};

let code = 0;
try {
  for (const name of NAMEN) {
    if (nur && !nur.includes(name) && existsSync(`${WORK}/${name}.mkv`)) continue;
    const l = LAEUFE.find((x) => x.name === name);
    await (name === 'titel' ? titel() : name === 'spielen' ? spielen() : lauf(l!));
  }
} catch (e) {
  code = 1;
  console.error(e);
} finally {
  await browser.close();
  await server.close();
}
if (code) process.exit(code);

// ---------------------------------------------------------------- sound and cut

const info = Object.fromEntries(NAMEN.map((n) => [n, JSON.parse(readFileSync(`${WORK}/${n}.json`, 'utf8')) as { dauer: number; los?: number; ton?: [number, string][] }]));
const anfang: Record<string, number> = {};
let gesamt = 0;
for (const n of NAMEN) {
  anfang[n] = gesamt;
  gesamt += info[n]!.dauer;
}
const VOR = 1; // seconds before the start in the sound of a run
const jobs: Record<string, object> = {
  // One piece of music for all of it: that of the observatory, which grows when the run starts and celebrates when the rocket flies.
  'video-musik': { what: 20, fassung: 'plus', build: anfang['rakete']! - LAEUFE.at(-1)!.von, seconds: gesamt + 1, volume: { musik: 0.75, effekte: 0, raum: 0, stimme: 0 } },
  'video-spielen': { what: 1, fassung: 'plus', build: info['spielen']!.los!, seconds: info['spielen']!.dauer + 0.5, ui: info['spielen']!.ton!.filter(([, n]) => n !== 'start'), volume: { musik: 0, effekte: 0.95, raum: 0.4, stimme: 0 } },
  ...Object.fromEntries(LAEUFE.map((l) => [`video-${l.name}`, { what: l.level, fassung: 'plus', build: VOR, seconds: VOR + l.bis + 0.5, volume: { musik: 0, effekte: 0.95, raum: 0.4, stimme: 0 } }])),
};
writeFileSync(`${WORK}/ton.json`, JSON.stringify(jobs));
run('npx', ['tsx', 'pipeline/audio/mix.ts', '--datei', `${WORK}/ton.json`]);

const TON = 'pipeline/work/audio/mix';
const stimmen = [
  { datei: 'video-musik', ab: 0, um: 0, dauer: gesamt },
  { datei: 'video-spielen', ab: 0, um: anfang['spielen']!, dauer: info['spielen']!.dauer },
  ...LAEUFE.map((l) => ({ datei: `video-${l.name}`, ab: VOR + l.von, um: anfang[l.name]!, dauer: l.bis - l.von })),
];
const n = NAMEN.length, ziel = `${WORK}/was-passiert-dann.mp4`;
run('ffmpeg', ['-v', 'error', '-y', ...stimmen.flatMap((s) => ['-i', `${TON}/${s.datei}.wav`]), '-filter_complex', [
  ...stimmen.map((s, i) => `[${i}:a]atrim=${s.ab}:${s.ab + s.dauer},asetpts=PTS-STARTPTS${i ? `,afade=t=in:d=0.08,afade=t=out:st=${s.dauer - 0.15}:d=0.15` : ''},adelay=${Math.round(s.um * 1000)}:all=1[t${i}]`),
  `${stimmen.map((_, i) => `[t${i}]`).join('')}amix=inputs=${stimmen.length}:normalize=0:duration=longest,atrim=0:${gesamt},afade=t=out:st=${gesamt - 1.2}:d=1.2[a]`,
].join(';'), '-map', '[a]', '-c:a', 'pcm_f32le', `${WORK}/ton.wav`]);
const laut = Number(/I:\s+(-[\d.]+) LUFS\s+Threshold/.exec(spawnSync('ffmpeg', ['-hide_banner', '-i', `${WORK}/ton.wav`, '-af', 'ebur128=framelog=quiet', '-f', 'null', '-'], { encoding: 'utf8' }).stderr)?.[1]);
if (!laut) throw new Error('Lautheit nicht gemessen');
run('ffmpeg', ['-v', 'error', '-y', ...NAMEN.flatMap((x) => ['-i', `${WORK}/${x}.mkv`]), '-i', `${WORK}/ton.wav`, '-filter_complex', [
  `${NAMEN.map((_, i) => `[${i}:v]`).join('')}concat=n=${n}:v=1,fade=t=in:d=0.4,fade=t=out:st=${gesamt - 0.7}:d=0.7,format=yuv420p[v]`,
  `[${n}:a]volume=${-16 - laut}dB,aresample=192000,alimiter=limit=0.7:level=false,aresample=48000[a]`,
].join(';'), '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-profile:v', 'high', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', '-metadata', 'title=Was passiert dann?', ziel]);
// The moving picture: silent, small, without the title page, which stands still for too long.
rmSync(`${WORK}/vorschau`, { recursive: true, force: true });
mkdirSync(`${WORK}/vorschau`);
run('ffmpeg', ['-v', 'error', '-y', '-ss', String(anfang['spielen']! + 0.3), '-i', ziel, '-vf', `fps=${WPS},scale=720:-2:flags=lanczos`, `${WORK}/vorschau/%04d.png`]);
run('img2webp', ['-loop', '0', '-mixed', '-kmin', '30', '-kmax', '60', '-lossy', '-q', '64', '-m', '5', '-d', String(Math.round(1000 / WPS)), ...readdirSync(`${WORK}/vorschau`).sort().map((f) => `${WORK}/vorschau/${f}`), '-o', `${WORK}/vorschau.webp`]);
if (B === 1920) {
  mkdirSync('public/video', { recursive: true });
  copyFileSync(ziel, 'public/video/was-passiert-dann.mp4');
  copyFileSync(`${WORK}/vorschau.webp`, 'docs/bilder/vorschau.webp');
}
console.log(`${ziel}: ${gesamt.toFixed(1)} s, ${(statSync(ziel).size / 1e6).toFixed(1)} MB; Vorschau ${(statSync(`${WORK}/vorschau.webp`).size / 1e6).toFixed(1)} MB`);
process.exit(0);
