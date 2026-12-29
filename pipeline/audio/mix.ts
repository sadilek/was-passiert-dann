/**
 * Test mixes of whole runs with the game's own sound code, rendered offline in headless Chrome (no GPU, no real time).
 *
 *   npx tsx pipeline/audio/mix.ts <name> '<json job>' …      see Job in mix/page.ts; missing fields have defaults
 *   npx tsx pipeline/audio/mix.ts --datei machines.json      { name: job, … }
 *   FASSUNG=plus npx tsx pipeline/audio/mix.ts …            the other edition (or "fassung": "plus" in the job); files <name>-plus.*
 *
 * Writes pipeline/work/audio/mix/<name>.wav and .json (what was played when). Measure with analyse.py.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const args = process.argv.slice(2);
const out = 'pipeline/work/audio/mix';
mkdirSync(out, { recursive: true });
let jobs: [string, Record<string, unknown>][] = [];
if (args[0] === '--datei') jobs = Object.entries(JSON.parse(readFileSync(args[1]!, 'utf8')));
else for (let i = 0; i < args.length; i += 2) jobs.push([args[i]!, JSON.parse(args[i + 1]!)]);
const only = process.env['NUR']?.split(',');
if (only) jobs = jobs.filter(([n]) => only.includes(n));
if (process.env['FASSUNG'] === 'plus') jobs = jobs.map(([n, j]) => [`${n}-plus`, { ...j, fassung: 'plus' }]);

const server = await createServer({ logLevel: 'error', server: { port: 0, hmr: false, watch: null } });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
let code = 0;
try {
  const page = await browser.newPage();
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(`[${m.type()}] ${m.text().slice(0, 400)}`));
  page.on('pageerror', (e) => {
    code = 1;
    console.log(`[pageerror] ${e.message}`);
  });
  await page.goto(new URL('pipeline/audio/mix/index.html', server.resolvedUrls!.local[0]!).href);
  await page.waitForFunction('window.mix', undefined, { timeout: 60_000 });
  for (const [name, j] of jobs) {
    const job = { what: 1, build: 4, seconds: 30, speed: [], ui: [], ...j, volume: { musik: 0.6, effekte: 0.9, raum: 0.6, stimme: 0.9, ...(j['volume'] as object) } };
    const t = Date.now();
    const r = (await page.evaluate(`window.mix(${JSON.stringify(job)})`)) as { pcm: string; log: string[]; used: Record<string, number> };
    const pcm = Buffer.from(r.pcm, 'base64');
    writeFileSync(`${out}/${name}.wav`, Buffer.concat([wavHeader(pcm.length), pcm]));
    writeFileSync(`${out}/${name}.json`, JSON.stringify({ job, used: r.used, log: r.log }, null, 1));
    console.log(`${name}: ${job.seconds} s in ${((Date.now() - t) / 1000).toFixed(1)} s`, r.log.filter((l) => /FEHLT|==|abgelehnt/.test(l)).join(' | '));
  }
} catch (e) {
  code = 1;
  console.error(e);
} finally {
  await browser.close();
  await server.close();
}
process.exit(code);

/** 32-bit float, stereo, 48 kHz */
function wavHeader(bytes: number): Buffer {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + bytes, 4);
  h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(3, 20);
  h.writeUInt16LE(2, 22);
  h.writeUInt32LE(48000, 24);
  h.writeUInt32LE(48000 * 8, 28);
  h.writeUInt16LE(8, 32);
  h.writeUInt16LE(32, 34);
  h.write('data', 36);
  h.writeUInt32LE(bytes, 40);
  return h;
}
