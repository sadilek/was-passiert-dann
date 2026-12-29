import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { rolldown } from 'rolldown';
import { runnerImport } from 'vite';
import type { Plugin } from 'vite';
import { NUR_MESSLAUF } from './verzeichnis.ts';
import type { Satz, Verzeichnis } from './verzeichnis.ts';

/** Limits of GitHub Pages. */
const GROESSTE = 100e6, ALLES = 1e9;
/**
 * What a new player waits for before level 1, in MB: version 2556b995e22d of 27.12.2026, the last one before the second
 * notebook. It must not grow with it. Checked by tests/zimmer.test.ts (without the program) and tools/ipad/mac.ts.
 */
export const ERSTE_LADUNG = { tablet: 127.8, rechner: 95.9, programm: 6.7 };
/** Published next to the game, never loaded by it: start pictures (iPadOS fetches them when the app is installed), the picture for links, the README's video. */
export const NEBENBEI = /^symbole\/(start-|vorschau)|^video\//;
const WELTEN = ['werkstatt', 'dachboden', 'kueche', 'labor', 'sternwarte'];

/** Not imported directly: the dev server restarts whenever something changes that its configuration imports, and that would be every level. */
const nochNicht = async (root: string): Promise<(pfad: string) => boolean> => (await runnerImport<typeof import('./lieferung.ts')>(join(root, 'src/app/lieferung.ts'), { root })).module.nochNicht();

/** Last step of a build: tidies the output, lists every file with its hash and writes the service worker. */
export function appHuelle({ ohnePlus = false } = {}): Plugin {
  let out = 'dist', symbole = '', root = '.';
  return {
    name: 'app-huelle', apply: 'build', enforce: 'post',
    configResolved: (c) => {
      root = c.root;
      out = resolve(root, c.build.outDir);
      symbole = join(c.publicDir, 'symbole');
    },
    // Start pictures (tools/symbole.ts): iPadOS takes the one that fits its screen exactly, otherwise it shows plain white.
    transformIndexHtml: () => (existsSync(symbole) ? readdirSync(symbole) : []).flatMap((f) => {
      const [, w, h] = (/^start-(\d+)x(\d+)\.png$/.exec(f) ?? []).map(Number) as [number, number?, number?];
      if (!w || !h) return [];
      // device-width stays the short side, however the device is held.
      const media = `(device-width: ${Math.min(w, h) / 2}px) and (device-height: ${Math.max(w, h) / 2}px) and (-webkit-device-pixel-ratio: 2) and (orientation: ${w > h ? 'landscape' : 'portrait'})`;
      return [{ tag: 'link', attrs: { rel: 'apple-touch-startup-image', media, href: `./symbole/${f}` }, injectTo: 'head' as const }];
    }),
    closeBundle: {
      sequential: true, order: 'post',
      async handler() {
        if (!existsSync(join(out, 'index.html'))) return; // the build itself has failed
        if (ohnePlus) strip(out, 'plus');
        strip(out, '.DS_Store');
        const spaeter = await nochNicht(root), weg = walk(out).filter((f) => spaeter(relative(out, f).replaceAll('\\', '/')));
        for (const f of weg) rmSync(f);
        if (weg.length) console.log(`Band 2: ${weg.length} Dateien gehören zu Etappen, die noch nicht ausgeliefert sind, und bleiben draußen`);
        // The room for testing stands in for missing worlds only.
        if (WELTEN.every((w) => existsSync(join(out, 'envs', w, 'room.glb')))) rmSync(join(out, 'envs/_test'), { recursive: true, force: true });
        for (const f of ['sw.js', 'dateien.json']) rmSync(join(out, f), { force: true });
        const v = verzeichnis(out);
        writeFileSync(join(out, 'dateien.json'), JSON.stringify(v));
        const b = await rolldown({ input: 'src/app/sw.ts' });
        await b.write({ file: join(out, 'sw.js'), format: 'iife', minify: true, banner: `const __DATEIEN__=${JSON.stringify(v)};` });
        await b.close();
        const sum = (s: Satz) => Object.values(v.dateien).reduce((n, d) => n + (d[2] === s ? d[1] : 0), 0) / 1e6;
        console.log(`Version ${v.version}: Tablet ${(sum(0) + sum(1)).toFixed(0)} MB, Rechner ${(sum(0) + sum(2)).toFixed(0)} MB, davon gemeinsam ${sum(0).toFixed(0)} MB`);
      },
    },
  };
}

