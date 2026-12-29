import type { LevelDef } from '../../sim/types.ts';

/** One tread of the stairs: podiums side by side. */
const tread = (id: string, z: number, hoehe: number, xs: number[]) =>
  xs.map((x, i) => ({ id: `${id}${i + 1}`, part: 'podest', x, y: 0, z, yaw: 0, params: { hoehe } }));

/**
 * Idea: a fuse cannot climb, a candle can. It catches fire at its foot and hands it on at its wick, one step higher.
 * Trap: laying fuse against fuse up the stairs; the spark dies at the first step.
 */
export const level46: LevelDef = {
  n: 46, world: 'kueche', title: 'Die Feuertreppe',
  goalText: 'Lass die Rakete steigen.',
  story: 'Lissabon besteht aus Treppen. Eine Zündschnur bleibt vor der ersten Stufe liegen, genau wie mein Koffer. Von einer Kerze hätte ich das auch gedacht, aber sie ist größer, als sie aussieht.',
  goal: [{ part: 'rakete', state: 'done' }],
  fixed: [
    // Front, right to left: the ball nudges the clockwork car, the car strikes the match
    { id: 'rampe', part: 'rampe', x: 1, y: 0, z: 0.5, yaw: 180, params: { groesse: 'klein' } },
    { id: 'kugel', part: 'stahlkugel', x: 1.1, y: 0.1, z: 0.5, yaw: 0 },
    { id: 'auto', part: 'aufziehauto', x: 0.7, y: 0, z: 0.5, yaw: 180 },
    { id: 'zuender', part: 'streichholz', x: -0.9, y: 0, z: 0.5, yaw: 90 },
    { id: 'kurve1', part: 'zuendschnurkurve', x: -0.9, y: 0, z: 0.25, yaw: 90, params: { richtung: 'rechts' } },
    { id: 'schnur1', part: 'zuendschnur', x: -0.55, y: 0, z: 0.25, yaw: 0 },
    { id: 'schnur2', part: 'zuendschnur', x: -0.25, y: 0, z: 0.25, yaw: 0 },
    // The stairs, one step per row
    ...tread('unten', 0, 0.1, [-0.3, 0, 0.3]),
    ...tread('mitte', -0.2, 0.2, [-0.3, 0, 0.3]),
    ...tread('oben', -0.4, 0.3, [-0.3, 0]),
    // First step: to the right. Second step: back to the left, its straight piece is missing. A candle bridges 0.2 at
    // most, so the two curves end 0.3 apart; at 0.15 three candles did without the fuse.
    { id: 'schnur3', part: 'zuendschnur', x: 0, y: 0.1, z: 0.1, yaw: 0 },
    { id: 'kurve2', part: 'zuendschnurkurve', x: 0.3, y: 0.1, z: 0.1, yaw: 0, params: { richtung: 'links' } },
    { id: 'kurve3', part: 'zuendschnurkurve', x: -0.15, y: 0.2, z: -0.1, yaw: 180, params: { richtung: 'rechts' } },
    { id: 'rakete', part: 'rakete', x: -0.25, y: 0.3, z: -0.4, yaw: 90 },
  ],
  inventory: [{ part: 'kerze', count: 3, params: { an: false } }, { part: 'zuendschnur', count: 3 }],
  solution: [
    { part: 'kerze', x: -0.1, y: 0, z: 0.15, yaw: 0, params: { an: false } },
    { part: 'kerze', x: 0.25, y: 0.1, z: -0.05, yaw: 0, params: { an: false } },
    { part: 'zuendschnur', x: 0.15, y: 0.2, z: -0.1, yaw: 0 },
    { part: 'kerze', x: -0.25, y: 0.2, z: -0.25, yaw: 0, params: { an: false } },
  ],
  hints: [
    'Eine Zündschnur klettert nicht. Das Feuer braucht etwas, das unten anfängt und oben weiterbrennt.',
    'Eine Kerze fängt am Fuß Feuer, und ihre Flamme reicht eine Stufe höher. Vor jeder Stufe braucht es eine.',
    'Die erste Kerze steht auf dem Tisch, zwischen Zündschnur und Treppe. Die zweite steht rechts auf der ersten Stufe, neben dem Ende der Schnur. Die dritte steht links auf der zweiten Stufe, vor der Rakete. Eine gerade Zündschnur liegt vorn an der Kante der zweiten Stufe.',
  ],
  parParts: 4, timeout: 25,
  camera: { target: [0, 0.2, 0.05], azimuth: 8, polar: 55, distance: 2.6 },
};
