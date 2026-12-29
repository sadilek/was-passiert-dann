import type { LevelDef, Placement } from '../sim/types.ts';

/** Row of trunks along the back edge: the road for the clockwork car. */
const shelf: Placement[] = [-0.75, -0.45, -0.15, 0.15, 0.45].map((x, i) => ({
  id: `kommode${i + 1}`, part: 'podest', x, y: 0, z: -0.55, yaw: 0, params: { hoehe: 0.4 },
}));

/** Keeps the bowling ball in the track of the car: beside it there is no room, neither for a finger nor for the ball. */
const railing: Placement[] = [-0.45, -0.15, 0.15, 0.45].map((x, i) => ({
  id: `gelaender${i + 1}`, part: 'bande', x, y: 0.4, z: -0.4, yaw: 90,
}));

/**
 * Idea: heavy throws light. The car pushes whatever lies on the shelf over its end onto the seesaw.
 * Trap: marble up there, bowling ball in the spoon, and nothing flies.
 */
export const level05: LevelDef = {
  n: 5, world: 'dachboden', title: 'Kinderleicht',
  goalText: 'Bring die Glasmurmel in den Korb.',
  story: 'Mein Bruder wog früher das Doppelte von mir. Auf der Wippe habe ich das Fliegen gelernt, ohne es zu wollen.',
  goal: [{ part: 'korb', state: 'done' }],
  fixed: [
    { id: 'anstoss', part: 'murmel', x: -1.05, y: 0.55, z: 0.15, yaw: 0 },
    { id: 'bahn1', part: 'schiene', x: -1.05, y: 0.5, z: 0.05, yaw: 90 },
    { id: 'bahn2', part: 'schiene', x: -1.05, y: 0.45, z: -0.25, yaw: 90 },
    { id: 'bahn3', part: 'kurve', x: -1.05, y: 0.4, z: -0.55, yaw: 90, params: { richtung: 'rechts' } },
    { id: 'auto', part: 'aufziehauto', x: -0.75, y: 0.4, z: -0.55, yaw: 0 },
    ...shelf, ...railing,
    // Two blocks mark the place of the seesaw.
    { id: 'klotz1', part: 'klotz', x: 0.55, y: 0, z: -0.2, yaw: 0 },
    { id: 'klotz2', part: 'klotz', x: 0.85, y: 0, z: -0.2, yaw: 0 },
    { id: 'kommode6', part: 'podest', x: 0.7, y: 0, z: 0.35, yaw: 0, params: { hoehe: 0.1 } },
    { id: 'korb', part: 'korb', x: 0.7, y: 0.1, z: 0.35, yaw: 0, params: { anzahl: 1 } },
  ],
  inventory: [{ part: 'wippe', count: 1 }, { part: 'murmel', count: 1 }, { part: 'bowlingkugel', count: 1 }],
  solution: [
    { part: 'wippe', x: 0.7, y: 0, z: -0.3, yaw: 270 },
    { part: 'murmel', x: 0.7, y: 0.05, z: -0.05, yaw: 0 },
    { part: 'bowlingkugel', x: 0.45, y: 0.4, z: -0.55, yaw: 0 },
  ],
  hints: [
    'Von allein kommt die Murmel nie in den Korb. Etwas Schweres müsste ihr nachhelfen.',
    'Das Auto schiebt alles von den Podesten, was ihm im Weg liegt. Was dort hinunterfällt, sollte auf dem hohen Ende der Wippe landen.',
    'Die Bowlingkugel kommt oben auf die Podeste, vor das Auto. Die Wippe gehört zwischen die beiden Klötze: das hohe Ende neben das letzte Podest, der Löffel mit der Murmel zum Korb.',
  ],
  parParts: 3, timeout: 12,
  camera: { target: [0.05, 0.2, 0], azimuth: 14, polar: 55, distance: 2.6 },
};
