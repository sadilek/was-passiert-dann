import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: leave the hole open. The bowling ball rolls along a raised road from left to right and hops over a gap of 10 cm; the marble
 * has to cross underneath, from the back to the front, and that gap is its only way through. Trap: close the road completely,
 * the two wooden blocks fill the hole perfectly, and the marble stops at the wall.
 */
export const level87: LevelDef = {
  n: 87, world: 'dachboden', title: 'Mut zur Lücke',
  goalText: 'Weck den Blechroboter und bring das Grammophon zum Spielen.',
  story: 'In unserer Straße fehlt ein Stein. Der Milchwagen fährt darüber und merkt nichts. Seit gestern wohnt dahinter ein Igel, der findet die Straße sehr gelungen.',
  goal: [{ part: 'roboter', state: 'done' }, { part: 'grammophon', state: 'done' }],
  fixed: [
    // The path for the small one: she goes first and starts the belt of the big one
    { id: 'band1', part: 'foerderband', x: -0.2, y: 0.05, z: -0.45, yaw: 0, params: { channel: 'blau', dauer: true } },
    { id: 'kleine', part: 'murmel', x: -0.35, y: 0.15, z: -0.45, yaw: 0 },
    { id: 'kurve', part: 'kurve', x: 0.2, y: 0.1, z: -0.45, yaw: 0, params: { richtung: 'rechts' } },
    { id: 'schalter', part: 'schalter', x: 0.2, y: 0, z: 0.4, yaw: 270, params: { channel: 'gelb' } },
    { id: 'grammophon', part: 'grammophon', x: -0.3, y: 0, z: 0.4, yaw: 0, params: { channel: 'gelb' } },
    // The road for the big one
    { id: 'band2', part: 'foerderband', x: -1.0, y: 0.2, z: 0, yaw: 0, params: { channel: 'gelb', dauer: false } },
    { id: 'dicke', part: 'bowlingkugel', x: -0.95, y: 0.3, z: 0, yaw: 0 },
    { id: 'rampe', part: 'rampe', x: -0.6, y: 0.2, z: 0, yaw: 0, params: { groesse: 'klein' } },
    { id: 'strasse1', part: 'podest', x: -0.3, y: 0, z: 0, yaw: 0, params: { hoehe: 0.2 } },
    { id: 'strasse2', part: 'podest', x: 0.7, y: 0, z: 0, yaw: 0, params: { hoehe: 0.2 } },
    { id: 'strasse3', part: 'podest', x: 1.0, y: 0, z: 0, yaw: 0, params: { hoehe: 0.2 } },
    { id: 'roboter', part: 'roboter', x: 1.0, y: 0.2, z: 0, yaw: 0, params: { channel: 'rot' } },
  ],
  inventory: [
    { part: 'podest', count: 2, params: { hoehe: 0.2 } }, { part: 'klotz', count: 2 },
  ],
  solution: [
    { part: 'podest', x: 0, y: 0, z: 0, yaw: 0, params: { hoehe: 0.2 } },
    { part: 'podest', x: 0.4, y: 0, z: 0, yaw: 0, params: { hoehe: 0.2 } },
  ],
  hints: [
    'Die Straße muss nicht dicht sein. Die Bowlingkugel ist so groß, dass sie über ein schmales Loch einfach hinwegrollt.',
    'Die Murmel will quer unter der Straße hindurch, von hinten nach vorn zum Schalter. Genau auf ihrem Weg muss das Loch bleiben.',
    'Das eine Podest schließt links bündig an die Straße an, das andere rechts. Dazwischen bleiben 10 cm frei, dort rollt die Murmel durch. Die Holzklötze bleiben im Regal.',
  ],
  parParts: 2,
  camera: { target: [0, 0.1, 0], azimuth: 18, polar: 45, distance: 2.5 },
  timeout: 12,
};