/** Optional files. Whoever wants to know whether one exists asks this list (src/app/vorhanden.ts), not the server. */
export function vorhanden({ ohnePlus = false } = {}): Plugin {
  const id = 'virtual:vorhanden';
  let pub = 'public', root = '.', bau = false;
  return {
    name: 'vorhanden',
    configResolved: (c) => { [pub, root, bau] = [c.publicDir, c.root, c.command === 'build']; },
    configureServer(server) {
      const look = (f: string) => {
        const m = /^(envs|film|icons|illustrationen|models)[\\/]/.test(relative(pub, f)) && server.moduleGraph.getModuleById(`\0${id}`);
        if (m) server.moduleGraph.invalidateModule(m);
      };
      server.watcher.on('add', look).on('unlink', look);
    },
    resolveId: (x) => (x === id ? `\0${id}` : null),
    async load(x) {
      if (x !== `\0${id}`) return null;
      const spaeter = bau ? await nochNicht(root) : () => false;
      const files = ['envs', 'film', 'icons', 'illustrationen', 'models'].filter((d) => existsSync(join(pub, d))).flatMap((d) => walk(join(pub, d)));
      const list = files.map((f) => relative(pub, f).replaceAll('\\', '/')).filter((f) => !f.includes('/.') && !(ohnePlus && f.includes('/plus/')) && !spaeter(f));
      return `export default ${JSON.stringify(list.sort())}`;
    },
  };
}

function strip(dir: string, name: string): void {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === name) rmSync(join(dir, e.name), { recursive: true });
    else if (e.isDirectory()) strip(join(dir, e.name), name);
  }
}

const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));

/** Which device needs a file, given all there are. */
export function satzVon(files: string[]): (f: string) => Satz {
  const there = new Set(files);
  return (f) => {
    if (f.startsWith('tablet/')) return 1;
    // A room is replaced as a whole: its files have other names and formats there.
    const room = /^envs\/[^/]+\//.exec(f)?.[0];
    return there.has(`tablet/${f}`) || there.has(`tablet/${f.replace(/\.webp$/, '.avif')}`) || (room && there.has(`tablet/${room}env.json`)) ? 2 : 0;
  };
}

export function verzeichnis(out: string): Verzeichnis {
  const files = walk(out).map((f) => relative(out, f).replaceAll('\\', '/')).sort(), satz = satzVon(files);
  const dateien: Verzeichnis['dateien'] = {};
  let total = 0;
  for (const f of files) {
    const { size } = statSync(join(out, f));
    total += size;
    if (size > GROESSTE) throw new Error(`${f} ist größer als 100 MB`);
    if (NEBENBEI.test(f)) continue;
    if (f.startsWith(NUR_MESSLAUF)) continue;
    dateien[f] = [createHash('sha256').update(readFileSync(join(out, f))).digest('hex').slice(0, 16), size, satz(f)];
  }
  if (total > ALLES) throw new Error(`Die Ausgabe ist mit ${(total / 1e6).toFixed(0)} MB größer als 1 GB`);
  const kern = Object.keys(dateien).filter((f) => /^(index\.html|assets\/|basis\/|textures\/|manifest|symbole\/)/.test(f) && dateien[f]![2] !== 2);
  const version = createHash('sha256').update(JSON.stringify(dateien)).digest('hex').slice(0, 12);
  return { version, kern, dateien };
}
