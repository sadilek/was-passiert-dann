import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: whoever is long enough lies on two seats. There are two plates and nobody else is coming: the giant domino has to fall across both.
 */
export const level106: LevelDef = {
  n: 106, world: 'labor', title: 'Zwei Plätze',
  goalText: 'Bring alle drei Murmeln in den Korb.',
  story: 'In der Untergrundbahn lag ein Herr auf zwei Sitzen. Erst als er richtig lag, fuhr sie los.',
  goal: [{ part: 'korb', state: 'done' }],
  fixed: [
    { id: 'startrampe', part: 'rampe', x: -0.95, y: 0, z: 0.35, yaw: 0, params: { groesse: 'gross' } },
    { id: 'startkugel', part: 'bowlingkugel', x: -1.15, y: 0.25, z: 0.35, yaw: 0 },
    { id: 'platte1', part: 'druckplatte', x: 0.1, y: 0, z: 0.35, yaw: 0, params: { channel: 'rot', gewicht: 0.2 } },
    { id: 'platte2', part: 'druckplatte', x: 0.25, y: 0, z: 0.35, yaw: 0, params: { channel: 'blau', gewicht: 0.2 } },
    { id: 'relais', part: 'relais', x: 0.65, y: 0, z: 0.2, yaw: 90, params: { a: 'rot', b: 'blau', ausgang: 'gelb', art: 'und' } },
    // The underground: it leaves with three passengers
    { id: 'band1', part: 'foerderband', x: -0.4, y: 0.2, z: -0.35, yaw: 0, params: { channel: 'gelb', dauer: false } },
    { id: 'band2', part: 'foerderband', x: 0.1, y: 0.2, z: -0.35, yaw: 0, params: { channel: 'gelb', dauer: false } },
    { id: 'murmel1', part: 'murmel', x: -0.1, y: 0.3, z: -0.35, yaw: 0 },
    { id: 'murmel2', part: 'murmel', x: -0.25, y: 0.3, z: -0.35, yaw: 0 },
    { id: 'murmel3', part: 'murmel', x: -0.4, y: 0.3, z: -0.35, yaw: 0 },
    { id: 'korb', part: 'korb', x: 0.45, y: 0, z: -0.35, yaw: 0, params: { anzahl: 3 } },
  ],
  inventory: [{ part: 'dominoriese', count: 1 }],
  solution: [
    { part: 'dominoriese', x: -0.05, y: 0, z: 0.35, yaw: 0 },
  ],
  hints: [
    'Die Förderbänder laufen erst, wenn beide Druckplatten gleichzeitig gedrückt sind. Die Bowlingkugel rollt über die erste hinweg und bleibt auf der zweiten liegen.',
    'Der Riesendomino ist umgefallen so lang wie zwei Druckplatten. Die Bowlingkugel ist stark genug, ihn umzuwerfen.',
    'Stell den Riesendomino in die Bahn der Bowlingkugel, gleich vor die erste Druckplatte. Dann fällt er der Länge nach auf beide.',
  ],
  parParts: 1,
  camera: { target: [0, 0.12, 0], azimuth: -14, polar: 52, distance: 2.4 },
  timeout: 14,
};
