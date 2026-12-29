import type { LevelDef } from '../sim/types.ts';

/**
 * Idea: destroying can be triggering. The dominoes stand on the shelf, out of reach. The balloon rises past it, the fan has
 * to push it in over the edge, and the cactus must stand where the bang reaches the stones. A cactus above the balloon pops
 * it too early, a fan on the table only blows it against the side of the shelf.
 */
export const level12: LevelDef = {
  n: 12, world: 'kueche', title: 'Luftpost',
  goalText: 'Bring das Grammophon zum Spielen.',
  story: 'Die Dominos stehen im Regal, weil ich dort oben nicht mehr Staub wischen wollte. Jetzt komme ich nicht heran. Der Ballon schon.',
  goal: [{ part: 'grammophon', state: 'done' }],
  fixed: [
    { id: 'startband1', part: 'foerderband', x: -0.65, y: 0.1, z: -0.35, yaw: 180, params: { channel: 'blau', dauer: true } },
    { id: 'startkugel', part: 'stahlkugel', x: -0.5, y: 0.2, z: -0.35, yaw: 0 },
    { id: 'start1', part: 'kurve', x: -1.05, y: 0.1, z: -0.35, yaw: 180, params: { richtung: 'links' } },
    { id: 'startband2', part: 'foerderband', x: -1.05, y: 0, z: 0.05, yaw: 270, params: { channel: 'blau', dauer: true } },
    { id: 'start2', part: 'kurve', x: -1.05, y: 0, z: 0.45, yaw: 270, params: { richtung: 'links' } },
    { id: 'stein1', part: 'domino', x: -0.85, y: 0, z: 0.45, yaw: 0 },
    { id: 'stein2', part: 'domino', x: -0.8, y: 0, z: 0.45, yaw: 0 },
    { id: 'zweig1', part: 'domino', x: -0.75, y: 0, z: 0.4, yaw: 0 },
    { id: 'zweig2', part: 'domino', x: -0.7, y: 0, z: 0.4, yaw: 0 },
    { id: 'schalter', part: 'schalter', x: -0.55, y: 0, z: 0.4, yaw: 0, params: { channel: 'rot' } },
    { id: 'stein3', part: 'domino', x: -0.75, y: 0, z: 0.5, yaw: 0 },
    { id: 'stein4', part: 'domino', x: -0.7, y: 0, z: 0.5, yaw: 0 },
    { id: 'stein5', part: 'domino', x: -0.65, y: 0, z: 0.5, yaw: 0 },
    { id: 'stein6', part: 'domino', x: -0.6, y: 0, z: 0.5, yaw: 0 },
    { id: 'stein7', part: 'domino', x: -0.55, y: 0, z: 0.5, yaw: 0 },
    { id: 'steinkurve', part: 'dominokurve', x: -0.35, y: 0, z: 0.5, yaw: 0, params: { richtung: 'links' } },
    { id: 'ballon', part: 'ballon', x: -0.35, y: 0, z: 0, yaw: 0, params: { faden: 0.2 } },
    // The shelf
    { id: 'regal1', part: 'podest', x: 0.25, y: 0, z: 0, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'regal2', part: 'podest', x: 0.55, y: 0, z: 0, yaw: 0, params: { hoehe: 0.4 } },
    { id: 'regal3', part: 'podest', x: 0.25, y: 0.4, z: 0, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'regal4', part: 'podest', x: 0.55, y: 0.4, z: 0, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'reihe', part: 'dominoreihe', x: 0.45, y: 0.5, z: 0, yaw: 0 },
    // Steel: a marble would roll off in the wind of the fan alone, without balloon and cactus
    { id: 'kugel', part: 'stahlkugel', x: 0.65, y: 0.5, z: 0, yaw: 0 },
    // Down and around to the front
    { id: 'bahn1', part: 'kurve', x: 0.85, y: 0.4, z: 0, yaw: 0, params: { richtung: 'rechts' } },
    { id: 'bahn2', part: 'rampe', x: 0.85, y: 0.3, z: 0.3, yaw: 270, params: { groesse: 'klein' } },
    { id: 'bahn3', part: 'kurve', x: 0.85, y: 0.25, z: 0.6, yaw: 270, params: { richtung: 'rechts' } },
    { id: 'band', part: 'foerderband', x: 0.45, y: 0.15, z: 0.6, yaw: 180, params: { channel: 'blau', dauer: true } },
    { id: 'bahn4', part: 'rampe', x: 0.05, y: 0.1, z: 0.6, yaw: 180, params: { groesse: 'klein' } },
    { id: 'schalter2', part: 'schalter', x: -0.3, y: 0, z: 0.6, yaw: 180, params: { channel: 'gelb' } },
    { id: 'grammophon', part: 'grammophon', x: 0.2, y: 0, z: 0.3, yaw: 0, params: { channel: 'gelb' } },
  ],
  inventory: [
    { part: 'schere', count: 1 }, { part: 'ventilator', count: 1, params: { channel: 'rot' } }, { part: 'podest', count: 1, preset: { hoehe: 0.1 } }, { part: 'kaktus', count: 1 },
  ],
  solution: [
    { part: 'schere', x: -0.35, y: 0, z: 0.15, yaw: 90 },
    { part: 'podest', x: -0.75, y: 0, z: 0, yaw: 0, params: { hoehe: 0.3 } },
    { part: 'ventilator', x: -0.75, y: 0.3, z: 0, yaw: 0, params: { channel: 'rot' } },
    { part: 'kaktus', x: 0.2, y: 0.5, z: 0, yaw: 0 },
  ],
  hints: [
    'An die Steine auf den Podesten kommt nichts heran, was rollt. Aber was dort oben platzt, wirft sie um.',
    'Losgeschnitten steigt der Ballon an den Podesten vorbei. Der Ventilator schiebt ihn hinüber, wenn er selbst hoch genug steht.',
    'Die Schere vor den Ballon, dorthin, wo die Dominokurve endet, die Klingen am Faden. Links vom Ballon ein Podest mit 30 cm Höhe, darauf der Ventilator. Der Kaktus kommt nach oben auf die Podeste, zwischen Kante und Steine.',
  ],
  parParts: 4,
  camera: { target: [0, 0.25, 0.05], azimuth: 10, polar: 58, distance: 2.6 },
  timeout: 16,
};
