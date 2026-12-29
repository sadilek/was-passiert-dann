/**
 * Makes the small set of files for the iPad (docs/IPAD.md) out of the finished ones: public/… → public/tablet/….
 *
 *   npm run tablet                        everything that is new or has changed (hash of the source files)
 *   npm run tablet -- --nur labor,domino  only these rooms, parts or pictures
 *   npm run tablet -- --neu               again, even if nothing has changed
 *   npm run tablet -- --pruefen           only the table and the budgets
 *   npm run tablet -- --liste             with every texture
 *   npm run tablet -- --probe labor       only this room with the small textures, to public/tablet-klein/. `?messlauf`
 *                                         compares it with the sharp one; the game never loads it.
 *
 * Nothing in here knows a room or a part by name. Fails if a budget is exceeded.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import sharp from 'sharp';
import { root } from './tablet/basis.ts';
import { despeckle, readHdr, shrink, writeHdr } from './tablet/hdr.ts';
import { modell } from './tablet/modell.ts';
import { pixelsPerMetre, Sicht } from './tablet/sicht.ts';

/** Raise after changing anything that alters the output. */
const REZEPT = 10;
const MB = 1024 * 1024;

const BUDGET = {
  /** Counts for the memory of the page, not for the graphics process with its hard limit (docs/IPAD.md). */
  gpuRoom: 170 * MB, gpuParts: 90 * MB,
  trianglesRoom: 250_000, trianglesPart: 18_000,
  /** Everything the iPad downloads, five rooms, without the film. A guideline: picture quality comes first, so it only warns. */
  download: 500 * MB,
};
/** Rooms with sharp or with small textures; everything else about them is the same. */
const RAUM = {
  scharf: { triangles: 235_000, textures: 30 * MB, texels: { farbe: 1.2, normal: 0.9, orm: 0.6 }, maxPx: 4096, lightmapPixels: 5.5e6, panorama: 1536 },
  klein: { triangles: 235_000, textures: 7.6 * MB, texels: { farbe: 1, normal: 0.65, orm: 0.4 }, maxPx: 2048, lightmapPixels: 1.9e6, panorama: 1536 },
};
/** The switch: 'klein' and `npm run tablet` bring the small textures back for every room. */
const SATZ: keyof typeof RAUM = 'scharf';
/** What the script aims for, so that later rooms and parts still fit. */
const ZIEL = {
  room: RAUM[SATZ],
  part: { triangles: 11_500, trianglesMost: 18_000, textures: 1.3 * MB, texels: { farbe: 1.2, normal: 1, orm: 0.7 }, maxPx: 1024 },
};

/** The basket is the goal of most levels, always in the picture and nothing but round canes; the cannon has its polished barrel. */
const MEHR: Record<string, number> = { korb: 28_000, kanone: 34_000 };

const pub = join(root, 'public'), out = join(pub, 'tablet'), listFile = join(root, 'src/game/tablet-dateien.json');
const standFile = join(root, 'pipeline/tablet-stand.json');
interface Eintrag { quelle: string; dateien: string[]; dreiecke: number; gpu: number; bytes: number; art: 'raum' | 'teil' | 'bild'; notiz: string; schaden?: string[] }
const stand: Record<string, Eintrag> = existsSync(standFile) ? JSON.parse(readFileSync(standFile, 'utf8')) : {};

const WELTEN = ['werkstatt', 'dachboden', 'kueche', 'labor', 'sternwarte'];

const args = process.argv.slice(2);
const has = (k: string) => args.includes(`--${k}`);
const nur = has('nur') ? new Set(args[args.indexOf('--nur') + 1]!.split(',')) : null;

const walk = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.name.startsWith('.') ? [] : e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]) : []);
const hash = (files: string[]) => {
  const h = createHash('sha256').update(JSON.stringify([REZEPT, ZIEL]));
  for (const f of files) h.update(relative(pub, f)).update(existsSync(f) ? readFileSync(f) : 'fehlt');
  return h.digest('hex').slice(0, 20);
};
const fmt = (n: number) => (n / MB).toFixed(1).padStart(6);

