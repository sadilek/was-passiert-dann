import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: ice is a windshield too. The second block stands in front of the candle just long enough, although the candle
 * eats it at the same time. Two cushions form an alley to the ice in front of the car, so that the candle fits only where the
 * wind comes through; low, because upright the camera looks across them at the candle's place.
 * Trap: the candle alone goes out before the ice has gone; the block on the wrong side of the candle does not help.
 */
export const level36: LevelDef = {
  n: 36, world: 'dachboden', title: 'Im Windschatten',
  goalText: 'Weck den Blechroboter auf.',
  story: 'Hinter dem Eiswagen am Deich war es windstill. Wir haben Eis gegessen, bis keines mehr da war. Dann ist er weggefahren, und wir hatten wieder Wind.',
  goal: [{ part: 'roboter', state: 'done' }],
  fixed: [
    { id: 'kugel', part: 'stahlkugel', x: 0.9, y: 0.25, z: 0.5, yaw: 0 },
    { id: 'bahn1', part: 'schiene', x: 0.85, y: 0.2, z: 0.5, yaw: 180 },
    { id: 'bahn2', part: 'schiene', x: 0.55, y: 0.15, z: 0.5, yaw: 180 },
    { id: 'bahn3', part: 'schiene', x: 0.25, y: 0.1, z: 0.5, yaw: 180 },
    { id: 'balg', part: 'blasebalg', x: 0, y: 0, z: 0.5, yaw: 90 },
    { id: 'bahn4', part: 'schiene', x: -0.25, y: 0, z: 0.5, yaw: 180 },
    { id: 'bande1', part: 'bande', x: -0.95, y: 0, z: 0.5, yaw: 45 },
    { id: 'bande2', part: 'bande', x: -0.9, y: 0, z: -0.2, yaw: 315 },
    { id: 'auto', part: 'aufziehauto', x: -0.5, y: 0, z: -0.1, yaw: 0 },
    { id: 'eis', part: 'eisblock', x: 0, y: 0, z: -0.1, yaw: 0 },
    { id: 'gasse1', part: 'bande', x: -0.15, y: 0, z: 0.1, yaw: 0 },
    { id: 'gasse2', part: 'bande', x: 0.1, y: 0, z: 0.1, yaw: 0 },
    { id: 'mauer', part: 'podest', x: 0, y: 0, z: -0.25, yaw: 0, params: { hoehe: 0.2 } },
    // Far enough away that a second block set on the first does not fall onto them
    { id: 'reihe1', part: 'dominoreihe', x: 0.45, y: 0, z: -0.1, yaw: 0 },
    { id: 'reihe2', part: 'dominoreihe', x: 0.75, y: 0, z: -0.1, yaw: 0 },
    { id: 'kurve', part: 'dominokurve', x: 1.05, y: 0, z: -0.1, yaw: 0, params: { richtung: 'links' } },
    { id: 'roboter', part: 'roboter', x: 1.05, y: 0, z: -0.4, yaw: 0 },
  ],
  inventory: [{ part: 'kerze', count: 1, params: { an: true } }, { part: 'eisblock', count: 1 }],
  solution: [
    { part: 'kerze', x: 0, y: 0, z: 0, yaw: 0, params: { an: true } },
    { part: 'eisblock', x: 0, y: 0, z: 0.15, yaw: 0 },
  ],
  hints: [
    'Die Kerze soll das Eis vor dem Auto schmelzen. Der Blasebalg pustet sie vorher aus, wenn ihm nichts im Weg steht.',
    'Auch Eis hält den Wind ab, jedenfalls solange es noch da ist.',
    'Die Kerze kommt in die Gasse zwischen den beiden Banden, dicht an den Eisblock vor dem Auto. Den zweiten Eisblock stellst du zwischen die Kerze und den Blasebalg.',
  ],
  parParts: 2, timeout: 14,
  camera: { target: [0, 0.1, 0], azimuth: -10, polar: 42, distance: 2.6 },
};
