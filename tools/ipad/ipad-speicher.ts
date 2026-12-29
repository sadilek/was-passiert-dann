/**
 * How much memory the graphics process and the page really need on the iPad, over time. Everything on the Mac is only a guess
 * (docs/IPAD.md, „Speicher“). Needs the iPad on the cable, unlocked, with developer mode on; over WLAN xctrace does not work.
 *
 *   npx tsx tools/ipad/ipad-speicher.ts                  records on the one iPad that is connected, for up to 30 minutes
 *   --minuten 10       shorter or longer; Ctrl-C (or SIGINT to this process) ends it earlier and keeps what there is
 *   --geraet <UDID>    if several are connected               --mac             this Mac instead, to try the tool out
 *   --aufnahme <x.trace>  evaluates an existing recording (and leaves it where it is)
 *   --aus <ordner>     where the result goes; otherwise pipeline/cache/ipad/geraet/ (not in git)
 *
 * Writes <time>.json and a picture with both curves, and prints a table. The recording itself knows every process of the
 * device, so it is deleted at the end, also after an error, and only the lines of com.apple.WebKit.* are ever kept.
 * Afterwards the evaluation takes about a quarter of the time that was recorded. The instrument looks once a second: a peak shorter than that can be missing.
 * A process that does not change gets no line, so a gap means nothing.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const MIB = 2 ** 20;
/** iPadOS warns and ends the graphics process here, in MiB. */
const WARNT = 240, BEENDET = 300;

/** One look at one process; sizes in bytes. */
export interface Blick { s: number; name: string; pid: number; gesamt: number; komprimiert: number; anonym: number; freigebbar: number; /** Has ended since the last look. */ tot: boolean }

/**
 * Reads what `xctrace export` writes, line by line: one row is one line. A value is written out once and from then on only
 * referred to by its number, so sizes and times are remembered whoever they belong to, but nobody else's name.
 */
export class Leser {
  readonly blicke: Blick[] = [];
  private columns: string[] = [];
  /** Value by number. Half an hour has some ten million of them, too many for a Map. */
  private values = new Float64Array(1 << 16);
  private processes = new Map<number, { name: string; pid: number }>();

