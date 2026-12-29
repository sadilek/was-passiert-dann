/**
 * Several scenes, cameras and moments in one browser session (tools/shot.ts starts anew for every camera).
 *   npx tsx pipeline/vfx/film.ts scenes.json .shots/teile-d/film
 * scenes.json: [{ "name": "kerze", "world": "werkstatt", "parts": […], "kindle": [[x,y,z]], "play": "explosion",
 *                 "settle": 6, "cams": { "nah": [tx,ty,tz,azimuth,polar,distance] }, "t": [0, 0.5, 1] }]
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

interface Scene {
  name: string;
  world?: string;
  level?: number;
  parts?: object[];
  kindle?: number[][];
  burn?: number;
  play?: string;
  settle?: number;
  cams: Record<string, number[]>;
  t: number[];
  /** Camera per moment (name in cams); default: every camera at every moment. */
  cut?: string[];
  size?: [number, number];
}
const [file, out] = process.argv.slice(2) as [string, string];
const only = process.argv.slice(4).filter((x) => x !== 'tablet');
/** `tablet` as an extra word: quality level and format of the iPad; pictures get the suffix -tablet. */
const tablet = process.argv.includes('tablet');
const scenes = (JSON.parse(readFileSync(file, 'utf8')) as Scene[]).filter((s) => !only.length || only.includes(s.name));
mkdirSync(out, { recursive: true });
const t0 = Date.now();
const say = (...x: unknown[]): void => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)} s]`, ...x);

const server = await createServer({ logLevel: 'error', server: { port: 0, hmr: false, watch: null } });
await server.listen();
const browser = await chromium.launch({
  channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
});
try {
  for (const s of scenes) {
    const [w, h] = tablet ? [1024, 768] : (s.size ?? [1280, 720]);
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: tablet ? 2 : 1 });
    const seen = new Set<string>();
    page.on('console', (m) => {
      const text = m.text().slice(0, 700);
      if (['error', 'warning'].includes(m.type()) && !seen.has(text)) say(`[${m.type()}]`, text);
      seen.add(text);
    });
    page.on('pageerror', (e) => say('[pageerror]', e.message, e.stack?.split('\n')[1] ?? ''));
    const g = (js: string): Promise<unknown> => page.evaluate(`(async () => { const g = window.__game; return ${js} })()`);
    try {
      await page.goto(new URL(tablet ? '?dev&qualitaet=tablet' : '?dev', server.resolvedUrls!.local[0]!).href);
      await page.waitForFunction('window.__game?.ready', undefined, { timeout: 100_000 });
      if (s.level) {
        await g(`await g.level(${s.level})`);
        await g('await g.solve()');
      } else await g(`await g.custom({ world: '${s.world ?? 'werkstatt'}', timeout: 1e9, fixed: ${JSON.stringify(s.parts)} })`);
      const kit = "(await import('/src/render/vfx/testkit.ts'))";
      if (s.kindle) await g(`${kit}.kindle(g.session, ${JSON.stringify(s.kindle)}, ${s.burn ?? 0.7})`);
      const look = (c: number[]): Promise<unknown> => g(`g.camera({ target: [${c.slice(0, 3)}], azimuth: ${c[3]}, polar: ${c[4]}, distance: ${c[5]} })`);
      const frames = (n: number): Promise<unknown> => page.evaluate(`new Promise(r => { let n = ${n}; const f = () => (n-- > 0 ? requestAnimationFrame(f) : r(0)); f() })`);
      const names = Object.keys(s.cams);
      await look(s.cams[names[0]!]!);
      await frames(20);
      if (s.play) await g(`await ${kit}.play(g.engine, '${s.play}')`);
      let t = 0;
      let on = false;
      for (const [i, want] of s.t.entries()) {
        if (want > 0 && !on) {
          on = true;
          if (!(await g('g.start()'))) say(s.name, 'start() abgelehnt');
        }
        const shots = s.cut ? [s.cut[i]!] : names;
        if (shots.length === 1) await look(s.cams[shots[0]!]!);
        while (t < want - 1e-6) {
          const step = Math.min(1 / 40, want - t);
          await page.evaluate(`new Promise(r => { window.__game.advance(${step}); requestAnimationFrame(() => r(0)) })`);
          t += step;
        }
        for (const c of shots) {
          if (shots.length > 1) await look(s.cams[c]!);
          await frames(shots.length > 1 ? Math.max(14, s.settle ?? 0) : (s.settle ?? 4));
          await page.screenshot({ path: `${out}/${s.name}${tablet ? '-tablet' : ''}-${c}-${want}.png` });
        }
      }
      say(s.name, 'fertig', JSON.stringify(await g('g.state().parts')).slice(0, 600));
    } catch (e) {
      say(s.name, 'FEHLER', String(e).slice(0, 500));
    }
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(0);
