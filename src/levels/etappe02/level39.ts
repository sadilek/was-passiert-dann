import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: a ball that rolls over the bellows is not used up. One ball plays three of them, one after the other, and each
 * one blows somewhere else.
 * Trap: the bellows on the wrong podium break the track, and turned the wrong way they blow into nothing.
 */
export const level39: LevelDef = {
  n: 39, world: 'dachboden', title: 'Orgelspiel',
  goalText: 'Weck mit einer einzigen Kugel Glocke, Roboter und Grammophon.',
  story: 'In der Kirche hinter dem Deich spielt der Organist drei Stimmen auf einmal. Ein Junge tritt dazu die Bälge. Den Applaus bekommt der Organist.',
  goal: [{ part: 'glocke', state: 'done' }, { part: 'roboter', state: 'done' }, { part: 'grammophon', state: 'done' }],
  fixed: [
    { id: 'kugel', part: 'stahlkugel', x: -1.05, y: 0.5, z: -0.55, yaw: 0 },
    { id: 'band', part: 'foerderband', x: -1.05, y: 0.4, z: -0.4, yaw: 270, params: { dauer: true } },
    { id: 'bahn1', part: 'kurve', x: -1.05, y: 0.45, z: 0, yaw: 270, params: { richtung: 'links' } },
    { id: 'bahn2', part: 'schiene', x: -0.75, y: 0.4, z: 0, yaw: 0 },
    { id: 'bahn3', part: 'schiene', x: -0.25, y: 0.3, z: 0, yaw: 0 },
    { id: 'bahn4', part: 'schiene', x: 0.25, y: 0.2, z: 0, yaw: 0 },
    { id: 'bahn5', part: 'schiene', x: 0.75, y: 0.1, z: 0, yaw: 0 },
    // Railings: a step too far to the front the ball would roll past behind the bellows, which looks right from here.
    { id: 'gelaender1', part: 'bande', x: -0.5, y: 0.3, z: 0.2, yaw: 90 },
    { id: 'gelaender3', part: 'bande', x: 0.5, y: 0.1, z: 0.2, yaw: 90 },
    // First voice, 30 cm up at the back: dominoes and the robot.
    { id: 'sockel1', part: 'podest', x: -0.5, y: 0, z: -0.45, yaw: 90, params: { hoehe: 0.3 } },
    { id: 'sockel2', part: 'podest', x: -0.75, y: 0, z: -0.45, yaw: 0, params: { hoehe: 0.3 } },
    { id: 'kurve', part: 'dominokurve', x: -0.5, y: 0.3, z: -0.45, yaw: 90, params: { richtung: 'links' } },
    { id: 'roboter', part: 'roboter', x: -0.8, y: 0.3, z: -0.45, yaw: 0, params: { channel: 'gelb' } },
    // Second voice, 20 cm up at the front: the rubber ball and the bell.
    { id: 'sockel3', part: 'podest', x: 0, y: 0, z: 0.35, yaw: 90, params: { hoehe: 0.2 } },
    { id: 'gummiball', part: 'gummiball', x: 0, y: 0.2, z: 0.25, yaw: 0 },
    { id: 'glocke', part: 'glocke', x: 0, y: 0.2, z: 0.4, yaw: 0 },
    // Third voice, 20 cm up at the back, out of reach for bellows on the bare table: dominoes, an alarm clock and the gramophone.
    { id: 'sockel4', part: 'podest', x: 0.5, y: 0, z: -0.45, yaw: 90, params: { hoehe: 0.2 } },
    { id: 'sockel5', part: 'podest', x: 0.75, y: 0, z: -0.45, yaw: 0, params: { hoehe: 0.2 } },
    { id: 'sockel6', part: 'podest', x: 1.05, y: 0, z: -0.45, yaw: 0, params: { hoehe: 0.2 } },
    { id: 'kurve2', part: 'dominokurve', x: 0.5, y: 0.2, z: -0.45, yaw: 90, params: { richtung: 'rechts' } },
    { id: 'reihe', part: 'dominoreihe', x: 0.8, y: 0.2, z: -0.45, yaw: 0 },
    { id: 'wecker', part: 'wecker', x: 1.05, y: 0.2, z: -0.45, yaw: 0, params: { sekunden: 2, channel: 'blau', ausgang: 'rot' } },
    { id: 'grammophon', part: 'grammophon', x: 0.95, y: 0, z: 0.4, yaw: 0, params: { channel: 'rot' } },
  ],
  inventory: [
    { part: 'blasebalg', count: 3 }, { part: 'podest', count: 1, params: { hoehe: 0.1 } },
    { part: 'podest', count: 1, params: { hoehe: 0.2 } }, { part: 'podest', count: 1, params: { hoehe: 0.3 } },
  ],
  solution: [
    { part: 'podest', x: -0.5, y: 0, z: 0, yaw: 90, params: { hoehe: 0.3 } },
    { part: 'blasebalg', x: -0.5, y: 0.3, z: 0, yaw: 90 },
    { part: 'podest', x: 0, y: 0, z: 0, yaw: 90, params: { hoehe: 0.2 } },
    { part: 'blasebalg', x: 0, y: 0.2, z: 0, yaw: 270 },
    { part: 'podest', x: 0.5, y: 0, z: 0, yaw: 90, params: { hoehe: 0.1 } },
    { part: 'blasebalg', x: 0.5, y: 0.1, z: 0, yaw: 90 },
  ],
  hints: [
    'Die Stahlkugel rollt über einen Blasebalg hinweg und hat danach noch genug Schwung für den nächsten.',
    'Die Lücken in der Bahn werden nach rechts immer niedriger. In jede gehört das Podest, das genau hineinpasst, und darauf ein Blasebalg.',
    'Das höchste Podest kommt in die linke Lücke, das mittlere in die Mitte, das niedrigste nach rechts. Der linke und der rechte Blasebalg pusten nach hinten, der mittlere pustet nach vorn.',
  ],
  parParts: 6, timeout: 16,
  camera: { target: [0, 0.2, 0], azimuth: 0, polar: 50, distance: 2.6 },
};
