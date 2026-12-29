/**
 * Lets a test player who does not know the solutions play the real game with a finger: one long browser session (headless
 * Chrome, iPad format, drafts included) that takes orders from the command line.
 *
 *   tools/cpu.sh npx tsx tools/blind.ts dienst --out .shots/blind-e1 &     starts the session, prints "bereit"
 *   npx tsx tools/blind.ts level 21 + bild start                          orders; "+" separates several in one call
 *   npx tsx tools/blind.ts ende                                           closes browser and dev server
 *
 * RULES FOR THE TEST PLAYER, otherwise the test is worthless:
 *   - What a part does is learned from the info cards in the game and from trying, not from docs/PARTS.md: that file
 *     describes some tricks almost word for word (the switchback of level 28, for example).
 *   - Not to be read either: src/levels/, tests/levels*, tests/etappe*, docs/LEVELS*.md, tools/validate-levels.ts,
 *     pipeline/audio/, pipeline/illustrationen/, and older pictures in .shots/. No trying out of many places by script.
 *   - The player knows the table from the pictures only. The driver therefore reports no centimetres and neither names nor
 *     places of the fixed parts, and one aims at pixels of the picture, as with a finger. Keep it that way when adding
 *     orders. (The height in cm on the plate of a part is shown by the game itself.)
 *
 * Orders (<x> <y> = pixels in the picture, 1366×1024; <teil> = number of a part of one's own from `lage`, e.g. p1):
 *   level <n>                    opens a level                lage                    own parts and the shelf
 *   bild [name]                  screenshot                   text                    everything the interface says right now
 *   knoepfe                      every visible button         tippe <text>            taps the button with this label
 *   tippauf <x> <y>              taps there, e.g. on a fixed part for its info card
 *   nimm <bauteil> <x> <y>       drags a part out of the shelf, finger to this pixel, and lets go; the part floats a little
 *                                above the finger. <bauteil> = name or number of the slot from `lage`
 *   schieb <teil> <x> <y>        the same with a part that is already on the table
 *   halte <bauteil|teil> <x> <y> the same without letting go; then `bild`, `halte` again to correct, `los` to let go
 *   setz <bauteil|teil> <x> <y>  corrects the finger until the ghost of the part itself is at this pixel, as one does by eye,
 *                                and lets go
 *   waehle <teil>                taps a placed part           weg <teil>              drags it back into the shelf
 *   dreh <teil> links|rechts [n] taps the arrows on its plate hoeher | tiefer <teil> [n]
 *   stell <teil> <text>          taps a setting on its plate  leer                    taps the bare table
 *   lauf <t> <t> …               starts, takes a picture at each of these seconds (or a little later: the machine keeps
 *                                running), joins them to one sheet and waits for the end or for second `--bis` (25);
 *                                `--name x` names the sheet, `--tempo ¼` (½, 2) runs slower or faster, for closer pictures
 *   zurueck                      back to building             tipp                    opens the hints
 *   oben                         view from above, on and off  blick <dx> <dy>         swipes over the table (pixels)
 *   naeher [n] | weiter [n] | alles                           camera buttons          warte <s>
 *   format hoch|quer             holds the iPad upright (1024×1366) or across; open the level again afterwards
 *
 * Everything happens through touches on the screen. The driver asks the page only where the parts of one's own appear in the
 * picture, never touches the solution of a level, and removes `solve`, `place`, `level` and `custom` of the development
 * interface as soon as the page has loaded. The session holds one of the slots of tools/cpu.sh for as long as it runs.
 */
import { mkdirSync, rmSync } from 'node:fs';
import { createServer as createHttp, request } from 'node:http';
import { join, resolve } from 'node:path';
import type { CDPSession, Page } from 'playwright-core';
import type { DevApi } from '../src/game/devapi.ts';

declare global {
  interface Window { __game: DevApi }
}