  zeile(line: string): void {
    if (line.includes('<schema ')) this.columns = [...line.matchAll(/<mnemonic>([^<]*)<\/mnemonic>/g)].map((m) => m[1]!);
    const row = line.indexOf('<row>');
    if (row < 0) return;
    for (const m of line.matchAll(/<(?:size-in-bytes|start-time|boolean) id="(\d+)"[^>]*>(\d+)</g)) this.keep(Number(m[1]), Number(m[2]));
    const named = /<process id="(\d+)" fmt="(com\.apple\.WebKit[\w.]*) \((\d+)\)"/.exec(line);
    if (named) this.processes.set(Number(named[1]), { name: named[2]!, pid: Number(named[3]) });
    const who = this.processes.get(Number(/<process (?:id|ref)="(\d+)"/.exec(line)?.[1]));
    if (!who) return;

    /** The number behind every cell of the row, without what lies inside a cell. */
    const cells: number[] = [];
    let depth = 0;
    for (const [, closes, attributes, single] of line.slice(row + 5).matchAll(/<(\/?)[\w-]+((?:\s+[\w-]+="[^"]*")*)\s*(\/?)>/g)) {
      if (closes) depth--;
      else {
        if (depth === 0) cells.push(Number(/\s(?:id|ref)="(\d+)"/.exec(attributes!)?.[1] ?? 0));
        if (!single) depth++;
      }
    }
    const value = (column: string): number => this.values[cells[this.columns.indexOf(column)] ?? 0] ?? 0;
    const gesamt = value('memory-physical-footprint');
    const tot = value('recently-died') === 1;
    if (!gesamt && !tot) return;
    this.blicke.push({ s: value('time') / 1e9, ...who, gesamt, komprimiert: value('memory-compressed'), anonym: value('memory-anonymous'), freigebbar: value('memory-purgeable'), tot });
  }

  private keep(id: number, value: number): void {
    if (id >= this.values.length) {
      const more = new Float64Array(Math.max(id + 1, this.values.length * 2));
      more.set(this.values);
      this.values = more;
    }
    this.values[id] = value;
  }
}

export interface Prozess { name: string; pid: number; von: number; bis: number; anfang: number; ende: number; spitze: number; spitzeUm: number; jeMinute: number; ueberWarnung: number; ueberGrenze: number; /** Seconds, or null if it was still running. */ tot: number | null }

/** Per process, sizes in MiB: beginning and end are the middle of the first and the last ten looks. */
export function werte(blicke: Blick[]): Prozess[] {
  const nach = new Map<number, Blick[]>();
  for (const b of blicke) nach.set(b.pid, [...(nach.get(b.pid) ?? []), b]);
  const mitte = (l: number[]): number => [...l].sort((x, y) => x - y)[l.length >> 1]!;
  return [...nach.values()].map((alle) => {
    const tot = alle.find((b) => b.tot)?.s ?? null, l = alle.some((b) => b.gesamt) ? alle.filter((b) => b.gesamt) : alle;
    const g = l.map((b) => b.gesamt / MIB), am = g.reduce((m, x, i) => (x > g[m]! ? i : m), 0);
    const t = l.map((b) => b.s / 60), tm = t.reduce((x, y) => x + y, 0) / t.length, gm = g.reduce((x, y) => x + y, 0) / g.length;
    const breite = t.reduce((x, y) => x + (y - tm) ** 2, 0);
    const lang = (ab: number): number => l.reduce((s, b, i) => s + (i && g[i]! > ab ? b.s - l[i - 1]!.s : 0), 0);
    return { name: l[0]!.name, pid: l[0]!.pid, von: l[0]!.s, bis: l.at(-1)!.s, anfang: mitte(g.slice(0, 10)), ende: mitte(g.slice(-10)), spitze: g[am]!, spitzeUm: l[am]!.s,
      jeMinute: breite > 0.25 ? t.reduce((x, y, i) => x + (y - tm) * (g[i]! - gm), 0) / breite : 0, ueberWarnung: lang(WARNT), ueberGrenze: lang(BEENDET), tot };
  }).sort((x, y) => y.spitze - x.spitze);
}

const BREIT = 1100, HOCH = 260, LINKS = 56, RECHTS = 96, OBEN = 14, UNTEN = 28;

/** One chart for the graphics processes and one for the pages; a process that ends and its successor are two curves. */
async function bild(png: string, blicke: Blick[], uhr: (s: number) => string): Promise<string> {
  const ende = Math.max(...blicke.map((b) => b.s), 1);
  const teil = (titel: string, art: string, grenzen: [number, string][]): string => {
    const alle = blicke.filter((b) => b.name.endsWith(art) && b.gesamt);
    if (!alle.length) return '';
    const oben = Math.ceil(Math.max(...alle.map((b) => b.gesamt / MIB), ...grenzen.map(([n]) => n)) / 100) * 100;
    const x = (s: number): number => LINKS + (s / ende) * (BREIT - LINKS - RECHTS), y = (n: number): number => HOCH - UNTEN - (n / oben) * (HOCH - OBEN - UNTEN);
    const schritt = [50, 100, 200, 500, 1000].find((n) => oben / n <= 5) ?? 2000;
    const netz = Array.from({ length: Math.floor(oben / schritt) + 1 }, (_, i) => i * schritt).map((n) => `<path class="netz" d="M${LINKS} ${y(n)}H${BREIT - RECHTS}"/><text x="${LINKS - 8}" y="${y(n) + 4}" text-anchor="end">${n}</text>`).join('');
    const zeiten = [0, 0.25, 0.5, 0.75, 1].map((f) => `<text x="${x(f * ende)}" y="${HOCH - 8}" text-anchor="middle">${uhr(f * ende)}</text>`).join('');
    const linien = grenzen.map(([n, wort]) => `<path class="grenze" d="M${LINKS} ${y(n)}H${BREIT - RECHTS}"/><text x="${BREIT - RECHTS + 8}" y="${y(n) + 4}">${wort}</text>`).join('');
    const kurven = [...new Set(alle.map((b) => b.pid))].map((pid) => {
      const l = alle.filter((b) => b.pid === pid), z = l.at(-1)!;
      const am = l.reduce((m, b) => (b.gesamt > m.gesamt ? b : m));
      return `<path class="kurve" d="${l.map((b, i) => `${i ? 'L' : 'M'}${x(b.s).toFixed(1)} ${y(b.gesamt / MIB).toFixed(1)}`).join('')}"/><circle cx="${x(z.s)}" cy="${y(z.gesamt / MIB)}" r="4"/>${am.gesamt / MIB < oben / 5 ? '' : `<text class="wert" x="${x(am.s)}" y="${y(am.gesamt / MIB) - 6}" text-anchor="middle">${(am.gesamt / MIB).toFixed(0)}</text>`}`;
    }).join('');
    return `<h2>${titel}</h2><svg viewBox="0 0 ${BREIT} ${HOCH}">${netz}${zeiten}${linien}${kurven}</svg>`;
  };
  const html = `<!doctype html><html lang="de"><meta charset="utf-8"><style>
body { margin: 0; padding: 24px 28px; background: #fff; color: #191919; font: 15px/1.4 system-ui, sans-serif; width: ${BREIT}px; } h2 { font-size: 16px; margin: 10px 0 4px; } svg { display: block; }
text { font-size: 12px; fill: #666; font-variant-numeric: tabular-nums; } .wert { fill: #191919; font-weight: 600; } .netz { stroke: #e7e7e7; } .grenze { stroke: #c33; stroke-dasharray: 5 4; }
.kurve { fill: none; stroke: #257de0; stroke-width: 2; stroke-linejoin: round; } circle { fill: #257de0; stroke: #fff; stroke-width: 2; }</style>
${teil('Grafikprozess, MiB', '.GPU', [[WARNT, 'Warnung'], [BEENDET, 'Grenze']])}${teil('Seite, MiB', '.WebContent', [])}</html>`;
  const seite = png.replace(/png$/, 'html');
  writeFileSync(seite, html);
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: BREIT + 56, height: 400 }, deviceScaleFactor: 1.5 });
    await page.goto(pathToFileURL(seite).href);
    await page.screenshot({ path: png, fullPage: true });
  } finally {
    await browser.close();
  }
  return png;
}