/** One source (a room, a part, a picture) with the files it is made from. */
interface Quelle { id: string; art: Eintrag['art']; files: string[]; make(tmp: string): Promise<Pick<Eintrag, 'dreiecke' | 'gpu' | 'notiz' | 'schaden'>> }

async function raum(dir: string, tmp: string, ziel = ZIEL.room): Promise<Pick<Eintrag, 'dreiecke' | 'gpu' | 'notiz' | 'schaden'>> {
  const env = JSON.parse(readFileSync(join(dir, 'env.json'), 'utf8')) as {
    format: string; panorama: string; cameraBounds: { min: [number, number, number]; max: [number, number, number] }; lightmaps?: Record<string, string>;
  };
  // Lightmaps: the table keeps all of it, everything else shrinks evenly.
  const maps = await Promise.all(readdirSync(dir).filter((f) => f.startsWith('lm_') && f.endsWith(`.${env.format}`)).map(async (f) => ({ name: basename(f, `.${env.format}`), img: await readHdr(join(dir, f)) })));
  const size = (table: boolean) => maps.filter((m) => /^lm_tisch/.test(m.name) === table).reduce((s, m) => s + m.img.width * m.img.height, 0);
  const share = (ziel.lightmapPixels - size(true)) / size(false);
  let gpu = 0, flecken = 0;
  for (const m of maps) {
    flecken += despeckle(m.img);
    const k = /^lm_tisch/.test(m.name) ? 1 : Math.min(1, Math.sqrt(share));
    const covered = Float32Array.from({ length: m.img.width * m.img.height }, (_, i) => (m.img.data[i * 3]! + m.img.data[i * 3 + 1]! + m.img.data[i * 3 + 2]! > 0 ? 1 : 0));
    const small = shrink(m.img, Math.round((m.img.width * k) / 4) * 4, Math.round((m.img.height * k) / 4) * 4, covered);
    gpu += writeHdr(join(tmp, `${m.name}.ktx2`), small).gpu;
  }
  const pano = await readHdr(join(dir, env.panorama));
  const w = Math.min(ziel.panorama, pano.width);
  gpu += writeHdr(join(tmp, 'pano.ktx2'), shrink(pano, w, w / 2), { bottomUp: true }).gpu;

  const sicht = new Sicht(env.cameraBounds);
  if (basename(dir) === 'sternwarte') sicht.finale();
  const r = await modell(join(dir, 'room.glb'), join(tmp, 'room.glb'),
    { triangles: ziel.triangles, need: (p, n) => sicht.need(p, n), texels: ziel.texels, maxPx: ziel.maxPx, bytes: ziel.textures, plain: true, keep: /^(u_platte|himmel_oben)$/ });
  if (has('liste')) console.log(r.list.join('\n'));
  writeFileSync(join(tmp, 'env.json'), `${JSON.stringify({ ...env, format: 'ktx2', panorama: 'pano.ktx2',
    ...(env.lightmaps ? { lightmaps: Object.fromEntries(maps.map((m) => [m.name.slice(3), `${m.name}.ktx2`])) } : {}) }, null, 2)}\n`);
  return { ...(r.lost.length ? { schaden: r.lost } : {}), dreiecke: r.triangles, gpu: gpu + r.gpuTextures + r.gpuMesh,
    notiz: `${(r.before / 1000).toFixed(0)}k Dreiecke vorher, Abweichung ${r.error.toFixed(2)} px, Farbtexturen zu ${(r.scale * 100).toFixed(0)} % scharf, ${flecken} helle Punkte aus den Lightmaps genommen` };
}

async function teil(src: string, tmp: string): Promise<Pick<Eintrag, 'dreiecke' | 'gpu' | 'notiz' | 'schaden'>> {
  const density = pixelsPerMetre(0.9);
  const r = await modell(src, join(tmp, basename(src)), { triangles: ZIEL.part.triangles, trianglesMost: MEHR[basename(src, '.glb')] ?? ZIEL.part.trianglesMost, need: () => ({ density, share: 1 }), texels: ZIEL.part.texels,
    maxPx: ZIEL.part.maxPx, bytes: ZIEL.part.textures, plain: false });
  if (has('liste')) console.log(r.list.join('\n'));
  return { ...(r.lost.length ? { schaden: r.lost } : {}), dreiecke: r.triangles, gpu: r.gpuTextures + r.gpuMesh, notiz: `${(r.before / 1000).toFixed(0)}k vorher, ${r.error.toFixed(2)} px, Farbtexturen zu ${(r.scale * 100).toFixed(0)} % scharf` };
}

