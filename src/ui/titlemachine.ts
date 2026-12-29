import type { LevelDef, Placement } from '../sim/index.ts';

const p = (part: string, x: number, z: number, yaw = 0, extra: Partial<Placement> = {}): Placement =>
  ({ id: `${part}-${x}-${z}`, part, x, y: 0, z, yaw, ...extra });

/** Machine behind the title before the player has solved anything. Runs in a loop. */
export const TITLE_MACHINE: LevelDef = {
  n: 0, world: 'werkstatt', title: 'Titel', goalText: '', story: '', goal: [{ part: 'glocke', state: 'done' }],
  fixed: [
    { id: 'rampe', part: 'rampe', x: -0.45, y: 0, z: -0.35, yaw: 0, params: { groesse: 'gross' } },
    { id: 'kugel', part: 'stahlkugel', x: -0.6, y: 0.2, z: -0.35, yaw: 0 },
    p('domino', -0.05, -0.35), p('domino', 0, -0.35), p('domino', 0.05, -0.35), p('domino', 0.1, -0.35), p('domino', 0.15, -0.35), p('domino', 0.2, -0.35),
    p('domino', 0.25, -0.35), p('domino', 0.3, -0.3, 315), p('domino', 0.35, -0.25, 315), p('domino', 0.35, -0.2, 270), p('domino', 0.35, -0.15, 270),
    p('domino', 0.35, -0.1, 270), p('domino', 0.35, -0.05, 270), p('domino', 0.3, 0, 225), p('domino', 0.25, 0.05, 225),
    p('domino', 0.2, 0.05, 180), p('domino', 0.15, 0.05, 180), p('domino', 0.1, 0.05, 180), p('domino', 0.05, 0.05, 180), p('domino', 0, 0.05, 180),
    p('domino', -0.05, 0.05, 180), { id: 'glocke', part: 'glocke', x: -0.15, y: 0, z: 0.05, yaw: 0 },
  ],
  inventory: [], solution: [], hints: ['', '', ''], parParts: 0,
  camera: { target: [0, 0.1, -0.1], azimuth: 24, polar: 66, distance: 1.9 },
};
