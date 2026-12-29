import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: a ring line. Two photocells stand back to back, the light cannot pass the first one to reach the second. So it goes the other way
 * round, once around the whole table. The ball changes trains in between: the yellow belt brings it to the green one, and
 * meanwhile another ball rides to the mirror and knocks. Trap: starting the long way round, the green belt runs empty and
 * nobody is left to knock.
 */
export const level59: LevelDef = {
  n: 59, world: 'labor', title: 'Ringlinie',
  goalText: 'Bring eine Kugel in den Korb.',
  story: 'Meine Haltestelle lag gleich hinter der nächsten, aber die Strecke war gesperrt. Also bin ich andersherum gefahren, einmal um ganz Paris. Schöne Stadt.',
  goal: [{ part: 'korb', state: 'done' }],
  fixed: [
    { id: 'laser', part: 'laser', x: 0, y: 0, z: 0.55, yaw: 90, params: { channel: 'rot', dauer: true } },
    { id: 'zelle1', part: 'fotozelle', x: -0.75, y: 0, z: -0.05, yaw: 90, params: { channel: 'gelb', bei: 'licht' } },
    { id: 'zelle2', part: 'fotozelle', x: -0.75, y: 0, z: -0.15, yaw: 270, params: { channel: 'gruen', bei: 'licht' } },
    { id: 'spiegel1', part: 'spiegel', x: 0.75, y: 0, z: 0.3, yaw: 135 },
    { id: 'spiegel2', part: 'spiegel', x: 0.75, y: 0, z: -0.5, yaw: 225 },
    // First stop, yellow: one ball rides to the mirror, the other one changes to the green belt
    { id: 'band1', part: 'foerderband', x: 0, y: 0, z: -0.15, yaw: 270, params: { channel: 'gelb', dauer: false } },
    { id: 'kugel1', part: 'stahlkugel', x: 0, y: 0.1, z: -0.35, yaw: 0 },
    { id: 'band2', part: 'foerderband', x: -0.3, y: 0.2, z: -0.25, yaw: 0, params: { channel: 'gelb', dauer: false } },
    { id: 'kugel2', part: 'stahlkugel', x: -0.35, y: 0.3, z: -0.25, yaw: 0 },
    // Last stop, green
    { id: 'band3', part: 'foerderband', x: 0.2, y: 0.2, z: -0.25, yaw: 0, params: { channel: 'gruen', dauer: false } },
    { id: 'korb', part: 'korb', x: 0.55, y: 0, z: -0.25, yaw: 0, params: { anzahl: 1 } },
  ],
  inventory: [{ part: 'drehspiegel', count: 1, params: { channel: 'blau' } }, { part: 'spiegel', count: 2 }],
  solution: [
    { part: 'drehspiegel', x: 0, y: 0, z: 0.3, yaw: 225, params: { channel: 'blau' } },
    { part: 'spiegel', x: -0.75, y: 0, z: 0.3, yaw: 45 },
    { part: 'spiegel', x: -0.75, y: 0, z: -0.5, yaw: 315 },
  ],
  hints: [
    'Zwei Fotozellen stehen Rücken an Rücken. An der vorderen kommt das Licht nicht vorbei. Gibt es noch einen anderen Weg zur hinteren?',
    'Zuerst fährt das Licht linksherum zur vorderen Fotozelle. Dann klopft eine Stahlkugel an, und es fährt rechtsherum um den ganzen Tisch. Andersherum würde niemand klopfen.',
    'Der Drehspiegel steht vorn vor dem Laser, auf einer Linie mit dem festen Spiegel rechts, und leuchtet vor dem Start nach links. Die beiden Spiegel stehen links in den Ecken, einer vorn und einer hinten, und schauen schräg zur Tischmitte.',
  ],
  parParts: 3,
  camera: { target: [0, 0.1, 0], azimuth: 0, polar: 46, distance: 2.5 },
  timeout: 16,
};
