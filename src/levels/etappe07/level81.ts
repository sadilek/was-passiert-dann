import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: waiting makes strong. Five marbles come along one by one and bounce off the giant. A raised bridge lets them gather, and
 * when the keeper (a bowling ball on its own slow belt) reaches the switch, they all go at once and knock him over.
 * Trap: two rails fill the gap just as well, then every marble knocks on its own.
 */
export const level81: LevelDef = {
  n: 81, world: 'dachboden', title: 'Alle zusammen',
  goalText: 'Bring die Glocke zum Läuten.',
  story: 'Vor der hochgeklappten Brücke warteten fünf Radfahrer. Jeden für sich hätte man überhört. Dann ging sie herunter, und sie klingelten alle zusammen.',
  goal: [{ part: 'glocke', state: 'done' }],
  fixed: [
    // The cyclists: they arrive one at a time
    { id: 'band1', part: 'foerderband', x: -0.9, y: 0.1, z: -0.4, yaw: 0, params: { channel: 'blau', dauer: true } },
    { id: 'band2', part: 'foerderband', x: -0.4, y: 0.1, z: -0.4, yaw: 0, params: { channel: 'blau', dauer: true } },
    { id: 'm1', part: 'murmel', x: -0.2, y: 0.2, z: -0.4, yaw: 0 },
    { id: 'm2', part: 'murmel', x: -0.4, y: 0.2, z: -0.4, yaw: 0 },
    { id: 'm3', part: 'murmel', x: -0.6, y: 0.2, z: -0.4, yaw: 0 },
    { id: 'm4', part: 'murmel', x: -0.8, y: 0.2, z: -0.4, yaw: 0 },
    { id: 'm5', part: 'murmel', x: -1.0, y: 0.2, z: -0.4, yaw: 0 },
    { id: 'kurve1', part: 'kurve', x: 0, y: 0.15, z: -0.4, yaw: 0, params: { richtung: 'rechts' } },
    { id: 'kurve2', part: 'kurve', x: 0, y: 0.1, z: -0.1, yaw: 270, params: { richtung: 'links' } },
    { id: 'riese', part: 'dominoriese', x: 0.9, y: 0, z: -0.1, yaw: 0 },
    // No room for the bridge across the road: lowered there it squeezed a marble against the giant and tipped him over
    { id: 'poller1', part: 'kaktus', x: 0.8, y: 0, z: 0.05, yaw: 0 },
    { id: 'poller2', part: 'kaktus', x: 0.8, y: 0, z: -0.25, yaw: 0 },
    // Up on a box: single marbles that lose their way roll slowly across the table and used to touch the bell
    { id: 'kasten', part: 'podest', x: 1.15, y: 0, z: -0.1, yaw: 90, params: { hoehe: 0.1 } },
    { id: 'glocke', part: 'glocke', x: 1.15, y: 0.1, z: -0.1, yaw: 0 },
    // The bridge keeper takes his time
    { id: 'band3', part: 'foerderband', x: -0.95, y: 0, z: 0.45, yaw: 0, params: { channel: 'blau', dauer: true } },
    { id: 'band4', part: 'foerderband', x: -0.45, y: 0, z: 0.45, yaw: 0, params: { channel: 'blau', dauer: true } },
    { id: 'waerter', part: 'bowlingkugel', x: -1.1, y: 0.1, z: 0.45, yaw: 0 },
    { id: 'schalter', part: 'schalter', x: 0.25, y: 0, z: 0.45, yaw: 0, params: { channel: 'rot' } },
  ],
  inventory: [
    { part: 'klappbruecke', count: 1, params: { channel: 'rot', ruhe: 'oben' } },
    { part: 'schiene', count: 2 },
  ],
  solution: [
    { part: 'klappbruecke', x: 0.3, y: 0.05, z: -0.1, yaw: 0, params: { channel: 'rot', ruhe: 'oben' } },
    { part: 'schiene', x: 0.6, y: 0, z: -0.1, yaw: 0 },
  ],
  hints: [
    'Eine Murmel allein ist dem Riesendomino zu leicht. Fünf zusammen nicht. Sie müssten nur aufeinander warten.',
    'Die Klappbrücke steht oben, bis die Bowlingkugel vorn den roten Schalter umlegt. So lange sammeln sich die Murmeln davor.',
    'Die Klappbrücke kommt gleich hinter die Kurve, auf 5 cm. Eine Schiene schließt die Lücke bis zum Riesendomino. Die zweite Schiene bleibt übrig.',
  ],
  parParts: 2,
  camera: { target: [0, 0.05, 0], azimuth: 0, polar: 50, distance: 2.6 },
  timeout: 14,
};
