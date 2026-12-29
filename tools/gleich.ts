/**
 * Prints a fingerprint of the reference solution and of up to three shifted variants of every level, to compare JavaScript
 * engines: node calculates like Chrome, bun like Safari on the iPad. Both have to print the same.
 *   diff <(WPD_ENTWURF=1 npx tsx tools/gleich.ts) <(WPD_ENTWURF=1 bun run tools/gleich.ts)
 */
import { LEVELS } from '../src/levels/index.ts';
import { checkPlacement, initPhysics, runLevel, snap, withIds } from '../src/sim/index.ts';
await initPhysics();
const nums = process.argv.slice(2).map(Number);
for (const l of LEVELS.filter((x) => !nums.length || nums.includes(x.n))) {
  const sol = withIds(l.solution); const r = runLevel(l, sol); const out = [`${r.solved} ${r.time.toFixed(4)} ${r.hash}`];
  for (let i = 0; i < Math.min(3, sol.length); i++) {
    const m = sol.map((p, j) => (j === i ? { ...p, x: snap(p.x + 0.05) } : p));
    if (checkPlacement(m[i]!, [...l.fixed, ...m.filter((_, j) => j !== i)], l.area).length) continue;
    const q = runLevel(l, m); out.push(`${q.solved} ${q.hash}`);
  }
  console.log(l.n, out.join(' | '));
}
