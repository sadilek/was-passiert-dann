/**
 * How much memory WebKit's graphics process needs while the built game is played (docs/IPAD.md, „Speicher“). iPadOS ends
 * that process at 300 MiB (and warns it at 240), so what counts is the whole process with its peaks. Our own
 * textures and buffers do not: WebKit charges them to the page.
 *
 *   npx tsx tools/ipad/speicher.ts                      all scenes with pipeline/cache/ipad/mac
 *   --dist <ordner>     another build                   --nur spiel,messlauf   only these scenes
 *   --level 4,13        only these levels               --aufstellung          also what the memory consists of (slower)
 *   --etappe 3          only the levels of this stage of the second notebook, for every scene that plays levels
 *   --entwurf           the sources instead of a build, with the stages that have not been delivered yet (WPD_ENTWURF, ?entwurf)
 *   --dazu <datei>      JavaScript that also runs in the page before the game, for a closer look
 *   --transient         as the Mac's WebKit really is; otherwise it pretends not to know TRANSIENT_ATTACHMENT, like the iPad
 *   --aus <datei>       where the numbers go as JSON    --grenze 240           MiB (2^20 bytes, the unit iPadOS counts in) that are too much
 *
 * spiel     title, shaders of all rooms, then the biggest level of every room and of the newest stage, built and run
 * eilig     a level right after the title appears, while the shaders are still being prepared, then two more rooms
 * alle      all levels one after the other
 * film      the very first start, where the film covers the title
 * verlust   the graphics process is ended, as iPadOS does, and everything is built again
 * direkt    the level right away, without a title before it, as after a loss but in a fresh browser; only when asked for
 * messlauf  ?messlauf from beginning to end
 * kind      a child plays level 1 to 4 and mostly builds, --minuten 20 (speicher-kind.js); raw sizes over time, only when asked for
 * leck      one thing over and over at many times the pace, --tun start (or ruhe, kurz, level), --minuten 2, --level 66: what does it
 *           leave behind? --css '<rules>' tries out a remedy, --neu opens the page anew at the end; only when asked for. The same run
 *           varies by up to 60 MB, more while something else uses the graphics card: repeat it before believing it
 * wechsel   a level, then the page is opened anew, five times over: does the old page give everything back?
 * tagebuch  a level right away, then the notebook on top of it while shaders wait: volume to volume, page by page, closed, twice over
 * dauer     all levels several times, to see whether anything keeps growing; half an hour and more, only when asked for
 *
 * The limit applies to what is left without the block that the driver of the graphics card takes for itself. On a Mac with 20
 * cores that is 115 MiB with the first triangle, 13 to 60 more for shaders with large private arrays, and 80 more while
 * anything is copied on a busy card (writeBuffer, writeTexture, mapAsync, timestamps); the game keeps it at about 153. How
 * much it is on the iPad is not known, so look at the raw peak (column „mit“) too. At most 250 are taken off; what the
 * account grows beyond that for a moment is charged to the game.
 * The Mac also has a newer WebKit than the iPad, so the numbers are a guide and not a proof.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, preview } from 'vite';

const a = process.argv.slice(2);
const opt = (k: string, d = '') => (a.includes(`--${k}`) ? (a[a.indexOf(`--${k}`) + 1] ?? '') : d);
const hier = dirname(fileURLToPath(import.meta.url)), tmp = join(tmpdir(), 'wpd-speicher');
const dist = resolve(opt('dist', 'pipeline/cache/ipad/mac')), grenze = Number(opt('grenze', '240'));
const entwurf = a.includes('--entwurf');
if (entwurf) process.env['WPD_ENTWURF'] = '1'; // before the levels are imported
const { LEVELS } = await import('../../src/levels/index.ts');
const { etappeMit } = await import('../../src/app/zimmer.ts');
const teile = (n: number): number => LEVELS.filter((l) => l.n === n).reduce((s, l) => s + l.fixed.length + l.solution.length, 0);
const neueste = Math.max(...LEVELS.map((l) => etappeMit(l.n))), etappe = Number(opt('etappe', '0'));
/** What was asked for, otherwise null. */
const gewaehlt = opt('level') ? opt('level').split(',').map(Number) : etappe ? LEVELS.filter((l) => etappeMit(l.n) === etappe).map((l) => l.n) : null;
const fehlt = gewaehlt?.filter((n) => !LEVELS.some((l) => l.n === n));
if (gewaehlt && (!gewaehlt.length || fehlt!.length)) throw new Error(`Diese Levels gibt es nicht: ${fehlt!.join(', ') || `Etappe ${etappe}`}${entwurf ? '' : ' (Entwürfe nur mit --entwurf)'}`);
const alleLevels = gewaehlt ?? LEVELS.map((l) => l.n);
const gross = gewaehlt ?? [4, 7, 12, 13, 19, ...(neueste ? [LEVELS.filter((l) => etappeMit(l.n) === neueste).map((l) => l.n).sort((x, y) => teile(y) - teile(x))[0]!] : [])];
/** At least sixty levels, and each at least twice. */
const oft = alleLevels.length * Math.max(2, Math.ceil(60 / alleLevels.length));
const SZENEN: Record<string, { level: number[]; kurz?: boolean; frist: number }> = {
  spiel: { level: gross, frist: 150 + 50 * gross.length }, eilig: { level: gewaehlt?.slice(0, 3) ?? [13, 4, 19], frist: 300 }, alle: { level: [...alleLevels, alleLevels[0]!], kurz: true, frist: 100 + 30 * alleLevels.length },
  film: { level: [], frist: 200 }, verlust: { level: [gross.at(-1)!], frist: 240 }, direkt: { level: [gross.at(-1)!], frist: 120 }, messlauf: { level: [], frist: 900 },
  kind: { level: gewaehlt ?? [1, 2, 3, 4], frist: Number(opt('minuten', '20')) * 60 + 300 },
  leck: { level: gewaehlt ?? [66], frist: Number(opt('minuten', '2')) * 80 + 240 },
  wechsel: { level: gewaehlt ?? [30, 120], frist: 90 * 5 },
  tagebuch: { level: gewaehlt ?? [9], frist: 240 },
  dauer: { level: Array.from({ length: oft }, (_, i) => alleLevels[i % alleLevels.length]!), kurz: true, frist: 40 * oft },
};
const MIB = 2 ** 20;
/** Never more than this is taken off for the block of the driver, see above. */
const BLOCK = 250 * MIB;
mkdirSync(tmp, { recursive: true });