// ---------------------------------------------------------------------------------------------------------- the command

/** @param tmp where it puts its own files, which it does not always clear away */
async function xctrace(args: string[], tmp: string, line: (l: string) => void): Promise<number> {
  const p = spawn('xcrun', ['xctrace', ...args], { stdio: ['ignore', 'pipe', 'pipe'], detached: true, env: { ...process.env, TMPDIR: `${tmp}/` } }); // Ctrl-C reaches it through us alone
  const stop = (): void => { try { process.kill(-p.pid!, 'SIGINT'); } catch { /* it has ended by itself */ } };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  p.stderr.on('data', (d) => process.stderr.write(d as Buffer));
  const ended = new Promise<number>((r) => p.on('close', (c) => r(c ?? 1)));
  for await (const l of createInterface({ input: p.stdout, crlfDelay: Infinity })) line(l);
  const code = await ended;
  process.off('SIGINT', stop);
  process.off('SIGTERM', stop);
  return code;
}

/** xctrace forgets its raw recording, with every process in it and gigabytes long, in the folder of the system, whatever TMPDIR says. */
const system = execFileSync('getconf', ['DARWIN_USER_TEMP_DIR'], { encoding: 'utf8' }).trim();
const roh = (): string[] => readdirSync(system).filter((f) => /^instruments.*\.ktrace$/.test(f)).map((f) => join(system, f));
/** Only what came into being when our recording began or ended; somebody else may be recording too. */
function raeume(vorher: string[], zeiten: number[]): void {
  for (const f of roh()) {
    if (vorher.includes(f)) continue;
    const { birthtimeMs } = statSync(f);
    if (zeiten.some((t) => Math.abs(birthtimeMs - t) < 5000)) rmSync(f);
    else console.warn(`Übrig geblieben, vielleicht von dieser Aufnahme: ${f}`);
  }
}

/** Only what lies under "Devices" is within reach; the offline ones have a heading of their own. */
async function verbunden(tmp: string): Promise<string[]> {
  let da = false;
  const out: string[] = [];
  await xctrace(['list', 'devices'], tmp, (l) => {
    if (l.startsWith('==')) da = l.trim() === '== Devices ==';
    else if (da && /^iPad.*\(([0-9A-Fa-f-]{20,})\)\s*$/.test(l)) out.push(/\(([0-9A-Fa-f-]{20,})\)\s*$/.exec(l)![1]!);
  });
  return out;
}

