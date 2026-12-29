import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: the way up needs no run-up. The paternoster takes the marble along, if its door faces the marble and its exit the tower.
 * Trap: turned the wrong way, the marble knocks at the side of the cage.
 */
export const level71: LevelDef = {
  n: 71, world: 'werkstatt', title: 'Bitte einsteigen',
  goalText: 'Läute die Glocke oben auf dem Turm.',
  story: 'Im Rathaus gibt es einen Aufzug ohne Tür und ohne Knopf. Man geht einfach hinein, und oben geht man wieder hinaus. Das Schwerste ist der erste Schritt.',
  goal: [{ part: 'glocke', state: 'done' }],
  fixed: [
    { id: 'bahn', part: 'schiene', x: -0.95, y: 0, z: -0.2, yaw: 0 },
    { id: 'murmel', part: 'murmel', x: -1.05, y: 0.05, z: -0.2, yaw: 0 },
    { id: 'turm1', part: 'podest', x: 0, y: 0, z: -0.2, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'turm2', part: 'podest', x: 0.3, y: 0, z: -0.2, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'turm3', part: 'podest', x: 0.6, y: 0, z: -0.2, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'turm4', part: 'podest', x: 0.65, y: 0, z: 0.05, yaw: 90, params: { hoehe: 0.4 } },
    { id: 'turm5', part: 'podest', x: 0.65, y: 0, z: 0.35, yaw: 90, params: { hoehe: 0.4 } },
    { id: 'reihe1', part: 'dominoreihe', x: 0.35, y: 0.4, z: -0.2, yaw: 0 },
    { id: 'reihe2', part: 'dominoreihe', x: 0.65, y: 0.4, z: 0.1, yaw: 270 },
    { id: 'glocke', part: 'glocke', x: 0.65, y: 0.4, z: 0.35, yaw: 0 },
  ],
  inventory: [{ part: 'paternoster', count: 1 }, { part: 'dominokurve', count: 1, params: { richtung: 'rechts' } }],
  solution: [
    { part: 'paternoster', x: -0.25, y: 0, z: -0.2, yaw: 0 },
    { part: 'dominokurve', x: 0.65, y: 0.4, z: -0.2, yaw: 0, params: { richtung: 'rechts' } },
  ],
  hints: [
    'Die Glocke steht oben auf dem Turm, die Murmel rollt unten auf ihn zu. Etwas muss sie hinauftragen.',
    'Der Paternoster hält nie an. Wer unten hineinrollt, wird oben wieder hinausgeschoben. Und die Dominosteine auf dem Turm müssen noch um die Ecke.',
    'Der Paternoster kommt dicht vor den Turm, mitten in den Weg der Murmel, mit der Tür zu ihr. Die Dominokurve kommt oben auf die Ecke des Turms, zwischen die beiden Dominoreihen.',
  ],
  parParts: 2, timeout: 16,
  camera: { target: [0, 0.2, 0], azimuth: 24, polar: 58, distance: 2.6 },
};
