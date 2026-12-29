import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: two balls change places on a single track. A magnet lifts the leading one out, the other rolls through below it and
 * then switches the magnet off itself. After that the points send the marble to the left and the steel ball to the right,
 * where only the steel ball is heavy enough for the pressure plate.
 * Traps: the switch in front of the magnet; a block in the way of the steel ball, which also stops the marble.
 */
export const level29: LevelDef = {
  n: 29, world: 'werkstatt', title: 'Überholt',
  goalText: 'Weck den Blechroboter mit der Stahlkugel.',
  story: 'Im Hafen hing eine Barkasse am Kran, und ein Ruderboot fuhr untendurch. Das ging so schnell, dass der Kranführer seinen Kaffee noch in der Hand hatte.',
  goal: [{ part: 'roboter', state: 'done' }],
  fixed: [
    { id: 'stahl', part: 'stahlkugel', x: -0.85, y: 0.3, z: 0, yaw: 0 }, { id: 'glas', part: 'murmel', x: -1.15, y: 0.3, z: 0, yaw: 0 },
    { id: 'band', part: 'foerderband', x: -1, y: 0.2, z: 0, yaw: 0, params: { dauer: true, channel: 'gelb' } }, { id: 'gleis1', part: 'schiene', x: -0.6, y: 0.25, z: 0, yaw: 0 }, { id: 'gleis2', part: 'schiene', x: -0.3, y: 0.2, z: 0, yaw: 0 },
    { id: 'weiche', part: 'weiche', x: 0, y: 0.15, z: 0, yaw: 0, params: { start: 'links' } },
    { id: 'links', part: 'schiene', x: 0, y: 0.1, z: -0.3, yaw: 90 },
    { id: 'bogen', part: 'kurve', x: 0, y: 0.1, z: 0.3, yaw: 270, params: { richtung: 'links' } },
    { id: 'rechts1', part: 'schiene', x: 0.3, y: 0.05, z: 0.3, yaw: 0 }, { id: 'rechts2', part: 'schiene', x: 0.6, y: 0, z: 0.3, yaw: 0 },
    { id: 'platte', part: 'druckplatte', x: 0.9, y: 0, z: 0.3, yaw: 0, params: { channel: 'blau', gewicht: 1 } },
    // on a stage, so that no stray marble can wake it
    { id: 'buehne', part: 'podest', x: 0.85, y: 0, z: -0.25, yaw: 0, params: { hoehe: 0.2 } }, { id: 'roboter', part: 'roboter', x: 0.85, y: 0.2, z: -0.25, yaw: 0, params: { channel: 'blau' } },
  ],
  inventory: [{ part: 'magnet', count: 1, params: { channel: 'rot', ruhe: 'an' } }, { part: 'schalter', count: 1, params: { channel: 'rot' } }, { part: 'klotz', count: 1 }],
  solution: [
    { part: 'magnet', x: -0.3, y: 0, z: 0, yaw: 0, params: { channel: 'rot', ruhe: 'an' } },
    { part: 'schalter', x: 0, y: 0, z: -0.6, yaw: 90, params: { channel: 'rot' } },
  ],
  hints: [
    'Nur die Stahlkugel ist schwer genug für die Druckplatte vorn. Sie müsste als Zweite durch die Weiche rollen.',
    'Der Elektromagnet hebt die Stahlkugel vom Gleis, die Murmel rollt darunter durch. Loslassen soll er erst, wenn die Murmel vorbei ist.',
    'Der Elektromagnet steht mitten über dem Gleis, kurz vor der Weiche. Der Kippschalter steht ganz hinten, wo die Murmel ankommt.',
  ],
  parParts: 2, timeout: 14,
  camera: { target: [0, 0.12, 0], azimuth: 15, polar: 50, distance: 2.1 },
};
