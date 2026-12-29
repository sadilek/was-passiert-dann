/**
 * How much memory do the decoded effects take, table by table? Works out what src/audio/stock.ts keeps for the solved table
 * of every level (and for every part of the second volume alone), in the edition that ships. Room, reverb, music and voice
 * are not in it: they do not depend on the table.
 *
 *   npx tsx pipeline/audio/speicher.ts            the delivered levels
 *   WPD_ENTWURF=1 npx tsx pipeline/audio/speicher.ts   with the drafts
 */
import { existsSync, readFileSync } from 'node:fs';
import type { KlangMeta } from '../../src/audio/bank.ts';
import { always, neededBy } from '../../src/audio/stock.ts';
import { LEVELS } from '../../src/levels/index.ts';
import { allParts, initPhysics, SimWorld } from '../../src/sim/index.ts';
import type { Placement } from '../../src/sim/index.ts';

/** Seconds that loops have in front and behind, as in build.py. */
const LOOP_MARGIN = 0.08;
const RATE = { tablet: 32000, rechner: 48000 };
const shelves = ['plus', 'pur'].filter((e) => existsSync(`public/audio/${e}/klang.json`)).map((e) => ({
  dir: `public/audio/${e}/`, meta: JSON.parse(readFileSync(`public/audio/${e}/klang.json`, 'utf8')) as KlangMeta,
}));
const packs = new Map<string, Buffer>();
const read = (f: string): Buffer => packs.get(f) ?? packs.set(f, readFileSync(f)).get(f)!;

/** Seconds of all variants of a sound; stereo counts twice. */
const seconds = new Map<string, number>();
for (const n of Object.keys(shelves.at(-1)!.meta.sounds)) {
  const { dir, meta } = shelves.find((s) => n in s.meta.sounds)!;
  const s = meta.sounds[n]!;
  const data = read(dir + s.f);
  seconds.set(n, s.v.reduce((sum, [at, bytes, sec]) => {
    const head = data.subarray(at, at + bytes);
    const channels = head[head.indexOf('OpusHead') + 9]!;
    return sum + channels * (sec + (s.loop ? 2 * LOOP_MARGIN : 0));
  }, 0));
}
const names = [...seconds.keys()].filter((n) => /^(effekte|etappe-\d\d)\.pak$/.test(shelves.at(-1)!.meta.sounds[n]!.f));
const mb = (list: string[], device: keyof typeof RATE) => (list.reduce((s, n) => s + seconds.get(n)!, 0) * RATE[device] * 4) / 1e6;
const both = (list: string[]) => `${mb(list, 'tablet').toFixed(1).padStart(5)} MB Tablet ${mb(list, 'rechner').toFixed(1).padStart(5)} MB Rechner`;
const table = (what: Placement[]) => {
  const w = new SimWorld(what);
  const need = neededBy(w, names);
  w.free();
  return need;
};

await initPhysics();
const pinned = names.filter(always);
console.log(`alle auf einmal, wie früher   ${both(names.filter((n) => !/^(hall|feder)_/.test(n)))}`);
console.log(`immer da (${pinned.length})                 ${both(pinned)}`);
const rows = LEVELS.map((l) => {
  const need = table([...l.fixed, ...l.solution.map((p, i) => ({ ...p, id: `loesung-${i}` }))]);
  return { n: l.n, need, mb: mb([...pinned, ...need], 'tablet') };
});
for (const r of rows) console.log(`Level ${String(r.n).padStart(3)} (${String(r.need.length).padStart(2)} dazu)          ${both([...pinned, ...r.need])}`);
rows.sort((a, b) => a.mb - b.mb);
console.log(`Mitte ${rows[rows.length >> 1]!.mb.toFixed(1)} MB, größtes Level ${rows.at(-1)!.n}: ${rows.at(-1)!.mb.toFixed(1)} MB (Tablet)`);
console.log('\nBand 2, nur die eigenen Klänge des Teils:');
for (const def of allParts().filter((p) => p.etappe).sort((a, b) => a.etappe! - b.etappe!)) {
  const own = table([{ id: 'x', part: def.id, x: 0, y: 0, z: 0, yaw: 0 }]).filter((n) => /^etappe/.test(shelves.at(-1)!.meta.sounds[n]!.f));
  console.log(`Etappe ${def.etappe} ${def.id.padEnd(12)} ${own.length} Klänge  ${(mb(own, 'tablet')).toFixed(2)} MB Tablet  ${mb(own, 'rechner').toFixed(2)} MB Rechner`);
}
const planned = names.filter((n) => /^etappe/.test(shelves.at(-1)!.meta.sounds[n]!.f));
console.log(`alle neuen zusammen (nie gleichzeitig)  ${both(planned)}`);
