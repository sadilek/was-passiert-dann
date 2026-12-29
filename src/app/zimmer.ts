import type { LevelDef, WorldId } from '../sim/types.ts';

/** The rooms in the order in which the player gets to them. */
export const ZIMMER: WorldId[] = ['werkstatt', 'dachboden', 'kueche', 'labor', 'sternwarte'];
/** Last level of the first notebook, and levels in each stage of the second one (docs/BAND2.md). */
const BAND1 = 20, JE_ETAPPE = 10;

/**
 * What is loaded together: first the rooms, then the stages of the second notebook. A stage is played in one of the rooms
 * and brings only what is new: drawings, sentences, a part or two, the shaders of these.
 */
export type Stufe = WorldId | `etappe-${string}`;
export const etappe = (i: number): Stufe => `etappe-${String(i).padStart(2, '0')}`;
/** 1 … 10, or 0 for a room. */
export const etappeVon = (s: Stufe): number => (s.startsWith('etappe-') ? Number(s.slice(7)) : 0);
/** Stage of a level, 0 for the first notebook. */
export const etappeMit = (level: number): number => (level > BAND1 ? Math.ceil((level - BAND1) / JE_ETAPPE) : 0);

/**
 * Drawings whose names do not say where they are seen: the pictures on the walls (`extras.bild` in the room files) and
 * those of the letters, which come at the end of a room. Without them a room would hang the blurred stand-ins of its file.
 */
const BILDER: Record<WorldId, string[]> = {
  werkstatt: ['getriebe', 'katapult', 'murmelwerk', 'rakete', 'haende'],
  dachboden: ['fluegel', 'weltkarte', 'handschuhe'],
  kueche: ['eieruhr', 'kalender', 'tafel', 'ruecken'],
  labor: ['lehrtafel', 'schaltplan', 'raum-sternwarte'],
  sternwarte: ['mondkarte', 'raketenplan', 'sternkarte'],
};

/**
 * Says for every file which room or stage needs it first. Whoever has all files of the workshop can play level 1;
 * everything that belongs nowhere in particular comes with the workshop if it is needed at the start, otherwise with the
 * last room. Nothing that only the second notebook needs may end up in a room: the first start would grow with it
 * (tests/zimmer.test.ts).
 *
 * @param levels those of the first notebook (more do no harm)
 * @param neu part → stage that brings it along, `PartDef.etappe`
 */
export function stufeVon(levels: Pick<LevelDef, 'n' | 'world' | 'fixed' | 'solution' | 'inventory'>[], neu: ReadonlyMap<string, number>): (pfad: string) => Stufe {
  const teile = new Map<string, Stufe>([...neu].map(([id, i]) => [id, etappe(i)])), blatt = new Map<number, WorldId>();
  for (const w of ZIMMER) for (const l of levels.filter((x) => x.world === w && x.n <= BAND1)) {
    blatt.set(l.n, w);
    // Rows and curves are made of the stones in domino.glb (render/views/domino.ts).
    for (const p of [...l.fixed, ...l.solution, ...l.inventory]) for (const t of /^domino(reihe|kurve)$/.test(p.part) ? [p.part, 'domino'] : [p.part]) if (!teile.has(t)) teile.set(t, w);
  }
  return (pfad) => {
    const name = pfad.slice(pfad.lastIndexOf('/') + 1).replace(/\.\w+$/, '');
    // podest_20.glb, kerze_brennt-true.webp
    const teil = () => teile.get(name) ?? teile.get(name.split('_')[0]!);
    // etappe-03.avif, post-03.webm, shader/etappe-03.json, etappe-03.pak, musik/reise-03-bau.pak
    const e = /(?:etappe|post|reise)-(\d+)/.exec(pfad)?.[1] ?? (/\/(band-2|noch-\w+|einband-\d)\./.test(pfad) ? 1 : 0);
    if (Number(e)) return etappe(Number(e));
    const n = Number((/(?:level|brief)-(\d+)/.exec(pfad) ?? [])[1] ?? 0);
    if (n > BAND1) return etappe(etappeMit(n));
    const b = pfad.includes('illustrationen/') && ZIMMER.find((z) => BILDER[z].includes(name));
    if (b) return b;
    // envs/labor/…, musik/labor-bau.pak, erfolg-labor.pak, raum-labor.avif, shader/labor.json
    const w = ZIMMER.find((z) => pfad.includes(z));
    if (w) return w;
    if (/(models|icons)\//.test(pfad)) return teil() ?? 'werkstatt';
    // Adele reads them with the part, and the first steps in level 1.
    const satz = /stimme\/teil-(\w+)/.exec(pfad);
    if (satz) return teile.get(satz[1]!) ?? 'sternwarte';
    if (/stimme\/(erste|ruhe|geschafft)-/.test(pfad)) return 'werkstatt';
    if (n) return blatt.get(n) ?? 'sternwarte';
    return /abspann|stimme\/(?!index)|illustrationen\/(?!.*(titel|index))/.test(pfad) ? 'sternwarte' : 'werkstatt';
  };
}

/**
 * In which order everything is loaded and prepared. The workshop always comes first, because it brings what every room needs.
 * Whoever is already in the second notebook gets the stage they are at and its room next, then the rest.
 *
 * @param level the level the player will play next
 * @param levels all that have been delivered
 */
export function reihenfolge(level: number, levels: Pick<LevelDef, 'n' | 'world'>[]): Stufe[] {
  const welt = new Map(levels.filter((l) => l.n > BAND1).map((l) => [etappeMit(l.n), l.world]));
  const post = [...welt.keys()].sort((a, b) => a - b), i = etappeMit(level), raum = welt.get(i);
  const vorn: Stufe[] = raum ? ['werkstatt', raum, ...post.filter((k) => k === i || k === i + 1).map(etappe)] : [];
  return [...new Set<Stufe>([...vorn, ...ZIMMER, ...post.filter((k) => k > i).map(etappe), ...post.map(etappe)])];
}
