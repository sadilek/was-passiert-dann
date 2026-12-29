import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea (from Lisp: take the first one, then do the same with the rest): every ball that arrives rings the bell and so calls the next one.
 * The belt only moves while the trumpet hears something, one stroke is one step. Without the bell as a backboard the first ball
 * comes back from the cushion and drops into the basket without a sound, and all the others wait forever. The cushions leave room for
 * the bell in the middle row only, and the balls are fast enough to ring it anywhere in that row and still bounce back into the basket.
 */
export const level63: LevelDef = {
  n: 63, world: 'sternwarte', title: 'Der Nächste, bitte',
  goalText: 'Bring drei Stahlkugeln in den Korb.',
  story: 'Beim Zahnarzt läutet eine Glocke, sobald einer fertig ist. Dann kommt der Nächste dran. Ich war zum Glück nur die Erste.',
  goal: [{ part: 'korb', state: 'done' }],
  fixed: [
    { id: 'band', part: 'foerderband', x: -0.95, y: 0.45, z: 0, yaw: 0, params: { channel: 'gelb', dauer: false } },
    { id: 'bahn1', part: 'schiene', x: -0.55, y: 0.5, z: 0, yaw: 0 },
    { id: 'bahn2', part: 'schiene', x: -0.25, y: 0.45, z: 0, yaw: 0 },
    { id: 'bahn3', part: 'schiene', x: 0.05, y: 0.4, z: 0, yaw: 0 },
    { id: 'kugel1', part: 'stahlkugel', x: -0.6, y: 0.55, z: 0, yaw: 0 },
    { id: 'kugel2', part: 'stahlkugel', x: -0.8, y: 0.55, z: 0, yaw: 0 },
    { id: 'kugel3', part: 'stahlkugel', x: -0.95, y: 0.55, z: 0, yaw: 0 },
    { id: 'kugel4', part: 'stahlkugel', x: -1.1, y: 0.55, z: 0, yaw: 0 },
    { id: 'korb', part: 'korb', x: 0.3, y: 0, z: 0, yaw: 0, params: { anzahl: 3 } },
    { id: 'podest', part: 'podest', x: 0.6, y: 0, z: 0, yaw: 0, params: { hoehe: 0.2 } },
    { id: 'bande1', part: 'bande', x: 0.6, y: 0.2, z: -0.1, yaw: 90 },
    { id: 'bande2', part: 'bande', x: 0.6, y: 0.2, z: 0.1, yaw: 90 },
    { id: 'bande3', part: 'bande', x: 0.8, y: 0.2, z: 0, yaw: 0 },
  ],
  inventory: [{ part: 'glocke', count: 1 }, { part: 'hoerrohr', count: 1, params: { channel: 'gelb', weite: 0.6 } }],
  solution: [
    { part: 'glocke', x: 0.45, y: 0.2, z: 0, yaw: 0 },
    { part: 'hoerrohr', x: 0.6, y: 0, z: 0.3, yaw: 270, params: { channel: 'gelb', weite: 0.6 } },
  ],
  hints: [
    'Das Förderband fährt nur, solange das Hörrohr etwas hört. Die erste Stahlkugel rollt los, und danach ist es still. Wer macht Krach, wenn sie ankommt?',
    'Die Stahlkugel muss gegen die Glocke prallen und trotzdem in den Korb fallen. Jeder Glockenschlag ruft dann die Nächste. Das Hörrohr braucht die Glocke in seiner Nähe.',
    'Die Glocke kommt auf das Podest hinter dem Korb, ganz an die Kante zum Korb. Das Hörrohr steht auf dem Tisch, vorn neben dem Podest.',
  ],
  parParts: 2,
  camera: { target: [-0.1, 0.25, 0], azimuth: 12, polar: 58, distance: 2.4 },
  timeout: 18,
};
