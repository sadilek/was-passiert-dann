import type { LevelDef } from '../sim/types.ts';

/** A tower of cabinets, 1 m high: the start shelf at the back. */
const tower = (id: string, x: number) => [0.4, 0.4, 0.2].map((hoehe, i) => (
  { id: `${id}${i + 1}`, part: 'podest', x, y: i * 0.4, z: -0.45, yaw: 0, params: { hoehe } }));

/**
 * Idea: height is a supply. The funnel turns the roll of both marbles into the same straight fall, and every hop spends a
 * little of it. Each failed run shows where the next trampoline belongs.
 * Trap: the steepest trampoline throws far but flat, into the first cabinet. The gentle one clears it. And only the first
 * one is tilted: the marble keeps its way, another tilt costs height.
 */
export const level07: LevelDef = {
  n: 7, world: 'dachboden', title: 'Hoch hinaus',
  goalText: 'Bring beide Murmeln über die Podeste in den Korb.',
  story: 'Zwei Kommoden von Tante Hedwig. Vererbt, nie gewollt, immer im Weg. Die Murmeln sollen es einmal besser haben als meine Schienbeine.',
  goal: [{ part: 'korb', state: 'done' }],
  fixed: [
    { id: 'anstoss', part: 'murmel', x: 0.9, y: 1.05, z: -0.45, yaw: 0 },
    { id: 'anlauf', part: 'schiene', x: 0.8, y: 1, z: -0.45, yaw: 180 },
    ...tower('turmA', 0.2), ...tower('turmB', 0.5),
    { id: 'reihe', part: 'dominoreihe', x: 0.35, y: 1, z: -0.45, yaw: 180 },
    { id: 'murmel1', part: 'murmel', x: 0.15, y: 1, z: -0.45, yaw: 0 },
    { id: 'hinten1', part: 'schiene', x: -0.1, y: 0.95, z: -0.45, yaw: 180 },
    { id: 'hinten2', part: 'schiene', x: -0.4, y: 0.9, z: -0.45, yaw: 180 },
    { id: 'hinten3', part: 'schiene', x: -0.7, y: 0.85, z: -0.45, yaw: 180 },
    { id: 'hinten4', part: 'kurve', x: -1, y: 0.8, z: -0.45, yaw: 180, params: { richtung: 'links' } },
    { id: 'murmel2', part: 'murmel', x: 0.2, y: 1.05, z: 0.35, yaw: 0 },
    { id: 'vorn0', part: 'schiene', x: 0.2, y: 1, z: 0.35, yaw: 180 },
    { id: 'vorn1', part: 'schiene', x: -0.1, y: 0.95, z: 0.35, yaw: 180 },
    { id: 'vorn2', part: 'schiene', x: -0.4, y: 0.9, z: 0.35, yaw: 180 },
    { id: 'vorn3', part: 'schiene', x: -0.7, y: 0.85, z: 0.35, yaw: 180 },
    { id: 'vorn4', part: 'kurve', x: -1, y: 0.8, z: 0.35, yaw: 180, params: { richtung: 'rechts' } },
    { id: 'trichter', part: 'trichter', x: -1, y: 0.55, z: -0.05, yaw: 0 },
    { id: 'kommode1', part: 'podest', x: -0.6, y: 0, z: -0.05, yaw: 0, params: { hoehe: 0.3 } },
    { id: 'kommode2', part: 'podest', x: 0.1, y: 0, z: -0.05, yaw: 0, params: { hoehe: 0.2 } },
    { id: 'korb', part: 'korb', x: 1, y: 0, z: -0.05, yaw: 0, params: { anzahl: 2 } },
  ],
  inventory: [{ part: 'trampolin', count: 3 }],
  solution: [
    { part: 'trampolin', x: -1, y: 0, z: -0.05, yaw: 0, params: { neigung: 15 } },
    { part: 'trampolin', x: -0.25, y: 0, z: -0.05, yaw: 0, params: { neigung: 0 } },
    { part: 'trampolin', x: 0.45, y: 0, z: -0.05, yaw: 0, params: { neigung: 0 } },
  ],
  hints: [
    'Der Trichter lässt beide Murmeln an derselben Stelle fallen. Stell dort ein Trampolin hin und schau, was die Neigung mit dem Sprung macht.',
    'Steil geneigt wirft ein Trampolin weit, aber flach. Sanft geneigt wirft es höher. Und wo die Murmel landet, gehört das nächste hin.',
    'Das erste Trampolin steht genau unter dem Trichter, mit 15 Grad. Die beiden anderen bleiben eben: eins mitten zwischen den Podesten, eins ein Stück rechts vom zweiten.',
  ],
  parParts: 3, timeout: 12,
  camera: { target: [0, 0.4, 0], azimuth: 10, polar: 62, distance: 2.8 },
};