const quelle = join(hier, 'webkit.swift'), programm = join(tmp, 'webkit');
if (!existsSync(programm) || statSync(programm).mtimeMs < statSync(quelle).mtimeMs) execFileSync('swiftc', ['-O', quelle, '-o', programm], { stdio: ['ignore', 'ignore', 'inherit'] });

/** MiB. `spitze` and `ruhe`: graphics process without the block of the driver, `gesamt`: with it, `seite`: process of the page (peaks). */
export interface Phase { name: string; sekunden: number; spitze: number; ruhe: number; gesamt: number; seite: number; prozess: number; aus: string[] }

/** The samples between two phases become one line; the end of a phase is what it leaves behind. */
function lies(datei: string): Phase[] {
  const zeilen = readFileSync(datei, 'utf8').split('\n').map((l) => l.split(' '));
  const treiber = zeilen.filter((z) => z[0] === 't').map((z) => [Number(z[1]), Number(z[2])] as const);
  /** The largest sample around this moment: the block comes and goes within a frame when the card has nothing to do. */
  let i = 0;
  const block = (t: number): number => {
    while (i < treiber.length && treiber[i]![0] < t - 500) i++;
    let b = 0;
    for (let k = i; k < treiber.length && treiber[k]![0] < t + 500; k++) b = Math.max(b, treiber[k]![1]);
    return Math.min(b, BLOCK);
  };
  const out: (Phase & { von: number; bis: number; werte: number[] })[] = [];
  let aufstellung: string[] = [];
  for (const z of zeilen) {
    const t = Number(z[1]);
    if (z[0] === 'f') aufstellung.push(z.slice(1).join(' '));
    if (z[0] === 'p') {
      const name = z.slice(2).join(' ');
      if (out.length) out.at(-1)!.aus = aufstellung;
      if (name === 'Bildschirmfoto') break; // the picture that this tool takes at the end costs memory too
      aufstellung = [];
      if (out.at(-1)?.name !== name) out.push({ name, sekunden: 0, spitze: 0, ruhe: 0, gesamt: 0, seite: 0, prozess: 0, aus: [], von: t, bis: t, werte: [] });
    }
    const p = out.at(-1);
    if (z[0] !== 's' || !p) continue;
    p.werte.push(Math.max(0, Number(z[2]) - block(t)) / MIB);
    p.gesamt = Math.max(p.gesamt, Number(z[2]) / MIB);
    p.seite = Math.max(p.seite, Number(z[3]) / MIB);
    p.bis = t;
    p.prozess = Number(z[4]);
  }
  return out.filter((p) => p.werte.length).map(({ von, bis, werte, ...p }) => {
    const ende = werte.slice(-Math.max(1, Math.ceil(werte.length * 0.25))).sort((x, y) => x - y);
    return { ...p, sekunden: (bis - von) / 1000, spitze: werte.reduce((x, y) => Math.max(x, y), 0), ruhe: ende[ende.length >> 1]! };
  });
}

