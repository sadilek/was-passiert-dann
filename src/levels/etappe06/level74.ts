import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: a points switch run backwards joins two tracks into one.
 * Trap: a curve fits as well, but it lets in only one side, and the other ball bumps against it. Only one on the shelf: a second
 * one can be stood so that it throws the other ball onto the belt.
 */
export const level74: LevelDef = {
  n: 74, world: 'werkstatt', title: 'Zusammenfluss',
  goalText: 'Bring die Stahlkugel und die Murmel in den Korb.',
  story: 'Ein Stück vor der Stadt fließen zwei Flüsse zusammen. Zwei kommen an, einer geht weiter. Auf dem Rückweg sah es aus, als würde sich einer teilen.',
  goal: [{ part: 'korb', state: 'done' }],
  fixed: [
    { id: 'hang1', part: 'rampe', x: -0.6, y: 0.3, z: -0.3, yaw: 0, params: { groesse: 'gross' } },
    { id: 'bogen1', part: 'kurve', x: -0.2, y: 0.25, z: -0.3, yaw: 0, params: { richtung: 'rechts' } },
    { id: 'kugel1', part: 'stahlkugel', x: -0.8, y: 0.55, z: -0.3, yaw: 0 },
    { id: 'anlauf', part: 'schiene', x: -1.0, y: 0.55, z: 0.3, yaw: 0 },
    { id: 'hang2', part: 'rampe', x: -0.6, y: 0.3, z: 0.3, yaw: 0, params: { groesse: 'gross' } },
    { id: 'bogen2', part: 'kurve', x: -0.2, y: 0.25, z: 0.3, yaw: 0, params: { richtung: 'links' } },
    { id: 'kugel2', part: 'murmel', x: -1.1, y: 0.6, z: 0.3, yaw: 0 },
    { id: 'band1', part: 'foerderband', x: 0.2, y: 0.1, z: 0, yaw: 0, params: { dauer: true } },
    { id: 'band2', part: 'foerderband', x: 0.7, y: 0.1, z: 0, yaw: 0, params: { dauer: true } },
    { id: 'korb', part: 'korb', x: 1.1, y: 0, z: 0, yaw: 0, params: { anzahl: 2 } },
  ],
  inventory: [{ part: 'weiche', count: 1 }, { part: 'kurve', count: 1, params: { richtung: 'links' } }],
  solution: [{ part: 'weiche', x: -0.2, y: 0.25, z: 0, yaw: 180 }],
  hints: [
    'Zwei Bahnen kommen an, aber nur ein Förderband geht weiter. Eine Kurve holt immer nur eine der beiden herein.',
    'Eine Weiche macht aus einem Weg zwei. Von der anderen Seite befahren macht sie aus zwei Wegen einen.',
    'Dreh die Weiche um, so dass ihr einzelnes Ende zum Förderband zeigt. Sie passt genau zwischen die beiden Bahnen.',
  ],
  parParts: 1, timeout: 14,
  camera: { target: [0, 0.2, 0], azimuth: 12, polar: 52, distance: 2.6 },
};
