import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fassungen, ueberfluessig } from '../src/game/fassung-dateien.ts';
import { bildfassung, tonfassung, variante, waehle } from '../src/game/variante.ts';
import type { Variante } from '../src/game/variante.ts';

const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
const PUB = 'public';
const alle = walk(PUB).map((f) => relative(PUB, f));
const bleibt = (v: Variante, da = (f: string) => existsSync(join(PUB, f))) => new Set(alle.filter((f) => !ueberfluessig(v, f, da)));

describe('Fassung', () => {
  it('ist ab Werk `mix`: Bilder und Ton aus `plus`', () => {
    expect([variante(), bildfassung(), tonfassung()]).toEqual(['mix', 'plus', 'plus']);
  });
  it('folgt der Adresse nur, wenn die Dateien da sind', () => {
    expect(waehle('?dev&variante=plus', ['mix', 'pur', 'plus'])).toBe('plus');
    expect(waehle('?variante=pur', ['mix'])).toBe('mix');
    expect(waehle('?variante=quatsch', ['mix', 'pur'])).toBe('mix');
    expect(waehle('?variante=mix', ['pur'])).toBe('pur');
  });
  it('ohne die Ordner `plus` gibt es nur `pur`', () => {
    expect(fassungen('tests')).toEqual(['pur']);
    expect(fassungen(PUB)[0]).toBe('mix');
  });
});

describe('Dateien der Ausgabe', () => {
  type Klang = { sounds: Record<string, { f: string }>; music: Record<string, { stems: Record<string, { f: string }> }> };
  const klang = (v: string) => JSON.parse(readFileSync(`${PUB}/audio/${v}/klang.json`, 'utf8')) as Klang;

  it('`mix` hat jeden Klang und jedes Musikstück, das es gibt', () => {
    const da = bleibt('mix'), pur = klang('pur'), plus = klang('plus');
    for (const f of ['audio/pur/klang.json', 'audio/plus/klang.json', 'audio/plus/stimme/index.json', 'illustrationen/plus/index.json']) expect(da.has(f), f).toBe(true);
    for (const n of Object.keys(pur.sounds)) {
      const v = n in plus.sounds ? 'plus' : 'pur';
      expect(da.has(`audio/${v}/${(v === 'plus' ? plus : pur).sounds[n]!.f}`), n).toBe(true);
    }
    // The music of `pur` stays out, so none may be missing in `plus`.
    for (const n of Object.keys(pur.music)) for (const s of Object.values(plus.music[n]?.stems ?? { fehlt: { f: '-' } })) expect(da.has(`audio/plus/${s.f}`), n).toBe(true);
  });
  it('`mix` hat keine Bilder und keine Musik aus `pur`, keinen Film aus `plus`', () => {
    expect([...bleibt('mix')].filter((f) => /illustrationen\/pur|film\/plus|audio\/pur\/musik/.test(f))).toEqual([]);
  });
  it('`mix` hat jede Zeichnung und jedes Wandbild, für Rechner und Tablet', () => {
    const da = bleibt('mix');
    const liste = (v: string) => Object.keys(JSON.parse(readFileSync(`${PUB}/illustrationen/${v}/index.json`, 'utf8')) as object).sort();
    // `pur` has no pictures for the second diary (docs/VARIANTEN.md); everything else has the same ids.
    const band2 = /^(band-2|einband-[12]|(etappe|post)-(0[1-9]|10)|level-(2[1-9]|[3-9]\d|1[01]\d|120))$/;
    expect(liste('plus').filter((id) => !band2.test(id))).toEqual(liste('pur'));
    for (const id of liste('plus')) for (const f of [`illustrationen/plus/${id}.webp`, `tablet/illustrationen/plus/${id}.avif`]) expect(da.has(f), f).toBe(true);
    for (const f of readdirSync(`${PUB}/illustrationen/plus/wand`)) for (const d of ['', 'tablet/']) expect(da.has(`${d}illustrationen/plus/wand/${f}`), d + f).toBe(true);
  });
  it('`mix` hat genau einen Film, bis zum eigenen den aus `pur`', () => {
    const filme = ['film/mix/vorspann.mp4', 'film/pur/vorspann.mp4', 'film/plus/vorspann.mp4'];
    expect(filme.filter((f) => !ueberfluessig('mix', f, () => true))).toEqual(['film/mix/vorspann.mp4']);
    expect(filme.slice(1).filter((f) => !ueberfluessig('mix', f, () => false))).toEqual(['film/pur/vorspann.mp4']);
  });
  it('`pur` hat nichts aus `plus` und nicht den Film von `mix`', () => {
    expect([...bleibt('pur')].filter((f) => /(^|\/)(plus|mix)\//.test(f))).toEqual([]);
    expect(ueberfluessig('pur', 'film/mix/vorspann.mp4', () => true)).toBe(true);
  });
});
