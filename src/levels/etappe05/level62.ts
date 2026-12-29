import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: one bang is enough for everybody, if it goes off in the middle. Three robots, each with its own ear trumpet. The length of the
 * fuse decides where the firecracker lies: one piece wakes the left robot, three pieces only the two on the right.
 */
export const level62: LevelDef = {
  n: 62, world: 'sternwarte', title: 'Aufstehen!',
  goalText: 'Weck alle drei Blechroboter.',
  story: 'Im Hotel klopft morgens jemand einmal auf den Gong, und das ganze Haus sitzt beim Frühstück. Der Gong steht übrigens nicht im Keller.',
  goal: [{ part: 'roboter1', state: 'done' }, { part: 'roboter2', state: 'done' }, { part: 'roboter3', state: 'done' }],
  fixed: [
    { id: 'startrampe', part: 'rampe', x: -1.05, y: 0, z: 0.45, yaw: 90, params: { groesse: 'klein' } },
    { id: 'startkugel', part: 'murmel', x: -1.05, y: 0.1, z: 0.55, yaw: 0 },
    { id: 'steine', part: 'dominokurve', x: -1.05, y: 0, z: 0, yaw: 90, params: { richtung: 'rechts' } },
    { id: 'streichholz', part: 'streichholz', x: -0.8, y: 0, z: 0, yaw: 0 },
    { id: 'ohr1', part: 'hoerrohr', x: -0.4, y: 0, z: -0.35, yaw: 270, params: { channel: 'rot', weite: 0.6 } },
    { id: 'roboter1', part: 'roboter', x: -0.65, y: 0, z: -0.45, yaw: 0, params: { channel: 'rot' } },
    { id: 'ohr2', part: 'hoerrohr', x: 0.4, y: 0, z: -0.3, yaw: 0, params: { channel: 'blau', weite: 0.6 } },
    { id: 'roboter2', part: 'roboter', x: 0.7, y: 0, z: -0.4, yaw: 0, params: { channel: 'blau' } },
    { id: 'ohr3', part: 'hoerrohr', x: 0.4, y: 0, z: 0.3, yaw: 0, params: { channel: 'gelb', weite: 0.6 } },
    { id: 'roboter3', part: 'roboter', x: 0.7, y: 0, z: 0.35, yaw: 0, params: { channel: 'gelb' } },
  ],
  inventory: [{ part: 'zuendschnur', count: 3 }, { part: 'knallfrosch', count: 1 }],
  solution: [
    { part: 'zuendschnur', x: -0.55, y: 0, z: 0, yaw: 0 },
    { part: 'zuendschnur', x: -0.25, y: 0, z: 0, yaw: 0 },
    { part: 'knallfrosch', x: -0.05, y: 0, z: 0, yaw: 0 },
  ],
  hints: [
    'Drei Hörrohre, drei Blechroboter und nur ein Knallfrosch. Jedes Hörrohr hört nur, was in seiner Nähe knallt.',
    'Liegt der Knallfrosch gleich beim Streichholz, wacht nur der linke Blechroboter auf. Liegt er ganz weit rechts, schläft genau der weiter. Wo hören ihn alle?',
    'Leg zwei Zündschnüre hintereinander, vom Streichholz aus gerade nach rechts. An ihr Ende kommt der Knallfrosch. Die dritte Zündschnur bleibt übrig.',
  ],
  parParts: 3,
  camera: { target: [0, 0.1, 0], azimuth: 0, polar: 42, distance: 2.5 },
  timeout: 16,
};