const argv = process.argv.slice(2);
const opt = (k: string, d = '') => {
  const i = argv.indexOf(`--${k}`);
  return i < 0 ? d : (argv[i + 1] ?? '');
};
const SOCKET = opt('socket', '/tmp/was-passiert-dann-blind.sock');
type XY = [number, number];

if (argv[0] === 'dienst') await serve();
else {
  const req = request({ socketPath: SOCKET, method: 'POST', path: '/' }, (res) => {
    res.setEncoding('utf8').on('data', (t: string) => process.stdout.write(t));
    res.on('end', () => { process.exitCode = res.headers['x-fehler'] ? 1 : 0; });
  });
  req.on('error', (e) => { console.error(`Kein Dienst: ${e.message}`); process.exitCode = 1; });
  req.end(JSON.stringify(argv));
}

async function serve(): Promise<void> {
  const { chromium } = await import('playwright-core');
  const { createServer } = await import('vite');
  const { default: sharp } = await import('sharp');
  const OUT = resolve(opt('out', '.shots/blind'));
  mkdirSync(OUT, { recursive: true });

  const vite = await createServer({ logLevel: 'silent', server: { port: 0, hmr: false, watch: null } });
  await vite.listen();
  const browser = await chromium.launch({
    channel: 'chrome', headless: true,
    args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
  });
  const context = await browser.newContext({ viewport: { width: 1366, height: 1024 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1, locale: 'de-DE' });
  // tsx names inner functions through a helper that does not exist in the page.
  await context.addInitScript({ content: 'globalThis.__name = (f) => f;' });
  // Between two orders the picture stands still: the player looks and thinks, and the machine has other work to do.
  await context.addInitScript({ content: `{
    const next = window.requestAnimationFrame.bind(window);
    let held = null;
    window.requestAnimationFrame = (f) => held ? held.push(f) : next(f);
    window.__ruhe = (still) => { const h = held; held = still ? h ?? [] : null; if (!still) h?.forEach((f) => next(f)); };
  }` });
  const page: Page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/404|Failed to load/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  const cdp: CDPSession = await context.newCDPSession(page);

  // ---------------------------------------------------------------- eyes and fingers

  const frames = (n: number) => page.evaluate(async (k) => {
    for (let i = 0; i < k; i++) await new Promise((r) => requestAnimationFrame(r));
  }, n);
  /** Waits until the level is there and the camera has come to rest. */
  const ready = async () => {
    await page.waitForFunction(() => window.__game?.ready && !window.__game.app!.busy && !window.__game.app!.touring && !document.querySelector('#laden:not(.fertig)'), undefined, { timeout: 240_000 });
    await still();
  };
  const still = () => page.evaluate(async () => {
    const cam = window.__game.engine.camera;
    let key = '';
    for (let same = 0, n = 0; same < 12 && n < 600; n++) {
      await new Promise((r) => requestAnimationFrame(r));
      const now = [...cam.position.toArray(), ...cam.quaternion.toArray()].map((v) => v.toFixed(4)).join();
      same = now === key ? same + 1 : 0;
      key = now;
    }
  });
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: XY) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: at[0], y: at[1], id: 0 }] : [] });
  const glide = async (from: XY, to: XY, steps = 12) => {
    for (let i = 1; i <= steps; i++) {
      await touch('touchMove', [from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps]);
      await frames(1);
    }
  };
  const tapAt = async (at: XY) => { await page.touchscreen.tap(...at); await frames(3); };
  const pixel = (x: number, y: number, z: number) => page.evaluate(([a, b, c]) => window.__game.pixel(a!, b!, c!), [x, y, z]);
  /** Where a part of one's own appears in the picture. */
  const where = async (id: string): Promise<XY> => {
    await one(id);
    return page.evaluate((i) => window.__game.where(i), id);
  };
  const phase = () => page.evaluate(() => window.__game.session.phase);
  const time = () => page.evaluate(() => window.__game.session.world.time);
  const placed = () => page.evaluate(() => window.__game.session.placements.map((p) => ({ ...p })));
  /** Where the ghost of the part in the hand appears in the picture. */
  const ghostAt = () => page.evaluate(() => {
    const c = window.__game.app!.bench.carry;
    const s = c && (c.spot?.[0] ?? c.want);
    return s ? window.__game.pixel(s.x, s.y, s.z) : null;
  });
  const ghost = async () => {
    const at = await ghostAt();
    return at ? `Geist im Bild bei ${at.map(Math.round).join(' ')}` : 'nichts in der Hand';
  };

  /** Every button and switch that is visible and not covered by something else. */
  const buttons = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('button, summary, label, [role=button], .teil')].filter((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true })).map((e) => {
    const b = e.getBoundingClientRect();
    const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
    const top = document.elementFromPoint(x, y);
    return { label: (e.getAttribute('aria-label') ?? e.dataset['hint'] ?? e.innerText ?? '').replace(/\s+/g, ' ').trim(), text: (e.innerText ?? '').replace(/\s+/g, ' ').trim(),
      x: Math.round(x), y: Math.round(y), free: !!top && (e === top || e.contains(top) || top.contains(e)), off: (e as HTMLButtonElement).disabled === true, plate: !!e.closest('.schild') };
  }).filter((b) => b.x > 0 && b.y > 0 && b.x < innerWidth && b.y < innerHeight));
  const tap = async (label: string, plate = false) => {
    const all = (await buttons()).filter((b) => b.free && (!plate || b.plate));
    const is = (f: (l: string) => boolean) => all.find((b) => f(b.label.toLowerCase()) || f(b.text.toLowerCase()));
    const l = label.toLowerCase();
    const b = is((t) => t === l) ?? is((t) => t.startsWith(l)) ?? is((t) => t.includes(l));
    if (!b) throw new Error(`Keine Taste „${label}“. Es gibt: ${all.map((q) => q.label || q.text).join(' | ')}`);
    if (b.off) throw new Error(`„${b.label}“ ist gesperrt`);
    await tapAt([b.x, b.y]);
    return b.label || b.text;
  };

  /** Takes a part out of the shelf or from the table, unless the finger holds one already, and moves it to this pixel. */
  const carry = async (part: string, to: XY): Promise<void> => {
    if (!held) {
      let from: XY;
      if ((await placed()).some((p) => p.id === part)) from = await where(part);
      else {
        const slot = /^\d+$/.test(part) ? page.locator('.teile .teil').nth(Number(part) - 1) : page.locator(`.teile .teil[data-part=${part}]`).first();
        if (!await slot.count()) throw new Error(`${part} gibt es weder auf dem Tisch noch in der Leiste`);
        await slot.scrollIntoViewIfNeeded();
        const b = (await slot.boundingBox())!;
        from = [b.x + b.width / 2, b.y + b.height / 2];
      }
      await touch('touchStart', from);
      held = [from[0], from[1] - 60];
      await glide(from, held, 5);
    }
    await glide(held, to, 16);
    held = to;
    await frames(4);
  };
  const release = async (): Promise<string> => {
    held = null;
    await touch('touchEnd');
    await frames(4);
    return `${await layout()}\n${await say()}`;
  };

  const say = () => page.evaluate(() => {
    const seen = (e: Element) => (e as HTMLElement).checkVisibility({ visibilityProperty: true, opacityProperty: true });
    const out: string[] = [];
    for (const [name, sel] of [['Aufgabe', '.aufgabe'], ['Notiz', '.geschichte'], ['Meldung', '.meldung.sichtbar'], ['Tipps', '.tipps'], ['Schild', '.schild'], ['Auskunft', '.auskunft'], ['Karte', '.karte'], ['Wink', '.wink']] as const) {
      for (const e of document.querySelectorAll(sel)) if (seen(e)) out.push(`${name}: ${(e as HTMLElement).innerText.replace(/\s*\n\s*/g, ' / ').trim()}`);
    }
    return out.join('\n');
  });
  const layout = async () => {
    const own = await Promise.all((await placed()).map(async (p) => `  ${p.id} ${p.part} im Bild bei ${(await where(p.id)).map(Math.round).join(' ')}`));
    return page.evaluate((mine) => [`Level ${window.__game.session.level.n} „${window.__game.session.level.title}“, Phase ${window.__game.session.phase}`,
      'Von Dir:', ...mine,
      'Leiste:', ...[...document.querySelectorAll<HTMLElement>('.teile .teil')].map((e, i) => `  ${i + 1} ${e.dataset['part']} „${(e.getAttribute('aria-label') ?? e.innerText).replace(/\s+/g, ' ').trim()}“`)].join('\n'), own);
  };
  const picture = async (name: string) => {
    const path = join(OUT, `${name}.png`);
    await page.screenshot({ path, scale: 'css' });
    return path;
  };
  /** A pixel on the table where nothing stands and nothing of the interface lies. */
  const bare = () => page.evaluate(() => {
    const { session, app } = window.__game;
    const all = [...session.level.fixed, ...session.placements];
    for (let z = 0.65; z > -0.6; z -= 0.1) for (let x = -1.2; x < 1.25; x += 0.1) {
      const p = app!.stage.project({ x, y: 0, z });
      const free = all.every((q) => { const b = app!.stage.screenBox(q); return p.x < b.x0 - 30 || p.x > b.x1 + 30 || p.y < b.y0 - 30 || p.y > b.y1 + 30; });
      if (free && document.elementFromPoint(p.x, p.y)?.id === 'view') return [p.x, p.y] as [number, number];
    }
    throw new Error('Kein freier Fleck auf dem Tisch');
  });
  const select = async (id: string) => {
    const chosen = () => page.evaluate(() => window.__game.app!.editor.selected);
    if (await chosen() === id) return;
    await tapAt(await where(id));
    // The plate of another part may lie on top of it: a tap on the bare table puts it away.
    if (await chosen() !== id) {
      await tapAt(await bare());
      await tapAt(await where(id));
    }
    if (await chosen() !== id) throw new Error(`${id} ließ sich nicht antippen: Etwas liegt im Bild davor`);
  };
  const one = async (id: string) => {
    const p = (await placed()).find((q) => q.id === id);
    if (!p) throw new Error(`${id} steht nicht auf dem Tisch`);
    return p;
  };

  let shots = 0;
  let level = 0;
  /** Where the finger rests that holds a part, see `halte`. */
  let held: XY | null = null;

  // ---------------------------------------------------------------- orders

  const ORDERS: Record<string, (a: string[], o: Record<string, string>) => Promise<string>> = {
    async level([n]) {
      level = Number(n);
      shots = 0;
      await page.goto(new URL(`?dev&ui=1&geraet=tablet&entwurf&alle=1&level=${level}`, vite.resolvedUrls!.local[0]).href);
      await ready();
      await page.evaluate(() => { for (const k of ['solve', 'place', 'level', 'custom'] as const) delete (window.__game as Partial<DevApi>)[k]; });
      return `${await layout()}\n${await say()}`;
    },
    lage: layout,
    text: say,
    bild: async ([name]) => picture(`${level}-${name ?? `bild-${++shots}`}`),
    knoepfe: async () => (await buttons()).map((b) => `${b.x},${b.y} „${b.label}“${b.text && b.text !== b.label ? ` (${b.text})` : ''}${b.off ? ' gesperrt' : ''}${b.free ? '' : ' verdeckt'}`).join('\n'),
    tippe: async (a) => `getippt: ${await tap(a.join(' '))}`,
    async tippauf([x, y]) { await tapAt([Number(x), Number(y)]); return say(); },
    async nimm([part, x, y]) { await carry(part!, [Number(x), Number(y)]); return release(); },
    async schieb([id, x, y]) { await one(id!); await carry(id!, [Number(x), Number(y)]); return release(); },
    async halte([part, x, y]) { await carry(part!, [Number(x), Number(y)]); return ghost(); },
    async setz([part, x, y]) {
      const goal: XY = [Number(x), Number(y)];
      let finger: XY = [goal[0], goal[1] + 60];
      let best = { off: Infinity, finger };
      for (let i = 0; i < 6 && best.off > 8; i++) {
        await carry(part!, finger);
        await frames(8);
        const g = await ghostAt();
        if (!g) break;
        const off = Math.hypot(goal[0] - g[0], goal[1] - g[1]);
        if (off < best.off) best = { off, finger };
        // Half steps in the end: next to other parts the ghost jumps to where it fits.
        const k = i < 3 ? 1 : 0.5;
        finger = [finger[0] + k * (goal[0] - g[0]), finger[1] + k * (goal[1] - g[1])];
      }
      await carry(part!, best.finger);
      await frames(8);
      return `${await ghost()}\n${await release()}`;
    },
    los: release,
    async waehle([id]) { await select(id!); return say(); },
    async weg([id]) {
      const from = await where(id!);
      const b = (await page.locator('.teile').boundingBox())!;
      await touch('touchStart', from);
      await glide(from, [b.x + b.width / 2, b.y + b.height / 2]);
      await touch('touchEnd');
      await frames(4);
      return (await placed()).some((p) => p.id === id) ? `${id} steht noch da` : `${id} ist zurück in der Leiste`;
    },
    async dreh([id, way, n = '1']) {
      await select(id!);
      for (let i = 0; i < Number(n); i++) await tap(way === 'rechts' ? 'Rechts herum drehen' : 'Links herum drehen', true);
      return say();
    },
    async hoeher([id, n = '1']) { await select(id!); for (let i = 0; i < Number(n); i++) await tap('Höher', true); return say(); },
    async tiefer([id, n = '1']) { await select(id!); for (let i = 0; i < Number(n); i++) await tap('Tiefer', true); return say(); },
    async stell([id, ...text]) {
      await select(id!);
      await tap(text.join(' '), true);
      return `${id} ${JSON.stringify((await one(id!)).params)}\n${await say()}`;
    },
    async lauf(times, o) {
      if (await phase() !== 'build') await ORDERS['zurueck']!([], {});
      await tap('Start');
      if (o['tempo']) await tap(o['tempo']);
      const list = times.map((t) => Number(t.replace(',', '.'))).sort((a, b) => a - b);
      const tiles: { input: Buffer; t: number }[] = [];
      const over = () => page.evaluate(() => window.__game.session.phase !== 'run');
      for (const t of list) {
        await page.waitForFunction((s) => window.__game.session.world.time >= s || window.__game.session.phase !== 'run', t, { timeout: 120_000, polling: 'raf' });
        const now = await time();
        tiles.push({ input: await page.screenshot({ scale: 'css' }), t: now });
        if (await over()) break;
      }
      const until = Number(o['bis'] ?? 25);
      await page.waitForFunction((s) => window.__game.session.world.time >= s || window.__game.session.phase !== 'run', until, { timeout: 180_000, polling: 'raf' });
      await page.waitForTimeout(1500);
      const end = await picture(`${level}-${o['name'] ?? `lauf-${++shots}`}-ende`);
      let sheet = '';
      if (tiles.length) {
        const tall = page.viewportSize()!.height > page.viewportSize()!.width;
        const [w, h, cols] = [tall ? 512 : 683, tall ? 683 : 512, Math.min(3, tiles.length)];
        const rows = Math.ceil(tiles.length / cols);
        const small = await Promise.all(tiles.map(async (q, i) => ({ left: (i % cols) * w, top: Math.floor(i / cols) * h,
          input: await sharp(q.input).resize(w, h).composite([{ input: Buffer.from(`<svg width="120" height="34"><rect width="120" height="34" fill="#000a"/><text x="8" y="25" font-size="22" fill="#fff" font-family="Helvetica">${q.t.toFixed(2)} s</text></svg>`), left: 0, top: h - 34 }]).png().toBuffer() })));
        sheet = join(OUT, `${level}-${o['name'] ?? `lauf-${shots}`}.png`);
        await sharp({ create: { width: w * cols, height: h * rows, channels: 3, background: '#222' } }).composite(small).png().toFile(sheet);
      }
      return `Phase ${await phase()} nach ${(await time()).toFixed(2)} s\n${sheet}\n${end}\n${await say()}`;
    },
    async zurueck() {
      await tap('Zurück').catch(() => tap('Weiter tüfteln'));
      await page.waitForFunction(() => window.__game.session.phase === 'build', undefined, { timeout: 10_000 });
      await still();
      return say();
    },
    async tipp() { await tap('Tipp'); await page.waitForTimeout(500); return say(); },
    async oben() { await tap('Von oben'); await still(); return 'Blick gewechselt'; },
    async blick([dx, dy]) {
      // Beside the parts: the front edge of the table.
      const from = await pixel(0, 0, 0.66);
      const to: XY = [from[0] + Number(dx), from[1] + Number(dy ?? 0)];
      await touch('touchStart', from);
      await glide(from, to);
      await touch('touchEnd');
      await still();
      return 'Blick gedreht';
    },
    async naeher([n = '1']) { for (let i = 0; i < Number(n); i++) await tap('Näher heran'); await still(); return 'näher'; },
    async weiter([n = '1']) { for (let i = 0; i < Number(n); i++) await tap('Weiter weg'); await still(); return 'weiter weg'; },
    async alles() { await tap('Alles zeigen'); await still(); return 'alles im Bild'; },
    async leer() { await tapAt(await bare()); return say(); },
    async format([way]) {
      await page.setViewportSize(way === 'hoch' ? { width: 1024, height: 1366 } : { width: 1366, height: 1024 });
      return `Format ${way}`;
    },
    async warte([s = '1']) { await page.waitForTimeout(Number(s) * 1000); return ''; },
  };

  const run = async (words: string[]): Promise<string> => {
    const o: Record<string, string> = {};
    const a: string[] = [];
    for (let i = 1; i < words.length; i++) {
      if (words[i]!.startsWith('--')) o[words[i]!.slice(2)] = words[++i] ?? '';
      else a.push(words[i]!);
    }
    const order = ORDERS[words[0]!];
    if (!order) throw new Error(`Unbekannter Befehl ${words[0]}; es gibt ${Object.keys(ORDERS).join(', ')}`);
    const text = await order(a, o);
    return errors.length ? `${text}\nKONSOLE: ${[...new Set(errors.splice(0))].join(' | ')}` : text;
  };

  rmSync(SOCKET, { force: true });
  let chain = Promise.resolve();
  const rest = (still: boolean) => page.evaluate((s) => (window as unknown as { __ruhe?: (s: boolean) => void }).__ruhe?.(s), still).catch(() => {});
  const http = createHttp((req, res) => {
    let body = '';
    req.on('data', (t) => { body += t; });
    req.on('end', () => {
      chain = chain.then(async () => {
        const words = JSON.parse(body) as string[];
        if (words[0] === 'ende') {
          res.end('Ende\n');
          await browser.close();
          await vite.close();
          http.close();
          rmSync(SOCKET, { force: true });
          process.exit(0);
        }
        const out: string[] = [];
        let failed = false;
        await rest(false);
        for (let left = words; left.length && !failed;) {
          const cut = left.indexOf('+');
          const order = cut < 0 ? left : left.slice(0, cut);
          left = cut < 0 ? [] : left.slice(cut + 1);
          try {
            out.push(`» ${order.join(' ')}\n${await run(order)}`);
          } catch (e) {
            failed = true;
            out.push(`» ${order.join(' ')}\nFEHLER ${(e as Error).message.split('\n')[0]}`);
          }
        }
        await rest(true);
        if (failed) res.setHeader('x-fehler', '1');
        res.end(`${out.join('\n')}\n`);
      });
    });
  });
  http.listen(SOCKET, () => console.log('bereit'));
}
