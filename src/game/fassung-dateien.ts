import { existsSync, readdirSync, rmdirSync, rmSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import type { Plugin } from 'vite';
import type { Variante } from './variante.ts';

/**
 * Which files belong to which edition (docs/VARIANTEN.md). Runs in Node only: vite.config.ts and tests.
 *
 * `mix` needs all of `audio/plus/`, but from `audio/pur/` only the music can go: most noises exist in `pur` alone, and
 * src/audio/bank.ts takes from there whatever `plus` does not have.
 */
const FILM = 'film/mix/vorspann.mp4';

/** Is this file of public/ superfluous in a build of this edition? `da` says which files there are. */
export function ueberfluessig(v: Variante, pfad: string, da: (pfad: string) => boolean): boolean {
  if (v === 'plus') return false; // only for looking at during development
  if (v === 'pur') return pfad.includes('/plus/') || pfad.startsWith('film/mix/');
  if (/^(tablet\/)?illustrationen\/pur\/|^film\/plus\/|^audio\/pur\/musik\//.test(pfad)) return true;
  // The film of `pur` stands in until the one made for this edition is there.
  return pfad.startsWith('film/pur/') && da(FILM);
}

/** The editions that can be shown with the files in this folder, the default first. */
export function fassungen(pub: string): Variante[] {
  const da = (f: string) => existsSync(join(pub, f));
  const plus = ['audio/plus/klang.json', 'audio/plus/stimme/index.json', 'illustrationen/plus/index.json'].every(da);
  return plus ? ['mix', 'pur', 'plus'] : ['pur'];
}

/**
 * Tells the game which editions there are (`__FASSUNGEN__`): during development all, in a build exactly one. Leaves the
 * files of the others out of the output, nothing in public/ is touched. Has to stand before appHuelle(), which lists the output.
 */
export function eineFassung({ nur }: { nur?: Variante } = {}): Plugin {
  let out = 'dist', v: Variante = 'mix', build = false;
  return {
    name: 'eine-fassung', enforce: 'post',
    config(c, env) {
      const da = fassungen(resolve(c.root ?? '.', typeof c.publicDir === 'string' ? c.publicDir : 'public'));
      build = env.command === 'build';
      v = nur ?? da[0]!;
      return { define: { __FASSUNGEN__: JSON.stringify(build ? [v] : da) } };
    },
    configResolved: (c) => { out = resolve(c.root, c.build.outDir); },
    closeBundle: {
      sequential: true, order: 'post',
      handler() {
        if (!build || !existsSync(join(out, 'index.html'))) return;
        tidy(out, (f) => ueberfluessig(v, relative(out, f).replaceAll('\\', '/'), (x) => existsSync(join(out, x))));
      },
    },
  };
}

/** Removes files and the folders that are empty then. */
function tidy(dir: string, drop: (file: string) => boolean): void {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const f = join(dir, e.name);
    if (e.isDirectory()) {
      tidy(f, drop);
      if (!readdirSync(f).length) rmdirSync(f);
    } else if (drop(f)) rmSync(f);
  }
}
