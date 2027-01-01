/**
 * Plays the real game in headless Chrome with real input events and checks what the player would notice.
 *
 *   npx tsx tools/ui-test.ts                     all tests
 *   npx tsx tools/ui-test.ts --nur maus,tasten   some of them (names see TESTS)
 *   npx tsx tools/ui-test.ts --bilder            screenshots of every screen in every window format → .shots/ui/
 *   npx tsx tools/ui-test.ts --bilder --format ipad-hoch,1280 --schirm bau,karte --fassung pur
 *   npx tsx tools/ui-test.ts --nur finger --mitschnitt    with pictures of every step
 *   npx tsx tools/ui-test.ts --etappen 1         as if so many stages of the second notebook were delivered (stand-ins)
 *   --url http://127.0.0.1:5173                  use a running dev server       --sichtbar   show the browser
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import type { Browser, BrowserContext, Locator, Page } from 'playwright-core';
import { createServer } from 'vite';
import type { DevApi } from '../src/game/devapi.ts';
import { supportHeights } from '../src/sim/index.ts';
import type { Placement } from '../src/sim/index.ts';
import { platzhalter } from './platzhalter.ts';

declare global {
  interface Window { __game: DevApi; __wand: string[] }
}

const argv = process.argv.slice(2);
const opt = (k: string, d = '') => {
  const i = argv.indexOf(`--${k}`);
  return i < 0 ? d : (argv[i + 1] ?? '');
};
const list = (k: string) => opt(k).split(',').filter(Boolean);
const OUT = opt('out', '.shots/ui');
const KEY = 'was-passiert-dann';

let url = opt('url');
const server = url ? null : await createServer({ logLevel: 'silent', server: { port: 0, hmr: false, watch: null } });
if (server) {
  await server.listen();
  url = server.resolvedUrls!.local[0]!;
}
const browser: Browser = await chromium.launch({
  channel: 'chrome', headless: !argv.includes('--sichtbar'),
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});

// ---------------------------------------------------------------- helpers

/**
 * Stand-ins for the drawings and for the sound, so that the interface can be tested without the real files. A text that
 * is spoken takes a minute, one that is written (edition `pur`) eight seconds.
 */
async function extras(context: BrowserContext): Promise<void> {
  const size = (id: string) => (id.startsWith('level') ? [1200, 900] : /raum|etappe/.test(id) ? [1400, 700] : /titel|abspann/.test(id) ? [1600, 900] : [900, 900]) as [number, number];
  const ids = ['titel', 'abspann', 'haende', 'ruecken', 'handschuhe', ...['werkstatt', 'dachboden', 'kueche', 'labor', 'sternwarte'].map((w) => `raum-${w}`),
    ...Array.from({ length: 120 }, (_, i) => `level-${String(i + 1).padStart(2, '0')}`), ...Array.from({ length: 10 }, (_, i) => `etappe-${String(i + 1).padStart(2, '0')}`)];
  await context.route('**/illustrationen/**', (route) => {
    const [edition, name] = route.request().url().split('/').slice(-2) as [string, string];
    if (name === 'index.json') return route.fulfill({ json: Object.fromEntries(ids.map((id) => [id, { datei: `${id}.svg`, breite: size(id)[0], hoehe: size(id)[1], alt: `Zeichnung ${id}` }])) });
    const [w, H] = size(name.replace('.svg', ''));
    const lines = Array.from({ length: 26 }, (_, i) => `<path d="M${w * 0.05 + (i * w) / 30} ${H * 0.86 - ((i * 97) % (H * 0.5))}q30-60 60 8t70 30" />`).join('');
    const wash = edition === 'plus' ? `<ellipse cx="${w * 0.45}" cy="${H * 0.6}" rx="${w * 0.36}" ry="${H * 0.26}" fill="#7f95ad" opacity=".55"/>` : '';
    return route.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${H}" width="${w}" height="${H}"><rect width="${w}" height="${H}" fill="#fff"/>${wash}<g fill="none" stroke="#111" stroke-width="7" stroke-linecap="round"><path d="M${w * 0.03} ${H * 0.9}h${w * 0.94}M${w * 0.2} ${H * 0.9}V${H * 0.4}h${w * 0.2}v${H * 0.5}"/>${lines}</g></svg>` });
  });
  await context.route('**/src/audio/index.ts*', (route) => route.fulfill({ contentType: 'text/javascript', body: `
    const said = window.__gesagt = [];
    export const createAudio = async () => ({
      setVolume(kind, v) { said.push(kind + '=' + v); }, ui() {}, setWorld() {},
      canSpeak: (id) => /^(level|raum|brief|abspann|band|etappe|post|noch)/.test(id) && id !== 'raum-kueche',
      async speak(id) { said.push(id); return /variante=pur/.test(location.search) ? 8 : 60; },
      stopSpeaking() { said.push('still'); },
    });` }));
}

/** Test films with a running clock, 28 s each: `pur` in grey, the others in colour. Without ffmpeg there are none. */
let samples: Record<string, Buffer> | null | undefined;
function sampleFilms(): Record<string, Buffer> | null {
  if (samples !== undefined) return samples;
  const dir = mkdtempSync(join(tmpdir(), 'wpd-film-'));
  try {
    samples = Object.fromEntries(['mix', 'pur', 'plus'].map((v) => {
      const file = join(dir, `${v}.mp4`);
      const r = spawnSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=24', '-f', 'lavfi', '-i', 'sine=frequency=220', '-t', '28', '-vf', v === 'pur' ? 'hue=s=0' : 'null',
        '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '32', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', file]);
      if (r.status !== 0) throw new Error('ffmpeg');
      return [v, readFileSync(file)];
    }));
  } catch {
    samples = null;
  }
  rmSync(dir, { recursive: true, force: true });
  return samples;
}
/** Serves these films, or none at all. */
async function films(context: BrowserContext, some: Record<string, Buffer> | null): Promise<void> {
  await context.route('**/film/**', (route) => {
    const q = route.request();
    const file = some?.[q.url().split('/').at(-2)!];
    if (!file) return route.fulfill({ status: 404, contentType: 'text/plain', body: '' });
    const headers = { 'content-type': 'video/mp4', 'accept-ranges': 'bytes' };
    if (q.method() === 'HEAD') return route.fulfill({ status: 200, headers, body: '' });
    const m = /bytes=(\d+)-(\d*)/.exec(q.headers()['range'] ?? '');
    const from = m ? Number(m[1]) : 0;
    const to = m?.[2] ? Number(m[2]) : file.length - 1;
    return route.fulfill({ status: m ? 206 : 200, headers: { ...headers, ...(m ? { 'content-range': `bytes ${from}-${to}/${file.length}` } : {}) }, body: file.subarray(from, to + 1) });
  });
}

/** The game asks a list from the build which optional files exist (src/app/vorhanden.ts): the stand-ins belong there too. */
async function listed(context: BrowserContext, o: { drawings: boolean; films?: Record<string, Buffer> | null }): Promise<void> {
  await context.route(/virtual:vorhanden/, async (route) => {
    const text = await (await route.fetch()).text();
    let files = JSON.parse(/\[.*\]/s.exec(text)![0]) as string[];
    if (o.films !== undefined) files = [...files.filter((f) => !f.startsWith('film/')), ...Object.keys(o.films ?? {}).map((v) => `film/${v}/vorspann.mp4`)];
    if (o.drawings) files.push('illustrationen/pur/index.json', 'illustrationen/plus/index.json');
    return route.fulfill({ contentType: 'text/javascript', body: `export default ${JSON.stringify(files)}` });
  });
}

class Player {
  errors: string[] = [];
  constructor(readonly page: Page, readonly context: BrowserContext) {
    page.on('pageerror', (e) => this.errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && !/404|Failed to load resource/.test(m.text()) && this.errors.push(m.text().slice(0, 300)));
  }
  static async open(query: string, o: { width?: number; height?: number; touch?: boolean; scale?: number; save?: unknown; extras?: boolean; films?: Record<string, Buffer> | null; calm?: boolean; gate?: boolean; /** So many stages of the second notebook are delivered, with stand-ins for their levels. */ stages?: number; /** Edition chosen in an older version of the game. */ old?: string; /** Every picture for the walls takes this long (ms); what hangs there is noted for every frame that shows the room. */ wand?: number; /** A graphics card that reads neither ASTC nor ETC2, like those of most computers. */ bc?: boolean } = {}): Promise<Player> {
    const context = await browser.newContext({
      viewport: { width: o.width ?? 1280, height: o.height ?? 720 }, hasTouch: o.touch ?? false, isMobile: o.touch ?? false,
      deviceScaleFactor: o.scale ?? 1, reducedMotion: o.calm ? 'reduce' : 'no-preference', locale: 'de-DE', permissions: ['clipboard-read', 'clipboard-write'],
    });
    const samples = o.extras ?? argv.includes('--muster');
    if (samples) await extras(context);
    if (o.films !== undefined) await films(context, o.films);
    const stages = o.stages ?? (argv.includes('--etappen') ? Number(opt('etappen')) : undefined);
    if (stages !== undefined) await platzhalter(context, stages);
    if (samples || o.films !== undefined) await listed(context, { drawings: samples, films: o.films });
    if (o.bc) await context.addInitScript({ content: `
      const all = Object.getOwnPropertyDescriptor(GPUAdapter.prototype, 'features').get;
      Object.defineProperty(GPUAdapter.prototype, 'features', { get() { return new Set([...all.call(this)].filter((f) => !/astc|etc2/.test(f))); } });` });
    // Every evaluate() of Playwright counts as a gesture of the player.
    if (o.gate) await context.addInitScript(() => Object.defineProperty(navigator, 'userActivation', { value: { hasBeenActive: false } }));
    if (o.save !== undefined) {
      const text = typeof o.save === 'string' ? o.save : JSON.stringify(o.save);
      await context.addInitScript(([k, v]) => {
        if (!sessionStorage.getItem('gesetzt')) localStorage.setItem(k!, v!);
        sessionStorage.setItem('gesetzt', '1');
      }, [KEY, text]);
    }
    if (o.old) await context.addInitScript((v) => sessionStorage.getItem('alt') ?? (sessionStorage.setItem('alt', '1'), localStorage.setItem('wpd.variante', v)), o.old);
    if (o.wand) {
      await context.route('**/illustrationen/plus/wand/**', async (route) => {
        await new Promise((r) => setTimeout(r, o.wand));
        await route.continue();
      });
      // As text: the compiler would put helpers into a function that do not exist in the page.
      await context.addInitScript({ content: `
        window.__wand = [];
        (function look() {
          requestAnimationFrame(look);
          const all = window.__game?.engine?.environment?.pictures?.pictures;
          if (!all?.length || document.querySelector('#laden:not(.fertig), .vorhang.zu')) return;
          window.__wand.push(all.map((q) => q.id + ':' + (q.material.plusMap.image.width > 1 ? q.material._plusMix : 0)).join(' '));
        })();` });
    }
    const p = new Player(await context.newPage(), context);
    await p.page.goto(new URL(`?dev&ui=1${o.touch ? '&geraet=tablet' : ''}${opt('fassung') && `&variante=${opt('fassung')}`}${query}`, url).href);
    if (o.gate) await p.page.locator('#laden.bereit').waitFor({ timeout: 240_000 });
    else await p.ready(/&level=\d+/.test(query) ? Number(/&level=(\d+)/.exec(query)![1]) : undefined);
    return p;
  }
  /** Opens level 1 and returns while the opening flight is still running. */
  static async early(): Promise<Player> {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'de-DE' });
    const p = new Player(await context.newPage(), context);
    await p.page.goto(new URL('?dev&ui=1&level=1', url).href);
    await p.page.waitForFunction(() => window.__game?.app?.touring && !document.querySelector('#laden:not(.fertig)'), undefined, { timeout: 240_000 });
    return p;
  }
  /** Waits until the game can be played, with the level `n` on the table: on a busy machine the level before still stands there for a while. */
  async ready(n?: number): Promise<void> {
    await this.page.waitForFunction((k) => window.__game?.ready && !window.__game.app!.busy && !window.__game.app!.touring && !document.querySelector('#laden:not(.fertig)')
      && (k === undefined || window.__game.session.level?.n === k), n, { timeout: 240_000 });
    // Let the opening flight finish: tests aim at things on the table.
    await this.still();
  }
  /** An empty table in "Freies Bauen", or one with these parts. Independent of what the levels look like. */
  static async table(parts: Omit<Placement, 'id'>[] = [], o: Parameters<typeof Player.open>[1] = {}): Promise<Player> {
    const p = await Player.open('&alle=1', o);
    await p.page.evaluate((l) => window.__game.app!.openSandbox({ world: 'werkstatt', parts: l }), parts);
    await p.ready();
    return p;
  }
  /** Shelf position of a part; opens its compartment in "Freies Bauen", a level has none. */
  async shelf(part: string): Promise<[number, number]> {
    for (const t of [null, ...await this.page.locator('.faecher button:enabled').all()]) {
      await t?.click();
      const b = this.page.locator(`.teile .teil[data-part=${part}]`);
      if (await b.count()) {
        await b.scrollIntoViewIfNeeded();
        const r = (await b.boundingBox())!;
        return [r.x + r.width / 2, r.y + r.height / 2];
      }
    }
    throw new Error(`${part} fehlt in der Leiste`);
  }
  /** Degrees the part in the hand still has to turn, 0…359. */
  turnsTo = (yaw: number) => this.page.evaluate((y) => {
    const c = window.__game.app!.bench.carry!;
    return ((((y - (c.spot?.[0] ?? c.want).yaw) % 360) + 360) % 360);
  }, yaw);
  /** Waits until the camera has been at rest for a moment. */
  async still(): Promise<void> {
    await this.page.evaluate(async () => {
      const cam = window.__game.engine.camera;
      let key = '';
      for (let same = 0, n = 0; same < 20 && n < 900; n++) {
        await new Promise((r) => requestAnimationFrame(r));
        const now = [...cam.position.toArray(), ...cam.quaternion.toArray()].map((v) => v.toFixed(4)).join();
        same = now === key ? same + 1 : 0;
        key = now;
      }
    });
  }
  pixel = (x: number, y: number, z: number) => this.page.evaluate(([a, b, c]) => window.__game.pixel(a!, b!, c!), [x, y, z]);
  where = (id: string) => this.page.evaluate((i) => window.__game.where(i), id);
  parts = () => this.page.evaluate(() => window.__game.session.placements.map((p) => ({ ...p })));
  phase = () => this.page.evaluate(() => window.__game.session.phase);
  async tray(i = 0): Promise<[number, number]> {
    const b = (await this.page.locator('.teile .teil').nth(i).boundingBox())!;
    return [b.x + b.width / 2, b.y + b.height / 2];
  }
  async drag(from: [number, number], to: [number, number], o: { hold?: boolean; steps?: number } = {}): Promise<void> {
    const m = this.page.mouse;
    await m.move(...from);
    await m.down();
    await m.move(...to, { steps: o.steps ?? 12 });
    await this.frames(2);
    if (!o.hold) await m.up();
    await this.frames(2);
  }
  /** Way for a finger or the mouse that turns the selected part by its knob: around the part, wherever the knob is. */
  knob = (degrees: number) => this.page.evaluate((deg) => {
    const { app } = window.__game;
    const p = app!.editor.get(app!.editor.selected)!;
    const b = document.querySelector('.knauf.drehen')!.getBoundingClientRect();
    const from: [number, number] = [b.x + b.width / 2, b.y + b.height / 2];
    const k = app!.stage.onPlane(...from, p.y)!;
    const [x, z, a] = [k.x - p.x, k.z - p.z, (deg * Math.PI) / 180];
    const to = app!.stage.project({ x: p.x + x * Math.cos(a) + z * Math.sin(a), y: p.y, z: p.z - x * Math.sin(a) + z * Math.cos(a) });
    return { from, to: [to.x, to.y] as [number, number] };
  }, degrees);
  frames = (n: number) => this.page.evaluate(async (k) => {
    for (let i = 0; i < k; i++) await new Promise((r) => requestAnimationFrame(r));
  }, n);
  camera = () => this.page.evaluate(() => window.__game.engine.camera.position.toArray().map((v) => Math.round(v * 1000) / 1000).join());
  async solved(): Promise<void> {
    await this.page.waitForFunction(() => window.__game.session.phase === 'won', undefined, { timeout: 40_000 });
    await this.page.locator('.karte').waitFor({ state: 'visible' });
  }
  async close(): Promise<void> {
    check(this.errors.length === 0, `keine Fehler in der Konsole ${[...new Set(this.errors.map((e) => e.split('\n')[0]!.slice(0, 160)))].slice(0, 3).join(' | ')}`);
    await this.context.close();
  }
}

let failures = 0;
function check(ok: boolean, what: string): void {
  if (!ok) failures++;
  if (!ok || argv.includes('--laut')) console.log(`   ${ok ? '✓' : '✗ FEHLER'} ${what}`);
}
const same = (a: Omit<Placement, 'id'>, b: Omit<Placement, 'id'>) => near(a.x, b.x) && near(a.z, b.z) && (a.yaw - b.yaw) % 360 === 0;
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/** Where the level's reference solution wants its parts, grouped by shelf slot. */
const solution = (p: Player) => p.page.evaluate(() => {
  const l = window.__game.session.level;
  return l.solution.map((s) => ({ ...s, slot: l.inventory.findIndex((i) => i.part === s.part && Object.entries(i.params ?? {}).every(([k, v]) => (s.params ?? {})[k] === v)) }));
});

/** Synthetic fingers through the DevTools protocol; Playwright itself can only tap. */
async function fingers(p: Player) {
  const cdp = await p.context.newCDPSession(p.page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', pts: [number, number][]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  return {
    send,
    async drag(from: [number, number], to: [number, number], end = true) {
      await send('touchStart', [from]);
      for (let i = 1; i <= 14; i++) {
        await send('touchMove', [[from[0] + ((to[0] - from[0]) * i) / 14, from[1] + ((to[1] - from[1]) * i) / 14]]);
        await p.frames(1);
      }
      await p.frames(2);
      if (end) await send('touchEnd', []);
      await p.frames(2);
    },
    /** Circles a second finger around the one that carries, until the part has turned as far as wanted. */
    async twist(at: [number, number], enough: () => Promise<boolean>) {
      const spot = (deg: number): [number, number] => [at[0] + 90 * Math.cos((deg * Math.PI) / 180), at[1] + 90 * Math.sin((deg * Math.PI) / 180)];
      await send('touchStart', [at, spot(0)]);
      for (let deg = 18; deg < 1500 && !(await enough()); deg += 18) {
        await send('touchMove', [at, spot(deg)]);
        await p.frames(1);
      }
    },
  };
}

