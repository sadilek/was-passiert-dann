import type { LevelDef } from '../../sim/types.ts';

/**
 * The marble rolls away from the basket and off the shelf. With the clock in its way, it knocks at the door, waits for
 * three seconds and is kicked back up the ramp, harder than it came. Idea: whoever knocks is sent back.
 */
export const level91: LevelDef = {
  n: 91, world: 'kueche', title: 'Klopf, klopf!',
  goalText: 'Bring die Murmel in den Korb.',
  story: 'Ich habe bei ihm angeklopft. Drei Sekunden lang war es still, dann flog ich rückwärts durch das Zimmer. Er kam noch zweimal nachsehen.',
  goal: [{ part: 'korb', state: 'done' }],
  fixed: [
    // A niche, just wide enough for the clock
    { id: 'regal', part: 'podest', x: -0.3, y: 0, z: 0, yaw: 0, params: { hoehe: 0.2 } },
    { id: 'wand1', part: 'podest', x: -0.3, y: 0, z: -0.2, yaw: 0, params: { hoehe: 0.3 } },
    { id: 'wand2', part: 'podest', x: -0.3, y: 0, z: 0.2, yaw: 0, params: { hoehe: 0.3 } },
    { id: 'wand3', part: 'podest', x: -0.55, y: 0, z: 0, yaw: 90, params: { hoehe: 0.3 } },
    { id: 'rampe', part: 'rampe', x: -0.05, y: 0.2, z: 0, yaw: 180, params: { groesse: 'klein' } },
    { id: 'murmel', part: 'murmel', x: 0.05, y: 0.3, z: 0, yaw: 0 },
    { id: 'korb', part: 'korb', x: 0.35, y: 0, z: 0, yaw: 0, params: { anzahl: 1 } },
  ],
  inventory: [{ part: 'kuckucksuhr', count: 1, params: { channel: 'rot', sekunden: 3 } }],
  solution: [{ part: 'kuckucksuhr', x: -0.3, y: 0.2, z: 0, yaw: 0, params: { channel: 'rot', sekunden: 3 } }],
  hints: [
    'Die Murmel rollt vom Korb weg. Sie braucht jemanden, der sie zurückschickt.',
    'Der Kuckuck stößt weg, was vor seiner Tür liegt. Steht die Uhr der Murmel im Weg, klopft sie ganz von selbst bei ihm an.',
    'Die Kuckucksuhr passt genau in die Nische zwischen den Podesten, direkt an den Fuß der Rampe. Ihre Tür zeigt zur Rampe.',
  ],
  parParts: 1,
  camera: { target: [0, 0.12, 0], azimuth: 64, polar: 38, distance: 2.1 },
  timeout: 12,
};
