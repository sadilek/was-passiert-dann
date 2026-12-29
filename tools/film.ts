/**
 * Renders the shots of the opening film (docs/VORSPANN.md, edition `mix`) with the game's own engine, picture by picture.
 * The shots are described in src/film/einstellungen.ts. Cutting and sound: pipeline/film/schnitt.py.
 *
 *   npx tsx tools/film.ts --stufe roh                     every shot, 640×360, few sub-frames → pipeline/work/film/mix/roh/<name>.mkv
 *   tools/gpu.sh npx tsx tools/film.ts --stufe fein       final quality, 1920×1080
 *   --nur e4,e7           only these shots
 *   --bilder 0,20,40      stills instead of a clip → .shots/film/mix/<name>-<n>.png (and --aus <name> for a contact sheet)
 *   --frei datei.json     scouting: { "welt", "teile", "lauf", "blicke": [{ "t": 0, "pos", "ziel", "fov", "blende", "fokus" }] } or a list of these
 *   --groesse 960x540  --proben 24  --verschluss 0.5  --korn 0.012   override the level
 */
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import type { BrowserServer, Page } from 'playwright-core';
import { createLogger, createServer } from 'vite';

const STUFEN = {
  roh: { groesse: '640x360', proben: 8, korn: 0 },
  mittel: { groesse: '960x540', proben: 24, korn: 0.008 },
  fein: { groesse: '1920x1080', proben: 72, korn: 0.012 },
} as const;
const FPS = 24;

