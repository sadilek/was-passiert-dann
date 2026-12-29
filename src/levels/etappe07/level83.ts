import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: the basket is not fussy, a cannonball is a ball as well. Two marbles lie on the table, the basket wants three.
 * Trap: looking for a third marble; aiming low, then the shot hits the wall in the middle.
 */
export const level83: LevelDef = {
  n: 83, world: 'dachboden', title: 'Mitgezählt',
  goalText: 'Leg drei Kugeln in den Korb.',
  story: 'An der Schleuse zählt ein Mann alle Boote. Heute waren es drei: ein Kahn, ein Segelboot und eine Badewanne. Er sagt, solange es schwimmt, zählt es mit.',
  goal: [{ part: 'korb', state: 'done' }],
  fixed: [
    { id: 'korb', part: 'korb', x: 0.8, y: 0, z: 0, yaw: 0, params: { anzahl: 3 } },
    { id: 'bahn1', part: 'schiene', x: 0.8, y: 0.15, z: -0.3, yaw: 270 },
    { id: 'm1', part: 'murmel', x: 0.8, y: 0.2, z: -0.4, yaw: 0 },
    { id: 'mauer', part: 'podest', x: -0.1, y: 0, z: 0, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'rampe', part: 'rampe', x: 0.2, y: 0.2, z: 0, yaw: 0, params: { groesse: 'klein' } },
    { id: 'm2', part: 'murmel', x: 0.1, y: 0.3, z: 0, yaw: 0 },
    { id: 'kerze', part: 'kerze', x: -0.55, y: 0, z: 0.5, yaw: 0, params: { an: true } },
    { id: 'lunte1', part: 'zuendschnur', x: -0.75, y: 0, z: 0.5, yaw: 180 },
    { id: 'lunte2', part: 'zuendschnurkurve', x: -1.05, y: 0, z: 0.5, yaw: 180, params: { richtung: 'rechts' } },
  ],
  inventory: [
    { part: 'schiene', count: 1 }, { part: 'zuendschnur', count: 1 }, { part: 'kanone', count: 1 },
  ],
  solution: [
    { part: 'schiene', x: 0.5, y: 0.15, z: 0, yaw: 0 },
    { part: 'zuendschnur', x: -1.05, y: 0, z: 0.2, yaw: 270 },
    { part: 'kanone', x: -0.9, y: 0, z: 0, yaw: 0, params: { winkel: 45 } },
  ],
  hints: [
    'Auf dem Tisch liegen nur zwei Murmeln, der Korb will aber drei Kugeln. Schau nach, wer im Inventar noch eine Kugel dabeihat.',
    'In der Kanone steckt eine. Sie muss über das hohe Podest hinweg in den Korb fliegen, also steil. Die Murmel daneben braucht nur noch ein Stück Schiene.',
    'Die Zündschnur führt am Ende der Lunte geradeaus nach hinten. An ihr Ende kommt die Kanone, auf einer Linie mit dem Korb und auf 45 Grad gestellt. Die Schiene liegt auf 15 cm zwischen Rampe und Korb.',
  ],
  parParts: 3,
  camera: { target: [0, 0.15, 0], azimuth: 16, polar: 40, distance: 2.6 },
  timeout: 16,
};