/** So much more than the first page the later ones may take, see `wechsel`. Before the game cleaned up it was twice as much and more. */
const MEHR = 1.35;
/** What the process of the page consists of, in MB as `footprint` counts it. */
function woraus(datei: string): void {
  for (const t of readFileSync(datei, 'utf8').split(/^F /m).slice(1)) {
    const mb = (was: string): string => new RegExp(`^f +([\\d.]+ [KMG]B) .*${was}`, 'm').exec(t)?.[1] ?? '0 B';
    console.log(`  ${/^\S+ (.*)/.exec(t)![1]}: ${/Footprint: ([\d.]+ [KMG]B)/.exec(t)?.[1]}, davon Grafik ${mb('Owned physical footprint')}, JavaScript und Dateien ${mb('WebKit Malloc')}, Physik ${mb('WebAssembly Memory')}`);
  }
}

const server = entwurf ? await (await createServer({ server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' })).listen()
  : await preview({ preview: { port: 0, host: '127.0.0.1' }, build: { outDir: dist }, logLevel: 'error' });
const { port } = server.httpServer!.address() as { port: number };
const version = entwurf ? 'Entwurf' : /"version":"(\w+)"/.exec(readFileSync(join(dist, 'dateien.json'), 'utf8'))?.[1];
const alles: Record<string, Phase[]> = {};
let schlecht = 0;
for (const szene of opt('nur', Object.keys(SZENEN).filter((s) => !['dauer', 'kind', 'leck', 'direkt'].includes(s)).join(',')).split(',')) {
  const { level, kurz = false, frist } = SZENEN[szene]!;
  const skript = join(tmp, `${szene}.js`), messung = join(tmp, `${szene}.txt`);
  writeFileSync(skript, `${opt('dazu') && readFileSync(opt('dazu'), 'utf8')}\n{const SZENE = ${JSON.stringify(szene)}, OPT = ${JSON.stringify({ level, kurz, runden: 5, transient: a.includes('--transient'), minuten: Number(opt('minuten', szene === 'leck' ? '2' : '20')), nur: opt('tun') && opt('tun').split(','), takt: szene === 'leck' ? 8 : 0, css: opt('css'), neu: a.includes('--neu') })};\n${readFileSync(join(hier, 'speicher-szenen.js'), 'utf8')}\n${['kind', 'leck'].includes(szene) ? readFileSync(join(hier, `speicher-${szene}.js`), 'utf8') : ''}}`);
  const url = `http://127.0.0.1:${port}/?geraet=tablet&stumm&sw=0&frisch=0${szene === 'messlauf' ? '&messlauf=neu' : '&alle=1'}${szene === 'direkt' ? `&level=${level[0]}` : ''}${entwurf ? '&entwurf' : ''}`;
  const r = await laufe([url, resolve(`.shots/ipad/speicher-${szene}.png`), '!!document.documentElement.dataset.speicher',
    'document.documentElement.dataset.speicher'], { WPD_MESSUNG: messung, WPD_SKRIPT: skript, WPD_FRIST: String(frist), ...(a.includes('--aufstellung') ? { WPD_AUFSTELLUNG: '1' } : {}) });
  const phasen = lies(messung), am = phasen.reduce((x, y) => (y.spitze > x.spitze ? y : x));
  alles[szene] = phasen;
  const ok = /^fertig$/m.test(r);
  console.log(`\n${szene}, Fassung ${version}: Spitze ${am.spitze.toFixed(0)} MiB (${am.name})${ok ? '' : `   NICHT DURCHGELAUFEN: ${r.trim().split('\n').at(-1)}`}`);
  for (const l of r.split('\n')) if (l.startsWith('[seite]')) console.log(`  ${/Fehler|Protokoll|: Z /.test(l) ? l : l.slice(0, 200)}`);
  if (szene === 'wechsel') {
    const ruhe = phasen.filter((p) => /^Seite \d+: in Ruhe$/.test(p.name)).map((p) => p.seite), mehr = Math.max(...ruhe) / ruhe[0]!;
    woraus(messung);
    if (ruhe.length < 5 || mehr > MEHR) {
      schlecht++;
      console.log(`  Die Seite wächst mit jedem Wechsel: ${ruhe.map((m) => m.toFixed(0)).join(', ')} MiB, erlaubt ist das ${MEHR}-Fache`);
    }
  }
  if (szene === 'kind' || szene === 'leck') {
    kindBericht(messung);
    if (!ok) schlecht++;
    continue;
  }
  console.log('                                                 ohne Treiber       mit   Seite\n  Phase                                      s   Spitze   Ruhe    Spitze  Spitze');
  let vorher = 0;
  for (const p of phasen) {
    if (p.sekunden < 0.02 && p.spitze < grenze) continue;
    const z = (n: number): string => n.toFixed(0).padStart(5);
    console.log(`  ${p.name.padEnd(38)} ${p.sekunden.toFixed(1).padStart(5)}    ${z(p.spitze)}  ${z(p.ruhe)}     ${z(p.gesamt)}   ${z(p.seite)}${p.spitze > grenze ? '  zu viel' : ''}${vorher && vorher !== p.prozess ? '  neuer Prozess' : ''}`);
    vorher = p.prozess;
  }
  if (!ok || am.spitze > grenze) schlecht++;
}
if (opt('aus')) writeFileSync(resolve(opt('aus')), `${JSON.stringify({ version, szenen: alles }, null, 1)}\n`);
await server.close();
console.log(schlecht ? `\n${schlecht} Szenen über ${grenze} MiB oder nicht durchgelaufen` : `\nAlles unter ${grenze} MiB`);
process.exit(schlecht ? 1 : 0);

/** The whole process, nothing taken off: over time, after every kind of action, and what it consisted of at the beginning and the end. */
function kindBericht(datei: string): void {
  const mitte = (l: number[]): number => l.sort((x, y) => x - y)[l.length >> 1] ?? NaN, z = (n: number): string => n.toFixed(0).padStart(6);
  const minuten: { werte: number[]; treiber: number[]; seite: number; wo: string }[] = [], phasen: { name: string; werte: number[] }[] = [];
  const listen: { name: string; teile: Map<string, number> }[] = [];
  let t0 = 0;
  for (const zeile of readFileSync(datei, 'utf8').split('\n')) {
    const w = zeile.split(' '), t = Number(w[1]);
    if (w[0] === 'p') phasen.push({ name: w.slice(2).join(' '), werte: [] });
    if (phasen.at(-1)?.name === 'Bildschirmfoto') break;
    if (w[0] === 'F') listen.push({ name: w.slice(2).join(' '), teile: new Map() });
    const f = w[0] === 'f' && !zeile.endsWith('TOTAL') && /^f\s+([\d.]+) (B|KB|MB|GB)\s+[\d.]+ \w+\s+[\d.]+ \w+\s+\d+\s+(.+)$/.exec(zeile);
    if (f && listen.length) listen.at(-1)!.teile.set(f[3]!, (Number(f[1]) * { B: 1, KB: 1024, MB: MIB, GB: 1024 * MIB }[f[2] as 'B']) / MIB);
    if (w[0] !== 's' && w[0] !== 't') continue;
    t0 ||= t;
    const m = (minuten[Math.floor((t - t0) / 60000)] ??= { werte: [], treiber: [], seite: 0, wo: '' });
    if (w[0] === 't') m.treiber.push(Number(w[2]) / MIB);
    else {
      m.werte.push(Number(w[2]) / MIB);
      m.seite = Math.max(m.seite, Number(w[3]) / MIB);
      m.wo = phasen.at(-1)?.name.split(':')[0] ?? '';
      phasen.at(-1)?.werte.push(Number(w[2]) / MIB);
    }
  }
  console.log('\n  ganzer Grafikprozess, nichts abgezogen (MiB)\n  Minute    Mitte Spitze   Treiberblock Mitte Spitze   Seite');
  minuten.forEach((m, i) => console.log(`  ${String(i).padStart(6)}   ${z(mitte(m.werte))} ${z(m.werte.at(-1)!)}                ${z(mitte(m.treiber))} ${z(m.treiber.at(-1) ?? NaN)}  ${z(m.seite)}   ${m.wo}`));
  const arten = new Map<string, { spitze: number; mehr: number[] }>();
  let ruhe = NaN;
  for (const [i, p] of phasen.entries()) {
    const was = /: Ruhe nach (.+)$/.exec(p.name)?.[1];
    if (!was || !p.werte.length) continue;
    const jetzt = mitte([...p.werte]), art = arten.get(was) ?? { spitze: 0, mehr: [] };
    arten.set(was, art);
    for (let k = i - 1; k >= 0 && !phasen[k]!.name.includes('Ruhe nach'); k--) for (const x of phasen[k]!.werte) art.spitze = Math.max(art.spitze, x);
    if (jetzt - ruhe) art.mehr.push(jetzt - ruhe);
    ruhe = jetzt;
  }
  console.log('\n  Handlung        wie oft   Spitze   danach mehr: Mitte    Summe');
  for (const [was, { spitze, mehr }] of arten) console.log(`  ${was.padEnd(15)} ${String(mehr.length).padStart(7)}  ${z(spitze)}               ${mitte([...mehr]).toFixed(1).padStart(8)} ${z(mehr.reduce((x, y) => x + y, 0))}`);
  const namen = [...new Set(listen.flatMap((l) => [...l.teile.keys()]))].filter((n) => listen.some((l) => (l.teile.get(n) ?? 0) >= 0.5));
  console.log(`\n  woraus er besteht (MiB): ${listen.map((l) => l.name).join(' | ')}`);
  for (const n of namen) console.log(`  ${n.padEnd(56)} ${listen.map((l) => (l.teile.get(n) ?? 0).toFixed(1).padStart(6)).join(' ')}`);
  console.log(`  ${'zusammen'.padEnd(56)} ${listen.map((l) => [...l.teile.values()].reduce((x, y) => x + y, 0).toFixed(0).padStart(6)).join(' ')}`);
}

/** Not spawnSync: the server for the files runs in this process. */
async function laufe(args: string[], env: Record<string, string>): Promise<string> {
  return new Promise((r) => {
    const p = spawn(programm, args, { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'inherit'] });
    let text = '';
    p.stdout.on('data', (d) => (text += d));
    p.on('close', () => r(text));
  });
}
