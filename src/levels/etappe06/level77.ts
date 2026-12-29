import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: nobody needs the height here. The lift helps because it takes only one at a time: two marbles close together roll
 * over the points before they can change, a second apart each gets its own side.
 * Trap: the rail fits the gap perfectly, and both marbles go to the robot.
 */
export const level77: LevelDef = {
  n: 77, world: 'werkstatt', title: 'Bitte einzeln',
  goalText: 'Weck den Blechroboter auf und starte die Rakete.',
  story: 'Die Treppe im Brückenturm ist so eng, dass immer nur einer hineinpasst. Zwei Brüder gingen zusammen hinein und kamen nacheinander oben an. Dort ging jeder durch eine andere Tür.',
  goal: [{ part: 'roboter', state: 'done' }, { part: 'rakete', state: 'done' }],
  fixed: [
    { id: 'hang', part: 'rampe', x: -0.95, y: 0.35, z: 0, yaw: 0, params: { groesse: 'gross' } },
    { id: 'm1', part: 'murmel', x: -1.05, y: 0.55, z: 0, yaw: 0 },
    { id: 'm2', part: 'murmel', x: -1.15, y: 0.6, z: 0, yaw: 0 },
    { id: 'podest', part: 'podest', x: -0.55, y: 0, z: 0, yaw: 0, params: { hoehe: 0.3 } },
    { id: 'bahn', part: 'schiene', x: -0.25, y: 0.25, z: 0, yaw: 0 },
    // Both goals stand a little higher than the table: whatever misses the points cannot reach them.
    { id: 'links1', part: 'kurve', x: 0.05, y: 0.15, z: -0.3, yaw: 90, params: { richtung: 'rechts' } },
    { id: 'links2', part: 'schiene', x: 0.35, y: 0.1, z: -0.3, yaw: 0 },
    { id: 'buehnel1', part: 'podest', x: 0.65, y: 0, z: -0.3, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'buehnel2', part: 'podest', x: 0.95, y: 0, z: -0.3, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'schalter', part: 'schalter', x: 0.65, y: 0.1, z: -0.3, yaw: 0, params: { channel: 'gelb' } },
    { id: 'roboter', part: 'roboter', x: 0.95, y: 0.1, z: -0.3, yaw: 0, params: { channel: 'gelb' } },
    { id: 'rechts1', part: 'kurve', x: 0.05, y: 0.15, z: 0.3, yaw: 270, params: { richtung: 'links' } },
    { id: 'rechts2', part: 'schiene', x: 0.35, y: 0.1, z: 0.3, yaw: 0 },
    { id: 'buehner1', part: 'podest', x: 0.65, y: 0, z: 0.3, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'buehner2', part: 'podest', x: 0.95, y: 0, z: 0.3, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'streichholz', part: 'streichholz', x: 0.65, y: 0.1, z: 0.3, yaw: 0 },
    { id: 'rakete', part: 'rakete', x: 0.85, y: 0.1, z: 0.3, yaw: 0 },
  ],
  inventory: [{ part: 'weiche', count: 1, params: { start: 'links' } }, { part: 'schiene', count: 1 }, { part: 'paternoster', count: 1 }],
  solution: [
    { part: 'paternoster', x: -0.55, y: 0.3, z: 0, yaw: 0 },
    { part: 'weiche', x: 0.05, y: 0.2, z: 0, yaw: 0, params: { start: 'links' } },
  ],
  hints: [
    'Kommen die beiden Murmeln dicht hintereinander, schafft es die Weiche nicht, sich dazwischen umzustellen. Dann rollen beide zum Blechroboter.',
    'Zwischen den Murmeln muss mehr Abstand sein. Eines deiner Teile nimmt immer nur eine auf einmal mit.',
    'Stell den Paternoster auf das Podest in der Lücke, mit der Tür zur Rampe. Die Weiche kommt dorthin, wo sich die Bahn teilt.',
  ],
  parParts: 2, timeout: 16,
  camera: { target: [0, 0.2, 0], azimuth: -36, polar: 58, distance: 2.6 },
};
