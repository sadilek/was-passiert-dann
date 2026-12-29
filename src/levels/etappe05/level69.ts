import type { LevelDef } from '../../sim/types.ts';

/**
 * The electric bell: the ball rings, the trumpet switches the magnet on, the magnet lifts the ball, silence drops it again. The podest is
 * as high as it is so that a ball that slides off the bell still lies within reach of the magnet: it need not hang exactly above.
 */
export const level69: LevelDef = {
  n: 69, world: 'sternwarte', title: 'Steter Tropfen',
  goalText: 'Bring das Grammophon zum Spielen.',
  story: 'Im Schlosspark tropft es seit hundert Jahren auf denselben Stein. Der erste Tropfen hat überhaupt nichts bewirkt. Inzwischen ist ein Loch darin.',
  goal: [{ part: 'grammophon', state: 'done' }],
  fixed: [
    { id: 'band', part: 'foerderband', x: -0.75, y: 0.3, z: -0.2, yaw: 0, params: { channel: 'blau', dauer: true } },
    { id: 'kugel', part: 'stahlkugel', x: -0.95, y: 0.4, z: -0.2, yaw: 0 },
    { id: 'podest', part: 'podest', x: -0.35, y: 0, z: -0.2, yaw: 0, params: { hoehe: 0.2 } },
    { id: 'glocke', part: 'glocke', x: -0.35, y: 0.2, z: -0.2, yaw: 0 },
    { id: 'laser', part: 'laser', x: -0.8, y: 0, z: 0.35, yaw: 0, params: { channel: 'rot', dauer: false } },
    { id: 'eis', part: 'eisblock', x: 0.1, y: 0, z: 0.35, yaw: 0 },
    { id: 'zelle', part: 'fotozelle', x: 0.5, y: 0, z: 0.35, yaw: 0, params: { channel: 'gelb', bei: 'licht' } },
    { id: 'grammophon', part: 'grammophon', x: 0.8, y: 0, z: -0.2, yaw: 0, params: { channel: 'gelb' } },
  ],
  inventory: [{ part: 'magnet', count: 1, params: { channel: 'rot', ruhe: 'aus' } }, { part: 'hoerrohr', count: 1, params: { channel: 'rot', weite: 0.6 } }],
  solution: [
    { part: 'magnet', x: -0.35, y: 0, z: -0.2, yaw: 0, params: { channel: 'rot', ruhe: 'aus' } },
    { part: 'hoerrohr', x: -0.1, y: 0, z: -0.2, yaw: 0, params: { channel: 'rot', weite: 0.6 } },
  ],
  hints: [
    'Der Laser leuchtet nur, solange das Hörrohr etwas hört. Ein einziger Glockenschlag reicht dem Eis lange nicht. Es müsste immer wieder läuten.',
    'Die Stahlkugel kann öfter läuten, wenn sie nach jedem Schlag jemand hochhebt. Der Magnet zieht, solange das Hörrohr etwas hört. Wird es still, lässt er los.',
    'Der Magnet steht hinter der Glocke, und sein Arm hängt genau über ihr. Das Hörrohr steht auf dem Tisch gleich daneben.',
  ],
  parParts: 2,
  camera: { target: [0, 0.2, 0], azimuth: -16, polar: 54, distance: 2.45 },
  timeout: 20,
};
