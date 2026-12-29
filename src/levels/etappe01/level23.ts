import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: one ball more in the queue, and everything behind it changes sides. Steel, glass and steel ride towards the points on
 * a belt; both steel balls would go to the same giant. A marble between them sends the second one to the other giant.
 * Trap: a marble in front of the first or behind the last steel ball changes nothing that matters.
 */
export const level23: LevelDef = {
  n: 23, world: 'werkstatt', title: 'Dazwischen',
  goalText: 'Schalte die Lampe und das Grammophon ein.',
  story: 'Am Hafen zählte ein Mann Säcke, einen nach links, einen nach rechts. Dann hat er geniest, und von da an kam alles auf die andere Seite.',
  goal: [{ part: 'lampe', state: 'done' }, { part: 'grammophon', state: 'done' }],
  fixed: [
    { id: 'band1', part: 'foerderband', x: 0.4, y: 0.05, z: 0, yaw: 180, params: { dauer: true, channel: 'gelb' } },
    { id: 'band2', part: 'foerderband', x: 0.9, y: 0.05, z: 0, yaw: 180, params: { dauer: true, channel: 'gelb' } },
    { id: 'stahl1', part: 'stahlkugel', x: 0.35, y: 0.15, z: 0, yaw: 0 },
    { id: 'glas1', part: 'murmel', x: 0.55, y: 0.15, z: 0, yaw: 0 },
    { id: 'stahl2', part: 'stahlkugel', x: 0.95, y: 0.15, z: 0, yaw: 0 },
    { id: 'weiche', part: 'weiche', x: 0, y: 0.1, z: 0, yaw: 180, params: { start: 'links' } },
    { id: 'rieseV', part: 'dominoriese', x: 0, y: 0, z: 0.3, yaw: 270 }, { id: 'rieseH', part: 'dominoriese', x: 0, y: 0, z: -0.3, yaw: 90 },
    { id: 'schalterV', part: 'schalter', x: 0, y: 0, z: 0.55, yaw: 270, params: { channel: 'rot' } },
    { id: 'schalterH', part: 'schalter', x: 0, y: 0, z: -0.55, yaw: 90, params: { channel: 'blau' } },
    { id: 'lampe', part: 'lampe', x: -0.6, y: 0, z: 0.35, yaw: 0, params: { channel: 'rot' } },
    { id: 'grammophon', part: 'grammophon', x: -0.6, y: 0, z: -0.3, yaw: 0, params: { channel: 'blau' } },
  ],
  inventory: [{ part: 'murmel', count: 2 }],
  solution: [{ part: 'murmel', x: 0.75, y: 0.15, z: 0, yaw: 0 }],
  hints: [
    'Beide Stahlkugeln werfen denselben Riesendomino um. Zähl mit, welche Kugel die Weiche wohin schickt.',
    'Kommt eine Kugel mehr in die Reihe, landen alle dahinter auf der anderen Seite.',
    'Leg eine Murmel auf das Förderband, zwischen die erste und die letzte Stahlkugel. Die zweite Murmel brauchst du nicht.',
  ],
  parParts: 1, timeout: 14,
  camera: { target: [0.1, 0.05, 0], azimuth: 335, polar: 46, distance: 2 },
};