/** The notebook lies open, and no leaf is turning any more. */
async function opened(p: Player): Promise<void> {
  await p.page.locator('.buch[open]').waitFor();
  await p.page.waitForFunction(() => !document.querySelector('.wendeblatt'));
}

// ---------------------------------------------------------------- tests

const TESTS: Record<string, () => Promise<void>> = {
  /** Level 1 from the title to the verdict with nothing but a mouse. */
  async maus() {
    const p = await Player.open('');
    check(await p.page.locator('.titelbild h1').isVisible(), 'Titelbild ist zu sehen');
    await p.page.getByRole('button', { name: 'Anfangen' }).click();
    await p.ready();
    const sol = await solution(p);
    const cam = await p.camera();
    for (const s of sol) {
      await p.drag(await p.tray(s.slot), await p.pixel(s.x, s.y, s.z), { hold: true });
      for (let i = 0; i < 24 && await p.turnsTo(s.yaw); i++) {
        await p.page.mouse.wheel(0, 100);
        await p.page.waitForTimeout(130);
      }
      await p.page.mouse.up();
      await p.frames(2);
    }
    const placed = await p.parts();
    check(placed.length === sol.length, `alle Teile liegen (${placed.length}/${sol.length})`);
    check(sol.every((s) => placed.some((q) => same(q, s))), 'sie liegen auf den Rasterpunkten unter dem Zeiger, mit dem Mausrad gedreht');
    check((await p.camera()) === cam, 'die Kamera hat sich beim Ziehen nicht bewegt');
    await p.page.locator('.startknopf').click();
    await p.solved();
    check((await p.page.locator('.karte .urteil .da').count()) === 3, 'drei Sterne');
    check(await p.page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).levels[1].solved === true, KEY), 'der Erfolg ist gespeichert');
    await p.close();
  },

  /** The same with the keyboard only. */
  async tasten() {
    const p = await Player.open('&level=1');
    const k = p.page.keyboard;
    const sol = await solution(p);
    for (const s of sol) {
      await k.press(String(s.slot + 1));
      for (let guard = 0; guard < 80; guard++) {
        const d = await p.page.evaluate(([x, z]) => {
          const app = window.__game.app!;
          const g = app.bench.carry!.group[0]!;
          const { right, up } = app.stage.screenAxes();
          const dx = Math.round((x! - g.x) / 0.05);
          const dz = Math.round((z! - g.z) / 0.05);
          return [dx * right[0] + dz * right[1], dx * up[0] + dz * up[1]];
        }, [s.x, s.z]);
        if (!d[0] && !d[1]) break;
        await k.press(d[0] ? (d[0] > 0 ? 'ArrowRight' : 'ArrowLeft') : d[1]! > 0 ? 'ArrowUp' : 'ArrowDown');
      }
      for (let i = 0; i < 24 && await p.turnsTo(s.yaw); i++) await k.press('r');
      await k.press('Enter');
    }
    const placed = await p.parts();
    check(sol.every((s) => placed.some((q) => same(q, s))), 'alle Teile liegen richtig');
    await k.press('Space');
    check((await p.phase()) === 'run', 'Leertaste startet');
    await p.solved();
    check(await p.page.evaluate(() => document.activeElement?.classList.contains('haupt') ?? false), 'der Hauptknopf der Karte hat den Fokus');
    await p.close();
  },

  /** And with a finger on a tablet. */
  async finger() {
    const p = await Player.open('', { width: 1366, height: 1024, touch: true, extras: true });
    const f = await fingers(p);
    const tap = (name: string, where = '#ui') => p.page.locator(where).getByRole('button', { name, exact: true }).tap();
    let shots = 0;
    const picture = async () => {
      if (argv.includes('--mitschnitt')) await p.page.screenshot({ path: `${OUT}/finger-${String(++shots).padStart(2, '0')}.png` });
    };
    mkdirSync(OUT, { recursive: true });
    await picture();
    await tap('Anfangen', '.titelbild');
    await p.ready();
    await picture();
    const sol = await solution(p);

    // Reading aloud, for children who do not read yet.
    const heard = () => p.page.evaluate(() => (window as unknown as { __gesagt: string[] }).__gesagt.filter((x) => !x.includes('=')).join());
    check((await heard()) === 'level-01', `der Zettel liest sich von selbst vor (${await heard()})`);
    await tap('Vorlesen', '.aufgabe');
    check((await heard()).endsWith('level-01-ziel'), `das Ziel wird vorgelesen (${await heard()})`);

    // Out of the shelf and back into it.
    const first = sol[0]!;
    const spot = await p.pixel(first.x, first.y, first.z);
    await f.drag(await p.tray(first.slot), [spot[0], spot[1] + 64], false);
    await picture();
    check((await heard()).endsWith('level-01-ziel,still'), `wer ein Teil in die Hand nimmt, hört nicht mehr zu (${await heard()})`);
    await f.send('touchEnd', []);
    await p.frames(2);
    const lone = (await p.parts())[0];
    check(lone !== undefined && Math.hypot(lone.x - first.x, lone.z - first.z) < 0.08, 'ein Teil aus der Leiste ziehen, es schwebt über dem Finger');
    await p.frames(3);
    await picture();
    await f.drag(await p.where(lone!.id), await p.tray(first.slot));
    check((await p.parts()).length === 0, 'und zurück in die Leiste ziehen');

    // One finger moves the view; buttons do what otherwise needs a wheel or a second finger.
    await tap('Alles zeigen');
    await p.still();
    const home = await p.camera();
    await f.drag(await p.pixel(-0.2, 0, 0.62), await p.pixel(0.2, 0, 0.62));
    await p.still();
    const turned = await p.camera();
    check(turned !== home, 'neben den Teilen wischen dreht den Blick');
    await tap('Näher heran');
    await p.still();
    check((await p.camera()) !== turned, 'die Lupe holt näher');
    await picture();
    await tap('Weiter weg');
    await tap('Alles zeigen');
    await p.still();
    const away = (await p.camera()).split(',').map((v, i) => Math.abs(Number(v) - Number(home.split(',')[i])));
    check(Math.max(...away) < 0.02, `und zurück zum Ausgangsblick (${away.map((v) => v.toFixed(3)).join()})`);

    // Tap a part, tap its place, turn it with the buttons on its plate.
    for (const s of sol) {
      await p.page.touchscreen.tap(...await p.tray(s.slot));
      await p.frames(2);
      if (s === first) {
        check(await p.page.locator('.teil.gewaehlt').count() === 1 && (await p.page.locator('.meldung').textContent())!.includes('Tippe'), 'ein angetipptes Teil wartet auf seinen Platz');
        await picture();
      }
      await p.page.touchscreen.tap(...await p.pixel(s.x, s.y, s.z));
      await p.frames(2);
      const now = () => p.page.evaluate(() => window.__game.session.placements.find((q) => q.id === window.__game.app!.editor.selected)!.yaw);
      for (let i = 0; i < 24 && (await now() - s.yaw) % 360 !== 0; i++) await tap('Links herum drehen', '.schild');
    }
    const placed = await p.parts();
    check(sol.every((s) => placed.some((q) => same(q, s))), `Teile durch Antippen gesetzt und gedreht (${placed.length}/${sol.length})`);
    if (!sol.every((s) => placed.some((q) => same(q, s)))) console.log(JSON.stringify({ sol, placed }));
    await picture();

    // Hint and settings.
    await tap('Tipp');
    await p.page.locator('.tipps').waitFor();
    await tap('Lieber selbst', '.tipps');
    await tap('Einstellungen');
    check(!/Fassung/.test((await p.page.locator('.einstellungen').textContent())!), 'keine Fassungswahl in den Einstellungen');
    await p.page.locator('.einstellungen').getByRole('button', { name: 'Schließen' }).tap();
    await p.page.waitForTimeout(500);

    // Nothing zooms, nothing is selected.
    const title = (await p.page.locator('.worum').boundingBox())!;
    const [tx, ty] = [title.x + 60, title.y + 20];
    await f.send('touchStart', [[tx, ty], [tx + 40, ty + 40]]);
    for (let i = 1; i < 10; i++) await f.send('touchMove', [[tx - i * 4, ty], [tx + 40 + i * 14, ty + 40 + i * 10]]);
    await f.send('touchEnd', []);
    check(await p.page.evaluate(() => visualViewport!.scale === 1 && getSelection()!.isCollapsed), 'die Seite zoomt nicht');
    const size = await p.page.locator('.btn, .teil, .knauf, .startknopf, .worum').evaluateAll((l) => l.filter((e) => (e as HTMLElement).checkVisibility()).map((e) => Math.min(e.getBoundingClientRect().width, e.getBoundingClientRect().height)));
    check(Math.min(...size) >= 43.5, `jede Taste ist mindestens 44 px groß (kleinste ${Math.min(...size).toFixed(0)})`);
    const keys = await p.page.evaluate(() => [...document.querySelectorAll('#ui *')].filter((e) => (e as HTMLElement).checkVisibility() && !e.childElementCount).map((e) => e.textContent).filter((t) => /klick|taste|maus/i.test(t ?? '')).join(' | '));
    check(keys === '', `nichts redet von Klicken, Tasten oder Maus ${keys}`);

    // Start, back to building, start again, win, go on.
    await tap('Start');
    await p.page.waitForFunction(() => window.__game.session.world.time > 0.3);
    await picture();
    await tap('Zurück');
    check((await p.phase()) === 'build' && (await p.parts()).length === sol.length, 'Start und zurück zum Aufbau');
    await tap('Start');
    await p.solved();
    await p.page.waitForTimeout(1200);
    await picture();
    check((await p.page.locator('.karte .urteil .da').count()) === 3, 'gelöst, drei Sterne');
    await p.page.locator('.karte .haupt').tap();
    await p.ready();
    check((await p.page.evaluate(() => window.__game.session.level.n)) === 2, 'weiter zu Level 2');
    await picture();
    await p.close();

    // Two fingers are an extra: turning while carrying. A small part comes out from under the finger.
    const q = await Player.table([{ part: 'domino', x: 0, y: 0, z: 0, yaw: 0 }], { width: 1366, height: 1024, touch: true });
    const g = await fingers(q);
    const id = (await q.parts())[0]!.id;
    const [x, y] = await q.where(id);
    const from = await q.pixel(0, 0, 0);
    const to = await q.pixel(0.3, 0, 0.3);
    const at: [number, number] = [x + to[0] - from[0], y + to[1] - from[1]];
    await g.drag([x, y], at, false);
    await q.page.waitForTimeout(250);
    const moved = (await q.parts())[0]!;
    const foot = await q.pixel(moved.x, moved.y, moved.z);
    check(Math.abs(foot[0] - at[0]) < 40 && at[1] - foot[1] > 0 && at[1] - foot[1] < 90, `das Teil bleibt über dem Finger sichtbar (${(at[1] - foot[1]).toFixed(0)} px darüber)`);
    await g.twist(at, async () => (await q.turnsTo(moved.yaw)) !== 0);
    await g.send('touchEnd', []);
    await q.frames(2);
    check((await q.parts())[0]!.yaw !== moved.yaw, 'zweiter Finger dreht das Teil');
    // Ring handle with one finger
    const put = (await q.parts())[0]!;
    const ring = await q.knob(90);
    await g.drag(ring.from, ring.to);
    check((await q.parts())[0]!.yaw === (put.yaw + 90) % 360, `am Ring ziehen dreht es mit einem Finger (${put.yaw}° → ${(await q.parts())[0]!.yaw}°)`);
    await q.page.locator('[data-hint="Meine Maschinen"]').tap();
    await q.page.locator('#maschinenname').waitFor();
    check(await q.page.evaluate(() => document.activeElement?.tagName !== 'INPUT'), 'die Bildschirmtastatur kommt erst, wenn du in das Feld tippst');
    await q.page.locator('#maschinenname').evaluate((e) => e.closest('dialog')!.close());
    await q.page.waitForTimeout(700);
    // The diary: swiping turns the page.
    await q.page.locator('[data-hint=Tagebuch]').tap();
    const page = (await q.page.locator('.seite.rechts').boundingBox())!;
    const across = page.y + page.height * 0.5;
    await g.drag([page.x + page.width * 0.8, across], [page.x + page.width * 0.2, across + 10]);
    await q.page.waitForTimeout(1600);
    check((await q.page.locator('.seite.links h2').textContent()) === 'Dachboden', 'Wischen blättert im Tagebuch um');
    await q.close();
  },

  /** The first view of every level, with Adele's slip open: nothing of the machine is covered, and it is not lost in the distance. */
  async blick() {
    for (const [name, width, height, touch] of [['1280', 1280, 720, false], ['iPad quer', 1366, 1024, true], ['iPad hoch', 1024, 1366, true], ['Handy', 892, 412, true]] as const) {
      const p = await Player.open('&level=1&alle=1', { width, height, touch, calm: true });
      const bad: string[] = [];
      const levels = list('level').length ? list('level').map(Number) : Array.from({ length: 20 }, (_, i) => i + 1);
      for (const n of levels) {
        await p.page.evaluate((k) => window.__game.app!.openLevel(k), n);
        await p.ready(n);
        await p.page.waitForTimeout(900);
        if (opt('mitschnitt') || argv.includes('--mitschnitt')) await p.page.screenshot({ path: `${OUT}/blick-${name.replace(' ', '-')}-${n}.png`, scale: 'css' });
        const look = () => p.page.evaluate(async () => {
          const file = '/src/ui/stage.ts';
          const { samples } = (await import(/* @vite-ignore */ file)) as typeof import('../src/ui/stage.ts');
          const { level } = window.__game.session;
          const spots = [...level.fixed, ...(level.solution ?? []).map((s) => ({ ...s, id: '' }))].flatMap((q) => samples(q)).map((q) => window.__game.app!.stage.project(q));
          const canvas = document.querySelector('#view');
          const inside = spots.filter((s) => s.x > 0 && s.x < innerWidth && s.y > 0 && s.y < innerHeight);
          const [xs, ys] = [spots.map((s) => s.x), spots.map((s) => s.y)];
          const free = (level.solution ?? []).map((s) => window.__game.app!.stage.project({ x: s.x, y: s.y, z: s.z }));
          return {
            // The lesson "take a part" is gone by the time there is something to put down.
            blocked: free.filter((s) => { const e = document.elementFromPoint(s.x, s.y); return e !== canvas && !e?.closest('.wink'); }).length,
            covered: inside.filter((s) => document.elementFromPoint(s.x, s.y) !== canvas).length / spots.length, outside: (spots.length - inside.length) / spots.length,
            fill: Math.max((Math.max(...xs) - Math.min(...xs)) / innerWidth, (Math.max(...ys) - Math.min(...ys)) / innerHeight),
          };
        });
        const open = await look();
        await p.page.locator('.geschichte .schliessen').click();
        await p.page.waitForTimeout(400);
        const shut = await look();
        // The slip may hide a corner of a very tall machine; folded away there is nothing in front of it any more.
        // A telephone has no room beside the open slip; the first touch folds it away.
        const phone = height < 500;
        if (open.blocked || shut.blocked || open.covered > (phone ? 1 : 0.22) || shut.covered > (phone ? 0.06 : 0.02) || shut.outside > (phone ? 0.03 : 0.01) || shut.fill < 0.4) {
          const percent = (v: number) => `${Math.round(v * 100)} %`;
          bad.push(`${n}: ${percent(open.covered)} verdeckt, bei zugeklapptem Zettel ${percent(shut.covered)}, außerhalb ${percent(shut.outside)}, füllt ${percent(shut.fill)}, unerreichbare Bauplätze ${open.blocked}/${shut.blocked}`);
        }
      }
      check(!bad.length, `${name}: in allen Levels ist die ganze Maschine zu sehen${bad.length ? ` – ${bad.join(' | ')}` : ''}`);
      await p.close();
    }
  },

  /** Placing with a finger where it is hard: in the air, on top of something, by one cell, behind legs, into a bowl. */
  async griff() {
    const pad = { width: 1366, height: 1024, touch: true };
    let p = await Player.table([{ part: 'kurve', x: 0.2, y: 0.6, z: -0.5, yaw: 0, params: { richtung: 'links' } }], pad);
    let f = await fingers(p);
    /** With the finger at `at` the foot of a new part is this much higher on screen. */
    const FINGER = 64;
    const held = () => p.page.evaluate(() => {
      const c = window.__game.app!.bench.carry;
      return c && { over: c.over, onto: c.onto, ghost: Boolean(c.spot) };
    });
    const joints = (part: string) => p.page.evaluate((k) => {
      const { editor } = window.__game.app!;
      const item = window.__game.session.level.inventory.find((i) => i.part === k)!;
      return editor.joints([{ ...editor.draft(item), id: '_x' }], true).map((c) => c.group[0]!);
    }, part);
    // The open end is so high that the finger points at the wall behind the table.
    const end = (await joints('rampe')).sort((a, b) => b.y - a.y)[0]!;
    let at = await p.pixel(end.x, end.y, end.z);
    const ray = await p.page.evaluate(([x, y]) => window.__game.app!.stage.onPlane(x!, y!, 0), at);
    check(!ray || Math.abs(ray.z) > 0.75, `der Finger zeigt am Tisch vorbei (z = ${ray?.z.toFixed(2)})`);
    await f.drag(await p.shelf('rampe'), [at[0] + 20, at[1] + FINGER + 12], false);
    await p.page.waitForTimeout(250);
    check((await held())?.over === 'tisch' && Boolean((await held())?.onto), `eine Rampe bleibt in der Luft sichtbar und rastet ein (${JSON.stringify(await held())})`);
    // Far from every end it still hangs above the table instead of vanishing.
    await f.send('touchMove', [[at[0] - 330, at[1] + 20]]);
    await p.frames(3);
    check((await held())?.over === 'tisch', `auch fern vom Ende (${JSON.stringify(await held())})`);
    await f.send('touchMove', [[at[0] + 20, at[1] + FINGER + 12]]);
    await p.frames(3);
    await f.send('touchEnd', []);
    await p.frames(3);
    let put = (await p.parts()).at(-1)!;
    check(near(put.x, end.x) && near(put.y, end.y) && near(put.z, end.z), `und liegt am Bahnende (${put.x}, ${put.y}, ${put.z})`);
    await p.close();

    // Up on something, held at the top.
    p = await Player.table([{ part: 'podest', x: -0.3, y: 0, z: 0, yaw: 0, params: { hoehe: 0.3 } }, { part: 'kaktus', x: 0.3, y: 0, z: 0.2, yaw: 0 }, { part: 'katapult', x: 0.6, y: 0, z: -0.3, yaw: 0 }], pad);
    f = await fingers(p);
    const id = async (part: string) => (await p.parts()).find((q) => q.part === part)!.id;
    const one = async (part: string) => (await p.parts()).find((q) => q.part === part)!;
    const cactus = await id('kaktus');
    const foot = await p.pixel(0.3, 0, 0.2);
    const goal = await p.pixel(-0.3, 0.3, 0);
    const hand = await p.where(cactus);
    await f.drag(hand, [hand[0] + goal[0] - foot[0], hand[1] + goal[1] - foot[1]], false);
    await p.page.waitForTimeout(250);
    const rise = await p.page.evaluate(() => window.__game.app!.bench.carry!.float);
    await f.send('touchMove', [[hand[0] + goal[0] - foot[0], hand[1] + goal[1] - foot[1] + rise]]);
    await p.frames(3);
    await f.send('touchEnd', []);
    await p.frames(3);
    put = await one('kaktus');
    check(near(put.y, 0.3) && Math.abs(put.x + 0.3) < 0.11, `ein Kaktus lässt sich auf ein Podest stellen (${put.x}, ${put.y}, ${put.z})`);

    // A ball falls into the bowl of the catapult if it is let go near it.
    const bowl = await p.page.evaluate(() => {
      const { editor } = window.__game.app!;
      return editor.seats([editor.draft(window.__game.session.level.inventory.find((i) => i.part === 'murmel')!)]).filter((s) => window.__game.session.placements.find((q) => q.id === s.to)!.part === 'katapult')[0]!;
    });
    at = await p.pixel(bowl.x, bowl.y, bowl.z);
    await f.drag(await p.shelf('murmel'), [at[0] + 24, at[1] + FINGER + 14], false);
    await p.page.waitForTimeout(250);
    check((await held())?.onto === bowl.to, 'der Löffel des Katapults zieht eine Murmel an und leuchtet auf');
    await f.send('touchEnd', []);
    await p.frames(3);
    check(near((await one('murmel')).y, bowl.y), `sie liegt darin (y = ${(await one('murmel')).y})`);

    // One cell further: exactly one, and nothing jumps when the finger comes down.
    for (const part of ['kaktus', 'katapult', 'podest']) {
      const before = await one(part);
      await p.page.evaluate((k) => window.__game.app!.editor.select(k), before.id);
      const [a, b] = [await p.pixel(before.x, before.y, before.z), await p.pixel(before.x + 0.05, before.y, before.z)];
      const grip = await p.where(before.id);
      await f.drag(grip, [grip[0] + b[0] - a[0], grip[1] + b[1] - a[1]]);
      const after = await one(part);
      check(near(after.x, before.x + 0.05) && near(after.z, before.z) && near(after.y, before.y), `${part}: ein Feld nachrücken (${before.x}, ${before.z} → ${after.x}, ${after.z})`);
    }

    // Where nothing fits it goes back, and one sees it go.
    const n = (await p.parts()).length;
    const wall = await p.pixel(-1.1, 0.9, -0.7);
    await f.drag(await p.shelf('kaktus'), [wall[0], 170], false);
    await p.frames(3);
    const where = await held();
    await f.send('touchEnd', []);
    const flies = await p.page.locator('.fliegend:not([hidden])').count();
    await p.page.waitForTimeout(600);
    check((await p.parts()).length === n && where?.over === 'luft' && flies === 1 && !(await p.page.locator('.fliegend:not([hidden])').count()), `daneben losgelassen fliegt es sichtbar in die Leiste zurück (${where?.over}, ${flies})`);
    await p.close();

    // What is selected is meant, whatever stands in front of it.
    p = await Player.open('&level=2&alle=1', pad);
    f = await fingers(p);
    for (const n2 of [2, 5, 9]) {
      await p.page.evaluate((k) => window.__game.app!.openLevel(k), n2);
      await p.ready(n2);
      await p.page.evaluate(() => window.__game.solve());
      for (const q of await p.parts()) {
        await p.page.evaluate((k) => window.__game.app!.editor.select(k), q.id);
        await p.frames(3);
        const spot = await p.where(q.id);
        if (await p.page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.id !== 'view', spot)) continue;
        const cam = await p.camera();
        await f.drag(spot, [spot[0] + 46, spot[1]], false);
        const c = await p.page.evaluate(() => window.__game.app!.bench.carry?.group[0]!.id);
        await p.page.evaluate(() => window.__game.app!.bench.cancel());
        await f.send('touchEnd', []);
        await p.frames(3);
        check(c === q.id && (await p.camera()) === cam, `Level ${n2}: das gewählte Teil bewegt sich, nicht der Blick (${q.part})`);
      }
    }
    // Why something does not fit is written beside the part, not across it.
    let red = 0;
    const over: string[] = [];
    for (const [n2, part] of [[2, 'kurve'], [9, 'podest']] as const) {
      await p.page.evaluate((k) => window.__game.app!.openLevel(k), n2);
      await p.ready(n2);
      await p.page.evaluate(() => window.__game.session.setPlacements([]));
      await p.frames(3);
      await f.drag(await p.shelf(part), [700, 500], false);
      for (let y = 150; y < 650; y += 50) for (let x = 100; x < 1300; x += 50) {
        await f.send('touchMove', [[x, y]]);
        await p.frames(2);
        const hit = await p.page.evaluate(() => {
          const { bench, stage } = window.__game.app!;
          const c = bench.carry;
          if (!c || c.over !== 'tisch' || c.spot) return null;
          const b = stage.screenBox(c.want), r = document.querySelector('.grund.sichtbar')?.getBoundingClientRect();
          if (!r) return 'kein Schild';
          const wide = Math.min(b.x1, r.right) - Math.max(b.x0, r.left), tall = Math.min(b.y1, r.bottom) - Math.max(b.y0, r.top);
          return wide > 1 && tall > 1 ? `${Math.round(wide)}×${Math.round(tall)} px` : '';
        });
        if (hit === null) continue;
        red++;
        if (hit) over.push(`Level ${n2} bei ${x},${y}: ${hit}`);
      }
      await p.page.evaluate(() => window.__game.app!.bench.cancel());
      await f.send('touchEnd', []);
    }
    check(red > 0 && !over.length, `warum etwas nicht passt, steht neben dem Teil (${red} Stellen) ${over.slice(0, 5).join('; ')}`);
    await p.close();
  },

  /** The view from above, in every window: the whole machine, and back to where one was. */
  async oben() {
    for (const [name, width, height, touch] of [['1280', 1280, 720, false], ['iPad quer', 1366, 1024, true], ['iPad hoch', 1024, 1366, true]] as const) {
      const p = await Player.open('&level=1&alle=1', { width, height, touch });
      const bad: string[] = [];
      for (const n of [1, 7, 8, 12, 17, 20]) {
        await p.page.evaluate((k) => window.__game.app!.openLevel(k), n);
        await p.ready(n);
        const before = await p.camera();
        await p.page.getByRole('button', { name: 'Von oben' }).click();
        await p.page.waitForTimeout(200);
        await p.still();
        if (argv.includes('--mitschnitt')) await p.page.screenshot({ path: `${OUT}/oben-${name.replace(' ', '-')}-${n}.png`, scale: 'css' });
        const r = await p.page.evaluate(() => {
          const { app, session } = window.__game;
          // Where things stand: the top of a tower may reach past the edge under a low ceiling.
          const on = session.level.fixed.map((q) => app!.stage.project({ ...q, y: Math.min(q.y, 0.1) }));
          return { polar: app!.stage.pose().polar, lost: on.filter((q) => q.x < 0 || q.x > innerWidth || q.y < 0 || document.elementFromPoint(q.x, Math.min(innerHeight - 1, q.y))?.id !== 'view').length, all: on.length };
        });
        await p.page.getByRole('button', { name: 'Von oben' }).click();
        await p.page.waitForTimeout(200);
        await p.still();
        const back = (await p.camera()).split(',').every((v, i) => Math.abs(Number(v) - Number(before.split(',')[i])) < 0.02);
        if (r.polar > 16 || r.lost > r.all * 0.1 || !back) bad.push(`${n}: ${r.polar.toFixed(0)}°, ${r.lost}/${r.all} nicht zu sehen, ${back ? 'zurück' : 'nicht zurück'}`);
      }
      check(!bad.length, `${name}: von oben ist alles zu sehen${bad.length ? ` – ${bad.join(' | ')}` : ''}`);
      await p.close();
    }
  },

  /** After a failure: a look at the place where the chain broke off. */
  async ende() {
    const p = await Player.open('&level=1&alle=1', { width: 1366, height: 1024, touch: true });
    const mark = p.page.locator('.bisher .worte');
    await p.page.evaluate(() => {
      const { engine } = window.__game;
      const w = window as unknown as { __lit: (string | null)[] };
      const light = engine.highlight.bind(engine);
      w.__lit = [];
      engine.highlight = (id, style) => {
        w.__lit.push(id);
        light(id, style);
      };
    });
    for (const n of [1, 11, 18, 19]) {
      await p.page.evaluate((k) => window.__game.app!.openLevel(k), n);
      await p.ready(n);
      await p.page.locator('.startknopf').tap();
      check((await p.page.evaluate(() => window.__game.session.speed)) === 1, 'jeder Lauf beginnt in normalem Tempo');
      await p.page.evaluate(() => (window.__game.session.speed = 2));
      await mark.waitFor({ timeout: 60_000 });
      await p.page.waitForTimeout(200);
      await p.still();
      if (argv.includes('--mitschnitt')) await p.page.screenshot({ path: `${OUT}/ende-${n}.png`, scale: 'css' });
      const r = await p.page.evaluate(() => {
        const app = window.__game.app! as unknown as { trail: { end(): { x: number; y: number; z: number } }; stage: { project(q: unknown): { x: number; y: number } } };
        return app.stage.project(app.trail.end());
      });
      check((await mark.textContent()) === 'Bis hierher.' && r.x > 1366 * 0.09 && r.x < 1366 * 0.91 && r.y > 1024 * 0.09 && r.y < 1024 * 0.87, `Level ${n}: „Bis hierher.“ gut im Bild (${r.x.toFixed(0)}, ${r.y.toFixed(0)})`);
      await p.page.locator('.meldung').getByRole('button', { name: 'Zurück zum Aufbau' }).tap();
      await p.page.waitForTimeout(300);
      await p.still();
      check(await mark.isVisible(), 'die Marke bleibt beim Umbauen liegen');
    }
    const lit = await p.page.evaluate(() => (window as unknown as { __lit: (string | null)[] }).__lit);
    const at = lit.findIndex((id) => id?.startsWith('parade'));
    check(at >= 0 && lit[at + 1] === null, `Level 19: was den Strahl verdeckt, leuchtet kurz auf (${lit.filter((id) => id).join(', ')})`);
    const f = await fingers(p);
    await f.drag(await p.tray(0), await p.pixel(-0.2, 0, 0.55));
    check(!(await mark.isVisible()), 'bis sich etwas ändert');
    await p.close();
  },

  /** The verdict never lies on what has just been achieved: the camera moves the goal beside the card. */
  async karte() {
    for (const [name, width, height] of [['iPad quer', 1366, 1024], ['iPad hoch', 1024, 1366]] as const) {
      const p = await Player.open('&level=1&alle=1', { width, height, touch: true });
      const bad: string[] = [];
      for (const n of list('level').length ? list('level').map(Number) : [1, 5, 9, 13, 15, 18]) {
        await p.page.evaluate((k) => window.__game.app!.openLevel(k), n);
        await p.ready(n);
        await p.page.evaluate(async () => {
          await window.__game.solve();
          window.__game.app!.go();
          window.__game.session.speed = 2;
        });
        await p.solved();
        await p.page.waitForTimeout(1400);
        await p.still();
        if (argv.includes('--mitschnitt')) await p.page.screenshot({ path: `${OUT}/karte-${name.replace(' ', '-')}-${n}.png`, scale: 'css' });
        const seen = await p.page.evaluate(() => {
          const { app, session } = window.__game;
          const b = app!.stage.screenBox(session.level.fixed.find((f) => f.id === ((app as unknown as { reached: string }).reached || session.level.goal[0]!.part))!);
          const c = document.querySelector('.karte')!.getBoundingClientRect();
          return { covered: b.x1 > c.left && b.x0 < c.right && b.y1 > c.top && b.y0 < c.bottom, inside: b.x0 > 0 && b.x1 < innerWidth && b.y0 > 0 && b.y1 < innerHeight };
        });
        if (seen.covered || !seen.inside) bad.push(`${n}: ${seen.covered ? 'verdeckt' : 'nicht im Bild'}`);
      }
      check(!bad.length, `${name}: das Ziel ist neben der Karte zu sehen${bad.length ? ` – ${bad.join(' | ')}` : ''}`);
      await p.close();
    }
  },

  /** Several things to do: a sign lights up for each, and stays lit when the lamp has gone out again. */
  async auftraege() {
    const p = await Player.open('&level=4&alle=1', { width: 1366, height: 1024, touch: true });
    for (const n of [4, 18, 19]) {
      await p.page.evaluate((k) => window.__game.app!.openLevel(k), n);
      await p.ready(n);
      const jobs = p.page.locator('.auftraege li');
      const names = () => jobs.evaluateAll((l) => l.map((e) => e.getAttribute('aria-label')).join(', '));
      const goals = await p.page.evaluate(() => window.__game.session.level.goal.length);
      check((await jobs.count()) === goals && goals > 1 && (await p.page.locator('.auftraege .da').count()) === 0, `Level ${n}: ein Zeichen je Auftrag, keines leuchtet (${await names()})`);
      if (argv.includes('--mitschnitt')) await p.page.screenshot({ path: `${OUT}/auftraege-${n}-bau.png`, scale: 'css' });
      await p.page.evaluate(async () => {
        await window.__game.solve();
        const w = window as unknown as { __haken: number[] };
        w.__haken = [0];
        const t = setInterval(() => {
          const k = document.querySelectorAll('.auftraege .da').length;
          if (k !== w.__haken.at(-1)) w.__haken.push(k);
          if (window.__game.session.phase === 'won') setTimeout(() => clearInterval(t), 300);
        }, 30);
        window.__game.app!.go();
      });
      await p.page.waitForFunction(() => document.querySelector('.auftraege .da'), undefined, { timeout: 40_000 });
      await p.page.waitForTimeout(350);
      check(await jobs.first().isVisible(), 'sie bleiben im Lauf zu sehen');
      if (argv.includes('--mitschnitt')) await p.page.screenshot({ path: `${OUT}/auftraege-${n}-lauf.png`, scale: 'css' });
      await p.solved();
      const steps = await p.page.evaluate(() => (window as unknown as { __haken: number[] }).__haken);
      check(steps.every((k, i) => !i || k > steps[i - 1]!) && steps.at(-1) === goals, `sie leuchten nacheinander auf und bleiben an (${steps.join(', ')})`);
      check(!/noch offen/.test(await names()), `auch zum Vorlesen (${await names()})`);
      if (argv.includes('--mitschnitt')) await p.page.screenshot({ path: `${OUT}/auftraege-${n}-ende.png`, scale: 'css' });
    }
    await p.page.evaluate(() => window.__game.app!.openLevel(1));
    await p.ready(1);
    check((await p.page.locator('.auftraege li').count()) === 0, 'bei einem einzigen Ziel gibt es keine');
    await p.close();
  },

  /** A finger that lands on a fixed part right next to an own one: dragging takes the own part, tapping explains the fixed one. */
  async greifen() {
    const p = await Player.open('&alle=1&entwurf&level=27', { width: 1366, height: 1024, touch: true });
    const f = await fingers(p);
    const info = p.page.locator('.auskunft');
    // The car stands in its pothole behind the front block; the points lie between two cabinets.
    for (const [n, part, front, aim, bare] of [[27, 'aufziehauto', 'randV', null, [-0.6, 0.45]], [30, 'weiche', 'abfahrt2', [-0.28, 0.1, 0.4], [0.3, 0.62]]] as const) {
      if (n !== 27) await p.page.evaluate((k) => window.__game.app!.openLevel(k), n);
      await p.ready(n);
      await p.page.evaluate(async () => {
        const { session, engine, app } = window.__game;
        for (const q of session.level.solution) session.add(q);
        await engine.sync(session);
        app!.editor.select(null);
      });
      await p.frames(4);
      await p.still();
      const own = async () => (await p.parts()).find((q) => q.part === part)!;
      const before = await own();
      const view = await p.camera();
      const at = aim ? await p.pixel(...aim) : await p.where(front);
      if (argv.includes('--mitschnitt')) await p.page.screenshot({ path: `${OUT}/greifen-${n}.png`, scale: 'css' });
      const hit = await p.page.evaluate(([x, y]) => window.__game.engine.pick(...window.__game.app!.stage.toNdc(x!, y!)).part, at);
      check(hit === front, `Level ${n}: der Finger liegt auf dem festen Teil (${hit})`);
      await p.page.touchscreen.tap(...at);
      await p.frames(3);
      check(await info.isVisible() && same(await own(), before) && !(await p.page.locator('.schild').isVisible()), `Level ${n}: Tippen zeigt seine Karte`);
      await f.drag(at, [at[0] - 40, at[1] + 260], false);
      const held = await p.page.evaluate(() => window.__game.app!.bench.carry?.want.part);
      if (argv.includes('--mitschnitt')) await p.page.screenshot({ path: `${OUT}/greifen-${n}-hand.png`, scale: 'css' });
      check(held === part && !(await info.isVisible()), `Level ${n}: Ziehen nimmt das eigene Teil daneben (${held})`);
      await f.send('touchEnd', []);
      await p.still();
      check((await p.camera()) === view, `Level ${n}: und die Kamera bleibt stehen`);
      const table = JSON.stringify(await p.parts());
      const free = await p.pixel(bare[0], 0, bare[1]);
      await f.drag(free, [free[0] + 160, free[1]]);
      await p.still();
      check((await p.camera()) !== view && JSON.stringify(await p.parts()) === table, `Level ${n}: auf dem leeren Tisch dreht der Finger den Blick`);
    }
    await p.close();
  },

  /**
   * Every picture shows the part in the hand where the last event of the pointer has put it, also in the largest machines, and
   * nothing is built anew on the way. How close to the pointer that is: tests/ziehen.test.ts.
   */
  async ziehen() {
    const p = await Player.open('&alle=1&entwurf&level=100', { width: 1366, height: 1024, touch: true });
    await p.page.evaluate('window.__name = (f) => f'); // the compiler's helper, which does not exist in the page
    for (const [n, shelf] of [[100, false], [100, true], [30, false]] as const) {
      const what = `Level ${n}, ${shelf ? 'aus der Leiste' : 'vom Tisch'}`;
      if (n !== 100) await p.page.evaluate((k) => window.__game.app!.openLevel(k), n);
      await p.ready(n);
      const r = await p.page.evaluate(async (fresh) => {
        type Root = { position: { x: number; y: number; z: number } };
        const { session, engine, app } = window.__game, { bench, editor } = app!, view = document.querySelector('#view')!;
        const inner = bench as unknown as { target(x: number, y: number, touch: boolean): { id: string | null } };
        const drawn = engine as unknown as { draw(dt: number): void; ghost: { root: Root } | null; views: Map<string, { view: { group: Root } }> };
        session.setPlacements([]);
        for (const q of session.level.solution) session.add(q);
        const part = session.placements.find((q) => /domino|weiche/.test(q.part) && (fresh || inner.target(...window.__game.where(q.id), false).id === q.id))!;
        if (fresh) editor.remove(part.id);
        await engine.sync(session);
        await new Promise((f) => setTimeout(f, 1200));
        const from = fresh ? [innerWidth / 2, innerHeight - 200] as const : window.__game.where(part.id), [a, b] = [window.__game.pixel(-0.7, 0, 0.4), window.__game.pixel(0.7, 0, 0.4)];
        const last = { x: 0, y: 0 }, late: number[] = [], beside: number[] = [];
        let worlds = 0, moving = false, pictures = 0, event = 0, known = 0;
        const fire = (type: string, x: number, y: number) => {
          Object.assign(last, { x, y });
          event++;
          view.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'mouse', isPrimary: true, clientX: x, clientY: y, button: type === 'pointermove' ? -1 : 0, buttons: 1, bubbles: true }));
        };
        const frame = () => new Promise((f) => requestAnimationFrame(f));
        const { draw } = drawn, look = inner as unknown as { update(): void }, { update } = look;
        look.update = function () {
          update.call(this);
          known = event;
        };
        drawn.draw = function (dt) {
          draw.call(this, dt);
          const c = bench.carry, at = (fresh || !c?.spot ? this.ghost?.root : this.views.get(part.id)?.view.group)?.position;
          if (!moving || !c?.shown || !at) return;
          pictures++;
          if (known < event) late.push(event - known);
          const d = Math.hypot(at.x - c.shown.x, at.y - c.shown.y, at.z - c.shown.z);
          if (d > 1e-4) beside.push(d);
        };
        if (fresh) bench.take(session.remaining().find((x) => x.left > 0 && x.item.part === part.part)!.item, 'ziehen', { x: from[0], y: from[1], id: 7, touch: false });
        else {
          fire('pointerdown', ...from);
          fire('pointermove', from[0] + 8, from[1]);
        }
        for (let i = 1; i <= 8; i++, await frame()) fire('pointermove', from[0] + ((a[0] - from[0]) * i) / 8, from[1] + ((a[1] - from[1]) * i) / 8);
        for (let i = 0; i < 60; i++) await frame(); // at rest, with the world built for this place
        session.on('change', () => { worlds++; });
        moving = true;
        for (let i = 1; i <= 90; i++) {
          fire('pointermove', a[0] + ((b[0] - a[0]) * i) / 90, a[1] + ((b[1] - a[1]) * i) / 90);
          await frame();
        }
        moving = false;
        const during = worlds;
        for (let i = 0; i < 60; i++) await frame();
        const spot = bench.carry!.spot?.[0] ?? null, now = session.world.parts.get(part.id)?.pos ?? null, after = worlds;
        Object.assign(drawn, { draw });
        Object.assign(look, { update });
        bench.cancel();
        await frame();
        const back = session.placements.find((q) => q.id === part.id), there = session.world.parts.get(part.id)?.pos;
        return { pictures, late, beside, during, after, spot, now, home: fresh || (back?.x === part.x && back.z === part.z && there?.x === part.x && there.z === part.z) };
      }, shelf);
      check(r.pictures > 10 && !r.late.length, `${what}: jedes Bild kennt den letzten Ort des Zeigers (${r.late.length} von ${r.pictures} nicht)`);
      check(!r.beside.length, `${what}: und zeigt das Teil dort (${r.beside.length} von ${r.pictures} nicht)`);
      check(r.during === 0, `${what}: unterwegs wird keine Welt gebaut (${r.during})`);
      if (!shelf) check(r.after <= 1 && (!r.spot || (r.now !== null && near(r.now.x, r.spot.x) && near(r.now.y, r.spot.y) && near(r.now.z, r.spot.z))), `${what}: in Ruhe steht es genau auf seinem Platz (${r.after} Welten)`);
      check(r.home, `${what}: abgebrochen steht es wieder, wo es war`);
    }
    await p.close();
  },

  /** Left and right are arrows that point where the ball will really go on the screen. And the plate keeps clear of what stands around the part. */
  async schild() {
    const lot: Omit<Placement, 'id'>[] = [
      { part: 'kurve', x: -0.5, y: 0.2, z: 0.1, yaw: 0, params: { richtung: 'links' } }, { part: 'dominokurve', x: 0.5, y: 0, z: 0.1, yaw: 90, params: { richtung: 'rechts' } },
      { part: 'zuendschnurkurve', x: 0, y: 0, z: 0.4, yaw: 180, params: { richtung: 'links' } },
      { part: 'murmel', x: 0, y: 0, z: -0.2, yaw: 0 }, { part: 'dominoreihe', x: 0, y: 0, z: -0.4, yaw: 0 },
    ];
    for (const [name, width, height] of [['iPad quer', 1366, 1024], ['iPad hoch', 1024, 1366]] as const) {
      const p = await Player.table(lot, { width, height, touch: true });
      const bad: string[] = [];
      const parts = await p.parts();
      const home = await p.page.evaluate(() => window.__game.engine.controls.pose());
      for (const q of parts.filter((x) => x.params?.['richtung'])) {
        await p.page.evaluate((id) => window.__game.app!.editor.select(id), q.id);
        for (const turn of [0, 70, 160, 250]) {
          await p.page.evaluate(([c, a]) => window.__game.engine.setCamera({ ...c, azimuth: c.azimuth + a }), [home, turn] as const);
          await p.frames(4);
          const r = await p.page.evaluate((id) => {
            const { stage, editor } = window.__game.app!;
            const now = editor.get(id)!;
            const a = (now.yaw * Math.PI) / 180;
            return [...document.querySelectorAll<HTMLElement>('.schild .pfeile label')].map((l) => {
              const input = l.querySelector('input')!;
              // The way out of a bend: 15 cm to the side of its middle.
              const z = input.getAttribute('aria-label')!.toLowerCase().includes('links') ? -1 : 1;
              const at = [0.12, 0.18].map((d) => stage.project({ x: now.x + z * d * Math.sin(a), y: now.y, z: now.z + z * d * Math.cos(a) }));
              const [from, to] = [at[0]!, at[1]!];
              const want = (Math.atan2(to.x - from.x, from.y - to.y) * 180) / Math.PI;
              const is = parseFloat(getComputedStyle(l.querySelector('span')!).rotate);
              return { off: Math.abs(((is - want + 540) % 360) - 180), lean: Math.sin((is * Math.PI) / 180), x: l.getBoundingClientRect().x, text: l.textContent!.trim(), size: Math.min(l.offsetWidth, l.offsetHeight) };
            });
          }, q.id);
          const [l, m] = [...r].sort((a, b) => a.x - b.x);
          for (const [what, wrong] of [['zwei Pfeile', r.length !== 2], ['ohne Wort', r.some((o) => o.text)], ['Richtung', r.some((o) => o.off > 2)], ['Reihenfolge', l!.lean - m!.lean > 0.6], ['Größe', r.some((o) => o.size < 43.5)]] as const) if (wrong) bad.push(`${q.part}/${turn}: ${what}`);
        }
        // The arrow that is not chosen yet sends the ball there.
        await p.page.locator('.schild .pfeile label:not(:has(:checked))').tap();
        await p.frames(3);
        const now = (await p.parts()).find((x) => x.id === q.id)!;
        if (now.params!['richtung'] === q.params!['richtung']) bad.push(`${q.part}: Antippen`);
      }
      check(!bad.length, `${name}: links und rechts sind Pfeile und zeigen dorthin, wohin es wirklich geht ${bad.join(', ')}`);

      await p.page.evaluate((c) => window.__game.engine.setCamera(c), home);
      const marble = parts.find((x) => x.part === 'murmel')!;
      await p.page.evaluate((id) => window.__game.app!.editor.select(id), marble.id);
      await p.frames(4);
      const on = await p.page.evaluate((id) => {
        const { stage } = window.__game.app!;
        const b = document.querySelector('.schild')!.getBoundingClientRect();
        return window.__game.session.placements.filter((q) => q.id !== id && q.part.startsWith('domino')).filter((q) => {
          const o = stage.screenBox(q);
          return Math.min(o.x1, b.right) - Math.max(o.x0, b.left) > 4 && Math.min(o.y1, b.bottom) - Math.max(o.y0, b.top) > 4;
        }).map((q) => q.part).join(', ');
      }, marble.id);
      check(on === '', `${name}: das Schild der Murmel verdeckt die Steine dahinter nicht ${on}`);
      await p.close();
    }
    // The story is still open while the first part is being placed.
    const p = await Player.open('&alle=1&level=2', { width: 1024, height: 1366, touch: true });
    const under = await p.page.evaluate(async () => {
      const app = window.__game.app!;
      const s = window.__game.session;
      const q = s.add({ part: 'kurve', x: -0.6, y: 0.4, z: -0.4, yaw: 0, params: { richtung: 'links' } })!;
      app.editor.select(q.id);
      const story = document.querySelector<HTMLElement>('.geschichte')!;
      // Opened anew: on a busy computer the time for reading may be over by now, and then it folds away by itself.
      story.hidden = true;
      document.querySelector<HTMLElement>('.zettel.ecke')!.click();
      for (let i = 0; i < 60; i++) await new Promise((r) => requestAnimationFrame(r));
      const [a, b] = [story, document.querySelector('.schild')!].map((e) => e!.getBoundingClientRect()) as [DOMRect, DOMRect];
      return { open: !story.hidden, px: Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)) };
    });
    if (argv.includes('--mitschnitt')) await p.page.screenshot({ path: `${OUT}/schild-zettel.png`, scale: 'css' });
    check(under.open && under.px === 0, `das Schild liegt nicht unter dem Zettel ${JSON.stringify(under)}`);
    await p.close();
  },

  /** The handles never lie on the part, whatever it is and however it is turned; what throws shows where to. */
  async griffe() {
    const lot: Omit<Placement, 'id'>[] = [
      { part: 'toaster', x: 0, y: 0, z: 0, yaw: 0, params: { wurf: 'vorn' } }, { part: 'domino', x: -0.6, y: 0, z: 0.3, yaw: 0 }, { part: 'rampe', x: 0.6, y: 0.2, z: 0, yaw: 0 },
      { part: 'ventilator', x: -0.6, y: 0, z: -0.3, yaw: 0 }, { part: 'kanone', x: 0.6, y: 0, z: 0.45, yaw: 0 }, { part: 'katapult', x: 0, y: 0, z: -0.45, yaw: 0 }, { part: 'schiene', x: 0, y: 0.3, z: 0.45, yaw: 0 },
      { part: 'fotozelle', x: 0.35, y: 0, z: -0.3, yaw: 0 }, { part: 'hoerrohr', x: -0.3, y: 0, z: 0.05, yaw: 0 },
    ];
    for (const [name, width, height, touch] of [['iPad quer', 1366, 1024, true], ['iPad hoch', 1024, 1366, true], ['1280', 1280, 720, false]] as const) {
      const p = await Player.table(lot, { width, height, touch });
      const bad: string[] = [];
      for (const q of await p.parts()) {
        await p.page.evaluate((id) => window.__game.app!.editor.select(id), q.id);
        for (let i = 0; i < 8; i++) {
          // What a turn has to say must not come to lie on the tools.
          await p.page.evaluate(() => (window.__game.app as unknown as { hud: { say(text: string): void } }).hud.say('Passt an die Bahn: Das Teil ist auf 5 cm gerückt.'));
          await p.frames(3);
          const r = await p.page.evaluate(async (id) => {
            const file = '/src/ui/stage.ts';
            const { convex, corners, distance } = (await import(/* @vite-ignore */ file)) as typeof import('../src/ui/stage.ts');
            const { stage, editor } = window.__game.app!;
            const now = editor.get(id)!;
            const hull = convex(corners(now).map((c) => stage.project(c)));
            const knobs = [...document.querySelectorAll<HTMLElement>('.knauf')].filter((e) => e.checkVisibility()).map((e) => e.getBoundingClientRect());
            const line = document.querySelector('.meldung')!.getBoundingClientRect();
            // From the middle of the part to the arrow, and to a place at +X.
            const [here, there] = [now, { ...now, x: now.x + Math.cos((now.yaw * Math.PI) / 180) * 0.2, z: now.z - Math.sin((now.yaw * Math.PI) / 180) * 0.2 }].map((q) => stage.project(q));
            const ahead = [there!.x - here!.x, there!.y - here!.y];
            const tip = (document.querySelector('.ring .vorn')!.getAttribute('d') || 'M0 0').slice(1).split('L')[0]!.split(' ').map((v, i) => Number(v) - [here!.x, here!.y][i]!);
            const mid = knobs.map((b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2, r: b.width / 2 }));
            return {
              yaw: now.yaw, on: mid.some((b) => distance(hull, b.x, b.y) < b.r - 0.5), out: mid.some((b) => b.x < b.r || b.x > innerWidth - b.r || b.y < b.r || b.y > innerHeight - b.r),
              said: [...knobs, document.querySelector('.griffe .schild')!.getBoundingClientRect()].some((b) => b.left < line.right && b.right > line.left && b.top < line.bottom && b.bottom > line.top),
              each: mid.length > 1 && Math.hypot(mid[0]!.x - mid[1]!.x, mid[0]!.y - mid[1]!.y) < mid[0]!.r + mid[1]!.r - 1,
              front: document.querySelector('.ring .vorn')!.getAttribute('d') !== '',
              // The window of a photocell and the funnel of an ear trumpet are at -X, and that is where the arrow points.
              back: tip[0]! * ahead[0]! + tip[1]! * ahead[1]! < 0,
              flight: document.querySelector('.ring .wurf:not(.dunkel)')!.getAttribute('d') !== '',
            };
          }, q.id);
          const throws = ['toaster', 'ventilator', 'kanone', 'katapult'].includes(q.part);
          for (const [what, wrong] of [['auf dem Teil', r.on], ['außerhalb', r.out], ['übereinander', r.each], ['unter der Meldung', r.said], ['ohne Pfeil', !r.front], ['mit verkehrtem Pfeil', r.back !== ['fotozelle', 'hoerrohr'].includes(q.part)], [throws ? 'ohne Wurfbogen' : 'mit Wurfbogen', r.flight !== throws]] as const) if (wrong) bad.push(`${q.part} ${r.yaw}° ${what}`);
          if (argv.includes('--mitschnitt') && i % 3 === 0) await p.page.screenshot({ path: `${OUT}/griffe-${name.replace(' ', '-')}-${q.part}-${r.yaw}.png`, scale: 'css' });
          await p.page.evaluate(() => (document.querySelector('.schild [data-hint^="Links herum"]') as HTMLElement).click());
        }
      }
      check(!bad.length, `${name}: die Griffe liegen neben dem Teil, „vorn“ ist zu erkennen${bad.length ? ` – ${bad.join(' | ')}` : ''}`);
      await p.close();
    }
  },

  /** What lies in the way goes by itself: the info slip when the camera moves, Adele's slip once it has been read. */
  async zettel() {
    const p = await Player.open('&level=4&alle=1', { width: 1366, height: 1024, touch: true });
    const f = await fingers(p);
    const slip = p.page.locator('.geschichte');
    // The bubble about swiping keeps clear of everything on the table, also from above.
    for (const view of ['schräg', 'von oben']) {
      if (view === 'von oben') await p.page.getByRole('button', { name: 'Von oben' }).tap();
      await p.page.waitForTimeout(300);
      await p.still();
      await p.page.waitForTimeout(400);
      if (argv.includes('--mitschnitt')) await p.page.screenshot({ path: `${OUT}/zettel-4-${view.replace(' ', '-')}.png`, scale: 'css' });
      const hit = await p.page.evaluate(async () => {
        const file = '/src/ui/stage.ts';
        const { samples } = (await import(/* @vite-ignore */ file)) as typeof import('../src/ui/stage.ts');
        const { app, session } = window.__game;
        const b = [...document.querySelectorAll<HTMLElement>('.wink .worte')].find((e) => e.checkVisibility())?.getBoundingClientRect();
        return b ? session.level.fixed.filter((q) => samples(q).some((c) => {
          const s = app!.stage.project(c);
          return s.x > b.left && s.x < b.right && s.y > b.top && s.y < b.bottom;
        })).map((q) => q.id) : null;
      });
      check(hit?.length === 0, `Level 4 ${view}: die Blase verdeckt kein Teil${hit ? ` ${hit.join(', ')}` : ' (keine zu sehen)'}`);
    }
    await p.page.getByRole('button', { name: 'Von oben' }).tap();
    await p.still();
    const goal = await p.page.evaluate(() => window.__game.session.level.goal[0]!.part);
    const at = await p.where(goal);
    await p.page.touchscreen.tap(...at);
    await p.frames(3);
    const info = p.page.locator('.auskunft');
    check(await info.isVisible(), 'ein Tipp auf ein festes Teil zeigt seine Karte');
    // Beside the shelf: on it the finger would take a part out instead.
    await f.drag(await p.pixel(0.6, 0, 0.55), await p.pixel(0.9, 0, 0.55));
    await p.page.waitForTimeout(400);
    check(!(await info.isVisible()) && !(await p.parts()).length, 'wer die Kamera bewegt, schließt sie');
    // As if it had been read: free of the machine it stays, on top of it it goes, unless someone holds on to it.
    const read = async (over: boolean, tap = false) => {
      await p.page.evaluate(() => window.__game.app!.openLevel(4));
      await p.ready(4);
      if (over) await p.page.evaluate(() => {
        const { app } = window.__game;
        const r = document.querySelector('.geschichte')!.getBoundingClientRect();
        const l = window.__game.session.level.fixed[0]!;
        const at = app!.stage.project(l);
        document.querySelector<HTMLElement>('.geschichte')!.style.translate = `${at.x - r.x - r.width / 2}px ${at.y - r.y - r.height / 2}px`;
      });
      if (tap) await p.page.locator('.geschichte .hand').first().tap();
      await p.page.evaluate(() => {
        const a = window.__game.app! as unknown as { storyN: number; foldStory(n: number, ms: number): Promise<void> };
        void a.foldStory(a.storyN, 0);
      });
      await p.page.waitForTimeout(500);
      const open = await slip.isVisible();
      await p.page.evaluate(() => (document.querySelector<HTMLElement>('.geschichte')!.style.translate = ''));
      return open;
    };
    check(await read(false), 'Adeles Zettel bleibt liegen, solange er nichts verdeckt');
    check(!(await read(true)), 'verdeckt er die Maschine, klappt er nach dem Lesen ein');
    check(await read(true, true), 'außer jemand hat ihn angetippt');
    // After level 4: straight to the empty table.
    await p.page.evaluate(() => (window.__game.app as unknown as { letter(n: number): void }).letter(4));
    await p.page.waitForTimeout(500);
    await p.page.locator('.brief').getByRole('button', { name: 'Freies Bauen' }).tap();
    await p.ready();
    check(await p.page.locator('[data-modus=frei]').count() === 1, 'der Brief nach Level 4 führt auch zum Freien Bauen');
    await p.close();
  },

  /** The shelf of "Freies Bauen" in every window: every part can be reached, and the tabs stay where they are. */
  async leiste() {
    for (const [name, width, height, touch] of [['1280', 1280, 720, false], ['iPad quer', 1366, 1024, true], ['iPad hoch', 1024, 1366, true], ['iPad klein', 820, 1180, true], ['Handy', 892, 412, true]] as const) {
      const p = await Player.table([], { width, height, touch });
      const f = touch ? await fingers(p) : null;
      const bad: string[] = [];
      const tabs = p.page.locator('.faecher button:enabled');
      const place = () => p.page.locator('.faecher').boundingBox().then((b) => `${b!.x.toFixed(0)}/${b!.y.toFixed(0)}`);
      const first = await place();
      for (const t of await tabs.all()) {
        const label = await t.textContent();
        await t.scrollIntoViewIfNeeded();
        await t.click();
        await p.frames(2);
        if (argv.includes('--mitschnitt')) await p.page.screenshot({ path: `${OUT}/leiste-${name.replace(' ', '-')}-${label!.replaceAll(' ', '-')}.png`, scale: 'css' });
        if ((await place()) !== first) bad.push(`${label}: Reiter gesprungen`);
        const [shelf, knob] = [(await p.page.locator('.leiste').boundingBox())!, (await p.page.locator('.startknopf').boundingBox())!];
        if (shelf.x + shelf.width > knob.x || shelf.x < 0) bad.push(`${label}: reicht unter den Startknopf`);
        const { rolls, n } = await p.page.locator('.teile').evaluate((l) => ({ rolls: l.classList.contains('rollt'), n: l.children.length }));
        if (rolls && f) {
          const [x, y] = [shelf.x + shelf.width * 0.7, shelf.y + shelf.height * 0.55];
          await f.drag([x, y], [x - Math.min(260, shelf.width * 0.5), y + 6]);
          await p.page.waitForTimeout(500);
          if (!(await p.page.locator('.teile').evaluate((l) => l.scrollLeft > Math.min(60, l.scrollWidth - l.clientWidth - 4))) || (await p.parts()).length) bad.push(`${label}: lässt sich nicht wischen`);
        }
        for (let i = 0; i < n; i++) {
          const b = p.page.locator('.teile .teil').nth(i);
          await b.scrollIntoViewIfNeeded();
          await p.frames(2); // at the end of the shelf its arrow goes away
          if (!(await b.evaluate((e) => {
            const r = e.getBoundingClientRect();
            return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
          }))) bad.push(`${label}: ${await b.getAttribute('data-part')} ist verdeckt`);
        }
        if (rolls) {
          await p.page.locator('.teile').evaluate((l) => (l.scrollLeft = 0));
          for (const way of ['rechts', 'links', 'rechts']) {
            await p.page.getByRole('button', { name: `Teile weiter ${way}` }).click({ timeout: 3000 }).catch(() => bad.push(`${label}: Pfeil nach ${way} fehlt`));
            await p.page.waitForTimeout(700);
          }
          await p.page.locator('.teile').evaluate((l) => (l.scrollLeft = l.scrollWidth));
          await p.frames(2);
          if (await p.page.locator('.schub.rechts').isVisible()) bad.push(`${label}: Pfeil am Ende der Leiste`);
        }
        if (rolls && f) {
          // The way to the table takes a part out, also slantwise and from a shelf that scrolls.
          const b = (await p.page.locator('.teile .teil').nth(n - 1).boundingBox())!;
          await f.drag([b.x + b.width / 2, b.y + b.height / 2], await p.pixel(0, 0, 0.1));
          if ((await p.parts()).length !== 1) bad.push(`${label}: lässt sich nicht herausziehen`);
          await p.page.evaluate(() => window.__game.session.clear());
        }
      }
      check(!bad.length, `${name}: jedes Teil ist erreichbar${bad.length ? ` – ${bad.join(' | ')}` : ''}`);
      await p.close();
    }
  },

  /** Changing the room: the curtain opens once, when the engine has everything, and nothing is built after that. */
  async vorhang() {
    const p = await Player.open('&level=4&alle=1');
    await p.page.evaluate('globalThis.__name = (f) => f'); // tsx wraps named functions in it
    await p.page.evaluate(() => {
      const { engine, app } = window.__game;
      const veil = document.querySelector('.vorhang')!;
      const w = window as unknown as { __v: { open: string[]; pending: number; gaps: number[] } };
      w.__v = { open: [], pending: 0, gaps: [] };
      const sync = engine.sync.bind(engine);
      engine.sync = async (s) => {
        w.__v.pending++;
        await sync(s).finally(() => w.__v.pending--);
      };
      let closed = false;
      new MutationObserver(() => {
        const now = veil.classList.contains('zu');
        if (closed && !now) {
          const { level } = window.__game.session;
          const slip = document.querySelector<HTMLElement>('.geschichte')!;
          w.__v.open.push([level.n, w.__v.pending ? 'zu früh' : 'fertig', slip.hidden ? 'ohne Zettel' : 'mit Zettel', app!.touring ? 'Flug' : 'steht'].join(' '));
          let last = performance.now();
          const end = last + 1000;
          const tick = () => {
            const t = performance.now();
            w.__v.gaps.push(t - last);
            last = t;
            if (t < end) requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }
        closed = now;
      }).observe(veil, { attributes: true, attributeFilter: ['class'] });
    });
    const state = () => p.page.evaluate(() => {
      const { __v } = window as unknown as { __v: { open: string[]; gaps: number[] } };
      const { app, session } = window.__game;
      const out = { open: __v.open.splice(0), gap: Math.round(Math.max(0, ...__v.gaps.splice(0))), n: session.level.n, world: session.level.world, room: (app as unknown as { world: string }).world, closed: document.querySelector('.vorhang')!.classList.contains('zu') };
      return out;
    });
    const go = async (...levels: number[]) => {
      for (const n of levels) {
        await p.page.evaluate((k) => void window.__game.app!.openLevel(k), n);
        await p.page.waitForTimeout(100);
      }
      await p.ready();
      return state();
    };
    let s = await go(5);
    check(s.open.length === 1 && s.open[0]!.startsWith('5 fertig mit Zettel'), `der Vorhang geht erst auf, wenn alles steht (${s.open.join(', ')}; längstes Bild danach ${s.gap} ms)`);
    s = await go(6);
    check(!s.open.length && s.n === 6, 'im selben Raum bleibt er offen');
    s = await go(9, 10);
    check(s.open.length === 1 && s.n === 10 && !s.closed && s.room === 'kueche', `zwei Levels schnell hintereinander: das letzte gilt (${JSON.stringify(s)})`);
    s = await go(13, 11);
    check(s.n === 11 && !s.closed && s.room === s.world, `umentschieden, bevor der Raum wechselt (${JSON.stringify(s)})`);
    await p.page.evaluate(() => void window.__game.app!.openSandbox({ world: 'labor', parts: [] }));
    await p.ready();
    s = await state();
    check(s.open.length === 1 && s.open[0]!.startsWith('0 fertig') && s.room === 'labor', `auch im Freien Bauen (${s.open.join(', ')}; ${s.gap} ms)`);
    await p.page.evaluate(() => void window.__game.app!.openTitle());
    await p.ready();
    s = await state();
    check(!s.closed && s.room === s.world && s.open.every((o) => o.includes('fertig')), `und auf dem Weg zum Titelbild (${s.open.join(', ') || 'selber Raum'})`);
    await p.close();
  },

  /** During a run, too: what moves and the goal stay clear of start knob, speed control, edition tab and messages. */
  async gang() {
    for (const [name, width, height, touch] of [['1280', 1280, 720, false], ['iPad quer', 1366, 1024, true], ['iPad hoch', 1024, 1366, true]] as const) {
      const p = await Player.open('&level=1&alle=1', { width, height, touch });
      await p.page.evaluate('globalThis.__name = (f) => f'); // tsx wraps named functions in it
      const bad: string[] = [];
      const levels = list('level').length ? list('level').map(Number) : Array.from({ length: 20 }, (_, i) => i + 1);
      for (const n of levels) {
        await p.page.evaluate((k) => window.__game.app!.openLevel(k), n);
        await p.page.waitForFunction(() => !window.__game.app!.busy);
        await p.page.evaluate(async () => {
          const { session, engine } = window.__game;
          session.load(session.level, session.level.solution);
          await engine.sync(session);
        });
        // The first press may only end the opening flight.
        for (let i = 0; i < 3 && (await p.phase()) === 'build'; i++) {
          await p.page.keyboard.press('Space');
          await p.frames(3);
        }
        const seen = await p.page.evaluate(async () => {
          const { session, engine, app } = window.__game;
          const { director } = engine.controls as unknown as { director: { focus: { x: number; y: number; z: number }; hasHero: boolean } };
          const under = (q: { x: number; y: number; z: number }) => {
            const s = app!.stage.project(q);
            if (s.x < 0 || s.x > innerWidth || s.y < 0 || s.y > innerHeight) return 'außerhalb';
            const e = document.elementFromPoint(s.x, s.y);
            return !e ? 'außerhalb' : e.id === 'view' ? '' : e.closest('[class]')?.className.toString().split(' ')[0] ?? e.tagName;
          };
          const count: Record<string, number> = {};
          let frames = 0;
          await new Promise((r) => setTimeout(r, 600)); // slip and shelf leave
          const end = performance.now() + 60_000;
          while (session.phase === 'run' && performance.now() < end) {
            await new Promise((r) => requestAnimationFrame(r));
            if (!director.hasHero) continue;
            frames++;
            let what = under(director.focus);
            // Where a bang or the goal is about to happen, the camera may let something out of sight that only rolls.
            if (what && engine.controls.cues.some((c) => c.rank >= 2 && !under(c))) what = '';
            if (what) count[what] = (count[what] ?? 0) + 1;
          }
          await new Promise((r) => setTimeout(r, 1500));
          // The launch has a flight of its own, up to the sky and back to the table (CameraRig.ride).
          await engine.controls.ride;
          const goals = session.level.goal.map((g) => session.level.fixed.find((f) => f.id === g.part)).filter((f) => !!f);
          return { phase: session.phase, frames, count, all: goals.length, goals: goals.map((g) => under({ x: g.x, y: g.y + 0.05, z: g.z })).filter(Boolean) };
        });
        if (opt('mitschnitt') || argv.includes('--mitschnitt')) await p.page.screenshot({ path: `${OUT}/gang-${name.replace(' ', '-')}-${n}.png`, scale: 'css' });
        const { außerhalb: lost = 0, ...covers } = seen.count;
        const share = Object.values(covers).reduce((x, y) => x + y, 0) / Math.max(1, seen.frames);
        // The camera may be busy elsewhere for a moment, but one of the goals has to be in the picture at the end.
        // (In level 20 there is only the empty place of the rocket left by then.)
        const missed = seen.goals.length === seen.all && n !== 20;
        if (seen.phase !== 'won' || share > 0.05 || lost / Math.max(1, seen.frames) > 0.2 || missed) {
          bad.push(`${n}: ${seen.phase}, ${Math.round(share * 100)} % verdeckt ${JSON.stringify(seen.count)} von ${seen.frames}, Ziel ${seen.goals.join() || 'frei'}`);
        }
        await p.page.evaluate(() => window.__game.app!.openTitle());
        await p.page.waitForFunction(() => !window.__game.app!.busy);
      }
      check(!bad.length, `${name}: im Lauf bleibt das Geschehen frei${bad.length ? ` – ${bad.join(' | ')}` : ''}`);
      await p.close();
    }
  },

  /** Selecting, turning, moving, duplicating, deleting, undo and redo. */
  async bauen() {
    const p = await Player.table();
    const { mouse, keyboard } = p.page;
    const shelf = await p.shelf('domino');
    await p.drag(shelf, await p.pixel(0.6, 0, 0.4));
    const [a] = await p.parts();
    check(a !== undefined && near(a.x, 0.6) && near(a.z, 0.4), 'Teil liegt');
    check(await p.page.locator('.schild').isVisible(), 'nach dem Absetzen ist es gewählt');
    await keyboard.press('Control+z');
    check((await p.parts()).length === 0, 'auch das Setzen lässt sich zurücknehmen');
    await keyboard.press('Control+Shift+z');
    await mouse.click(...await p.where(a!.id));
    await keyboard.press('r');
    check((await p.parts())[0]!.yaw === 45, 'R dreht um eine Stufe');
    await keyboard.press('Shift+R');
    check((await p.parts())[0]!.yaw === 0, 'Umschalt + R dreht zurück');
    await p.page.getByRole('button', { name: 'Links herum drehen' }).click();
    check((await p.parts())[0]!.yaw === 45, 'der Knopf dreht auch');
    // Rotation handle; it follows with the next frame
    await p.frames(3);
    const knob = await p.knob(-135);
    await p.drag(knob.from, knob.to);
    check((await p.parts())[0]!.yaw === 270, `der Ring dreht mit dem Zeiger (${(await p.parts())[0]!.yaw}°)`);
    await keyboard.press('ArrowRight');
    check(!near((await p.parts())[0]!.x, 0.6) || !near((await p.parts())[0]!.z, 0.4), 'Pfeiltasten schieben das gewählte Teil');
    await keyboard.press('Control+z');
    // Moving with the mouse, wheel turns meanwhile, the camera stays.
    const cam = await p.camera();
    const from = await p.where(a!.id);
    const d0 = await p.pixel(0.6, 0, 0.4);
    const d1 = await p.pixel(0.8, 0, 0.2);
    await p.drag(from, [from[0] + d1[0] - d0[0], from[1] + d1[1] - d0[1]], { hold: true });
    await mouse.wheel(0, 120);
    await p.frames(2);
    await mouse.up();
    await p.frames(2);
    const m = (await p.parts())[0]!;
    check(near(m.x, 0.8) && near(m.z, 0.2), `Teil folgt der Maus (${m.x}, ${m.z})`);
    check(m.yaw !== 270, 'das Mausrad dreht beim Ziehen');
    check((await p.camera()) === cam, 'die Kamera blieb stehen');
    await keyboard.press('Control+z');
    check(near((await p.parts())[0]!.x, 0.6), 'eine Bewegung ist ein Schritt beim Rückgängigmachen');
    await keyboard.press('Control+Shift+z');
    check(near((await p.parts())[0]!.x, 0.8), 'Wiederholen');
    // Escape while dragging restores.
    const w = await p.where(a!.id);
    await p.drag(w, [w[0] - 150, w[1]], { hold: true });
    await keyboard.press('Escape');
    await mouse.up();
    check(near((await p.parts())[0]!.x, 0.8), 'Esc beim Ziehen stellt alles zurück');
    // Duplicate, delete with the key, delete by dragging into the shelf.
    await mouse.click(...await p.where(a!.id));
    await keyboard.press('d');
    check((await p.parts()).length === 2, 'D verdoppelt');
    await keyboard.press('Delete');
    check((await p.parts()).length === 1, 'Entf löscht');
    await p.drag(await p.where(a!.id), shelf);
    check((await p.parts()).length === 0, 'Zurückziehen in die Leiste löscht');
    await p.page.getByRole('button', { name: 'Rückgängig' }).first().click();
    check((await p.parts()).length === 1, 'Rückgängig holt es zurück');
    await p.page.getByRole('button', { name: 'Tisch leeren' }).click();
    check((await p.parts()).length === 0, 'Tisch leeren');
    await p.page.locator('.meldung').getByRole('button', { name: 'Rückgängig' }).click();
    check((await p.parts()).length === 1, 'Leeren lässt sich zurücknehmen');
    await p.page.getByRole('button', { name: 'Tisch leeren' }).click();
    await p.page.getByRole('button', { name: 'Rückgängig' }).first().click();
    await p.page.waitForTimeout(400);
    check((await p.parts()).length === 1 && !(await p.page.locator('.meldung').isVisible()), 'auch über den Knopf oben, und die Meldung geht mit');
    // Occupied and outside: falls to the nearest free spot, never into another part.
    const b0 = (await p.parts())[0]!;
    await p.drag(shelf, await p.pixel(b0.x, 0, b0.z));
    const q = (await p.parts()).at(-1)!;
    check((await p.parts()).length === 2 && Math.hypot(q.x - b0.x, q.z - b0.z) > 0.01, 'besetzter Platz: rutscht daneben');
    await keyboard.press('Escape');
    // Click a part in the shelf, click the table.
    await mouse.click(...shelf);
    await mouse.move(...await p.pixel(-0.2, 0, 0.45), { steps: 6 });
    await mouse.click(...await p.pixel(-0.2, 0, 0.45));
    check((await p.parts()).some((r) => near(r.x, -0.2) && near(r.z, 0.45)), 'Anklicken und auf den Tisch klicken setzt auch');
    // Orbit next to the parts does not change the table.
    const n = JSON.stringify(await p.parts());
    await keyboard.press('Escape');
    await p.drag(await p.pixel(-0.7, 0, 0.5), await p.pixel(-0.3, 0, 0.5));
    check((await p.camera()) !== cam && JSON.stringify(await p.parts()) === n, 'Ziehen neben den Teilen dreht nur den Blick');
    await p.close();
    // Fixed parts explain themselves.
    const l = await Player.open('&level=1');
    const goal = await l.page.evaluate(() => window.__game.session.level.goal[0]!.part);
    await l.page.mouse.click(...await l.where(goal));
    await l.frames(3);
    check(await l.page.locator('.auskunft').isVisible() && (await l.page.locator('.auskunft').textContent())!.includes('Das Ziel.'), 'feste Teile erklären sich beim Anklicken');
    await l.close();
    // Whoever grabs something during the opening flight is taken to the seat at once.
    const e = await Player.early();
    await e.drag(await e.tray(0), [640, 380], { hold: true });
    await e.ready();
    const pose = () => e.page.evaluate(() => JSON.stringify(window.__game.engine.controls.pose()));
    const [before, touring] = [await pose(), await e.page.evaluate(() => window.__game.app!.touring)];
    await e.page.waitForTimeout(400);
    check(!touring && (await pose()) === before, 'Zugreifen beendet den Kameraflug');
    await e.page.mouse.up();
    await e.frames(2);
    check((await e.parts()).length === 1, 'und das Teil ist in der Hand geblieben');
    await e.close();
  },

  /** Balls on rails and ramps, track parts that click together. */
  async bahn() {
    const p = await Player.table([{ part: 'rampe', x: -0.2, y: 0, z: 0, yaw: 0, params: { groesse: 'gross' } }]);
    const ramp = (await p.parts())[0]!;
    let top = { x: 0, y: 0, z: 0 };
    for (let i = -8; i <= 0; i++) for (const y of supportHeights(i * 0.05, 0, [ramp], 'kugeln')) if (y > top.y) top = { x: i * 0.05, y, z: 0 };
    check(top.y > 0, `die Rampe trägt eine Kugel (${top.x}, ${top.y})`);
    await p.drag(await p.shelf('stahlkugel'), await p.pixel(top.x, top.y + 0.02, top.z));
    const ball = (await p.parts())[1];
    check(ball !== undefined && near(ball.y, top.y), `eine Kugel liegt oben auf der Rampe (y = ${ball?.y}, erwartet ${top.y})`);
    // A rail dropped roughly in front of the ramp joins it, with Alt it does not.
    const j = await p.page.evaluate(() => {
      const { editor } = window.__game.app!;
      const g = [{ ...editor.draft(window.__game.session.level.inventory.find((i) => i.part === 'schiene')!), id: '_x' }];
      return editor.joints(g, true).map((c) => c.group[0]!);
    });
    check(j.length > 0, `die Rampe bietet Anschlüsse für eine Schiene (${j.length})`);
    const t = j.find((q) => q.y === 0) ?? j[0]!;
    const rail = await p.shelf('schiene');
    const near2 = await p.pixel(t.x + 0.06, t.y, t.z + 0.06);
    await p.drag(rail, near2);
    const r1 = (await p.parts()).find((q) => q.part === 'schiene');
    check(r1 !== undefined && near(r1.x, t.x) && near(r1.z, t.z) && near(r1.y, t.y), `die Schiene rastet ein (${r1?.x}, ${r1?.y}, ${r1?.z} statt ${t.x}, ${t.y}, ${t.z})`);
    await p.page.keyboard.press('Delete');
    await p.page.keyboard.down('Alt');
    await p.drag(rail, near2);
    await p.page.keyboard.up('Alt');
    const r2 = (await p.parts()).find((q) => q.part === 'schiene');
    check(r2 !== undefined && !(near(r2.x, t.x) && near(r2.z, t.z)), `mit Alt nicht (${r2?.x}, ${r2?.z})`);
    await p.close();
  },

  /** Failing, returning quickly, restarting, speeds. */
  async lauf() {
    const p = await Player.open('&level=1');
    await p.drag(await p.tray(0), await p.pixel(0.1, 0, 0));
    await p.page.keyboard.press('Space');
    check((await p.phase()) === 'run', 'läuft');
    await p.page.locator('.leiste').waitFor({ state: 'hidden', timeout: 3000 });
    check(true, 'die Leiste ist während des Laufs weg');
    await p.page.locator('.tempo label').nth(3).click();
    check((await p.page.evaluate(() => window.__game.session.speed)) === 2, 'doppeltes Tempo');
    await p.page.keyboard.press(',');
    check((await p.page.evaluate(() => window.__game.session.speed)) === 1, 'Komma macht langsamer');
    await p.page.locator('.tempo label').nth(3).click();
    await p.page.locator('.meldung.sichtbar').waitFor({ timeout: 30_000 });
    check(await p.page.locator('.meldung').getByRole('button', { name: 'Zurück zum Aufbau' }).isVisible(), 'sanfter Hinweis, wenn nichts mehr passiert');
    await p.page.keyboard.press('Space');
    const ms = await p.page.evaluate(() => window.__game.app!.lastReset);
    check(ms < 100, `zurück zum Aufbau in ${ms.toFixed(1)} ms`);
    check((await p.phase()) === 'build' && (await p.parts()).length === 1, 'alles steht noch da');
    for (let i = 0; i < 6; i++) {
      await p.page.keyboard.press('Space');
      await p.frames(6);
    }
    check((await p.phase()) === 'build', 'schnelles Starten und Zurücksetzen verträgt es auch');
    await p.close();
  },

  /** Hints: price, order, ghost part. */
  async tipps() {
    const p = await Player.open('&level=1');
    const tips = p.page.locator('.tipps');
    await p.page.keyboard.press('t');
    check(await tips.locator('.preis').isVisible(), 'der erste Tipp nennt seinen Preis');
    await tips.getByRole('button', { name: 'Ersten Tipp zeigen' }).click();
    await tips.getByRole('button', { name: 'Zweiten Tipp zeigen' }).click();
    check((await tips.locator('li').count()) === 2, 'zwei Tipps als Text');
    await tips.getByRole('button', { name: 'Dritten Tipp zeigen' }).click();
    await p.page.locator('.meldung.sichtbar').waitFor({ timeout: 3000 });
    check((await tips.locator('li').count()) === 3, 'der dritte deutet ein Teil an');
    check(!(await tips.textContent())!.includes('null'), 'kein Textmüll auf dem Zettel');
    await p.still();
    const under = await p.page.evaluate(() => {
      const { app, session } = window.__game;
      const r = document.querySelector('.tipps')!.getBoundingClientRect();
      return [...session.level.fixed, ...session.level.solution].filter((q) => {
        const s = app!.stage.project({ x: q.x, y: q.y + 0.04, z: q.z });
        return s.x > r.left && s.x < r.right && s.y > r.top && s.y < r.bottom;
      }).length;
    });
    check(under === 0, `die Szene rückt neben den Zettel (${under} Teile darunter)`);
    check((await p.page.evaluate((k) => {
      window.__game.app!.save.flush();
      return JSON.parse(localStorage.getItem(k)!).levels[1].hints;
    }, KEY)) === 3, 'verbrauchte Tipps sind gespeichert');
    await p.page.keyboard.press('Escape');
    await p.page.evaluate(() => window.__game.solve());
    await p.page.keyboard.press('Space');
    await p.solved();
    check((await p.page.locator('.karte .urteil .da').count()) === 2, 'mit Tipp gibt es zwei Sterne');
    await p.page.getByRole('button', { name: 'Noch einmal ansehen' }).click();
    await p.frames(5);
    check(!(await p.page.locator('.karte').isVisible()), 'Wiederholung läuft ohne Karte');
    await p.page.locator('.karte').waitFor({ state: 'visible', timeout: 30_000 });
    await p.close();
  },

  /** Saving, reloading, broken data, erasing, locks. */
  async speichern() {
    let p = await Player.open('&level=1');
    await p.drag(await p.tray(0), await p.pixel(0.1, 0, 0));
    await p.page.reload();
    await p.ready();
    check((await p.parts()).length === 1, 'der Aufbau ist nach dem Neuladen noch da');
    await p.page.getByRole('button', { name: 'Einstellungen' }).click();
    await p.page.locator('.einstellungen').getByRole('button', { name: 'Spielstand löschen' }).click();
    await p.page.locator('.frage').getByRole('button', { name: 'Alles löschen' }).click();
    await p.ready();
    check(await p.page.evaluate((k) => Object.keys(JSON.parse(localStorage.getItem(k)!).levels).length === 0, KEY), 'der Spielstand ist gelöscht');
    await p.page.getByRole('button', { name: 'Tagebuch' }).click();
    check(await p.page.locator('.plan').nth(1).isDisabled(), 'Level 2 ist gesperrt');
    await p.close();
    p = await Player.open('', { save: '{"version":1,"levels":{"1":{"solved":' });
    check(await p.page.getByRole('button', { name: 'Anfangen' }).isVisible(), 'zerstörter Spielstand: das Spiel startet trotzdem');
    check(await p.page.evaluate((k) => localStorage.getItem(`${k}.defekt`) !== null, KEY), 'und hebt die Reste auf');
    await p.close();
    p = await Player.open('', { save: { version: 1, current: 'x', levels: { 1: { solved: true, table: [{ part: 'gibtsnicht', x: 0, y: 0, z: 0 }, 5, null] }, 99: {} }, settings: { quality: 'blau', volume: { musik: 7 } }, seen: 3 } });
    check((await p.page.evaluate(() => window.__game.app!.save.data.settings.volume.musik)) === 1, 'unsinnige Werte werden zurechtgerückt');
    await p.close();
  },

  /** Free building: unlimited parts, save, share, open again. */
  async frei() {
    const p = await Player.open('&alle=1');
    await p.page.getByRole('button', { name: 'Freies Bauen' }).click();
    await p.ready();
    await p.page.getByRole('button', { name: 'Mechanik' }).click();
    const shelf = await p.shelf('domino');
    for (const x of [-0.2, -0.1, 0]) await p.drag(shelf, await p.pixel(x, 0, 0.1));
    check((await p.parts()).length === 3, 'drei Teile liegen');
    await p.page.locator('[data-hint="Meine Maschinen"]').click();
    await p.page.locator('#maschinenname').fill('Kleine Kette');
    await p.page.locator('.werkbank').getByRole('button', { name: 'Speichern' }).click();
    check((await p.page.locator('.maschinen strong').textContent()) === 'Kleine Kette', 'gespeichert');
    await p.page.locator('.maschinen').getByRole('button', { name: 'Link kopieren' }).click();
    await p.page.locator('.werkbank [role=status]', { hasText: 'Zwischenablage' }).waitFor();
    const link = await p.page.evaluate(() => navigator.clipboard.readText());
    check(link.includes('#maschine=z'), `Link: ${link.slice(0, 80)}`);
    await p.page.keyboard.press('Escape');
    // Another room, from the bar: what stands on the table comes along.
    await p.page.locator('[data-hint="Anderer Raum"]').click();
    await p.page.locator('.raeume').getByRole('button', { name: 'Küche' }).click();
    await p.ready();
    check((await p.page.evaluate(() => window.__game.session.level.world)) === 'kueche' && (await p.parts()).length === 3, 'der Knopf „Raum“ zieht mit der Maschine um');
    await p.page.locator('[data-hint=Tagebuch]').click();
    check(await p.page.locator('.reiter.frei').isEnabled(), '„Freies Bauen“ steht auch im Tagebuch');
    await p.page.keyboard.press('Escape');
    await p.page.waitForTimeout(500);
    await p.page.getByRole('button', { name: 'Tisch leeren' }).click();
    await p.page.goto(new URL(`?dev&ui=1&alle=1&x=1${link.slice(link.indexOf('#'))}`, url).href);
    await p.ready();
    await p.page.getByRole('button', { name: 'Maschine aufbauen' }).click();
    await p.page.waitForFunction(() => window.__game.session.placements.length === 3, undefined, { timeout: 20_000 });
    check(true, 'der Link baut die Maschine wieder auf');
    await p.close();
  },

  /** Adele's voice and the drawings, with stand-ins for both. */
  async stimme() {
    const p = await Player.open('', { extras: true });
    const said = () => p.page.evaluate(() => (window as unknown as { __gesagt: string[] }).__gesagt.filter((x) => !x.includes('=')).join());
    await p.page.getByRole('button', { name: 'Anfangen' }).click();
    await p.ready();
    check((await said()) === 'level-01', `der Zettel spricht beim ersten Öffnen (${await said()})`);
    check(await p.page.locator('.geschichte .tusche img').isVisible(), 'die Zeichnung liegt auf dem Zettel');
    await p.page.locator('.geschichte').getByRole('button', { name: 'Anhalten' }).click();
    check((await said()) === 'level-01,still', 'das Zeichen hält sie an');
    await p.page.locator('.geschichte').getByRole('button', { name: 'Vorlesen' }).click();
    check((await said()) === 'level-01,still,level-01', 'und spielt sie noch einmal');
    await p.page.keyboard.press('Space');
    check((await said()).endsWith('level-01,still'), 'beim Start schweigt sie');
    await p.page.keyboard.press('Space');
    await p.page.locator('[data-hint=Einstellungen]').click();
    const slider = p.page.getByRole('slider', { name: 'Adele' });
    await slider.fill('30');
    check(await p.page.evaluate(() => (window as unknown as { __gesagt: string[] }).__gesagt.at(-1) === 'stimme=0.3'), 'eigener Regler für ihre Lautstärke');
    await p.page.keyboard.press('Escape');
    await p.page.reload();
    await p.ready();
    await p.page.getByRole('button', { name: 'Weiterspielen' }).click();
    await p.ready();
    check((await said()) === 'level-01', `sie liest jedes Mal vor (${await said()})`);
    await p.page.locator('[data-hint=Tagebuch]').click();
    check(await p.page.locator('.seite.links .tusche img').isVisible() && await p.page.locator('.plan .tusche img').count() === 1, 'Zeichnungen im Tagebuch');
    check((await said()) === 'level-01,still,raum-werkstatt', `das Tagebuch auch (${await said()})`);
    await p.close();
    // Whoever has switched it off is read to only the first time, and on request.
    const q = await Player.open('', { extras: true, save: { version: 2, settings: { aloud: false }, seen: ['stimme:level-01'] } });
    await q.page.getByRole('button', { name: 'Anfangen' }).click();
    await q.ready();
    check(await q.page.evaluate(() => !(window as unknown as { __gesagt: string[] }).__gesagt.includes('level-01')), 'ausgeschaltet bleibt sie beim zweiten Mal still');
    await q.close();
  },

  /** The camera of a run: calm at the end, and the player's as soon as they touch it. */
  async kamera() {
    const p = await Player.open('&level=9&alle=1', { width: 1366, height: 1024, touch: true });
    const pose = () => p.page.evaluate(() => window.__game.engine.controls.pose());
    const eye = () => p.page.locator('.folge input').isChecked();
    const beside = () => p.page.evaluate(() => {
      const app = window.__game.app! as unknown as { stage: { screenBox(q: unknown): { x0: number; x1: number; y0: number; y1: number } } };
      const { fixed, goal } = window.__game.session.level;
      const [b, r] = [app.stage.screenBox(fixed.find((f) => f.id === goal[0]!.part)), document.querySelector('.karte')!.getBoundingClientRect()];
      return { frei: b.x1 < r.left || b.x0 > r.right || b.y1 < r.top || b.y0 > r.bottom, imBild: b.x0 > 0 && b.x1 < innerWidth && b.y0 > 0 && b.y1 < innerHeight, links: document.querySelector('.karte')!.classList.contains('links') };
    });
    const start = async (n: number) => {
      await p.page.evaluate((k) => window.__game.app!.openLevel(k), n);
      await p.ready(n);
      await p.page.evaluate(() => window.__game.solve());
      await p.page.locator('.startknopf').tap();
      await p.page.waitForFunction(() => window.__game.session.world.time > 0.6);
    };
    for (const n of [9, 14, 16]) {
      await start(n);
      await p.page.waitForFunction(() => window.__game.session.phase === 'won', undefined, { timeout: 60_000 });
      const a = await pose();
      await p.page.locator('.karte').waitFor({ state: 'visible' });
      await p.page.waitForTimeout(2600);
      const [b, r] = [await pose(), await beside()];
      if (argv.includes('--mitschnitt')) await p.page.screenshot({ path: `${OUT}/karte-${n}.png`, scale: 'css' });
      check(b.distance > a.distance * 0.97, `Level ${n}: nach dem Sieg fährt sie nicht heran (${a.distance.toFixed(2)} → ${b.distance.toFixed(2)})`);
      check(r.frei && r.imBild, 'das Ziel liegt neben der Karte');
    }
    await start(9);
    check(await eye(), 'der Knopf zeigt, dass die Kamera folgt');
    const f = await fingers(p);
    await f.drag([300, 700], [420, 700]);
    await p.page.waitForTimeout(300);
    check(!(await eye()), 'wer im Lauf dreht, hat die Kamera, und der Knopf zeigt es');
    await p.page.locator('.folge').tap();
    await p.page.waitForTimeout(200);
    check(await eye() && await p.page.evaluate(() => window.__game.engine.controls.following), 'ein Druck gibt sie der Regie zurück');
    await f.drag([420, 700], [330, 700]);
    await p.page.waitForFunction(() => window.__game.session.phase === 'won', undefined, { timeout: 60_000 });
    await p.page.waitForTimeout(1000);
    const c = await pose();
    await p.page.locator('.karte').waitFor({ state: 'visible' });
    await p.page.waitForTimeout(1500);
    const d = await pose();
    if (argv.includes('--mitschnitt')) await p.page.screenshot({ path: `${OUT}/karte-spieler.png`, scale: 'css' });
    check(Math.abs(c.distance - d.distance) < 0.01 && Math.abs(c.azimuth - d.azimuth) < 0.2 && Math.abs(c.target[0] - d.target[0]) < 0.01, 'dann bleibt sie auch nach dem Sieg, wo sie ist');
    const r = await beside();
    check(r.frei || !r.imBild, `und die Karte weicht aus (${JSON.stringify(r)})`);
    await p.page.locator('.karte').getByRole('button', { name: 'Weiter tüfteln' }).tap();
    await p.page.waitForTimeout(1200);
    check(Math.abs((await pose()).azimuth - d.azimuth) < 0.2 && await eye(), 'beim Umbauen auch; der nächste Lauf gehört wieder der Regie');
    await p.close();
  },

  /** The second notebook, the way the child gets there: all twenty solved in an older version, now there is mail. */
  async band2() {
    const old = readFileSync(new URL('../tests/alt/spielstand-8078dc1.json', import.meta.url), 'utf8').trim();
    const stored = (p: Player) => p.page.evaluate((k) => ({ main: JSON.parse(localStorage.getItem(k)!), more: JSON.parse(localStorage.getItem(`${k}.band2`) ?? 'null'), copy: localStorage.getItem(`${k}.sicherung`) }), KEY);
    const said = (p: Player) => p.page.evaluate(() => (window as unknown as { __gesagt: string[] }).__gesagt.filter((x) => !x.includes('=') && x !== 'still').at(-1));
    const free = (p: Player) => p.page.locator('.plan:enabled').evaluateAll((l) => l.map((b) => Number((b as HTMLElement).dataset['level'])));
    const win = async (p: Player) => {
      await p.page.evaluate(() => {
        const g = window.__game;
        for (const { part, x, y, z, yaw, params } of g.session.level.solution) g.app!.editor.place({ part, x, y, z, yaw, ...(params ? { params } : {}) });
        g.app!.go();
        g.advance(g.session.level.timeout ?? 45);
      });
      await p.solved();
    };

    // Nothing delivered: not a word about it anywhere.
    let p = await Player.open('', { save: old, stages: 0, extras: true });
    check(!(await p.page.locator('.titelbild .post').count()) && /von 60 Sternen/.test((await p.page.locator('.titelbild').textContent())!), 'ohne ausgelieferte Etappe: keine Post, 60 Sterne');
    await p.page.getByRole('button', { name: 'Tagebuch' }).click();
    check(!(await p.page.locator('.baende, .briefmarke').count()) && await p.page.locator('.reiter').count() === 6, 'im Tagebuch gibt es nur den ersten Band');
    await p.page.keyboard.press('Escape');
    await p.page.evaluate(() => (window.__game.app as unknown as { ending(): void }).ending());
    check(await p.page.locator('.brief.ende').getByRole('button', { name: 'Zum Titelbild' }).isVisible(), 'nach dem Abspann geht es zum Titelbild');
    check(!(await p.page.evaluate(() => { void window.__game.app!.openSandbox(); return window.__game.session.level.inventory.some((i) => i.part === 'weiche'); })), 'neue Teile fehlen im Freien Bauen');
    await p.close();

    // One stage: letter, notebook, three open levels.
    p = await Player.open('', { save: old, stages: 1, extras: true, touch: true, width: 1194, height: 834 });
    const asked: string[] = [];
    p.page.on('request', (r) => /illustrationen\/(?!.*wand)/.test(r.url()) && asked.push(r.url().split('/').at(-1)!.replace(/\..*/, '')));
    await p.page.locator('.titelbild .post button').tap();
    check((await p.page.locator('.brief h1').textContent()) === 'Ein Paket von Adele' && (await said(p)) === 'band-2', 'auf dem Titelbild liegt das Paket, und Adele liest den Brief vor');
    await p.page.getByRole('button', { name: 'Auspacken' }).tap();
    await opened(p);
    check((await p.page.locator('.seite.links h2').textContent()) === 'Hamburg' && (await said(p)) === 'etappe-01', 'Auspacken schlägt das zweite Tagebuch in Hamburg auf');
    check((await free(p)).join() === '21,22,23' && await p.page.locator('.plan').count() === 10, `drei von zehn Plänen sind offen (${await free(p)})`);
    check(['etappe-01', 'level-21', 'level-22', 'level-23'].every((id) => asked.includes(id)) && asked.every((id) => /^(level-2[123]|etappe-01|einband-[12])$/.test(id)), `geladen werden nur Zeichnungen dieser Seite (${asked})`);
    await p.page.locator('.briefmarke').nth(1).tap();
    await opened(p);
    check((await said(p)) === 'noch-unterwegs' && !(await free(p)).length, 'die Nordsee ist noch unterwegs');
    const page = () => p.page.locator('.seite.links h2').textContent();
    check(await p.page.getByRole('button', { name: 'Erstes Tagebuch Level 1–20' }).isVisible(), 'über dem Buch steht, wo die ersten zwanzig sind');
    await p.page.getByRole('button', { name: 'Erstes Tagebuch' }).tap();
    await opened(p);
    check((await page()) === 'Sternwarte' && await p.page.locator('.plan').count() === 4 && await p.page.locator('.reiter.frei').isEnabled(), 'der Reiter führt in den ersten Band');
    await p.page.getByRole('button', { name: 'Reisetagebuch' }).tap();
    await opened(p);
    check((await page()) === 'An der Nordsee', 'und zurück auf die Seite, die offen war');
    for (const [key, where] of [['PageUp', 'Hamburg'], ['PageUp', 'Sternwarte'], ['PageUp', 'Labor'], ['PageDown', 'Sternwarte'], ['PageDown', 'Hamburg']] as const) {
      await p.page.keyboard.press(key);
      await opened(p);
      check((await page()) === where, `Blättern geht über den Einband hinweg: ${where}`);
    }

    // An old level once more: it starts empty, and the journey does not forget where it was.
    await p.page.getByRole('button', { name: 'Erstes Tagebuch' }).tap();
    await opened(p);
    await p.page.getByRole('button', { name: 'Küche' }).tap();
    await opened(p);
    check((await free(p)).join() === '9,10,11,12', `in der Küche ist alles offen (${await free(p)})`);
    await p.page.locator('.plan[data-level="9"]').tap();
    await p.ready();
    check((await p.page.evaluate(() => window.__game.session.level.n)) === 9, 'ein altes Level startet');
    await p.page.locator('[data-hint=Tagebuch]').tap();
    await opened(p);
    check((await page()) === 'Küche', 'das Tagebuch liegt dann in der Küche offen');
    await p.page.getByRole('button', { name: 'Reisetagebuch' }).tap();
    await opened(p);
    check((await page()) === 'Hamburg' && (await free(p)).join() === '21,22,23', 'die Reise wartet, wo sie war');

    // Solving: the next one, then the letter after the seventh, whichever they are.
    await p.page.locator('.plan[data-level="22"]').tap();
    await p.ready();
    check((await p.page.evaluate(() => window.__game.session.level.n)) === 22, 'ein Tipp auf den Plan öffnet das Level');
    await win(p);
    await p.page.locator('.karte .haupt').tap();
    await p.ready();
    check((await p.page.evaluate(() => window.__game.session.level.n)) === 23, 'Nächstes Level: 23, nicht das ausgelassene 21');
    await p.page.evaluate(() => { for (const n of [23, 24, 25, 26, 27]) window.__game.app!.save.level(n).solved = true; });
    await p.page.evaluate(() => void window.__game.app!.openLevel(28));
    await p.ready(28);
    await win(p);
    check((await p.page.locator('.karte .haupt').textContent()) === 'Es ist Post da', 'nach dem siebten ist Post da');
    await p.page.locator('.karte .haupt').tap();
    check((await said(p)) === 'post-01', 'der Brief wird vorgelesen');
    await p.page.getByRole('button', { name: 'Weiter ans Meer' }).tap();
    await opened(p);
    check((await p.page.locator('.seite.links h2').textContent()) === 'An der Nordsee' && (await said(p)) === 'noch-unterwegs', 'und führt zur nächsten Seite, auch wenn sie noch leer ist');
    await p.page.locator('.briefmarke').nth(0).tap();
    await opened(p);
    check((await free(p)).join() === '21,22,23,24,25,26,27,28,29,30', 'zurück in Hamburg ist alles offen, was fehlt');
    await p.page.getByRole('button', { name: /^Brief lesen/ }).tap();
    check((await p.page.locator('.brief h1').textContent()) === 'Gut rangiert', 'der Brief lässt sich noch einmal lesen');
    await p.page.locator('.brief .schliessen').tap();
    await p.page.locator('.buch').waitFor();
    await p.page.waitForTimeout(400);
    const s = await stored(p);
    check(s.copy === old, 'der alte Spielstand liegt unverändert daneben');
    check(s.main.current === 20 && Object.keys(s.main.levels).length === 20 && Object.keys(s.main.levels).every((n) => JSON.stringify(s.main.levels[n].solution) === JSON.stringify(JSON.parse(old).levels[n].solution)), 'im ersten Band hat sich nichts verändert');
    check([22, 23, 24, 25, 26, 27, 28].every((n) => s.more.levels[n].solved), 'der zweite liegt für sich');
    await p.close();

    // The next stage arrives later.
    p = await Player.open('', { stages: 2, extras: true, touch: true, width: 1024, height: 1366, save: old });
    await p.page.evaluate(([k, more]) => localStorage.setItem(`${k}.band2`, more!), [KEY, JSON.stringify(s.more)]);
    await p.page.evaluate(() => Object.defineProperty(window.__game.app!.save, 'flush', { value() {} }));
    await p.page.reload();
    await p.ready();
    check(/An der Nordsee/.test((await p.page.locator('.titelbild .post').textContent())!), 'eine Etappe, die später kommt, meldet sich auf dem Titelbild');
    await p.page.locator('.titelbild .post button').tap();
    check((await p.page.locator('.seite.links h2').textContent()) === 'An der Nordsee' && (await free(p)).join() === '31,32,33', 'und ist offen');
    await p.page.locator('.buch .schliessen').tap();
    const read = await p.page.locator('.titelbild .post').waitFor({ state: 'detached', timeout: 3000 }).then(() => true, () => false);
    check(read && /von 120 Sternen/.test((await p.page.locator('.titelbild').textContent())!), 'danach ist die Post gelesen');
    await p.close();
  },

  /** On a tablet the notebook has the graphics card for itself: behind it nothing is drawn, and a run waits for its reader. */
  async pause() {
    const old = readFileSync(new URL('../tests/alt/spielstand-8078dc1.json', import.meta.url), 'utf8').trim();
    for (const device of ['tablet', 'rechner']) {
      const p = await Player.open(`&level=4&geraet=${device}`, { save: old, stages: 10, extras: true, width: 1366, height: 1024 });
      await p.page.evaluate(() => {
        const { engine } = window.__game, w = window as unknown as { __bilder: number }, { render } = engine;
        w.__bilder = 0;
        engine.render = function (dt: number) { w.__bilder++; return render.call(this, dt); };
      });
      const passes = async () => {
        const now = () => p.page.evaluate(() => ({ bilder: (window as unknown as { __bilder: number }).__bilder, zeit: window.__game.session.world.time }));
        const a = await now();
        await p.page.waitForTimeout(600);
        const b = await now();
        return { bilder: b.bilder - a.bilder, zeit: b.zeit - a.zeit };
      };
      await p.page.evaluate(() => window.__game.app!.go());
      const before = await passes();
      await p.page.evaluate(() => window.__game.app!.openJournal());
      await opened(p);
      const open = await passes();
      await p.page.getByRole('button', { name: 'Reisetagebuch' }).click();
      await opened(p);
      check((await p.page.locator('.seite.links h2').textContent()) === 'Hamburg' && await p.page.locator('.seite.links .tusche img').count() === 1 && await p.page.locator('.doppelseite img').count() === 4, `${device}: nach dem Bandwechsel liegt jede Zeichnung nur einmal da (${await p.page.locator('.doppelseite img').count()})`);
      for (const key of ['PageUp', 'PageDown']) {
        await p.page.keyboard.press(key);
        await opened(p);
      }
      check((await p.page.locator('.seite.links h2').textContent()) === 'Hamburg' && await p.page.locator('.plan').count() === 10, `${device}: hin und her geblättert steht alles wieder da`);
      const silent = () => p.page.evaluate(() => (window as unknown as { __gesagt: string[] }).__gesagt.filter((x) => x.startsWith('effekte=')).at(-1));
      const quiet = await silent();
      await p.page.locator('.buch > .schliessen').click();
      await p.page.locator('.buch').waitFor({ state: 'detached' });
      const after = await passes();
      check(before.bilder > 5 && before.zeit > 0.2 && after.bilder > 5 && after.zeit > 0.2 && (await silent()) !== 'effekte=0', `${device}: der Lauf geht vor und nach dem Tagebuch (${JSON.stringify([before, after])})`);
      check(device === 'tablet' ? !open.bilder && !open.zeit && quiet === 'effekte=0' : open.bilder > 5 && open.zeit > 0.2 && quiet !== 'effekte=0', `${device}: ${device === 'tablet' ? 'dahinter steht alles still' : 'dahinter geht es weiter'} (${JSON.stringify(open)}, ${quiet})`);
      await p.close();
    }
  },

  /** After long play the page is replaced by a new one, and nobody loses anything by it. */
  async erneuern() {
    const p = await Player.open('&level=1&geraet=tablet', { width: 1366, height: 1024 });
    const worn = (starts: number) => p.page.evaluate((n) => {
      Object.assign(window, { __alt: true });
      Object.assign((window.__game.app as unknown as { wear: object }).wear, { starts: n });
    }, starts);
    const fresh = async (n: number) => {
      await p.page.waitForFunction(() => !(window as unknown as { __alt?: boolean }).__alt && window.__game?.ready, undefined, { timeout: 60_000 });
      await p.ready(n);
    };
    await p.drag(await p.tray(0), await p.pixel(0.1, 0, 0));
    await worn(40);
    const back = (minutes: number) => p.page.evaluate((m) => {
      Object.assign((window.__game.app as unknown as { wear: object }).wear, { weg: Date.now() - m * 60_000 });
      document.dispatchEvent(new Event('visibilitychange'));
    }, minutes);
    await back(1);
    await p.page.waitForTimeout(900);
    check(await p.page.evaluate(() => '__alt' in window), 'nach einer Minute Pause bleibt die Seite');
    await back(6);
    await fresh(1);
    check((await p.parts()).length === 1, 'nach langer Pause kommt eine neue Seite, und das Teil liegt noch da');
    await worn(100);
    await p.page.evaluate(() => void window.__game.app!.openLevel(2));
    await fresh(2);
    check(await p.page.evaluate(() => !localStorage.getItem('wpd.verlust') && window.__game.app!.save.data.current === 2), 'nach vielen Starts öffnet Level 2 in einer neuen Seite, und das zählt nicht als Absturz');
    await p.drag(await p.tray(0), await p.pixel(0.1, 0, 0));
    await worn(199);
    await p.page.evaluate(() => window.__game.start());
    await p.page.waitForTimeout(700);
    check(await p.page.evaluate(() => '__alt' in window), 'im Lauf bleibt die Seite');
    await p.page.evaluate(() => window.__game.session.reset());
    await fresh(2);
    check((await p.parts()).length === 1, 'wer sehr lange an einem Level sitzt, bekommt sie zwischen zwei Starts, mit seinem Aufbau');
    await p.close();
  },

  /** Ten plans on a page have to be easy to hit and to be seen whole, on every tablet and either way up. */
  async zehn() {
    for (const [width, height] of [[1366, 1024], [1024, 1366], [1194, 834], [834, 1194], [1133, 744], [744, 1133], [1280, 720]] as const) {
      const p = await Player.open('&alle=1', { stages: 10, touch: width !== 1280, width, height });
      await p.page.evaluate(() => {
        for (let n = 21; n < 31; n++) Object.assign(window.__game.app!.save.level(n), { solved: true, noHint: true, par: true });
        window.__game.app!.openJournal(1);
      });
      await opened(p);
      const look = () => p.page.evaluate(() => {
        const all = [...document.querySelectorAll('.plan, .reiter, .band, .buch > .schliessen')].map((e) => ({ was: e.className, b: e.getBoundingClientRect() }));
        return {
          klein: all.filter(({ b }) => Math.min(b.width, b.height) < 43).map(({ was, b }) => `${was} ${b.width.toFixed(0)}×${b.height.toFixed(0)}`),
          draussen: all.filter(({ b }) => b.left < 0 || b.right > innerWidth + 0.5 || b.top < 0 || b.bottom > innerHeight + 0.5).map(({ was }) => was),
          rollt: [...document.querySelectorAll('.doppelseite, .doppelseite > .seite')].filter((e) => e.scrollHeight > e.clientHeight + 1 && getComputedStyle(e).overflowY !== 'visible').map((e) => `${e.className} ${e.scrollHeight}/${e.clientHeight}`),
          titel: [...document.querySelectorAll<HTMLElement>('.plan .was')].filter((e) => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().bottom > e.closest('li')!.getBoundingClientRect().bottom + 4).map((e) => e.textContent),
        };
      });
      for (let i = 0; i < 10; i++) {
        if (i) {
          await p.page.locator('.briefmarke').nth(i).click();
          await opened(p);
        }
        const r = await look();
        // The window of a computer has a mouse.
        const klein = width === 1280 ? [] : r.klein;
        check(!klein.length && !r.draussen.length && !r.rollt.length && !r.titel.length, `${width}×${height}, Etappe ${i + 1}: alles zu sehen und gut zu treffen ${JSON.stringify({ ...r, klein })}`);
      }
      await p.page.getByRole('button', { name: 'Erstes Tagebuch' }).click();
      await opened(p);
      const r = await look();
      check(await p.page.locator('.plan').count() === 4 && !r.draussen.length && !r.rollt.length, `${width}×${height}: der erste Band passt daneben auch ganz ${JSON.stringify(r)}`);
      await p.close();
    }
  },

  /** One edition: drawings and Adele's voice from `plus`. A choice made in an older version no longer counts. */
  async fassung() {
    const drawn = (p: Player) => p.page.locator('.geschichte .tusche img').getAttribute('src');
    const said = (p: Player) => p.page.evaluate(() => (window as unknown as { __gesagt: string[] }).__gesagt.filter((x) => !x.includes('=')).join());
    const moving = (p: Player) => p.page.evaluate(() => [...document.querySelectorAll('.geschichte .wort')].filter((w) => w.getAnimations().length).length);
    for (const old of ['pur', 'plus']) {
      const p = await Player.open('', { extras: true, save: { version: 2, settings: { compare: true }, seen: ['feder:level-01'] }, old });
      check(await p.page.evaluate(() => localStorage.getItem('wpd.variante') === null), `alte Wahl „${old}“ ist vergessen`);
      check(!/Fassung|Nur Opus/.test((await p.page.locator('.titelbild').textContent())!), 'das Titelbild fragt nicht nach einer Fassung');
      await p.page.getByRole('button', { name: 'Anfangen' }).click();
      await p.ready();
      check((await said(p)) === 'level-01', `Adele spricht (${await said(p)})`);
      await p.page.keyboard.press('v');
      check((await drawn(p))!.includes('/plus/') && !(await p.page.locator('[class*=fassung]').count()), 'Zeichnung aus „plus“, die Taste V tut nichts mehr');
      if (old === 'plus') {
        await p.page.evaluate(() => (window.__game.app as unknown as { ending(): void }).ending());
        const credits = (await p.page.locator('dl.abspann').textContent())!;
        check(/Vorspannselbst gerendert/.test(credits) && /Bilder, Musik und Stimmemit spezialisierten Modellen/.test(credits) && /Geräuschemit Astra/.test(credits), 'der Abspann nennt, wer was gemacht hat');
      }
      await p.close();
    }

    let p = await Player.open('&variante=pur', { extras: true });
    await p.page.getByRole('button', { name: 'Anfangen' }).click();
    await p.page.locator('.geschichte .wort').first().waitFor();
    await p.page.waitForTimeout(150);
    check((await drawn(p))!.includes('/pur/') && (await moving(p)) > 0, '?variante=pur: Zeichnung aus „pur“, und der Zettel schreibt sich');
    await p.page.locator('.geschichte .hand').click();
    check((await moving(p)) === 0, 'ein Klick zeigt den ganzen Text');
    await p.page.locator('.geschichte .vorlesen').click();
    check(await p.page.evaluate(() => (window.__vorgelesen ?? []).length === 1 && window.__vorgelesen![0] === window.__game.session.level.story), 'vorlesen kann dort die Stimme des Geräts');
    await p.close();
    p = await Player.open('&variante=plus&level=1', { extras: true });
    check((await drawn(p))!.includes('/plus/') && (await said(p)) === 'level-01', '?variante=plus: Zeichnung und Stimme aus „plus“');
    await p.close();
  },

  /** Pictures on the walls: the right ones hang there from the first moment of a room, however slowly they arrive. */
  async wand() {
    for (const touch of [false, true]) {
      const p = await Player.open('&alle=1', { touch, wand: 1500, width: 1366, height: 1024 });
      const seen = [await p.page.evaluate(() => window.__wand)];
      for (const n of [5, 9, 13, 17, 1]) {
        await p.page.evaluate((k) => {
          window.__wand = [];
          return window.__game.app!.openLevel(k);
        }, n);
        await p.ready();
        seen.push(await p.page.evaluate(() => window.__wand));
      }
      const rooms = seen.map((l) => [...new Set(l)]);
      check(rooms.every((l) => l.length === 1 && /^(\w+:1 ?){2,}$/.test(l[0]!)), `${touch ? 'Tablet' : 'Rechner'}: jeder Raum zeigt sie vom ersten Bild an (${rooms.map((l) => l.join(' → ')).join(' | ')})`);
      await p.close();
    }
  },

  /** The tablet's version on such a card: every texture finds a format, and no frame is lost after the room has changed. */
  async astc() {
    const p = await Player.open('&level=1&alle=1', { width: 1366, height: 1024, touch: true, bc: true });
    for (const n of [11, 18, 1]) {
      await p.page.evaluate((k) => window.__game.app!.openLevel(k), n);
      await p.ready(n);
      if (argv.includes('--mitschnitt')) await p.page.screenshot({ path: `${OUT}/astc-${n}.png`, scale: 'css' });
    }
    await p.close();
  },

  /** Opening film: first start, sound, skipping, from the title, which file and with which subtitles. */
  async vorspann() {
    let p = await Player.open('&film=1', { films: null });
    check(await p.page.locator('.titelbild').isVisible() && !(await p.page.getByRole('button', { name: 'Vorspann ansehen' }).count()), 'ohne Datei direkt zum Titelbild');
    await p.close();
    const some = sampleFilms();
    if (!some) {
      console.log('   ffmpeg fehlt, der Rest dieses Tests entfällt');
      return;
    }
    p = await Player.open('&film=1', { films: some, calm: true });
    check(await p.page.locator('.titelbild').isVisible() && !(await p.page.locator('.film').count()), 'bei reduzierter Bewegung startet er nicht von selbst');
    check(await p.page.getByRole('button', { name: 'Vorspann ansehen' }).isVisible(), 'ist aber da');
    await p.close();

    p = await Player.open('&film=1', { films: some, gate: true });
    const state = () => p.page.evaluate(() => {
      const v = document.querySelector<HTMLVideoElement>('.film video')!;
      return { film: v.dataset['film'], t: v.currentTime, on: !v.paused, muted: v.muted, volume: v.volume, text: document.querySelector('.filmtext')!.textContent };
    });
    const playing = () => p.page.waitForFunction(() => (document.querySelector<HTMLVideoElement>('.film video')?.currentTime ?? 0) > 0.2, undefined, { timeout: 20_000 });
    check(!(await p.page.locator('.film').count()), 'vor dem ersten Klick kein Film');
    await p.page.getByRole('button', { name: 'Eintreten' }).click();
    await playing();
    let s = await state();
    check(s.film === 'mix' && s.on && !s.muted && Math.abs(s.volume - 0.8) < 0.01, `er läuft mit Ton (${JSON.stringify(s)})`);
    await p.page.waitForFunction(() => window.__game.app!.covered);
    await p.page.keyboard.press('Enter');
    await p.page.locator('.film').waitFor({ state: 'detached', timeout: 5000 });
    check(await p.page.locator('.titelbild').isVisible() && !(await p.page.evaluate(() => window.__game.app!.covered)), 'eine Taste führt zum Titelbild');
    await p.page.reload();
    await p.ready();
    check(await p.page.locator('.titelbild').isVisible(), 'beim zweiten Start kein Vorspann');
    await p.page.getByRole('button', { name: 'Vorspann ansehen' }).click();
    await playing();
    await p.page.evaluate(() => (document.querySelector<HTMLVideoElement>('.film video')!.currentTime = 27.6));
    await p.page.locator('.film').waitFor({ state: 'detached', timeout: 15_000 });
    check(await p.page.locator('.titelbild').isVisible(), 'am Ende geht er ins Titelbild über');
    await p.page.getByRole('button', { name: 'Vorspann ansehen' }).click();
    await playing();
    await p.page.mouse.click(400, 300);
    await p.page.locator('.film').waitFor({ state: 'detached', timeout: 5000 });
    check(true, 'ein Klick überspringt');
    await p.close();

    // A subtitle for each sentence that is not written in the picture.
    const ohne = { pur: some['pur']!, plus: some['plus']! };
    for (const [query, da, want, text] of [['', ohne, 'pur', ''], ['&variante=pur', some, 'pur', ''], ['&variante=plus', some, 'plus', 'Ich bin dann mal weg.']] as [string, Record<string, Buffer>, string, string][]) {
      p = await Player.open(`&film=1${query}`, { films: da, gate: true });
      await p.page.getByRole('button', { name: 'Eintreten' }).click();
      await playing();
      await p.page.evaluate(() => (document.querySelector<HTMLVideoElement>('.film video')!.currentTime = 4));
      await p.page.waitForTimeout(500);
      s = await state();
      check(s.film === want && s.text === text, `${query || 'solange der eigene Film fehlt'}: Film „${want}“, Untertitel „${s.text}“`);
      await p.close();
    }
  },

  /** The plain scripted mode that all other tools use. */
  async werkzeug() {
    const context = await browser.newContext({ viewport: { width: 800, height: 500 } });
    const page = await context.newPage();
    await page.goto(new URL('?dev', url).href);
    await page.waitForFunction(() => window.__game?.ready, undefined, { timeout: 240_000 });
    const r = await page.evaluate(async () => {
      const g = window.__game;
      await g.level(1);
      await g.solve();
      g.start();
      const t0 = g.state().time;
      await new Promise((f) => setTimeout(f, 300));
      const t1 = g.state().time;
      g.advance(10);
      return { still: t0 === t1, phase: g.state().phase, ui: document.querySelector('#ui') !== null || document.querySelector('#laden:not([hidden])') !== null };
    });
    check(r.still, '?dev: die Zeit steht ohne advance()');
    check(r.phase === 'won', '?dev: solve() und advance() lösen Level 1');
    check(!r.ui, '?dev: keine Oberfläche');
    await context.close();
  },
};

