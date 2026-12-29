import type { LevelDef } from '../../sim/types.ts';

/**
 * False alarm (from the Zaporozhian Cossacks: the river mouth was barred, they got through by cunning). A guard with an ear trumpet, a
 * laser and a cannon shoots at whatever rings at the gate, but there is only one ball in the cannon. Idea: make a noise beforehand.
 * The steel ball is on its way to nowhere, sent round the corner to the spare bell it fires the cannon while the gate is still empty.
 */
export const level68: LevelDef = {
  n: 68, world: 'sternwarte', title: 'Falscher Alarm',
  goalText: 'Bring die Glühlampe zum Leuchten.',
  story: 'Vor dem Schloss steht eine Wache, die auf jedes Geräusch schießt. Sie hat allerdings nur eine einzige Kugel. Ich habe mich erst einmal woanders geräuspert.',
  goal: [{ part: 'lampe', state: 'done' }],
  fixed: [
    // The long way to the gate
    { id: 'band1', part: 'foerderband', x: -0.85, y: 0.3, z: -0.45, yaw: 0, params: { channel: 'blau', dauer: true } },
    { id: 'band2', part: 'foerderband', x: -0.35, y: 0.3, z: -0.45, yaw: 0, params: { channel: 'blau', dauer: true } },
    { id: 'kugel', part: 'murmel', x: -1.0, y: 0.4, z: -0.45, yaw: 0 },
    { id: 'bahn1', part: 'schiene', x: 0.05, y: 0.35, z: -0.45, yaw: 0 },
    { id: 'bahn2', part: 'schiene', x: 0.35, y: 0.3, z: -0.45, yaw: 0 },
    // The gate: the bell stops the ball, it drops onto the belt. The rail ends close to the bell, so that no slow ball slips by
    // unheard, and so low that no other bell fits under it. The block fills the podest: the curve of dominoes would stand on its edge.
    { id: 'torpodest', part: 'podest', x: 0.75, y: 0, z: -0.45, yaw: 90, params: { hoehe: 0.3 } },
    { id: 'torklotz', part: 'klotz', x: 0.8, y: 0.3, z: -0.45, yaw: 0 },
    { id: 'torglocke', part: 'glocke', x: 0.65, y: 0.3, z: -0.45, yaw: 0 },
    { id: 'torband', part: 'foerderband', x: 0.55, y: 0.15, z: -0.25, yaw: 270, params: { channel: 'blau', dauer: true } },
    // Behind the gate the road goes on to the switch. A basket would not do: it also counts a stray cannonball.
    { id: 'weiter1', part: 'kurve', x: 0.55, y: 0.2, z: 0.15, yaw: 270, params: { richtung: 'rechts' } },
    { id: 'weiter2', part: 'schiene', x: 0.25, y: 0.15, z: 0.15, yaw: 180 },
    { id: 'weiter3', part: 'schiene', x: -0.05, y: 0.1, z: 0.15, yaw: 180 },
    { id: 'sockel1', part: 'klotz', x: -0.25, y: 0, z: 0.15, yaw: 0 },
    { id: 'sockel2', part: 'klotz', x: -0.35, y: 0, z: 0.15, yaw: 0 },
    { id: 'schalter', part: 'schalter', x: -0.3, y: 0.1, z: 0.15, yaw: 180, params: { channel: 'gelb' } },
    { id: 'lampe', part: 'lampe', x: -0.75, y: 0, z: 0.15, yaw: 0, params: { channel: 'gelb' } },
    // The guard: ear, laser, candle, cannon, all of them so close together that nothing can be put in between
    { id: 'ohr', part: 'hoerrohr', x: 0.9, y: 0, z: -0.3, yaw: 90, params: { channel: 'rot', weite: 0.6 } },
    { id: 'wall2', part: 'podest', x: 0, y: 0, z: -0.2, yaw: 0, params: { hoehe: 0.2 } },
    { id: 'wall3', part: 'podest', x: 0.3, y: 0, z: -0.2, yaw: 0, params: { hoehe: 0.2 } },
    { id: 'laser', part: 'laser', x: -0.05, y: 0.2, z: -0.2, yaw: 0, params: { channel: 'rot', dauer: false } },
    { id: 'kerze', part: 'kerze', x: 0.1, y: 0.2, z: -0.2, yaw: 0, params: { an: false } },
    { id: 'kanone', part: 'kanone', x: 0.3, y: 0.2, z: -0.2, yaw: 0, params: { winkel: 0 } },
    // A ball on its way to nowhere
    { id: 'weg1', part: 'schiene', x: 0.25, y: 0.1, z: 0.45, yaw: 0 },
    { id: 'weg2', part: 'schiene', x: 0.55, y: 0.05, z: 0.45, yaw: 0 },
    { id: 'nachzuegler', part: 'stahlkugel', x: 0.15, y: 0.15, z: 0.45, yaw: 0 },
  ],
  inventory: [{ part: 'dominokurve', count: 1, params: { richtung: 'links' } }, { part: 'glocke', count: 1 }],
  solution: [
    { part: 'dominokurve', x: 0.9, y: 0, z: 0.45, yaw: 0, params: { richtung: 'links' } },
    { part: 'glocke', x: 0.9, y: 0, z: 0.2, yaw: 0 },
  ],
  hints: [
    'Läutet die Glocke am Tor, hört es die Wache und schießt. In der Kanone steckt aber nur eine einzige Kugel.',
    'Hat die Kanone schon geschossen, bevor die Glasmurmel kommt, kann ihr nichts mehr passieren. Die Stahlkugel vorn rollt sowieso ins Leere. Sie könnte für die Wache läuten, aber dort vorn hört sie niemand.',
    'Die Dominokurve steht vorn rechts, wo die Stahlkugel von den Schienen rollt, und führt nach hinten. Hinter ihren letzten Stein kommt die Glocke.',
  ],
  parParts: 2,
  camera: { target: [0, 0.2, 0], azimuth: 10, polar: 52, distance: 2.6 },
  timeout: 16,
};
