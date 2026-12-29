import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ERSTE_LADUNG, satzVon } from '../src/app/build.ts';
import { neueTeile, nochNicht } from '../src/app/lieferung.ts';
import { NUR_MESSLAUF } from '../src/app/verzeichnis.ts';
import { reihenfolge, stufeVon, ZIMMER } from '../src/app/zimmer.ts';
import { ueberfluessig } from '../src/game/fassung-dateien.ts';
import { BAND1, GELIEFERT, LEVELS } from '../src/levels/index.ts';
import { BRIEFE } from '../src/ui/texte.ts';

const z = stufeVon(BAND1, neueTeile());

describe('Welche Datei gehört zu welchem Zimmer', () => {
  it('Räume, Musik und Zeichnungen nach dem Namen', () => {
    expect(z('tablet/envs/labor/room.glb')).toBe('labor');
    expect(z('audio/pur/musik/erfolg-kueche.pak')).toBe('kueche');
    expect(z('tablet/illustrationen/plus/level-07.avif')).toBe('dachboden');
    expect(z('audio/plus/stimme/brief-04.webm')).toBe('werkstatt');
    expect(z('audio/plus/stimme/erste-blick-finger.webm')).toBe('werkstatt');
    expect(z('audio/plus/stimme/teil-toaster.webm')).toBe('kueche');
  });
  it('was der Start braucht, kommt mit der Werkstatt', () => {
    for (const f of ['index.html', 'assets/engine-x.js', 'audio/pur/effekte.pak', 'film/mix/vorspann.mp4', 'film/pur/vorspann.mp4', 'illustrationen/plus/index.json', 'audio/plus/stimme/index.json', 'tablet/illustrationen/plus/titel.avif']) expect(z(f), f).toBe('werkstatt');
    expect(z('tablet/illustrationen/plus/abspann.avif')).toBe('sternwarte');
  });
  it('die Wandbilder und die Zeichnungen der Briefe mit dem Raum, in dem man sie sieht', () => {
    const bilder = new Set(readdirSync('public/illustrationen/plus/wand').map((f) => f.replace('.webp', '')));
    for (const w of ZIMMER) {
      const glb = readFileSync(`public/envs/${w}/room.glb`);
      const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8')) as Record<'nodes' | 'meshes', { extras?: { bild?: string } }[]>;
      const ids = new Set([...json.nodes, ...json.meshes].flatMap((o) => o.extras?.bild ?? []));
      expect(ids.size, w).toBeGreaterThan(1);
      for (const id of ids) {
        expect(bilder.delete(id), `${w}: ${id}`).toBe(true);
        expect(z(`tablet/illustrationen/plus/wand/${id}.webp`), id).toBe(w);
      }
    }
    expect([...bilder]).toEqual([]);
    for (const [n, brief] of Object.entries(BRIEFE)) if (brief.bild) expect(z(`tablet/illustrationen/plus/${brief.bild}.avif`), brief.bild).toBe(LEVELS.find((l) => l.n === Number(n))!.world);
  });
  it('jedes Teil mit dem ersten Raum, der es braucht, samt Symbolen', () => {
    for (const l of BAND1.filter((x) => x.world === 'werkstatt')) for (const p of [...l.fixed, ...l.solution, ...l.inventory]) {
      expect(z(`tablet/models/parts/${p.part}.glb`), p.part).toBe('werkstatt');
      expect(z(`icons/${p.part}_yaw-90.webp`), p.part).toBe('werkstatt');
    }
    expect(z('tablet/models/parts/podest_20.glb')).toBe('werkstatt');
    expect(z('tablet/models/parts/domino.glb'), 'die Steine der Reihen in Level 1').toBe('werkstatt');
    expect(z('icons/toaster.webp')).toBe('kueche');
  });
});

