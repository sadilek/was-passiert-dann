import type { LevelDef } from '../../sim/types.ts';

/**
 * Idea: steep first. Four pieces fit in any order and lead to the same height, but speed gained at the start is kept all the way.
 * The steel ball on the front track raises the bridge; only the marble with the big ramp first is across by then.
 * Trap: the big ramp right in front of the bridge, for a final sprint.
 */
export const level84: LevelDef = {
  n: 84, world: 'dachboden', title: 'Erst steil',
  goalText: 'Bring das Grammophon zum Spielen.',
  story: 'Zwei Radfahrer wollten noch über die Brücke. Der eine trat gleich am Anfang kräftig, der andere hob sich das für den Schluss auf. Er steht noch da.',
  goal: [{ part: 'grammophon', state: 'done' }],
  fixed: [
    // The marble's road: four pieces are missing, then the bridge and round the corner
    { id: 'band1', part: 'foerderband', x: -0.95, y: 0.4, z: -0.35, yaw: 0, params: { channel: 'blau', dauer: true } },
    { id: 'murmel', part: 'murmel', x: -1.05, y: 0.5, z: -0.35, yaw: 0 },
    // Two houses under the road: a marble that falls through a gap stays near it
    { id: 'haus1', part: 'podest', x: -0.3, y: 0, z: -0.35, yaw: 90, params: { hoehe: 0.2 } },
    { id: 'haus2', part: 'podest', x: 0.25, y: 0, z: -0.35, yaw: 90, params: { hoehe: 0.1 } },
    { id: 'bruecke', part: 'klappbruecke', x: 0.85, y: 0.05, z: -0.35, yaw: 0, params: { channel: 'rot', ruhe: 'unten' } },
    { id: 'kurve', part: 'kurve', x: 1.15, y: 0, z: -0.35, yaw: 0, params: { richtung: 'rechts' } },
    // Lap of honour: the marble starts a belt, the car on it drives back through the middle to the music
    { id: 'schalter1', part: 'schalter', x: 1.15, y: 0, z: 0, yaw: 270, params: { channel: 'gelb' } },
    { id: 'band3', part: 'foerderband', x: 0.75, y: 0, z: 0, yaw: 180, params: { channel: 'gelb', dauer: false } },
    { id: 'auto', part: 'aufziehauto', x: 0.8, y: 0.1, z: 0, yaw: 180 },
    // A marble that drops straight off the belt used to roll to the switch in front of it on its own
    { id: 'zaun', part: 'bande', x: -0.55, y: 0, z: -0.15, yaw: 90 },
    { id: 'schalter3', part: 'schalter', x: -0.55, y: 0, z: 0, yaw: 180, params: { channel: 'gruen' } },
    { id: 'grammophon', part: 'grammophon', x: -0.95, y: 0, z: 0, yaw: 0, params: { channel: 'gruen' } },
    // The rival: he always takes the same time to the switch that raises the bridge
    { id: 'band2', part: 'foerderband', x: -0.95, y: 0.1, z: 0.35, yaw: 0, params: { channel: 'blau', dauer: true } },
    { id: 'rivale', part: 'stahlkugel', x: -1.15, y: 0.2, z: 0.35, yaw: 0 },
    { id: 'bahn1', part: 'rampe', x: -0.55, y: 0.1, z: 0.35, yaw: 0, params: { groesse: 'klein' } },
    { id: 'bahn2', part: 'schiene', x: -0.25, y: 0.05, z: 0.35, yaw: 0 },
    { id: 'bahn3', part: 'schiene', x: 0.05, y: 0, z: 0.35, yaw: 0 },
    { id: 'schalter2', part: 'schalter', x: 0.3, y: 0, z: 0.35, yaw: 0, params: { channel: 'rot' } },
  ],
  inventory: [{ part: 'schiene', count: 3 }, { part: 'rampe', count: 1, params: { groesse: 'gross' } }],
  solution: [
    { part: 'rampe', x: -0.45, y: 0.25, z: -0.35, yaw: 0, params: { groesse: 'gross' } },
    { part: 'schiene', x: -0.05, y: 0.2, z: -0.35, yaw: 0 },
    { part: 'schiene', x: 0.25, y: 0.15, z: -0.35, yaw: 0 },
    { part: 'schiene', x: 0.55, y: 0.1, z: -0.35, yaw: 0 },
  ],
  hints: [
    'Alle vier Stücke passen, in jeder Reihenfolge. Es kommt nur darauf an, wer zuerst an der Brücke ist, die Murmel oder die Stahlkugel.',
    'Wer am Anfang Schwung holt, hat ihn den ganzen Weg lang. Wer ihn erst am Ende holt, ist bis dahin langsam gerollt.',
    'Die große Rampe kommt gleich hinter das Förderband, auf 25 cm. Dahinter folgen die drei Schienen auf 20, 15 und 10 cm bis zur Brücke.',
  ],
  parParts: 4,
  camera: { target: [0, 0.15, 0], azimuth: -10, polar: 55, distance: 2.7 },
  timeout: 12,
};