async function main(): Promise<void> {
  const a = process.argv.slice(2), opt = (k: string, d = ''): string => (a.includes(`--${k}`) ? (a[a.indexOf(`--${k}`) + 1] ?? '') : d);
  const aus = resolve(opt('aus', 'pipeline/cache/ipad/geraet')), fremd = opt('aufnahme') && resolve(opt('aufnahme'));
  const tmp = mkdtempSync(join(tmpdir(), 'wpd-ipad-')), vorher = roh();
  let beginn = '', ende = NaN;
  try {
    const aufnahme = fremd || join(tmp, 'aufnahme.trace');
    if (!fremd) {
      let geraet = opt('geraet');
      if (!geraet && !a.includes('--mac')) {
        const da = await verbunden(tmp);
        if (da.length !== 1) {
          throw new Error(da.length ? 'Mehrere iPads sind verbunden, bitte --geraet <UDID> angeben.'
            : 'Kein iPad verbunden. Kabel anstecken, iPad entsperren, „Diesem Computer vertrauen“, Entwicklermodus an. Über WLAN geht es nicht.');
        }
        geraet = da[0]!;
      }
      const minuten = Number(opt('minuten', '30'));
      console.log(`Zeichnet bis zu ${minuten} min auf. Früher beenden: Strg-C oder kill -INT ${process.pid}`);
      const code = await xctrace(['record', '--template', 'Activity Monitor', ...(geraet ? ['--device', geraet] : []), '--all-processes', '--time-limit', `${Math.round(minuten * 60)}s`,
        '--no-prompt', '--output', aufnahme], tmp, (l) => {
          if (/completed/i.test(l)) ende = Date.now();
          if (/start|ending|completed|error|fail/i.test(l)) console.log(`  ${l}`);
        });
      if (!existsSync(aufnahme)) throw new Error(`xctrace hat nichts aufgenommen (Ende mit ${code}).`);
    }
    await xctrace(['export', '--input', aufnahme, '--toc'], tmp, (l) => { beginn ||= /<start-date>([^<]*)</.exec(l)?.[1] ?? ''; });
    const leser = new Leser();
    await xctrace(['export', '--input', aufnahme, '--xpath', '/trace-toc/run[@number="1"]/data/table[@schema="sysmon-process"]'], tmp, (l) => leser.zeile(l));
    const { blicke } = leser;
    if (!blicke.length) throw new Error('In der Aufnahme kommt kein Prozess von WebKit vor. War das Spiel offen?');

    const start = Date.parse(beginn), prozesse = werte(blicke), rund = (n: number): number => Math.round(n * 10) / 10;
    const uhr = (s: number): string => new Date(start + s * 1000).toLocaleTimeString('de-DE');
    const lang = Math.max(...blicke.map((b) => b.s));
    console.log(`\nAufnahme ab ${uhr(0)}, ${rund(lang / 60)} min, ein Blick je Sekunde. Größen in MiB, wie iPadOS sie zählt, ohne jeden Abzug.\n`);
    console.log('  Prozess                         PID  von       bis       Anfang  Ende  Spitze  um        je min  über 240  über 300');
    for (const p of prozesse) {
      const z = (n: number, w: number): string => n.toFixed(0).padStart(w);
      console.log(`  ${p.name.padEnd(28)} ${String(p.pid).padStart(6)}  ${uhr(p.von)}  ${uhr(p.bis)}  ${z(p.anfang, 6)}  ${z(p.ende, 4)}  ${z(p.spitze, 6)}  ${uhr(p.spitzeUm)}  ${p.jeMinute.toFixed(1).padStart(6)}  ${z(p.ueberWarnung, 6)} s  ${z(p.ueberGrenze, 6)} s${p.tot === null ? '' : `  beendet um ${uhr(p.tot)}`}`);
    }
    mkdirSync(aus, { recursive: true });
    const datei = join(aus, `${new Date(start).toISOString().slice(0, 19).replace('T', '_').replaceAll(':', '-')}.json`);
    writeFileSync(datei, JSON.stringify({ beginn, prozesse, blicke: blicke.map((b) => ({ s: rund(b.s), name: b.name, pid: b.pid, gesamt: rund(b.gesamt / MIB), komprimiert: rund(b.komprimiert / MIB), anonym: rund(b.anonym / MIB), freigebbar: rund(b.freigebbar / MIB) })) }, null, 1));
    console.log(`\n${datei}`);
    console.log(await bild(datei.replace(/json$/, 'png'), blicke, uhr).catch((e: Error) => `Kein Bild: ${e.message}`));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    if (!fremd) raeume(vorher, [Date.parse(beginn), ende]);
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main().catch((e: Error) => { console.error(e.message); process.exitCode = 1; });
