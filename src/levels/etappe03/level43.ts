import type { LevelDef } from '../../sim/types.ts';

/** The front one in the middle is missing, like the first slice: otherwise nobody could look into the hole. */
const RING: [number, number][] = [[-0.1, -0.1], [0, -0.1], [0.1, -0.1], [-0.1, 0], [0.1, 0], [-0.1, 0.1], [0.1, 0.1]];

/**
 * Idea: a ring cake has a hole so that it is done on all sides at once. One candle in the hole of the ring melts all seven
 * blocks together, and four balls start like the vanes of a windmill.
 * Trap: from outside, the candle melts one side only, so just one of the four wakes up.
 */
export const level43: LevelDef = {
  n: 43, world: 'kueche', title: 'Das Kuchenloch',
  goalText: 'Schalte Lampe und Grammophon ein, läute die Glocke und weck den Roboter.',
  story: 'Kuchen mit Loch gibt es hier an jeder Ecke. Das Loch ist nicht zum Sparen da. Ohne Loch ist so ein Kuchen außen schwarz und innen noch Teig.',
  goal: [{ part: 'glocke', state: 'done' }, { part: 'lampe', state: 'done' }, { part: 'roboter', state: 'done' }, { part: 'grammophon', state: 'done' }],
  fixed: [
    // The cake stand and the ring of ice on it
    { id: 'platte1', part: 'podest', x: 0, y: 0, z: -0.05, yaw: 0, params: { hoehe: 0.1 } },
    ...[-0.1, 0, 0.1].map((x, i) => ({ id: `platte${i + 2}`, part: 'klotz', x, y: 0, z: 0.1, yaw: 0 })),
    ...RING.map(([x, z], i) => ({ id: `eis${i + 1}`, part: 'eisblock', x, y: 0.1, z, yaw: 0 })),
    // Four lanes like the vanes of a windmill: in on one side, out on the other
    { id: 'rampe1', part: 'schiene', x: -0.3, y: 0.1, z: -0.1, yaw: 0 },
    { id: 'kugel1', part: 'murmel', x: -0.4, y: 0.15, z: -0.1, yaw: 0 },
    { id: 'ab1', part: 'rampe', x: 0.3, y: 0, z: -0.1, yaw: 0, params: { groesse: 'klein' } },
    { id: 'rampe2', part: 'schiene', x: 0.1, y: 0.1, z: -0.3, yaw: 270 },
    { id: 'kugel2', part: 'stahlkugel', x: 0.1, y: 0.15, z: -0.4, yaw: 0 },
    { id: 'ab2', part: 'rampe', x: 0.1, y: 0, z: 0.3, yaw: 270, params: { groesse: 'klein' } },
    { id: 'rampe3', part: 'schiene', x: 0.3, y: 0.1, z: 0.1, yaw: 180 },
    { id: 'kugel3', part: 'murmel', x: 0.4, y: 0.15, z: 0.1, yaw: 0 },
    { id: 'ab3', part: 'rampe', x: -0.3, y: 0, z: 0.1, yaw: 180, params: { groesse: 'klein' } },
    { id: 'rampe4', part: 'schiene', x: -0.1, y: 0.1, z: 0.3, yaw: 90 },
    { id: 'kugel4', part: 'stahlkugel', x: -0.1, y: 0.15, z: 0.4, yaw: 0 },
    { id: 'ab4', part: 'rampe', x: -0.1, y: 0, z: -0.3, yaw: 90, params: { groesse: 'klein' } },
    // Right and left round the corner: robot and bell
    { id: 'roboter', part: 'roboter', x: 0.6, y: 0, z: 0.35, yaw: 0, params: { channel: 'gruen' } },
    { id: 'glocke', part: 'glocke', x: -0.75, y: 0, z: -0.35, yaw: 0 },
    // Front: lamp. Back: gramophone
    { id: 'schalter1', part: 'schalter', x: 0.1, y: 0, z: 0.55, yaw: 270, params: { channel: 'blau' } },
    { id: 'grammophon', part: 'grammophon', x: 0.7, y: 0, z: -0.4, yaw: 0, params: { channel: 'gelb' } },
    { id: 'schalter2', part: 'schalter', x: -0.1, y: 0, z: -0.55, yaw: 90, params: { channel: 'gelb' } },
    { id: 'lampe', part: 'lampe', x: -0.95, y: 0, z: 0.2, yaw: 0, params: { channel: 'blau' } },
  ],
  inventory: [{ part: 'kerze', count: 1, params: { an: true } }, { part: 'bande', count: 2 }],
  solution: [
    { part: 'kerze', x: 0, y: 0.1, z: 0, yaw: 0, params: { an: true } },
    { part: 'bande', x: 0.65, y: 0, z: -0.1, yaw: 225 },
    { part: 'bande', x: -0.8, y: 0, z: 0.1, yaw: 45 },
  ],
  hints: [
    'Steht die Kerze außen, taut nur eine Seite. Es gibt einen Platz, der an alle Eisblöcke grenzt.',
    'Die Kerze gehört in das Loch. Zwei Kugeln brauchen danach noch jemanden, der sie um die Ecke schickt.',
    'Die Kerze steht mitten im Eisring, auf 10 cm. Eine Bande lenkt rechts die Murmel nach vorn zum Roboter, die andere lenkt links die Murmel nach hinten zur Glocke.',
  ],
  parParts: 3, timeout: 14,
  camera: { target: [0.05, 0.1, 0.05], azimuth: 10, polar: 48, distance: 2.5 },
};