const a = process.argv.slice(2);
const opt = (k: string): string | undefined => {
  const i = a.indexOf(`--${k}`);
  return i < 0 ? undefined : a[i + 1];
};
const stufe = (opt('stufe') ?? 'roh') as keyof typeof STUFEN;
const grund = STUFEN[stufe];
const [b, h] = (opt('groesse') ?? grund.groesse).split('x').map(Number) as [number, number];
const proben = Number(opt('proben') ?? grund.proben);
const verschluss = Number(opt('verschluss') ?? 0.5);
const korn = Number(opt('korn') ?? grund.korn);
const bilder = opt('bilder')?.split(',').map(Number);
const work = `pipeline/work/film/mix/${stufe}`;
const shots = '.shots/film/mix';
mkdirSync(work, { recursive: true });
mkdirSync(shots, { recursive: true });
const t0 = Date.now();
const sag = (...x: unknown[]): void => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)} s]`, ...x);

/** Takes raw pictures (RGBA half floats, display values) and hands them to ffmpeg. */
class Empfang {
  private p: ChildProcess;
  private ende: Promise<void>;
  constructor(ausgabe: string[]) {
    this.p = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgbaf16le', '-s', `${b}x${h}`, '-r', String(FPS), '-i', '-', ...ausgabe], { stdio: ['pipe', 'inherit', 'inherit'] });
    this.ende = new Promise((ok, no) => this.p.on('close', (c) => (c ? no(new Error(`ffmpeg: ${c}`)) : ok())));
  }
  async nimm(daten: Buffer): Promise<void> {
    if (daten.length !== b * h * 8) throw new Error(`Bild hat ${daten.length} Byte statt ${b * h * 8}`);
    if (!this.p.stdin!.write(daten)) await new Promise((r) => this.p.stdin!.once('drain', r));
  }
  async schluss(): Promise<void> {
    this.p.stdin!.end();
    await this.ende;
  }
}
let empfang: Empfang | null = null;

/** Vite repeats every message of the page; once is enough. */
const leise = createLogger('error');
const laut = leise.error.bind(leise);
leise.error = (m, o) => { if (!m.includes('[console.')) laut(m, o); };

const server = await createServer({
  logLevel: 'error', customLogger: leise, server: { port: 0, hmr: false, watch: null },
  plugins: [{
    name: 'film',
    // The game draws a spark as the streak of 1/70 s. Here the open shutter draws it, and with both a pan turns streaks into diamonds.
    transform(code, id) {
      if (!id.includes('/render/vfx/sparks.ts')) return;
      if (!code.includes('1 / 70')) throw new Error('sparks.ts: Länge des Strichs nicht gefunden');
      return code.replace('1 / 70', '1 / 400');
    },
    configureServer(s) {
      s.middlewares.use('/__film', (req, res) => {
        const teile: Buffer[] = [];
        req.on('data', (d: Buffer) => teile.push(d));
        req.on('end', () => {
          empfang!.nimm(Buffer.concat(teile)).then(() => res.end('ok'), (e: Error) => {
            res.statusCode = 500;
            res.end(e.message);
          });
        });
      });
    },
  }],
});
await server.listen();
let code = 0;
let chrome: BrowserServer | null = null;
let page!: Page;
const seen = new Set<string>();
/** Rejects when a step takes longer than it ever should. */
const hoechstens = <T>(p: Promise<T>, ms: number, was: string): Promise<T> =>
  Promise.race([p, new Promise<never>((_, nein) => { setTimeout(() => nein(new Error(`${was}: keine Antwort`)), ms).unref(); })]);
/** Every shot gets a fresh browser: a second room in the same one never finishes loading. A Chrome that hangs is replaced. */
const seite = async (): Promise<void> => {
  for (let versuch = 1; ; versuch++) {
    try {
      const alt = chrome?.process();
      chrome = null;
      alt?.kill('SIGKILL'); // closing it politely sometimes takes for ever
      await oeffne();
      return;
    } catch (e) {
      sag(`Browser, Versuch ${versuch}:`, (e as Error).message.split('\n')[0]);
      if (versuch === 4) throw e;
    }
  }
};
/** Loads a shot; a browser that hangs in the middle of it is replaced as well. @returns its length in seconds */
const lade = async (name: string): Promise<number> => {
  for (let versuch = 1; ; versuch++) {
    try {
      return ((await hoechstens(page.evaluate(`film.lade('${name}')`), 60_000, name)) as { dauer: number }).dauer;
    } catch (e) {
      sag(`${name}, Versuch ${versuch}:`, (e as Error).message.split('\n')[0]);
      if (versuch === 3) throw e;
      await seite();
    }
  }
};
const oeffne = async (): Promise<void> => {
  chrome = await hoechstens(chromium.launchServer({
    channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
  }), 40_000, 'Start');
  page = await hoechstens(chromium.connect(chrome.wsEndpoint()).then((x) => x.newPage({ viewport: { width: b, height: h }, deviceScaleFactor: 1 })), 30_000, 'Verbindung');
  page.on('console', (m) => {
    const text = m.text().slice(0, a.includes('--spur') ? 3000 : 700);
    if (['error', 'warning'].includes(m.type()) && !seen.has(text)) sag(`[${m.type()}]`, text);
    seen.add(text);
  });
  page.on('pageerror', (e) => {
    code = 1;
    sag('[pageerror]', e.message, e.stack?.split('\n').slice(1, 4).join(' ') ?? '');
  });
  await hoechstens(page.goto(new URL(`src/film/film.html?dev&variante=plus&qualitaet=ultra&proben=${a.includes('--teuer') ? 1 : proben}` + (a.includes('--spur') ? '&spur' : ''), server.resolvedUrls!.local[0]!).href), 90_000, 'Seite');
  await hoechstens(page.waitForFunction('window.film?.bereit', undefined, { timeout: 0 }), 90_000, 'Spiel');
  await page.evaluate(`film.buehne.filmkorn = ${korn}`);
};
try {
  await seite();
  const alle = (await page.evaluate('film.EINSTELLUNGEN.map((e) => e.name)')) as string[];
  const wer = opt('frei') ? [] : (opt('nur')?.split(',') ?? alle);
  const g = JSON.stringify({ proben, verschluss });
  const stills: string[] = [];
  if (opt('frei')) {
    const plan = [JSON.parse(readFileSync(opt('frei')!, 'utf8'))].flat() as { welt: string; teile: object[]; lauf?: boolean; blicke: { t?: number }[] }[];
    for (const [i, f] of plan.entries()) {
      if (i) await seite();
      await page.evaluate(`film.frei(${JSON.stringify(f)})`);
      let da = 0;
      for (const [k, blick] of f.blicke.entries()) {
        const n = Math.max(da, Math.round((blick.t ?? 0) * FPS));
        await page.evaluate(`film.blick = ${JSON.stringify(blick)}, film.vor(${n - da})`);
        const datei = `${shots}/frei-${i}-${k}.png`;
        empfang = new Empfang(['-frames:v', '1', '-update', '1', '-pix_fmt', 'rgb24', datei]);
        await page.evaluate(`film.bild(${g})`);
        await empfang.schluss();
        stills.push(datei);
        da = n + 1;
      }
    }
  }
  for (const [i, name] of wer.entries()) {
    if (i) await seite();
    const dauer = await lade(name);
    sag(name, `geladen, ${dauer} s`);
    const t1 = Date.now();
    if (bilder) {
      let da = 0;
      for (const n of bilder) {
        await page.evaluate(`film.vor(${n - da})`);
        const f = `${shots}/${name}-${n}.png`;
        empfang = new Empfang(['-frames:v', '1', '-update', '1', '-pix_fmt', 'rgb24', f]);
        await page.evaluate(`film.bild(${g})`);
        await empfang.schluss();
        stills.push(f);
        da = n + 1;
      }
    } else {
      const roh = `${work}/${name}.teil.mkv`;
      empfang = new Empfang(['-c:v', 'ffv1', '-level', '3', '-slices', '16', '-pix_fmt', 'gbrp10le', roh]);
      const n = Math.round(dauer * FPS);
      for (let i = 0; i < n; i++) {
        await hoechstens(page.evaluate(`film.bild(${g})`), 180_000, `${name}, Bild ${i}`);
        if (i % 24 === 23) sag(name, `${i + 1}/${n}, ${((Date.now() - t1) / (i + 1)).toFixed(0)} ms je Bild`);
      }
      await empfang.schluss();
      renameSync(roh, `${work}/${name}.mkv`);
    }
    const proto = await page.evaluate('film.buehne.protokoll');
    writeFileSync(`${bilder ? shots : work}/${name}.json`, JSON.stringify(proto, null, 0).replaceAll('},', '},\n'));
    const e = opt('eval');
    if (e) sag('eval', JSON.stringify(await page.evaluate(e)));
  }
  if (stills.length) sag(stills.join(' '));
  const aus = opt('aus');
  if (aus && stills.length) {
    const cols = Number(opt('spalten') ?? Math.min(3, stills.length));
    const p = spawn('ffmpeg', ['-v', 'error', '-y', ...stills.flatMap((s) => ['-i', s]), '-filter_complex',
      `${stills.map((_, i) => `[${i}]scale=${opt('kachel') ?? 640}:-2,setsar=1[s${i}]`).join(';')};${stills.map((_, i) => `[s${i}]`).join('')}concat=n=${stills.length}:v=1,tile=${cols}x${Math.ceil(stills.length / cols)}:padding=4`,
      '-frames:v', '1', '-update', '1', '-q:v', '3', `${shots}/${aus}.jpg`], { stdio: 'inherit' });
    await new Promise((r) => p.on('close', r));
    sag(`${shots}/${aus}.jpg`);
  }
} catch (e) {
  code = 1;
  console.error(e);
} finally {
  (chrome as BrowserServer | null)?.process().kill('SIGKILL');
  await server.close();
}
process.exit(code);
