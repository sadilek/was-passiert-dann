import { beforeAll, describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels/index.ts';
import { initPhysics, runLevel, withIds } from '../src/sim/index.ts';

beforeAll(() => initPhysics());

describe('sim core', () => {
  it('is deterministic and independent of placement order', () => {
    const l = LEVELS[0]!;
    const sol = withIds(l.solution);
    const a = runLevel(l, sol);
    const b = runLevel(l, withIds([...l.solution].reverse()));
    expect(a.solved).toBe(true);
    expect(b.hash).toBe(a.hash);
  });
});