// ---------------------------------------------------------------- screenshots

/** On a touch format a click would be a mouse: the help would speak of keys and text fields would take the focus. */
const presses = (f: { touch?: boolean }) => (l: Locator) => (f.touch ? l.tap() : l.click());
const FORMATS: Record<string, { width: number; height: number; touch?: boolean; scale?: number }> = {
  1280: { width: 1280, height: 720 }, 1920: { width: 1920, height: 1080 }, 3360: { width: 3360, height: 1890 },
  'ipad-quer': { width: 1366, height: 1024, touch: true, scale: 2 }, 'ipad-hoch': { width: 1024, height: 1366, touch: true, scale: 2 },
  'ipad-klein': { width: 820, height: 1180, touch: true, scale: 2 },
  // Not a target, but nothing may overlap: a telephone, with the address bar and without.
  handy: { width: 892, height: 412, touch: true, scale: 2 }, 'handy-leiste': { width: 892, height: 344, touch: true, scale: 2 }, 'handy-hoch': { width: 412, height: 892, touch: true, scale: 2 },
};
const started = { version: 1, current: 1, levels: { 1: { solved: true, noHint: true, par: false } }, seen: ['erste:nehmen', 'erste:luecke', 'erste:starten', 'erste:drehen', 'erste:hoehe', 'erste:blick'] };

