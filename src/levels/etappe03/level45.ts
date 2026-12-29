import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: a trapeze of magnets. The red current comes only for a moment, while the marble crosses the plate: the first magnet
 * lets go, one that rests "off" catches the ball in this moment, and when it goes off again, the next one is already
 * holding on. That one must hang on the blue cable, so that the dominoes can make it let go later.
 * Trap: all of them set alike let go at the same time, and the ball ends up among the cacti. All on red: it never comes down.
 */
export const level45: LevelDef = {
  n: 45, world: 'kueche', title: 'Am Trapez',
  goalText: 'Bring das Grammophon zum Spielen.',
  story: 'Im Zirkus am Hafen lässt immer einer los, und im selben Moment greift der Nächste zu. Man darf nur nicht zu zweit loslassen.',
  goal: [{ part: 'grammophon', state: 'done' }],
  fixed: [
    // Way down to the plate: fast enough to roll across it, so red is on for a moment only. The step behind it keeps the
    // marble from coming back.
    { id: 'band', part: 'foerderband', x: -1.05, y: 0.3, z: 0, yaw: 270, params: { channel: 'gruen', dauer: true } },
    { id: 'murmel', part: 'murmel', x: -1.05, y: 0.4, z: -0.2, yaw: 0 },
    { id: 'bahn1', part: 'kurve', x: -1.05, y: 0.35, z: 0.4, yaw: 270, params: { richtung: 'links' } },
    { id: 'bahn2', part: 'rampe', x: -0.65, y: 0.1, z: 0.4, yaw: 0, params: { groesse: 'gross' } },
    { id: 'podest', part: 'podest', x: -0.25, y: 0, z: 0.4, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'platte', part: 'druckplatte', x: -0.25, y: 0.1, z: 0.4, yaw: 0, params: { channel: 'rot', gewicht: 0.2 } },
    { id: 'reihe1', part: 'dominoreihe', x: 0.3, y: 0, z: 0.4, yaw: 0 },
    { id: 'reihe2', part: 'dominoreihe', x: 0.6, y: 0, z: 0.4, yaw: 0 },
    { id: 'schalter1', part: 'schalter', x: 0.85, y: 0, z: 0.4, yaw: 0, params: { channel: 'blau' } },
    // The trapeze
    { id: 'magnet', part: 'magnet', x: -0.55, y: 0, z: -0.15, yaw: 0, params: { channel: 'rot', ruhe: 'an' } },
    { id: 'kugel', part: 'stahlkugel', x: -0.55, y: 0.35, z: -0.15, yaw: 0 },
    { id: 'kaktus1', part: 'kaktus', x: -0.45, y: 0, z: -0.1, yaw: 0 },
    { id: 'kaktus2', part: 'kaktus', x: -0.3, y: 0, z: -0.15, yaw: 0 },
    { id: 'rampe', part: 'rampe', x: 0.05, y: 0, z: -0.15, yaw: 0, params: { groesse: 'gross' } },
    // To the gramophone
    { id: 'riese', part: 'dominoriese', x: 0.45, y: 0, z: -0.15, yaw: 0 },
    { id: 'reihe3', part: 'dominoreihe', x: 0.75, y: 0, z: -0.15, yaw: 0 },
    { id: 'kurve', part: 'dominokurve', x: 1.05, y: 0, z: -0.15, yaw: 0, params: { richtung: 'rechts' } },
    { id: 'reihe4', part: 'dominoreihe', x: 1.05, y: 0, z: 0.15, yaw: 270 },
    { id: 'schalter2', part: 'schalter', x: 1.05, y: 0, z: 0.4, yaw: 270, params: { channel: 'gelb' } },
    { id: 'grammophon', part: 'grammophon', x: 0.7, y: 0, z: 0.1, yaw: 0, params: { channel: 'gelb' } },
  ],
  inventory: [{ part: 'magnet', count: 2, preset: { channel: 'rot', ruhe: 'an' } }],
  solution: [
    { part: 'magnet', x: -0.35, y: 0, z: -0.15, yaw: 0, params: { channel: 'rot', ruhe: 'aus' } },
    { part: 'magnet', x: -0.15, y: 0, z: -0.15, yaw: 0, params: { channel: 'blau', ruhe: 'an' } },
  ],
  hints: [
    'Rot kommt nur einen Augenblick lang. Der erste Magnet lässt dabei los, und in genau diesem Augenblick muss ein anderer zugreifen.',
    'Ein Magnet kann in Ruhe festhalten oder aus sein. Der in der Mitte ist rot und in Ruhe aus. Der letzte hält immer fest und lässt erst los, wenn Blau kommt.',
    'Beide Magneten kommen in eine Reihe mit dem ersten, jeweils 20 cm weiter rechts. Der linke ist rot und in Ruhe aus. Der rechte steht über dem hohen Ende der Rampe, ist blau und hält in Ruhe fest.',
  ],
  parParts: 2, timeout: 12,
  camera: { target: [0, 0.15, 0.05], azimuth: 8, polar: 56, distance: 2.6 },
};