/** Pictures that become textures are uncompressed on the graphics card, so only the size helps. */
async function bild(src: string, tmp: string, max: number): Promise<Pick<Eintrag, 'dreiecke' | 'gpu' | 'notiz' | 'schaden'>> {
  const img = sharp(src), { width, height } = await img.metadata();
  const k = Math.min(1, max / Math.max(width, height));
  const [w, h] = [Math.round((width * k) / 4) * 4, Math.round((height * k) / 4) * 4];
  await img.resize(w, h, { fit: 'fill' }).webp({ quality: 88, effort: 6 }).toFile(join(tmp, basename(src)));
  return { dreiecke: 0, gpu: (w * h * 16) / 3, notiz: `${width}×${height} → ${w}×${h}` };
}

/** AVIF of an ink drawing, those of `plus` as dark as they are to be seen. */
async function zeichnung(src: string, tmp: string): Promise<Pick<Eintrag, 'dreiecke' | 'gpu' | 'notiz'>> {
  // What `.tusche.zart` in ui.css does with a filter elsewhere: 1.45 times the ink, white stays white. With the filter
  // WebKit takes up to 40 MB more in the graphics process whenever the curtain opens or closes over such a drawing.
  // The title, the last page and the covers of the notebooks are shown as they are; the covers with their transparent edge.
  const zart = src.includes('/plus/') && !/^(titel|abspann|einband-\d)\./.test(basename(src)), k = 0.763 * 1.901;
  // What counts in the notebooks is the size of the drawings when unpacked: up to ten machines on a page and the place above them, and
  // two such pages while one turns over. So none is larger than it is shown, with two pixels to a point: 400 or 430 points
  // for a machine, 640 for a room or a town (`einband`: 325, `post` and `band`: 440, they are small enough).
  const breit = ((n) => (n > 20 ? 800 : n ? 880 : /^(raum|etappe)-/.test(basename(src)) ? 1400 : 0))(Number(/^level-(\d+)/.exec(basename(src))?.[1] ?? 0));
  const img = breit ? sharp(src).resize({ width: breit, withoutEnlargement: true }) : sharp(src);
  const r = await (zart ? img.linear(k, 255 * (1 - k)) : img).avif({ quality: 60, effort: 4 }).toFile(join(tmp, basename(src).replace('.webp', '.avif')));
  return { dreiecke: 0, gpu: 0, notiz: `${(statSync(src).size / 1000).toFixed(0)} → ${(r.size / 1000).toFixed(0)} kB` };
}

if (has('probe')) {
  const w = args[args.indexOf('--probe') + 1]!, dir = join(pub, 'tablet-klein/envs', w);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const r = await raum(join(pub, 'envs', w), dir, RAUM.klein);
  console.log(`Gegenprobe ${w}: GPU ${fmt(r.gpu)} MB, ${r.dreiecke} Dreiecke (${r.notiz})`);
  process.exit();
}