describe('Band 2 kommt hinter den fünf Räumen', () => {
  it('jede Etappe für sich: Zeichnungen, Sätze, Teile, Geräusche, Shader', () => {
    const muster: Record<string, string[]> = {
      'etappe-01': ['tablet/illustrationen/plus/level-21.avif', 'audio/plus/stimme/level-30-tipp-3.webm', 'illustrationen/plus/band-2.webp', 'audio/plus/stimme/band-2.webm', 'audio/plus/stimme/noch-unterwegs.webm', 'tablet/illustrationen/plus/einband-2.avif', 'audio/plus/stimme/post-01.webm', 'tablet/models/parts/weiche.glb', 'icons/weiche_seite-rechts.webp', 'audio/plus/stimme/teil-weiche.webm', 'audio/pur/etappe-01.pak', 'audio/plus/musik/reise-01-bau.pak', 'tablet/shader/etappe-01.json'],
      'etappe-03': ['tablet/illustrationen/plus/level-41.avif', 'tablet/illustrationen/plus/etappe-03.avif', 'models/parts/blume.glb', 'icons/giesskanne.webp'],
      'etappe-10': ['audio/plus/stimme/level-111.webm', 'audio/plus/stimme/level-120-ziel.webm', 'tablet/illustrationen/plus/post-10.avif'],
    };
    for (const [s, dateien] of Object.entries(muster)) for (const f of dateien) expect(z(f), f).toBe(s);
  });
  it('sagt, was zuerst kommt', () => {
    const levels = [...BAND1, ...ZIMMER.slice(0, 3).flatMap((world, i) => Array.from({ length: 10 }, (_, k) => ({ n: 21 + i * 10 + k, world })))];
    expect(reihenfolge(1, BAND1)).toEqual(ZIMMER);
    expect(reihenfolge(20, levels)).toEqual([...ZIMMER, 'etappe-01', 'etappe-02', 'etappe-03']);
    expect(reihenfolge(21, levels)).toEqual(['werkstatt', 'etappe-01', 'etappe-02', 'dachboden', 'kueche', 'labor', 'sternwarte', 'etappe-03']);
    expect(reihenfolge(44, levels)).toEqual(['werkstatt', 'kueche', 'etappe-03', 'dachboden', 'labor', 'sternwarte', 'etappe-01', 'etappe-02']);
    // The stage has not been delivered yet, or this version does not know it.
    expect(reihenfolge(51, levels)).toEqual([...ZIMMER, 'etappe-01', 'etappe-02', 'etappe-03']);
  });
});

/** Everything a build takes over from public/, with its size, for one device. */
function mitgeliefert(geraet: 'tablet' | 'rechner'): { pfad: string; bytes: number }[] {
  const alle = readdirSync('public', { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && !e.name.startsWith('.')).map((e) => `${e.parentPath}/${e.name}`.slice('public/'.length));
  const da = new Set(alle), spaeter = nochNicht();
  const files = alle.filter((f) => !ueberfluessig('mix', f, (x) => da.has(x)) && !spaeter(f) && !f.startsWith('envs/_test/') && !f.startsWith('tablet/envs/_test/') && !f.startsWith(NUR_MESSLAUF) && !f.startsWith('symbole/start-'));
  const satz = satzVon(files), fremd = geraet === 'tablet' ? 2 : 1;
  return files.filter((f) => satz(f) !== fremd).map((pfad) => ({ pfad, bytes: statSync(`public/${pfad}`).size }));
}

describe('Größe', () => {
  for (const g of ['tablet', 'rechner'] as const) it(`die erste Ladung wächst nicht (${g})`, () => {
    const l = mitgeliefert(g).filter((d) => z(d.pfad) === 'werkstatt'), mb = l.reduce((n, d) => n + d.bytes, 0) / 1e6;
    expect(l.length).toBeGreaterThan(50);
    expect(mb, `${mb.toFixed(1)} MB; am größten: ${l.sort((a, b) => b.bytes - a.bytes).slice(0, 12).map((d) => d.pfad).join(', ')}`).toBeLessThanOrEqual(ERSTE_LADUNG[g]);
  });
  it('jede ausgelieferte Etappe hat ihre Shader-Aufnahme', () => {
    for (let i = 1; i <= GELIEFERT; i++) expect(existsSync(`public/tablet/shader/etappe-${String(i).padStart(2, '0')}.json`), `npx tsx tools/shader-aufnahme.ts --etappe ${i}`).toBe(true);
  });
});
