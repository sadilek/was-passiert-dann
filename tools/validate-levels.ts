/**
 * Proves the levels. Usage:
 *   npm run levels                      all levels, full report
 *   npm run levels -- 3 4               only these levels
 *   npm run levels -- 3 --cheese 500    plus N random configurations looking for unintended solutions
 *   npm run levels -- 3 --nahe 1000     plus N configurations with the parts at their most obvious places (tools/nahe.ts)
 *   npm run levels -- 3 --einzeln       plus every ball on its own at every place (tools/einzeln.ts), some minutes per level;
 *                                       with --gruendlich also into the solution with one part missing, half an hour
 *   npm run levels -- 3 --knapp 8000    plus every part of the solution missing while another one stands elsewhere (tools/knapp.ts)
 *   npm run levels -- 3 --trace         event log of the reference solution
 *   npm run levels -- 3 --stand         only the state of the level: a proof counts as long as it names the same one
 */
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { LEVELS } from '../src/levels/index.ts';
import {
  AREA, checkPlacement, getPart, GRID, initPhysics, restHeights, runLevel, snap, withIds,
} from '../src/sim/index.ts';
import type { LevelDef, Placement } from '../src/sim/index.ts';
import { einzeln } from './einzeln.ts';
import { knapp } from './knapp.ts';
import { nahe } from './nahe.ts';

const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(name);
  return i < 0 ? undefined : (args[i + 1] ?? '');
};
const optVals = new Set([opt('--cheese'), opt('--nahe'), opt('--knapp')].filter(Boolean));
const nums = args.filter((a) => /^\d+$/.test(a) && !optVals.has(a)).map(Number);
const cheese = Number(opt('--cheese') ?? 0);
const close = Number(opt('--nahe') ?? 0);
const tight = Number(opt('--knapp') ?? 0);
const single = args.includes('--einzeln');
const trace = args.includes('--trace');

/** Changes with everything that decides about the proof, not with texts, camera or the order of the file. */
const stand = (l: LevelDef, run: string) => createHash('sha1')
  .update(JSON.stringify([l.goal, l.fixed, l.inventory, l.solution, l.area, l.timeout, run])).digest('hex').slice(0, 6);

const same = (a: Record<string, unknown> = {}, b: Record<string, unknown> = {}) =>
  Object.entries(a).every(([k, v]) => b[k] === v);

function inventoryProblems(l: LevelDef): string[] {
  const left = l.inventory.map((i) => ({ ...i }));
  const out: string[] = [];
  for (const s of l.solution) {
    const slot = left.find((i) => i.part === s.part && i.count > 0 && same(i.params, s.params));
    if (slot) slot.count--;
    else out.push(`Lösung nutzt ${s.part}, das nicht (mehr) im Inventar ist`);
  }
  return out;
}

/** Deterministic PRNG so that cheese runs are reproducible. */
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

function randomConfig(l: LevelDef, rand: () => number): Placement[] {
  const area = l.area ?? AREA;
  const placed: Placement[] = [];
  const items = l.inventory.flatMap((i) => Array.from({ length: i.count }, () => i));
  for (const it of items) {
    if (rand() < 0.35) continue;
    const def = getPart(it.part);
    for (let tries = 0; tries < 40; tries++) {
      const x = snap((rand() * 2 - 1) * area.hx);
      const z = snap((rand() * 2 - 1) * area.hz);
      const height = rand();
      const lift = def.floating ? Math.floor(rand() * 9) * GRID : 0;
      const params = { ...it.params };
      for (const s of def.paramSpecs ?? []) if (!(s.key in params)) params[s.key] = s.values[Math.floor(rand() * s.values.length)]!.value;
      const yaw = Math.floor((rand() * 360) / def.yawStep) * def.yawStep;
      const hs = restHeights({ part: it.part, x, z, yaw, params }, [...l.fixed, ...placed]);
      if (!hs.length) continue;
      const y = snap(hs[Math.floor(height * hs.length)]! + lift);
      const p: Placement = { id: `c${placed.length}`, part: it.part, x, y, z, yaw, params };
      if (checkPlacement(p, [...l.fixed, ...placed], area).length === 0) {
        placed.push(p);
        break;
      }
    }
  }
  return placed;
}