const quellen: Quelle[] = [];
for (const w of existsSync(join(pub, 'envs')) ? readdirSync(join(pub, 'envs')) : []) {
  const dir = join(pub, 'envs', w);
  // The room for testing stands in for the ones that do not exist yet, on the tablet as well.
  if (w.startsWith('.') || (w.startsWith('_') && WELTEN.every((x) => existsSync(join(pub, 'envs', x, 'room.glb'))))) continue;
  const files = walk(dir);
  if (!['env.json', 'room.glb'].every((f) => files.includes(join(dir, f)))) {
    console.log(`${w}: noch unvollständig, übersprungen`);
    continue;
  }
  quellen.push({ id: `envs/${w}`, art: 'raum', files, make: (tmp) => raum(dir, tmp) });
}
for (const f of walk(join(pub, 'models/parts'))) if (f.endsWith('.glb')) quellen.push({ id: relative(pub, f), art: 'teil', files: [f], make: (tmp) => teil(f, tmp) });
for (const f of walk(join(pub, 'vfx'))) if (f.endsWith('.webp')) quellen.push({ id: relative(pub, f), art: 'bild', files: [f], make: (tmp) => bild(f, tmp, 1024) });
for (const f of walk(join(pub, 'illustrationen/plus/wand'))) if (f.endsWith('.webp')) quellen.push({ id: relative(pub, f), art: 'bild', files: [f], make: (tmp) => bild(f, tmp, 640) });
// The drawings: same size, but AVIF needs a quarter of the bytes for ink and paper grain. datei() knows the other ending.
for (const v of ['pur', 'plus']) for (const f of walk(join(pub, 'illustrationen', v))) {
  if (f.endsWith('.webp') && dirname(f).endsWith(v)) quellen.push({ id: relative(pub, f), art: 'bild', files: [f], make: (tmp) => zeichnung(f, tmp) });
}