const SCREENS: Record<string, (f: (typeof FORMATS)[string], shot: (p: Player, name?: string) => Promise<void>) => Promise<void>> = {
  async laden(f, shot) {
    const p = await Player.open('&film=1', { ...f, films: sampleFilms(), gate: true });
    await shot(p);
    await p.page.keyboard.press('Space');
    await p.page.locator('.film video').waitFor();
    await p.page.waitForTimeout(900);
    await p.page.evaluate(() => (document.querySelector<HTMLVideoElement>('.film video')!.currentTime = 4));
    await p.page.waitForTimeout(500);
    await shot(p, 'film');
    await p.page.keyboard.press('Space');
    await p.ready();
    await p.page.evaluate(() => {
      const a = window.__game.app! as unknown as { veil: HTMLElement; enter(w: string): Promise<boolean> };
      void a.enter('dachboden');
    });
    await p.page.waitForTimeout(900);
    await shot(p, 'vorhang');
    await p.close();
  },
  async titel(f, shot) {
    const p = await Player.open('', f);
    await p.page.waitForTimeout(1200);
    await shot(p);
    await p.close();
  },
  async unterwegs(f, shot) {
    const p = await Player.open('&huelle=laedt,neu,installieren', f);
    await p.page.waitForTimeout(600);
    await shot(p);
    await p.close();
  },
  async anfang(f, shot) {
    const p = await Player.open('&level=1', f);
    await p.page.waitForTimeout(900);
    await shot(p);
    await p.close();
  },
  async bau(f, shot) {
    const p = await Player.open('&level=1', { ...f, save: started });
    const s = await solution(p);
    await p.page.evaluate((l) => {
      const g = window.__game;
      for (const { slot: _s, ...q } of l) g.session.add(q);
      g.app!.editor.select(g.session.placements[1]!.id);
    }, s.slice(0, 3));
    await p.page.waitForTimeout(700);
    await shot(p);
    await p.close();
  },
  async ziehen(f, shot) {
    const p = await Player.open('&level=1', { ...f, touch: false, save: started });
    const s = (await solution(p))[0]!;
    await p.drag(await p.tray(0), await p.pixel(s.x, s.y, s.z), { hold: true });
    await p.page.waitForTimeout(300);
    await shot(p);
    await p.close();
  },
  async lauf(f, shot) {
    const p = await Player.open('&level=1', { ...f, save: started });
    await p.page.evaluate(() => {
      window.__game.app!.go();
    });
    await p.page.locator('.meldung.sichtbar').waitFor({ timeout: 40_000 });
    await p.page.waitForTimeout(400);
    await shot(p);
    await p.close();
  },
  async karte(f, shot) {
    const p = await Player.open('&level=1', { ...f, save: started });
    await p.page.evaluate(async () => {
      await window.__game.solve();
      window.__game.app!.go();
    });
    await p.solved();
    await p.page.waitForTimeout(1600);
    await shot(p);
    await p.close();
  },
  async tipps(f, shot) {
    const p = await Player.open('&level=1', { ...f, save: { ...started, levels: {} } });
    await p.page.evaluate(() => (document.querySelector('[data-key=T]') as HTMLElement).click());
    await p.page.waitForTimeout(500);
    await shot(p, 'preis');
    for (let i = 0; i < 3; i++) await p.page.locator('.tipps .taste').click();
    await p.page.waitForTimeout(700);
    await shot(p, 'drei');
    await p.close();
  },
  async tagebuch(f, shot) {
    const p = await Player.open('', { ...f, save: started });
    await p.page.getByRole('button', { name: 'Tagebuch' }).click();
    await p.page.waitForTimeout(900);
    await shot(p);
    await p.page.locator('.reiter').nth(2).click();
    await p.page.waitForTimeout(330);
    await shot(p, 'blaettern');
    await p.page.waitForTimeout(900);
    await shot(p, 'kueche');
    await p.close();
  },
  async reise(f, shot) {
    const p = await Player.open('', { ...f, stages: 2, save: { ...started, levels: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [i + 1, { solved: true, noHint: true, par: false }])) } });
    await presses(f)(p.page.locator('.titelbild .post button'));
    await p.page.waitForTimeout(900);
    await shot(p, 'brief');
    await presses(f)(p.page.getByRole('button', { name: 'Auspacken' }));
    await p.page.waitForTimeout(1600);
    await shot(p);
    await presses(f)(p.page.getByRole('button', { name: 'Erstes Tagebuch' }));
    await p.page.waitForTimeout(1600);
    await shot(p, 'erster-band');
    await p.close();
  },
  async einstellungen(f, shot) {
    const p = await Player.open('&level=1', { ...f, save: started });
    const press = presses(f);
    await press(p.page.locator('[data-hint=Einstellungen]'));
    await p.page.waitForTimeout(700);
    await shot(p);
    await press(p.page.locator('.tasten summary'));
    await p.page.waitForTimeout(300);
    await shot(p, 'tasten');
    await p.close();
  },
  async frei(f, shot) {
    const p = await Player.open('&alle=1', { ...f, save: started });
    const press = presses(f);
    await press(p.page.getByRole('button', { name: 'Freies Bauen' }));
    await p.ready();
    await p.page.waitForTimeout(700);
    await shot(p);
    await press(p.page.locator('[data-hint="Meine Maschinen"]'));
    await p.page.waitForTimeout(600);
    await shot(p, 'maschinen');
    await p.close();
  },
  async brief(f, shot) {
    const p = await Player.open('&level=1', { ...f, save: started });
    await p.page.evaluate(() => (window.__game.app as unknown as { letter(n: number): void }).letter(4));
    await p.page.waitForTimeout(700);
    await shot(p);
    await p.page.keyboard.press('Escape');
    await p.page.waitForTimeout(500);
    await p.page.evaluate(() => (window.__game.app as unknown as { ending(): void }).ending());
    await p.page.waitForTimeout(700);
    await shot(p, 'ende');
    await p.close();
  },
};

