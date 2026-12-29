import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: one and the same track is a road on top and a roof below.
 * Trap: there are three ways of the same length to the basket, only one of them keeps the candle dry.
 */
export const level44: LevelDef = {
  n: 44, world: 'kueche', title: 'Trockenen Fußes',
  goalText: 'Bring die Murmel in den Korb und läute die Glocke.',
  story: 'Hier regnet es selten, aber dann alles auf einmal. Ich stand unter einer Brücke und blieb trocken. Oben fuhr die Straßenbahn und hat davon nichts gemerkt.',
  goal: [{ part: 'korb', state: 'done' }, { part: 'glocke', state: 'done' }],
  fixed: [
    // The high road: it begins at the back left, four tiles to the basket are missing
    { id: 'anfang', part: 'schiene', x: -0.45, y: 0.4, z: -0.3, yaw: 0 },
    { id: 'murmel', part: 'murmel', x: -0.55, y: 0.45, z: -0.3, yaw: 0 },
    { id: 'korb', part: 'korb', x: 0.8, y: 0, z: 0, yaw: 0, params: { anzahl: 1 } },
    // The can pours on the candle as soon as the machine starts
    { id: 'podest', part: 'podest', x: -0.1, y: 0, z: 0.2, yaw: 0, params: { hoehe: 0.2 } },
    { id: 'kanne', part: 'giesskanne', x: -0.1, y: 0.2, z: 0.2, yaw: 45 },
    { id: 'rampe', part: 'rampe', x: -0.35, y: 0.2, z: 0.45, yaw: 45, params: { groesse: 'klein' } },
    { id: 'kugel1', part: 'stahlkugel', x: -0.4, y: 0.3, z: 0.5, yaw: 0 },
    // The candle has to melt the ice in front of the second ball
    { id: 'kerze', part: 'kerze', x: 0.1, y: 0, z: 0, yaw: 0, params: { an: true } },
    { id: 'eis', part: 'eisblock', x: 0.1, y: 0, z: -0.1, yaw: 0 },
    { id: 'rampe2', part: 'schiene', x: -0.1, y: 0, z: -0.1, yaw: 0 },
    { id: 'kugel2', part: 'stahlkugel', x: -0.2, y: 0.05, z: -0.1, yaw: 0 },
    { id: 'glocke', part: 'glocke', x: 0.5, y: 0, z: 0.4, yaw: 0 },
  ],
  inventory: [
    { part: 'schiene', count: 2 },
    { part: 'kurve', count: 1, params: { richtung: 'links' } }, { part: 'kurve', count: 1, params: { richtung: 'rechts' } }, { part: 'bande', count: 1 },
  ],
  solution: [
    { part: 'kurve', x: -0.15, y: 0.35, z: -0.3, yaw: 0, params: { richtung: 'rechts' } },
    { part: 'kurve', x: -0.15, y: 0.3, z: 0, yaw: 270, params: { richtung: 'links' } },
    { part: 'schiene', x: 0.15, y: 0.25, z: 0, yaw: 0 },
    { part: 'schiene', x: 0.45, y: 0.2, z: 0, yaw: 0 },
    { part: 'bande', x: 0.55, y: 0, z: -0.1, yaw: 225 },
  ],
  hints: [
    'Die Gießkanne löscht die Kerze, bevor das Eis geschmolzen ist. Die Kerze braucht ein Dach.',
    'Eine Schiene ist oben eine Straße und unten ein Dach. Drei gleich lange Wege führen zum Korb, aber nur einer davon über die Kerze.',
    'Zuerst kommen die beiden Kurven, gleich hinter der oberen Schiene, die erste biegt nach vorn ab. Dann führen die beiden Schienen geradeaus über die Kerze zum Korb. Die Bande lenkt unten die Stahlkugel nach vorn zur Glocke.',
  ],
  parParts: 5, timeout: 14,
  camera: { target: [0.15, 0.15, 0], azimuth: 10, polar: 58, distance: 2.4 },
};
