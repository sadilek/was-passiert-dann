import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: the points send every other ball to the right side, so somebody has to go between the two steel balls. There is no
 * room behind the first one, but in the paternoster one can wait: as long as the exit is taken, it goes round and round.
 * Trap: the marble on the belt; there is only room in front of the steel ball, and then she takes the wrong side herself.
 * The marble is too light for both plates: laid down right in front of them it does not help.
 */
export const level79: LevelDef = {
  n: 79, world: 'werkstatt', title: 'Besetzt',
  goalText: 'Schalte beide Lampen ein.',
  story: 'Im Kaffeehaus waren alle Stühle besetzt. Ich bin um den Häuserblock gegangen, dann noch einmal. Beim vierten Mal war einer frei.',
  goal: [{ part: 'lampe1', state: 'done' }, { part: 'lampe2', state: 'done' }],
  fixed: [
    { id: 'aufzug', part: 'paternoster', x: -0.6, y: 0, z: 0, yaw: 0 },
    { id: 'band', part: 'foerderband', x: -0.25, y: 0.4, z: 0, yaw: 0, params: { dauer: false, channel: 'blau' } },
    { id: 'kugel1', part: 'stahlkugel', x: -0.5, y: 0.5, z: 0, yaw: 0 },
    { id: 'schlange', part: 'schiene', x: -0.9, y: 0, z: 0, yaw: 0 },
    { id: 'kugel2', part: 'stahlkugel', x: -1.0, y: 0.05, z: 0, yaw: 0 },
    // The clock gives the belt its turn when everybody is on board.
    { id: 'bahn', part: 'schiene', x: -1.05, y: 0, z: 0.45, yaw: 0 },
    { id: 'bote', part: 'murmel', x: -1.15, y: 0.05, z: 0.45, yaw: 0 },
    { id: 'wecker', part: 'wecker', x: -0.6, y: 0, z: 0.45, yaw: 0, params: { sekunden: 5, ausgang: 'blau' } },
    { id: 'weiche1', part: 'weiche', x: 0.15, y: 0.45, z: 0, yaw: 0, params: { start: 'rechts' } },
    { id: 'weiche2', part: 'weiche', x: 0.15, y: 0.4, z: 0.3, yaw: 270, params: { start: 'links' } },
    { id: 'turml', part: 'podest', x: -0.15, y: 0, z: 0.3, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'plattel', part: 'druckplatte', x: -0.15, y: 0.4, z: 0.3, yaw: 180, params: { channel: 'rot', gewicht: 1 } },
    { id: 'lampe1', part: 'lampe', x: 0.8, y: 0, z: -0.15, yaw: 0, params: { channel: 'rot' } },
    { id: 'turmr', part: 'podest', x: 0.45, y: 0, z: 0.3, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'platter', part: 'druckplatte', x: 0.45, y: 0.4, z: 0.3, yaw: 0, params: { channel: 'gelb', gewicht: 1 } },
    // A lamp only listens to the current. The tin robot also woke up when a ball rolled off the tower onto him.
    { id: 'lampe2', part: 'lampe', x: 0.85, y: 0, z: 0.3, yaw: 0, params: { channel: 'gelb' } },
  ],
  inventory: [{ part: 'gummiball', count: 1 }, { part: 'murmel', count: 1 }],
  solution: [{ part: 'murmel', x: -0.85, y: 0.05, z: 0, yaw: 0 }],
  hints: [
    'Auf beiden Platten muss eine Stahlkugel landen. Die Weiche hinter dem Förderband schickt aber nur jede zweite Kugel zu ihnen.',
    'Zwischen die beiden Stahlkugeln gehört noch jemand. Auf dem Förderband ist dafür kein Platz. Aber im Paternoster kann man warten: Wer oben nicht hinauskann, fährt noch eine Runde.',
    'Leg die Murmel auf die Schiene vor dem Paternoster, zwischen die Tür und die zweite Stahlkugel. Der Gummiball ist zu dick für den Paternoster.',
  ],
  parParts: 1, timeout: 25,
  camera: { target: [0, 0.3, 0], azimuth: 28, polar: 52, distance: 2.6, upright: { azimuth: -40, polar: 38 } },
};