async function pictures(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const formats = list('format').length ? list('format') : Object.keys(FORMATS);
  const screens = list('schirm').length ? list('schirm') : Object.keys(SCREENS);
  for (const f of formats) {
    for (const s of screens) {
      // Upright a telephone only shows that it wants to be turned.
      if (f === 'handy-hoch' && s !== 'titel') continue;
      try {
        await SCREENS[s]!(FORMATS[f]!, async (p, name) => {
          const file = `${OUT}/${s}${name ? `-${name}` : ''}-${f}.png`;
          // Drawings fade in once they are loaded.
          await p.page.waitForFunction(() => [...document.images].every((i) => i.complete && !i.style.opacity && !i.getAnimations().length), null, { timeout: 30_000 });
          await p.page.screenshot({ path: file, scale: 'css' });
          console.log(file);
        });
      } catch (e) {
        failures++;
        console.log(`✗ ${s} (${f}): ${String(e).slice(0, 600)}`);
      }
    }
  }
}

try {
  if (argv.includes('--bilder')) await pictures();
  else {
    const only = list('nur');
    for (const [name, run] of Object.entries(TESTS)) {
      if (only.length && !only.includes(name)) continue;
      const before = failures;
      const t = performance.now();
      try {
        await run();
      } catch (e) {
        failures++;
        console.log(`   ✗ ABBRUCH ${String((e as Error).stack ?? e).slice(0, 900)}`);
      }
      console.log(`${failures === before ? '✓' : '✗'} ${name} (${((performance.now() - t) / 1000).toFixed(1)} s)`);
    }
  }
} finally {
  await browser.close();
  await server?.close();
}
console.log(failures ? `${failures} Fehler` : 'alles in Ordnung');
process.exit(failures ? 1 : 0);
