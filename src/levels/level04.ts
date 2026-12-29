import type { LevelDef, Placement } from '../sim/types.ts';

/**
 * Cabinets, 0.4 high, set up as a fork: a head on the left and two arms with a gully between them. The gully keeps the giant
 * out of the middle, from where it would reach both fixed rows on its own.
 */
const cabinet = (x: number, z: number, yaw: number) => ({ x, z, yaw });
const stage: Placement[] = [
  cabinet(-0.3, -0.2, 0), cabinet(-0.3, 0, 0), cabinet(-0.3, 0.2, 0),
  ...[-0.2, 0.2].flatMap((z) => [cabinet(-0.05, z, 90), cabinet(0.15, z, 90), cabinet(0.35, z, 90), cabinet(0.6, z, 0)]),
].map((c, i) => ({ id: `kommode${i + 1}`, part: 'podest', y: 0, params: { hoehe: 0.4 }, ...c }));

/**
 * Idea: one cause, two effects. Without the giant the ball rolls between the rows into the gully; the giant is the
 * only thing wide enough to fall on both rows. Trap: both rows used up for one branch.
 */
export const level04: LevelDef = {
  n: 4, world: 'werkstatt', title: 'Zwei auf einen Streich',
  goalText: 'Läute die Glocke und bring die Murmel in den Korb, beides in einem Lauf.',
  story: 'Eine Kugel, zwei Aufgaben. Der große Stein ist mir neulich auf den Fuß gefallen. Auf beide, genau genommen.',
  goal: [{ part: 'glocke', state: 'done' }, { part: 'korb', state: 'done' }],
  fixed: [
    { id: 'kugel', part: 'stahlkugel', x: -0.9, y: 0.55, z: -0.4, yaw: 0 },
    { id: 'bahn1', part: 'schiene', x: -0.9, y: 0.5, z: -0.3, yaw: 270 },
    { id: 'bahn2', part: 'kurve', x: -0.9, y: 0.45, z: 0, yaw: 270, params: { richtung: 'links' } },
    { id: 'bahn3', part: 'schiene', x: -0.6, y: 0.4, z: 0, yaw: 0 },
    ...stage,
    // Gate for the giant: across the track, right in the middle, with a lane behind it. Without the lane one could do with less: the
    // giant, or a row of dominoes instead of it, stood askew there, fell to one side and sent the ball to the other; and from the
    // edge of a block next to the track the giant toppled on its own.
    { id: 'tor1', part: 'klotz', x: -0.35, y: 0.4, z: -0.2, yaw: 0 }, { id: 'gasse1', part: 'bande', x: -0.3, y: 0.4, z: -0.1, yaw: 90 },
    { id: 'tor2', part: 'klotz', x: -0.35, y: 0.4, z: 0.2, yaw: 0 }, { id: 'gasse2', part: 'bande', x: -0.3, y: 0.4, z: 0.1, yaw: 270 },
    { id: 'reihe1', part: 'dominoreihe', x: 0.25, y: 0.4, z: -0.25, yaw: 0 },
    { id: 'glocke', part: 'glocke', x: 0.45, y: 0.4, z: -0.25, yaw: 0 },
    { id: 'reihe2', part: 'dominoreihe', x: 0.25, y: 0.4, z: 0.25, yaw: 0 },
    { id: 'murmel', part: 'murmel', x: 0.45, y: 0.4, z: 0.25, yaw: 0 },
    { id: 'bahn4', part: 'kurve', x: 0.9, y: 0.35, z: 0.25, yaw: 0, params: { richtung: 'links' } },
    { id: 'trichter', part: 'trichter', x: 1, y: 0.15, z: -0.05, yaw: 0 },
    { id: 'korb', part: 'korb', x: 1, y: 0, z: -0.05, yaw: 0, params: { anzahl: 1 } },
  ],
  inventory: [{ part: 'dominoreihe', count: 2 }, { part: 'dominoriese', count: 1 }],
  solution: [
    { part: 'dominoriese', x: -0.35, y: 0.4, z: 0, yaw: 0 },
    { part: 'dominoreihe', x: 0, y: 0.4, z: -0.15, yaw: 45 },
    { part: 'dominoreihe', x: 0, y: 0.4, z: 0.15, yaw: 315 },
  ],
  hints: [
    'Die Kugel rollt mitten zwischen den beiden Reihen in die Schlucht. Vorher muss sie etwas treffen, das breit genug für beide ist.',
    'Nur die Stahlkugel kippt den Riesen, und er nimmt alles mit, was in seiner Breite steht. Führe von jeder Reihe eine schräge Reihe zur Mitte.',
    'Der Riese steht quer zwischen den beiden Klötzen. Dreh die beiden Reihen um 45 Grad, sodass sie vor ihm ein V bilden, das sich nach rechts öffnet.',
  ],
  parParts: 3, timeout: 16,
  camera: { target: [0.05, 0.25, 0], azimuth: 14, polar: 52, distance: 2.6 },
};