await initPhysics();
let failed = false;
for (const l of LEVELS.filter((x) => nums.length === 0 || nums.includes(x.n))) {
  const errors: string[] = [];
  const warnings: string[] = [];
  const area = l.area ?? AREA;
  const sol = withIds(l.solution);
  const ids = new Set(l.fixed.map((f) => f.id));
  if (ids.size !== l.fixed.length) errors.push('doppelte ids in fixed');
  for (const g of l.goal) if (!ids.has(g.part)) errors.push(`Ziel verweist auf unbekanntes Teil ${g.part}`);
  errors.push(...inventoryProblems(l));
  if (l.hints.length !== 3) errors.push('genau 3 Tipps nötig');
  sol.forEach((p, i) => {
    const pr = checkPlacement(p, [...l.fixed, ...sol.filter((_, j) => j !== i)], area);
    if (pr.length) errors.push(`Lösungsteil ${i + 1} (${p.part} @ ${p.x}/${p.y}/${p.z}): ${pr.join(', ')}`);
  });
  if (l.parParts < 1 || l.parParts > sol.length) errors.push(`parParts=${l.parParts} passt nicht zur Lösung mit ${sol.length} Teilen`);

  const t0 = performance.now();
  const main = runLevel(l, sol, { keepEvents: trace });
  const ms = performance.now() - t0;
  const state = stand(l, String(main.hash));
  if (args.includes('--stand')) {
    console.log(`Level ${String(l.n).padStart(2)} Stand ${state}`);
    continue;
  }
  if (trace) for (const e of main.events) console.log(`${(e.tick / 240).toFixed(2)}s ${e.type.padEnd(9)} ${e.part} v=${e.strength.toFixed(2)} ${JSON.stringify(e.data ?? '')}`);
  if (!main.solved) errors.push('Referenzlösung erreicht das Ziel nicht');
  if (runLevel(l, withIds([...l.solution].reverse())).hash !== main.hash) errors.push('nicht deterministisch');
  if (runLevel(l, []).solved) errors.push('löst sich ohne jedes Bauteil');

  // Every part must matter, otherwise the level is easier than advertised.
  // A part that only carries another one matters as well: without it the rest could not be built.
  const spare = sol.filter((_, i) => {
    const rest = sol.filter((_, j) => j !== i);
    return rest.every((p) => checkPlacement(p, [...l.fixed, ...rest.filter((q) => q !== p)], l.area).length === 0) && runLevel(l, rest).solved;
  }).map((p) => p.part);
  if (spare.length) warnings.push(`überflüssige Teile in der Lösung: ${spare.join(', ')}`);

  // Forgiveness: how many one-cell nudges of a single part still work?
  let ok = 0;
  let total = 0;
  for (let i = 0; i < sol.length; i++) {
    for (const [dx, dz] of [[GRID, 0], [-GRID, 0], [0, GRID], [0, -GRID]] as const) {
      const moved = sol.map((p, j) => (j === i ? { ...p, x: snap(p.x + dx), z: snap(p.z + dz) } : p));
      if (checkPlacement(moved[i]!, [...l.fixed, ...moved.filter((_, j) => j !== i)], area).length) continue;
      total++;
      if (runLevel(l, moved).solved) ok++;
    }
  }
  if (total > 0 && ok / total < 0.15) warnings.push(`sehr pingelig: nur ${ok}/${total} Nachbarpositionen funktionieren`);

  let cheesy = 0;
  const examples: string[] = [];
  const rand = rng(l.n * 7919);
  for (let i = 0; i < cheese; i++) {
    const c = randomConfig(l, rand);
    if (runLevel(l, c).solved) {
      cheesy++;
      if (examples.length < 3) examples.push(JSON.stringify(c.map(({ part, x, y, z, yaw, params }) => ({ part, x, y, z, yaw, params }))));
    }
  }
  const obvious = close ? nahe(l, close, rng(l.n * 104729), Math.min(l.timeout ?? 30, main.time * 1.5 + 2)) : undefined;
  const alone = single ? einzeln(l, main.time * 1.2 + 1, args.includes('--gruendlich')) : undefined;
  const missing = tight ? knapp(l, tight, Math.min(l.timeout ?? 30, main.time * 1.3 + 1.5), rng(l.n * 15485863)) : undefined;
  if (errors.length) failed = true;
  console.log(
    `${errors.length ? '✗' : '✓'} Level ${String(l.n).padStart(2)} „${l.title}“  Stand ${state}, ${main.time.toFixed(1)} s, ${sol.length} Teile, ` +
      `Toleranz ${ok}/${total}, ${ms.toFixed(0)} ms${cheese ? `, Zufallstreffer ${cheesy}/${cheese}` : ''}${obvious ? `, naheliegend ${obvious.treffer.reduce((n, t) => n + t.zahl, 0)}/${obvious.laeufe} anders als die Lösung` : ''}${alone ? `, einzelne Kugeln ${alone.funde.filter((f) => f.loch).length} Löcher in ${alone.laeufe} Läufen` : ''}${missing ? `, ein Teil weniger ${missing.funde.length} Löcher in ${missing.laeufe} von ${missing.moeglich} Plätzen` : ''}`,
  );
  for (const e of errors) console.log(`    FEHLER  ${e}`);
  for (const w of warnings) console.log(`    Hinweis ${w}`);
  for (const x of examples) console.log(`    Zufall  ${x}`);
  for (const t of obvious?.treffer.slice(0, 12) ?? []) console.log(`    Nah     ${t.zahl}× ${t.art} (${t.teile} statt ${sol.length} Teile)\n              ${t.beispiel}`);
  for (const f of missing?.funde ?? []) console.log(`    LOCH    ohne ${f.ohne}, ${f.versetzt} versetzt: ${f.zahl}×\n              ${f.beispiel}`);
  for (const f of alone?.funde ?? []) console.log(`    Einzeln ${f.kugel} allein → ${f.ziele}: ${f.plaetze} ${f.plaetze === 1 ? 'Platz' : 'Plätze'} um ${f.beispiel}${f.wieLoesung ? ' (wie die Lösung)' : ''}${f.loch ? `\n              LOCH ${f.loch}` : ''}`);
}
process.exit(failed ? 1 : 0);