const gewollt = (id: string) => !nur || nur.has(basename(id).replace(/\.\w+$/, ''));
const failed: string[] = [];
if (!has('pruefen')) for (const q of quellen) {
  if (!gewollt(q.id)) continue;
  // Another thread may be building this very room: then the old set stays, and the next run takes the new one.
  if (q.art === 'raum') q.files = walk(join(pub, q.id));
  if (!['env.json', 'room.glb'].every((f) => q.art !== 'raum' || q.files.includes(join(pub, q.id, f))) || !q.files.every((f) => existsSync(f))) {
    failed.push(`${q.id}: wird gerade neu gebaut`);
    console.log(`${q.id}: wird gerade neu gebaut, bitte später noch einmal`);
    continue;
  }
  const quelle = hash(q.files), old = stand[q.id];
  if (!has('neu') && old?.quelle === quelle && old.dateien.every((f) => existsSync(join(out, f)))) continue;
  const t0 = performance.now();
  const tmp = join(root, 'pipeline/cache/tablet/_neu', q.id.replaceAll('/', '_'));
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  try {
    const r = await q.make(tmp);
    if (hash(q.files) !== quelle) throw new Error('Quelle hat sich währenddessen geändert, bitte noch einmal');
    const target = q.art === 'raum' ? join(out, q.id) : join(out, dirname(q.id));
    if (q.art === 'raum') rmSync(target, { recursive: true, force: true });
    mkdirSync(target, { recursive: true });
    const made = readdirSync(tmp).sort();
    for (const f of made) renameSync(join(tmp, f), join(target, f));
    const dateien = made.map((f) => relative(out, join(target, f)));
    stand[q.id] = { quelle, art: q.art, ...r, dateien, bytes: dateien.reduce((s, f) => s + statSync(join(out, f)).size, 0) };
    save();
    console.log(`${q.id}  ${(stand[q.id]!.bytes / MB).toFixed(1)} MB, GPU ${(r.gpu / MB).toFixed(1)} MB, ${r.dreiecke} Dreiecke (${r.notiz}), ${((performance.now() - t0) / 1000).toFixed(0)} s`);
  } catch (e) {
    failed.push(`${q.id}: ${(e as Error).message}`);
    console.error(`FEHLER ${failed.at(-1)}`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** Written after every source, so that an interrupted run loses nothing. */
function save(): void {
  const sorted = Object.fromEntries(Object.entries(stand).sort(([a], [b]) => (a < b ? -1 : 1)));
  writeFileSync(standFile, `${JSON.stringify(sorted, null, 1)}\n`);
  const list = `${JSON.stringify(Object.values(sorted).flatMap((e) => e.dateien).sort(), null, 1)}\n`;
  // The dev server reloads every open page when this file changes.
  if (!existsSync(listFile) || readFileSync(listFile, 'utf8') !== list) writeFileSync(listFile, list);
}

if (!has('pruefen')) {
  const known = new Set(quellen.map((q) => q.id));
  for (const id of Object.keys(stand)) if (!known.has(id) && (id === 'envs/_test' || !existsSync(join(pub, id)))) delete stand[id];
  save();
  const keep = new Set(Object.values(stand).flatMap((e) => e.dateien));
  // shader/ comes from tools/shader-aufnahme.ts
  for (const f of walk(out)) if (!keep.has(relative(out, f)) && !relative(out, f).startsWith('shader/')) rmSync(f);
}

// ------------------------------------------------------------------------------------------------------------- budgets

const problems: string[] = [];
const rooms = Object.entries(stand).filter(([id, e]) => e.art === 'raum' && !id.endsWith('_test')), parts = Object.entries(stand).filter(([, e]) => e.art === 'teil');
console.log('\nRaum            GPU MB   Datei MB   Dreiecke');
for (const [id, e] of rooms) {
  console.log(`${basename(id).padEnd(14)} ${fmt(e.gpu)}   ${fmt(e.bytes)}     ${e.dreiecke}`);
  if (e.gpu > BUDGET.gpuRoom) problems.push(`${id}: ${fmt(e.gpu)} MB auf der GPU, erlaubt ${fmt(BUDGET.gpuRoom)}`);
  if (e.dreiecke > BUDGET.trianglesRoom) problems.push(`${id}: ${e.dreiecke} Dreiecke, erlaubt ${BUDGET.trianglesRoom}`);
}
for (const [id, e] of parts) {
  const most = MEHR[basename(id, '.glb')] ?? BUDGET.trianglesPart;
  if (e.dreiecke > most) problems.push(`${id}: ${e.dreiecke} Dreiecke, erlaubt ${most}`);
}
for (const [id, e] of [...rooms, ...parts]) if (e.schaden) problems.push(`${id}: Flächen verändert: ${e.schaden.slice(0, 5).join('; ')}`);
const sum = (l: [string, Eintrag][], k: 'gpu' | 'bytes') => l.reduce((s, [, e]) => s + e[k], 0);
console.log(`${parts.length} Teile`.padEnd(14), fmt(sum(parts, 'gpu')), ' ', fmt(sum(parts, 'bytes')), `    höchstens ${Math.max(0, ...parts.map(([, e]) => e.dreiecke))}`);
if (sum(parts, 'gpu') > BUDGET.gpuParts) problems.push(`Alle Teile: ${fmt(sum(parts, 'gpu'))} MB auf der GPU, erlaubt ${fmt(BUDGET.gpuParts)}`);

// Everything else is shared with the desktop set. Rooms that do not exist yet count with the average.
const covered = new Set(Object.entries(stand).flatMap(([id, e]) => [id, ...e.dateien]));
const shared = walk(pub).filter((f) => {
  const p = relative(pub, f);
  return !/^tablet(-klein)?\//.test(p) && !p.startsWith('envs/') && !p.startsWith('film/') && !p.startsWith('symbole/start-') && !covered.has(p);
}).reduce((s, f) => s + statSync(f).size, 0);
const all = sum(Object.entries(stand).filter(([id]) => !id.endsWith('_test')), 'bytes') + shared;
const projected = all + (rooms.length ? Math.max(0, 5 - rooms.length) * (sum(rooms, 'bytes') / rooms.length) : 0);
console.log(`Download ${(all / MB).toFixed(1)} MB (davon gemeinsam mit dem Rechner ${(shared / MB).toFixed(1)}), mit fünf Räumen etwa ${(projected / MB).toFixed(0)} MB, ohne Programm und Film`);
if (projected > BUDGET.download) console.warn(`Achtung: Download ${(projected / MB).toFixed(0)} MB, Richtwert ${BUDGET.download / MB}`);

for (const p of problems) console.error(`BUDGET ÜBERSCHRITTEN  ${p}`);
for (const f of failed) console.error(`NICHT UMGEWANDELT, es liegt noch die alte Fassung da  ${f}`);
if (problems.length || failed.length) process.exitCode = 1;
else console.log('Alle Budgets eingehalten.');
