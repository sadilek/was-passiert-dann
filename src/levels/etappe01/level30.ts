import type { LevelDef } from '../../sim/types.ts';

const ball = (id: string, part: string, x: number) => ({ id, part, x, y: 0.2, z: 0.1, yaw: 0 });
const post = (n: number, z: number) => [
  { id: `pfosten${n}`, part: 'klotz', x: 0.8, y: 0, z, yaw: 0 }, { id: `kaktus${n}`, part: 'kaktus', x: 0.8, y: 0.1, z, yaw: 0 },
];

/**
 * Idea: the points count to four. One pair of points feeds two more, so four balls take four different ways and ring four
 * bells; the fifth bell is rung by the wrongly parked car. Every gap is an idea of this stage: points instead of a curve, a
 * rubber ball in the pothole, dominoes that push the car from behind, one more marble in the queue.
 * Traps: the curve instead of the points; a queue of three. The giants fall only for steel, so a marble or a rubber ball
 * put on one of the three ramps rings nothing and cannot stand in for the fourth ball or for the filled pothole.
 */
export const level30: LevelDef = {
  n: 30, world: 'werkstatt', title: 'Das Geläut',
  goalText: 'Bring alle fünf Glocken zum Läuten.',
  story: 'In einer Kirche in Mecklenburg verbrannten vor vierhundert Jahren die Glocken. Heute hängen dort wieder fünf. Eilig hatte es offenbar niemand.',
  goal: ['glocke1', 'glocke2', 'glocke3', 'glocke4', 'glocke5'].map((part) => ({ part, state: 'done' })),
  fixed: [
    { id: 'band1', part: 'foerderband', x: -0.5, y: 0.1, z: 0.1, yaw: 0, params: { dauer: false, channel: 'gelb' } },
    { id: 'band2', part: 'foerderband', x: -1, y: 0.1, z: 0.1, yaw: 0, params: { dauer: false, channel: 'gelb' } },
    // the belts stand on a row of blocks, narrower than the belt: nothing can lie on them, and a stray marble at the back does not
    // roll through to the bell in front
    ...[-1.15, -1, -0.85, -0.7, -0.55].map((x, i) => ({ id: `fuss${i + 1}`, part: 'klotz', x, y: 0, z: 0.1, yaw: 0 })),
    // the overture: a marble, a row of dominoes and the switch for the belts
    { id: 'auftakt', part: 'murmel', x: -1.15, y: 0.05, z: -0.5, yaw: 0 }, { id: 'schiene', part: 'schiene', x: -1.05, y: 0, z: -0.5, yaw: 0 },
    { id: 'reihe0', part: 'dominoreihe', x: -0.6, y: 0, z: -0.5, yaw: 0 }, { id: 'schalter', part: 'schalter', x: -0.35, y: 0, z: -0.5, yaw: 0, params: { channel: 'gelb' } },
    // steel, steel, gap, steel: the giants fall only for steel, the car is content with glass
    ball('kugel1', 'stahlkugel', -0.35), ball('kugel2', 'stahlkugel', -0.6), ball('kugel4', 'stahlkugel', -1.1),
    { id: 'weiche1', part: 'weiche', x: -0.1, y: 0.15, z: 0.1, yaw: 0, params: { start: 'links' } },
    { id: 'weiche2', part: 'weiche', x: -0.1, y: 0.1, z: -0.2, yaw: 90, params: { start: 'links' } },
    // back left: road with a pothole
    { id: 'wand1', part: 'klotz', x: -0.3, y: 0, z: -0.3, yaw: 0 }, { id: 'wand2', part: 'klotz', x: -0.3, y: 0, z: -0.1, yaw: 0 },
    { id: 'abfahrt1', part: 'rampe', x: -0.5, y: 0, z: -0.2, yaw: 180, params: { groesse: 'klein' } },
    { id: 'riese0', part: 'dominoriese', x: -0.7, y: 0, z: -0.2, yaw: 0 }, { id: 'glocke1', part: 'glocke', x: -0.9, y: 0, z: -0.15, yaw: 0 },
    // front left
    { id: 'abfahrt2', part: 'rampe', x: -0.4, y: 0, z: 0.4, yaw: 180, params: { groesse: 'klein' } },
    { id: 'riese1', part: 'dominoriese', x: -0.75, y: 0, z: 0.45, yaw: 0 }, { id: 'glocke2', part: 'glocke', x: -0.95, y: 0, z: 0.5, yaw: 0 },
    // back right: the car in the gateway
    { id: 'gleis1', part: 'schiene', x: 0.2, y: 0.05, z: -0.2, yaw: 0 }, { id: 'gleis2', part: 'schiene', x: 0.5, y: 0, z: -0.2, yaw: 0 },
    { id: 'auto', part: 'aufziehauto', x: 0.7, y: 0, z: -0.2, yaw: 90 }, ...post(1, -0.3), ...post(2, -0.1),
    { id: 'glocke3', part: 'glocke', x: 1.1, y: 0, z: -0.2, yaw: 0 }, { id: 'glocke5', part: 'glocke', x: 0.7, y: 0, z: -0.55, yaw: 0 },
    // front right: the outer row; the way to the car is missing
    { id: 'rampe', part: 'rampe', x: 0.2, y: 0, z: 0.4, yaw: 0, params: { groesse: 'klein' } }, { id: 'riese2', part: 'dominoriese', x: 0.45, y: 0, z: 0.45, yaw: 0 },
    { id: 'reihe', part: 'dominoreihe', x: 0.7, y: 0, z: 0.5, yaw: 0 }, { id: 'glocke4', part: 'glocke', x: 0.95, y: 0, z: 0.5, yaw: 0 },
  ],
  inventory: [
    { part: 'weiche', count: 1 }, { part: 'kurve', count: 1 }, { part: 'dominokurve', count: 1 }, { part: 'dominoreihe', count: 1 }, { part: 'gummiball', count: 1 }, { part: 'murmel', count: 1 },
  ],
  solution: [
    { part: 'weiche', x: -0.1, y: 0.1, z: 0.4, yaw: 270, params: { start: 'links' } },
    { part: 'gummiball', x: -0.3, y: 0, z: -0.2, yaw: 0 },
    { part: 'dominokurve', x: 0.7, y: 0, z: 0.4, yaw: 0, params: { richtung: 'links' } },
    { part: 'dominoreihe', x: 0.7, y: 0, z: 0.1, yaw: 90 },
    { part: 'murmel', x: -0.85, y: 0.2, z: 0.1, yaw: 0 },
  ],
  hints: [
    'Drei Weichen verteilen vier Kugeln auf vier Wege, und jede Kugel läutet eine Glocke. Die fünfte läutet das Aufziehauto. Zähl nach, was davon noch fehlt.',
    'Vorn fehlt eine Weiche und auf dem Band eine Murmel. Das Loch hinten braucht etwas Rundes, und das Aufziehauto einen Schubs von hinten.',
    'Der Gummiball kommt ins Loch, die Murmel auf das Förderband in die Lücke zwischen den Stahlkugeln. Die Weiche hängt vorn in zehn Zentimeter Höhe am freien Ende. Die Dominokurve steht rechts vorn vor der Dominoreihe und biegt zum Auto ab, die zweite Dominoreihe schließt sich an.',
  ],
  parParts: 5, timeout: 20,
  camera: { target: [0, 0.08, 0], azimuth: 6, polar: 44, distance: 2.3 },
};
