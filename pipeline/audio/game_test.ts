/**
 * Integration test: the real game in headless Chrome with real-time sound, recorded at the output. First the edition `pur`,
 * then the one that ships (`mix`: sound from `plus`); the recording is of the second.
 *
 *   npx tsx pipeline/audio/game_test.ts        writes pipeline/work/audio/mix/spiel.f32, prints checks
 *   GERAET=tablet npx tsx …                    the same with the settings for the iPad
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const out = 'pipeline/work/audio/mix';
mkdirSync(out, { recursive: true });
const server = await createServer({ logLevel: 'error', server: { port: 0, hmr: false, watch: null } });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
let code = 0;
const check = (name: string, ok: boolean, more: unknown = '') => {
  if (!ok) code = 1;
  console.log(`${ok ? 'ok    ' : 'FEHLER'} ${name}`, more);
};
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
  const music: string[] = [];
  page.on('request', (r) => /\/audio\//.test(r.url()) && !/src|pipeline/.test(r.url()) && music.push(r.url().replace(/.*\/audio\//, '')));
  page.on('console', (m) => {
    if (!['error', 'warning'].includes(m.type())) return;
    console.log(`[${m.type()}] ${m.text().slice(0, 300)}`);
    if (/Ton/.test(m.text())) code = 1;
  });
  page.on('pageerror', (e) => check(`pageerror ${e.message}`, false));
  await page.addInitScript(`
    const C = window.AudioContext;
    window.AudioContext = class extends C { constructor(o) { super(o); window.__ctx = this; } };
    const connect = AudioNode.prototype.connect;
    window.__pcm = [];
    AudioNode.prototype.connect = function (to, ...a) {
      if (to instanceof AudioDestinationNode && this.context instanceof C && !window.__tap) {
        const tap = window.__tap = this.context.createScriptProcessor(8192, 2, 2);
        tap.onaudioprocess = (e) => {
          const l = e.inputBuffer.getChannelData(0), r = e.inputBuffer.getChannelData(1), x = new Float32Array(l.length * 2);
          for (let i = 0; i < l.length; i++) { x[2 * i] = l[i]; x[2 * i + 1] = r[i]; }
          window.__pcm.push(x);
        };
        connect.call(this, tap);
        connect.call(tap, to);
      }
      return connect.call(this, to, ...a);
    };`);
  const open = async (edition: string) => {
    await page.goto(new URL(`?dev&ui=1&alle=1&entwurf&variante=${edition}${process.env['GERAET'] ? `&geraet=${process.env['GERAET']}` : ''}`, server.resolvedUrls!.local[0]!).href);
    await page.waitForFunction('window.__game?.ready', undefined, { timeout: 600_000 });
    await page.waitForTimeout(4000);
  };
  await open('pur');
  check('vor der ersten Eingabe kein AudioContext', await page.evaluate('!window.__ctx'));
  await page.mouse.click(5, 440);
  await page.waitForTimeout(6000);
  check('nach dem Klick läuft er', (await page.evaluate('window.__ctx?.state')) === 'running');
  check('Titelmusik geladen', music.includes('pur/musik/titel.pak'), music.join(' '));
  await page.evaluate('window.__game.app.openLevel(1)');
  await page.waitForTimeout(7000);
  check('Musik der Werkstatt geladen', music.includes('pur/musik/werkstatt-puls.pak'));
  check('Raumton geladen', music.includes('pur/raum.pak'));
  check('in pur nichts aus plus geholt', !music.some((m) => m.startsWith('plus/')));
  await page.evaluate('window.__game.solve()');
  await page.waitForTimeout(500);
  check('Start', (await page.evaluate('window.__game.app.startRun(), window.__game.session.phase')) === 'run');
  await page.waitForFunction('window.__game.session.phase === "won"', undefined, { timeout: 300_000 });
  await page.waitForTimeout(12000);
  const level = (from: number) => page.evaluate(`(() => { let s = 0, n = 0; for (const x of window.__pcm.slice(${from})) for (const v of x) { s += v * v; n++; } return 10 * Math.log10(s / n + 1e-12); })()`) as Promise<number>;
  check('es ist etwas zu hören', (await level(-60)) > -45, `${(await level(-60)).toFixed(1)} dB RMS`);
  await page.evaluate('void window.__ctx.suspend()');
  await page.waitForTimeout(1000);
  check('nach einer Unterbrechung von außen läuft er wieder', (await page.evaluate('window.__ctx.state')) === 'running');
  music.length = 0;
  await open('mix');
  await page.mouse.click(5, 440);
  await page.waitForTimeout(8000);
  check('in mix Musik aus plus, keine aus pur', music.includes('plus/musik/titel.pak') && !music.some((m) => m.startsWith('pur/musik/')), music.join(' '));
  check('auch dort ist etwas zu hören', (await level(-30)) > -50, `${(await level(-30)).toFixed(1)} dB RMS`);
  await page.evaluate('window.__game.app.openLevel(2)');
  await page.waitForTimeout(9000);
  check('Adele liest vor', music.includes('plus/stimme/level-02.webm'));
  await page.evaluate(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }), document.dispatchEvent(new Event('visibilitychange'))`);
  await page.waitForTimeout(500);
  check('versteckter Tab pausiert', (await page.evaluate('window.__ctx.state')) === 'suspended');
  await page.evaluate(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }), document.dispatchEvent(new Event('visibilitychange'))`);
  await page.waitForTimeout(500);
  check('und läuft danach weiter', (await page.evaluate('window.__ctx.state')) === 'running');
  check('Band 1 holt nichts von Band 2', !music.some((m) => /etappe-|reise-/.test(m)));
  await page.evaluate('window.__game.app.openLevel(21)');
  await page.waitForTimeout(9000);
  // Its part is still in the box; the pack comes when it is put on the table.
  await page.evaluate('window.__game.solve()');
  await page.waitForTimeout(2000);
  check('Etappe 1 hat ihr Reisestück und das Paket ihres Teils', music.includes('plus/musik/reise-01-bau.pak') && music.includes('pur/etappe-01.pak'), music.filter((m) => /etappe-|reise-/.test(m)).join(' '));
  await page.route(/reise-02/, (r) => r.fulfill({ status: 404 }));
  await page.evaluate('window.__game.app.openLevel(31)');
  await page.waitForTimeout(9000);
  check('fehlt die Datei, spielt das Stück des Raums', music.includes('plus/musik/dachboden-bau.pak'));
  await page.evaluate('window.__game.app.ending()');
  await page.waitForTimeout(6000);
  check('Abspannmusik geladen', music.some((m) => m.endsWith('musik/abspann.pak')));
  const b64 = (await page.evaluate(`(() => { let s = ''; for (const x of window.__pcm) { const b = new Uint8Array(x.buffer); for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); } return btoa(s); })()`)) as string;
  writeFileSync(`${out}/spiel.f32`, Buffer.from(b64, 'base64'));
  console.log(`${out}/spiel.f32`);
} catch (e) {
  code = 1;
  console.error(e);
} finally {
  await browser.close();
  await server.close();
}
process.exit(code);
