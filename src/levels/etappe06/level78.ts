import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: a loop lets the ball out one lane further to the right. Two in a row reach a track that is just beside.
 * Trap: the rail in place of the ramp, then it is too slow and drops from the ceiling. No curves on the shelf: with one looping
 * less they led the ball, fast as it is, to the dominoes from the side.
 */
export const level78: LevelDef = {
  n: 78, world: 'werkstatt', title: 'Kopfüber',
  goalText: 'Schalte das Grammophon ein.',
  story: 'Auf dem Rummel gibt es eine Bahn mit zwei Loopings. Ich bin auf einem Gleis losgefahren und auf dem Gleis daneben angekommen. Dazwischen war oben unten.',
  goal: [{ part: 'grammophon', state: 'done' }],
  fixed: [
    { id: 'band', part: 'foerderband', x: -1.15, y: 0.55, z: 0.25, yaw: 90, params: { dauer: true } },
    { id: 'kugel', part: 'stahlkugel', x: -1.15, y: 0.65, z: 0.4, yaw: 0 },
    { id: 'bogen', part: 'kurve', x: -1.15, y: 0.6, z: -0.15, yaw: 90, params: { richtung: 'rechts' } },
    // Just so much of a run-up that the big ramp is needed for the loopings and a rail is not enough.
    { id: 'rampe', part: 'rampe', x: -0.85, y: 0.5, z: -0.15, yaw: 0, params: { groesse: 'klein' } },
    { id: 'gerade', part: 'schiene', x: -0.55, y: 0.45, z: -0.15, yaw: 0 },
    { id: 'ziel1', part: 'kurve', x: 1.05, y: 0.15, z: 0.05, yaw: 0, params: { richtung: 'rechts' } },
    { id: 'podest', part: 'podest', x: 1.05, y: 0, z: 0.45, yaw: 90, params: { hoehe: 0.1 } },
    { id: 'stein1', part: 'domino', x: 1.05, y: 0.1, z: 0.35, yaw: 90 },
    { id: 'stein2', part: 'domino', x: 1.05, y: 0.1, z: 0.4, yaw: 90 },
    { id: 'stein3', part: 'domino', x: 1.05, y: 0.1, z: 0.45, yaw: 90 },
    { id: 'schalter', part: 'schalter', x: 1.05, y: 0.1, z: 0.55, yaw: 270, params: { channel: 'rot' } },
    { id: 'grammophon', part: 'grammophon', x: 0.3, y: 0, z: 0.45, yaw: 0, params: { channel: 'rot' } },
  ],
  inventory: [{ part: 'rampe', count: 1, params: { groesse: 'gross' } }, { part: 'looping', count: 2 }, { part: 'schiene', count: 1 }],
  solution: [
    { part: 'rampe', x: -0.15, y: 0.2, z: -0.15, yaw: 0, params: { groesse: 'gross' } },
    { part: 'looping', x: 0.3, y: 0.2, z: -0.15, yaw: 0 },
    { part: 'looping', x: 0.7, y: 0.2, z: -0.05, yaw: 0 },
  ],
  hints: [
    'Die letzte Kurve liegt nicht in einer Linie mit der Bahn, sondern ein kleines Stück daneben. Eine Schiene führt nur geradeaus, sie kommt dort nie an.',
    'Aus einem Looping kommt die Kugel ein kleines Stück neben der Stelle heraus, an der sie hineingerollt ist. Sie braucht dafür viel Schwung, sonst fällt sie von der Decke.',
    'Die große Rampe kommt an das Ende der Bahn, dahinter der erste Looping und gleich dahinter der zweite. Aus dem zweiten rollt die Kugel genau in die letzte Kurve.',
  ],
  parParts: 3, timeout: 16,
  camera: { target: [0, 0.3, 0], azimuth: -36, polar: 52, distance: 2.6 },
};
