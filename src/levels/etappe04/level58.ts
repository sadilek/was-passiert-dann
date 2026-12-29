import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: what counts is not where the light arrives but what it passes. Both ropes stand behind wooden blocks, no mirror at rest can hit
 * them. While the mirror turns, the beam sweeps across the table: the first quarter turn covers the right back, the
 * second one the whole left side. Trap: a mirror that shines right from the start has already missed the first rope.
 */
export const level58: LevelDef = {
  n: 58, world: 'labor', title: 'Im Vorbeigehen',
  goalText: 'Bring die Glühlampe zum Leuchten und die Glocke zum Läuten.',
  story: 'Auf dem Eiffelturm dreht sich nachts ein Lichtstrahl. Er bleibt nirgends stehen, und doch hat ihn die halbe Stadt gesehen. Mein Hotelzimmer auch.',
  goal: [{ part: 'lampe', state: 'done' }, { part: 'glocke', state: 'done' }],
  fixed: [
    { id: 'laser', part: 'laser', x: -1.1, y: 0, z: 0, yaw: 0, params: { channel: 'rot', dauer: true } },
    { id: 'startrampe', part: 'rampe', x: 1.0, y: 0, z: 0, yaw: 180, params: { groesse: 'klein' } },
    { id: 'startkugel', part: 'stahlkugel', x: 1.1, y: 0.1, z: 0, yaw: 0 },
    // Back right: the weight wakes the alarm clock, and that lights the lamp and gives the mirror its second knock
    { id: 'gewicht1', part: 'haengegewicht', x: 0.55, y: 0, z: -0.45, yaw: 0 },
    { id: 'wecker', part: 'wecker', x: 0.7, y: 0, z: -0.45, yaw: 0, params: { sekunden: 2, ausgang: 'blau' } },
    { id: 'lampe', part: 'lampe', x: 1.05, y: 0, z: -0.4, yaw: 0, params: { channel: 'blau' } },
    { id: 'klotz1', part: 'klotz', x: 0.45, y: 0, z: -0.25, yaw: 0 },
    // Front left: the weight lands on the bell
    { id: 'gewicht2', part: 'haengegewicht', x: -0.45, y: 0, z: 0.4, yaw: 0 },
    { id: 'glocke', part: 'glocke', x: -0.3, y: 0, z: 0.4, yaw: 0 },
    { id: 'klotz2', part: 'klotz', x: -0.55, y: 0, z: 0.2, yaw: 0 },
  ],
  inventory: [{ part: 'drehspiegel', count: 1, params: { channel: 'blau' } }],
  solution: [{ part: 'drehspiegel', x: 0.1, y: 0, z: 0, yaw: 45, params: { channel: 'blau' } }],
  hints: [
    'Vor beiden Seilen steht ein Holzklotz, geradeaus kommt das Licht nie hin. Aber woran kommt der Strahl vorbei, während sich der Spiegel dreht?',
    'Ein Seil brennt schon, wenn der Strahl nur darüberstreicht. Das eine hängt hinten rechts, das andere vorn links. Zwei Vierteldrehungen kommen an beiden vorbei.',
    'Der Drehspiegel steht mitten auf dem Tisch, in der Bahn von Laser und Stahlkugel. Vor dem Start zeigt er dem Laser den Rücken, und sein Glas schaut nach hinten rechts.',
  ],
  parParts: 1,
  camera: { target: [0, 0.15, 0], azimuth: 0, polar: 48, distance: 2.5 },
  timeout: 14,
};
